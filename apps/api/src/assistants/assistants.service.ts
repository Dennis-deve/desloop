import { BadGatewayException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { AuditService } from '../audit/audit.service';

/**
 * Staff assistants: Community Manager, Marketplace Assistant, Recruitment Matching, Video Production.
 * They only return suggestions. Nothing here approves, publishes, contacts a person or pays anyone.
 */
@Injectable()
export class AssistantsService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, @Inject(APP_CONFIG) private readonly cfg: AppConfig) {}
  /** Replaceable in tests. */
  fetcher: typeof fetch = (...a) => fetch(...a);

  private async ask(kind: string, material: string, count = 0): Promise<any> {
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('The AI service is not configured');
    let res: Response;
    try {
      res = await this.fetcher(`${this.cfg.aiServiceUrl}/assist/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) }, body: JSON.stringify({ material: material.slice(0, 6000), count }), signal: AbortSignal.timeout(60_000) });
    } catch { throw new BadGatewayException('The AI service could not be reached'); }
    if (res.status === 503) throw new ServiceUnavailableException('No AI model is available right now');
    if (!res.ok) throw new BadGatewayException('The AI did not answer');
    return res.json();
  }

  /** For other modules: one suggestion as text. */
  async suggest(kind: string, material: string): Promise<string> { return (await this.ask(kind, material)).text as string; }

  async community(staffId: string, postId: string) {
    const { rows } = await this.db.query(
      `select sp.body, sp.band, (select string_agg(r.reason, ' | ') from social_reports r where r.post_id = sp.id) as reasons from social_posts sp where sp.id = $1`, [postId]);
    if (!rows[0]) throw new NotFoundException('Post not found');
    const r = await this.ask('community', `Age band: ${rows[0].band}\nPost: ${rows[0].body}\nReports: ${rows[0].reasons ?? 'none'}`);
    await this.audit.log({ actorId: staffId, action: 'assist.community', entity: 'social_post', entityId: postId });
    return { text: r.text, source: r.source, note: 'A suggestion only. You decide.' };
  }

  async listingReview(staffId: string, id: string) {
    const { rows } = await this.db.query(`select title, description, licence, price_minor, currency, files from market_listings where id = $1`, [id]);
    const l = rows[0];
    if (!l) throw new NotFoundException('Listing not found');
    const names = Object.keys(l.files ?? {}).join(', ');
    const r = await this.ask('listing_review', `Title: ${l.title}\nDescription: ${l.description}\nLicence: ${l.licence}\nPrice: ${(l.price_minor / 100).toFixed(2)} ${l.currency}\nFiles: ${names}`);
    await this.audit.log({ actorId: staffId, action: 'assist.listing_review', entity: 'market_listing', entityId: id });
    return { text: r.text, source: r.source, note: 'A suggestion only. You decide.' };
  }

  async listingHelp(title: string, description: string) {
    const r = await this.ask('listing_help', `Title: ${title}\nDescription: ${description}`);
    return { text: r.text, source: r.source };
  }

  async video(staffId: string, d: { title: string; ageBand: string; text: string }) {
    const r = await this.ask('video', `Title: ${d.title}\nAge band: ${d.ageBand}\nLesson text:\n${d.text}`);
    await this.audit.log({ actorId: staffId, action: 'assist.video', entity: 'lesson', meta: { title: d.title } });
    return { script: r.text, source: r.source, note: 'This is a script to record. desloop does not render video.' };
  }

  /** Ranks only learners who chose to be visible. The AI sees headline and skills, never names or contacts. */
  async talent(recruiterId: string, role: string) {
    const ok = await this.db.query(`select 1 from recruiters where user_id = $1 and status = 'verified'`, [recruiterId]);
    if (!ok.rowCount) throw new ForbiddenException('Recruiters are verified by desloop first');
    const { rows } = await this.db.query(
      `select p.user_id as id, p.headline, p.skills from talent_profiles p join users u on u.id = p.user_id
        where p.visible and u.status = 'active' and u.age_band = 'adult' order by p.updated_at desc limit 50`);
    if (!rows.length) return { matches: [] };
    const list = rows.map((r: any, i: number) => `${i + 1}. ${r.headline} | skills: ${r.skills}`).join('\n');
    const r = await this.ask('talent', `Role: ${role}\nCandidates:\n${list}`, rows.length);
    const matches = (r.ranking ?? []).filter((m: any) => rows[m.n - 1]).map((m: any) => ({ talentId: rows[m.n - 1].id, headline: rows[m.n - 1].headline, reason: m.reason }));
    return { matches, note: 'Use the existing contact request. The learner decides whether to reply.' };
  }
}
