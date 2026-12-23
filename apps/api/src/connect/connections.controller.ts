import { Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { APP_CONFIG, AppConfig } from '../config';
import { OutboxService } from './outbox.service';

export type Probe = { name: string; configured: boolean; ok?: boolean; detail: string };

/** For the platform admin: which outside services are set up, and a live "does it answer" check for each. Never shows a key. */
@Roles('platform_admin')
@Controller('connections')
export class ConnectionsController {
  fetcher: typeof fetch = (...a) => fetch(...a);
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig, private readonly outbox: OutboxService) {}

  private list(): { name: string; configured: boolean; how: string }[] {
    const c = this.cfg.connect;
    return [
      { name: 'judge0', configured: !!c.judge0.url, how: 'JUDGE0_URL (Java, C++ and more)' },
      { name: 'ai', configured: !!this.cfg.aiServiceUrl, how: 'AI_SERVICE_URL (mentor and voice)' },
      { name: 'email', configured: !!c.mail.provider, how: 'RESEND_API_KEY and MAIL_FROM' },
      { name: 'sms', configured: !!c.sms.provider, how: "ARKESEL_API_KEY and ARKESEL_SENDER (Arkesel), or AT_API_KEY and AT_USERNAME (Africa's Talking)" },
      { name: 'google', configured: !!c.sso.google, how: 'OIDC_GOOGLE_CLIENT_ID and _SECRET' },
      { name: 'microsoft', configured: !!c.sso.microsoft, how: 'OIDC_MICROSOFT_CLIENT_ID and _SECRET' },
      { name: 'apple', configured: !!c.sso.apple, how: 'OIDC_APPLE_CLIENT_ID and _SECRET' },
      { name: 'push', configured: !!this.cfg.vapidPublicKey && !!this.cfg.vapidPrivateKey, how: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY' },
    ];
  }

  @Get() status() { return this.list().map(({ name, configured, how }) => ({ name, configured, how })); }

  @Post('test/:name')
  async test(@Param('name') name: string): Promise<Probe> {
    const item = this.list().find((i) => i.name === name);
    if (!item) return { name, configured: false, detail: 'Unknown service' };
    if (!item.configured) return { name, configured: false, detail: `Not set up. Set ${item.how}.` };
    const get = async (url: string, init: RequestInit = {}) => {
      try { const r = await this.fetcher(url, { ...init, signal: AbortSignal.timeout(8000) }); return r; } catch { return null; }
    };
    const c = this.cfg.connect;
    let r: Response | null = null;
    switch (name) {
      case 'judge0': r = await get(`${c.judge0.url}/about`, { headers: c.judge0.key ? { 'X-Auth-Token': c.judge0.key } : {} }); break;
      case 'ai': r = await get(`${this.cfg.aiServiceUrl}/health`); break;
      case 'email': r = await get('https://api.resend.com/domains', { headers: { authorization: `Bearer ${c.mail.apiKey}` } }); break;
      case 'sms': r = c.sms.provider === 'arkesel' ? await get('https://sms.arkesel.com/api/v2/clients/balance-details', { headers: { 'api-key': c.sms.apiKey } }) : await get(`https://api.africastalking.com/version1/user?username=${encodeURIComponent(c.sms.username)}`, { headers: { apiKey: c.sms.apiKey, accept: 'application/json' } }); break;
      case 'google': r = await get('https://accounts.google.com/.well-known/openid-configuration'); break;
      case 'microsoft': r = await get('https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration'); break;
      case 'apple': r = await get('https://appleid.apple.com/.well-known/openid-configuration'); break;
      case 'push': return { name, configured: true, ok: true, detail: 'Keys are present. A real phone must subscribe to prove delivery.' };
    }
    if (!r) return { name, configured: true, ok: false, detail: 'No answer. Check the address and that the server is running.' };
    if (r.status === 401 || r.status === 403) return { name, configured: true, ok: false, detail: 'The service answered but refused the key.' };
    if (!r.ok) return { name, configured: true, ok: false, detail: `The service answered with an error (${r.status}).` };
    const reach = ['google', 'microsoft', 'apple'].includes(name) ? 'The provider is reachable. Your client id and redirect address are checked when someone signs in.' : 'Answered correctly.';
    return { name, configured: true, ok: true, detail: reach };
  }
}
