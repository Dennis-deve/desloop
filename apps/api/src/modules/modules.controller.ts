import { Body, Controller, Get, Ip, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ModulesService } from './modules.service';

const toggleSchema = z.object({ enabled: z.boolean() });

@Controller()
export class ModulesController {
  constructor(private readonly modules: ModulesService) {}

  /** What this user's app should show. */
  @Get('modules')
  mine(@CurrentUser() u: AuthUser) {
    return this.modules.visibleTo(u.role);
  }

  @Roles('platform_admin')
  @Get('studio/modules')
  all() {
    return this.modules.all();
  }

  @Roles('platform_admin')
  @Put('studio/modules/:key')
  set(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body(new ZodPipe(toggleSchema)) body: { enabled: boolean }, @Ip() ip: string) {
    return this.modules.set(u.id, key, body.enabled, ip);
  }
}
