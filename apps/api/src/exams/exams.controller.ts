import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { ExamsService } from './exams.service';

const create = z.object({ id: z.string().regex(/^[a-z0-9-]+$/).max(60), title: z.string().trim().min(3).max(120), courseId: z.string().min(1).max(60), questions: z.number().int().min(3).max(60), minutes: z.number().int().min(5).max(240), passPercent: z.number().int().min(1).max(100), feeMinor: z.number().int().min(0).max(100_000_000), currency: z.string().length(3).optional() }).strict();
const active = z.object({ active: z.boolean() }).strict();
const enter = z.object({ studentId: z.string().uuid().optional() }).strict();
const submit = z.object({ answers: z.array(z.number().int().min(0).max(10)).max(60) }).strict();

@Controller()
export class ExamsController {
  constructor(private readonly x: ExamsService) {}
  @Roles('platform_admin') @Get('admin/exams') adminList() { return this.x.adminList(); }
  @Roles('platform_admin') @HttpCode(201) @Post('admin/exams') create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(create)) d: any) { return this.x.create(u.id, d); }
  @Roles('platform_admin') @Put('admin/exams/:id') toggle(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(active)) d: any) { return this.x.setActive(u.id, id, d.active); }
  @Roles('student', 'parent') @Get('exams') list(@CurrentUser() u: AuthUser) { return this.x.list(u.id); }
  @Roles('student', 'parent') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('exams/:id/enter') enter(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(enter)) d: any) { return this.x.enter(u.id, id, d.studentId); }
  @Roles('student', 'parent') @HttpCode(200) @Post('exams/verify/:reference') verify(@CurrentUser() u: AuthUser, @Param('reference') ref: string) { return this.x.verify(u.id, ref.slice(0, 60)); }
  @Roles('student') @HttpCode(200) @Post('exams/entries/:id/start') start(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.x.start(u.id, id); }
  @Roles('student') @HttpCode(200) @Post('exams/entries/:id/submit') submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(submit)) d: any) { return this.x.submit(u.id, id, d.answers); }
}
