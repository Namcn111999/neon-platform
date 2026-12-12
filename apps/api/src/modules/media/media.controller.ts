import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, Public, Roles, SkipCsrf, User } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { AppError } from '../../platform/http/errors';
import { ZodPipe, zText, zUuid } from '../../platform/http/zod';
import { verifyBunnyWebhook } from './bunny';
import { MediaService } from './media.service';

const UploadBody = z.object({ title: zText(2, 160) }).strict();

@Controller()
export class MediaController {
  constructor(
    private readonly media: MediaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Roles('teacher', 'editor', 'admin')
  @Get('teacher/media/capabilities')
  capabilities() {
    return this.media.capabilities();
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/media/uploads')
  start(
    @User() user: CurrentUser,
    @Body(new ZodPipe(UploadBody)) body: z.infer<typeof UploadBody>,
  ) {
    return this.media.startUpload(user, body.title);
  }

  @Roles('teacher', 'editor', 'admin')
  @Post('teacher/media/:id/refresh')
  @HttpCode(200)
  refresh(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    return this.media.refresh(user, id);
  }

  @Public()
  @SkipCsrf()
  @Post('webhooks/bunny')
  @HttpCode(200)
  async bunny(@Req() req: Request & { rawBody?: Buffer }) {
    const secret = this.config.bunny?.webhookSecret;
    const sig = req.headers['x-bunnystream-signature'];
    if (
      !secret ||
      !verifyBunnyWebhook(
        req.rawBody ?? Buffer.alloc(0),
        typeof sig === 'string' ? sig : undefined,
        secret,
      )
    ) {
      throw new AppError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
    }
    await this.media.onWebhook(
      req.body as { VideoLibraryId?: number; VideoGuid?: string; Status?: number },
    );
    return { ok: true };
  }
}
