import { z } from 'zod';

export const APP_CONFIG = Symbol('APP_CONFIG');

export const planSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional(),
  /** Price in the smallest unit (pesewas for GHS): 3000 means GHS 30.00. */
  amountMinor: z.number().int().positive(),
  currency: z.string().length(3).transform((c) => c.toUpperCase()),
  intervalDays: z.number().int().positive().max(366),
});
export type Plan = z.infer<typeof planSchema>;

export interface AppConfig {
  databaseUrl: string;
  dbPoolSize: number;
  autoMigrate: boolean;
  jwtSecret: string;
  jwtIssuer: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
  corsOrigins: string[];
  throttleDisabled: boolean;
  maxFailedLogins: number;
  lockMinutes: number;
  /** Base URL of the Python AI service. When empty, the mentor answers with built-in hints only. */
  aiServiceUrl: string;
  aiServiceKey: string;
  /** Empty means payments are switched off and checkout answers 503. */
  paystackSecretKey: string;
  paystackBaseUrl: string;
  /** Where Paystack sends the parent afterwards, for example https://app.example.com/billing/return */
  billingCallbackUrl: string;
  billingPlans: Plan[];
  referralPercent: number;
  referralMonths: number;
  referralHoldDays: number;
  referralMinPayoutMinor: number;
  /** Key for encrypting authenticator secrets, tax and payout numbers. Falls back to the JWT secret; set your own in production. */
  dataEncryptionKey: string;
  /** Moderators and safeguarding leads must have two-step sign-in on before they can use staff tools. */
  staffRequireMfa: boolean;
  /** Runs the daily clean-up of operational data. Off until you switch it on; preview first with Admin → Data clean-up. */
  retentionEnabled: boolean;
  /** Delete audit-log rows older than this many days. 0 = never. The privacy policy says 5 years (1825 days). */
  retentionAuditDays: number;
  /** People must give payout and tax details before they can be paid (referrals) or list paid items (marketplace). */
  requirePayeeProfile: boolean;
  vapidPublicKey: string | null;
  vapidPrivateKey: string | null;
  vapidSubject: string;
  nudgesEnabled: boolean;
  /** Outside services. Each one is off until its keys are set; nothing breaks without them. */
  connect: {
    webUrl: string; // where people land after signing in with another provider
    publicApiUrl: string; // this API's public address, used for provider redirect addresses
    mail: { provider: 'resend' | null; apiKey: string; from: string };
    sms: { provider: 'arkesel' | 'africastalking' | null; apiKey: string; username: string; sender: string };
    judge0: { url: string; key: string };
    sso: Record<'google' | 'microsoft' | 'apple', { clientId: string; clientSecret: string } | null>;
  };
  /** Availability: see DEPLOY.md, High availability. */
  shedDisabled: boolean;
  shedMaxInflight: number;
  shedLagMs: number;
  drainMs: number;
  dbStatementTimeoutMs: number;
  dbConnectTimeoutMs: number;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes'].includes(value.toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) throw new Error(`Expected an integer but got "${value}"`);
  return n;
}

const WEAK = /change[-_ ]?me|secret|password|example|test|default|12345|xxxx/i;

/** In production the server refuses to start with settings that would leave it easy to attack. */
export function assertProductionSafe(env: NodeJS.ProcessEnv, cfg: AppConfig): void {
  if (env.NODE_ENV !== 'production') return;
  const problems: string[] = [];
  if (cfg.jwtSecret.length < 48 || WEAK.test(cfg.jwtSecret)) problems.push('JWT_SECRET must be at least 48 random characters and not a placeholder');
  if (!env.DATA_ENCRYPTION_KEY || env.DATA_ENCRYPTION_KEY.length < 32 || env.DATA_ENCRYPTION_KEY === cfg.jwtSecret || WEAK.test(env.DATA_ENCRYPTION_KEY)) problems.push('DATA_ENCRYPTION_KEY must be 32+ random characters, different from JWT_SECRET');
  if (cfg.corsOrigins.length === 0 || cfg.corsOrigins.some((o) => o === '*' || (o.startsWith('http://') && !/localhost|127\.0\.0\.1/.test(o)))) problems.push('CORS_ORIGINS must list your https web address(es), never * or plain http');
  if (cfg.throttleDisabled) problems.push('THROTTLE_DISABLED must not be on in production');
  if (cfg.maxFailedLogins > 10) problems.push('MAX_FAILED_LOGINS must be 10 or less');
  if (!/@|:\/\/|^[^:]+:[^@]+@/.test(cfg.databaseUrl) || /(postgres:?(\/\/)?postgres@)|:password@|:postgres@/.test(cfg.databaseUrl)) problems.push('DATABASE_URL must use a real password');
  if (problems.length) throw new Error(`Unsafe production settings:\n - ${problems.join('\n - ')}`);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET is required and must be at least 32 characters');
  }

  const pair = (id?: string, secret?: string) => (id && secret ? { clientId: id, clientSecret: secret } : null);
  const cfg: AppConfig = {
    databaseUrl,
    connect: {
      webUrl: (env.WEB_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
      publicApiUrl: (env.PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/$/, ''),
      mail: { provider: env.RESEND_API_KEY ? 'resend' : null, apiKey: env.RESEND_API_KEY ?? '', from: env.MAIL_FROM ?? 'desloop <hello@desloop.com>' },
      sms: env.ARKESEL_API_KEY
        ? { provider: 'arkesel', apiKey: env.ARKESEL_API_KEY, username: '', sender: (env.ARKESEL_SENDER ?? 'desloop').slice(0, 11) }
        : { provider: env.AT_API_KEY ? 'africastalking' : null, apiKey: env.AT_API_KEY ?? '', username: env.AT_USERNAME ?? '', sender: env.AT_SENDER ?? '' },
      judge0: { url: (env.JUDGE0_URL ?? '').replace(/\/$/, ''), key: env.JUDGE0_KEY ?? '' },
      sso: {
        google: pair(env.OIDC_GOOGLE_CLIENT_ID, env.OIDC_GOOGLE_CLIENT_SECRET),
        microsoft: pair(env.OIDC_MICROSOFT_CLIENT_ID, env.OIDC_MICROSOFT_CLIENT_SECRET),
        apple: pair(env.OIDC_APPLE_CLIENT_ID, env.OIDC_APPLE_CLIENT_SECRET),
      },
    },
    dbPoolSize: int(env.DB_POOL_SIZE, 10),
    autoMigrate: bool(env.AUTO_MIGRATE, false),
    jwtSecret,
    jwtIssuer: env.JWT_ISSUER ?? 'desloop-api',
    // Short access tokens; the refresh token (30 days) is what keeps an offline device signed in.
    accessTtlSeconds: int(env.ACCESS_TTL_SECONDS, 15 * 60),
    refreshTtlDays: int(env.REFRESH_TTL_DAYS, 30),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    throttleDisabled: bool(env.THROTTLE_DISABLED, false),
    maxFailedLogins: int(env.MAX_FAILED_LOGINS, 5),
    lockMinutes: int(env.LOCK_MINUTES, 15),
    aiServiceUrl: (env.AI_SERVICE_URL ?? '').replace(/\/$/, ''),
    aiServiceKey: env.AI_SERVICE_KEY ?? '',
    paystackSecretKey: env.PAYSTACK_SECRET_KEY ?? '',
    paystackBaseUrl: (env.PAYSTACK_BASE_URL ?? 'https://api.paystack.co').replace(/\/$/, ''),
    billingCallbackUrl: env.BILLING_CALLBACK_URL ?? '',
    billingPlans: parsePlans(env.BILLING_PLANS),
    referralPercent: int(env.REFERRAL_PERCENT, 10),
    referralMonths: int(env.REFERRAL_MONTHS, 12),
    referralHoldDays: int(env.REFERRAL_HOLD_DAYS, 30),
    referralMinPayoutMinor: int(env.REFERRAL_MIN_PAYOUT_MINOR, 5000),
    dataEncryptionKey: env.DATA_ENCRYPTION_KEY && env.DATA_ENCRYPTION_KEY.length >= 32 ? env.DATA_ENCRYPTION_KEY : jwtSecret,
    staffRequireMfa: bool(env.STAFF_REQUIRE_MFA, false),
    retentionEnabled: bool(env.RETENTION_ENABLED, false),
    retentionAuditDays: int(env.RETENTION_AUDIT_DAYS, 1825),
    requirePayeeProfile: bool(env.REQUIRE_PAYEE_PROFILE, true),
    vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
    vapidPrivateKey: env.VAPID_PRIVATE_KEY || null,
    vapidSubject: env.VAPID_SUBJECT || 'mailto:hello@desloop.com',
    nudgesEnabled: bool(env.NUDGES_ENABLED, env.NODE_ENV !== 'test'),
    shedDisabled: bool(env.SHED_DISABLED, false),
    shedMaxInflight: int(env.SHED_MAX_INFLIGHT, 250),
    shedLagMs: int(env.SHED_LAG_MS, 300),
    drainMs: int(env.DRAIN_MS, 10_000),
    dbStatementTimeoutMs: int(env.DB_STATEMENT_TIMEOUT_MS, 15_000),
    dbConnectTimeoutMs: int(env.DB_CONNECT_TIMEOUT_MS, 5_000),
  };
  assertProductionSafe(env, cfg);
  return cfg;
}

function parsePlans(raw: string | undefined): Plan[] {
  if (!raw || !raw.trim()) return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('BILLING_PLANS must be valid JSON');
  }
  const plans = z.array(planSchema).parse(json);
  if (new Set(plans.map((p) => p.id)).size !== plans.length) throw new Error('BILLING_PLANS has a duplicate id');
  return plans;
}
