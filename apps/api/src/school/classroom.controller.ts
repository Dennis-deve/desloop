import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { AttendanceService, dayQuery, daysQuery, markSchema } from './attendance.service';
import { PacingService, planSchema } from './pacing.service';
import { ClassroomService } from './classroom.service';
import { RosterService } from './roster.service';

const assign = z.object({ lessonId: z.string().min(1).max(80), dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), note: z.string().trim().max(300).optional() }).strict();
const post = z.object({ body: z.string().trim().min(1).max(600) }).strict();
const comment = z.object({ body: z.string().trim().min(1).max(800) }).strict();
const term = z.string().trim().min(1).max(40).default('Term');
const roster = z.object({
  schoolHoldsParentConsent: z.literal(true, { errorMap: () => ({ message: 'You must confirm the school holds parental consent' }) }),
  students: z.array(z.object({ displayName: z.string().trim().min(2).max(60), ageBand: z.enum(['7-12', '13-17']) }).strict()).min(1).max(200),
}).strict();
const claimBody = z.object({ code: z.string().trim().min(6).max(12) }).strict();
const AI = { default: { limit: 10, ttl: 60_000 } };

@RequiresModule('schools')
@Controller()
export class ClassroomController {
  constructor(private readonly c: ClassroomService, private readonly r: RosterService, private readonly att: AttendanceService, private readonly pace: PacingService) {}
  @Roles('teacher', 'school_admin') @HttpCode(201) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('classes/:id/students/bulk')
  bulk(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roster)) d: any, @Ip() ip: string) { return this.r.bulkCreate(u.id, u.role, id, d.students, ip); }
  @Roles('teacher', 'school_admin') @HttpCode(200) @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('classes/:id/students/:sid/reset-password')
  resetPw(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Ip() ip: string) { return this.r.resetPassword(u.id, u.role, id, sid, ip); }
  @Roles('parent') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('children/claim')
  claim(@CurrentUser() u: AuthUser, @Body(new ZodPipe(claimBody)) d: any, @Ip() ip: string) { return this.r.claim(u.id, d.code, ip); }
  @Roles('teacher') @HttpCode(201) @Post('classes/:id/assignments') assign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(assign)) d: any) { return this.c.assign(u.id, id, d); }
  @Roles('teacher') @Get('classes/:id/assignments') assignments(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.assignments(u.id, id); }
  @Roles('teacher') @HttpCode(200) @Post('assignments/:id/archive') archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.archiveAssignment(u.id, id); }
  @Roles('teacher') @HttpCode(201) @Post('classes/:id/posts') post(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(post)) d: any) { return this.c.post(u.id, id, d.body); }
  @Roles('teacher') @Get('classes/:id/posts') posts(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.posts(u.id, id); }
  @Roles('teacher') @Get('classes/:id/insights') insights(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.insights(u.id, id); }
  @Roles('teacher') @Get('classes/:id/students/:sid/report') report(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Query('term', new ZodPipe(term)) t: string) { return this.c.report(u.id, id, sid, t); }
  @Roles('teacher') @Put('classes/:id/students/:sid/report') save(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Query('term', new ZodPipe(term)) t: string, @Body(new ZodPipe(comment)) d: any) { return this.c.saveComment(u.id, id, sid, t, d.body); }
  @Roles('teacher') @Throttle(AI) @HttpCode(200) @Post('classes/:id/students/:sid/report/suggest') suggest(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sid', ParseUUIDPipe) sid: string) { return this.c.suggestComment(u.id, id, sid); }
  @Roles('teacher') @Get('classes/:id/attendance') register(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('date', new ZodPipe(dayQuery)) d?: string) { return this.att.register(u.id, id, d); }
  @Roles('teacher') @Put('classes/:id/attendance') markAttendance(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(markSchema)) d: any, @Ip() ip: string) { return this.att.mark(u.id, id, d, ip); }
  @Roles('teacher') @Get('classes/:id/attendance/summary') attendanceSummary(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('days', new ZodPipe(daysQuery)) days: number) { return this.att.summary(u.id, id, days); }
  @Roles('teacher') @Get('classes/:id/pacing') pacing(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.pace.plan(u.id, id); }
  @Roles('teacher') @Put('classes/:id/pacing') setPacing(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(planSchema)) d: any, @Ip() ip: string) { return this.pace.save(u.id, id, d, ip); }
  @Roles('teacher') @Delete('classes/:id/pacing') removePacing(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.pace.remove(u.id, id, ip); }
  @Roles('teacher') @HttpCode(200) @Post('classes/:id/pacing/weeks/:week/assign') assignWeek(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('week', ParseIntPipe) week: number) { return this.pace.assignWeek(u.id, id, week); }
  @Roles('student', 'parent') @Get('me/classroom') mine(@CurrentUser() u: AuthUser) { return this.c.mine(u.id, u.role); }
  @Roles('school_admin') @Get('schools/:id/insights') school(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.c.schoolInsights(u.id, id); }
}
