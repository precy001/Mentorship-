import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { BRAND_LOGO_DATA_URI } from '../admin/brand-logo';
import { AuthService, type LinkVerificationResult } from './auth.service';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;
const APP_SIGN_IN_LINK = 'guidanceplus://auth?mode=signin';

/**
 * The page behind the link in the verification email (…/api/v1/verify-email/TOKEN). It confirms the email address
 * itself, so verifying no longer depends on the app opening from the link: that is what left people on a blank
 * screen on Android, and many email apps (Gmail among them) don't open app links at all. The page then sends
 * people back to the app to sign in. Older emails that point straight at the app still work there.
 */
@Controller('verify-email')
export class VerifyEmailPageController {
  constructor(private readonly auth: AuthService) {}

  @Get(':token')
  async page(@Param('token') token: string, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');
    const result: LinkVerificationResult = TOKEN_PATTERN.test(token) ? await this.auth.verifyEmailFromLink(token) : 'invalid';
    res.status(result === 'verified' || result === 'already' ? 200 : 400).type('html').send(renderVerifyPage(result));
  }
}

export function renderVerifyPage(result: LinkVerificationResult): string {
  const ok = result === 'verified' || result === 'already';
  const title = result === 'verified' ? 'Your email is verified' : result === 'already' ? 'Your email is already verified' : result === 'expired' ? 'This link has expired' : 'This link isn’t valid';
  const body = ok
    ? `<p>Your Mentorship+ account is ready.</p>
       <a class="button" href="${APP_SIGN_IN_LINK}">Open Mentorship+ to sign in</a>
       <p class="note">If the button doesn’t open the app, go back to Mentorship+ yourself and tap <b>Sign in</b> (or <b>I’ve verified — sign in</b>).</p>`
    : `<p>${result === 'expired' ? 'Verification links work for a limited time.' : 'It may have been replaced by a newer link, or copied incompletely.'}</p>
       <p>Open Mentorship+, go to <b>Sign in</b> and tap <b>Resend verification email</b>. Use the newest email we send you.</p>
       <a class="button secondary" href="${APP_SIGN_IN_LINK}">Open Mentorship+</a>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Mentorship+</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F7F8FA;color:#111827}
  main{max-width:440px;margin:0 auto;padding:40px 24px}
  .logo{display:block;width:56px;height:56px;border-radius:16px;background:#2133FF}
  .badge{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:24px;margin-top:24px;font-size:24px;font-weight:800;background:${ok ? '#DCFCE7' : '#FEE2E2'};color:${ok ? '#15803D' : '#B91C1C'}}
  h1{font-size:24px;line-height:1.25;margin:16px 0 8px}
  p{color:#475569;line-height:1.55;font-size:15px}
  .button{display:block;text-align:center;background:#2937F5;color:#fff;text-decoration:none;font-weight:800;padding:16px;border-radius:16px;margin:24px 0 16px}
  .button.secondary{background:#fff;color:#2937F5;border:1.5px solid #2937F5}
  .note{font-size:13px;color:#64748B}
  @media (prefers-color-scheme: dark){body{background:#0B1220;color:#E6EAF2}p{color:#9AA8BD}.note{color:#9AA8BD}.button.secondary{background:#121B2D;color:#AAB4FF;border-color:#5D69FF}}
</style></head><body><main><img class="logo" src="${BRAND_LOGO_DATA_URI}" alt="Mentorship+" width="56" height="56"><div class="badge" aria-hidden="true">${ok ? '✓' : '!'}</div><h1>${title}</h1>${body}</main></body></html>`;
}
