'use client';

import { useState } from 'react';
import { indicatorColor, mediumOf } from '@/lib/ph';
import type { Messages } from '@/lib/i18n';

const LEVELS = [1, 4, 7, 10, 13];
const FLASK = 'M92 16H148V30H142V96L204 246Q214 272 192 278H48Q26 272 36 246L98 96V30H92Z';

export function PhIndicator({ m }: { m: Messages['hero'] }) {
  const [ph, setPh] = useState(7);
  return (
    <div className="r hero-ph" style={{ flex: '1 1 400px', maxWidth: 520 }}>
      <div className="row g16" style={{ alignItems: 'center' }}>
        <svg width="132" height="166" viewBox="0 0 240 300" role="img" aria-label={m.phAria}>
          <defs>
            <clipPath id="flask-clip">
              <path d={FLASK} />
            </clipPath>
          </defs>
          <g clipPath="url(#flask-clip)">
            <rect
              x="0"
              y="150"
              width="240"
              height="160"
              fill={indicatorColor(ph)}
              style={{ transition: 'fill .35s ease' }}
            />
          </g>
          <path d={FLASK} fill="none" stroke="#0F2B2E" strokeWidth="5" strokeLinejoin="round" />
        </svg>
        <div className="col g4" aria-live="polite">
          <div className="mono" style={{ fontSize: 40, fontWeight: 500, lineHeight: 1 }}>
            pH {ph.toFixed(1).replace('.', ',')}
          </div>
          <div className="b">{m.medium[mediumOf(ph)]}</div>
          <div className="sm muted">{m.phHint}</div>
        </div>
      </div>
      <div className="ph-scale" style={{ margin: '20px 0 14px' }} aria-hidden="true" />
      <div className="row wrap g8" role="group" aria-label="pH">
        {LEVELS.map((v) => (
          <button
            key={v}
            type="button"
            className={v === ph ? 'chip on' : 'chip'}
            aria-pressed={v === ph}
            onClick={() => setPh(v)}
            style={{ cursor: 'pointer', fontFamily: 'var(--mono)' }}
          >
            pH {v}
          </button>
        ))}
      </div>
    </div>
  );
}
