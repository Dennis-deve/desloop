import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { PathService } from './path.service';
import { courseSchema, planSchema } from './path.schemas';

@Controller('path')
export class PathController {
  constructor(private readonly path: PathService) {}

  @Roles('student') @Get() view(@CurrentUser() u: AuthUser) { return this.path.view(u.id); }
  @Roles('student') @HttpCode(200) @Put('plan') plan(@CurrentUser() u: AuthUser, @Body(new ZodPipe(planSchema)) d: { courseIds: string[] }) { return this.path.setPlan(u.id, d.courseIds); }

  @Roles('platform_admin') @Get('courses') courses() { return this.path.courses(); }
  @Roles('platform_admin') @HttpCode(200) @Put('courses/:id') upsert(@Param('id') id: string, @Body(new ZodPipe(courseSchema)) d: any) { return this.path.upsertCourse(id, d); }
}
