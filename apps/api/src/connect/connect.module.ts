import { Global, Module } from '@nestjs/common';
import { ConnectionsController } from './connections.controller';
import { GithubService } from './github.service';
import { IntegrationsController } from './integrations.controller';
import { OutboxService } from './outbox.service';
import { RunnerController } from './runner.controller';
import { RunnerService } from './runner.service';

@Global()
@Module({ controllers: [RunnerController, IntegrationsController, ConnectionsController], providers: [OutboxService, RunnerService, GithubService], exports: [OutboxService] })
export class ConnectModule {}
