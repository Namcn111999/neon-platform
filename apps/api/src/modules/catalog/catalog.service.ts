import { Inject, Injectable } from '@nestjs/common';
import { audit, sql, type Db, type Tx } from '@neon/db';
import { slugify } from '@neon/shared';
import { randomUUID } from 'node:crypto';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { DB } from '../../platform/database/database.module';
import { conflict, forbidden, notFound, rule } from '../../platform/http/errors';

export interface DraftLesson {
  lessonKey?: string;
  type: 'video' | 'document';
  title: string;
  isFreePreview: boolean;
  requireComplete: boolean;
  mediaAssetId?: string | null;
  /** LRN-04: published library documents attached to the lesson. */
  documentIds?: string[];
  bodyMd?: string | null;
}
export interface DraftInput {
  title: string;
  summary?: string | null;
  descriptionMd?: string | null;
  outcomes: string[];
  card: { tone: string; z?: string; symbol?: string; formula?: string };
  taxonomyIds: string[];
  sections: { title: string; lessons: DraftLesson[] }[];
}

const STAFF_EDIT = ['editor', 'admin'];

/** Catalog (CAT-01..05) and public course pages (SEO-01..03). */
@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Db) {}

  taxonomy() {
    return this.db
      .selectFrom('taxonomyNodes')
      .select(['id', 'parentId', 'kind', 'slug', 'name', 'position'])
      .orderBy('kind')
      .orderBy('position')
      .execute();
  }

  /** Published courses only (CAT-03), with their sellable price if any (BR-PAY-16). */
  async listPublished(filter: {
    level?: string;
    grade?: string;
    examType?: string;
    topic?: string;
    price?: 'free' | 'under500' | '500to1000' | 'over1000';
    teacher?: string;
    q?: string;
    limit: number;
    offset: number;
  }) {
    let query = this.db
      .selectFrom('courses as c')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .leftJoin('productItems as pi', (j) =>
        j.onRef('pi.itemId', '=', 'c.id').on('pi.itemType', '=', 'course'),
      )
      .leftJoin('sellableProducts as sp', (j) =>
        j.onRef('sp.id', '=', 'pi.productId').on('sp.type', '=', 'course'),
      )
      .select([
        'c.id',
        'c.slug',
        'v.title',
        'v.summary',
        'v.card',
        'v.publishedAt',
        'sp.id as productId',
        'sp.price',
        'sp.listAmount',
        'sp.accessDays',
        sql<number>`(select count(*)::int from lessons l join sections s on s.id = l.section_id where s.course_version_id = v.id)`.as(
          'lessonCount',
        ),
        sql<boolean>`exists(select 1 from lessons l join sections s on s.id = l.section_id where s.course_version_id = v.id and l.is_free_preview)`.as(
          'hasPreview',
        ),
        sql<
          string[]
        >`coalesce((select array_agg(t.name order by t.kind, t.position) from course_taxonomy ct join taxonomy_nodes t on t.id = ct.node_id where ct.course_id = c.id), '{}')`.as(
          'tags',
        ),
        sql<
          string[]
        >`coalesce((select array_agg(u.display_name) from course_authors ca join users u on u.id = ca.user_id where ca.course_id = c.id), '{}')`.as(
          'authors',
        ),
      ])
      .where('c.status', '=', 'published');
    // SRC-02: price bands (integer VND) and teacher.
    if (filter.price === 'free') query = query.where('sp.price', '=', 0n);
    if (filter.price === 'under500')
      query = query.where('sp.price', '>', 0n).where('sp.price', '<', 500_000n);
    if (filter.price === '500to1000')
      query = query.where('sp.price', '>=', 500_000n).where('sp.price', '<=', 1_000_000n);
    if (filter.price === 'over1000') query = query.where('sp.price', '>', 1_000_000n);
    if (filter.teacher) {
      query = query.where(({ exists, selectFrom }) =>
        exists(
          selectFrom('courseAuthors as ca')
            .select('ca.courseId')
            .whereRef('ca.courseId', '=', 'c.id')
            .where('ca.userId', '=', filter.teacher!),
        ),
      );
    }
    for (const slug of [filter.level, filter.grade, filter.examType, filter.topic].filter(
      Boolean,
    ) as string[]) {
      query = query.where(({ exists, selectFrom }) =>
        exists(
          selectFrom('courseTaxonomy as ct')
            .innerJoin('taxonomyNodes as t', 't.id', 'ct.nodeId')
            .select('ct.courseId')
            .whereRef('ct.courseId', '=', 'c.id')
            .where('t.slug', '=', slug),
        ),
      );
    }
    if (filter.q) {
      const like = `%${filter.q.replace(/[%_\\]/g, '\\$&')}%`;
      query = query.where((eb) =>
        eb.or([
          sql<boolean>`unaccent_lower(v.title) like unaccent_lower(${like})`,
          sql<boolean>`unaccent_lower(coalesce(v.summary,'')) like unaccent_lower(${like})`,
        ]),
      );
    }
    const rows = await query
      .orderBy('v.publishedAt', 'desc')
      .limit(filter.limit + 1)
      .offset(filter.offset)
      .execute();
    return { items: rows.slice(0, filter.limit), hasMore: rows.length > filter.limit };
  }

  /** Teachers with at least one published course (SRC-02 filter options). */
  teachers() {
    return this.db
      .selectFrom('courseAuthors as ca')
      .innerJoin('courses as c', 'c.id', 'ca.courseId')
      .innerJoin('users as u', 'u.id', 'ca.userId')
      .select(['u.id', 'u.displayName'])
      .distinct()
      .where('c.status', '=', 'published')
      .orderBy('u.displayName')
      .execute();
  }

  async publishedBySlug(slug: string) {
    const course = await this.db
      .selectFrom('courses as c')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .select([
        'c.id',
        'c.slug',
        'c.status',
        'v.id as versionId',
        'v.title',
        'v.summary',
        'v.descriptionMd',
        'v.card',
        'v.outcomes',
        'v.seo',
        'v.publishedAt',
      ])
      .where('c.slug', '=', slug)
      .executeTakeFirst();
    // Archived courses stay reachable for owners through /learn, not on public pages.
    if (!course || course.status !== 'published') throw notFound('Course');
    const [sections, tags, authors, product] = await Promise.all([
      this.outline(course.versionId),
      this.db
        .selectFrom('courseTaxonomy as ct')
        .innerJoin('taxonomyNodes as t', 't.id', 'ct.nodeId')
        .select(['t.id', 't.kind', 't.slug', 't.name'])
        .where('ct.courseId', '=', course.id)
        .orderBy('t.kind')
        .execute(),
      this.db
        .selectFrom('courseAuthors as ca')
        .innerJoin('users as u', 'u.id', 'ca.userId')
        .select(['u.displayName'])
        .where('ca.courseId', '=', course.id)
        .execute(),
      this.sellableProductForCourse(course.id),
    ]);
    return {
      ...course,
      sections,
      tags,
      authors: authors.map((a) => a.displayName),
      product: product ?? null,
    };
  }

  async sellableProductForCourse(courseId: string) {
    return this.db
      .selectFrom('productItems as pi')
      .innerJoin('sellableProducts as sp', 'sp.id', 'pi.productId')
      .select(['sp.id', 'sp.name', 'sp.price', 'sp.listAmount', 'sp.accessDays'])
      .where('pi.itemType', '=', 'course')
      .where('pi.itemId', '=', courseId)
      .where('sp.type', '=', 'course')
      .executeTakeFirst();
  }

  /** Lesson outline without paid content (SEO-06: bots only see the introduction). */
  async outline(versionId: string) {
    const rows = await this.db
      .selectFrom('sections as s')
      .leftJoin('lessons as l', 'l.sectionId', 's.id')
      .leftJoin('mediaAssets as m', 'm.id', 'l.mediaAssetId')
      .select([
        's.id as sectionId',
        's.title as sectionTitle',
        's.position as sectionPosition',
        'l.id as lessonId',
        'l.lessonKey',
        'l.title as lessonTitle',
        'l.type',
        'l.position as lessonPosition',
        'l.isFreePreview',
        'l.requireComplete',
        'm.durationSeconds',
      ])
      .where('s.courseVersionId', '=', versionId)
      .orderBy('s.position')
      .orderBy('l.position')
      .execute();
    const sections: {
      id: string;
      title: string;
      lessons: {
        id: string;
        lessonKey: string;
        title: string;
        type: string;
        isFreePreview: boolean;
        requireComplete: boolean;
        durationSeconds: number | null;
      }[];
    }[] = [];
    for (const r of rows) {
      let section = sections.find((s) => s.id === r.sectionId);
      if (!section) {
        section = { id: r.sectionId, title: r.sectionTitle, lessons: [] };
        sections.push(section);
      }
      if (r.lessonId && r.lessonKey && r.lessonTitle && r.type) {
        section.lessons.push({
          id: r.lessonId,
          lessonKey: r.lessonKey,
          title: r.lessonTitle,
          type: r.type,
          isFreePreview: !!r.isFreePreview,
          requireComplete: !!r.requireComplete,
          durationSeconds: r.durationSeconds ?? null,
        });
      }
    }
    return sections;
  }

  async publishedSlugs() {
    return this.db
      .selectFrom('courses as c')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .select(['c.slug', 'v.publishedAt'])
      .where('c.status', '=', 'published')
      .orderBy('v.publishedAt', 'desc')
      .limit(5000)
      .execute();
  }

  // ---------- authoring (teacher, editor) ----------

  private isStaffEditor(user: CurrentUser) {
    return user.roles.some((r) => STAFF_EDIT.includes(r));
  }

  /** Matrix note 7: teachers only touch courses they author; editors/admins all. 404 otherwise (BR-SEC-08). */
  async assertCanEdit(user: CurrentUser, courseId: string): Promise<void> {
    if (this.isStaffEditor(user)) {
      const exists = await this.db
        .selectFrom('courses')
        .select('id')
        .where('id', '=', courseId)
        .executeTakeFirst();
      if (!exists) throw notFound('Course');
      return;
    }
    const author = await this.db
      .selectFrom('courseAuthors')
      .select('courseId')
      .where('courseId', '=', courseId)
      .where('userId', '=', user.id)
      .executeTakeFirst();
    if (!author) throw notFound('Course');
  }

  async myCourses(user: CurrentUser) {
    let q = this.db
      .selectFrom('courses as c')
      .leftJoin('courseVersions as pub', 'pub.id', 'c.currentVersionId')
      .leftJoin('courseVersions as d', (j) =>
        j.onRef('d.courseId', '=', 'c.id').on('d.state', 'in', ['draft', 'in_review']),
      )
      .select([
        'c.id',
        'c.slug',
        'c.status',
        'c.updatedAt',
        sql<string>`coalesce(d.title, pub.title)`.as('title'),
        'd.state as draftState',
        'pub.publishedAt',
      ]);
    if (!this.isStaffEditor(user)) {
      q = q.where(({ exists, selectFrom }) =>
        exists(
          selectFrom('courseAuthors as ca')
            .select('ca.courseId')
            .whereRef('ca.courseId', '=', 'c.id')
            .where('ca.userId', '=', user.id),
        ),
      );
    }
    return q.orderBy('c.updatedAt', 'desc').limit(100).execute();
  }

  async createCourse(user: CurrentUser, title: string) {
    const base = slugify(title) || 'khoa-hoc';
    return this.db.transaction().execute(async (tx) => {
      let slug = base;
      for (
        let i = 2;
        await tx.selectFrom('courses').select('id').where('slug', '=', slug).executeTakeFirst();
        i++
      )
        slug = `${base}-${i}`;
      const course = await tx
        .insertInto('courses')
        .values({ slug, createdBy: user.id })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('courseVersions')
        .values({ courseId: course.id, versionNo: 1, title })
        .execute();
      await tx
        .insertInto('courseAuthors')
        .values({ courseId: course.id, userId: user.id })
        .execute();
      return { id: course.id, slug };
    });
  }

  /** Editable view: the open draft, or the published version when no draft exists yet. */
  async authoringView(user: CurrentUser, courseId: string) {
    await this.assertCanEdit(user, courseId);
    const course = await this.db
      .selectFrom('courses')
      .selectAll()
      .where('id', '=', courseId)
      .executeTakeFirstOrThrow();
    const version =
      (await this.db
        .selectFrom('courseVersions')
        .selectAll()
        .where('courseId', '=', courseId)
        .where('state', 'in', ['draft', 'in_review'])
        .executeTakeFirst()) ??
      (course.currentVersionId
        ? await this.db
            .selectFrom('courseVersions')
            .selectAll()
            .where('id', '=', course.currentVersionId)
            .executeTakeFirst()
        : undefined);
    if (!version) throw notFound('Course version');
    const lessons = await this.db
      .selectFrom('sections as s')
      .innerJoin('lessons as l', 'l.sectionId', 's.id')
      .select([
        's.id as sectionId',
        'l.id',
        'l.lessonKey',
        'l.type',
        'l.title',
        'l.position',
        'l.isFreePreview',
        'l.requireComplete',
        'l.mediaAssetId',
        'l.bodyMd',
        sql<
          string[]
        >`coalesce((select array_agg(lf.document_id order by lf.position) from lesson_files lf where lf.lesson_id = l.id), '{}')`.as(
          'documentIds',
        ),
      ])
      .where('s.courseVersionId', '=', version.id)
      .orderBy('l.position')
      .execute();
    const sections = await this.db
      .selectFrom('sections')
      .select(['id', 'title', 'position'])
      .where('courseVersionId', '=', version.id)
      .orderBy('position')
      .execute();
    const taxonomy = await this.db
      .selectFrom('courseTaxonomy')
      .select('nodeId')
      .where('courseId', '=', courseId)
      .execute();
    const lastReject = await this.db
      .selectFrom('auditLogs')
      .select(['reason', 'createdAt'])
      .where('objectType', '=', 'course')
      .where('objectId', '=', courseId)
      .where('action', '=', 'course.reject')
      .orderBy('createdAt', 'desc')
      .executeTakeFirst();
    return {
      course: { id: course.id, slug: course.slug, status: course.status },
      version: {
        id: version.id,
        versionNo: version.versionNo,
        state: version.state,
        title: version.title,
        summary: version.summary,
        descriptionMd: version.descriptionMd,
        outcomes: version.outcomes,
        card: version.card,
      },
      taxonomyIds: taxonomy.map((t) => t.nodeId),
      sections: sections.map((s) => ({
        ...s,
        lessons: lessons.filter((l) => l.sectionId === s.id),
      })),
      lastRejectReason: version.state === 'draft' ? (lastReject?.reason ?? null) : null,
    };
  }

  /** Save the whole draft tree (CAT-04: published versions are never modified). */
  async saveDraft(user: CurrentUser, courseId: string, input: DraftInput) {
    await this.assertCanEdit(user, courseId);
    await this.db.transaction().execute(async (tx) => {
      const version = await this.openDraft(tx, courseId);
      if (version.state === 'in_review')
        throw conflict('COURSE_IN_REVIEW', 'The course is waiting for review');
      await tx
        .updateTable('courseVersions')
        .set({
          title: input.title,
          summary: input.summary ?? null,
          descriptionMd: input.descriptionMd ?? null,
          outcomes: input.outcomes,
          card: JSON.stringify(input.card),
        })
        .where('id', '=', version.id)
        .execute();
      if (input.taxonomyIds.length > 0) {
        const valid = await tx
          .selectFrom('taxonomyNodes')
          .select('id')
          .where('id', 'in', input.taxonomyIds)
          .execute();
        if (valid.length !== new Set(input.taxonomyIds).size)
          throw rule('TAXONOMY_INVALID', 'Unknown taxonomy node');
      }
      await tx.deleteFrom('courseTaxonomy').where('courseId', '=', courseId).execute();
      if (input.taxonomyIds.length > 0) {
        await tx
          .insertInto('courseTaxonomy')
          .values([...new Set(input.taxonomyIds)].map((nodeId) => ({ courseId, nodeId })))
          .execute();
      }
      const mediaIds = input.sections
        .flatMap((s) => s.lessons.map((l) => l.mediaAssetId))
        .filter(Boolean) as string[];
      if (mediaIds.length > 0) {
        const found = await tx
          .selectFrom('mediaAssets')
          .select('id')
          .where('id', 'in', mediaIds)
          .execute();
        if (found.length !== new Set(mediaIds).size) throw rule('MEDIA_INVALID', 'Unknown video');
      }
      const docIds = [
        ...new Set(input.sections.flatMap((s) => s.lessons.flatMap((l) => l.documentIds ?? []))),
      ];
      if (docIds.length > 0) {
        const found = await tx
          .selectFrom('documents')
          .select('id')
          .where('id', 'in', docIds)
          .where('status', '=', 'published')
          .execute();
        if (found.length !== docIds.length)
          throw rule('DOCUMENT_INVALID', 'Only published documents can be attached');
      }
      await tx.deleteFrom('sections').where('courseVersionId', '=', version.id).execute();
      for (const [si, section] of input.sections.entries()) {
        const s = await tx
          .insertInto('sections')
          .values({ courseVersionId: version.id, title: section.title, position: si })
          .returning('id')
          .executeTakeFirstOrThrow();
        if (section.lessons.length === 0) continue;
        const inserted = await tx
          .insertInto('lessons')
          .values(
            section.lessons.map((l, li) => ({
              sectionId: s.id,
              lessonKey: l.lessonKey ?? randomUUID(), // stable key keeps progress across versions (BR-ACC-03)
              type: l.type,
              title: l.title,
              position: li,
              isFreePreview: l.isFreePreview,
              requireComplete: l.requireComplete,
              mediaAssetId: l.type === 'video' ? (l.mediaAssetId ?? null) : null,
              bodyMd: l.bodyMd ?? null,
            })),
          )
          .returning(['id', 'position'])
          .execute();
        const links = inserted.flatMap((row) =>
          [...new Set(section.lessons[row.position]?.documentIds ?? [])].map((documentId, i) => ({
            lessonId: row.id,
            documentId,
            position: i,
          })),
        );
        if (links.length > 0) await tx.insertInto('lessonFiles').values(links).execute();
      }
      await tx
        .updateTable('courses')
        .set({ updatedAt: new Date() })
        .where('id', '=', courseId)
        .execute();
    });
    return this.authoringView(user, courseId);
  }

  /** Returns the open draft, cloning the published version into a new draft if needed. */
  private async openDraft(tx: Tx, courseId: string) {
    const open = await tx
      .selectFrom('courseVersions')
      .selectAll()
      .where('courseId', '=', courseId)
      .where('state', 'in', ['draft', 'in_review'])
      .forUpdate()
      .executeTakeFirst();
    if (open) return open;
    const course = await tx
      .selectFrom('courses')
      .select('currentVersionId')
      .where('id', '=', courseId)
      .executeTakeFirstOrThrow();
    const current = await tx
      .selectFrom('courseVersions')
      .selectAll()
      .where('id', '=', course.currentVersionId!)
      .executeTakeFirstOrThrow();
    const max = await tx
      .selectFrom('courseVersions')
      .select(sql<number>`max(version_no)`.as('n'))
      .where('courseId', '=', courseId)
      .executeTakeFirstOrThrow();
    return tx
      .insertInto('courseVersions')
      .values({
        courseId,
        versionNo: Number(max.n) + 1,
        title: current.title,
        summary: current.summary,
        descriptionMd: current.descriptionMd,
        coverFileId: current.coverFileId,
        seo: JSON.stringify(current.seo),
        card: JSON.stringify(current.card),
        outcomes: current.outcomes,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async submitForReview(user: CurrentUser, courseId: string) {
    await this.assertCanEdit(user, courseId);
    await this.db.transaction().execute(async (tx) => {
      const version = await tx
        .selectFrom('courseVersions')
        .selectAll()
        .where('courseId', '=', courseId)
        .where('state', '=', 'draft')
        .forUpdate()
        .executeTakeFirst();
      if (!version) throw conflict('NO_DRAFT', 'There is no draft to submit');
      const lessons = await tx
        .selectFrom('lessons as l')
        .innerJoin('sections as s', 's.id', 'l.sectionId')
        .leftJoin('mediaAssets as m', 'm.id', 'l.mediaAssetId')
        .select(['l.title', 'l.type', 'm.status as mediaStatus', 'l.bodyMd'])
        .where('s.courseVersionId', '=', version.id)
        .execute();
      const problems: string[] = [];
      if (lessons.length === 0) problems.push('NO_LESSONS');
      for (const l of lessons) {
        if (l.type === 'video' && l.mediaStatus !== 'ready')
          problems.push(`VIDEO_NOT_READY:${l.title}`);
        if (l.type === 'document' && !l.bodyMd?.trim()) problems.push(`EMPTY_DOCUMENT:${l.title}`);
      }
      if (problems.length > 0)
        throw rule('COURSE_INCOMPLETE', 'The course is not ready for review', { problems });
      await tx
        .updateTable('courseVersions')
        .set({ state: 'in_review' })
        .where('id', '=', version.id)
        .execute();
      await tx
        .updateTable('courses')
        .set({ status: sql`CASE WHEN status = 'published' THEN 'published' ELSE 'in_review' END` })
        .where('id', '=', courseId)
        .execute();
    });
  }

  reviewQueue() {
    return this.db
      .selectFrom('courseVersions as v')
      .innerJoin('courses as c', 'c.id', 'v.courseId')
      .select([
        'c.id',
        'c.slug',
        'v.title',
        'v.versionNo',
        'v.createdAt',
        sql<boolean>`c.current_version_id is not null`.as('isUpdate'),
      ])
      .where('v.state', '=', 'in_review')
      .orderBy('v.createdAt')
      .limit(100)
      .execute();
  }

  /** Editors publish (matrix), creating an immutable version (ADR-07); audited (BR-SEC-05). */
  async publish(user: CurrentUser, courseId: string, ip?: string) {
    await this.db.transaction().execute(async (tx) => {
      const version = await tx
        .selectFrom('courseVersions')
        .selectAll()
        .where('courseId', '=', courseId)
        .where('state', '=', 'in_review')
        .forUpdate()
        .executeTakeFirst();
      if (!version) throw conflict('NOT_IN_REVIEW', 'No version waiting for review');
      const course = await tx
        .selectFrom('courses')
        .selectAll()
        .where('id', '=', courseId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (course.createdBy === user.id && !user.roles.includes('admin'))
        throw forbidden('You cannot approve your own course');
      if (course.currentVersionId) {
        await tx
          .updateTable('courseVersions')
          .set({ state: 'superseded' })
          .where('id', '=', course.currentVersionId)
          .execute();
      }
      await tx
        .updateTable('courseVersions')
        .set({ state: 'published', publishedAt: new Date(), reviewedBy: user.id })
        .where('id', '=', version.id)
        .execute();
      await tx
        .updateTable('courses')
        .set({ status: 'published', currentVersionId: version.id })
        .where('id', '=', courseId)
        .execute();
      await audit(tx, {
        actorId: user.id,
        actorIp: ip,
        action: 'course.publish',
        objectType: 'course',
        objectId: courseId,
        after: { versionNo: version.versionNo },
      });
    });
  }

  async reject(user: CurrentUser, courseId: string, reason: string, ip?: string) {
    await this.db.transaction().execute(async (tx) => {
      const version = await tx
        .selectFrom('courseVersions')
        .select(['id', 'versionNo'])
        .where('courseId', '=', courseId)
        .where('state', '=', 'in_review')
        .forUpdate()
        .executeTakeFirst();
      if (!version) throw conflict('NOT_IN_REVIEW', 'No version waiting for review');
      await tx
        .updateTable('courseVersions')
        .set({ state: 'draft' })
        .where('id', '=', version.id)
        .execute();
      await tx
        .updateTable('courses')
        .set({ status: sql`CASE WHEN current_version_id IS NULL THEN 'draft' ELSE status END` })
        .where('id', '=', courseId)
        .execute();
      await audit(tx, {
        actorId: user.id,
        actorIp: ip,
        action: 'course.reject',
        objectType: 'course',
        objectId: courseId,
        reason,
        after: { versionNo: version.versionNo },
      });
    });
  }

  async archive(user: CurrentUser, courseId: string, reason: string, ip?: string) {
    await this.db.transaction().execute(async (tx) => {
      const res = await tx
        .updateTable('courses')
        .set({ status: 'archived' })
        .where('id', '=', courseId)
        .where('status', '=', 'published')
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) === 0)
        throw conflict('NOT_PUBLISHED', 'Only published courses can be archived');
      await audit(tx, {
        actorId: user.id,
        actorIp: ip,
        action: 'course.archive',
        objectType: 'course',
        objectId: courseId,
        reason,
      });
    });
  }

  mediaLibrary(user: CurrentUser) {
    let q = this.db
      .selectFrom('mediaAssets')
      .select([
        'id',
        'provider',
        'status',
        'durationSeconds',
        'providerAssetId',
        'title',
        'createdAt',
      ]);
    if (!this.isStaffEditor(user))
      q = q.where((eb) => eb.or([eb('uploadedBy', '=', user.id), eb('uploadedBy', 'is', null)]));
    return q.orderBy('createdAt', 'desc').limit(200).execute();
  }
}
