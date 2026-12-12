'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';
import { fileSize } from '@/lib/docs';

/** LRN-04: PDF shown in the page with a short-lived signed link; download only when allowed (DOC-05). */
export function DocViewer({
  slug,
  title,
  files,
  allowDownload,
  signedIn,
}: {
  slug: string;
  title: string;
  files: { id: string; name: string; size: number }[];
  allowDownload: boolean;
  signedIn: boolean;
}) {
  const [fileId, setFileId] = useState(files[0]!.id);
  const [url, setUrl] = useState<string | null>(null);
  const load = useAction(async (id: string) => {
    const r = await api<{ url: string }>(
      `/documents/by-slug/${slug}/files/${id}?disposition=inline`,
    );
    setUrl(r.url);
  });
  const download = useAction(async () => {
    const r = await api<{ url: string }>(
      `/documents/by-slug/${slug}/files/${fileId}?disposition=attachment`,
    );
    window.location.href = r.url;
  });
  useEffect(() => {
    void load.run(fileId);
  }, [fileId]);
  return (
    <div className="col g12">
      <div className="row between wrap g8">
        {files.length > 1 ? (
          <select
            className="input"
            style={{ width: 'auto', height: 36 }}
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
            aria-label="Chọn tệp"
          >
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({fileSize(f.size)})
              </option>
            ))}
          </select>
        ) : (
          <span className="sm muted">
            {files[0]!.name} · {fileSize(files[0]!.size)}
          </span>
        )}
        {allowDownload ? (
          signedIn ? (
            <button
              type="button"
              className="btn ghost sm"
              disabled={download.busy}
              onClick={() => void download.run()}
            >
              Tải về
            </button>
          ) : (
            <Link className="btn ghost sm" href={`/dang-nhap?next=/thu-vien/${slug}`}>
              Đăng nhập để tải về
            </Link>
          )
        ) : (
          <span className="xs muted">Tài liệu chỉ xem trực tuyến</span>
        )}
      </div>
      <Alert>{load.error || download.error}</Alert>
      {url ? (
        <iframe key={url} title={title} src={url} className="pdf-frame" />
      ) : (
        <div className="pdf-frame skeleton" />
      )}
    </div>
  );
}
