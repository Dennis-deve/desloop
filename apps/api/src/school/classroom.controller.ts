import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { ClassroomService } from './classroom.service';

const assign = z.object({ lessonId: z.string().min(1).max(80), dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), note: z.string().trim().max(300).optional() }).strict();
const post = z.object({ body: z.string().trim().min(1).max(600) }).strict();
const comment = z.object({ body: z.string().trim().min(1).max(800) }).strict();
const term = z.string().trim().min(1).max(40).default('Term');
const AI = { default: { limit: 10, ttl: 60_000 } };

@RequiresModule('schools')
@Controller()
export class ClassroomController {
  constructor(private readonly c: ClassroomService) {}
  @Roles('teacher') @HttpCode(201) @Post('classes/:id/assignments') assign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(assign)) d: any) { return this.c.assign(u.id, id, d); }
  @Roles('teacher') @Get('classes/:id/assignments') assignments(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.assignments(u.id, id); }
  @Roles('teacher') @HttpCode(200) @Post('assignments/:id/archive') archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.archiveAssignment(u.id, id); }
  @Roles('teacher') @HttpCode(201) @Post('classes/:id/posts') post(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(post)) d: any) { return this.c.post(u.id, id, d.body); }
  @Roles('teacher') @Get('classes/:id/posts') posts(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.posts(u.id, id); }
  @Roles('teacher') @Get('classes/:id/insights') insights(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.insights(u.id, id); }
  @Roles('teacher') @Get('classes/:id/students/:sid/report') report(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Query('term', new ZodPipe(term)) t: string) { return this.c.report(u.id, id, sid, t); }
  @Roles('teacher') @Put('classes/:id/students/:sid/report') save(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Query('term', new ZodPipe(term)) t: string, @Body(new ZodPipe(comment)) d: any) { return this.c.saveComment(u.id, id, sid, t, d.body); }
  @Roles('teacher') @Throttle(AI) @HttpCode(200) @Post('classes/:id/students/:sid/report/suggest') suggest(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string) { return this.c.suggestComment(u.id, id, sid); }
  @Roles('student', 'parent') @Get('me/classroom') mine(@CurrentUser() u: AuthUser) { return this.c.mine(u.id, u.role); }
  @Roles('school_admin') @Get('schools/:id/insights') school(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.schoolInsights(u.id, id); }
}
