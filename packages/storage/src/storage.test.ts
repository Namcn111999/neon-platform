import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parseClamdReply, scanStream } from './clamd';
import { contentDisposition, LocalStorage, looksLikePdf, signLocal, verifyLocal } from './index';

describe('BR-SEC-04 / DOC-02 local storage', () => {
  it('rejects keys that are not ours (no path traversal)', async () => {
    const s = new LocalStorage(await mkdtemp(join(tmpdir(), 'st-')), 'secret');
    expect(() => s.pathOf('../etc/passwd')).toThrow();
    expect(() => s.pathOf('docs/../../x.pdf')).toThrow();
    expect(s.pathOf('docs/123e4567-e89b-12d3-a456-426614174000.pdf')).toContain('docs');
  });

  it('writes no more than the signed size and can read it back', async () => {
    const s = new LocalStorage(await mkdtemp(join(tmpdir(), 'st-')), 'secret');
    const key = 'docs/123e4567-e89b-12d3-a456-426614174000.pdf';
    expect(await s.write(key, Readable.from([Buffer.from('%PDF-1.7 ok')]), 100)).toBe(11);
    expect(await readFile(s.pathOf(key), 'utf8')).toBe('%PDF-1.7 ok');
    await expect(s.write(key, Readable.from([Buffer.alloc(200)]), 100)).rejects.toThrow();
    expect(await s.head(key)).toBeNull(); // partial upload removed
  });

  it('signed URLs expire and cannot be altered', () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const parts = ['get', 'docs/x.pdf', String(exp), 'inline'];
    const sig = signLocal('k', parts);
    expect(verifyLocal('k', parts, sig, exp)).toBe(true);
    expect(verifyLocal('k', [...parts.slice(0, 3), 'attachment'], sig, exp)).toBe(false);
    expect(verifyLocal('k', parts, sig, exp, (exp + 1) * 1000)).toBe(false);
  });

  it('checks the real file type and builds a safe Content-Disposition', () => {
    expect(looksLikePdf(Buffer.from('%PDF-1.4'))).toBe(true);
    expect(looksLikePdf(Buffer.from('MZ\x90\x00'))).toBe(false);
    expect(contentDisposition('attachment', 'Đề thi "HSG".pdf')).toBe(
      `attachment; filename="De thi _HSG_.pdf"; filename*=UTF-8''${encodeURIComponent('Đề thi "HSG".pdf')}`,
    );
  });
});

describe('DOC-03 clamd client', () => {
  it('parses clean and infected replies', () => {
    expect(parseClamdReply('stream: OK\0')).toEqual({ clean: true });
    expect(parseClamdReply('stream: Eicar-Test-Signature FOUND\0')).toEqual({
      clean: false,
      signature: 'Eicar-Test-Signature',
    });
    expect(() => parseClamdReply('INSTREAM size limit exceeded. ERROR')).toThrow();
  });

  it('streams the file with length-prefixed chunks', async () => {
    const received: Buffer[] = [];
    const server = createServer((sock) => {
      sock.on('data', (d) => {
        received.push(d);
        const all = Buffer.concat(received);
        if (all.length >= 10 + 4 + 4 && all.subarray(-4).equals(Buffer.alloc(4)))
          sock.end('stream: OK\0');
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    const r = await scanStream('127.0.0.1', port, Readable.from([Buffer.from('%PDF')]));
    server.close();
    expect(r).toEqual({ clean: true });
    const all = Buffer.concat(received);
    expect(all.subarray(0, 10).toString()).toBe('zINSTREAM\0');
    expect(all.readUInt32BE(10)).toBe(4);
  });
});
