import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { LOAD_MONITOR } from '../common/availability';
import { LoadMonitor } from '../common/load-shed';
import { DatabaseService } from '../db/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService, @Inject(LOAD_MONITOR) private readonly monitor: LoadMonitor) {}

  /** Liveness: the process is up and can reach its database. */
  @Public()
  @Get()
  async check() {
    try {
      await this.db.query('select 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    return { status: 'ok', database: 'up', time: new Date().toISOString() };
  }

  /**
   * Readiness: should the load balancer send traffic here? No while draining for a shutdown or when the database is gone.
   * Overload is deliberately NOT a reason to fail readiness: if every copy failed it at once the balancer would take the whole
   * service offline. Shedding handles overload one request at a time instead.
   */
  @Public()
  @Get('ready')
  async ready() {
    if (this.monitor.draining) throw new ServiceUnavailableException({ status: 'draining', ...this.monitor.snapshot() });
    try {
      await this.db.query('select 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'database-down', ...this.monitor.snapshot() });
    }
    return { status: 'ready', ...this.monitor.snapshot() };
  }
}
