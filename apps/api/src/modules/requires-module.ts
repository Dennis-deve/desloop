import { CanActivate, ExecutionContext, Injectable, NotFoundException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ModulesService } from './modules.service';

export const REQUIRES_MODULE = 'requiresModule';

/** The route answers only while this module is switched on. Otherwise it behaves as if it does not exist. */
export const RequiresModule = (key: string) => SetMetadata(REQUIRES_MODULE, key);

@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly modules: ModulesService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(REQUIRES_MODULE, [ctx.getHandler(), ctx.getClass()]);
    if (!key) return true;
    if (await this.modules.isEnabled(key)) return true;
    throw new NotFoundException('Not found');
  }
}
