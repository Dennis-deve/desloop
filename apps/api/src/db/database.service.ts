import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';
import { APP_CONFIG, AppConfig } from '../config';
import { runMigrations } from './migrate';

// bigint (server_version, sequences) and numeric (scores) come back as numbers, not strings.
types.setTypeParser(20, (v: string) => Number.parseInt(v, 10));
types.setTypeParser(1700, (v: string) => Number.parseFloat(v));

/** Anything that can run a query: the pool or a transaction client. */
export interface Queryable {
  query<R extends QueryResultRow = any>(text: string, params?: unknown[]): Promise<QueryResult<R>>;
}

@Injectable()
export class DatabaseService implements Queryable, OnModuleInit, OnModuleDestroy {
  readonly pool: Pool;

  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {
    this.pool = new Pool({
      connectionString: cfg.databaseUrl,
      max: cfg.dbPoolSize,
      // A stuck query or a full pool must fail fast so the request errors (and is retried) instead of piling up.
      statement_timeout: cfg.dbStatementTimeoutMs,
      connectionTimeoutMillis: cfg.dbConnectTimeoutMs,
      idleTimeoutMillis: 30_000,
      keepAlive: true,
    });
    this.pool.on('error', (err) => console.error('Idle database client error:', err.message)); // never crash on a dropped idle connection
  }

  async onModuleInit(): Promise<void> {
    if (this.cfg.autoMigrate) await runMigrations(this.pool);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  query<R extends QueryResultRow = any>(text: string, params?: unknown[]): Promise<QueryResult<R>> {
    return this.pool.query<R>(text, params as any[]);
  }

  async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (err) {
      try {
        await client.query('rollback');
      } catch {
        // connection is already broken; the original error matters more
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
