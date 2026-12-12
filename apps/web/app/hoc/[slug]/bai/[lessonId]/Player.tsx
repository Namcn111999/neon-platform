'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api, ClientApiError } from '@/lib/client';

const HEARTBEAT_MS = 15_000; // BR-LRN-03: batched progress

function playerId(): string {
  try {
    const k = 'neon_player';
    let id = sessionStorage.getItem(k);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(k, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * LRN-01/02/08: plays the short-lived signed URL, resumes from the last position, reports the ranges
 * actually watched (seeking does not count, BR-LRN-01) and stops if another device took the slot (BR-ACC-05).
 */
export function VideoPlayer({
  lessonId,
  startAt,
  trackProgress,
}: {
  lessonId: string;
  startAt: number;
  trackProgress: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [kind, setKind] = useState<'mp4' | 'hls'>('mp4');
  const [rate, setRate] = useState(1);
  const [levels, setLevels] = useState<{ index: number; height: number }[]>([]);
  const [level, setLevel] = useState(-1);
  const [subs, setSubs] = useState<{ index: number; name: string }[]>([]);
  const [sub, setSub] = useState(-1);
  const hlsRef = useRef<{
    currentLevel: number;
    subtitleTrack: number;
    destroy: () => void;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const pending = useRef<[number, number][]>([]);
  const segStart = useRef<number | null>(null);
  const id = useRef<string>('');

  useEffect(() => {
    id.current = playerId();
    api<{ url: string; kind?: 'mp4' | 'hls'; otherDeviceStopped: boolean }>(
      `/learn/lessons/${lessonId}/playback`,
      {
        body: { playerId: id.current },
      },
    )
      .then((r) => {
        setKind(r.kind ?? 'mp4');
        setSrc(r.url);
        if (r.otherDeviceStopped)
          setNotice(
            'Tài khoản đang xem trên nhiều thiết bị. Thiết bị cũ nhất đã được dừng để phiên này tiếp tục.',
          );
      })
      .catch((e) => setError(e instanceof ClientApiError ? e.message : 'Không tải được video.'));
  }, [lessonId]);

  useEffect(() => {
    if (!trackProgress) return;
    const v = video.current;
    const closeSegment = () => {
      if (v && segStart.current !== null && v.currentTime > segStart.current) {
        pending.current.push([segStart.current, v.currentTime]);
      }
      segStart.current = v && !v.paused ? v.currentTime : null;
    };
    const flush = async (useBeacon = false) => {
      closeSegment();
      if (!v) return;
      const ranges = pending.current.splice(0);
      const body = { playerId: id.current, ranges, position: Math.floor(v.currentTime) };
      if (useBeacon) {
        // Leaving the page: fire and forget (keepalive keeps cookies and survives unload).
        const m = /(?:^|;\s*)neon_csrf=([^;]+)/.exec(document.cookie);
        void fetch(`/v1/learn/lessons/${lessonId}/progress`, {
          method: 'PUT',
          keepalive: true,
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': m ? decodeURIComponent(m[1]!) : '',
          },
          body: JSON.stringify(body),
        });
        return;
      }
      try {
        const r = await api<{ completed: boolean; stopped: boolean }>(
          `/learn/lessons/${lessonId}/progress`,
          { method: 'PUT', body },
        );
        if (r.completed) setCompleted(true);
        if (r.stopped) {
          v.pause();
          setNotice(
            'Video đang được phát trên thiết bị khác nên đã dừng ở đây. Tải lại trang để xem tiếp trên thiết bị này.',
          );
        }
      } catch {
        pending.current.unshift(...ranges); // retry with the next heartbeat; nothing is lost (BR-LRN-03)
      }
    };
    const onPlay = () => (segStart.current = v?.currentTime ?? null);
    const onSeeking = () => {
      if (v && segStart.current !== null)
        pending.current.push([segStart.current, Math.max(segStart.current, lastTime.current)]);
      segStart.current = null;
    };
    const onSeeked = () => (segStart.current = v && !v.paused ? v.currentTime : null);
    const lastTime = { current: 0 };
    const onTime = () => (lastTime.current = v?.currentTime ?? 0);
    const onPause = () => void flush();
    const onHide = () => document.visibilityState === 'hidden' && void flush(true);
    v?.addEventListener('play', onPlay);
    v?.addEventListener('seeking', onSeeking);
    v?.addEventListener('seeked', onSeeked);
    v?.addEventListener('timeupdate', onTime);
    v?.addEventListener('pause', onPause);
    v?.addEventListener('ended', onPause);
    document.addEventListener('visibilitychange', onHide);
    const timer = setInterval(() => v && !v.paused && void flush(), HEARTBEAT_MS);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      v?.removeEventListener('play', onPlay);
      v?.removeEventListener('seeking', onSeeking);
      v?.removeEventListener('seeked', onSeeked);
      v?.removeEventListener('timeupdate', onTime);
      v?.removeEventListener('pause', onPause);
      v?.removeEventListener('ended', onPause);
      void flush(true);
    };
  }, [lessonId, trackProgress, src]);

  // LRN-01: adaptive HLS. Safari plays HLS natively; other browsers use hls.js (MSE).
  useEffect(() => {
    const v = video.current;
    if (!v || !src || kind !== 'hls') return;
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = src;
      return;
    }
    let cancelled = false;
    void import('hls.js').then(({ default: Hls }) => {
      if (cancelled || !Hls.isSupported()) {
        if (!cancelled) setError('Trình duyệt không hỗ trợ phát video này.');
        return;
      }
      const hls = new Hls({ capLevelToPlayerSize: true });
      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setLevels(
          hls.levels.map((l, index) => ({ index, height: l.height })).filter((l) => l.height > 0),
        );
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        setSubs(
          hls.subtitleTracks.map((t, index) => ({
            index,
            name: t.name || t.lang || `Phụ đề ${index + 1}`,
          })),
        );
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setError('Không phát được video. Hãy tải lại trang.');
      });
      hls.loadSource(src);
      hls.attachMedia(v);
    });
    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [src, kind]);

  // LRN-07: playback speed survives source changes.
  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, src]);

  return (
    <div className="col g12">
      <div className="player" style={{ display: 'block' }}>
        {src ? (
          <video
            ref={video}
            src={kind === 'mp4' ? src : undefined}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload"
            onLoadedMetadata={(e) => {
              if (startAt > 0 && startAt < (e.currentTarget.duration || 0) - 2)
                e.currentTarget.currentTime = startAt;
            }}
            style={{ width: '100%', height: '100%', display: 'block', background: '#0C2224' }}
          />
        ) : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
            <span className="muted">{error ? '' : 'Đang tải video...'}</span>
          </div>
        )}
      </div>
      {src ? (
        <div className="row g12 wrap sm">
          <label className="row g8">
            Tốc độ
            <select
              className="input"
              style={{ width: 90, height: 34 }}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              aria-label="Tốc độ phát"
            >
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                <option key={r} value={r}>
                  {String(r).replace('.', ',')}x
                </option>
              ))}
            </select>
          </label>
          {levels.length > 1 ? (
            <label className="row g8">
              Chất lượng
              <select
                className="input"
                style={{ width: 110, height: 34 }}
                value={level}
                aria-label="Chất lượng video"
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setLevel(n);
                  if (hlsRef.current) hlsRef.current.currentLevel = n;
                }}
              >
                <option value={-1}>Tự động</option>
                {levels.map((l) => (
                  <option key={l.index} value={l.index}>
                    {l.height}p
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {subs.length > 0 ? (
            <label className="row g8">
              Phụ đề
              <select
                className="input"
                style={{ width: 140, height: 34 }}
                value={sub}
                aria-label="Phụ đề"
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setSub(n);
                  if (hlsRef.current) hlsRef.current.subtitleTrack = n;
                }}
              >
                <option value={-1}>Tắt</option>
                {subs.map((t) => (
                  <option key={t.index} value={t.index}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
      <Alert>{error}</Alert>
      {notice ? <Alert kind="warn">{notice}</Alert> : null}
      {completed ? <Alert kind="ok">Bạn đã hoàn thành bài này.</Alert> : null}
    </div>
  );
}

export function DocumentDone({ lessonId, done }: { lessonId: string; done: boolean }) {
  const router = useRouter();
  const [isDone, setDone] = useState(done);
  const mark = useAction(async () => {
    await api(`/learn/lessons/${lessonId}/progress`, {
      method: 'PUT',
      body: { ranges: [], position: 0, completeDocument: true },
    });
    setDone(true);
    router.refresh();
  });
  return isDone ? (
    <Alert kind="ok">Bạn đã hoàn thành bài đọc này.</Alert>
  ) : (
    <div className="col g8">
      <button
        type="button"
        className="btn"
        style={{ alignSelf: 'flex-start' }}
        disabled={mark.busy}
        onClick={() => void mark.run()}
      >
        <span className="ic ic-check sm" />
        Đánh dấu đã học xong
      </button>
      <Alert>{mark.error}</Alert>
    </div>
  );
}
