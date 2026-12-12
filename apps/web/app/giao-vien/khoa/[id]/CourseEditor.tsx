'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CourseTile } from '@/components/CourseCard';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';
import { duration } from '@/lib/format';

export interface TaxNode {
  id: string;
  parentId: string | null;
  kind: string;
  slug: string;
  name: string;
}
export interface MediaItem {
  id: string;
  provider: string;
  providerAssetId: string;
  status: string;
  durationSeconds: number | null;
  title?: string | null;
}
export interface AttachableDoc {
  id: string;
  title: string;
  accessLevel: string;
}
interface LessonDraft {
  lessonKey?: string;
  type: 'video' | 'document';
  title: string;
  isFreePreview: boolean;
  requireComplete: boolean;
  mediaAssetId: string | null;
  bodyMd: string | null;
  documentIds: string[];
}
export interface Authoring {
  course: { id: string; slug: string; status: string };
  version: {
    state: string;
    versionNo: number;
    title: string;
    summary: string | null;
    descriptionMd: string | null;
    outcomes: string[];
    card: { tone?: string; z?: string; symbol?: string; formula?: string };
  };
  taxonomyIds: string[];
  sections: { title: string; lessons: (LessonDraft & { id: string })[] }[];
  lastRejectReason: string | null;
}

const TONES = [
  ['general', 'Đại cương'],
  ['inorg', 'Vô cơ'],
  ['org', 'Hữu cơ'],
  ['analyt', 'Phân tích'],
  ['hsg', 'HSG'],
  ['exam', 'Ôn thi'],
] as const;

function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  return copy;
}

/** CAT-02..05 editor (design: CourseEditor, LessonEditor). Saves the whole draft tree at once. */
export function CourseEditor({
  initial,
  taxonomy,
  media: initialMedia,
  documents,
  canUpload,
  canReview,
}: {
  initial: Authoring;
  taxonomy: TaxNode[];
  media: MediaItem[];
  documents: AttachableDoc[];
  canUpload: boolean;
  canReview: boolean;
}) {
  const [media, setMedia] = useState(initialMedia);
  const router = useRouter();
  const v = initial.version;
  const [title, setTitle] = useState(v.title);
  const [summary, setSummary] = useState(v.summary ?? '');
  const [description, setDescription] = useState(v.descriptionMd ?? '');
  const [outcomes, setOutcomes] = useState(v.outcomes.join('\n'));
  const [card, setCard] = useState({
    tone: v.card.tone ?? 'general',
    z: v.card.z ?? '',
    symbol: v.card.symbol ?? '',
    formula: v.card.formula ?? '',
  });
  const [tax, setTax] = useState<string[]>(initial.taxonomyIds);
  const [sections, setSections] = useState<{ title: string; lessons: LessonDraft[] }[]>(
    initial.sections.map((s) => ({
      title: s.title,
      lessons: s.lessons.map((l) => ({
        lessonKey: l.lessonKey,
        type: l.type,
        title: l.title,
        isFreePreview: l.isFreePreview,
        requireComplete: l.requireComplete,
        mediaAssetId: l.mediaAssetId,
        bodyMd: l.bodyMd,
        documentIds: l.documentIds ?? [],
      })),
    })),
  );
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const locked = v.state === 'in_review';

  const body = () => ({
    title,
    summary: summary || null,
    descriptionMd: description || null,
    outcomes: outcomes
      .split('\n')
      .map((o) => o.trim())
      .filter(Boolean),
    card: {
      tone: card.tone,
      ...(card.z ? { z: card.z } : {}),
      ...(card.symbol ? { symbol: card.symbol } : {}),
      ...(card.formula ? { formula: card.formula } : {}),
    },
    taxonomyIds: tax,
    sections,
  });
  const save = useAction(async () => {
    await api(`/teacher/courses/${initial.course.id}/draft`, { method: 'PUT', body: body() });
    save.setDone('Đã lưu bản nháp.');
    router.refresh();
  });
  const submit = useAction(async () => {
    await api(`/teacher/courses/${initial.course.id}/draft`, { method: 'PUT', body: body() });
    await api(`/teacher/courses/${initial.course.id}/submit-review`, { method: 'POST' });
    router.refresh();
  });

  const setLesson = (si: number, li: number, patch: Partial<LessonDraft>) =>
    setSections(
      sections.map((s, i) =>
        i !== si
          ? s
          : { ...s, lessons: s.lessons.map((l, j) => (j !== li ? l : { ...l, ...patch })) },
      ),
    );

  const byKind = (k: string) => taxonomy.filter((t) => t.kind === k);
  const parentName = (id: string | null) => taxonomy.find((t) => t.id === id)?.name;

  return (
    <div className="col g20">
      <div className="head" style={{ marginBottom: 0 }}>
        <div className="col g4">
          <Link className="sm" href="/giao-vien">
            ← Khóa của tôi
          </Link>
          <h1 style={{ fontSize: 26 }}>{title || 'Khóa học'}</h1>
          <span className="sm muted">
            Phiên bản {v.versionNo} ·{' '}
            {v.state === 'in_review'
              ? 'Đang chờ biên tập duyệt'
              : v.state === 'published'
                ? 'Đang xem bản đã xuất bản; lưu sẽ tạo bản nháp mới'
                : 'Bản nháp'}
          </span>
        </div>
        <div className="row g8 wrap">
          {initial.course.status === 'published' ? (
            <Link
              className="btn ghost sm"
              href={`/khoa-hoc/${initial.course.slug}`}
              target="_blank"
            >
              Xem trang công khai
            </Link>
          ) : null}
          <button
            className="btn ghost"
            disabled={locked || save.busy}
            onClick={() => void save.run()}
          >
            Lưu nháp
          </button>
          <button
            className="btn"
            disabled={locked || submit.busy}
            onClick={() => void submit.run()}
          >
            Gửi duyệt
          </button>
        </div>
      </div>
      {initial.lastRejectReason ? (
        <Alert kind="warn">Biên tập đã trả lại bản nháp: {initial.lastRejectReason}</Alert>
      ) : null}
      {locked ? (
        <Alert kind="info">
          Bản này đang chờ duyệt nên chưa sửa được.
          {canReview ? ' Bạn có thể duyệt ở trang Quản trị > Duyệt khóa học.' : ''}
        </Alert>
      ) : null}
      <Alert>{save.error || submit.error}</Alert>
      <Alert kind="ok">{save.done}</Alert>

      <fieldset disabled={locked} className="col g20" style={{ border: 0, padding: 0, margin: 0 }}>
        <section className="card col g16">
          <h3>Thông tin khóa học</h3>
          <label className="field">
            <span className="lbl">Tên khóa học</span>
            <input
              className="input"
              value={title}
              maxLength={160}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="lbl">Mô tả ngắn (hiện ở thẻ khóa học và kết quả tìm kiếm)</span>
            <textarea
              className="input ta"
              maxLength={400}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="lbl">Giới thiệu chi tiết (Markdown)</span>
            <textarea
              className="input ta"
              rows={6}
              maxLength={20000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="lbl">Bạn sẽ học được (mỗi dòng một ý)</span>
            <textarea
              className="input ta"
              rows={4}
              value={outcomes}
              onChange={(e) => setOutcomes(e.target.value)}
            />
          </label>
          <div className="row g16 wrap" style={{ alignItems: 'flex-start' }}>
            <div className="col g12" style={{ flex: '1 1 320px' }}>
              <span className="lbl b sm">Thẻ hiển thị</span>
              <div className="row g8 wrap">
                {TONES.map(([k, n]) => (
                  <button
                    key={k}
                    type="button"
                    className={`chip${card.tone === k ? ' on' : ''}`}
                    onClick={() => setCard({ ...card, tone: k })}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="row g8">
                <input
                  className="input"
                  placeholder="Số hiệu (Z)"
                  value={card.z}
                  maxLength={3}
                  onChange={(e) => setCard({ ...card, z: e.target.value.replace(/\D/g, '') })}
                  style={{ width: 110 }}
                />
                <input
                  className="input"
                  placeholder="Kí hiệu"
                  value={card.symbol}
                  maxLength={2}
                  onChange={(e) => setCard({ ...card, symbol: e.target.value })}
                  style={{ width: 100 }}
                />
              </div>
              <input
                className="input"
                placeholder="Phương trình trên thẻ, ví dụ Fe + CuSO₄ → FeSO₄ + Cu"
                value={card.formula}
                maxLength={60}
                onChange={(e) => setCard({ ...card, formula: e.target.value })}
              />
            </div>
            <div style={{ flex: '0 1 300px', borderRadius: 12, overflow: 'hidden' }}>
              <CourseTile card={card} />
            </div>
          </div>
          <div className="col g8">
            <span className="lbl b sm">Phân loại</span>
            {(['level', 'grade', 'topic', 'exam_type'] as const).map((k) => (
              <div key={k} className="row g8 wrap">
                {byKind(k).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`chip${tax.includes(t.id) ? ' on' : ''}`}
                    onClick={() =>
                      setTax(tax.includes(t.id) ? tax.filter((x) => x !== t.id) : [...tax, t.id])
                    }
                  >
                    {k === 'grade' ? `${parentName(t.parentId)} · ${t.name}` : t.name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="col g12">
          <div className="row between">
            <h2 style={{ fontSize: 22 }}>Chương và bài học</h2>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() =>
                setSections([...sections, { title: `Chương ${sections.length + 1}`, lessons: [] }])
              }
            >
              <span className="ic ic-plus sm" />
              Thêm chương
            </button>
          </div>
          {sections.map((s, si) => (
            <div key={si} className="card flat col g12">
              <div className="row g8">
                <input
                  className="input grow"
                  value={s.title}
                  maxLength={160}
                  onChange={(e) =>
                    setSections(
                      sections.map((x, i) => (i === si ? { ...x, title: e.target.value } : x)),
                    )
                  }
                  aria-label="Tên chương"
                />
                <button
                  type="button"
                  className="btn plain sm"
                  aria-label="Lên"
                  onClick={() => setSections(move(sections, si, -1))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn plain sm"
                  aria-label="Xuống"
                  onClick={() => setSections(move(sections, si, 1))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn dangerg sm"
                  onClick={() =>
                    confirmRemove(s.lessons.length) &&
                    setSections(sections.filter((_, i) => i !== si))
                  }
                >
                  Xóa
                </button>
              </div>
              {s.lessons.map((l, li) => {
                const key = `${si}-${li}`;
                const open = openLesson === key;
                const m = media.find((x) => x.id === l.mediaAssetId);
                return (
                  <div key={key} className="lesson-edit">
                    <div className="row g8 wrap">
                      <span className={`ic ic-${l.type === 'video' ? 'play' : 'file'} sm`} />
                      <button
                        type="button"
                        className="linklike grow"
                        style={{ textAlign: 'left' }}
                        onClick={() => setOpenLesson(open ? null : key)}
                      >
                        <b>{l.title || 'Bài chưa đặt tên'}</b>
                        <span className="xs muted">
                          {' '}
                          {l.type === 'video'
                            ? m
                              ? `· video ${duration(m.durationSeconds)}`
                              : '· chưa chọn video'
                            : l.bodyMd
                              ? ''
                              : '· chưa có nội dung'}
                          {l.isFreePreview ? ' · xem thử' : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn plain sm"
                        aria-label="Lên"
                        onClick={() =>
                          setSections(
                            sections.map((x, i) =>
                              i === si ? { ...x, lessons: move(x.lessons, li, -1) } : x,
                            ),
                          )
                        }
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn plain sm"
                        aria-label="Xuống"
                        onClick={() =>
                          setSections(
                            sections.map((x, i) =>
                              i === si ? { ...x, lessons: move(x.lessons, li, 1) } : x,
                            ),
                          )
                        }
                      >
                        ↓
                      </button>
                    </div>
                    {open ? (
                      <div className="col g12" style={{ marginTop: 12 }}>
                        <div className="row g8 wrap">
                          <input
                            className="input grow"
                            style={{ flex: 1, minWidth: 220 }}
                            value={l.title}
                            maxLength={160}
                            onChange={(e) => setLesson(si, li, { title: e.target.value })}
                            aria-label="Tên bài"
                          />
                          <select
                            className="input"
                            style={{ width: 150 }}
                            value={l.type}
                            onChange={(e) =>
                              setLesson(si, li, { type: e.target.value as 'video' | 'document' })
                            }
                          >
                            <option value="video">Bài video</option>
                            <option value="document">Bài đọc</option>
                          </select>
                        </div>
                        {l.type === 'video' ? (
                          <label className="field">
                            <span className="lbl">Video</span>
                            <select
                              className="input"
                              value={l.mediaAssetId ?? ''}
                              onChange={(e) =>
                                setLesson(si, li, { mediaAssetId: e.target.value || null })
                              }
                            >
                              <option value="">Chọn video đã tải lên</option>
                              {media.map((x) => (
                                <option key={x.id} value={x.id} disabled={x.status === 'failed'}>
                                  {x.title || x.providerAssetId} ({duration(x.durationSeconds)})
                                  {x.status === 'processing' || x.status === 'uploading'
                                    ? ' - đang xử lý'
                                    : x.status === 'failed'
                                      ? ' - lỗi'
                                      : ''}
                                </option>
                              ))}
                            </select>
                            {canUpload ? (
                              <VideoUpload
                                onCreated={(m) => {
                                  setMedia([m, ...media]);
                                  setLesson(si, li, { mediaAssetId: m.id });
                                }}
                              />
                            ) : (
                              <span className="hint">
                                Chưa cấu hình dịch vụ video (Bunny Stream) nên chưa tải video mới
                                được.
                              </span>
                            )}
                          </label>
                        ) : null}
                        <label className="field">
                          <span className="lbl">
                            {l.type === 'video'
                              ? 'Ghi chú dưới video (Markdown)'
                              : 'Nội dung bài đọc (Markdown)'}
                          </span>
                          <textarea
                            className="input ta"
                            rows={8}
                            maxLength={50000}
                            value={l.bodyMd ?? ''}
                            onChange={(e) => setLesson(si, li, { bodyMd: e.target.value || null })}
                          />
                        </label>
                        {documents.length > 0 ? (
                          <div className="col g8">
                            <span className="lbl">
                              Tài liệu kèm bài (tối đa 10, chỉ tài liệu đã xuất bản)
                            </span>
                            <div className="col g4" style={{ maxHeight: 180, overflowY: 'auto' }}>
                              {documents.map((d) => (
                                <label key={d.id} className="row g8 sm">
                                  <input
                                    type="checkbox"
                                    checked={l.documentIds.includes(d.id)}
                                    disabled={
                                      !l.documentIds.includes(d.id) && l.documentIds.length >= 10
                                    }
                                    onChange={(e) =>
                                      setLesson(si, li, {
                                        documentIds: e.target.checked
                                          ? [...l.documentIds, d.id]
                                          : l.documentIds.filter((x) => x !== d.id),
                                      })
                                    }
                                  />
                                  {d.title}
                                </label>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        <div className="row g16 wrap">
                          <label className="row g8 sm">
                            <input
                              type="checkbox"
                              checked={l.isFreePreview}
                              onChange={(e) =>
                                setLesson(si, li, { isFreePreview: e.target.checked })
                              }
                            />
                            Cho xem thử miễn phí
                          </label>
                          <label className="row g8 sm">
                            <input
                              type="checkbox"
                              checked={l.requireComplete}
                              onChange={(e) =>
                                setLesson(si, li, { requireComplete: e.target.checked })
                              }
                            />
                            Tính vào tiến độ khóa
                          </label>
                          <button
                            type="button"
                            className="btn dangerg sm"
                            style={{ marginLeft: 'auto' }}
                            onClick={() =>
                              setSections(
                                sections.map((x, i) =>
                                  i === si
                                    ? { ...x, lessons: x.lessons.filter((_, j) => j !== li) }
                                    : x,
                                ),
                              )
                            }
                          >
                            Xóa bài
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <div className="row g8">
                {(['video', 'document'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="btn ghost sm"
                    onClick={() => {
                      setSections(
                        sections.map((x, i) =>
                          i === si
                            ? {
                                ...x,
                                lessons: [
                                  ...x.lessons,
                                  {
                                    type: t,
                                    title: '',
                                    isFreePreview: false,
                                    requireComplete: true,
                                    mediaAssetId: null,
                                    bodyMd: null,
                                    documentIds: [],
                                  },
                                ],
                              }
                            : x,
                        ),
                      );
                      setOpenLesson(`${si}-${s.lessons.length}`);
                    }}
                  >
                    <span className="ic ic-plus sm" />
                    {t === 'video' ? 'Bài video' : 'Bài đọc'}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      </fieldset>
    </div>
  );
}

function confirmRemove(lessons: number): boolean {
  return lessons === 0 || window.confirm(`Xóa chương này cùng ${lessons} bài học trong bản nháp?`);
}

/** LRN-01: resumable upload straight to Bunny Stream (TUS); the API only hands out a short-lived signature. */
function VideoUpload({ onCreated }: { onCreated: (m: MediaItem) => void }) {
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const start = useAction(async (file: File) => {
    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Video';
    const r = await api<{
      mediaId: string;
      tus: { endpoint: string; headers: Record<string, string> };
      metadata: { title: string; filetype: string };
    }>('/teacher/media/uploads', { body: { title } });
    const { Upload } = await import('tus-js-client');
    setPct(0);
    await new Promise<void>((resolve, reject) => {
      const up = new Upload(file, {
        endpoint: r.tus.endpoint,
        headers: r.tus.headers,
        metadata: { ...r.metadata, filetype: file.type || r.metadata.filetype },
        retryDelays: [0, 3000, 10000, 30000],
        chunkSize: 50 * 1024 * 1024,
        onProgress: (sent, total) => setPct(Math.round((sent / total) * 100)),
        onError: reject,
        onSuccess: () => resolve(),
      });
      void up.findPreviousUploads().then((prev) => {
        if (prev[0]) up.resumeFromPreviousUpload(prev[0]);
        up.start();
      });
    });
    setPct(null);
    setMsg('Đã tải lên. Video đang được xử lý, bài học dùng được khi xử lý xong.');
    onCreated({
      id: r.mediaId,
      provider: 'bunny',
      providerAssetId: r.tus.headers.VideoId ?? '',
      status: 'uploading',
      durationSeconds: null,
      title,
    });
  });
  return (
    <div className="col g4">
      <label className="btn ghost sm" style={{ alignSelf: 'flex-start' }}>
        <span className="ic ic-plus sm" />
        Tải video mới
        <input
          type="file"
          accept="video/*"
          hidden
          disabled={start.busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void start.run(f);
            e.target.value = '';
          }}
        />
      </label>
      {pct !== null ? (
        <div className="sm" role="status">
          Đang tải lên {pct}%
          <div className="progress" style={{ marginTop: 4 }}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : null}
      {msg ? <span className="hint">{msg}</span> : null}
      <Alert>{start.error}</Alert>
    </div>
  );
}
