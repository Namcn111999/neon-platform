/**
 * Minimal ClamAV clamd client (DOC-03). Protocol: "zINSTREAM\0", then chunks each prefixed with a
 * 4-byte big-endian length, then a zero-length chunk; reply "stream: OK" or "stream: <name> FOUND".
 */
import { createConnection } from 'node:net';
import type { Readable } from 'node:stream';

export type ScanResult = { clean: true } | { clean: false; signature: string };

export function parseClamdReply(reply: string): ScanResult {
  const text = reply.replace(/\0/g, '').trim();
  if (/: OK$/.test(text)) return { clean: true };
  const m = /: (.+) FOUND$/.exec(text);
  if (m) return { clean: false, signature: m[1]! };
  throw new Error(`clamd: ${text || 'empty reply'}`);
}

export function scanStream(
  host: string,
  port: number,
  input: Readable,
  timeoutMs = 60_000,
): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let reply = '';
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      input.destroy();
      fn();
    };
    socket.setTimeout(timeoutMs, () => done(() => reject(new Error('clamd timeout'))));
    socket.on('error', (err) => done(() => reject(err)));
    socket.on('data', (d) => (reply += d.toString('utf8')));
    socket.on('end', () => {
      try {
        const r = parseClamdReply(reply);
        done(() => resolve(r));
      } catch (err) {
        done(() => reject(err));
      }
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      input.on('data', (chunk: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(chunk.length);
        if (!socket.write(Buffer.concat([len, chunk]))) {
          input.pause();
          socket.once('drain', () => input.resume());
        }
      });
      input.on('end', () => socket.write(Buffer.alloc(4)));
      input.on('error', (err) => done(() => reject(err)));
    });
  });
}
