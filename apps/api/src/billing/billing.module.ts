import { Module } from '@nestjs/common';
import { ExamsModule } from '../exams/exams.module';
import { GrowModule } from '../grow/grow.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaystackClient } from './paystack.client';

@Module({ imports: [GrowModule, ExamsModule], controllers: [BillingController], providers: [BillingService, PaystackClient] })
export class BillingModule {}
