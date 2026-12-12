import { Inject, Injectable } from '@nestjs/common';
import { getSetting, sql, type Db } from '@neon/db';
import {
  coursePercent,
  isVideoComplete,
  mergeRanges,
  watchedSeconds,
  type Range,
} from '@neon/shared';
import Redis from 'ioredis';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { signMediaUrl } from '../../platform/auth/tokens';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB, REDIS } from '../../platform/database/database.module';
import { notFound, rule } from '../../platform/http/errors';
import { CatalogService } from '../catalog/catalog.service';
import { MediaService } from '../media/media.service';
import { EntitlementService } from '../commerce/entitlement.service';

const PLAYBACK_URL_TTL = 2 * 3600; // BR-ACC-06: short lived, renewed on next play
const PLAYBACK_STALE_MS = 90_000; // a player that stopped heart-beating no longer holds a device slot

/** Learning (LRN-01..04, LRN-08, BR-LRN-01..03, BR-ACC-01/05/06). */
@Injectable()
export class LearningService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly entitlements: EntitlementService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
  ) {}

  /** Staff who may see any course content (matrix: teacher of the course, editor, admin). */
  private async isContentStaff(user: CurrentUser | undefined, courseId: string): Promise<boolean> {
    if (!user) return false;
    if (user.roles.includes('admin') || user.roles.includes('editor')) return true;
    if (!user.roles.includes('teacher')) return false;
    return !!(await this.db
      .selectFrom('courseAuthors')
      .select('courseId')
      .where('courseId', '=', courseId)
      .where('userId', '=', user.id)
      .executeTakeFirst());
  }

  private async hasAccess(user: CurrentUser | undefined, courseId: string): Promise<boolean> {
    if (!user) return false;
    return (
      (await this.isContentStaff(user, courseId)) ||
      (await this.entitlements.canAccessCourse(user.id, courseId))
    );
  }

  /** Courses the user can learn, with progress (StudentHome). */
  async enrollments(user: CurrentUser) {
    const rows = await this.db
      .selectFrom('entitlements as e')
      .innerJoin('productItems as pi', (j) =>
        j.onRef('pi.productId', '=', 'e.productId').on('pi.itemType', '=', 'course'),
      )
      .innerJoin('courses as c', 'c.id', 'pi.itemId')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .select([
        'c.id',
        'c.slug',
        'v.id as versionId',
        'v.title',
        'v.card',
        sql<Date | null>`max(e.expires_at)`.as('expiresAt'),
        sql<boolean>`bool_or(e.expires_at is null)`.as('lifetime'),
      ])
      .where('e.beneficiaryId', '=', user.id)
      .where('e.revokedAt', 'is', null)
      .where((eb) => eb.or([eb('e.expiresAt', 'is', null), eb('e.expiresAt', '>', new Date())]))
      .groupBy(['c.id', 'c.slug', 'v.id', 'v.title', 'v.card'])
      .execute();
    return Promise.all(
      rows.map(async (r) => {
        const p = await this.versionProgress(user.id, r.versionId);
        return {
          courseId: r.id,
          slug: r.slug,
          title: r.title,
          card: r.card,
          expiresAt: r.lifetime ? null : r.expiresAt,
          ...p,
        };
      }),
    );
  }

  /** BR-LRN-02: percent of required lessons completed in the current version; plus where to resume. */
  private async versionProgress(userId: string, versionId: string) {
    const lessons = await this.db
      .selectFrom('lessons as l')
      .innerJoin('sections as s', 's.id', 'l.sectionId')
      .leftJoin('lessonProgress as p', (j) =>
        j.onRef('p.lessonKey', '=', 'l.lessonKey').on('p.userId', '=', userId),
      )
      .select([
        'l.id',
        'l.lessonKey',
        'l.title',
        'l.requireComplete',
        'p.completedAt',
        'p.updatedAt',
      ])
      .where('s.courseVersionId', '=', versionId)
      .orderBy('s.position')
      .orderBy('l.position')
      .execute();
    const required = lessons.filter((l) => l.requireComplete);
    const done = required.filter((l) => l.completedAt).length;
    const lastTouched = [...lessons]
      .filter((l) => l.updatedAt)
      .sort((a, b) => b.updatedAt!.getTime() - a.updatedAt!.getTime())[0];
    const resume =
      lastTouched && !lastTouched.completedAt
        ? lastTouched
        : (lessons.find((l) => !l.completedAt) ?? lessons[0]);
    return {
      percent: coursePercent(done, required.length),
      completedLessons: done,
      requiredLessons: required.length,
      resumeLesson: resume ? { id: resume.id, title: resume.title } : null,
    };
  }

  /** Course tree for the learning page; locked lessons are listed but their content is not sent. */
  async courseForLearner(user: CurrentUser | undefined, slug: string) {
    const course = await this.db
      .selectFrom('courses as c')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .select(['c.id', 'c.slug', 'c.status', 'v.id as versionId', 'v.title'])
      .where('c.slug', '=', slug)
      .executeTakeFirst();
    if (!course) throw notFound('Course');
    const access = await this.hasAccess(user, course.id);
    // BR-ACC-04: archived courses stay available to owners; guests only see published ones.
    if (course.status !== 'published' && !access) throw notFound('Course');
    const sections = await this.catalog.outline(course.versionId);
    const progress = user
      ? await this.db
          .selectFrom('lessonProgress')
          .select(['lessonKey', 'completedAt', 'lastPosition'])
          .where('userId', '=', user.id)
          .where(
            'lessonKey',
            'in',
            sections
              .flatMap((s) => s.lessons.map((l) => l.lessonKey))
              .concat(['00000000-0000-0000-0000-000000000000']),
          )
          .execute()
      : [];
    const withState = sections.map((s) => ({
      ...s,
      lessons: s.lessons.map((l) => {
        const p = progress.find((x) => x.lessonKey === l.lessonKey);
        return {
          ...l,
          locked: !access && !l.isFreePreview,
          completed: !!p?.completedAt,
          lastPosition: p?.lastPosition ?? 0,
        };
      }),
    }));
    const summary = user && access ? await this.versionProgress(user.id, course.versionId) : null;
    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      access,
      progress: summary,
      sections: withState,
    };
  }

  private async lessonWithCourse(lessonId: string) {
    const lesson = await this.db
      .selectFrom('lessons as l')
      .innerJoin('sections as s', 's.id', 'l.sectionId')
      .innerJoin('courseVersions as v', 'v.id', 's.courseVersionId')
      .innerJoin('courses as c', 'c.id', 'v.courseId')
      .leftJoin('mediaAssets as m', 'm.id', 'l.mediaAssetId')
      .select([
        'l.id',
        'l.lessonKey',
        'l.type',
        'l.title',
        'l.bodyMd',
        'l.chapters',
        'l.isFreePreview',
        'l.allowDownload',
        'c.id as courseId',
        'c.slug as courseSlug',
        'c.status as courseStatus',
        'c.currentVersionId',
        'v.id as versionId',
        'v.title as courseTitle',
        's.title as sectionTitle',
        'm.id as mediaId',
        'm.provider',
        'm.providerAssetId',
        'm.status as mediaStatus',
        'm.durationSeconds',
      ])
      .where('l.id', '=', lessonId)
      .executeTakeFirst();
    if (!lesson) throw notFound('Lesson');
    return lesson;
  }

  /** Returns the lesson only to someone allowed to see it; otherwise 404 (BR-SEC-08). */
  private async allowedLesson(user: CurrentUser | undefined, lessonId: string) {
    const lesson = await this.lessonWithCourse(lessonId);
    const staff = await this.isContentStaff(user, lesson.courseId);
    const isCurrent = lesson.versionId === lesson.currentVersionId;
    if (!staff && !isCurrent) throw notFound('Lesson');
    if (staff) return lesson;
    if (lesson.isFreePreview && lesson.courseStatus === 'published') return lesson;
    if (user && (await this.entitlements.canAccessCourse(user.id, lesson.courseId))) return lesson;
    throw notFound('Lesson');
  }

  async lesson(user: CurrentUser | undefined, lessonId: string) {
    const l = await this.allowedLesson(user, lessonId);
    const progress = user
      ? await this.db
          .selectFrom('lessonProgress')
          .select(['lastPosition', 'completedAt', 'watchedSeconds'])
          .where('userId', '=', user.id)
          .where('lessonKey', '=', l.lessonKey)
          .executeTakeFirst()
      : undefined;
    // Neighbours for "previous / next" navigation.
    const order = await this.db
      .selectFrom('lessons as l')
      .innerJoin('sections as s', 's.id', 'l.sectionId')
      .select(['l.id', 'l.title'])
      .where('s.courseVersionId', '=', l.versionId)
      .orderBy('s.position')
      .orderBy('l.position')
      .execute();
    const idx = order.findIndex((o) => o.id === l.id);
    return {
      id: l.id,
      lessonKey: l.lessonKey,
      type: l.type,
      title: l.title,
      bodyMd: l.bodyMd,
      chapters: l.chapters,
      sectionTitle: l.sectionTitle,
      course: { id: l.courseId, slug: l.courseSlug, title: l.courseTitle },
      durationSeconds: l.durationSeconds,
      hasVideo: l.type === 'video' && l.mediaStatus === 'ready',
      isFreePreview: l.isFreePreview,
      progress: progress
        ? {
            lastPosition: progress.lastPosition,
            completed: !!progress.completedAt,
            watchedSeconds: progress.watchedSeconds,
          }
        : null,
      prev: order[idx - 1] ?? null,
      next: order[idx + 1] ?? null,
    };
  }

  /**
   * LRN-02 / BR-ACC-05 / BR-ACC-06: signed, user-bound, expiring URL; at most N concurrent players,
   * the oldest player is stopped (not the account).
   */
  async playback(user: CurrentUser | undefined, lessonId: string, playerId: string) {
    const l = await this.allowedLesson(user, lessonId);
    if (l.type !== 'video' || l.mediaStatus !== 'ready' || !l.mediaId)
      throw rule('VIDEO_UNAVAILABLE', 'Video is not available');
    const viewer = user?.id ?? 'guest';
    let evicted = false;
    if (user) {
      const max = Number(await getSetting(this.db, 'max_video_devices', 2));
      const key = `play:${user.id}`;
      if (this.redis.status === 'wait') await this.redis.connect();
      const now = Date.now();
      await this.redis.zremrangebyscore(key, 0, now - PLAYBACK_STALE_MS);
      await this.redis.zadd(key, now, playerId);
      const count = await this.redis.zcard(key);
      if (count > max) {
        await this.redis.zremrangebyrank(key, 0, count - max - 1);
        evicted = true;
      }
      await this.redis.expire(key, 3600);
    }
    const exp = Math.floor(Date.now() / 1000) + PLAYBACK_URL_TTL;
    let url: string;
    let kind: 'mp4' | 'hls';
    if (l.provider === 'bunny' && this.media.bunny) {
      // Directory token on the CDN: covers the playlist and every segment, expires with the URL.
      url = this.media.bunny.playbackUrl(l.providerAssetId!, exp);
      kind = 'hls';
    } else if (l.provider === 'demo') {
      url = signMediaUrl(`/v1/media/demo/${l.mediaId}`, viewer, exp, this.config.authSecret);
      kind = 'mp4';
    } else {
      throw rule('VIDEO_PROVIDER_NOT_CONFIGURED', 'Video provider is not configured yet (C7)');
    }
    return {
      url,
      kind,
      expiresAt: new Date(exp * 1000),
      durationSeconds: l.durationSeconds,
      otherDeviceStopped: evicted,
    };
  }

  /** BR-LRN-03: batched heartbeat; idempotent merge of watched ranges; BR-LRN-01 completion. */
  async saveProgress(
    user: CurrentUser,
    lessonId: string,
    input: { playerId?: string; ranges: Range[]; position: number; completeDocument?: boolean },
  ) {
    const l = await this.allowedLesson(user, lessonId);
    let stopped = false;
    if (l.type === 'video' && input.playerId) {
      if (this.redis.status === 'wait') await this.redis.connect();
      const score = await this.redis.zscore(`play:${user.id}`, input.playerId);
      if (score === null) stopped = true;
      else await this.redis.zadd(`play:${user.id}`, Date.now(), input.playerId);
    }
    const existing = await this.db
      .selectFrom('lessonProgress')
      .select(['watchedRanges', 'completedAt'])
      .where('userId', '=', user.id)
      .where('lessonKey', '=', l.lessonKey)
      .executeTakeFirst();
    const duration = l.durationSeconds ?? undefined;
    const ranges = mergeRanges(
      (existing?.watchedRanges as Range[] | undefined) ?? [],
      input.ranges,
      duration,
    );
    const complete =
      !!existing?.completedAt ||
      (l.type === 'video' && duration !== undefined && isVideoComplete(ranges, duration)) ||
      (l.type === 'document' && input.completeDocument === true);
    const position = Math.max(0, Math.min(Math.floor(input.position), duration ?? 1_000_000));
    await this.db
      .insertInto('lessonProgress')
      .values({
        userId: user.id,
        lessonKey: l.lessonKey,
        watchedRanges: JSON.stringify(ranges),
        watchedSeconds: watchedSeconds(ranges),
        lastPosition: position,
        completedAt: complete ? new Date() : null,
      })
      .onConflict((oc) =>
        oc.columns(['userId', 'lessonKey']).doUpdateSet({
          watchedRanges: JSON.stringify(ranges),
          watchedSeconds: watchedSeconds(ranges),
          lastPosition: position,
          completedAt: complete ? sql`coalesce(lesson_progress.completed_at, now())` : null,
          updatedAt: new Date(),
        }),
      )
      .execute();
    return { completed: complete, watchedSeconds: watchedSeconds(ranges), stopped };
  }

  /** Resolves the file for a demo media id (staging provider). */
  async demoMediaFile(mediaId: string): Promise<string> {
    const m = await this.db
      .selectFrom('mediaAssets')
      .select(['providerAssetId', 'provider'])
      .where('id', '=', mediaId)
      .executeTakeFirst();
    if (!m || m.provider !== 'demo' || !/^[a-z0-9-]{1,80}$/.test(m.providerAssetId))
      throw notFound('Media');
    return `demo/${m.providerAssetId}.mp4`;
  }
}
