import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, Public, Roles, User } from '../../platform/auth/public.decorator';
import { ZodPipe, zMarkdown, zText, zUuid } from '../../platform/http/zod';
import { CatalogService } from './catalog.service';

const ListQuery = z
  .object({
    topic: z
      .string()
      .regex(/^[a-z0-9-]{1,60}$/)
      .optional(),
    price: z.enum(['free', 'under500', '500to1000', 'over1000']).optional(),
    teacher: z.string().uuid().optional(),
    level: z
      .string()
      .regex(/^[a-z0-9-]{1,60}$/)
      .optional(),
    grade: z
      .string()
      .regex(/^[a-z0-9-]{1,60}$/)
      .optional(),
    examType: z
      .string()
      .regex(/^[a-z0-9-]{1,60}$/)
      .optional(),
    q: z.string().trim().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(5000).default(0),
  })
  .strict();
const Slug = z.string().regex(/^[a-z0-9-]{1,100}$/);

const LessonInput = z
  .object({
    lessonKey: zUuid.optional(),
    type: z.enum(['video', 'document']),
    title: zText(2, 160),
    isFreePreview: z.boolean().default(false),
    requireComplete: z.boolean().default(true),
    mediaAssetId: zUuid.nullable().optional(),
    documentIds: z.array(zUuid).max(10).default([]),
    bodyMd: zMarkdown(50_000).nullable().optional(),
  })
  .strict();
const DraftBody = z
  .object({
    title: zText(3, 160),
    summary: zText(0, 400).nullable().optional(),
    descriptionMd: zMarkdown(20_000).nullable().optional(),
    outcomes: z.array(zText(3, 200)).max(12).default([]),
    card: z
      .object({
        tone: z.enum(['general', 'inorg', 'org', 'analyt', 'hsg', 'exam']),
        z: z
          .string()
          .regex(/^[0-9]{1,3}$/)
          .optional(),
        symbol: z
          .string()
          .regex(/^[A-Z][a-z]?$/)
          .optional(),
        formula: zText(0, 60).optional(),
      })
      .strict(),
    taxonomyIds: z.array(zUuid).max(20).default([]),
    sections: z
      .array(z.object({ title: zText(2, 160), lessons: z.array(LessonInput).max(200) }).strict())
      .max(50),
  })
  .strict();
const CreateBody = z.object({ title: zText(3, 160) }).strict();
const ReasonBody = z.object({ reason: zText(5, 500) }).strict();

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('teachers')
  teachers() {
    return this.catalog.teachers();
  }

  @Public()
  @Get('taxonomy')
  taxonomy() {
    return this.catalog.taxonomy();
  }

  @Public()
  @Get('courses')
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.catalog.listPublished(q);
  }

  @Public()
  @Get('courses/:slug')
  detail(@Param('slug', new ZodPipe(Slug)) slug: string) {
    return this.catalog.publishedBySlug(slug);
  }

  @Public()
  @Get('sitemap/courses')
  slugs() {
    return this.catalog.publishedSlugs();
  }

  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/courses')
  mine(@User() user: CurrentUser) {
    return this.catalog.myCourses(user);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/courses')
  create(
    @User() user: CurrentUser,
    @Body(new ZodPipe(CreateBody)) body: z.infer<typeof CreateBody>,
  ) {
    return this.catalog.createCourse(user, body.title);
  }

  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/courses/:id')
  view(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    return this.catalog.authoringView(user, id);
  }

  @Roles('teacher', 'editor', 'admin')
  @Put('teacher/courses/:id/draft')
  save(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(DraftBody)) body: z.infer<typeof DraftBody>,
  ) {
    return this.catalog.saveDraft(user, id, body);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/courses/:id/submit-review')
  @HttpCode(204)
  async submit(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    await this.catalog.submitForReview(user, id);
  }

  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/media')
  media(@User() user: CurrentUser) {
    return this.catalog.mediaLibrary(user);
  }

  @Roles('editor', 'admin')
  @Get('editor/review-queue')
  queue() {
    return this.catalog.reviewQueue();
  }

  @Roles('editor', 'admin')
  @Post('editor/courses/:id/publish')
  @HttpCode(204)
  async publish(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
  ) {
    await this.catalog.publish(user, id, req.ip);
  }

  @Roles('editor', 'admin')
  @Post('editor/courses/:id/reject')
  @HttpCode(204)
  async reject(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ReasonBody)) body: z.infer<typeof ReasonBody>,
  ) {
    await this.catalog.reject(user, id, body.reason, req.ip);
  }

  @Roles('editor', 'admin')
  @Post('editor/courses/:id/archive')
  @HttpCode(204)
  async archive(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ReasonBody)) body: z.infer<typeof ReasonBody>,
  ) {
    await this.catalog.archive(user, id, body.reason, req.ip);
  }
}
