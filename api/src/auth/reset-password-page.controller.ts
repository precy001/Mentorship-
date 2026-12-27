import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { BRAND_LOGO_DATA_URI } from '../admin/brand-logo';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard';
import { AuthService } from './auth.service';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

type PageState =
  | { kind: 'form'; token: string; error?: string }
  | { kind: 'done' }
  | { kind: 'invalid' };

/**
 * The page behind the link in the password-reset email (…/api/v1/reset-password/TOKEN). Email apps such as Gmail
 * don't make guidanceplus:// links tappable, so the email points here. The page offers to open the app's own reset
 * screen, and also lets people choose a new password right on the page, so resetting never depends on the app
 * opening from a link.
 */
@Controller('reset-password')
@UseGuards(RateLimitGuard)
export class ResetPasswordPageController {
  constructor(private readonly auth: AuthService) {}

  @Get(':token')
  @RateLimit(30, 10 * 60_000)
  async page(@Param('token') token: string, @Res() res: Response) {
    noStore(res);
    const usable = TOKEN_PATTERN.test(token) && (await this.auth.resetTokenUsable(token));
    res.status(usable ? 200 : 400).type('html').send(renderResetPage(usable ? { kind: 'form', token } : { kind: 'invalid' }));
  }

  @Post(':token')
  @HttpCode(200)
  @RateLimit(10, 10 * 60_000)
  async submit(@Param('token') token: string, @Body() body: Record<string, unknown>, @Res() res: Response) {
    noStore(res);
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).type('html').send(renderResetPage({ kind: 'invalid' }));
      return;
    }
    const password = typeof body?.newPassword === 'string' ? body.newPassword : '';
    const confirm = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';
    const problem = password.length < MIN_PASSWORD
      ? `Use at least ${MIN_PASSWORD} characters.`
      : password.length > MAX_PASSWORD
        ? `Use no more than ${MAX_PASSWORD} characters.`
        : password !== confirm
          ? 'The two passwords don’t match.'
          : null;
    if (problem) {
      res.status(400).type('html').send(renderResetPage({ kind: 'form', token, error: problem }));
      return;
    }
    try {
      await this.auth.resetPassword({ token, newPassword: password });
      res.status(200).type('html').send(renderResetPage({ kind: 'done' }));
    } catch {
      // Used, replaced by a newer link, or expired.
      res.status(400).type('html').send(renderResetPage({ kind: 'invalid' }));
    }
  }
}

function noStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string);

export function renderResetPage(state: PageState): string {
  const signIn = 'guidanceplus://auth?mode=signin';
  let title: string;
  let body: string;
  if (state.kind === 'form') {
    const appLink = `guidanceplus://reset-password?token=${encodeURIComponent(state.token)}`;
    title = 'Choose a new password';
    body = `<p>Choose a new password for your Mentorship+ account here, or open the app to do it there.</p>
      ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ''}
      <form method="post" autocomplete="off">
        <label for="newPassword">New password</label>
        <input id="newPassword" name="newPassword" type="password" minlength="${MIN_PASSWORD}" maxlength="${MAX_PASSWORD}" required autocomplete="new-password" placeholder="At least ${MIN_PASSWORD} characters">
        <label for="confirmPassword">Confirm new password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" minlength="${MIN_PASSWORD}" maxlength="${MAX_PASSWORD}" required autocomplete="new-password" placeholder="Type it again">
        <button class="button" type="submit">Update password</button>
      </form>
      <a class="button secondary" href="${escapeHtml(appLink)}">Open Mentorship+ instead</a>
      <p class="note">This link works once and expires 30 minutes after it was sent. Updating your password signs you out on every device.</p>`;
  } else if (state.kind === 'done') {
    title = 'Your password is updated';
    body = `<p>Sign in to Mentorship+ with your new password.</p>
      <a class="button" href="${signIn}">Open Mentorship+ to sign in</a>
      <p class="note">If the button doesn’t open the app, open Mentorship+ yourself and tap <b>Sign in</b>.</p>`;
  } else {
    title = 'This link has expired';
    body = `<p>Password-reset links work once, for 30 minutes, and only the newest one works.</p>
      <p>Open Mentorship+, tap <b>Forgot password?</b> on the sign-in screen and use the newest email we send you.</p>
      <a class="button secondary" href="${signIn}">Open Mentorship+</a>`;
  }
  const badge = state.kind === 'done' ? '✓' : state.kind === 'invalid' ? '!' : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Mentorship+</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F7F8FA;color:#111827}
  main{max-width:440px;margin:0 auto;padding:40px 24px}
  .logo{display:block;width:56px;height:56px;border-radius:16px;background:#2133FF}
  .badge{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:24px;margin-top:24px;font-size:24px;font-weight:800;background:${state.kind === 'done' ? '#DCFCE7' : '#FEE2E2'};color:${state.kind === 'done' ? '#15803D' : '#B91C1C'}}
  h1{font-size:24px;line-height:1.25;margin:16px 0 8px}
  p{color:#475569;line-height:1.55;font-size:15px}
  label{display:block;font-weight:700;font-size:14px;margin:16px 0 8px}
  input{box-sizing:border-box;width:100%;font-size:16px;padding:14px 16px;border-radius:16px;border:1px solid #CBD5E1;background:#fff;color:#111827}
  input:focus{outline:2px solid #2937F5;border-color:#2937F5}
  .button{display:block;box-sizing:border-box;width:100%;text-align:center;background:#2937F5;color:#fff;text-decoration:none;font-weight:800;font-size:16px;padding:16px;border:0;border-radius:16px;margin:24px 0 16px;cursor:pointer}
  .button.secondary{background:#fff;color:#2937F5;border:1.5px solid #2937F5;margin-top:0}
  .error{color:#B91C1C;background:#FEE2E2;border-radius:12px;padding:12px 16px}
  .note{font-size:13px;color:#64748B}
  @media (prefers-color-scheme: dark){body{background:#0B1220;color:#E6EAF2}p{color:#9AA8BD}.note{color:#9AA8BD}input{background:#121B2D;color:#E6EAF2;border-color:#2A3650}.button.secondary{background:#121B2D;color:#AAB4FF;border-color:#5D69FF}.error{background:#3B1219;color:#FCA5A5}}
</style></head><body><main><img class="logo" src="${BRAND_LOGO_DATA_URI}" alt="Mentorship+" width="56" height="56">${badge ? `<div class="badge" aria-hidden="true">${badge}</div>` : ''}<h1>${title}</h1>${body}</main></body></html>`;
}
