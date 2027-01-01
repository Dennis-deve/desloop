import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AssistantsModule } from '../assistants/assistants.module';
import { MentorModule } from '../mentor/mentor.module';
import { ErrorCaptureFilter, ErrorLogService } from './error-log.service';
import { WatchController } from './watch.controller';
import { WatchService } from './watch.service';

@Global()
@Module({
  imports: [AssistantsModule, MentorModule],
  controllers: [WatchController],
  providers: [WatchService, ErrorLogService, { provide: APP_FILTER, useClass: ErrorCaptureFilter }],
  exports: [WatchService, ErrorLogService],
})
export class WatchModule {}
