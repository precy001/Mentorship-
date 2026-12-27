import type { ConfigService } from '@nestjs/config';

/**
 * The web address of this API as people's phones see it: PUBLIC_API_URL if set (for example
 * https://mentorship-x1fa.onrender.com/api/v1), otherwise Render's own RENDER_EXTERNAL_URL plus the API prefix.
 * Null when neither is an https address (local development).
 *
 * Links in emails point at pages under this address rather than straight at the app (guidanceplus://…), because
 * many email apps, Gmail among them, don't make app links tappable. The pages then hand over to the app.
 */
export function publicApiBase(config: Pick<ConfigService, 'get'>): string | null {
  const explicit = config.get<string>('PUBLIC_API_URL')?.trim().replace(/\/+$/, '');
  const render = config.get<string>('RENDER_EXTERNAL_URL')?.trim().replace(/\/+$/, '');
  const prefix = (config.get<string>('API_PREFIX') ?? 'api/v1').replace(/^\/+|\/+$/g, '');
  const base = explicit || (render ? `${render}/${prefix}` : '');
  return /^https:\/\//i.test(base) ? base : null;
}

/** A page under the public API address, e.g. publicPage(config, 'reset-password', token). Null without one. */
export function publicPage(config: Pick<ConfigService, 'get'>, path: string, token: string): string | null {
  const base = publicApiBase(config);
  return base ? `${base}/${path}/${encodeURIComponent(token)}` : null;
}
