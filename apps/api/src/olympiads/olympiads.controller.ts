import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { OlympiadsService } from './olympiads.service';

const inputSchema = z.object({
  title: z.string().trim().min(3).max(120), description: z.string().trim().max(1000).default(''),
  division: z.enum(['7-12', '13-17', 'adult']), opensAt: z.string().datetime(), closesAt: z.string().datetime(),
  minutes: z.number().int().min(5).max(180), published: z.boolean().default(false),
  questions: z.array(z.object({ prompt: z.string().min(3).max(500), choices: z.array(z.string().min(1).max(200)).min(2).max(5), answer: z.number().int().min(0), points: z.number().int().min(1).max(10).optional() })).min(3).max(100),
});
const submitSchema = z.object({ answers: z.array(z.number().int().min(-1).max(4)).max(100) });

@RequiresModule('olympiads')
@Controller('olympiads')
export class OlympiadsController {
  constructor(private readonly o: OlympiadsService) {}

  @Roles('platform_admin') @Get('admin') admin() { return this.o.adminList(); }
  @Roles('platform_admin') @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(inputSchema)) d: any) { return this.o.create(u.id, d); }
  @Roles('platform_admin') @Put(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(inputSchema)) d: any) { return this.o.update(id, d); }

  @Roles('student', 'parent', 'teacher', 'school_admin') @Get() list(@CurrentUser() u: AuthUser) { return this.o.list(u.id, u.role); }
  @Roles('student') @HttpCode(200) @Post(':id/start') start(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.o.start(u.id, id); }
  @Roles('student') @HttpCode(200) @Post(':id/submit') submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(submitSchema)) d: { answers: number[] }) { return this.o.submit(u.id, id, d.answers); }
  @Roles('student') @Get(':id/leaderboard') board(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.o.leaderboard(u.id, id); }
}
