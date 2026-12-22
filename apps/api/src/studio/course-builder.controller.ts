import { Body, Controller, Get, HttpCode, Ip, OnModuleInit, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CourseBuilderService } from './course-builder.service';

const planSchema = z.object({
  courseId: z.string().regex(/^[a-z0-9-]{3,40}$/), title: z.string().trim().min(3).max(120), goal: z.string().trim().max(600).optional(),
  band: z.enum(['7-12', '13-17', 'adult', 'all']), level: z.enum(['beginner', 'improver', 'builder']).default('beginner'),
  weeks: z.number().int().min(1).max(12), extra: z.string().trim().max(2000).optional(),
});
const extraSchema = z.object({ extra: z.string().trim().max(2000) });
const promptSchema = z.object({ component: z.enum(['course_plan', 'lesson', 'read', 'try', 'quiz', 'practical', 'real_life']), itemId: z.string().uuid().optional() });

/** The course builder: plan a course with the planner agent, read the prompts, write each lesson as a draft for review. */
@Roles('platform_admin')
@Controller('studio/courses')
export class CourseBuilderController implements OnModuleInit {
  constructor(private readonly svc: CourseBuilderService) {}
  onModuleInit() { void this.svc.resetStuck().catch(() => undefined); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(201) @Post()
  create(@CurrentUser() u: AuthUser, @Ip() ip: string, @Body(new ZodPipe(planSchema)) d: z.infer<typeof planSchema>) { return this.svc.create(u.id, d, ip); }
  @Get() list() { return this.svc.list(); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.svc.get(id); }
  @Put(':id/extra') extra(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(extraSchema)) d: z.infer<typeof extraSchema>) { return this.svc.setExtra(id, d.extra); }
  @HttpCode(200) @Post(':id/prompt') prompt(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(promptSchema)) d: z.infer<typeof promptSchema>) { return this.svc.prompt(id, d.component, d.itemId); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post(':id/items/:itemId/generate')
  generate(@CurrentUser() u: AuthUser, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string) { return this.svc.generateItem(u.id, id, itemId, ip); }
  @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(202) @Post(':id/generate-all')
  all(@CurrentUser() u: AuthUser, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) { return this.svc.generateAll(u.id, id, ip); }
}
