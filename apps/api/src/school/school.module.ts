import { Module } from '@nestjs/common';
import { AssistantsModule } from '../assistants/assistants.module';
import { ContentModule } from '../content/content.module';
import { NotifyModule } from '../notify/notify.module';
import { PacingService } from './pacing.service';
import { AttendanceService } from './attendance.service';
import { ClassroomController } from './classroom.controller';
import { RosterService } from './roster.service';
import { ClassroomService } from './classroom.service';
import { ProgressService } from './progress.service';
import { SchoolController } from './school.controller';
import { SchoolService } from './school.service';

@Module({ imports: [ContentModule, NotifyModule, AssistantsModule], controllers: [SchoolController, ClassroomController], providers: [SchoolService, ProgressService, ClassroomService, RosterService, AttendanceService, PacingService] })
export class SchoolModule {}
