import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { Markdown } from '@/components/Markdown';
import { apiGet, getMe } from '@/lib/api';
import { initials } from '@/lib/format';
import type { LearnerCourse } from '../../page';
import { DocumentDone, VideoPlayer } from './Player';
import { Attachments } from './Attachments';

export const metadata: Metadata = { robots: { index: false } };

interface Lesson {
  id: string;
  type: 'video' | 'document';
  title: string;
  bodyMd: string | null;
  sectionTitle: string;
  course: { id: string; slug: string; title: string };
  durationSeconds: number | null;
  hasVideo: boolean;
  isFreePreview: boolean;
  progress: { lastPosition: number; completed: boolean } | null;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
}

export default async function LessonPage({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug) || !/^[0-9a-f-]{36}$/.test(lessonId)) notFound();
  const [me, lesson, course, docs] = await Promise.all([
    getMe(),
    apiGet<Lesson>(`/learn/lessons/${lessonId}`),
    apiGet<LearnerCourse>(`/learn/courses/${slug}`),
    apiGet<{ id: string; slug: string; title: string; allowDownload: boolean; canView: boolean }[]>(
      `/learn/lessons/${lessonId}/documents`,
    ),
  ]);
  // Not allowed (paid lesson without access) looks the same as missing (BR-SEC-08).
  if (!lesson || !course || lesson.course.slug !== slug) notFound();
  const signedIn = !!me;

  return (
    <div>
      <header className="nav">
        <div className="page" style={{ maxWidth: 1440 }}>
          <Link className="logo" href="/">
            <Logo />
          </Link>
          <Link
            className="sm"
            href={course.access ? `/hoc/${slug}` : `/khoa-hoc/${slug}`}
            style={{ marginLeft: 12 }}
          >
            ← {course.access ? 'Mục lục' : 'Trang khóa học'}
          </Link>
          <b className="sm hide-sm">{course.title}</b>
          <div className="right">
            {course.progress ? (
              <>
                <span className="sm muted hide-sm">Đã học {course.progress.percent}%</span>
                <div className="progress hide-sm" style={{ width: 140 }}>
                  <i style={{ width: `${course.progress.percent}%` }} />
                </div>
              </>
            ) : null}
            {me ? (
              <span className="avatar">{initials(me.displayName)}</span>
            ) : (
              <Link className="btn sm" href={`/dang-nhap?next=/hoc/${slug}/bai/${lessonId}`}>
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>
      <div
        className="page two"
        style={{ maxWidth: 1440, paddingTop: 24, paddingBottom: 48, gap: 28 }}
      >
        <div className="l col g16" style={{ flex: '1 1 760px' }}>
          {lesson.type === 'video' ? (
            lesson.hasVideo ? (
              <VideoPlayer
                lessonId={lesson.id}
                startAt={lesson.progress?.lastPosition ?? 0}
                trackProgress={signedIn}
              />
            ) : (
              <div className="player">
                <span className="muted">Video đang được xử lý</span>
              </div>
            )
          ) : null}
          <div className="row between wrap g12">
            <div className="col g4">
              <h1 style={{ fontSize: 26 }}>{lesson.title}</h1>
              <span className="sm muted">{lesson.sectionTitle}</span>
            </div>
            <div className="row g8">
              {lesson.prev ? (
                <Link className="btn ghost sm" href={`/hoc/${slug}/bai/${lesson.prev.id}`}>
                  ← Bài trước
                </Link>
              ) : null}
              {lesson.next ? (
                <Link className="btn sm" href={`/hoc/${slug}/bai/${lesson.next.id}`}>
                  Bài sau →
                </Link>
              ) : null}
            </div>
          </div>
          {!course.access && lesson.isFreePreview ? (
            <div className="callout c-info">
              <span className="ic ic-play sm" />
              <div className="sm">
                Đây là bài xem thử miễn phí. <Link href={`/khoa-hoc/${slug}`}>Mua khóa học</Link> để
                học tất cả các bài.
              </div>
            </div>
          ) : null}
          {lesson.bodyMd ? <Markdown>{lesson.bodyMd}</Markdown> : null}
          <Attachments docs={docs ?? []} />
          {lesson.type === 'document' && signedIn && course.access ? (
            <DocumentDone lessonId={lesson.id} done={!!lesson.progress?.completed} />
          ) : null}
        </div>
        <aside className="r" style={{ flex: '0 1 380px' }}>
          <div className="card pad0">
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
              <b>Nội dung khóa học</b>
            </div>
            <div className="lesson-nav">
              {course.sections.map((s) => (
                <div key={s.id}>
                  <div className="xs muted b" style={{ padding: '10px 18px 4px' }}>
                    {s.title}
                  </div>
                  {s.lessons.map((l) =>
                    l.locked ? (
                      <div key={l.id} className="lesson-item locked">
                        <span className="ic ic-lock sm" />
                        {l.title}
                      </div>
                    ) : (
                      <Link
                        key={l.id}
                        className={`lesson-item${l.id === lesson.id ? ' on' : ''}`}
                        href={`/hoc/${slug}/bai/${l.id}`}
                      >
                        <span
                          className={`ic ic-${l.completed ? 'check' : l.type === 'video' ? 'play' : 'file'} sm`}
                        />
                        {l.title}
                      </Link>
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
