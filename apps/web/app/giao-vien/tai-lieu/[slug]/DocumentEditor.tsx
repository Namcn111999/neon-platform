'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api, ClientApiError } from '@/lib/client';
import { ACCESS_LEVEL, DOC_STATUS, fileSize, LICENSE, SCAN_STATUS } from '@/lib/docs';
import type { TaxNode } from '../../khoa/[id]/CourseEditor';

export interface DocDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  accessLevel: string;
  licenseStatus?: string;
  status: string;
  rejectReason: string | null;
  grade: number | null;
  allowDownload: boolean;
  editable: boolean;
  taxonomyIds: string[];
  files: { id: string; name: string; size: number; scanStatus?: string }[];
}

/** DOC-02/03 authoring: metadata, PDF upload (signed direct upload), scan status, submit for review. */
export function DocumentEditor({ doc, topics }: { doc: DocDetail; topics: TaxNode[] }) {
  const router = useRouter();
  const [title, setTitle] = useState(doc.title);
  const [description, setDescription] = useState(doc.description ?? '');
  const [accessLevel, setAccessLevel] = useState(doc.accessLevel);
  const [license, setLicense] = useState(doc.licenseStatus ?? 'unknown');
  const [allowDownload, setAllowDownload] = useState(doc.allowDownload);
  const [grade, setGrade] = useState<number | null>(doc.grade);
  const [tax, setTax] = useState<string[]>(doc.taxonomyIds);
  const [progress, setProgress] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = !doc.editable;
  const paid = doc.accessLevel === 'paid';

  // Poll while a scan is running so the status updates without reloading.
  const scanning = doc.files.some((f) => f.scanStatus === 'pending');
  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [scanning, router]);

  const meta = () => ({
    title,
    description: description || null,
    accessLevel: paid ? 'course' : accessLevel,
    licenseStatus: license,
    allowDownload,
    grade,
    taxonomyIds: tax,
  });
  const save = useAction(async () => {
    await api(`/teacher/documents/${doc.id}`, { method: 'PUT', body: meta() });
    save.setDone('Đã lưu.');
    router.refresh();
  });
  const submit = useAction(async () => {
    await api(`/teacher/documents/${doc.id}`, { method: 'PUT', body: meta() });
    await api(`/teacher/documents/${doc.id}/submit`, { method: 'POST' });
    router.refresh();
  });
  const upload = useAction(async (file: File) => {
    setProgress(`Đang tải ${file.name}...`);
    try {
      const r = await api<{
        fileId: string;
        upload: { url: string; method: string; headers: Record<string, string> };
      }>(`/teacher/documents/${doc.id}/files`, {
        body: { fileName: file.name, mime: file.type || 'application/pdf', size: file.size },
      });
      const res = await fetch(r.upload.url, {
        method: r.upload.method,
        headers: r.upload.headers,
        body: file,
        credentials: 'same-origin',
      });
      if (!res.ok) throw new ClientApiError(res.status, 'UPLOAD_FAILED', {});
      await api(`/teacher/documents/${doc.id}/files/${r.fileId}/complete`, { method: 'POST' });
      router.refresh();
    } finally {
      setProgress(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  });
  const removeFile = useAction(async (fileId: string) => {
    if (!window.confirm('Xóa tệp này?')) return;
    await api(`/teacher/documents/${doc.id}/files/${fileId}`, { method: 'DELETE' });
    router.refresh();
  });
  const [st, stCls] = DOC_STATUS[doc.status] ?? [doc.status, 'b-mute'];

  return (
    <div className="col g20">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 28 }}>{doc.title}</h1>
          <div className="row g8">
            <span className={`badge ${stCls}`}>{st}</span>
            {doc.status === 'published' ? (
              <Link className="sm" href={`/thu-vien/${doc.slug}`}>
                Xem trong thư viện
              </Link>
            ) : null}
          </div>
        </div>
      </div>
      {doc.status === 'rejected' && doc.rejectReason ? (
        <Alert kind="warn">Lý do trả lại: {doc.rejectReason}</Alert>
      ) : null}
      {doc.status === 'pending_review' ? (
        <Alert kind="info">Tài liệu đang chờ biên tập viên duyệt, chưa sửa được.</Alert>
      ) : null}

      <fieldset disabled={locked} className="col g16" style={{ border: 0, padding: 0, margin: 0 }}>
        <section className="card col g12">
          <h2 style={{ fontSize: 18 }}>Thông tin</h2>
          <label className="field">
            <span className="lbl">Tên tài liệu</span>
            <input
              className="input"
              required
              minLength={3}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="lbl">Mô tả ngắn</span>
            <textarea
              className="input ta"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="row g12 wrap" style={{ alignItems: 'flex-start' }}>
            <label className="field" style={{ flex: '1 1 220px' }}>
              <span className="lbl">Ai được xem</span>
              {paid ? (
                <input className="input" readOnly value={ACCESS_LEVEL.paid} />
              ) : (
                <select
                  className="input"
                  value={accessLevel}
                  onChange={(e) => setAccessLevel(e.target.value)}
                >
                  {(['public', 'login', 'course'] as const).map((a) => (
                    <option key={a} value={a}>
                      {ACCESS_LEVEL[a]}
                    </option>
                  ))}
                </select>
              )}
              <span className="hint">
                Muốn bán riêng: quản trị tạo sản phẩm cho tài liệu sau khi xuất bản.
              </span>
            </label>
            <label className="field" style={{ flex: '1 1 220px' }}>
              <span className="lbl">Bản quyền</span>
              <select
                className="input"
                value={license}
                onChange={(e) => setLicense(e.target.value)}
              >
                {Object.entries(LICENSE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">Bắt buộc khai báo trước khi gửi duyệt (BR-DOC-01).</span>
            </label>
            <label className="field" style={{ flex: '0 1 140px' }}>
              <span className="lbl">Lớp</span>
              <select
                className="input"
                value={grade ?? ''}
                onChange={(e) => setGrade(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Không ghi</option>
                {[8, 9, 10, 11, 12].map((g) => (
                  <option key={g} value={g}>
                    Lớp {g}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {topics.length > 0 ? (
            <div className="col g8">
              <span className="lbl">Chủ đề</span>
              <div className="row g12 wrap">
                {topics.map((t) => (
                  <label key={t.id} className="row g8 sm">
                    <input
                      type="checkbox"
                      checked={tax.includes(t.id)}
                      onChange={(e) =>
                        setTax(e.target.checked ? [...tax, t.id] : tax.filter((x) => x !== t.id))
                      }
                    />
                    {t.name}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          <label className="row g8 sm">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
            />
            Cho phép tải về (nếu tắt, người học chỉ xem trong trang)
          </label>
        </section>

        <section className="card col g12">
          <div className="row between wrap g8">
            <h2 style={{ fontSize: 18 }}>Tệp PDF</h2>
            <label className="btn ghost sm">
              <span className="ic ic-plus sm" />
              Tải tệp lên
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,.pdf"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload.run(f);
                }}
              />
            </label>
          </div>
          {progress ? <Alert kind="info">{progress}</Alert> : null}
          <Alert>{upload.error || removeFile.error}</Alert>
          {doc.files.length === 0 ? (
            <p className="sm muted">
              Chưa có tệp. Chỉ nhận PDF; tệp được quét virus trước khi ai khác xem được.
            </p>
          ) : (
            <div className="col g8">
              {doc.files.map((f) => {
                const [s, cls] = SCAN_STATUS[f.scanStatus ?? ''] ?? [f.scanStatus ?? '', 'b-mute'];
                return (
                  <div
                    key={f.id}
                    className="row between g12 card flat"
                    style={{ padding: '10px 14px' }}
                  >
                    <span className="row g8">
                      <span className="ic ic-file sm" />
                      {f.name}
                      <span className="xs muted">{fileSize(f.size)}</span>
                    </span>
                    <span className="row g8">
                      <span className={`badge ${cls}`}>{s}</span>
                      <button
                        type="button"
                        className="btn plain sm"
                        onClick={() => void removeFile.run(f.id)}
                      >
                        Xóa
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="row g12 wrap">
          <button
            type="button"
            className="btn ghost"
            disabled={save.busy}
            onClick={() => void save.run()}
          >
            Lưu
          </button>
          <button
            type="button"
            className="btn"
            disabled={submit.busy}
            onClick={() => void submit.run()}
          >
            Gửi duyệt
          </button>
        </div>
        <Alert>{save.error || submit.error}</Alert>
        <Alert kind="ok">{save.done}</Alert>
      </fieldset>
    </div>
  );
}
