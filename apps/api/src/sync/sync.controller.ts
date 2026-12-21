import { Body, Controller, Get, HttpCode, Ip, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { PullQuery, PushDto, pullQuerySchema, pushSchema } from './sync.schemas';
import { SyncService } from './sync.service';

@Roles('student')
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @HttpCode(200)
  @Post('push')
  push(@CurrentUser() user: AuthUser, @Body(new ZodPipe(pushSchema)) dto: PushDto, @Ip() ip: string) {
    return this.sync.push(user.id, dto, ip);
  }

  @Get('pull')
  pull(@CurrentUser() user: AuthUser, @Query(new ZodPipe(pullQuerySchema)) q: PullQuery) {
    return this.sync.pull(user.id, q);
  }
}
