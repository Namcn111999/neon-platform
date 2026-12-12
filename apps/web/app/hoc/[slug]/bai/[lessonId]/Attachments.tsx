'use client';

import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

type Doc = { id: string; slug: string; title: string; allowDownload: boolean; canView: boolean };
type DocDetail = { files: { id: string; name: string }[] };

/** LRN-04: lesson documents viewed in the page (signed, short-lived URL); download only if allowed. */
export function Attachments({ docs }: { docs: Doc[] }) {
  const [open, setOpen] = useState<{
    doc: Doc;
    files: DocDetail['files'];
    url: string;
    fileId: string;
  } | null>(null);
  const view = useAction(async (doc: Doc, fileId?: string) => {
    const detail = await api<DocDetail>(`/documents/by-slug/${doc.slug}`);
    const f = fileId ?? detail.files[0]?.id;
    if (!f) throw new Error('no file');
    const r = await api<{ url: string }>(
      `/documents/by-slug/${doc.slug}/files/${f}?disposition=inline`,
    );
    setOpen({ doc, files: detail.files, url: r.url, fileId: f });
  });
  const download = useAction(async (doc: Doc, fileId: string) => {
    const r = await api<{ url: string }>(
      `/documents/by-slug/${doc.slug}/files/${fileId}?disposition=attachment`,
    );
    window.location.href = r.url;
  });
  if (docs.length === 0) return null;
  return (
    <section className="col g12">
      <h2 style={{ fontSize: 20 }}>Tài liệu kèm bài</h2>
      <div className="col g8">
        {docs.map((d) => (
          <div key={d.id} className="row between g12 card flat" style={{ padding: '10px 14px' }}>
            <span className="row g8">
              <span className="ic ic-file sm" />
              {d.title}
            </span>
            {d.canView ? (
              <button
                type="button"
                className="btn ghost sm"
                disabled={view.busy}
                onClick={() => void view.run(d)}
              >
                Xem
              </button>
            ) : (
              <span className="xs muted">Cần quyền truy cập</span>
            )}
          </div>
        ))}
      </div>
      <Alert>{view.error || download.error}</Alert>
      {open ? (
        <div className="col g8">
          <div className="row between wrap g8">
            <b>{open.doc.title}</b>
            <div className="row g8">
              {open.files.length > 1 ? (
                <select
                  className="input"
                  style={{ height: 34 }}
                  value={open.fileId}
                  onChange={(e) => void view.run(open.doc, e.target.value)}
                  aria-label="Chọn tệp"
                >
                  {open.files.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {open.doc.allowDownload ? (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => void download.run(open.doc, open.fileId)}
                >
                  Tải về
                </button>
              ) : null}
              <button type="button" className="btn plain sm" onClick={() => setOpen(null)}>
                Đóng
              </button>
            </div>
          </div>
          <iframe title={open.doc.title} src={open.url} className="pdf-frame" />
        </div>
      ) : null}
    </section>
  );
}
