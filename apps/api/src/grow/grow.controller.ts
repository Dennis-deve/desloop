import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { EventsService } from './events';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { Staff } from '../staff/staff.guard';
import { AgentService } from './agents';
import { ClubService } from './clubs';
import { InvestorService } from './investors';
import { TalentService } from './talent';
import { MarketService } from './market';
import * as S from './grow.schemas';
import { ReferralService } from './referrals';
import { SocialService } from './social';
import { VenturesService } from './ventures';

@RequiresModule('social')
@Controller('social')
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Roles('student') @Get('communities') communities(@CurrentUser() u: AuthUser) { return this.social.communities(u.id); }
  @Roles('student') @Get('communities/:key/posts') posts(@CurrentUser() u: AuthUser, @Param('key') key: string) { return this.social.posts(u.id, key); }

  @Roles('student') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(201) @Post('communities/:key/posts')
  post(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body(new ZodPipe(S.postSchema)) dto: any) { return this.social.post(u.id, key, dto); }

  @Roles('student') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('posts/:id/report')
  report(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.reportSchema)) dto: any) { return this.social.report(u.id, id, dto.reason); }

  @Roles('parent') @Get('children') children(@CurrentUser() u: AuthUser) { return this.social.childrenFor(u.id); }
  @Roles('parent') @Put('children/:id') consent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.consentSchema)) dto: any) { return this.social.setConsent(u.id, id, dto.enabled); }

  @Staff('moderator') @Get('moderation') queue() { return this.social.queue(); }
  @Staff('moderator') @HttpCode(200) @Post('moderation/:id/approve') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.social.decide(u.id, id, 'approved'); }
  @Staff('moderator') @HttpCode(200) @Post('moderation/:id/reject') reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.social.decide(u.id, id, 'rejected'); }
  @Staff('moderator') @HttpCode(200) @Post('moderation/:id/remove') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.social.decide(u.id, id, 'removed'); }
}

@RequiresModule('marketplace')
@Controller('market')
export class MarketController {
  constructor(private readonly m: MarketService) {}

  @Get('info') info() { return this.m.info(); }
  @Get('seller') seller(@CurrentUser() u: AuthUser) { return this.m.sellerStatus(u.id); }
  @HttpCode(200) @Post('seller') apply(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.sellerSchema)) d: any) { return this.m.applySeller(u.id, d.legalName, d.confirm18); }
  @Get('banks') banks() { return this.m.banks().then((banks) => ({ banks })); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('seller/payout') payout(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.payoutSchema)) d: any) { return this.m.setupPayouts(u.id, d); }
  @Get('listings') browse(@CurrentUser() u: AuthUser) { return this.m.browse(u.id); }
  @Get('my-listings') mine(@CurrentUser() u: AuthUser) { return this.m.mine(u.id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(201) @Post('listings') create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.listingSchema)) d: any) { return this.m.createListing(u.id, d); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('listings/:id/buy') buy(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.m.buy(u.id, id); }
  @Get('listings/:id/download') download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.m.download(u.id, id); }
  @Get('purchases/:ref') verify(@CurrentUser() u: AuthUser, @Param('ref') ref: string) { return this.m.verify(u.id, ref); }

  @Staff('moderator') @Get('review') review() { return this.m.reviewQueue(); }
  @Staff('safeguarding_lead') @HttpCode(200) @Post('review/sellers/:id') sellerDecision(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decisionSchema)) d: any) { return this.m.verifySeller(u.id, id, d.ok); }
  @Staff('moderator') @HttpCode(200) @Post('review/listings/:id/approve') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.m.decideListing(u.id, id, 'approved'); }
  @Staff('moderator') @HttpCode(200) @Post('review/listings/:id/reject') reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.noteSchema)) d: any) { return this.m.decideListing(u.id, id, 'rejected', d.note); }
  @Staff('moderator') @HttpCode(200) @Post('review/listings/:id/remove') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.noteSchema)) d: any) { return this.m.decideListing(u.id, id, 'removed', d.note); }
}

@RequiresModule('ventures')
@Controller('ventures')
export class VenturesController {
  constructor(private readonly v: VenturesService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) { return this.v.mine(u.id); }
  @Put('me') save(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.ventureSchema)) d: any) { return this.v.saveVenture(u.id, d); }
  @HttpCode(200) @Post('mentor') apply(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.mentorSchema)) d: any) { return this.v.applyMentor(u.id, d); }
  @Get('mentors') mentors(@CurrentUser() u: AuthUser) { return this.v.mentors(u.id); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(201) @Post('intros') intro(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.introSchema)) d: any) { return this.v.requestIntro(u.id, d.mentorId, d.message, d.shareEmail); }
  @HttpCode(200) @Post('intros/:id') answer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.answerSchema)) d: any) { return this.v.answerIntro(u.id, id, d.accept); }

  @Staff('safeguarding_lead') @Get('review') queue() { return this.v.mentorQueue(); }
  @Staff('safeguarding_lead') @HttpCode(200) @Post('review/:id') vet(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decisionSchema)) d: any) { return this.v.vet(u.id, id, d.ok); }
}

@RequiresModule('referrals')
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly r: ReferralService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) { return this.r.mine(u.id); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('join') join(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.joinSchema)) d: any) { return this.r.join(u.id, d.acceptTerms); }

  @Roles('platform_admin') @Get('ledger') ledger() { return this.r.ledger(); }
  @Roles('platform_admin') @HttpCode(200) @Post('ledger/:id/pay') pay(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.paySchema)) d: any) { return this.r.markPaid(u.id, id, d.currency.toUpperCase(), d.note); }
  @Roles('platform_admin') @HttpCode(200) @Post('void/:id') voidFor(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.r.voidCommissionsFor(u.id, id); }
}

@RequiresModule('clubs')
@Controller('clubs')
export class ClubsController {
  constructor(private readonly c: ClubService) {}

  @Get() browse(@CurrentUser() u: AuthUser) { return this.c.browse(u.id); }
  @Get('mine') mine(@CurrentUser() u: AuthUser) { return this.c.mine(u.id); }
  @Get('leader') leader(@CurrentUser() u: AuthUser) { return this.c.leaderStatus(u.id); }
  @HttpCode(200) @Post('leader') apply(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.leaderSchema)) d: any) { return this.c.applyLeader(u.id, d.statement, d.confirm18); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(201) @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.clubSchema)) d: any) { return this.c.create(u.id, d); }
  @HttpCode(200) @Post(':id/accept-lead') accept(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.acceptLead(u.id, id); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post(':id/join') join(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.join(u.id, id); }
  @HttpCode(200) @Post(':id/leave') leave(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.leave(u.id, id); }
  @Get(':id/roster') roster(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.roster(u.id, id); }
  @HttpCode(200) @Post(':id/members/:memberId') decide(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('memberId', ParseUUIDPipe) m: string, @Body(new ZodPipe(S.memberDecisionSchema)) d: any) { return this.c.decideMember(u.id, id, m, d.to); }
  @Get(':id/space') space(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.phrases(u.id, id); }
  @Get(':id/posts') posts(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.posts(u.id, id); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(201) @Post(':id/posts') post(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.postSchema)) d: any) { return this.c.post(u.id, id, d); }

  @Staff('safeguarding_lead') @Get('review/leaders') leaderQueue() { return this.c.leaderQueue(); }
  @Staff('safeguarding_lead') @HttpCode(200) @Post('review/leaders/:id') vet(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decisionSchema)) d: any) { return this.c.vetLeader(u.id, id, d.ok); }
  @Staff('moderator') @Get('review/clubs') clubQueue() { return this.c.clubQueue(); }
  @Staff('moderator') @HttpCode(200) @Post('review/clubs/:id') decide2(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.clubDecisionSchema)) d: any) { return this.c.decideClub(u.id, id, d.to); }
}

@RequiresModule('market-agents')
@Controller('market/agents')
export class AgentsController {
  constructor(private readonly a: AgentService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(201) @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.agentSchema)) d: any) { return this.a.create(u.id, d); }
  @Get(':id') info(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.a.info(u.id, id); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post(':id/run') run(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.agentRunSchema)) d: any, @Ip() ip: string) { return this.a.run(u.id, id, d.message, ip); }
}

@RequiresModule('investors')
@Controller('investors')
export class InvestorsController {
  constructor(private readonly i: InvestorService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) { return this.i.mine(u.id); }
  @HttpCode(200) @Post('apply') apply(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.investorApplySchema)) d: any) { return this.i.apply(u.id, d); }
  @Get() list(@CurrentUser() u: AuthUser) { return this.i.investors(u.id); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(201) @Post('intros') intro(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.investorIntroSchema)) d: any) { return this.i.request(u.id, d.investorId, d.message, d.shareEmail); }
  @HttpCode(200) @Post('intros/:id') answer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.answerSchema)) d: any) { return this.i.answer(u.id, id, d.accept); }

  @Staff('safeguarding_lead') @Get('review') queue() { return this.i.queue(); }
  @Staff('safeguarding_lead') @HttpCode(200) @Post('review/:id') vet(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decisionSchema)) d: any) { return this.i.vet(u.id, id, d.ok); }
}

@RequiresModule('talent')
@Controller('talent')
export class TalentController {
  constructor(private readonly t: TalentService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) { return this.t.mine(u.id); }
  @Put('profile') save(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.talentSchema)) d: any) { return this.t.saveProfile(u.id, d); }
  @HttpCode(200) @Post('recruiter') recruiter(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.recruiterSchema)) d: any) { return this.t.applyRecruiter(u.id, d); }
  @Get('search') search(@CurrentUser() u: AuthUser, @Query('q') q = '') { return this.t.search(u.id, q.slice(0, 60)); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(201) @Post('contact') contact(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.talentContactSchema)) d: any) { return this.t.contact(u.id, d.talentId, d.message, false); }
  @HttpCode(200) @Post('requests/:id') answer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.talentAnswerSchema)) d: any) { return this.t.answer(u.id, id, d.accept, d.shareEmail); }

  @Staff('safeguarding_lead') @Get('review') queue() { return this.t.queue(); }
  @Staff('safeguarding_lead') @HttpCode(200) @Post('review/:id') verify(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decisionSchema)) d: any) { return this.t.verify(u.id, id, d.ok); }
}

@RequiresModule('events')
@Controller('events')
export class EventsController {
  constructor(private readonly e: EventsService) {}

  @Public() @Get('current') current() { return this.e.current(); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post(':id/register') register(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.eventRegisterSchema)) d: any) { return this.e.register(id, d); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post(':id/feedback') feedback(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.eventFeedbackSchema)) d: any) { return this.e.feedback(id, d); }

  @Roles('platform_admin') @Get() list() { return this.e.list(); }
  @Roles('platform_admin') @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.eventSchema)) d: any) { return this.e.create(u.id, d); }
  @Roles('platform_admin') @HttpCode(200) @Post(':id/publish') publish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.eventPublishSchema)) d: any) { return this.e.publish(u.id, id, d.published); }
  @Roles('platform_admin') @Get(':id/registrations') registrations(@Param('id', ParseUUIDPipe) id: string) { return this.e.registrations(id); }
  @Roles('platform_admin') @HttpCode(200) @Post('registrations/:regId/paid') paid(@CurrentUser() u: AuthUser, @Param('regId', ParseUUIDPipe) regId: string) { return this.e.markPaid(u.id, regId); }
}
