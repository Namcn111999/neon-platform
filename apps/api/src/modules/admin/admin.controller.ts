import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { audit, sql, type Db } from '@neon/db';
import { ROLES } from '@neon/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentUser, Roles, User } from '../../platform/auth/public.decorator';
import { DB } from '../../platform/database/database.module';
import { notFound, rule } from '../../platform/http/errors';
import { ZodPipe, zUuid } from '../../platform/http/zod';
import { IdentityService } from '../identity/identity.service';

const UsersQuery = z
  .object({ q: z.string().trim().max(80).optional(), role: z.enum(ROLES).optional() })
  .strict();
const RolesBody = z
  .object({
    roles: z.array(z.enum(ROLES)).max(ROLES.length),
    password: z.string().max(128).optional(),
  })
  .strict();
const StatusBody = z
  .object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(5).max(300) })
  .strict();
const AuditQuery = z
  .object({
    objectType: z.string().max(40).optional(),
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();

/** ADM-01, ADM-05: users, roles and the audit log (admin only, finance sees payment logs). */
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly identity: IdentityService,
  ) {}

  @Roles('admin')
  @Get('users')
  users(@Query(new ZodPipe(UsersQuery)) q: z.infer<typeof UsersQuery>) {
    let query = this.db
      .selectFrom('users as u')
      .select([
        'u.id',
        'u.email',
        'u.displayName',
        'u.status',
        'u.emailVerifiedAt',
        'u.createdAt',
        sql<
          string[]
        >`coalesce((select array_agg(r.role order by r.role) from user_roles r where r.user_id = u.id), '{}')`.as(
          'roles',
        ),
      ])
      .where('u.status', '<>', 'deleted');
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, '\\$&')}%`;
      query = query.where((eb) =>
        eb.or([
          eb('u.email', 'ilike', like),
          sql<boolean>`unaccent_lower(u.display_name) like unaccent_lower(${like})`,
        ]),
      );
    }
    if (q.role) {
      query = query.where(({ exists, selectFrom }) =>
        exists(
          selectFrom('userRoles as r')
            .select('r.userId')
            .whereRef('r.userId', '=', 'u.id')
            .where('r.role', '=', q.role!),
        ),
      );
    }
    return query.orderBy('u.createdAt', 'desc').limit(100).execute();
  }

  /** Role changes are sensitive: password confirmation and audit (03-roles-permissions.md §5). */
  @Roles('admin')
  @Put('users/:id/roles')
  @HttpCode(204)
  async setRoles(
    @User() actor: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(RolesBody)) body: z.infer<typeof RolesBody>,
  ) {
    await this.identity.verifyPassword(actor.id, body.password);
    if (id === actor.id && !body.roles.includes('admin'))
      throw rule('CANNOT_DEMOTE_SELF', 'You cannot remove your own admin role');
    await this.db.transaction().execute(async (tx) => {
      const user = await tx
        .selectFrom('users')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst();
      if (!user) throw notFound('User');
      const before = (
        await tx.selectFrom('userRoles').select('role').where('userId', '=', id).execute()
      ).map((r) => r.role);
      await tx.deleteFrom('userRoles').where('userId', '=', id).execute();
      const roles = [...new Set(body.roles)];
      if (roles.length > 0)
        await tx
          .insertInto('userRoles')
          .values(roles.map((role) => ({ userId: id, role, grantedBy: actor.id })))
          .execute();
      // New roles take effect at the next token refresh (at most 15 minutes).
      await audit(tx, {
        actorId: actor.id,
        actorIp: req.ip,
        action: 'user.roles',
        objectType: 'user',
        objectId: id,
        before,
        after: roles,
      });
    });
  }

  @Roles('admin')
  @Patch('users/:id/status')
  @HttpCode(204)
  async setStatus(
    @User() actor: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(StatusBody)) body: z.infer<typeof StatusBody>,
  ) {
    if (id === actor.id) throw rule('CANNOT_SUSPEND_SELF', 'You cannot suspend yourself');
    await this.db.transaction().execute(async (tx) => {
      const user = await tx
        .selectFrom('users')
        .select('status')
        .where('id', '=', id)
        .executeTakeFirst();
      if (!user) throw notFound('User');
      await tx.updateTable('users').set({ status: body.status }).where('id', '=', id).execute();
      if (body.status === 'suspended')
        await tx
          .updateTable('sessions')
          .set({ revokedAt: new Date() })
          .where('userId', '=', id)
          .where('revokedAt', 'is', null)
          .execute();
      await audit(tx, {
        actorId: actor.id,
        actorIp: req.ip,
        action: 'user.status',
        objectType: 'user',
        objectId: id,
        before: user,
        after: { status: body.status },
        reason: body.reason,
      });
    });
  }

  /** Matrix note 10: finance only sees payment related entries. */
  @Roles('admin', 'finance')
  @Get('audit-logs')
  auditLogs(
    @User() actor: CurrentUser,
    @Query(new ZodPipe(AuditQuery)) q: z.infer<typeof AuditQuery>,
  ) {
    let query = this.db
      .selectFrom('auditLogs as a')
      .leftJoin('users as u', 'u.id', 'a.actorId')
      .select([
        'a.id',
        'a.createdAt',
        'a.action',
        'a.objectType',
        'a.objectId',
        'a.before',
        'a.after',
        'a.reason',
        'u.displayName as actor',
      ])
      .where('a.createdAt', '>', new Date(Date.now() - q.days * 86_400_000));
    if (!actor.roles.includes('admin')) {
      query = query.where('a.objectType', 'in', [
        'order',
        'product',
        'bank_account',
        'bank_transaction',
        'coupon',
        'entitlement',
      ]);
    }
    if (q.objectType) query = query.where('a.objectType', '=', q.objectType);
    return query.orderBy('a.createdAt', 'desc').limit(200).execute();
  }

  @Roles('admin', 'finance', 'editor')
  @Get('overview')
  async overview() {
    const [users, courses, pendingReview, attention] = await Promise.all([
      this.db
        .selectFrom('users')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('status', '<>', 'deleted')
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('courses')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('status', '=', 'published')
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('courseVersions')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('state', '=', 'in_review')
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('bankTransactions')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('status', 'in', ['unmatched', 'amount_short', 'amount_over', 'late'])
        .where('receivedAt', '>', new Date(Date.now() - 30 * 86_400_000))
        .executeTakeFirstOrThrow(),
    ]);
    return {
      users: users.n,
      publishedCourses: courses.n,
      pendingReview: pendingReview.n,
      bankNeedsAttention: attention.n,
    };
  }
}
