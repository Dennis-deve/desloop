import type { NextFunction, Request, Response } from 'express';

/**
 * Keeps bots and AI agents from using the app's front doors: sign-up, sign-in and the waitlist.
 * Two layers:
 *  1. Automation that announces itself (scripts, headless browsers, scrapers, named AI crawlers and agents) is refused.
 *  2. If TURNSTILE_SECRET is set, every one of those requests must carry a Cloudflare Turnstile token (header x-turnstile-token), checked with Cloudflare.
 * This stops the lazy and the honest. A determined person driving a real browser can still get through, which is why sign-in also has rate limits,
 * accounts for children are made by a parent, and every sensitive action needs a signed-in, role-checked user.
 */
export const PROTECTED: { method: string; path: RegExp }[] = [
  { method: 'POST', path: /^\/auth\/(register|login|mfa|forgot|reset)(\/|$)/ },
  { method: 'POST', path: /^\/waitlist\/?$/ },
];

const AUTOMATION = /(^$)|curl|wget|httpie|python-requests|python-urllib|aiohttp|httpx|go-http-client|okhttp|libwww|java\/|node-fetch|axios|got \(|headless|phantomjs|puppeteer|playwright|selenium|webdriver|scrapy|crawler|spider|bot\b|gptbot|chatgpt|oai-searchbot|claude|anthropic|perplexity|operator|bytespider|ccbot|amazonbot|cohere|diffbot|mistralai|youbot|google-extended|applebot-extended|firecrawl|browserbase|browser-use|mcp/i;

export function looksAutomated(userAgent: string | undefined): boolean { return AUTOMATION.test((userAgent ?? '').trim()); }

export interface BotGuardOptions { secret?: string; disabled?: boolean; verify?: (token: string, ip: string | undefined) => Promise<boolean> }

async function cloudflareVerify(secret: string, token: string, ip: string | undefined): Promise<boolean> {
  try {
    const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(5000) });
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch { return false; } // cannot check: refuse, the person can try again
}

export function botGuard(opts: BotGuardOptions = {}) {
  const secret = opts.secret ?? process.env.TURNSTILE_SECRET;
  return async (req: Request, res: Response, next: NextFunction) => {
    if (opts.disabled || !PROTECTED.some((p) => p.method === req.method && p.path.test(req.path))) return next();
    if (looksAutomated(req.get('user-agent'))) return void res.status(403).json({ statusCode: 403, message: 'Automated access is not allowed here. Please use desloop in a normal browser or the app.' });
    if (secret) {
      const token = String(req.get('x-turnstile-token') ?? '');
      const ok = token.length > 0 && token.length < 4096 && (await (opts.verify ?? ((t, ip) => cloudflareVerify(secret, t, ip)))(token, req.ip));
      if (!ok) return void res.status(403).json({ statusCode: 403, message: 'Please complete the "I am human" check and try again.' });
    }
    next();
  };
}
