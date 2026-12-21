import { Controller, Get } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { RequiresModule } from '../modules/requires-module';
import { CompetitionsService } from './competitions.service';

/** Personal weekly challenges. A learner sees only their own progress: no leaderboard of children. */
@Roles('student')
@RequiresModule('competitions')
@Controller('me')
export class CompetitionsController {
  constructor(private readonly c: CompetitionsService) {}

  @Get('challenges')
  challenges(@CurrentUser() u: AuthUser) {
    return this.c.weekly(u.id);
  }
}
