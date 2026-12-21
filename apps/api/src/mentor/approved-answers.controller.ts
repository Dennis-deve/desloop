import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { ApprovedAnswersService } from './approved-answers.service';
import { KnowledgeSyncService } from './knowledge-sync.service';

const schema = z.object({
  question: z.string().trim().min(5).max(300), answer: z.string().trim().min(10).max(1500),
  ageBand: z.enum(['7-12', '13-17', 'adult']).nullish(), active: z.boolean().optional(),
});

@Roles('platform_admin')
@Controller('mentor/approved')
export class ApprovedAnswersController {
  constructor(private readonly svc: ApprovedAnswersService, private readonly sync: KnowledgeSyncService) {}
  @Get() list() { return this.svc.list(); }
  @Post() async create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(schema)) d: z.infer<typeof schema>) { const r = await this.svc.create(u.id, d); await this.sync.sync().catch(() => undefined); return r; }
  @Put(':id') async update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(schema)) d: z.infer<typeof schema>) { const r = await this.svc.update(id, d); await this.sync.sync().catch(() => undefined); return r; }
  @Delete(':id') async remove(@Param('id', ParseUUIDPipe) id: string) { const r = await this.svc.remove(id); await this.sync.sync().catch(() => undefined); return r; }
}
