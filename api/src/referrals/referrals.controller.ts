import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BRAND_LOGO_DATA_URI } from '../admin/brand-logo';
import { normalizeReferralCode } from './referral-code';
import { ReferralsService } from './referrals.service';

@Controller('referrals')
@UseGuards(JwtAuthGuard)
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}
  /** The signed-in person's code and how many friends joined with it. */
  @Get('me') mine(@CurrentUser() user: AuthenticatedUser) { return this.referrals.mine(user.id); }
}

/**
 * The web page a referral link opens (…/api/v1/r/CODE). WhatsApp and SMS only make web links tappable, so the
 * shared message points here. The page shows the code, a download button when APP_DOWNLOAD_URL is set on the
 * server, and a button that opens sign-up in the app with the code filled in. It shows nothing about the referrer.
 */
@Controller('r')
export class ReferralLinkController {
  constructor(private readonly referrals: ReferralsService, private readonly config: ConfigService) {}

  @Get(':code')
  async page(@Param('code') raw: string, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');
    const code = normalizeReferralCode(raw);
    const valid = await this.referrals.exists(code);
    const download = this.config.get<string>('APP_DOWNLOAD_URL')?.trim() || null;
    res.status(valid ? 200 : 404).type('html').send(renderReferralPage(valid ? code : null, download));
  }
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string);

export function renderReferralPage(code: string | null, downloadUrl: string | null): string {
  const safeDownload = downloadUrl && /^https:\/\//i.test(downloadUrl) ? downloadUrl : null;
  const body = code
    ? `<h1>You're invited to Mentorship+</h1>
       <p>Free mentoring, learning resources, scholarships and grants, with mentors who guide you one to one.</p>
       <div class="code"><span>Your referral code</span><strong>${escapeHtml(code)}</strong></div>
       ${safeDownload ? `<a class="button" href="${escapeHtml(safeDownload)}">Get the Mentorship+ app</a>` : ''}
       <a class="button ${safeDownload ? 'secondary' : ''}" href="guidanceplus://register-lga?ref=${encodeURIComponent(code)}">I have the app: sign up</a>
       <ol>
         <li>${safeDownload ? 'Install Mentorship+ with the button above.' : 'Install Mentorship+ (ask the person who invited you for the download link).'}</li>
         <li>Tap <b>I have the app: sign up</b>, or open the app and choose <b>Create one</b>.</li>
         <li>Enter the referral code above when you fill in your details.</li>
       </ol>`
    : `<h1>This referral link isn't valid</h1><p>Ask the person who invited you to send their link again. You can still download Mentorship+ and sign up without a code.</p>${safeDownload ? `<a class="button" href="${escapeHtml(safeDownload)}">Get the Mentorship+ app</a>` : ''}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join Mentorship+</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F7F8FA;color:#111827}
  main{max-width:440px;margin:0 auto;padding:40px 22px}
  .logo{display:block;width:56px;height:56px;border-radius:16px;background:#2133FF}
  h1{font-size:24px;line-height:1.25;margin:22px 0 8px}
  p,li{color:#475569;line-height:1.55;font-size:15px}
  .code{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:16px;margin:20px 0;text-align:center}
  .code span{display:block;color:#64748B;font-size:13px;margin-bottom:4px}
  .code strong{font-size:28px;letter-spacing:4px;color:#111827}
  .button{display:block;text-align:center;background:#2937F5;color:#fff;text-decoration:none;font-weight:800;padding:16px;border-radius:16px;margin:12px 0}
  .button.secondary{background:#fff;color:#2937F5;border:1.5px solid #2937F5}
  ol{padding-left:20px}
</style></head><body><main><img class="logo" src="${BRAND_LOGO_DATA_URI}" alt="Mentorship+" width="56" height="56">${body}</main></body></html>`;
}
