import { Inject, Injectable } from '@nestjs/common';
import { emitEvent, type Db } from '@neon/db';
import { randomInt } from 'node:crypto';
import { DB } from '../../platform/database/database.module';
import { notFound, rule } from '../../platform/http/errors';
import { sha256 } from '../../platform/auth/tokens';

const CONSENT_POLICY_VERSION = '2026-12';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** ACC-06 / ACC-07: parent invites child by email; the child confirms with the code. */
@Injectable()
export class FamilyService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async invite(parentId: string, childEmail: string): Promise<{ code: string }> {
    const child = await this.db
      .selectFrom('users')
      .innerJoin('userRoles', 'userRoles.userId', 'users.id')
      .select('users.id')
      .where('users.email', '=', childEmail)
      .where('userRoles.role', '=', 'student')
      .executeTakeFirst();
    // Do not reveal whether the email exists (BR-SEC-10): same response, no link created.
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    if (!child || child.id === parentId) return { code };
    await this.db.transaction().execute(async (tx) => {
      await tx
        .insertInto('familyLinks')
        .values({ parentId, childId: child.id, status: 'invited', inviteCodeHash: sha256(code) })
        .onConflict((oc) =>
          oc
            .columns(['parentId', 'childId'])
            .doUpdateSet({ status: 'invited', inviteCodeHash: sha256(code), confirmedAt: null }),
        )
        .execute();
      await emitEvent(tx, 'email.family_invite', { userId: child.id, parentId, code });
    });
    return { code };
  }

  async accept(childId: string, code: string): Promise<void> {
    await this.db.transaction().execute(async (tx) => {
      const link = await tx
        .updateTable('familyLinks')
        .set({ status: 'active', confirmedAt: new Date(), inviteCodeHash: null })
        .where('childId', '=', childId)
        .where('inviteCodeHash', '=', sha256(code.trim().toUpperCase()))
        .where('status', '=', 'invited')
        .returning(['parentId'])
        .executeTakeFirst();
      if (!link) throw rule('INVITE_INVALID', 'The invite code is invalid');
      // The inviting parent is the guardian giving consent (ACC-07).
      await tx
        .insertInto('guardianConsents')
        .values({ childId, guardianId: link.parentId, policyVersion: CONSENT_POLICY_VERSION })
        .execute();
      if (
        !(await tx
          .selectFrom('userRoles')
          .select('role')
          .where('userId', '=', link.parentId)
          .where('role', '=', 'parent')
          .executeTakeFirst())
      ) {
        await tx
          .insertInto('userRoles')
          .values({ userId: link.parentId, role: 'parent' })
          .execute();
      }
    });
  }

  async children(parentId: string) {
    return this.db
      .selectFrom('familyLinks')
      .innerJoin('users', 'users.id', 'familyLinks.childId')
      .select([
        'familyLinks.id as linkId',
        'users.id',
        'users.displayName',
        'users.grade',
        'familyLinks.status',
        'familyLinks.confirmedAt',
      ])
      .where('familyLinks.parentId', '=', parentId)
      .where('familyLinks.status', '<>', 'revoked')
      .orderBy('familyLinks.createdAt')
      .execute();
  }

  async parents(childId: string) {
    return this.db
      .selectFrom('familyLinks')
      .innerJoin('users', 'users.id', 'familyLinks.parentId')
      .select(['familyLinks.id as linkId', 'users.displayName', 'familyLinks.status'])
      .where('familyLinks.childId', '=', childId)
      .where('familyLinks.status', '<>', 'revoked')
      .execute();
  }

  async revoke(userId: string, linkId: string): Promise<void> {
    const res = await this.db
      .updateTable('familyLinks')
      .set({ status: 'revoked' })
      .where('id', '=', linkId)
      .where((eb) => eb.or([eb('parentId', '=', userId), eb('childId', '=', userId)]))
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw notFound('Link');
  }

  /** Active, confirmed link check used by purchase-for-child (BR-PAY-14). */
  async isActiveChild(parentId: string, childId: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('familyLinks')
      .select('id')
      .where('parentId', '=', parentId)
      .where('childId', '=', childId)
      .where('status', '=', 'active')
      .executeTakeFirst();
    return !!row;
  }
}
