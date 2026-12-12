/**
 * DOC-03 / BR-SEC-04 scan pipeline against a real PostgreSQL (rolled back) and a fake clamd that
 * speaks the INSTREAM protocol. Skipped when TEST_DATABASE_URL is not set.
 */
import { createDb, createPool, type Db } from '@neon/db';
import { LocalStorage } from '@neon/storage';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanFile } from './scan';

const DB_URL = process.env.TEST_DATABASE_URL;
const run = DB_URL ? describe : describe.skip;
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/** Fake clamd: collects INSTREAM chunks and flags the EICAR test string. */
function fakeClamd(): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((socket) => {
      let buf = Buffer.alloc(0);
      let body = Buffer.alloc(0);
      let headerSeen = false;
      socket.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        if (!headerSeen) {
          const i = buf.indexOf(0);
          if (i < 0) return;
          headerSeen = true;
          buf = buf.subarray(i + 1);
        }
        while (buf.length >= 4) {
          const len = buf.readUInt32BE(0);
          if (len === 0) {
            socket.end(
              body.includes(Buffer.from('EICAR-STANDARD'))
                ? 'stream: Eicar-Test-Signature FOUND\0'
                : 'stream: OK\0',
            );
            return;
          }
          if (buf.length < 4 + len) return;
          body = Buffer.concat([body, buf.subarray(4, 4 + len)]);
          buf = buf.subarray(4 + len);
        }
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === 'object' && addr ? addr.port : 0 });
    });
  });
}

class Rollback extends Error {}

run('DOC-03 file scan', () => {
  let db: Db;
  let dir: string;
  let storage: LocalStorage;
  let clamd: { server: Server; port: number };

  beforeAll(async () => {
    db = createDb(createPool(DB_URL!, 2));
    dir = mkdtempSync(join(tmpdir(), 'neon-scan-'));
    storage = new LocalStorage(dir, 'scan-test-secret');
    clamd = await fakeClamd();
  });

  afterAll(async () => {
    clamd?.server.close();
    await db?.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Runs one scan inside a transaction that is always rolled back. */
  async function scan(
    content: Buffer,
    opts: { declared?: number; clamd: boolean; appEnv?: string },
  ) {
    const key = `docs/${crypto.randomUUID()}.pdf`;
    await storage.write(key, Readable.from([content]), content.length);
    let result = '';
    let row: { scanStatus: string; sha256: Buffer | null; scanDetail: string | null } | undefined;
    await db
      .transaction()
      .execute(async (tx) => {
        const user = await tx
          .insertInto('users')
          .values({ email: `scan-${crypto.randomUUID()}@neon.test`, displayName: 'Scan test' })
          .returning('id')
          .executeTakeFirstOrThrow();
        const file = await tx
          .insertInto('files')
          .values({
            ownerId: user.id,
            purpose: 'document',
            storageKey: key,
            originalName: 'a.pdf',
            mime: 'application/pdf',
            sizeBytes: opts.declared ?? content.length,
            scanStatus: 'pending',
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        result = await scanFile(
          tx as unknown as Db,
          storage,
          {
            appEnv: opts.appEnv ?? 'production',
            clamd: opts.clamd ? { host: '127.0.0.1', port: clamd.port } : null,
          },
          file.id,
        );
        row = await tx
          .selectFrom('files')
          .select(['scanStatus', 'sha256', 'scanDetail'])
          .where('id', '=', file.id)
          .executeTakeFirst();
        throw new Rollback();
      })
      .catch((e) => {
        if (!(e instanceof Rollback)) throw e;
      });
    return { result, row: row!, stored: (await storage.head(key)) !== null };
  }

  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

  it('BR-SEC-04: a clean PDF is marked clean with its SHA-256 for duplicate checks', async () => {
    const r = await scan(pdf, { clamd: true });
    expect(r.result).toBe('clean');
    expect(r.row.scanStatus).toBe('clean');
    expect(r.row.sha256?.length).toBe(32);
    expect(r.stored).toBe(true);
  });

  it('BR-SEC-04: an infected file is flagged and deleted from storage', async () => {
    const r = await scan(Buffer.concat([pdf, Buffer.from(EICAR)]), { clamd: true });
    expect(r.result).toBe('infected');
    expect(r.row.scanDetail).toContain('Eicar');
    expect(r.stored).toBe(false);
  });

  it('BR-SEC-04: the real type is checked, not the extension', async () => {
    const r = await scan(Buffer.from('MZ\x90\x00 not a pdf'), { clamd: true });
    expect(r.result).toBe('rejected');
    expect(r.stored).toBe(false);
  });

  it('DOC-03: a file whose size differs from the declared size is rejected', async () => {
    const r = await scan(pdf, { clamd: true, declared: pdf.length + 10 });
    expect(r.result).toBe('rejected');
  });

  it('DOC-03: without a scanner, production fails closed (error), development passes', async () => {
    expect((await scan(pdf, { clamd: false })).row.scanStatus).toBe('error');
    expect((await scan(pdf, { clamd: false, appEnv: 'development' })).row.scanStatus).toBe('clean');
  });
});
