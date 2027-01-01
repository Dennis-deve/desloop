import { ArgumentsHost, Catch, HttpException, Injectable, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { createHash } from 'crypto';
import { DatabaseService } from '../db/database.service';
import { routeShape, scrub } from './scrub';

const FLUSH_MS = 10_000;

/** Keeps a scrubbed record of server faults so the Watch can see them. Never throws and never slows a request. */
@Injectable()
export class ErrorLogService {
  private readonly log = new Logger(ErrorLogService.name);
  private readonly seen = new Map<string, { at: number; pending: number }>();
  constructor(private readonly db: DatabaseService) {}

  record(err: unknown, req?: { method?: string; originalUrl?: string; url?: string }, status = 500): void {
    try {
      const e = err instanceof Error ? err : new Error(String(err));
      const route = routeShape(req?.originalUrl ?? req?.url ?? '');
      const message = scrub(e.message, 400) || e.name;
      const frames = (e.stack ?? '').split('\n').slice(1).filter((l) => l.includes('/src/') && !l.includes('node_modules'));
      const fingerprint = createHash('sha1').update(`${req?.method ?? ''} ${route} ${message.split('\n')[0]} ${frames[0] ?? ''}`).digest('hex').slice(0, 12);
      const now = Date.now();
      const s = this.seen.get(fingerprint);
      if (s && now - s.at < FLUSH_MS) { s.pending++; return; }
      const add = 1 + (s?.pending ?? 0);
      this.seen.set(fingerprint, { at: now, pending: 0 });
      if (this.seen.size > 500) this.seen.clear();
      void this.db.query(
        `insert into app_errors (fingerprint, method, route, status, message, stack, occurrences) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (fingerprint) do update set occurrences = app_errors.occurrences + $7, last_seen = now()`,
        [fingerprint, req?.method ?? null, route || null, status, message, scrub([e.name, ...frames.slice(0, 6)].join('\n'), 1500), add],
      ).catch((x) => this.log.warn(`Could not record error: ${(x as Error).message}`));
    } catch { /* recording must never break a request */ }
  }
}

/** Records real faults (unexpected exceptions and plain 500s), then lets Nest answer as it always did. */
@Catch()
export class ErrorCaptureFilter extends BaseExceptionFilter {
  constructor(private readonly errors: ErrorLogService) { super(); }
  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() === 'http') {
      const isHttp = exception instanceof HttpException;
      if (!isHttp || exception.getStatus() === 500) this.errors.record(exception, host.switchToHttp().getRequest(), 500);
    }
    super.catch(exception, host);
  }
}
