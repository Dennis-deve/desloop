import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { NotifyService } from './notify.service';
import { prefsSchema, subscribeSchema, unsubscribeSchema } from './notify.schemas';

@Controller('notify')
export class NotifyController {
  constructor(private readonly n: NotifyService) {}

  @Roles('student') @Get('first-week') firstWeek(@CurrentUser() u: AuthUser) { return this.n.firstWeekState(u.id); }
  @Get('config') config() { return this.n.config(); }
  @HttpCode(200) @Post('subscribe') sub(@CurrentUser() u: AuthUser, @Body(new ZodPipe(subscribeSchema)) d: any) { return this.n.subscribe(u.id, d); }
  @HttpCode(200) @Post('unsubscribe') unsub(@CurrentUser() u: AuthUser, @Body(new ZodPipe(unsubscribeSchema)) d: { endpoint: string }) { return this.n.unsubscribe(u.id, d.endpoint); }

  /** Your own settings. For a child these are set by their parent, below. */
  @Get('prefs') prefs(@CurrentUser() u: AuthUser) { return this.n.prefs(u.id); }
  @Put('prefs') set(@CurrentUser() u: AuthUser, @Body(new ZodPipe(prefsSchema)) d: any) {
    if (u.role === 'student') return this.n.prefsForStudentSelf(u.id, d);
    return this.n.setPrefs(u.id, d);
  }

  @Roles('parent') @Get('children/:childId/prefs') async childPrefs(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) id: string) {
    if (!(await this.n.childPrefsAllowed(u.id, id))) throw new ForbiddenException();
    return this.n.prefs(id);
  }
  @Roles('parent') @Put('children/:childId/prefs') async setChild(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) id: string, @Body(new ZodPipe(prefsSchema)) d: any) {
    if (!(await this.n.childPrefsAllowed(u.id, id))) throw new ForbiddenException();
    return this.n.setPrefs(id, d);
  }
}
