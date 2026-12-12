import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { contentDisposition, LocalStorage, verifyLocal, type Storage } from '@neon/storage';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentUser, Public, Roles, SkipCsrf, User } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { AppError } from '../../platform/http/errors';
import { ZodPipe, zText, zUuid } from '../../platform/http/zod';
import { DocumentsService, STORAGE } from './documents.service';

const Slug = z.string().regex(/^[a-z0-9-]{1,100}$/);
const DocBody = z
  .object({
    title: zText(3, 200),
    description: zText(0, 2000).nullable().default(null),
    accessLevel: z.enum(['public', 'login', 'course']),
    licenseStatus: z.enum(['unknown', 'own_work', 'licensed', 'public_domain']),
    allowDownload: z.boolean().default(true),
    grade: z.number().int().min(1).max(12).nullable().default(null),
    taxonomyIds: z.array(zUuid).max(20).default([]),
  })
  .strict();
const UploadBody = z
  .object({ fileName: zText(5, 200), mime: z.string().max(100), size: z.number().int().min(1) })
  .strict();
const ListQuery = z
  .object({
    q: z.string().trim().max(80).optional(),
    grade: z.coerce.number().int().min(1).max(12).optional(),
    limit: z.coerce.number().int().min(1).max(60).default(24),
    offset: z.coerce.number().int().min(0).max(5000).default(0),
  })
  .strict();
const FileQuery = z
  .object({ disposition: z.enum(['inline', 'attachment']).default('inline') })
  .strict();
const ReasonBody = z.object({ reason: zText(5, 500) }).strict();
const KeyParts = z.object({
  prefix: z.string().regex(/^[a-z]{2,20}$/),
  file: z.string().regex(/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/),
});

@Controller()
export class DocumentsController {
  constructor(
    private readonly docs: DocumentsService,
    @Inject(STORAGE) private readonly storage: Storage,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Get('documents')
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.docs.listPublished(q);
  }

  @Public()
  @Get('documents/by-slug/:slug')
  detail(@User() user: CurrentUser | undefined, @Param('slug', new ZodPipe(Slug)) slug: string) {
    return this.docs.detail(user, slug);
  }

  @Public()
  @Get('documents/by-slug/:slug/files/:fileId')
  fileUrl(
    @User() user: CurrentUser | undefined,
    @Param('slug', new ZodPipe(Slug)) slug: string,
    @Param('fileId', new ZodPipe(zUuid)) fileId: string,
    @Query(new ZodPipe(FileQuery)) q: z.infer<typeof FileQuery>,
  ) {
    return this.docs.fileUrl(user, slug, fileId, q.disposition);
  }

  @Public()
  @Get('learn/lessons/:id/documents')
  lessonDocs(@User() user: CurrentUser | undefined, @Param('id', new ZodPipe(zUuid)) id: string) {
    return this.docs.forLesson(user, id);
  }

  // ----- authoring -----
  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/documents')
  mine(@User() user: CurrentUser) {
    return this.docs.mine(user);
  }

  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/documents/attachable')
  attachable() {
    return this.docs.attachable();
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/documents')
  create(@User() user: CurrentUser, @Body(new ZodPipe(DocBody)) body: z.infer<typeof DocBody>) {
    return this.docs.create(user, body);
  }

  @Roles('teacher', 'editor', 'admin')
  @Put('teacher/documents/:id')
  @HttpCode(204)
  async update(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(DocBody)) body: z.infer<typeof DocBody>,
  ) {
    await this.docs.update(user, id, body);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/documents/:id/files')
  upload(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(UploadBody)) body: z.infer<typeof UploadBody>,
  ) {
    return this.docs.startUpload(user, id, body);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/documents/:id/files/:fileId/complete')
  @HttpCode(200)
  complete(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Param('fileId', new ZodPipe(zUuid)) fileId: string,
  ) {
    return this.docs.completeUpload(user, id, fileId);
  }

  @Roles('teacher', 'editor', 'admin')
  @Delete('teacher/documents/:id/files/:fileId')
  @HttpCode(204)
  async removeFile(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Param('fileId', new ZodPipe(zUuid)) fileId: string,
  ) {
    await this.docs.removeFile(user, id, fileId);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/documents/:id/submit')
  @HttpCode(204)
  async submit(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    await this.docs.submit(user, id);
  }

  // ----- review -----
  @Roles('editor', 'admin')
  @Get('editor/documents')
  queue() {
    return this.docs.reviewQueue();
  }

  @Roles('editor', 'admin')
  @Post('editor/documents/:id/publish')
  @HttpCode(204)
  async publish(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
  ) {
    await this.docs.decide(user, id, 'publish', null, req.ip);
  }

  @Roles('editor', 'admin')
  @Post('editor/documents/:id/reject')
  @HttpCode(204)
  async reject(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ReasonBody)) body: z.infer<typeof ReasonBody>,
  ) {
    await this.docs.decide(user, id, 'reject', body.reason, req.ip);
  }

  @Roles('editor', 'admin')
  @Post('editor/documents/:id/remove')
  @HttpCode(204)
  async remove(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ReasonBody)) body: z.infer<typeof ReasonBody>,
  ) {
    await this.docs.decide(user, id, 'remove', body.reason, req.ip);
  }

  // ----- local storage driver endpoints (only when no S3 is configured) -----
  private local(): LocalStorage {
    if (!(this.storage instanceof LocalStorage)) throw new AppError(404, 'NOT_FOUND', 'Not found');
    return this.storage;
  }

  /** Signed upload target; the signature binds key, size, type and expiry. */
  @Public()
  @SkipCsrf()
  @Put('storage/upload/:prefix/:file')
  @HttpCode(200)
  async localUpload(
    @Param() p: Record<string, string>,
    @Query() q: Record<string, string>,
    @Req() req: Request,
  ) {
    const { prefix, file } = KeyParts.parse(p);
    const key = `${prefix}/${file}`;
    const size = Number(q.size);
    const mime = String(q.mime ?? '');
    if (
      !verifyLocal(
        this.config.authSecret,
        ['put', key, String(q.exp), String(size), mime],
        String(q.sig ?? ''),
        Number(q.exp),
      )
    ) {
      throw new AppError(403, 'UPLOAD_URL_INVALID', 'Upload link expired');
    }
    if (req.headers['content-type'] !== mime)
      throw new AppError(400, 'BAD_REQUEST', 'Content type mismatch');
    const written = await this.local().write(key, req, size);
    if (written !== size) {
      await this.local().remove(key);
      throw new AppError(400, 'UPLOAD_INCOMPLETE', 'Size mismatch');
    }
    return { ok: true };
  }

  @Public()
  @Get('storage/files/:prefix/:file')
  async localDownload(
    @Param() p: Record<string, string>,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const { prefix, file } = KeyParts.parse(p);
    const key = `${prefix}/${file}`;
    const d = q.d === 'attachment' ? 'attachment' : 'inline';
    if (
      !verifyLocal(
        this.config.authSecret,
        ['get', key, String(q.exp), d, String(q.n ?? ''), String(q.m ?? '')],
        String(q.sig ?? ''),
        Number(q.exp),
      )
    ) {
      throw new AppError(403, 'MEDIA_URL_INVALID', 'Link expired');
    }
    res.setHeader('Content-Type', String(q.m || 'application/octet-stream'));
    res.setHeader('Content-Disposition', contentDisposition(d, String(q.n || 'file')));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Allow the same-origin PDF viewer frame (LRN-04).
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    // Only frame-ancestors: a stricter policy (default-src 'none') can stop the browser's own PDF viewer.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    res.sendFile(this.local().pathOf(key), { acceptRanges: true, dotfiles: 'deny' });
  }
}
