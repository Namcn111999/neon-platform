import { Inject, Injectable } from '@nestjs/common';
import { audit, emitEvent, getSetting, sql, type Db } from '@neon/db';
import { slugify } from '@neon/shared';
import type { Storage } from '@neon/storage';
import { randomUUID } from 'node:crypto';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { DB } from '../../platform/database/database.module';
import { AppError, conflict, forbidden, notFound, rule } from '../../platform/http/errors';
import { EntitlementService } from '../commerce/entitlement.service';

export const STORAGE = Symbol('STORAGE');

export interface DocumentInput {
  title: string;
  description: string | null;
  accessLevel: 'public' | 'login' | 'course';
  licenseStatus: 'unknown' | 'own_work' | 'licensed' | 'public_domain';
  allowDownload: boolean;
  grade: number | null;
  taxonomyIds: string[];
}

const EDITABLE = ['draft', 'rejected'];
const isStaff = (u?: CurrentUser) =>
  !!u && (u.roles.includes('editor') || u.roles.includes('admin'));

/** Library (DOC-01..03, DOC-05, DOC-07, LRN-04, ADM-08, BR-DOC-01). */
@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly entitlements: EntitlementService,
  ) {}

  // ---------------- access ----------------

  /** DOC-01: public, signed-in, course owners (attached to a lesson of a course they can learn), or paid. */
  async canView(
    user: CurrentUser | undefined,
    doc: {
      id: string;
      status: string;
      accessLevel: string;
      productId: string | null;
      uploadedBy: string;
    },
  ): Promise<boolean> {
    if (user && (isStaff(user) || doc.uploadedBy === user.id)) return true;
    if (doc.status !== 'published') return false;
    if (doc.accessLevel === 'public') return true;
    if (!user) return false;
    if (doc.accessLevel === 'login') return true;
    if (doc.accessLevel === 'paid') {
      if (!doc.productId) return false;
      const e = await this.db
        .selectFrom('entitlements')
        .select('id')
        .where('beneficiaryId', '=', user.id)
        .where('productId', '=', doc.productId)
        .where('revokedAt', 'is', null)
        .where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', new Date())]))
        .executeTakeFirst();
      return !!e;
    }
    // 'course': any course whose current version attaches this document and that the user can learn.
    const courses = await this.db
      .selectFrom('lessonFiles as lf')
      .innerJoin('lessons as l', 'l.id', 'lf.lessonId')
      .innerJoin('sections as s', 's.id', 'l.sectionId')
      .innerJoin('courses as c', 'c.currentVersionId', 's.courseVersionId')
      .select('c.id')
      .distinct()
      .where('lf.documentId', '=', doc.id)
      .execute();
    for (const c of courses)
      if (await this.entitlements.canAccessCourse(user.id, c.id)) return true;
    return false;
  }

  // ---------------- public ----------------

  async listPublished(f: { q?: string; grade?: number; limit: number; offset: number }) {
    let q = this.db
      .selectFrom('documents as d')
      .leftJoin('sellableProducts as sp', 'sp.id', 'd.productId')
      .select([
        'd.id',
        'd.slug',
        'd.title',
        'd.description',
        'd.accessLevel',
        'd.grade',
        'd.publishedAt',
        'sp.price',
        sql<
          string[]
        >`coalesce((select array_agg(t.name order by t.kind) from document_taxonomy dt join taxonomy_nodes t on t.id = dt.node_id where dt.document_id = d.id), '{}')`.as(
          'tags',
        ),
      ])
      .where('d.status', '=', 'published');
    if (f.grade) q = q.where('d.grade', '=', f.grade);
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, '\\$&')}%`;
      q = q.where(
        sql<boolean>`unaccent_lower(d.title || ' ' || coalesce(d.description, '')) like unaccent_lower(${like})`,
      );
    }
    const rows = await q
      .orderBy('d.publishedAt', 'desc')
      .limit(f.limit + 1)
      .offset(f.offset)
      .execute();
    return { items: rows.slice(0, f.limit), hasMore: rows.length > f.limit };
  }

  private async bySlug(slug: string) {
    return this.db.selectFrom('documents').selectAll().where('slug', '=', slug).executeTakeFirst();
  }

  /** Detail: metadata is visible for published documents (SEO); files only with access. */
  async detail(user: CurrentUser | undefined, slug: string) {
    const doc = await this.bySlug(slug);
    if (!doc) throw notFound('Document');
    const own = !!user && (isStaff(user) || doc.uploadedBy === user.id);
    if (doc.status !== 'published' && !own) throw notFound('Document');
    const canView = await this.canView(user, doc);
    const files = await this.db
      .selectFrom('documentFiles as df')
      .innerJoin('files as f', 'f.id', 'df.fileId')
      .select(['f.id', 'f.originalName', 'f.sizeBytes', 'f.scanStatus', 'f.mime'])
      .where('df.documentId', '=', doc.id)
      .orderBy('df.position')
      .execute();
    const product = doc.productId
      ? await this.db
          .selectFrom('sellableProducts')
          .select(['id', 'name', 'price', 'listAmount', 'accessDays'])
          .where('id', '=', doc.productId)
          .executeTakeFirst()
      : undefined;
    const tags = await this.db
      .selectFrom('documentTaxonomy as dt')
      .innerJoin('taxonomyNodes as t', 't.id', 'dt.nodeId')
      .select(['t.id', 't.kind', 't.name', 't.slug'])
      .where('dt.documentId', '=', doc.id)
      .execute();
    return {
      id: doc.id,
      slug: doc.slug,
      title: doc.title,
      description: doc.description,
      accessLevel: doc.accessLevel,
      licenseStatus: own ? doc.licenseStatus : undefined,
      status: own ? doc.status : 'published',
      rejectReason: own ? doc.rejectReason : null,
      grade: doc.grade,
      allowDownload: doc.allowDownload,
      publishedAt: doc.publishedAt,
      canView,
      editable: own && EDITABLE.includes(doc.status),
      product: product ?? null,
      tags,
      taxonomyIds: tags.map((t) => t.id),
      files: files
        .filter((f) => own || f.scanStatus === 'clean')
        .map((f) => ({
          id: f.id,
          name: f.originalName,
          size: Number(f.sizeBytes),
          scanStatus: own ? f.scanStatus : undefined,
        })),
    };
  }

  /** LRN-04 view inline; download only when allowed; DOC-05 log + daily cap for downloads. */
  async fileUrl(
    user: CurrentUser | undefined,
    slug: string,
    fileId: string,
    disposition: 'inline' | 'attachment',
  ) {
    const doc = await this.bySlug(slug);
    if (!doc || !(await this.canView(user, doc))) throw notFound('Document');
    const file = await this.db
      .selectFrom('documentFiles as df')
      .innerJoin('files as f', 'f.id', 'df.fileId')
      .select(['f.storageKey', 'f.originalName', 'f.mime', 'f.scanStatus'])
      .where('df.documentId', '=', doc.id)
      .where('f.id', '=', fileId)
      .executeTakeFirst();
    // BR-SEC-04: nothing is served before it was scanned clean.
    if (!file || file.scanStatus !== 'clean') throw notFound('File');
    const own = !!user && (isStaff(user) || doc.uploadedBy === user.id);
    if (disposition === 'attachment') {
      if (!doc.allowDownload && !own) throw forbidden('Download is not allowed for this document');
      if (!user) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to download');
      if (!own) {
        const limit = Number(await getSetting(this.db, 'doc_daily_download_limit', 30));
        const today = await this.db
          .selectFrom('documentDownloads')
          .select(sql<number>`count(*)::int`.as('n'))
          .where('userId', '=', user.id)
          .where('downloadedAt', '>', new Date(Date.now() - 86_400_000))
          .executeTakeFirstOrThrow();
        if (today.n >= limit)
          throw new AppError(429, 'DOWNLOAD_LIMIT', 'Daily download limit reached', { limit });
        await this.db
          .insertInto('documentDownloads')
          .values({ documentId: doc.id, userId: user.id })
          .execute();
      }
    }
    const url = await this.storage.presignGet(file.storageKey, {
      filename: file.originalName,
      disposition,
      mime: file.mime,
      ttlSeconds: 300,
    });
    return { url };
  }

  // ---------------- authoring ----------------

  private async own(user: CurrentUser, id: string) {
    const doc = await this.db
      .selectFrom('documents')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!doc || (!isStaff(user) && doc.uploadedBy !== user.id)) throw notFound('Document');
    return doc;
  }

  mine(user: CurrentUser) {
    let q = this.db
      .selectFrom('documents as d')
      .select([
        'd.id',
        'd.slug',
        'd.title',
        'd.status',
        'd.accessLevel',
        'd.updatedAt',
        sql<number>`(select count(*)::int from document_files df where df.document_id = d.id)`.as(
          'fileCount',
        ),
      ]);
    if (!isStaff(user)) q = q.where('d.uploadedBy', '=', user.id);
    return q.orderBy('d.updatedAt', 'desc').limit(200).execute();
  }

  async create(user: CurrentUser, input: DocumentInput) {
    const base = slugify(input.title) || 'tai-lieu';
    return this.db.transaction().execute(async (tx) => {
      let slug = base;
      for (
        let i = 2;
        await tx.selectFrom('documents').select('id').where('slug', '=', slug).executeTakeFirst();
        i++
      )
        slug = `${base}-${i}`;
      const doc = await tx
        .insertInto('documents')
        .values({
          slug,
          title: input.title,
          description: input.description,
          accessLevel: input.accessLevel,
          licenseStatus: input.licenseStatus,
          allowDownload: input.allowDownload,
          grade: input.grade,
          uploadedBy: user.id,
        })
        .returning(['id', 'slug'])
        .executeTakeFirstOrThrow();
      await this.setTaxonomy(tx as unknown as Db, doc.id, input.taxonomyIds);
      return doc;
    });
  }

  private async setTaxonomy(db: Db, docId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length > 0) {
      const ok = await db
        .selectFrom('taxonomyNodes')
        .select('id')
        .where('id', 'in', unique)
        .execute();
      if (ok.length !== unique.length) throw rule('TAXONOMY_INVALID', 'Unknown taxonomy node');
    }
    await db.deleteFrom('documentTaxonomy').where('documentId', '=', docId).execute();
    if (unique.length > 0)
      await db
        .insertInto('documentTaxonomy')
        .values(unique.map((nodeId) => ({ documentId: docId, nodeId })))
        .execute();
  }

  async update(user: CurrentUser, id: string, input: DocumentInput) {
    const doc = await this.own(user, id);
    if (!EDITABLE.includes(doc.status))
      throw conflict('DOCUMENT_LOCKED', 'Only drafts or rejected documents can be edited');
    await this.db.transaction().execute(async (tx) => {
      await tx
        .updateTable('documents')
        .set({
          title: input.title,
          description: input.description,
          // A paid document keeps its product link; finance changes it.
          accessLevel: doc.accessLevel === 'paid' ? 'paid' : input.accessLevel,
          licenseStatus: input.licenseStatus,
          allowDownload: input.allowDownload,
          grade: input.grade,
        })
        .where('id', '=', id)
        .execute();
      await this.setTaxonomy(tx as unknown as Db, id, input.taxonomyIds);
    });
  }

  /** DOC-02/03: reserve a random key and hand out a signed upload URL (PDF only, size capped). */
  async startUpload(
    user: CurrentUser,
    id: string,
    input: { fileName: string; mime: string; size: number },
  ) {
    const doc = await this.own(user, id);
    if (!EDITABLE.includes(doc.status))
      throw conflict('DOCUMENT_LOCKED', 'Only drafts or rejected documents can be edited');
    if (input.mime !== 'application/pdf' || !/\.pdf$/i.test(input.fileName))
      throw rule('FILE_TYPE_NOT_ALLOWED', 'Only PDF files are accepted');
    const maxMb = Number(await getSetting(this.db, 'doc_max_file_mb', 50));
    if (input.size <= 0 || input.size > maxMb * 1024 * 1024)
      throw rule('FILE_TOO_LARGE', 'File is too large', { maxMb });
    const count = await this.db
      .selectFrom('documentFiles')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('documentId', '=', id)
      .executeTakeFirstOrThrow();
    if (count.n >= 10) throw rule('TOO_MANY_FILES', 'At most 10 files per document');
    const key = `docs/${randomUUID()}.pdf`;
    const file = await this.db.transaction().execute(async (tx) => {
      const f = await tx
        .insertInto('files')
        .values({
          ownerId: user.id,
          purpose: 'document',
          storageKey: key,
          originalName: input.fileName.slice(0, 200),
          mime: 'application/pdf',
          sizeBytes: input.size,
          scanStatus: 'awaiting_upload',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('documentFiles')
        .values({ documentId: id, fileId: f.id, position: count.n })
        .execute();
      return f;
    });
    return {
      fileId: file.id,
      upload: await this.storage.presignPut(key, 'application/pdf', input.size),
    };
  }

  /** After the browser upload: check the object really exists with the declared size, then queue the scan. */
  async completeUpload(user: CurrentUser, id: string, fileId: string) {
    await this.own(user, id);
    const f = await this.db
      .selectFrom('documentFiles as df')
      .innerJoin('files as fi', 'fi.id', 'df.fileId')
      .select(['fi.id', 'fi.storageKey', 'fi.sizeBytes', 'fi.scanStatus'])
      .where('df.documentId', '=', id)
      .where('fi.id', '=', fileId)
      .executeTakeFirst();
    if (!f) throw notFound('File');
    if (f.scanStatus !== 'awaiting_upload') return { scanStatus: f.scanStatus };
    const head = await this.storage.head(f.storageKey);
    if (!head || head.size !== Number(f.sizeBytes))
      throw rule('UPLOAD_INCOMPLETE', 'The upload did not finish');
    await this.db.transaction().execute(async (tx) => {
      await tx
        .updateTable('files')
        .set({ scanStatus: 'pending', uploadedAt: new Date() })
        .where('id', '=', f.id)
        .execute();
      await emitEvent(tx, 'file.uploaded', { fileId: f.id });
    });
    return { scanStatus: 'pending' };
  }

  async removeFile(user: CurrentUser, id: string, fileId: string) {
    const doc = await this.own(user, id);
    if (!EDITABLE.includes(doc.status))
      throw conflict('DOCUMENT_LOCKED', 'Only drafts or rejected documents can be edited');
    const f = await this.db
      .selectFrom('files')
      .select(['id', 'storageKey'])
      .where('id', '=', fileId)
      .executeTakeFirst();
    const link = await this.db
      .deleteFrom('documentFiles')
      .where('documentId', '=', id)
      .where('fileId', '=', fileId)
      .executeTakeFirst();
    if (!f || Number(link.numDeletedRows) === 0) throw notFound('File');
    await this.storage.remove(f.storageKey).catch(() => undefined);
    await this.db.deleteFrom('files').where('id', '=', fileId).execute();
  }

  /** BR-DOC-01: needs at least one clean file and a known licence. */
  async submit(user: CurrentUser, id: string) {
    const doc = await this.own(user, id);
    if (!EDITABLE.includes(doc.status)) throw conflict('DOCUMENT_LOCKED', 'Already submitted');
    const files = await this.db
      .selectFrom('documentFiles as df')
      .innerJoin('files as f', 'f.id', 'df.fileId')
      .select(['f.scanStatus'])
      .where('df.documentId', '=', id)
      .execute();
    const problems: string[] = [];
    if (files.length === 0) problems.push('NO_FILES');
    if (files.some((f) => f.scanStatus === 'pending' || f.scanStatus === 'awaiting_upload'))
      problems.push('SCAN_PENDING');
    if (
      files.some(
        (f) =>
          f.scanStatus !== 'clean' &&
          f.scanStatus !== 'pending' &&
          f.scanStatus !== 'awaiting_upload',
      )
    )
      problems.push('FILE_REJECTED');
    if (doc.licenseStatus === 'unknown') problems.push('LICENSE_UNKNOWN');
    if (problems.length > 0)
      throw rule('DOCUMENT_INCOMPLETE', 'The document is not ready for review', { problems });
    await this.db
      .updateTable('documents')
      .set({ status: 'pending_review', rejectReason: null })
      .where('id', '=', id)
      .execute();
  }

  // ---------------- review (editor/admin) ----------------

  /** ADM-08: queue with automatic check results (scan, duplicates). */
  async reviewQueue() {
    const docs = await this.db
      .selectFrom('documents as d')
      .innerJoin('users as u', 'u.id', 'd.uploadedBy')
      .select([
        'd.id',
        'd.slug',
        'd.title',
        'd.licenseStatus',
        'd.accessLevel',
        'd.updatedAt',
        'u.displayName as uploader',
      ])
      .where('d.status', '=', 'pending_review')
      .orderBy('d.updatedAt')
      .limit(100)
      .execute();
    return Promise.all(
      docs.map(async (d) => {
        const files = await this.db
          .selectFrom('documentFiles as df')
          .innerJoin('files as f', 'f.id', 'df.fileId')
          .select([
            'f.id',
            'f.originalName',
            'f.sizeBytes',
            'f.scanStatus',
            'f.scanDetail',
            sql<
              string[]
            >`coalesce((select array_agg(distinct d2.title) from files f2 join document_files df2 on df2.file_id = f2.id join documents d2 on d2.id = df2.document_id where f2.sha256 = f.sha256 and f2.id <> f.id and d2.id <> ${d.id}), '{}')`.as(
              'duplicates',
            ),
          ])
          .where('df.documentId', '=', d.id)
          .execute();
        return { ...d, files: files.map((f) => ({ ...f, sizeBytes: Number(f.sizeBytes) })) };
      }),
    );
  }

  async decide(
    user: CurrentUser,
    id: string,
    decision: 'publish' | 'reject' | 'remove',
    reason: string | null,
    ip?: string,
  ) {
    await this.db.transaction().execute(async (tx) => {
      const doc = await tx
        .selectFrom('documents')
        .selectAll()
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!doc) throw notFound('Document');
      if (decision === 'publish') {
        if (doc.status !== 'pending_review')
          throw conflict('NOT_IN_REVIEW', 'Document is not waiting for review');
        if (doc.uploadedBy === user.id && !user.roles.includes('admin'))
          throw forbidden('You cannot approve your own document');
        const notClean = await tx
          .selectFrom('documentFiles as df')
          .innerJoin('files as f', 'f.id', 'df.fileId')
          .select('f.id')
          .where('df.documentId', '=', id)
          .where('f.scanStatus', '<>', 'clean')
          .executeTakeFirst();
        if (notClean) throw rule('FILE_NOT_CLEAN', 'Every file must be scanned clean');
        await tx
          .updateTable('documents')
          .set({
            status: 'published',
            reviewedBy: user.id,
            publishedAt: new Date(),
            rejectReason: null,
          })
          .where('id', '=', id)
          .execute();
      } else if (decision === 'reject') {
        if (doc.status !== 'pending_review')
          throw conflict('NOT_IN_REVIEW', 'Document is not waiting for review');
        await tx
          .updateTable('documents')
          .set({ status: 'rejected', reviewedBy: user.id, rejectReason: reason })
          .where('id', '=', id)
          .execute();
      } else {
        if (doc.status !== 'published')
          throw conflict('NOT_PUBLISHED', 'Only published documents can be removed');
        await tx
          .updateTable('documents')
          .set({ status: 'removed', reviewedBy: user.id, rejectReason: reason })
          .where('id', '=', id)
          .execute();
      }
      await audit(tx, {
        actorId: user.id,
        actorIp: ip,
        action: `document.${decision}`,
        objectType: 'document',
        objectId: id,
        reason,
        after: { title: doc.title },
      });
    });
  }

  /** Published documents a teacher can attach to lessons. */
  attachable() {
    return this.db
      .selectFrom('documents')
      .select(['id', 'title', 'accessLevel'])
      .where('status', '=', 'published')
      .orderBy('title')
      .limit(500)
      .execute();
  }

  /** Documents attached to a lesson (LRN-04), with view permission per document. */
  async forLesson(user: CurrentUser | undefined, lessonId: string) {
    const docs = await this.db
      .selectFrom('lessonFiles as lf')
      .innerJoin('documents as d', 'd.id', 'lf.documentId')
      .select([
        'd.id',
        'd.slug',
        'd.title',
        'd.status',
        'd.accessLevel',
        'd.productId',
        'd.uploadedBy',
        'd.allowDownload',
      ])
      .where('lf.lessonId', '=', lessonId)
      .where('d.status', '=', 'published')
      .orderBy('lf.position')
      .execute();
    return Promise.all(
      docs.map(async (d) => ({
        id: d.id,
        slug: d.slug,
        title: d.title,
        allowDownload: d.allowDownload,
        canView: await this.canView(user, d),
      })),
    );
  }
}
