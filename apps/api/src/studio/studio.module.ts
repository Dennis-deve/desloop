import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { StudioController } from './studio.controller';
import { CourseBuilderController } from './course-builder.controller';
import { CourseBuilderService } from './course-builder.service';
import { CurriculumController } from './curriculum.controller';
import { StudioService } from './studio.service';

@Module({ imports: [ContentModule], controllers: [StudioController, CourseBuilderController, CurriculumController], providers: [StudioService, CourseBuilderService] })
export class StudioModule {}
