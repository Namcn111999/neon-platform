/**
 * Bunny Stream adapter (one candidate for C7). Checked against bunny.net docs on 2026-12-12:
 *  - Create Video: POST https://video.bunnycdn.com/library/{libraryId}/videos, header AccessKey, {title}
 *    -> VideoModel {guid, status (0 Created .. 4 Finished, 5 Error, 6 UploadFailed), length (s)}.
 *  - TUS upload: https://video.bunnycdn.com/tusupload, AuthorizationSignature =
 *    SHA256(library_id + api_key + expiration_time + video_id), AuthorizationExpire, VideoId, LibraryId.
 *  - Webhook: X-BunnyStream-Signature = lowercase hex HMAC-SHA256 of the raw body with the library
 *    Read-Only API key; Status 3 Finished, 4 Resolution finished, 5 Failed (webhook codes differ from
 *    VideoModel codes).
 *  - CDN token (advanced): "HS256-" + Base64URL(HMAC-SHA256(key, signature_path + expires + signing_data)),
 *    path-based form with token_path so every HLS segment under /{videoId}/ is covered.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { BunnyConfig } from '../../platform/config';

export const BUNNY_API = 'https://video.bunnycdn.com';
export const BUNNY_TUS = 'https://video.bunnycdn.com/tusupload';

export function tusSignature(
  libraryId: string,
  apiKey: string,
  expires: number,
  videoId: string,
): string {
  return createHash('sha256').update(`${libraryId}${apiKey}${expires}${videoId}`).digest('hex');
}

export function verifyBunnyWebhook(
  rawBody: Buffer,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Webhook Status -> our media_assets.status (null = ignore this event). */
export function webhookStatus(code: number): 'processing' | 'ready' | 'failed' | null {
  if (code === 3 || code === 4) return 'ready';
  if (code === 5 || code === 8) return 'failed';
  if (code === 0 || code === 1 || code === 2 || code === 7) return 'processing';
  return null;
}

/** VideoModel.status -> our status. */
export function videoModelStatus(code: number): 'uploading' | 'processing' | 'ready' | 'failed' {
  if (code === 4) return 'ready';
  if (code === 5 || code === 6) return 'failed';
  if (code === 0) return 'uploading';
  return 'processing';
}

/** Path-based CDN token URL for the HLS playlist of one video. */
export function signedPlaylistUrl(
  cdnHost: string,
  tokenKey: string,
  videoId: string,
  expires: number,
): string {
  const tokenPath = `/${videoId}/`;
  const signingData = `token_path=${tokenPath}`;
  const mac = createHmac('sha256', tokenKey)
    .update(`${tokenPath}${expires}${signingData}`)
    .digest('base64url');
  const token = `HS256-${mac}`;
  return `https://${cdnHost}/bcdn_token=${token}&expires=${expires}&token_path=${encodeURIComponent(tokenPath)}${tokenPath}playlist.m3u8`;
}

export class BunnyClient {
  constructor(
    private readonly cfg: BunnyConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private headers() {
    return {
      AccessKey: this.cfg.apiKey,
      accept: 'application/json',
      'content-type': 'application/json',
    };
  }

  async createVideo(title: string): Promise<{ guid: string }> {
    const res = await this.fetchImpl(`${BUNNY_API}/library/${this.cfg.libraryId}/videos`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ title }),
    });
    if (!res.ok) throw new Error(`Bunny create video failed: ${res.status}`);
    const v = (await res.json()) as { guid?: string };
    if (!v.guid) throw new Error('Bunny create video returned no guid');
    return { guid: v.guid };
  }

  async getVideo(guid: string): Promise<{ status: number; length: number }> {
    const res = await this.fetchImpl(
      `${BUNNY_API}/library/${this.cfg.libraryId}/videos/${encodeURIComponent(guid)}`,
      { headers: this.headers() },
    );
    if (!res.ok) throw new Error(`Bunny get video failed: ${res.status}`);
    const v = (await res.json()) as { status: number; length: number };
    return { status: Number(v.status), length: Math.round(Number(v.length) || 0) };
  }

  /** Credentials for a browser TUS upload; the API key never leaves the server. */
  tusCredentials(guid: string, ttlSeconds = 6 * 3600) {
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    return {
      endpoint: BUNNY_TUS,
      headers: {
        AuthorizationSignature: tusSignature(this.cfg.libraryId, this.cfg.apiKey, expires, guid),
        AuthorizationExpire: String(expires),
        VideoId: guid,
        LibraryId: this.cfg.libraryId,
      },
    };
  }

  playbackUrl(guid: string, expires: number): string {
    return signedPlaylistUrl(this.cfg.cdnHost, this.cfg.cdnTokenKey, guid, expires);
  }
}
