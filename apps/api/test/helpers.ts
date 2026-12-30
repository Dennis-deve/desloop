import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { DatabaseService } from '../src/db/database.service';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/desloop_test';

export interface TestApp {
  app: INestApplication;
  baseUrl: string;
  db: DatabaseService;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
  process.env.AUTO_MIGRATE = 'true';
  process.env.THROTTLE_DISABLED = 'true';

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false, logger: ['error'] });
  configureApp(app);
  await app.init();
  await app.listen(0, '127.0.0.1');
  const baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  const db = app.get(DatabaseService);
  return { app, baseUrl, db, close: () => app.close() };
}

export async function resetDb(db: DatabaseService): Promise<void> {
  await db.query(
    `truncate assignments, class_posts, report_comments, exam_entries, exams, school_invoices, module_settings, course_plans, lesson_drafts, published_lessons, users, refresh_tokens, parent_students, audit_log, lesson_progress,
              quiz_attempts, projects, sync_applied, social_consent, social_posts, social_reports, market_sellers, market_listings, market_purchases, venture_mentors, venture_profiles, venture_intros, referral_codes, referral_commissions, referral_payouts restart identity cascade`,
  );
}

export interface HttpResult<T = any> {
  status: number;
  body: T;
}

export async function http<T = any>(
  baseUrl: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<HttpResult<T>> {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: any;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

export const PASSWORD = 'correct-horse-battery';

/** A username and phone that are the same for the same email, and different for different emails. */
export function contactFor(email: string) {
  let h = 7; for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) % 9_000_000;
  return { username: `u${email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14)}x${h}`, phone: `+23320${String(1_000_000 + h).slice(0, 7)}` };
}

export async function registerParent(baseUrl: string, email = 'parent@example.com') {
  const res = await http(baseUrl, 'POST', '/auth/register', {
    body: { email, ...contactFor(email), password: PASSWORD, displayName: 'Test Parent', role: 'parent' },
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
}

export async function createChild(
  baseUrl: string,
  parentToken: string,
  username = 'amina_k',
  password = 'sunshine1',
) {
  const res = await http(baseUrl, 'POST', '/children', {
    token: parentToken,
    body: { displayName: 'Amina', username, password, ageBand: '7-12' },
  });
  if (res.status !== 201) throw new Error(`create child failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...res.body, password } as { id: string; username: string; password: string };
}

export async function loginStudent(baseUrl: string, username: string, password: string) {
  const res = await http(baseUrl, 'POST', '/auth/login', { body: { identifier: username, password } });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
}

/** A parent with one child who is signed in. */
export async function studentFixture(baseUrl: string, parentEmail = 'parent@example.com', username = 'amina_k') {
  const parent = await registerParent(baseUrl, parentEmail);
  const child = await createChild(baseUrl, parent.accessToken, username);
  const student = await loginStudent(baseUrl, child.username, child.password);
  return { parent, child, student };
}

export const uuid = () => globalThis.crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
