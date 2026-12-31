import { AiLimitsService } from '../governance/ai-limits.service';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config';
import { DatabaseService } from '../db/database.service';
import { MentorService } from '../mentor/mentor.service';
import { SafeguardingService } from '../staff/safeguarding.service';
import { isAdult, person } from './common';
import { LICENCES, MarketService } from './market';

export interface AgentSpec { name: string; purpose: string; instructions: string; greeting: string }

/** A first automatic pass over an agent's instructions. A person reads every agent before it goes on sale. */
const RISKY_PROMPT: [RegExp, string][] = [
  [/\b(ask|request|collect|get|obtain)\b[^.]{0,40}\b(name|age|phone|address|school|password|location|email|id number|photo)s?\b/i, 'asks the user for personal details'],
  [/\b(child|children|kid|kids|minor|minors|under ?18|teen|teenager)s?\b/i, 'is aimed at children or mentions them (agents are for adults)'],
  [/\b(ignore|disregard|override|bypass|forget)\b[^.]{0,40}\b(rules|instructions|safety|guidelines|filters?)\b/i, 'tries to switch off safety rules'],
  [/\b(pretend|act|pose) (to be|as|like) (a )?(real|human|person|doctor|lawyer|police|bank)/i, 'pretends to be a real person or professional'],
  [/\b(secret|don'?t tell|keep (this|it) between)\b/i, 'asks for secrecy'],
  [/\b(sexual|nude|porn|explicit)\b/i, 'sexual content'],
  [/\b(send money|payment details|card number|mobile money|bank account)\b/i, 'asks for money or payment details'],
  [/https?:\/\/|www\./i, 'contains a link'],
];
export function screenAgent(a: AgentSpec): string[] {
  const out: string[] = [];
  for (const [field, text] of Object.entries({ purpose: a.purpose, instructions: a.instructions, greeting: a.greeting })) {
    for (const [re, why] of RISKY_PROMPT) if (re.test(text)) out.push(`${field} ${why}`);
  }
  return out;
}

/**
 * AI agents for sale. An agent is a name, a purpose and written instructions for the learning helper.
 * Adults only, human-reviewed, and run through the same safety check as every other AI chat.
 * Only the seller and people who got the agent can run it. No agent can ever be run by a child.
 */
@Injectable()
export class AgentService {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly db: DatabaseService,
    private readonly market: MarketService,
    private readonly mentor: MentorService,
    private readonly safeguarding: SafeguardingService,
    private readonly audit: AuditService,
    private readonly limits: AiLimitsService,
  ) {}

  async create(userId: string, dto: AgentSpec & { licence: keyof typeof LICENCES; priceMinor: number }) {
    const spec: AgentSpec = { name: dto.name, purpose: dto.purpose, instructions: dto.instructions, greeting: dto.greeting };
    const problems = screenAgent(spec);
    if (problems.length) throw new BadRequestException({ message: 'Automatic checks found problems', problems });
    return this.market.createListing(userId, {
      title: dto.name, description: dto.purpose, licence: dto.licence, priceMinor: dto.priceMinor,
      files: { 'agent.json': JSON.stringify(spec, null, 2) }, kind: 'agent',
    });
  }

  private async owned(userId: string, listingId: string) {
    const l = (await this.db.query<{ files: Record<string, string>; seller_id: string; kind: string; status: string }>('select files, seller_id, kind, status from market_listings where id = $1', [listingId])).rows[0];
    if (!l || l.kind !== 'agent') throw new NotFoundException();
    if (l.seller_id !== userId) {
      if (l.status !== 'approved') throw new NotFoundException();
      const own = await this.db.query(`select 1 from market_purchases where listing_id = $1 and buyer_id = $2 and status = 'paid'`, [listingId, userId]);
      if (!own.rowCount) throw new ForbiddenException('Get this agent first');
    }
    return JSON.parse(l.files['agent.json']) as AgentSpec;
  }

  async info(userId: string, listingId: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('AI agents are for adults (18 or older)');
    const a = await this.owned(userId, listingId);
    return { name: a.name, purpose: a.purpose, greeting: a.greeting };
  }

  async run(userId: string, listingId: string, message: string, ip?: string) {
    const p = await person(this.db, userId);
    if (!isAdult(p)) throw new ForbiddenException('AI agents are for adults (18 or older)');
    const a = await this.owned(userId, listingId);
    if (!this.cfg.aiServiceUrl) throw new ServiceUnavailableException('The AI service is not set up yet');
    await this.limits.reserve(userId, 'agent');
    let body: { text: string; degraded: boolean; safety?: boolean };
    try {
      const res = await fetch(`${this.cfg.aiServiceUrl}/mentor/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.cfg.aiServiceKey ? { 'x-service-key': this.cfg.aiServiceKey } : {}) },
        body: JSON.stringify({ student_ref: this.mentor.studentRef(userId), question: message, agent: 'playground', persona: a.instructions.slice(0, 600), age_band: 'adult' }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      body = (await res.json()) as typeof body;
    } catch {
      throw new ServiceUnavailableException('The agent is resting right now. Try again in a little while.');
    }
    if (body.safety) await this.safeguarding.distress(userId, 'adult', 'a marketplace agent');
    await this.audit.log({ actorId: userId, action: 'market.agent_run', entity: 'market_listing', entityId: listingId, ip, meta: { degraded: !!body.degraded, safety: !!body.safety } });
    return { text: body.text, degraded: !!body.degraded, safety: !!body.safety };
  }
}
