import { Controller, Get } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { RequiresModule } from '../modules/requires-module';
import { GamificationService } from './gamification.service';

/** A learner sees only their own numbers. There is no leaderboard of children. */
@Roles('student')
@RequiresModule('gamification')
@Controller('me')
export class GamificationController {
  constructor(private readonly g: GamificationService) {}

  @Get('achievements')
  achievements(@CurrentUser() u: AuthUser) {
    return this.g.achievements(u.id);
  }
}
