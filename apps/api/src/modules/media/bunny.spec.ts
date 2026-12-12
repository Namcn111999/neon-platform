import { createHash, createHmac } from 'node:crypto';
import {
  BunnyClient,
  signedPlaylistUrl,
  tusSignature,
  verifyBunnyWebhook,
  videoModelStatus,
  webhookStatus,
} from './bunny';

describe('LRN-01 Bunny Stream adapter', () => {
  it('TUS signature is sha256(library + key + expires + video)', () => {
    expect(tusSignature('123', 'key', 1700000000, 'abc')).toBe(
      createHash('sha256').update('123key1700000000abc').digest('hex'),
    );
  });

  it('accepts only webhooks signed with the read-only key (raw body HMAC)', () => {
    const body = Buffer.from('{"VideoLibraryId":123,"VideoGuid":"abc","Status":3}');
    const sig = createHmac('sha256', 'ro-key').update(body).digest('hex');
    expect(verifyBunnyWebhook(body, sig, 'ro-key')).toBe(true);
    expect(verifyBunnyWebhook(body, sig, 'other')).toBe(false);
    expect(verifyBunnyWebhook(Buffer.from(body.toString().replace('3', '4')), sig, 'ro-key')).toBe(
      false,
    );
  });

  it('maps webhook and video model status codes separately', () => {
    expect(webhookStatus(3)).toBe('ready');
    expect(webhookStatus(5)).toBe('failed');
    expect(webhookStatus(9)).toBeNull();
    expect(videoModelStatus(4)).toBe('ready');
    expect(videoModelStatus(3)).toBe('processing');
    expect(videoModelStatus(6)).toBe('failed');
  });

  it('signs a directory token so all HLS segments of the video are covered', () => {
    const url = signedPlaylistUrl('vz-test.b-cdn.net', 'cdn-key', 'abc-123', 1800000000);
    const mac = createHmac('sha256', 'cdn-key')
      .update('/abc-123/1800000000token_path=/abc-123/')
      .digest('base64url');
    expect(url).toBe(
      `https://vz-test.b-cdn.net/bcdn_token=HS256-${mac}&expires=1800000000&token_path=%2Fabc-123%2F/abc-123/playlist.m3u8`,
    );
    expect(mac).not.toMatch(/[+/=]/);
  });

  it('creates the video with the AccessKey header and keeps the key server side', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, json: async () => ({ guid: 'g-1' }) };
    }) as unknown as typeof fetch;
    const c = new BunnyClient(
      { libraryId: '77', apiKey: 'secret', webhookSecret: 'ro', cdnHost: 'h', cdnTokenKey: 't' },
      fake,
    );
    expect(await c.createVideo('Bài 1')).toEqual({ guid: 'g-1' });
    expect(calls[0]!.url).toBe('https://video.bunnycdn.com/library/77/videos');
    expect((calls[0]!.init.headers as Record<string, string>).AccessKey).toBe('secret');
    const tus = c.tusCredentials('g-1');
    expect(JSON.stringify(tus)).not.toContain('secret');
    expect(tus.headers.VideoId).toBe('g-1');
  });
});
