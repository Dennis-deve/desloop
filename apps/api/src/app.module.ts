import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard, RolesGuard } from './auth/guards';
import { ChildrenModule } from './children/children.module';
import { ContentModule } from './content/content.module';
import { MentorModule } from './mentor/mentor.module';
import { SchoolModule } from './school/school.module';
import { BillingModule } from './billing/billing.module';
import { APP_CONFIG, AppConfig } from './config';
import { ConfigModule } from './config.module';
import { DatabaseModule } from './db/database.module';
import { HealthController } from './health/health.controller';
import { AvailabilityModule } from './common/availability';
import { ModuleGuard } from './modules/requires-module';
import { ModulesModule } from './modules/modules.module';
import { AiStudioModule } from './ai-studio/ai-studio.module';
import { CompetitionsModule } from './competitions/competitions.module';
import { GamificationModule } from './gamification/gamification.module';
import { GrowModule } from './grow/grow.module';
import { NotifyModule } from './notify/notify.module';
import { PathModule } from './path/path.module';
import { ConnectModule } from './connect/connect.module';
import { ProjectsModule } from './projects/projects.module';
import { RetentionModule } from './retention/retention.module';
import { OlympiadsModule } from './olympiads/olympiads.module';
import { StaffModule } from './staff/staff.module';
import { StaffGuard } from './staff/staff.guard';
import { AccountModule } from './account/account.module';
import { InsightsModule } from './insights/insights.module';
import { AssistantsModule } from './assistants/assistants.module';
import { ReportsModule } from './reports/reports.module';
import { ExamsModule } from './exams/exams.module';
import { StudioModule } from './studio/studio.module';
import { SyncModule } from './sync/sync.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { AdminModule } from './admin/admin.module';
import { MarketingModule } from './marketing/marketing.module';
import { GovernanceModule } from './governance/governance.module';
import { WatchModule } from './watch/watch.module';

@Module({
  imports: [
    ConfigModule,
    AvailabilityModule,
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        skipIf: () => cfg.throttleDisabled,
      }),
    }),
    DatabaseModule,
    ModulesModule,
    AuditModule,
    AuthModule,
    ChildrenModule,
    ContentModule,
    MentorModule,
    SchoolModule,
    BillingModule,
    StudioModule,
    StaffModule, PathModule, NotifyModule, ConnectModule, ProjectsModule, RetentionModule, OlympiadsModule, WaitlistModule, AdminModule, MarketingModule, GovernanceModule, WatchModule,
    AccountModule,
    InsightsModule,
    AssistantsModule,
    ReportsModule,
    ExamsModule,
    GrowModule,
    GamificationModule,
    CompetitionsModule,
    AiStudioModule,
    SyncModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: rate limit, then authenticate, then check the role.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: StaffGuard },
    { provide: APP_GUARD, useClass: ModuleGuard },
  ],
})
export class AppModule {}
