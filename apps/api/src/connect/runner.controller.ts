import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { RequiresModule } from '../modules/requires-module';
import { ZodPipe } from '../common/zod.pipe';
import { RunnerService } from './runner.service';

const runSchema = z.object({ language: z.string().max(20), source: z.string().min(1).max(20_000), stdin: z.string().max(2000).optional() });

@RequiresModule('server-languages')
@Controller('runner')
export class RunnerController {
  constructor(private readonly r: RunnerService) {}
  @Get('languages') languages() { return this.r.languages(); }
  /** Learners and teachers only, and tightly rate limited because every run costs real server time. */
  @Roles('student', 'teacher', 'school_admin', 'platform_admin')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200) @Post('run')
  run(@CurrentUser() _u: AuthUser, @Body(new ZodPipe(runSchema)) d: z.infer<typeof runSchema>) { return this.r.run(d.language, d.source, d.stdin); }
}
