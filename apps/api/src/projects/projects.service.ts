import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { ContentService } from '../content/content.service';
import { MentorService } from '../mentor/mentor.service';
import { randomBytes } from 'node:crypto';
import { DatabaseService } from '../db/database.service';
import { Band, toolByKey, toolsFor } from '../connect/environments';
import type { Fetcher } from '../connect/outbox.service';
import { NotifyService } from '../notify/notify.service';
import { AuditService } from '../audit/audit.service';
import { firstName, person } from '../grow/common';
import { parseProjectUrl } from './project-url';

export interface SubmitInput { tool: string; title: string; url?: string; code?: string; note?: string; lessonId?: string; stepIndex?: number }
const MAX_PROJECTS = 200;
const toolName = (k: string) => (k === 'inapp' ? 'the desloop editor' : toolByKey(k)?.name ?? k);

@Injectable()
export class ProjectsService {
  /** Replaceable in tests. */
  fetcher: Fetcher = (...a) => fetch(...a);
  constructor(private readonly db: DatabaseService, private readonly notify: NotifyService, private readonly audit: AuditService, private readonly content: ContentService, private readonly mentor: MentorService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  /** Asks the tool's own public page whether the project is really there. Network trouble never blocks a child; the project is just marked unchecked. */
  async verify(kind: 'github' | 'scratch' | 'huggingface', ref: string): Promise<{ verified: boolean; detail: Record<string, unknown> }> {
    const target = kind === 'github' ? `https://api.github.com/repos/${ref}` : kind === 'scratch' ? `https://api.scratch.mit.edu/projects/${ref}` : `https://huggingface.co/api/spaces/${ref}`;
    let res: Response;
    try { res = await this.fetcher(target, { headers: { accept: 'application/json', 'user-agent': 'desloop-academy' }, redirect: 'error', signal: AbortSignal.timeout(8_000) }); }
    catch { return { verified: false, detail: { checked: false } }; }
    if (res.status === 404 || res.status === 403 && kind !== 'github') throw new BadRequestException('We could not find that project. Make sure it is public (shared), then try again.');
    if (!res.ok) return { verified: false, detail: { checked: false } };
    const j = (await res.json().catch(() => ({}))) as any;
    if (kind === 'github') {
      if (j.private) throw new BadRequestException('That repository is private, so nobody can see it. Make it public, or choose a project you can share.');
      return { verified: true, detail: { name: j.full_name, description: j.description ?? null, language: j.language ?? null, pushedAt: j.pushed_at ?? null } };
    }
    if (kind === 'scratch') return { verified: true, detail: { name: j.title ?? null, author: j.author?.username ?? null, shared: j.public ?? true } };
    return { verified: true, detail: { name: j.id ?? ref, sdk: j.sdk ?? null } };
  }

  async submit(userId: string, d: SubmitInput) {
    const p = await person(this.db, userId);
    if (p.role !== 'student') throw new ForbiddenException();
    if (d.tool !== 'inapp' && !toolsFor(p.band as Band).some((t) => t.key === d.tool)) throw new ForbiddenException('That tool is not for your age group');
    const count = (await this.db.query<{ n: string }>('select count(*) n from showcase_projects where user_id = $1', [userId])).rows[0].n;
    if (Number(count) >= MAX_PROJECTS) throw new BadRequestException('You have saved a lot of projects. Delete an old one first.');

    let kind: 'link' | 'code' | 'note', url: string | null = null, text: string | null = null, verified = false, detail: Record<string, unknown> | null = null;
    if (d.tool === 'inapp') {
      if (!d.code || d.code.trim().length < 5) throw new BadRequestException('Write some code first.');
      kind = 'code'; text = d.code.slice(0, 20_000);
    } else if (d.url) {
      const parsed = parseProjectUrl(d.tool, d.url);
      if (!parsed.ok) throw new BadRequestException(parsed.reason);
      kind = 'link'; url = parsed.url!;
      if (parsed.verify && parsed.ref) { const v = await this.verify(parsed.verify, parsed.ref); verified = v.verified; detail = v.detail; }
    } else {
      if (!d.note || d.note.trim().length < 20) throw new BadRequestException('Tell us in a few sentences what you did and learned.');
      kind = 'note'; text = d.note.slice(0, 2000);
    }
    let id: string;
    if (kind === 'link' && d.lessonId != null) {
      const r = await this.db.query<{ id: string }>(
        `insert into showcase_projects (user_id, lesson_id, step_index, tool, title, url, kind, note, verified, verified_detail) values ($1,$2,$3,$4,$5,$6,'link',$7,$8,$9)
         on conflict (user_id, lesson_id, step_index, tool) where lesson_id is not null and kind = 'link'
         do update set title = excluded.title, url = excluded.url, note = excluded.note, verified = excluded.verified, verified_detail = excluded.verified_detail returning id`,
        [userId, d.lessonId, d.stepIndex ?? 0, d.tool, d.title, url, d.note ?? null, verified, detail]);
      id = r.rows[0].id;
    } else {
      const r = await this.db.query<{ id: string }>(
        `insert into showcase_projects (user_id, lesson_id, step_index, tool, title, url, kind, code_text, note, verified, verified_detail) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [userId, d.lessonId ?? null, d.stepIndex ?? null, d.tool, d.title, url, kind, text, kind === 'link' ? d.note ?? null : null, verified, detail]);
      id = r.rows[0].id;
    }
    await this.tellParents(userId, p.name, d.title, d.tool, id);
    const feedback = await this.feedback(userId, p.band, d, kind, text, verified);
    return { id, kind, verified, url, feedback };
  }

  /** The practical-feedback agent gives one warm, specific comment on what was brought back. Best effort: a slow or missing AI never blocks saving. */
  private async feedback(userId: string, band: string, d: SubmitInput, kind: string, text: string | null, verified: boolean): Promise<string | null> {
    if (!this.cfg.aiServiceUrl) return null;
    const step: any = d.lessonId ? this.content.all().find((l) => l.id === d.lessonId)?.steps[d.stepIndex ?? -1] : undefined;
    if (step?.type !== 'practical') return null;
    const opt = step.options.find((o: any) => o.tool === d.tool);
    try {
      const res = await this.fetcher(`${this.cfg.aiServiceUrl}/practical/feedback`, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
        body: JSON.stringify({ student_ref: this.mentor.studentRef(userId), age_band: band, brief: step.brief, tool: d.tool, deliverable: opt?.deliverable ?? '', title: d.title, code: kind === 'code' ? text : undefined, note: kind === 'note' ? text : d.note, link_checked: verified }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) return null;
      const j = (await res.json()) as { text?: string; degraded?: boolean };
      return j.text && !j.degraded ? j.text.slice(0, 800) : null;
    } catch { return null; }
  }

  /** Linked parents hear about each new project once. */
  private async tellParents(childId: string, name: string, title: string, tool: string, projectId: string) {
    const parents = await this.db.query<{ parent_id: string }>('select parent_id from parent_students where student_id = $1', [childId]);
    for (const row of parents.rows) {
      await this.notify.deliver(row.parent_id, { kind: 'project', title: `${firstName(name)} made something`, body: `"${title.slice(0, 80)}" in ${toolName(tool)}. Open it to see.`, dedupe: `project:${projectId}`, url: '/?projects=1' }, { push: true }).catch(() => undefined);
    }
  }

  private shape(r: any) {
    return { id: r.id, tool: r.tool, toolName: toolName(r.tool), title: r.title, kind: r.kind, url: r.url, text: r.code_text, note: r.note, verified: r.verified, detail: r.verified_detail, lessonId: r.lesson_id, createdAt: r.created_at };
  }
  async mine(userId: string) { return (await this.db.query('select * from showcase_projects where user_id = $1 order by created_at desc limit 200', [userId])).rows.map((r) => this.shape(r)); }
  async forLesson(userId: string, lessonId: string) { return (await this.db.query('select * from showcase_projects where user_id = $1 and lesson_id = $2 order by created_at desc', [userId, lessonId])).rows.map((r) => this.shape(r)); }

  private async assertLinked(parentId: string, childId: string) {
    const r = await this.db.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [parentId, childId]);
    if (!r.rowCount) throw new ForbiddenException();
  }
  async forChild(parentId: string, childId: string) {
    await this.assertLinked(parentId, childId);
    const c = await person(this.db, childId);
    return { child: { id: c.id, name: firstName(c.name) }, projects: await this.mine(childId), share: await this.shareState(childId) };
  }
  async children(parentId: string) {
    const r = await this.db.query(`select u.id, u.display_name, (select count(*) from showcase_projects p where p.user_id = u.id) n from parent_students ps join users u on u.id = ps.student_id where ps.parent_id = $1 order by u.display_name`, [parentId]);
    return r.rows.map((x: any) => ({ id: x.id, name: firstName(x.display_name), projects: Number(x.n) }));
  }

  async shareState(userId: string) {
    const r = (await this.db.query<{ token: string; enabled: boolean }>('select token, enabled from project_shares where user_id = $1', [userId])).rows[0];
    return { enabled: !!r?.enabled, token: r?.enabled ? r.token : null };
  }
  /** For the learner's own screen: adults may switch their page on themselves, children may not. */
  async shareFor(userId: string) { const p = await person(this.db, userId); return { ...(await this.shareState(userId)), adult: p.band === 'adult' }; }
  /** A child's page is switched on by a linked parent. An adult switches on their own. */
  async setShare(actorId: string, targetId: string, enabled: boolean, ip?: string) {
    if (actorId !== targetId) await this.assertLinked(actorId, targetId);
    else { const p = await person(this.db, actorId); if (p.band !== 'adult') throw new ForbiddenException('A parent turns this on for you'); }
    await this.db.query(
      `insert into project_shares (user_id, token, enabled) values ($1,$2,$3)
       on conflict (user_id) do update set enabled = $3, updated_at = now(), token = case when $3 and not project_shares.enabled then $2 else project_shares.token end`,
      [targetId, randomBytes(18).toString('base64url'), enabled]);
    await this.audit.log({ actorId, action: enabled ? 'projects.share_on' : 'projects.share_off', entity: 'user', entityId: targetId, ip });
    return this.shareState(targetId);
  }

  async showcase(token: string) {
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw new NotFoundException();
    const s = (await this.db.query<{ user_id: string }>('select user_id from project_shares where token = $1 and enabled', [token])).rows[0];
    if (!s) throw new NotFoundException();
    const p = await person(this.db, s.user_id);
    const rows = (await this.db.query('select * from showcase_projects where user_id = $1 order by created_at desc limit 50', [s.user_id])).rows;
    return {
      owner: p.band === 'adult' ? firstName(p.name) : 'A desloop learner',
      projects: rows.map((r: any) => ({ id: r.id, toolName: toolName(r.tool), title: r.title, kind: r.kind, url: r.url, text: r.kind === 'code' ? r.code_text : r.kind === 'note' ? r.code_text : null, note: r.note, verified: r.verified, createdAt: r.created_at })),
    };
  }
}
