import { Global, Module } from '@nestjs/common';
import { SafeguardingService } from './safeguarding.service';
import { StaffController } from './staff.controller';
import { StaffGuard } from './staff.guard';
import { StaffService } from './staff.service';

@Global()
@Module({
  controllers: [StaffController],
  providers: [StaffService, SafeguardingService, StaffGuard],
  exports: [StaffService, SafeguardingService, StaffGuard],
})
export class StaffModule {}
