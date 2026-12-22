import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { StudioController } from './studio.controller';
import { CourseBuilderController } from './course-builder.controller';
import { CourseBuilderService } from './course-builder.service';
import { StudioService } from './studio.service';

@Module({ imports: [ContentModule], controllers: [StudioController, CourseBuilderController], providers: [StudioService, CourseBuilderService] })
export class StudioModule {}
