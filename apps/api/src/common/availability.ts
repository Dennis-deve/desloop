import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { LoadMonitor } from './load-shed';

export const LOAD_MONITOR = Symbol('LOAD_MONITOR');

/** One monitor per process, shared by the middleware, the readiness check and shutdown. */
@Global()
@Module({
  providers: [
    {
      provide: LOAD_MONITOR,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => {
        const m = new LoadMonitor({ maxInflight: cfg.shedMaxInflight, lagMs: cfg.shedLagMs, disabled: cfg.shedDisabled });
        m.start();
        return m;
      },
    },
  ],
  exports: [LOAD_MONITOR],
})
export class AvailabilityModule {}
