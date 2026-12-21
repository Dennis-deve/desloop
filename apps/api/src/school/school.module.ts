import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { ProgressService } from './progress.service';
import { SchoolController } from './school.controller';
import { SchoolService } from './school.service';

@Module({ imports: [ContentModule], controllers: [SchoolController], providers: [SchoolService, ProgressService] })
export class SchoolModule {}
