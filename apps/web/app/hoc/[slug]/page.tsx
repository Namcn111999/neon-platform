import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import { duration } from '@/lib/format';

export const metadata: Metadata = { robots: { index: false } };

export interface LearnerCourse {
  id: string;
  slug: string;
  title: string;
  access: boolean;
  progress: {
    percent: number;
    completedLessons: number;
    requiredLessons: number;
    resumeLesson: { id: string; title: string } | null;
  } | null;
  sections: {
    id: string;
    title: string;
    lessons: {
      id: string;
      title: string;
      type: string;
      isFreePreview: boolean;
      locked: boolean;
      completed: boolean;
      durationSeconds: number | null;
    }[];
  }[];
}

export default async function LearnCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) notFound();
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=/hoc/${slug}`);
  const course = await apiGet<LearnerCourse>(`/learn/courses/${slug}`);
  if (!course) notFound();
  if (!course.access) redirect(`/khoa-hoc/${slug}`);
  return (
    <AppShell me={me} active="/hoc">
      <div className="head">
        <div className="col g8">
          <Link className="sm" href="/hoc">
            ← Khóa của tôi
          </Link>
          <h1 style={{ fontSize: 28 }}>{course.title}</h1>
          {course.progress ? (
            <div className="row g12" style={{ minWidth: 280 }}>
              <div className="progress grow">
                <i style={{ width: `${course.progress.percent}%` }} />
              </div>
              <span className="sm num">Đã học {course.progress.percent}%</span>
            </div>
          ) : null}
        </div>
        {course.progress?.resumeLesson ? (
          <Link className="btn" href={`/hoc/${slug}/bai/${course.progress.resumeLesson.id}`}>
            <span className="ic ic-play sm" />
            Học tiếp
          </Link>
        ) : null}
      </div>
      <div className="col g12">
        {course.sections.map((s, i) => (
          <div key={s.id} className="card flat pad0">
            <div style={{ padding: '14px 18px', background: 'var(--bg)' }}>
              <b>
                Chương {i + 1}. {s.title}
              </b>
            </div>
            <table className="tbl">
              <tbody>
                {s.lessons.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link
                        className="row g8"
                        href={`/hoc/${slug}/bai/${l.id}`}
                        style={{ color: 'inherit', textDecoration: 'none' }}
                      >
                        <span
                          className={`ic ic-${l.completed ? 'check' : l.type === 'video' ? 'play' : 'file'} sm`}
                          style={{ color: l.completed ? 'var(--ok)' : 'var(--soft)' }}
                        />
                        {l.title}
                      </Link>
                    </td>
                    <td className="r sm muted" style={{ width: 120 }}>
                      {l.completed ? 'Đã xong' : duration(l.durationSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
