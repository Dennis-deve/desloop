import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { NextFunction, Request, Response } from 'express';

export type Priority = 'critical' | 'normal' | 'low';
export type Level = 'ok' | 'pressure' | 'overload';

export interface ShedOptions {
  /** Requests being handled at once before this instance says "busy". */
  maxInflight: number;
  /** Event loop delay (p99, ms) that counts as overload. Half of it counts as pressure. */
  lagMs: number;
  disabled?: boolean;
}

/**
 * Decides which requests matter most when an instance is struggling:
 *  - critical: health checks, the payment webhook, token refresh. Never shed, so money and sign-in keep working.
 *  - low: AI answers, studio drafting and heavy dashboards. Shed first. The app already has a fallback for each.
 *  - normal: everything else (sync, lessons). Shed only on real overload; the offline-first client retries later.
 */
export function priorityOf(method: string, path: string): Priority {
  if (path === '/health' || path.startsWith('/health/')) return 'critical';
  if (path === '/billing/webhook' || path === '/auth/refresh') return 'critical';
  if (path === '/mentor/ask' || path === '/ai-studio/chat' || path === '/studio/generate') return 'low';
  if (method === 'GET' && (path === '/parent/overview' || /^\/classes\/[^/]+\/progress$/.test(path) || /^\/schools\/[^/]+\/overview$/.test(path))) return 'low';
  return 'normal';
}

export class LoadMonitor {
  inflight = 0;
  draining = false;
  shedCount = 0;
  private lag = 0;
  private readonly histogram = monitorEventLoopDelay({ resolution: 10 });
  private timer?: NodeJS.Timeout;

  constructor(readonly opts: ShedOptions) {}

  start(): void {
    this.histogram.enable();
    this.timer = setInterval(() => {
      this.lag = this.histogram.percentile(99) / 1e6;
      this.histogram.reset();
    }, 2000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.histogram.disable();
  }

  get lagMs(): number {
    return this.lag;
  }

  /** Test hook: pretend the event loop is this slow. */
  setLagForTest(ms: number): void {
    this.lag = ms;
  }

  level(): Level {
    const { maxInflight, lagMs } = this.opts;
    if (this.inflight >= maxInflight || this.lag >= lagMs) return 'overload';
    if (this.inflight >= maxInflight * 0.6 || this.lag >= lagMs / 2) return 'pressure';
    return 'ok';
  }

  snapshot() {
    return { level: this.level(), inflight: this.inflight, lagMs: Math.round(this.lag), shed: this.shedCount, draining: this.draining };
  }
}

export function loadShedMiddleware(monitor: LoadMonitor) {
  return (req: Request, res: Response, next: NextFunction) => {
    const path = req.path;
    if (req.method === 'OPTIONS') return next(); // CORS preflights are cheap and must not fail

    if (monitor.draining) res.setHeader('Connection', 'close'); // finish this request, then reconnect to a healthy instance

    const priority = priorityOf(req.method, path);
    if (!monitor.opts.disabled && priority !== 'critical') {
      const level = monitor.level();
      if (level === 'overload' || (level === 'pressure' && priority === 'low')) {
        monitor.shedCount++;
        // Jitter stops every client coming back at the same instant.
        const retry = 1 + Math.floor(Math.random() * 4);
        res.setHeader('Retry-After', String(retry));
        res.status(503).json({ statusCode: 503, message: 'The server is busy right now. Please try again in a moment.', retryAfterSeconds: retry });
        return;
      }
    }

    monitor.inflight++;
    let counted = true;
    const done = () => { if (counted) { counted = false; monitor.inflight--; } };
    res.on('finish', done);
    res.on('close', done);
    next();
  };
}
