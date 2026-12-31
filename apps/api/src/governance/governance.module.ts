import { Global, Module } from '@nestjs/common';
import { AiLimitsService } from './ai-limits.service';
import { DeletionService } from './deletion.service';
import { GovernanceController } from './governance.controller';
import { SchoolApprovalService } from './school-approval.service';

@Global()
@Module({ controllers: [GovernanceController], providers: [AiLimitsService, DeletionService, SchoolApprovalService], exports: [AiLimitsService, SchoolApprovalService] })
export class GovernanceModule {}
