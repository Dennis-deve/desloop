import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { ReportsService } from './reports.service';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const issue = z.object({ schoolId: z.string().uuid(), unitPriceMinor: z.number().int().min(0).max(100_000_000), periodStart: day, periodEnd: day, currency: z.string().length(3).optional(), note: z.string().trim().max(300).optional() }).strict();
const mark = z.object({ note: z.string().trim().max(300).optional() }).strict();

@Controller()
export class ReportsController {
  constructor(private readonly r: ReportsService) {}
  @Roles('platform_admin') @Get('admin/exports') datasets() { return { datasets: this.r.datasets() }; }
  @Roles('platform_admin') @Get('admin/exports/:key') data(@CurrentUser() u: AuthUser, @Param('key') key: string, @Query('format') f?: string) { return this.r.dataset(u.id, key, f === 'csv' ? 'csv' : 'json'); }
  @Roles('platform_admin') @Get('admin/invoices/schools') schools() { return this.r.schools(); }
  @Roles('platform_admin') @Get('admin/invoices') list() { return this.r.list(); }
  @Roles('platform_admin') @HttpCode(201) @Post('admin/invoices') issue(@CurrentUser() u: AuthUser, @Body(new ZodPipe(issue)) d: any) { return this.r.issue(u.id, d); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/invoices/:id/paid') paid(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(mark)) d: any) { return this.r.mark(u.id, id, 'paid', d.note); }
  @Roles('platform_admin') @HttpCode(200) @Post('admin/invoices/:id/void') void_(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(mark)) d: any) { return this.r.mark(u.id, id, 'void', d.note); }
  @Roles('school_admin') @Get('school/invoices') mine(@CurrentUser() u: AuthUser) { return this.r.list(u.id); }
  @Roles('school_admin') @Get('school/invoices/:id') one(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.r.get(id, u.id); }
}
