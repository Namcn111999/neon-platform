/**
 * Object storage (DOC-02, BR-SEC-04): files live outside the web root under random keys and are
 * reached only through short-lived signed URLs.
 *  - S3 driver: any S3 compatible store (MinIO, Cloudflare R2, AWS S3) with presigned PUT/GET.
 *  - Local driver: a directory on the server; the API serves HMAC-signed upload/download URLs.
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface S3Settings {
  endpoint: string | null;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export interface SignedRequest {
  method: 'PUT' | 'GET';
  url: string;
  headers: Record<string, string>;
}

export interface Storage {
  readonly kind: 's3' | 'local';
  presignPut(key: string, mime: string, size: number, ttlSeconds?: number): Promise<SignedRequest>;
  presignGet(
    key: string,
    opts: {
      filename: string;
      disposition: 'inline' | 'attachment';
      mime: string;
      ttlSeconds?: number;
    },
  ): Promise<string>;
  head(key: string): Promise<{ size: number } | null>;
  read(key: string): Promise<Readable>;
  remove(key: string): Promise<void>;
}

/** Only keys we generate are valid: prefix/uuid.ext, never user supplied paths. */
export const KEY_PATTERN = /^[a-z]{2,20}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

export function contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]|["\\]/g, '_');
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export class S3Storage implements Storage {
  readonly kind = 's3' as const;
  private readonly client: S3Client;

  constructor(private readonly s: S3Settings) {
    this.client = new S3Client({
      region: s.region,
      endpoint: s.endpoint ?? undefined,
      forcePathStyle: s.forcePathStyle,
      credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey },
    });
  }

  async presignPut(
    key: string,
    mime: string,
    size: number,
    ttlSeconds = 900,
  ): Promise<SignedRequest> {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.s.bucket,
        Key: key,
        ContentType: mime,
        ContentLength: size,
      }),
      { expiresIn: ttlSeconds },
    );
    return { method: 'PUT', url, headers: { 'content-type': mime } };
  }

  async presignGet(
    key: string,
    o: {
      filename: string;
      disposition: 'inline' | 'attachment';
      mime: string;
      ttlSeconds?: number;
    },
  ): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.s.bucket,
        Key: key,
        ResponseContentDisposition: contentDisposition(o.disposition, o.filename),
        ResponseContentType: o.mime,
      }),
      { expiresIn: o.ttlSeconds ?? 300 },
    );
  }

  async head(key: string) {
    try {
      const r = await this.client.send(new HeadObjectCommand({ Bucket: this.s.bucket, Key: key }));
      return { size: Number(r.ContentLength ?? 0) };
    } catch (err) {
      if ((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return null;
      throw err;
    }
  }

  async read(key: string): Promise<Readable> {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.s.bucket, Key: key }));
    return r.Body as Readable;
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.s.bucket, Key: key }));
  }
}

/** Signs local storage URLs: path|exp|extra with HMAC-SHA256. */
export function signLocal(secret: string, parts: string[]): string {
  return createHmac('sha256', secret).update(parts.join('|')).digest('base64url');
}

export function verifyLocal(
  secret: string,
  parts: string[],
  sig: string,
  exp: number,
  now = Date.now(),
): boolean {
  if (!Number.isFinite(exp) || exp * 1000 < now) return false;
  const a = Buffer.from(signLocal(secret, parts));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class LocalStorage implements Storage {
  readonly kind = 'local' as const;

  constructor(
    private readonly dir: string,
    private readonly secret: string,
    /** Public path prefix of the API endpoints that serve this storage. */
    private readonly urlPrefix = '/v1/storage',
  ) {}

  /** Resolves a key inside the storage dir (rejects anything that is not one of our keys). */
  pathOf(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error('Invalid storage key');
    const root = resolve(this.dir);
    const p = resolve(root, key);
    if (!p.startsWith(root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async presignPut(
    key: string,
    mime: string,
    size: number,
    ttlSeconds = 900,
  ): Promise<SignedRequest> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = signLocal(this.secret, ['put', key, String(exp), String(size), mime]);
    const q = new URLSearchParams({ exp: String(exp), size: String(size), mime, sig });
    return {
      method: 'PUT',
      url: `${this.urlPrefix}/upload/${key}?${q}`,
      headers: { 'content-type': mime },
    };
  }

  async presignGet(
    key: string,
    o: {
      filename: string;
      disposition: 'inline' | 'attachment';
      mime: string;
      ttlSeconds?: number;
    },
  ): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + (o.ttlSeconds ?? 300);
    const sig = signLocal(this.secret, [
      'get',
      key,
      String(exp),
      o.disposition,
      o.filename,
      o.mime,
    ]);
    const q = new URLSearchParams({
      exp: String(exp),
      d: o.disposition,
      n: o.filename,
      m: o.mime,
      sig,
    });
    return `${this.urlPrefix}/files/${key}?${q}`;
  }

  /** Writes an upload stream, refusing more bytes than were signed for. */
  async write(key: string, body: Readable, maxBytes: number): Promise<number> {
    const p = this.pathOf(key);
    await mkdir(dirname(p), { recursive: true });
    let total = 0;
    body.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) body.destroy(new Error('Upload larger than declared size'));
    });
    try {
      await pipeline(body, createWriteStream(p, { flags: 'w', mode: 0o600 }));
    } catch (err) {
      await rm(p, { force: true });
      throw err;
    }
    return total;
  }

  async head(key: string) {
    try {
      const s = await stat(this.pathOf(key));
      return { size: s.size };
    } catch {
      return null;
    }
  }

  async read(key: string): Promise<Readable> {
    return createReadStream(this.pathOf(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }
}

export function createStorage(opts: {
  s3: S3Settings | null;
  localDir: string;
  secret: string;
}): Storage {
  return opts.s3 ? new S3Storage(opts.s3) : new LocalStorage(opts.localDir, opts.secret);
}

/** PDF magic bytes "%PDF-" (BR-SEC-04: check the real type, not the extension). */
export function looksLikePdf(head: Buffer): boolean {
  return head.length >= 5 && head.subarray(0, 5).toString('latin1') === '%PDF-';
}

export * from './clamd';
