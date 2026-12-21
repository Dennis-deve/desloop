import { Module } from '@nestjs/common';
import { PaystackClient } from '../billing/paystack.client';
import { MentorModule } from '../mentor/mentor.module';
import { EventsService } from './events';
import { AgentService } from './agents';
import { ClubService } from './clubs';
import { InvestorService } from './investors';
import { TalentService } from './talent';
import { AgentsController, EventsController, ClubsController, InvestorsController, MarketController, ReferralsController, SocialController, TalentController, VenturesController } from './grow.controller';
import { MarketService } from './market';
import { ReferralService } from './referrals';
import { SocialService } from './social';
import { VenturesService } from './ventures';

@Module({
  imports: [MentorModule],
  controllers: [EventsController, SocialController, MarketController, VenturesController, ReferralsController, ClubsController, AgentsController, InvestorsController, TalentController],
  providers: [SocialService, MarketService, VenturesService, ReferralService, ClubService, AgentService, InvestorService, TalentService, EventsService, PaystackClient],
  exports: [MarketService, ReferralService],
})
export class GrowModule {}
