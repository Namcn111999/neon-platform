import Link from 'next/link';
import { vnd } from '@/lib/format';

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  card: { tone?: string; z?: string; symbol?: string; formula?: string };
  price: number | null;
  listAmount: number | null;
  accessDays: number | null;
  lessonCount: number;
  hasPreview: boolean;
  tags: string[];
  authors: string[];
}

export function CourseTile({ card }: { card: CourseSummary['card'] }) {
  return (
    <div className={`tile t-${card.tone ?? 'general'}`} aria-hidden="true">
      {card.z ? <span className="z">{card.z}</span> : null}
      {card.symbol ? <span className="s">{card.symbol}</span> : null}
      {card.formula ? <span className="f">{card.formula}</span> : null}
    </div>
  );
}

export function CourseCard({ c }: { c: CourseSummary }) {
  return (
    <Link
      className="card pad0 course"
      href={`/khoa-hoc/${c.slug}`}
      style={{ textDecoration: 'none', color: 'inherit' }}
    >
      <CourseTile card={c.card} />
      <div className="body">
        <div className="row g8 wrap">
          {c.tags.slice(0, 2).map((t) => (
            <span key={t} className="badge b-brand">
              {t}
            </span>
          ))}
          {c.hasPreview ? <span className="badge b-ok">Có bài xem thử</span> : null}
        </div>
        <h3>{c.title}</h3>
        <p className="muted sm">
          {c.authors.join(', ')}
          {c.authors.length ? ' · ' : ''}
          {c.lessonCount} bài học
        </p>
        <div className="row between">
          {c.price !== null ? (
            <span className="price">
              {c.price === 0 ? 'Miễn phí' : vnd(c.price)}
              {c.listAmount && c.listAmount > c.price ? <s>{vnd(c.listAmount)}</s> : null}
            </span>
          ) : (
            <span className="sm muted">Chưa mở bán</span>
          )}
          <span className="sm muted">
            {c.accessDays ? `${c.accessDays} ngày` : c.price !== null ? 'Trọn đời' : ''}
          </span>
        </div>
      </div>
    </Link>
  );
}
