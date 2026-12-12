import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '../../platform/auth/default-deny.guard';
import { CurrentUser, Public, Roles, User } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { AppError } from '../../platform/http/errors';
import { RateLimiter } from '../../platform/http/rate-limit';
import { ZodPipe, zText, zUuid } from '../../platform/http/zod';
import { FamilyService } from './family.service';
import { ACCESS_TTL_SECONDS, IdentityService, IssuedSession } from './identity.service';
import { MfaService } from './mfa.service';
import { GoogleService } from './google.service';

const zEmail = z.string().trim().toLowerCase().email().max(254);
const zPassword = z.string().min(8).max(128);

const RegisterBody = z
  .object({
    email: zEmail,
    password: zPassword,
    displayName: zText(2, 60),
    role: z.enum(['student', 'parent']),
    birthDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    grade: z.number().int().min(1).max(12).optional(),
  })
  .strict();
const LoginBody = z.object({ email: zEmail, password: z.string().min(1).max(128) }).strict();
const TokenBody = z.object({ token: z.string().min(20).max(200) }).strict();
const EmailBody = z.object({ email: zEmail }).strict();
const ResetBody = z.object({ token: z.string().min(20).max(200), password: zPassword }).strict();
const ProfileBody = z
  .object({
    displayName: zText(2, 60).optional(),
    grade: z.number().int().min(1).max(12).nullable().optional(),
    locale: z.enum(['vi', 'en']).optional(),
    timezone: z
      .string()
      .max(64)
      .regex(/^[A-Za-z_]+\/[A-Za-z_]+$/)
      .optional(),
  })
  .strict();
const PasswordBody = z
  .object({ currentPassword: z.string().min(1).max(128), newPassword: zPassword })
  .strict();
const MfaLoginBody = z
  .object({
    challengeId: z.string().min(20).max(64),
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    recoveryCode: z.string().max(20).optional(),
  })
  .strict()
  .refine((b) => !!b.code || !!b.recoveryCode, { message: 'code or recoveryCode required' });
const PasswordOnly = z.object({ password: z.string().min(1).max(128) }).strict();
const CodeOnly = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
const DisableMfaBody = z
  .object({ password: z.string().min(1).max(128), code: z.string().regex(/^\d{6}$/) })
  .strict();
const InviteBody = z.object({ childEmail: zEmail }).strict();
const AcceptBody = z.object({ code: z.string().trim().min(6).max(12) }).strict();

function meta(req: Request) {
  return { ip: req.ip, device: req.headers['user-agent'] };
}

@Controller()
export class IdentityController {
  constructor(
    private readonly identity: IdentityService,
    private readonly family: FamilyService,
    private readonly mfa: MfaService,
    private readonly google: GoogleService,
    private readonly limiter: RateLimiter,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private setSessionCookies(res: Response, s: IssuedSession): void {
    const base = {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'lax' as const,
      path: '/',
    };
    res.cookie(ACCESS_COOKIE, s.accessToken, { ...base, maxAge: ACCESS_TTL_SECONDS * 1000 });
    res.cookie(REFRESH_COOKIE, s.refreshToken, {
      ...base,
      path: '/v1/auth',
      expires: s.refreshExpiresAt,
    });
    // Double-submit CSRF token: readable by the page, echoed in X-CSRF-Token.
    res.cookie(CSRF_COOKIE, s.csrfToken, { ...base, httpOnly: false, expires: s.refreshExpiresAt });
  }

  private clearSessionCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: '/v1/auth' });
    res.clearCookie(CSRF_COOKIE, { path: '/' });
  }

  @Public()
  @Post('auth/register')
  @HttpCode(202)
  async register(
    @Req() req: Request,
    @Body(new ZodPipe(RegisterBody)) body: z.infer<typeof RegisterBody>,
  ) {
    await this.limiter.hit(`register:${req.ip}`, 10, 3600);
    await this.identity.register(body);
    return { status: 'check_email' };
  }

  @Public()
  @Post('auth/verify-email')
  @HttpCode(200)
  async verifyEmail(@Body(new ZodPipe(TokenBody)) body: z.infer<typeof TokenBody>) {
    await this.identity.verifyEmail(body.token);
    return { status: 'verified' };
  }

  @Public()
  @Post('auth/resend-verification')
  @HttpCode(202)
  async resend(@Req() req: Request, @Body(new ZodPipe(EmailBody)) body: z.infer<typeof EmailBody>) {
    await this.limiter.hit(`resend:${req.ip}:${body.email}`, 3, 3600);
    await this.identity.resendVerification(body.email);
    return { status: 'check_email' };
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodPipe(LoginBody)) body: z.infer<typeof LoginBody>,
  ) {
    // BR-SEC-02, 01-conventions: 5 per minute per IP+email, plus a wider per-IP cap.
    await this.limiter.hit(`login:${req.ip}:${body.email}`, 5, 60);
    await this.limiter.hit(`login-ip:${req.ip}`, 30, 300);
    const result = await this.identity.login(body.email, body.password, meta(req));
    await this.limiter.reset(`login:${req.ip}:${body.email}`);
    if ('mfaRequired' in result) return result;
    this.setSessionCookies(res, result);
    return { user: result.user };
  }

  /** Relative same-site path only (no open redirect). */
  private safeNext(next: unknown): string | null {
    return typeof next === 'string' && /^\/(?!\/)[\w\-/.?=&%]{0,200}$/.test(next) ? next : null;
  }

  @Public()
  @Get('auth/providers')
  providers() {
    return { google: this.google.enabled };
  }

  /** ACC-02: start Google sign-in (PKCE + state). */
  @Public()
  @Get('auth/google/start')
  async googleStart(@Query('next') next: string | undefined, @Res() res: Response) {
    res.redirect(302, await this.google.authorizationUrl(this.safeNext(next)));
  }

  @Public()
  @Get('auth/google/callback')
  async googleCallback(
    @Req() req: Request,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const web = this.config.webUrl.replace(/\/$/, '');
    if (!q.code || !q.state) return res.redirect(302, `${web}/dang-nhap?loi=google`);
    try {
      const r = await this.google.callback(q.code, q.state);
      const result = await this.identity.afterFirstFactor(r.userId, r.mfaEnabled, meta(req));
      if ('mfaRequired' in result) {
        const params = new URLSearchParams({
          mfa: result.challengeId,
          ...(r.next ? { next: r.next } : {}),
        });
        return res.redirect(302, `${web}/dang-nhap?${params}`);
      }
      this.setSessionCookies(res, result);
      return res.redirect(302, `${web}${r.next ?? '/hoc'}`);
    } catch (err) {
      const code = err instanceof AppError ? err.code : 'google';
      return res.redirect(302, `${web}/dang-nhap?loi=${encodeURIComponent(code)}`);
    }
  }

  /** BR-SEC-09: second step of sign-in for accounts with 2FA. */
  @Public()
  @Post('auth/login/mfa')
  @HttpCode(200)
  async loginMfa(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodPipe(MfaLoginBody)) body: z.infer<typeof MfaLoginBody>,
  ) {
    await this.limiter.hit(`mfa:${req.ip}`, 20, 300);
    const session = await this.identity.loginSecondFactor(body.challengeId, body, meta(req));
    this.setSessionCookies(res, session);
    return { user: session.user };
  }

  @Get('me/mfa')
  mfaStatus(@User() user: CurrentUser) {
    return this.mfa.status(user.id);
  }

  @Post('me/mfa/setup')
  @HttpCode(200)
  mfaSetup(
    @User() user: CurrentUser,
    @Body(new ZodPipe(PasswordOnly)) body: z.infer<typeof PasswordOnly>,
  ) {
    return this.mfa.setup(user.id, body.password);
  }

  @Post('me/mfa/enable')
  @HttpCode(200)
  mfaEnable(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Body(new ZodPipe(CodeOnly)) body: z.infer<typeof CodeOnly>,
  ) {
    return this.mfa.enable(user.id, body.code, req.ip);
  }

  @Post('me/mfa/disable')
  @HttpCode(204)
  async mfaDisable(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Body(new ZodPipe(DisableMfaBody)) body: z.infer<typeof DisableMfaBody>,
  ) {
    await this.mfa.disable(user.id, body.password, body.code, req.ip);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string>)[REFRESH_COOKIE];
    try {
      const session = await this.identity.refresh(token ?? '', meta(req));
      this.setSessionCookies(res, session);
      return { user: session.user };
    } catch (err) {
      this.clearSessionCookies(res);
      throw err;
    }
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @User() user?: CurrentUser,
  ) {
    await this.identity.logout(
      user?.sessionId,
      (req.cookies as Record<string, string>)[REFRESH_COOKIE],
    );
    this.clearSessionCookies(res);
  }

  @Public()
  @Post('auth/forgot-password')
  @HttpCode(202)
  async forgot(@Req() req: Request, @Body(new ZodPipe(EmailBody)) body: z.infer<typeof EmailBody>) {
    await this.limiter.hit(`forgot:${req.ip}`, 5, 3600);
    await this.identity.forgotPassword(body.email);
    return { status: 'check_email' };
  }

  @Public()
  @Post('auth/reset-password')
  @HttpCode(200)
  async reset(@Body(new ZodPipe(ResetBody)) body: z.infer<typeof ResetBody>) {
    await this.identity.resetPassword(body.token, body.password);
    return { status: 'password_reset' };
  }

  @Get('me')
  me(@User() user: CurrentUser) {
    return this.identity.me(user.id);
  }

  @Patch('me')
  updateMe(
    @User() user: CurrentUser,
    @Body(new ZodPipe(ProfileBody)) body: z.infer<typeof ProfileBody>,
  ) {
    return this.identity.updateProfile(user.id, body);
  }

  @Post('me/password')
  @HttpCode(204)
  async changePassword(
    @User() user: CurrentUser,
    @Body(new ZodPipe(PasswordBody)) body: z.infer<typeof PasswordBody>,
  ) {
    await this.identity.changePassword(
      user.id,
      user.sessionId,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('me/sessions')
  sessions(@User() user: CurrentUser) {
    return this.identity.sessions(user.id, user.sessionId);
  }

  @Delete('me/sessions/:id')
  @HttpCode(204)
  async revokeSession(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    await this.identity.revokeSession(user.id, id);
  }

  @Roles('parent', 'student')
  @Post('family-links/invite')
  async invite(
    @User() user: CurrentUser,
    @Body(new ZodPipe(InviteBody)) body: z.infer<typeof InviteBody>,
  ) {
    return this.family.invite(user.id, body.childEmail);
  }

  @Roles('student')
  @Post('family-links/accept')
  @HttpCode(204)
  async accept(
    @User() user: CurrentUser,
    @Body(new ZodPipe(AcceptBody)) body: z.infer<typeof AcceptBody>,
  ) {
    await this.family.accept(user.id, body.code);
  }

  @Delete('family-links/:id')
  @HttpCode(204)
  async revokeLink(@User() user: CurrentUser, @Param('id', new ZodPipe(zUuid)) id: string) {
    await this.family.revoke(user.id, id);
  }

  @Get('family/children')
  children(@User() user: CurrentUser) {
    return this.family.children(user.id);
  }

  @Get('family/parents')
  parents(@User() user: CurrentUser) {
    return this.family.parents(user.id);
  }
}
