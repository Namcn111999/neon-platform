import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { CourseTile } from '@/components/CourseCard';
import { apiGet, getMe } from '@/lib/api';
import { date } from '@/lib/format';

export const metadata: Metadata = { title: 'Khóa của tôi', robots: { index: false } };

interface Enrollment {
  courseId: string;
  slug: string;
  title: string;
  card: { tone?: string; z?: string; symbol?: string; formula?: string };
  expiresAt: string | null;
  percent: number;
  completedLessons: number;
  requiredLessons: number;
  resumeLesson: { id: string; title: string } | null;
}

export default async function LearnHome() {
  const me = await getMe();
  if (!me) redirect('/dang-nhap?next=/hoc');
  const list = (await apiGet<Enrollment[]>('/me/enrollments')) ?? [];
  const current = [...list].sort(
    (a, b) => (a.percent === 100 ? 1 : 0) - (b.percent === 100 ? 1 : 0),
  )[0];
  return (
    <AppShell me={me} active="/hoc">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>
            Chào {me.displayName.split(' ').slice(-1)[0]}, tiếp tục nhé
          </h1>
          <p className="muted">
            {list.length > 0 ? `Bạn đang có ${list.length} khóa học.` : 'Bạn chưa có khóa học nào.'}
          </p>
        </div>
      </div>
      {!me.emailVerified ? (
        <div className="callout c-warn" style={{ marginBottom: 20 }}>
          <span className="ic ic-alert sm" />
          <div className="sm">
            Email chưa được xác nhận. Kiểm tra hộp thư để xác nhận trước khi mua khóa học.
          </div>
        </div>
      ) : null}
      {current && current.resumeLesson ? (
        <section
          className="card row g20 wrap"
          style={{ gap: 20, alignItems: 'stretch', marginBottom: 24 }}
          aria-label="Học tiếp"
        >
          <div style={{ flex: '0 0 240px', borderRadius: 12, overflow: 'hidden' }}>
            <CourseTile card={current.card} />
          </div>
          <div className="col g8 grow" style={{ minWidth: 240, justifyContent: 'center' }}>
            <span className="badge b-brand" style={{ alignSelf: 'flex-start' }}>
              Học tiếp
            </span>
            <h3>{current.title}</h3>
            <p className="sm muted">{current.resumeLesson.title}</p>
            <div className="row g12">
              <div className="progress grow">
                <i style={{ width: `${current.percent}%` }} />
              </div>
              <span className="sm num">{current.percent}%</span>
            </div>
            <Link
              className="btn"
              href={`/hoc/${current.slug}/bai/${current.resumeLesson.id}`}
              style={{ alignSelf: 'flex-start' }}
            >
              <span className="ic ic-play sm" />
              Tiếp tục học
            </Link>
          </div>
        </section>
      ) : null}
      <section className="col g12" aria-label="Khóa của tôi">
        <div className="row between">
          <h2 style={{ fontSize: 22 }}>Khóa của tôi</h2>
          <Link className="sm" href="/khoa-hoc">
            Tìm khóa mới
          </Link>
        </div>
        {list.length > 0 ? (
          <div className="card pad0">
            <table className="tbl">
              <tbody>
                {list.map((e) => (
                  <tr key={e.courseId}>
                    <td>
                      <Link
                        href={`/hoc/${e.slug}`}
                        style={{ color: 'inherit', textDecoration: 'none' }}
                      >
                        <b>{e.title}</b>
                      </Link>
                      <div className="sm muted">
                        {e.expiresAt
                          ? `Còn truy cập đến ${date(e.expiresAt)}`
                          : 'Truy cập trọn đời'}
                      </div>
                    </td>
                    <td style={{ width: 200 }} className="hide-sm">
                      <div className="progress">
                        <i style={{ width: `${e.percent}%` }} />
                      </div>
                    </td>
                    <td className="r num">
                      {e.completedLessons}/{e.requiredLessons}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <div className="ico">
              <span className="ic ic-book lg" />
            </div>
            <h3>Chưa có khóa học</h3>
            <p className="muted sm">Mua khóa hoặc xem thử bài đầu miễn phí để bắt đầu.</p>
            <Link className="btn" href="/khoa-hoc">
              Xem khóa học
            </Link>
          </div>
        )}
      </section>
    </AppShell>
  );
}
