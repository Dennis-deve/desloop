import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';

export const limitsSchema = z.object({
  /** Questions a child may put to AI helpers per day. */
  childDaily: z.number().int().min(0).max(1000),
  /** Questions an adult, parent or teacher may put per day. */
  adultDaily: z.number().int().min(0).max(5000),
  /** Everyone together, per day. The brake on the bill. */
  globalDaily: z.number().int().min(0).max(1_000_000),
  /** Estimated cost of one AI call in US dollars, used for the spend figures. */
  usdPerCall: z.number().min(0).max(5),
  /** Stops every AI helper at once. */
  killSwitch: z.boolean(),
}).strict();
export type AiLimits = z.infer<typeof limitsSchema>;

export const DEFAULT_LIMITS: AiLimits = { childDaily: 20, adultDaily: 60, globalDaily: 5000, usdPerCall: 0.002, killSwitch: false };
const KEY = 'ai_limits';
const CACHE_MS = 15_000;

/** Raised when a daily limit is reached. 429 so clients can tell it from a failure. */
export class AiLimitError extends HttpException {
  constructor(message: string, readonly scope: 'user' | 'global') { super(message, 429); }
}

@Injectable()
export class AiLimitsService {
  private cached: { at: number; v: AiLimits } | null = null;
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  async limits(): Promise<AiLimits> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.v;
    const r = (await this.db.query<{ value: Partial<AiLimits> }>('select value from platform_settings where key = $1', [KEY])).rows[0];
    const v = { ...DEFAULT_LIMITS, ...(r?.value ?? {}) };
    this.cached = { at: Date.now(), v };
    return v;
  }

  async setLimits(adminId: string, next: AiLimits, ip?: string): Promise<AiLimits> {
    const before = await this.limits();
    await this.db.tx(async (q) => {
      await q.query(
        `insert into platform_settings (key, value, updated_by, updated_at) values ($1, $2, $3, now())
         on conflict (key) do update set value = $2, updated_by = $3, updated_at = now()`, [KEY, JSON.stringify(next), adminId]);
      await this.audit.log({ actorId: adminId, action: 'admin.ai_limits', entity: 'platform_settings', ip, meta: { before, after: next } }, q);
    });
    this.cached = { at: Date.now(), v: next };
    return next;
  }

  /**
   * Call this just before asking an AI helper. Counts the call and throws if the person or the platform is over the limit.
   * Admins are never held to the per-person limits, but the kill switch stops them too.
   */
  async reserve(userId: string, feature: string): Promise<void> {
    const s = await this.limits();
    if (s.killSwitch) throw new ServiceUnavailableException('The AI helpers are paused for a short while. Please try again later.');
    const u = (await this.db.query<{ role: string; age_band: string | null }>('select role, age_band from users where id = $1', [userId])).rows[0];
    if (!u) return;
    if (u.role !== 'platform_admin') {
      const child = u.role === 'student' && u.age_band !== 'adult';
      const mine = (await this.db.query<{ n: number }>('select coalesce(sum(calls), 0)::int n from ai_usage_daily where user_id = $1 and day = current_date', [userId])).rows[0].n;
      if (mine >= (child ? s.childDaily : s.adultDaily)) throw new AiLimitError(child ? "You have used all of today's questions for the helper. It will be back tomorrow." : 'You have reached your daily limit for AI helpers. It resets tomorrow.', 'user');
      const all = (await this.db.query<{ n: number }>('select coalesce(sum(calls), 0)::int n from ai_usage_daily where day = current_date')).rows[0].n;
      if (all >= s.globalDaily) throw new AiLimitError('The AI helpers are very busy today and have reached their daily limit. Please try again tomorrow.', 'global');
    }
    await this.db.query(
      `insert into ai_usage_daily (day, user_id, feature, calls) values (current_date, $1, $2, 1)
       on conflict (day, user_id, feature) do update set calls = ai_usage_daily.calls + 1`, [userId, feature]);
  }

  /** Numbers for the admin screen. Estimated spend is calls times the cost per call set above. */
  async report(days = 14) {
    const d = Math.min(Math.max(Math.trunc(days) || 14, 1), 90);
    const s = await this.limits();
    const byDay = (await this.db.query<{ day: string; calls: number; users: number }>(
      `select to_char(day, 'YYYY-MM-DD') as day, sum(calls)::int as calls, count(distinct user_id)::int as users
         from ai_usage_daily where day > current_date - $1::int group by day order by day`, [d])).rows;
    const byFeature = (await this.db.query<{ feature: string; calls: number }>(
      `select feature, sum(calls)::int as calls from ai_usage_daily where day = current_date group by feature order by 2 desc`)).rows;
    const top = (await this.db.query<{ id: string; name: string; role: string; calls: number }>(
      `select u.id, u.display_name as name, u.role, sum(a.calls)::int as calls from ai_usage_daily a join users u on u.id = a.user_id
        where a.day = current_date group by u.id, u.display_name, u.role order by 4 desc limit 10`)).rows;
    const today = byDay.find((r) => r.day === new Date().toISOString().slice(0, 10)) ?? { calls: 0, users: 0 };
    const monthCalls = (await this.db.query<{ n: number }>(`select coalesce(sum(calls), 0)::int n from ai_usage_daily where day >= date_trunc('month', current_date)`)).rows[0].n;
    const usd = (n: number) => Math.round(n * s.usdPerCall * 100) / 100;
    return {
      limits: s,
      today: { calls: today.calls, users: today.users, estimatedUsd: usd(today.calls), percentOfGlobal: s.globalDaily ? Math.round((today.calls / s.globalDaily) * 100) : 100 },
      month: { calls: monthCalls, estimatedUsd: usd(monthCalls) },
      byDay: byDay.map((r) => ({ ...r, estimatedUsd: usd(r.calls) })),
      byFeature,
      topUsers: top,
    };
  }
}
