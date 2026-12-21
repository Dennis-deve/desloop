import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';

@Module({ imports: [ContentModule], controllers: [StudioController], providers: [StudioService] })
export class StudioModule {}
