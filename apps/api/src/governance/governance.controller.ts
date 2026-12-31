import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AiLimitsService, limitsSchema, AiLimits } from './ai-limits.service';
import { approveDeletionSchema, DeletionService, rejectDeletionSchema, requestDeletionSchema } from './deletion.service';
import { approveSchoolSchema, SchoolApprovalService, seatsSchema, suspendSchoolSchema } from './school-approval.service';

@Controller()
export class GovernanceController {
  constructor(private readonly ai: AiLimitsService, private readonly del: DeletionService, private readonly schools: SchoolApprovalService) {}

  // AI usage and cost limits
  @Roles('platform_admin') @Get('admin/ai/usage')
  usage(@Query('days') days?: string) { return this.ai.report(Number(days) || 14); }
  @Roles('platform_admin') @Put('admin/ai/limits')
  setLimits(@CurrentUser() u: AuthUser, @Body(new ZodPipe(limitsSchema)) d: AiLimits, @Ip() ip: string) { return this.ai.setLimits(u.id, d, ip); }

  // Deletion requests: the person
  @Get('account/deletion-request') mine(@CurrentUser() u: AuthUser) { return this.del.mine(u.id); }
  @HttpCode(201) @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('account/deletion-request')
  request(@CurrentUser() u: AuthUser, @Body(new ZodPipe(requestDeletionSchema)) d: { password: string; reason?: string }, @Ip() ip: string) { return this.del.request(u.id, d.password, d.reason, ip); }
  @Delete('account/deletion-request') cancel(@CurrentUser() u: AuthUser, @Ip() ip: string) { return this.del.cancel(u.id, ip); }

  // Deletion requests: the admin queue
  @Roles('platform_admin') @Get('admin/deletion-requests') queue(@Query('status') status?: string) { return this.del.queue(status); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/deletion-requests/:id/approve')
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(approveDeletionSchema)) d: { graceDays: number; note?: string }, @Ip() ip: string) { return this.del.approve(u.id, id, d.graceDays, d.note, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/deletion-requests/:id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(rejectDeletionSchema)) d: { note: string }, @Ip() ip: string) { return this.del.reject(u.id, id, d.note, ip); }

  // Schools: approval and seats
  @Roles('platform_admin') @Get('admin/schools') schoolList(@Query('status') status?: string) { return this.schools.list(status); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/schools/:id/approve')
  schoolApprove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(approveSchoolSchema)) d: { seatLimit: number | null; note?: string }, @Ip() ip: string) { return this.schools.approve(u.id, id, d.seatLimit, d.note, ip); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/schools/:id/suspend')
  schoolSuspend(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(suspendSchoolSchema)) d: { reason: string }, @Ip() ip: string) { return this.schools.suspend(u.id, id, d.reason, ip); }
  @Roles('platform_admin') @Put('admin/schools/:id/seats')
  schoolSeats(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(seatsSchema)) d: { seatLimit: number | null }, @Ip() ip: string) { return this.schools.setSeats(u.id, id, d.seatLimit, ip); }
}
