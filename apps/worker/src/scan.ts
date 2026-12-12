import type { Db } from '@neon/db';
import { looksLikePdf, scanStream, type Storage } from '@neon/storage';
import { createHash } from 'node:crypto';
import { PassThrough, type Readable } from 'node:stream';

export interface ScanConfig {
  appEnv: string;
  clamd: { host: string; port: number } | null;
}

async function digest(stream: Readable): Promise<{ sha256: Buffer; size: number; head: Buffer }> {
  const hash = createHash('sha256');
  let size = 0;
  let head = Buffer.alloc(0);
  for await (const chunk of stream) {
    const b = chunk as Buffer;
    hash.update(b);
    if (head.length < 8) head = Buffer.concat([head, b.subarray(0, 8 - head.length)]);
    size += b.length;
  }
  return { sha256: hash.digest(), size, head };
}

/**
 * DOC-03 / BR-SEC-04: real type check, size check, hash for duplicate detection, antivirus.
 * Fails closed: without a scanner only development marks files clean.
 */
export async function scanFile(
  db: Db,
  storage: Storage,
  cfg: ScanConfig,
  fileId: string,
): Promise<string> {
  const file = await db.selectFrom('files').selectAll().where('id', '=', fileId).executeTakeFirst();
  if (!file || file.scanStatus !== 'pending') return 'skipped';
  const set = (
    scanStatus: 'clean' | 'infected' | 'rejected' | 'error',
    scanDetail: string,
    extra: { sha256?: Buffer } = {},
  ) =>
    db
      .updateTable('files')
      .set({ scanStatus, scanDetail, scannedAt: new Date(), ...extra })
      .where('id', '=', fileId)
      .execute();

  const info = await digest(await storage.read(file.storageKey));
  if (info.size !== Number(file.sizeBytes)) {
    await set('rejected', `size ${info.size} differs from declared ${file.sizeBytes}`);
    await storage.remove(file.storageKey).catch(() => undefined);
    return 'rejected';
  }
  if (file.mime === 'application/pdf' && !looksLikePdf(info.head)) {
    await set('rejected', 'not a PDF file');
    await storage.remove(file.storageKey).catch(() => undefined);
    return 'rejected';
  }
  if (!cfg.clamd) {
    if (cfg.appEnv === 'development') {
      await set('clean', 'not scanned (development, no CLAMD_HOST)', { sha256: info.sha256 });
      return 'clean';
    }
    await set('error', 'virus scanner not configured (CLAMD_HOST)', { sha256: info.sha256 });
    return 'error';
  }
  const stream = new PassThrough();
  (await storage.read(file.storageKey)).pipe(stream);
  const result = await scanStream(cfg.clamd.host, cfg.clamd.port, stream);
  if (!result.clean) {
    await set('infected', result.signature, { sha256: info.sha256 });
    await storage.remove(file.storageKey).catch(() => undefined);
    return 'infected';
  }
  await set('clean', 'clamav: OK', { sha256: info.sha256 });
  return 'clean';
}
