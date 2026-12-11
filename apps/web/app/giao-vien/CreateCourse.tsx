'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

export function CreateCourse() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const create = useAction(async () => {
    const r = await api<{ id: string }>('/teacher/courses', { body: { title } });
    router.push(`/giao-vien/khoa/${r.id}`);
  });
  return (
    <form
      className="card row g12 wrap"
      onSubmit={(e) => {
        e.preventDefault();
        void create.run();
      }}
    >
      <input
        className="input grow"
        style={{ minWidth: 240, flex: 1 }}
        placeholder="Tên khóa học mới, ví dụ: Hóa 9 nâng cao"
        required
        minLength={3}
        maxLength={160}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button className="btn" disabled={create.busy}>
        <span className="ic ic-plus sm" />
        Tạo khóa học
      </button>
      <div style={{ flexBasis: '100%' }}>
        <Alert>{create.error}</Alert>
      </div>
    </form>
  );
}
