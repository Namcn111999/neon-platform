import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Db } from '@neon/db';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB } from '../../platform/database/database.module';
import { notFound, rule } from '../../platform/http/errors';
import { BunnyClient, videoModelStatus, webhookStatus } from './bunny';

/** LRN-01 / CAT-02: teacher video uploads to the video provider (Bunny Stream) and status tracking. */
@Injectable()
export class MediaService {
  private readonly logger = new Logger('Media');
  readonly bunny: BunnyClient | null;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.bunny = config.bunny ? new BunnyClient(config.bunny) : null;
  }

  private client(): BunnyClient {
    if (!this.bunny)
      throw rule('VIDEO_PROVIDER_NOT_CONFIGURED', 'Video provider is not configured yet (C7)');
    return this.bunny;
  }

  capabilities() {
    return { upload: !!this.bunny, provider: this.bunny ? 'bunny' : null };
  }

  /** Creates the video at Bunny and returns signed TUS credentials for a direct browser upload. */
  async startUpload(user: CurrentUser, title: string) {
    const bunny = this.client();
    const { guid } = await bunny.createVideo(title);
    const media = await this.db
      .insertInto('mediaAssets')
      .values({
        provider: 'bunny',
        providerAssetId: guid,
        status: 'uploading',
        title,
        uploadedBy: user.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return {
      mediaId: media.id,
      tus: bunny.tusCredentials(guid),
      metadata: { title, filetype: 'video/mp4' },
    };
  }

  private async assertOwnMedia(user: CurrentUser, mediaId: string) {
    const m = await this.db
      .selectFrom('mediaAssets')
      .selectAll()
      .where('id', '=', mediaId)
      .executeTakeFirst();
    const staff = user.roles.includes('editor') || user.roles.includes('admin');
    if (!m || (!staff && m.uploadedBy !== user.id)) throw notFound('Media');
    return m;
  }

  /** Pull the status from Bunny (fallback when a webhook was missed). */
  async refresh(user: CurrentUser, mediaId: string) {
    const m = await this.assertOwnMedia(user, mediaId);
    if (m.provider !== 'bunny') return { status: m.status, durationSeconds: m.durationSeconds };
    const v = await this.client().getVideo(m.providerAssetId);
    const status = videoModelStatus(v.status);
    await this.db
      .updateTable('mediaAssets')
      .set({ status, durationSeconds: v.length > 0 ? v.length : m.durationSeconds })
      .where('id', '=', m.id)
      .execute();
    return { status, durationSeconds: v.length || m.durationSeconds };
  }

  /** Signed Bunny webhook: update the encode status; on finish read the duration. */
  async onWebhook(payload: {
    VideoLibraryId?: number | string;
    VideoGuid?: string;
    Status?: number;
  }) {
    const bunny = this.client();
    if (String(payload.VideoLibraryId) !== this.config.bunny!.libraryId || !payload.VideoGuid)
      return;
    const m = await this.db
      .selectFrom('mediaAssets')
      .selectAll()
      .where('provider', '=', 'bunny')
      .where('providerAssetId', '=', payload.VideoGuid)
      .executeTakeFirst();
    if (!m) return;
    const status = webhookStatus(Number(payload.Status));
    if (!status) return;
    let duration = m.durationSeconds;
    if (status === 'ready') {
      try {
        duration = (await bunny.getVideo(m.providerAssetId)).length || duration;
      } catch (err) {
        this.logger.warn({ err }, 'could not read video length');
      }
    }
    await this.db
      .updateTable('mediaAssets')
      .set({
        status,
        durationSeconds: duration,
        failureReason: status === 'failed' ? `bunny status ${payload.Status}` : null,
      })
      .where('id', '=', m.id)
      .execute();
  }
}
