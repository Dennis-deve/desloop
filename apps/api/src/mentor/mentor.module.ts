import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { MentorController } from './mentor.controller';
import { VoiceController } from './voice.controller';
import { ApprovedAnswersController } from './approved-answers.controller';
import { ApprovedAnswersService } from './approved-answers.service';
import { KnowledgeSyncService } from './knowledge-sync.service';
import { MentorService } from './mentor.service';

@Module({ imports: [ContentModule], controllers: [MentorController, VoiceController, ApprovedAnswersController], providers: [MentorService, KnowledgeSyncService, ApprovedAnswersService], exports: [MentorService, KnowledgeSyncService] })
export class MentorModule {}
