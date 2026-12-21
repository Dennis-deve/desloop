import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RequiresModule } from '../modules/requires-module';
import { ChatDto, chatSchema } from './ai-studio.schemas';
import { AiStudioService } from './ai-studio.service';

@Roles('student')
@RequiresModule('ai-studio')
@Controller('ai-studio')
export class AiStudioController {
  constructor(private readonly svc: AiStudioService) {}

  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @HttpCode(200)
  @Post('chat')
  chat(@CurrentUser() u: AuthUser, @Body(new ZodPipe(chatSchema)) dto: ChatDto, @Ip() ip: string) {
    return this.svc.chat(u.id, dto, ip);
  }
}
