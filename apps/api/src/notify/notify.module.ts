import { Global, Module } from '@nestjs/common';
import { GamificationModule } from '../gamification/gamification.module';
import { ContentModule } from '../content/content.module';
import { NotifyController } from './notify.controller';
import { NotifyService } from './notify.service';

@Global()
@Module({ imports: [ContentModule, GamificationModule], controllers: [NotifyController], providers: [NotifyService], exports: [NotifyService] })
export class NotifyModule {}
