'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

export function CreateDocument() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const create = useAction(async () => {
    const d = await api<{ id: string; slug: string }>('/teacher/documents', {
      body: { title, accessLevel: 'login', licenseStatus: 'unknown', allowDownload: true },
    });
    router.push(`/giao-vien/tai-lieu/${d.slug}`);
  });
  return (
    <form
      className="card row g12 wrap"
      style={{ alignItems: 'flex-end' }}
      onSubmit={(e) => {
        e.preventDefault();
        void create.run();
      }}
    >
      <label className="field" style={{ flex: '1 1 320px' }}>
        <span className="lbl">Tên tài liệu mới</span>
        <input
          className="input"
          required
          minLength={3}
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ví dụ: Đề cương ôn tập chương Halogen"
        />
      </label>
      <button className="btn" disabled={create.busy}>
        <span className="ic ic-plus sm" />
        Tạo tài liệu
      </button>
      <div style={{ flexBasis: '100%' }}>
        <Alert>{create.error}</Alert>
      </div>
    </form>
  );
}
