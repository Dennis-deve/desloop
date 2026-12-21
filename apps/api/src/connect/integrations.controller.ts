import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ZodPipe } from '../common/zod.pipe';
import { DatabaseService } from '../db/database.service';
import { RequiresModule } from '../modules/requires-module';
import { Band, toolsFor } from './environments';
import { GithubService } from './github.service';

const exportSchema = z.object({
  token: z.string().min(20).max(300), repo: z.string().max(80), description: z.string().max(200).default(''), private: z.boolean().default(true),
  files: z.array(z.object({ path: z.string().max(120), content: z.string().max(200_000) })).min(1).max(40),
});

@RequiresModule('integrations')
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly db: DatabaseService, private readonly gh: GithubService) {}

  private async band(u: AuthUser): Promise<Band> {
    if (u.role !== 'student') return 'adult';
    const r = (await this.db.query('select age_band from users where id = $1', [u.id])).rows[0];
    return (r?.age_band ?? '7-12') as Band;
  }

  /** Only the tools that are right for this person's age. */
  @Get('tools') async tools(@CurrentUser() u: AuthUser) { const band = await this.band(u); return { band, tools: toolsFor(band) }; }

  @Roles('student', 'teacher', 'school_admin', 'platform_admin')
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('github/export')
  async export(@CurrentUser() u: AuthUser, @Body(new ZodPipe(exportSchema)) d: z.infer<typeof exportSchema>) {
    return this.gh.export(await this.band(u), d.token, d.repo, d.description, d.private, d.files);
  }
}
