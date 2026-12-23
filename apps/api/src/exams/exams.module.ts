import { Module } from '@nestjs/common';
import { PaystackClient } from '../billing/paystack.client';
import { ContentModule } from '../content/content.module';
import { ExamsController } from './exams.controller';
import { ExamsService } from './exams.service';

@Module({ imports: [ContentModule], controllers: [ExamsController], providers: [ExamsService, PaystackClient], exports: [ExamsService] })
export class ExamsModule {}
