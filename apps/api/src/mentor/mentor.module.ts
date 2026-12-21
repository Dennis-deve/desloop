import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { MentorController } from './mentor.controller';
import { VoiceController } from './voice.controller';
import { KnowledgeSyncService } from './knowledge-sync.service';
import { MentorService } from './mentor.service';

@Module({ imports: [ContentModule], controllers: [MentorController, VoiceController], providers: [MentorService, KnowledgeSyncService], exports: [MentorService] })
export class MentorModule {}
