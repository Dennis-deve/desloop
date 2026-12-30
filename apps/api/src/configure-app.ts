import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw } from 'express';
import helmet from 'helmet';
import { LOAD_MONITOR } from './common/availability';
import { loadShedMiddleware, LoadMonitor } from './common/load-shed';
import { botGuard } from './common/bot-guard';
import { loadConfig } from './config';

/** Shared by main.ts and the tests so both run the same middleware. */
export function configureApp(app: INestApplication): void {
  const cfg = loadConfig();
  const express = app as NestExpressApplication;

  if (process.env.TRUST_PROXY) express.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  // First, so a struggling instance refuses cheap and early, before parsing bodies or touching the database.
  app.use(loadShedMiddleware(app.get<LoadMonitor>(LOAD_MONITOR)));
  // Bots and AI agents may not use sign-up, sign-in or the waitlist (see common/bot-guard.ts). Tests switch it off; BOT_GUARD=off does the same for local browser runs.
  app.use(botGuard({ disabled: process.env.BOT_GUARD === 'off' || process.env.NODE_ENV === 'test' }));
  // An API serves data, never pages: no scripts, no framing, no sniffing, no referrer, and responses are not stored by caches.
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store'); // routes that want caching (lessons with an ETag) set their own after this
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });
  // Keep the exact bytes of each request: Paystack signs the raw body, and re-serialised JSON would not match.
  app.use('/voice/transcribe', raw({ type: 'audio/*', limit: '2mb' })); // short voice clips only; never stored
  app.use(json({ limit: '2mb', verify: (req, _res, buf) => { (req as { rawBody?: Buffer }).rawBody = buf; } }));
  // No origins listed means no cross-origin access. List the web app's origin in CORS_ORIGINS.
  app.enableCors({ origin: cfg.corsOrigins, methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] });
}
