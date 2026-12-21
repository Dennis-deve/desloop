import { ContentModule } from '../content/content.module';
import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [ContentModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
