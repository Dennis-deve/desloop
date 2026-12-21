import { RequiresModule } from '../modules/requires-module';
import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AskDto, askSchema } from './mentor.schemas';
import { MentorService } from './mentor.service';

@Roles('student')
@RequiresModule('ai-mentor')
@Controller('mentor')
export class MentorController {
  constructor(private readonly mentor: MentorService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('ask')
  ask(@CurrentUser() user: AuthUser, @Body(new ZodPipe(askSchema)) dto: AskDto, @Ip() ip: string) {
    return this.mentor.ask(user.id, dto, ip);
  }
}
