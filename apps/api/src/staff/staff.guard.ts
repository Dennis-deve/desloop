import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole, StaffService } from './staff.service';

export const STAFF = 'staffRole';
/** Only a named moderator, the safeguarding lead (who also passes for moderator) or the platform admin. */
export const Staff = (role: StaffRole) => SetMetadata(STAFF, role);

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly staff: StaffService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const need = this.reflector.getAllAndOverride<StaffRole | undefined>(STAFF, [ctx.getHandler(), ctx.getClass()]);
    if (!need) return true;
    const user = ctx.switchToHttp().getRequest().user;
    if (!user || !(await this.staff.can(user.id, need))) throw new ForbiddenException();
    return true;
  }
}
