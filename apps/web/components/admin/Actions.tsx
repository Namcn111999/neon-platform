'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api, newKey } from '@/lib/client';

/**
 * Generic admin action: a button that optionally opens a small form (reason, password, amounts...),
 * then calls the API and refreshes the server page.
 */
export interface ActionField {
  name: string;
  label: string;
  type?:
    | 'text'
    | 'password'
    | 'number'
    | 'email'
    | 'checkbox'
    | 'select'
    | 'textarea'
    | 'datetime-local';
  options?: [string, string][];
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  hint?: string;
}

export function ActionButton({
  label,
  path,
  method = 'POST',
  fields = [],
  fixed = {},
  confirm,
  variant = 'btn sm',
  idempotent = false,
  inline = false,
  successText,
}: {
  label: string;
  path: string;
  method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  fields?: ActionField[];
  fixed?: Record<string, unknown>;
  confirm?: string;
  variant?: string;
  idempotent?: boolean;
  inline?: boolean;
  successText?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(inline);
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      fields.map((f) => [
        f.name,
        f.type === 'checkbox' ? f.defaultValue === 'true' : (f.defaultValue ?? ''),
      ]),
    ),
  );
  const key = useMemo(() => newKey(), []);
  const act = useAction(async () => {
    const body: Record<string, unknown> = { ...fixed };
    for (const f of fields) {
      const v = values[f.name];
      if (f.type === 'checkbox') body[f.name] = !!v;
      else if (v === '' || v === undefined) {
        if (f.required) throw new Error(`${f.label}`);
      } else if (f.type === 'number') body[f.name] = Number(v);
      else if (f.type === 'datetime-local') body[f.name] = new Date(String(v)).toISOString();
      else body[f.name] = v;
    }
    await api(path, {
      method,
      body: method === 'DELETE' && Object.keys(body).length === 0 ? undefined : body,
      idempotencyKey: idempotent ? key : undefined,
    });
    if (!inline) setOpen(false);
    act.setDone(successText ?? 'Đã thực hiện.');
    router.refresh();
  });
  const run = () => {
    if (confirm && !window.confirm(confirm)) return;
    void act.run();
  };

  if (fields.length === 0) {
    return (
      <span className="col g4">
        <button type="button" className={variant} disabled={act.busy} onClick={run}>
          {label}
        </button>
        <Alert>{act.error}</Alert>
      </span>
    );
  }
  return (
    <div className="col g8">
      {!open ? (
        <button
          type="button"
          className={variant}
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setOpen(true)}
        >
          {label}
        </button>
      ) : (
        <form
          className="col g8 action-form"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          {fields.map((f) =>
            f.type === 'checkbox' ? (
              <label key={f.name} className="row g8 sm">
                <input
                  type="checkbox"
                  checked={!!values[f.name]}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.checked })}
                />
                {f.label}
              </label>
            ) : (
              <label key={f.name} className="field">
                <span className="lbl">{f.label}</span>
                {f.type === 'select' ? (
                  <select
                    className="input"
                    value={String(values[f.name])}
                    required={f.required}
                    onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  >
                    <option value="">Chọn...</option>
                    {f.options?.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea
                    className="input ta"
                    required={f.required}
                    placeholder={f.placeholder}
                    value={String(values[f.name])}
                    onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  />
                ) : (
                  <input
                    className="input"
                    type={f.type ?? 'text'}
                    required={f.required}
                    placeholder={f.placeholder}
                    autoComplete={f.type === 'password' ? 'current-password' : 'off'}
                    value={String(values[f.name])}
                    onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  />
                )}
                {f.hint ? <span className="hint">{f.hint}</span> : null}
              </label>
            ),
          )}
          <div className="row g8">
            <button
              className={variant.includes('danger') ? 'btn danger sm' : 'btn sm'}
              disabled={act.busy}
            >
              {act.busy ? 'Đang xử lý...' : label}
            </button>
            {!inline ? (
              <button type="button" className="btn plain sm" onClick={() => setOpen(false)}>
                Hủy
              </button>
            ) : null}
          </div>
        </form>
      )}
      <Alert>{act.error}</Alert>
      <Alert kind="ok">{act.done}</Alert>
    </div>
  );
}
