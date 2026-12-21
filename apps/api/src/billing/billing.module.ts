import { Module } from '@nestjs/common';
import { GrowModule } from '../grow/grow.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaystackClient } from './paystack.client';

@Module({ imports: [GrowModule], controllers: [BillingController], providers: [BillingService, PaystackClient] })
export class BillingModule {}
