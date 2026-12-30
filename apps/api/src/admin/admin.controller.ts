import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AdminService } from './admin.service';
import { AnnouncementInput, announcementSchema, grantSchema, reasonSchema } from './admin.schemas';

type Reason = { reason: string };

@Controller()
export class AdminController {
  constructor(private readonly a: AdminService) {}

  // People
  @Roles('platform_admin') @Get('admin/users')
  users(@Query() q: { q?: string; role?: string; status?: string; limit?: string; offset?: string }) { return this.a.users({ ...q, limit: Number(q.limit), offset: Number(q.offset) }); }
  @Roles('platform_admin') @Get('admin/users/:id') user(@Param('id', ParseUUIDPipe) id: string) { return this.a.user(id); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/disable')
  disable(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reasonSchema)) d: Reason, @Ip() ip: string) { return this.a.setStatus(id, u.id, 'disabled', d.reason, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/enable')
  enable(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.a.setStatus(id, u.id, 'active', undefined, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/signout')
  signout(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.a.signOutEverywhere(id, u.id, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/unlock')
  unlock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.a.unlock(id, u.id, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/grant-access')
  grant(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(grantSchema)) d: { days: number; reason: string }, @Ip() ip: string) { return this.a.grantAccess(id, u.id, d.days, d.reason, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/users/:id/revoke-access')
  revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reasonSchema)) d: Reason, @Ip() ip: string) { return this.a.revokeAccess(id, u.id, d.reason, ip); }

  // Audit trail
  @Roles('platform_admin') @Get('admin/audit')
  audit(@Query() q: Record<string, string>) { return this.a.auditTrail({ ...q, limit: Number(q.limit), offset: Number(q.offset) }); }
  @Roles('platform_admin') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Get('admin/audit.csv')
  async auditCsv(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>, @Res() res: Response, @Ip() ip: string) {
    res.setHeader('content-type', 'text/csv; charset=utf-8'); res.setHeader('content-disposition', 'attachment; filename="desloop-audit.csv"');
    res.send(await this.a.auditCsv(q, u.id, ip));
  }

  // Announcements
  @Roles('platform_admin') @Get('admin/announcements') list() { return this.a.listAnnouncements(); }
  @Roles('platform_admin') @HttpCode(201) @Post('admin/announcements')
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(announcementSchema)) d: AnnouncementInput, @Ip() ip: string) { return this.a.createAnnouncement(d, u.id, ip); }
  @Roles('platform_admin') @HttpCode(200) @Put('admin/announcements/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(announcementSchema.partial())) d: Partial<AnnouncementInput>, @Ip() ip: string) { return this.a.updateAnnouncement(id, d, u.id, ip); }
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('announcements/active') active() { return this.a.live(); }
  @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('announcements/mine') mine(@CurrentUser() u: AuthUser) { return this.a.live(u); }

  // Health
  @Roles('platform_admin') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get('admin/health') health() { return this.a.health(); }
}
