import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { StaffService } from './staff.service';

export type Risk = 'low' | 'medium' | 'high' | 'critical';
const LEVELS: Risk[] = ['low', 'medium', 'high', 'critical'];
const higher = (a: Risk, b: Risk): Risk => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b);

interface Assessment { risk: Risk; reasons: string[]; steps: string[]; mustEscalate: boolean; notifyParent: boolean; advisor: string }

export interface OpenCase {
  source: 'distress' | 'report' | 'ai_flag' | 'staff';
  refId?: string;
  subjectId?: string | null;
  band?: '7-12' | '13-17' | 'adult' | null;
  summary: string;
  /** Content already visible on the platform (a reported post). Never a private message, never what a child typed to the mentor. */
  text?: string;
  reasons?: string[];
  reportCount?: number;
}

/**
 * Safeguarding cases. The AI adviser reads the facts and suggests a risk and next steps.
 * It can raise a case's risk and it can hide a post until a person looks. It can never close a case,
 * delete anything or contact anyone. The safeguarding lead (a named person) has the final say.
 */
@Injectable()
export class SafeguardingService {
  private readonly log = new Logger(SafeguardingService.name);
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly staff: StaffService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** Ask the adviser. If it cannot be reached, fall back to a careful floor: unsure means higher. */
  async advise(c: OpenCase): Promise<Assessment> {
    const minor = c.band === '7-12' || c.band === '13-17';
    const floor: Risk = c.source === 'distress' ? (minor ? 'critical' : 'high') : minor ? 'medium' : 'low';
    const fallback: Assessment = { risk: floor, reasons: ['The AI adviser could not be reached. A person must read this.'], steps: ['You decide. This is advice. Nothing here has been done for you.'], mustEscalate: floor === 'high' || floor === 'critical', notifyParent: minor && c.source === 'distress', advisor: 'fallback' };
    if (!this.cfg.aiServiceUrl) return fallback;
    try {
      const res = await fetch(`${this.cfg.aiServiceUrl}/safeguard/assess`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
        body: JSON.stringify({ kind: c.source === 'ai_flag' ? 'manual' : c.source === 'staff' ? 'manual' : c.source, band: c.band ?? undefined, text: c.text ?? '', reasons: c.reasons ?? [], report_count: c.reportCount ?? 0 }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`AI service answered ${res.status}`);
      const b = (await res.json()) as { risk: Risk; reasons: string[]; steps: string[]; must_escalate: boolean; notify_parent: boolean; advisor: string };
      if (!LEVELS.includes(b.risk)) throw new Error('bad risk');
      return { risk: higher(b.risk, floor), reasons: b.reasons, steps: b.steps, mustEscalate: b.must_escalate, notifyParent: b.notify_parent, advisor: b.advisor };
    } catch (e) {
      this.log.warn(`Safeguarding adviser unavailable: ${(e as Error).message}`);
      return fallback;
    }
  }

  /** Opens a case, or adds to the one already open for the same thing. Returns the case id and its risk. */
  async open(c: OpenCase): Promise<{ id: string; risk: Risk }> {
    let existing: { id: string; risk: Risk; report_count: number } | undefined;
    if (c.refId) {
      existing = (await this.db.query(`select id, risk, report_count from safeguarding_cases where source = $1 and ref_id = $2 and status <> 'closed'`, [c.source, c.refId])).rows[0];
    } else if (c.source === 'distress' && c.subjectId) {
      existing = (await this.db.query(`select id, risk, report_count from safeguarding_cases where source = 'distress' and subject_id = $1 and status <> 'closed' and created_at > now() - interval '24 hours'`, [c.subjectId])).rows[0];
    }
    const reportCount = c.reportCount ?? (existing ? existing.report_count + 1 : 1);
    const a = await this.advise({ ...c, reportCount });
    if (existing) {
      const risk = higher(existing.risk, a.risk); // only ever raised
      await this.db.query(
        `update safeguarding_cases set report_count = $2, risk = $3, ai_risk = $4, ai_reasons = $5, ai_steps = $6, updated_at = now() where id = $1`,
        [existing.id, reportCount, risk, a.risk, JSON.stringify(a.reasons), JSON.stringify(a.steps)],
      );
      return { id: existing.id, risk };
    }
    const { rows } = await this.db.query<{ id: string }>(
      `insert into safeguarding_cases (source, ref_id, subject_id, band, summary, report_count, risk, ai_risk, ai_reasons, ai_steps)
       values ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9) returning id`,
      [c.source, c.refId ?? null, c.subjectId ?? null, c.band ?? null, c.summary.slice(0, 400), reportCount, a.risk, JSON.stringify(a.reasons), JSON.stringify(a.steps)],
    );
    await this.audit.log({ action: 'safeguarding.case_opened', entity: 'case', entityId: rows[0].id, meta: { source: c.source, risk: a.risk, advisor: a.advisor } });
    return { id: rows[0].id, risk: a.risk };
  }

  /** For the moments a child's words trip the wellbeing check. Nothing they typed is kept. */
  async distress(subjectId: string, band: OpenCase['band'], where: string) {
    return this.open({ source: 'distress', subjectId, band, summary: `The wellbeing check was triggered in ${where}. The message was not saved.` }).catch((e) => {
      this.log.error(`Could not open a distress case: ${(e as Error).message}`); // never block the child's reply
    });
  }

  // ---- Staff views ----
  async list(userId: string, status: string) {
    await this.staff.assert(userId, 'moderator');
    const lead = await this.staff.can(userId, 'safeguarding_lead');
    const where = status === 'all' ? '' : 'where c.status = $1';
    const { rows } = await this.db.query(
      `select c.id, c.source, c.band, c.summary, c.risk, c.ai_risk as "aiRisk", c.status, c.report_count as "reportCount", c.created_at as "createdAt"
         from safeguarding_cases c ${where}
        order by case c.risk when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, c.created_at limit 200`,
      status === 'all' ? [] : [status],
    );
    // Moderators only handle low and medium, not-escalated cases. High and critical belong to the lead.
    return { canDecide: lead, cases: lead ? rows : rows.filter((r: any) => r.risk === 'low' || r.risk === 'medium' || r.status === 'escalated') };
  }

  async get(userId: string, id: string, ip?: string) {
    await this.staff.assert(userId, 'moderator');
    const lead = await this.staff.can(userId, 'safeguarding_lead');
    const c = (await this.db.query('select * from safeguarding_cases where id = $1', [id])).rows[0];
    if (!c) throw new NotFoundException();
    if (!lead && (c.risk === 'high' || c.risk === 'critical') && c.status !== 'escalated') throw new ForbiddenException('High-risk cases are handled by the safeguarding lead');
    const notes = (await this.db.query(`select n.id, n.kind, n.body, n.created_at as "createdAt", u.display_name as author from safeguarding_notes n left join users u on u.id = n.author_id where n.case_id = $1 order by n.created_at`, [id])).rows;
    let subject: unknown = null;
    if (lead && c.subject_id) {
      const u = (await this.db.query('select id, display_name as name, role, age_band as "ageBand", status from users where id = $1', [c.subject_id])).rows[0];
      const parents = (await this.db.query(`select p.display_name as name, p.email from parent_students ps join users p on p.id = ps.parent_id where ps.student_id = $1`, [c.subject_id])).rows;
      subject = { ...u, parents };
      await this.audit.log({ actorId: userId, action: 'safeguarding.subject_viewed', entity: 'case', entityId: id, ip });
    }
    return {
      canDecide: lead,
      case: { id: c.id, source: c.source, band: c.band, summary: c.summary, risk: c.risk, aiRisk: c.ai_risk, status: c.status, reportCount: c.report_count, createdAt: c.created_at, decision: c.decision, decidedAt: c.decided_at },
      advice: { reasons: c.ai_reasons, steps: c.ai_steps, note: 'This is advice from an automated adviser. A person decides.' },
      notes, subject,
    };
  }

  async openManual(userId: string, dto: { summary: string; band?: '7-12' | '13-17' | 'adult' }) {
    await this.staff.assert(userId, 'moderator');
    const r = await this.open({ source: 'staff', band: dto.band ?? null, summary: dto.summary, text: dto.summary });
    await this.audit.log({ actorId: userId, action: 'safeguarding.case_opened_by_staff', entity: 'case', entityId: r.id });
    return r;
  }

  private async mutable(id: string) {
    const c = (await this.db.query('select id, risk, status from safeguarding_cases where id = $1', [id])).rows[0];
    if (!c) throw new NotFoundException();
    if (c.status === 'closed') throw new ConflictException('This case is closed');
    return c as { id: string; risk: Risk; status: string };
  }

  async note(userId: string, id: string, body: string) {
    await this.staff.assert(userId, 'moderator');
    const c = await this.mutable(id);
    const lead = await this.staff.can(userId, 'safeguarding_lead');
    if (!lead && (c.risk === 'high' || c.risk === 'critical') && c.status !== 'escalated') throw new ForbiddenException('High-risk cases are handled by the safeguarding lead');
    await this.db.query(`insert into safeguarding_notes (case_id, author_id, kind, body) values ($1, $2, 'note', $3)`, [id, userId, body]);
    await this.db.query('update safeguarding_cases set updated_at = now() where id = $1', [id]);
    return { added: true };
  }

  async escalate(userId: string, id: string, why: string) {
    await this.staff.assert(userId, 'moderator');
    const c = await this.mutable(id);
    await this.db.query(`update safeguarding_cases set status = 'escalated', risk = $2, updated_at = now() where id = $1`, [id, higher(c.risk, 'high')]);
    await this.db.query(`insert into safeguarding_notes (case_id, author_id, kind, body) values ($1, $2, 'escalation', $3)`, [id, userId, why]);
    await this.audit.log({ actorId: userId, action: 'safeguarding.escalated', entity: 'case', entityId: id });
    return { id, status: 'escalated' };
  }

  /** Asks the adviser again. Risk can only go up. */
  async reassess(userId: string, id: string) {
    await this.staff.assert(userId, 'moderator');
    const c = (await this.db.query('select * from safeguarding_cases where id = $1', [id])).rows[0];
    if (!c) throw new NotFoundException();
    const notes = (await this.db.query(`select body from safeguarding_notes where case_id = $1 and kind in ('note', 'escalation')`, [id])).rows.map((r: any) => r.body);
    const a = await this.advise({ source: c.source, band: c.band, summary: c.summary, text: [c.summary, ...notes].join(' '), reportCount: c.report_count });
    const risk = higher(c.risk, a.risk);
    await this.db.query(`update safeguarding_cases set risk = $2, ai_risk = $3, ai_reasons = $4, ai_steps = $5, updated_at = now() where id = $1`, [id, risk, a.risk, JSON.stringify(a.reasons), JSON.stringify(a.steps)]);
    return { id, risk, aiRisk: a.risk };
  }

  /** The human decision. Only the safeguarding lead (or the platform admin) can close a case. */
  async decide(userId: string, id: string, dto: { outcome: 'close' | 'close_and_suspend'; decision: string }, ip?: string) {
    await this.staff.assert(userId, 'safeguarding_lead');
    const c = await this.mutable(id);
    const full = (await this.db.query('select subject_id from safeguarding_cases where id = $1', [id])).rows[0];
    if (dto.outcome === 'close_and_suspend') {
      if (!full.subject_id) throw new BadRequestException('This case has no account to suspend');
      await this.db.query(`update users set status = 'disabled' where id = $1 and role <> 'platform_admin'`, [full.subject_id]);
      await this.db.query(`update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null`, [full.subject_id]);
    }
    await this.db.query(`update safeguarding_cases set status = 'closed', decision = $2, decided_by = $3, decided_at = now(), updated_at = now() where id = $1`, [id, dto.decision, userId]);
    await this.db.query(`insert into safeguarding_notes (case_id, author_id, kind, body) values ($1, $2, 'decision', $3)`, [id, userId, `${dto.outcome === 'close' ? 'Closed' : 'Closed and account suspended'}: ${dto.decision}`]);
    await this.audit.log({ actorId: userId, action: 'safeguarding.decided', entity: 'case', entityId: id, ip, meta: { outcome: dto.outcome, risk: c.risk } });
    return { id, status: 'closed' };
  }
}
