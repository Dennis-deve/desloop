import { botGuard, looksAutomated } from '../src/common/bot-guard';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

async function run(guard: ReturnType<typeof botGuard>, method: string, path: string, headers: Record<string, string> = {}) {
  let status = 200; let nexted = false;
  const req: any = { method, path, ip: '1.2.3.4', get: (h: string) => headers[h.toLowerCase()] };
  const res: any = { status(c: number) { status = c; return this; }, json() { return this; } };
  await guard(req, res, () => { nexted = true; });
  return { status, nexted };
}

describe('bot guard', () => {
  it('recognises scripts, headless browsers and named AI agents, but not real browsers', () => {
    for (const ua of ['', 'curl/8.4.0', 'python-requests/2.31', 'Mozilla/5.0 HeadlessChrome/120', 'Mozilla/5.0 (compatible; GPTBot/1.1)', 'ClaudeBot/1.0', 'Claude-User', 'Mozilla/5.0 Playwright', 'Go-http-client/2.0', 'ChatGPT-User/1.0', 'PerplexityBot']) expect(looksAutomated(ua)).toBe(true);
    for (const ua of [CHROME, SAFARI, 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36']) expect(looksAutomated(ua)).toBe(false);
  });

  it('refuses automation on sign-up, sign-in and the waitlist only', async () => {
    const g = botGuard({});
    for (const p of ['/auth/register', '/auth/login', '/auth/mfa', '/waitlist']) expect((await run(g, 'POST', p, { 'user-agent': 'curl/8' })).status).toBe(403);
    expect((await run(g, 'POST', '/auth/login', { 'user-agent': CHROME })).nexted).toBe(true);
    expect((await run(g, 'GET', '/waitlist/count', { 'user-agent': 'curl/8' })).nexted).toBe(true); // public reads stay open
    expect((await run(g, 'POST', '/sync/push', { 'user-agent': 'curl/8' })).nexted).toBe(true); // signed-in routes have their own guards
  });

  it('with a Turnstile secret, needs a token that Cloudflare accepts', async () => {
    const g = botGuard({ secret: 's', verify: async (t) => t === 'good' });
    expect((await run(g, 'POST', '/auth/register', { 'user-agent': CHROME })).status).toBe(403);
    expect((await run(g, 'POST', '/auth/register', { 'user-agent': CHROME, 'x-turnstile-token': 'bad' })).status).toBe(403);
    expect((await run(g, 'POST', '/auth/register', { 'user-agent': CHROME, 'x-turnstile-token': 'good' })).nexted).toBe(true);
    expect((await run(g, 'POST', '/auth/register', { 'user-agent': 'curl/8', 'x-turnstile-token': 'good' })).status).toBe(403); // a valid token does not excuse a scripted client
  });

  it('can be switched off for tests', async () => {
    expect((await run(botGuard({ disabled: true }), 'POST', '/auth/login', { 'user-agent': 'curl/8' })).nexted).toBe(true);
  });
});
