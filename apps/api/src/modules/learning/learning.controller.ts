import { Body, Controller, Get, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { resolve } from 'node:path';
import { z } from 'zod';
import { CurrentUser, Public, User } from '../../platform/auth/public.decorator';
import { verifyMediaSignature } from '../../platform/auth/tokens';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { AppError } from '../../platform/http/errors';
import { ZodPipe, zUuid } from '../../platform/http/zod';
import { LearningService } from './learning.service';

const Slug = z.string().regex(/^[a-z0-9-]{1,100}$/);
const PlayerBody = z.object({ playerId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/) }).strict();
const ProgressBody = z
  .object({
    playerId: z
      .string()
      .regex(/^[A-Za-z0-9-]{8,64}$/)
      .optional(),
    ranges: z
      .array(z.tuple([z.number().min(0).max(86_400), z.number().min(0).max(86_400)]))
      .max(200)
      .default([]),
    position: z.number().min(0).max(86_400).default(0),
    completeDocument: z.boolean().optional(),
  })
  .strict();
const MediaQuery = z
  .object({ u: z.string().max(64), exp: z.coerce.number().int(), sig: z.string().max(100) })
  .strict();

@Controller()
export class LearningController {
  constructor(
    private readonly learning: LearningService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('me/enrollments')
  enrollments(@User() user: CurrentUser) {
    return this.learning.enrollments(user);
  }

  /** Public so guests can open free preview lessons; content is filtered by access. */
  @Public()
  @Get('learn/courses/:slug')
  course(@User() user: CurrentUser | undefined, @Param('slug', new ZodPipe(Slug)) slug: string) {
    return this.learning.courseForLearner(user, slug);
  }

  @Public()
  @Get('learn/lessons/:id')
  lesson(@User() user: CurrentUser | undefined, @Param('id', new ZodPipe(zUuid)) id: string) {
    return this.learning.lesson(user, id);
  }

  @Public()
  @Post('learn/lessons/:id/playback')
  playback(
    @User() user: CurrentUser | undefined,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(PlayerBody)) body: z.infer<typeof PlayerBody>,
  ) {
    return this.learning.playback(user, id, body.playerId);
  }

  @Put('learn/lessons/:id/progress')
  progress(
    @User() user: CurrentUser,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ProgressBody)) body: z.infer<typeof ProgressBody>,
  ) {
    return this.learning.saveProgress(user, id, {
      ...body,
      ranges: body.ranges as [number, number][],
    });
  }

  /** Demo provider stream: signature, expiry and viewer binding are checked on every request (BR-ACC-06). */
  @Public()
  @Get('media/demo/:id')
  async media(
    @User() user: CurrentUser | undefined,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Query(new ZodPipe(MediaQuery)) q: z.infer<typeof MediaQuery>,
    @Res() res: Response,
  ) {
    const viewer = user?.id ?? 'guest';
    if (
      q.u !== viewer ||
      !verifyMediaSignature(`/v1/media/demo/${id}`, q.u, q.exp, q.sig, this.config.authSecret)
    ) {
      throw new AppError(403, 'MEDIA_URL_INVALID', 'The video link has expired');
    }
    const file = await this.learning.demoMediaFile(id);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(file, {
      root: resolve(this.config.mediaDir),
      acceptRanges: true,
      dotfiles: 'deny',
    });
  }
}
