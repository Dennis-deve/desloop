import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { ProjectsService } from './projects.service';

const submitSchema = z.object({
  tool: z.string().regex(/^[a-z0-9-]{3,30}$/), title: z.string().trim().min(2).max(100),
  url: z.string().max(600).optional(), code: z.string().max(20_000).optional(), note: z.string().max(2000).optional(),
  lessonId: z.string().regex(/^[a-z0-9-]+$/).max(80).optional(), stepIndex: z.number().int().min(0).max(100).optional(),
});
const shareSchema = z.object({ enabled: z.boolean() });

@RequiresModule('integrations')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly svc: ProjectsService) {}

  @Roles('student') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post()
  submit(@CurrentUser() u: AuthUser, @Body(new ZodPipe(submitSchema)) d: z.infer<typeof submitSchema>) { return this.svc.submit(u.id, d); }

  @Roles('student') @Get() mine(@CurrentUser() u: AuthUser) { return this.svc.mine(u.id); }
  @Roles('student') @Get('lesson/:lessonId') forLesson(@CurrentUser() u: AuthUser, @Param('lessonId') id: string) { return this.svc.forLesson(u.id, id); }
  @Roles('student') @Get('share') share(@CurrentUser() u: AuthUser) { return this.svc.shareFor(u.id); }
  @Roles('student') @HttpCode(200) @Put('share') setMine(@CurrentUser() u: AuthUser, @Ip() ip: string, @Body(new ZodPipe(shareSchema)) d: z.infer<typeof shareSchema>) { return this.svc.setShare(u.id, u.id, d.enabled, ip); }

  @Roles('parent') @Get('children') children(@CurrentUser() u: AuthUser) { return this.svc.children(u.id); }
  @Roles('parent') @Get('children/:childId') child(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) id: string) { return this.svc.forChild(u.id, id); }
  @Roles('parent') @HttpCode(200) @Put('children/:childId/share') setChild(@CurrentUser() u: AuthUser, @Ip() ip: string, @Param('childId', ParseUUIDPipe) id: string, @Body(new ZodPipe(shareSchema)) d: z.infer<typeof shareSchema>) { return this.svc.setShare(u.id, id, d.enabled, ip); }

  /** Anyone with the link can look, nobody can change anything. */
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('showcase/:token') showcase(@Param('token') t: string) { return this.svc.showcase(t); }
}
