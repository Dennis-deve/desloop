import { Global, Module } from '@nestjs/common';
import { ModuleGuard } from './requires-module';
import { ModulesController } from './modules.controller';
import { ModulesService } from './modules.service';

@Global()
@Module({ controllers: [ModulesController], providers: [ModulesService, ModuleGuard], exports: [ModulesService, ModuleGuard] })
export class ModulesModule {}
