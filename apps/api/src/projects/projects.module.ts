import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

import { ContentModule } from '../content/content.module';
import { MentorModule } from '../mentor/mentor.module';

@Module({ imports: [ContentModule, MentorModule], controllers: [ProjectsController], providers: [ProjectsService], exports: [ProjectsService] })
export class ProjectsModule {}
