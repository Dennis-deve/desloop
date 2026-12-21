import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { SafeguardingService } from './safeguarding.service';
import { StaffService } from './staff.service';
import * as S from './staff.schemas';

@Controller('staff')
export class StaffController {
  constructor(private readonly staff: StaffService, private readonly cases: SafeguardingService) {}

  /** Anyone signed in can ask what staff roles they hold. The web app uses it to show the Staff link. */
  @Get('me') me(@CurrentUser() u: AuthUser) { return this.staff.me(u.id); }

  @Roles('platform_admin') @Get('roster') roster() { return this.staff.list(); }
  @Roles('platform_admin') @HttpCode(200) @Post('roster') appoint(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.appointSchema)) d: any) { return this.staff.appoint(u.id, d.email, d.role); }
  @Roles('platform_admin') @Delete('roster/:userId/:role') remove(@CurrentUser() u: AuthUser, @Param('userId', ParseUUIDPipe) id: string, @Param('role') role: string) { return this.staff.remove(u.id, id, S.removeSchema.parse({ role }).role); }

  @Get('cases') list(@CurrentUser() u: AuthUser, @Query('status') status = 'open') { return this.cases.list(u.id, ['open', 'escalated', 'closed', 'all'].includes(status) ? status : 'open'); }
  @HttpCode(201) @Post('cases') open(@CurrentUser() u: AuthUser, @Body(new ZodPipe(S.manualCaseSchema)) d: any) { return this.cases.openManual(u.id, d); }
  @Get('cases/:id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) { return this.cases.get(u.id, id, ip); }
  @HttpCode(200) @Post('cases/:id/note') note(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.noteSchema)) d: any) { return this.cases.note(u.id, id, d.body); }
  @HttpCode(200) @Post('cases/:id/escalate') escalate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.noteSchema)) d: any) { return this.cases.escalate(u.id, id, d.body); }
  @HttpCode(200) @Post('cases/:id/reassess') reassess(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.cases.reassess(u.id, id); }
  @HttpCode(200) @Post('cases/:id/decide') decide(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(S.decideSchema)) d: any, @Ip() ip: string) { return this.cases.decide(u.id, id, d, ip); }
}
