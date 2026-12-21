import { Module } from '@nestjs/common';
import { MentorModule } from '../mentor/mentor.module';
import { AiStudioController } from './ai-studio.controller';
import { AiStudioService } from './ai-studio.service';

@Module({ imports: [MentorModule], controllers: [AiStudioController], providers: [AiStudioService] })
export class AiStudioModule {}
