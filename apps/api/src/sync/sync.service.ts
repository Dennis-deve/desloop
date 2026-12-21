import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PoolClient } from 'pg';
import { ContentService } from '../content/content.service';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';
import {
  Change,
  ChangeResult,
  ProgressChange,
  ProjectChange,
  PullQuery,
  PushDto,
  QuizAttemptChange,
  changeSchema,
} from './sync.schemas';

export interface PullResponse {
  changes: Array<{
    entity: 'lesson_progress' | 'quiz_attempt' | 'project';
    id: string;
    deleted: boolean;
    serverVersion: number;
    data: Record<string, unknown>;
  }>;
  nextSince: number;
  hasMore: boolean;
}

const sameFiles = (a: Record<string, string>, b: Record<string, string>) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

@Injectable()
export class SyncService {
  private readonly log = new Logger(SyncService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly content: ContentService,
  ) {}

  async push(userId: string, dto: PushDto, ip?: string): Promise<{ results: ChangeResult[] }> {
    const results = await this.db.tx(async (c) => {
      // One writer per student at a time. server_version is assigned inside this transaction, so
      // with the lock a student's versions commit in order and a pull cursor can never skip a row.
      await c.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]);

      const out: ChangeResult[] = [];
      for (const raw of dto.changes) out.push(await this.applyOne(c, userId, raw));

      const counts: Record<string, number> = {};
      for (const r of out) counts[r.status] = (counts[r.status] ?? 0) + 1;
      await this.audit.log(
        { actorId: userId, action: 'sync.push', ip, meta: { deviceId: dto.deviceId, counts } },
        c,
      );
      return out;
    });
    return { results };
  }

  async pull(userId: string, q: PullQuery): Promise<PullResponse> {
    const { rows } = await this.db.query(
      `select * from (
         select 'lesson_progress'::text as entity, id, deleted, server_version,
                jsonb_build_object('lessonId', lesson_id, 'furthestStep', furthest_step,
                                   'completed', completed, 'version', version,
                                   'updatedAt', updated_at) as data
           from lesson_progress where student_id = $1 and server_version > $2
         union all
         select 'quiz_attempt'::text, id, deleted, server_version,
                jsonb_build_object('quizId', quiz_id, 'score', score, 'answers', answers,
                                   'attemptedAt', attempted_at, 'version', version)
           from quiz_attempts where student_id = $1 and server_version > $2
         union all
         select 'project'::text, id, deleted, server_version,
                jsonb_build_object('name', name, 'files', files, 'version', version,
                                   'conflictOf', conflict_of, 'updatedAt', updated_at)
           from projects where student_id = $1 and server_version > $2
       ) t
       order by server_version asc
       limit $3`,
      [userId, q.since, q.limit + 1],
    );

    const hasMore = rows.length > q.limit;
    const page = rows.slice(0, q.limit);
    return {
      changes: page.map((r) => ({
        entity: r.entity,
        id: r.id,
        deleted: r.deleted,
        serverVersion: r.server_version,
        data: r.data,
      })),
      nextSince: page.length ? page[page.length - 1].server_version : q.since,
      hasMore,
    };
  }

  // ------------------------------------------------------------------ one change

  private async applyOne(c: PoolClient, userId: string, raw: unknown): Promise<ChangeResult> {
    const parsed = changeSchema.safeParse(raw);
    if (!parsed.success) {
      const maybeId = (raw as { changeId?: unknown } | null)?.changeId;
      return { changeId: typeof maybeId === 'string' ? maybeId : null, status: 'rejected', reason: 'invalid' };
    }
    const change = parsed.data;

    // A retry of a change we already applied gets the original answer back.
    const prior = await c.query<{ result: ChangeResult }>(
      'select result from sync_applied where user_id = $1 and change_id = $2',
      [userId, change.changeId],
    );
    if (prior.rowCount) return { ...prior.rows[0].result, status: 'duplicate' };

    await c.query('savepoint change_sp');
    let result: ChangeResult;
    try {
      result = await this.apply(c, userId, change);
      await c.query('release savepoint change_sp');
    } catch (err) {
      await c.query('rollback to savepoint change_sp');
      // Log the failure, never the learner's data.
      this.log.error(`sync change ${change.changeId} (${change.entity}) failed: ${(err as Error).message}`);
      return { changeId: change.changeId, status: 'rejected', reason: 'error' };
    }

    if (result.status !== 'rejected') {
      await c.query(
        'insert into sync_applied (user_id, change_id, result) values ($1, $2, $3) on conflict do nothing',
        [userId, change.changeId, JSON.stringify(result)],
      );
    }
    return result;
  }

  private apply(c: PoolClient, userId: string, change: Change): Promise<ChangeResult> {
    switch (change.entity) {
      case 'lesson_progress':
        return this.applyProgress(c, userId, change);
      case 'quiz_attempt':
        return this.applyQuizAttempt(c, userId, change);
      case 'project':
        return this.applyProject(c, userId, change);
    }
  }

  /** Progress merges to the furthest point reached, so two devices can never move it backwards. */
  private async applyProgress(c: PoolClient, userId: string, change: ProgressChange): Promise<ChangeResult> {
    const { changeId, id, clientUpdatedAt, data } = change;
    // A child cannot skip ahead on the curriculum by sending progress for a lesson that is still locked.
    const lessonRef = await this.content.lesson(data.lessonId).catch(() => null);
    if (lessonRef) {
      const g = await this.content.gate?.check(userId, lessonRef.lesson);
      if (g && !g.ok) return { changeId, status: 'rejected', reason: 'forbidden' };
    }

    const byId = await c.query<{ student_id: string; lesson_id: string }>(
      'select student_id, lesson_id from lesson_progress where id = $1',
      [id],
    );
    if (byId.rowCount) {
      if (byId.rows[0].student_id !== userId) return { changeId, status: 'rejected', reason: 'forbidden' };
      if (byId.rows[0].lesson_id !== data.lessonId) return { changeId, status: 'rejected', reason: 'invalid' };
    }

    const res = await c.query<{ id: string; version: number; server_version: number; inserted: boolean }>(
      `insert into lesson_progress (id, student_id, lesson_id, furthest_step, completed, client_updated_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (student_id, lesson_id) do update set
         furthest_step = greatest(lesson_progress.furthest_step, excluded.furthest_step),
         completed = lesson_progress.completed or excluded.completed,
         client_updated_at = greatest(lesson_progress.client_updated_at, excluded.client_updated_at),
         version = lesson_progress.version + 1,
         deleted = false
       where lesson_progress.furthest_step < excluded.furthest_step
          or (not lesson_progress.completed and excluded.completed)
          or lesson_progress.deleted
       returning id, version, server_version, (xmax = 0) as inserted`,
      [id, userId, data.lessonId, data.furthestStep, data.completed, clientUpdatedAt],
    );
    if (res.rowCount) {
      const r = res.rows[0];
      return {
        changeId,
        status: r.inserted ? 'applied' : 'merged',
        id: r.id,
        version: r.version,
        serverVersion: r.server_version,
      };
    }

    // The server already had equal or better progress; nothing to change.
    const cur = await c.query<{ id: string; version: number; server_version: number }>(
      'select id, version, server_version from lesson_progress where student_id = $1 and lesson_id = $2',
      [userId, data.lessonId],
    );
    const r = cur.rows[0];
    return { changeId, status: 'merged', id: r.id, version: r.version, serverVersion: r.server_version };
  }

  /** Quiz attempts are history: insert once, never change. */
  private async applyQuizAttempt(c: PoolClient, userId: string, change: QuizAttemptChange): Promise<ChangeResult> {
    const { changeId, id, data } = change;
    const res = await c.query<{ version: number; server_version: number }>(
      `insert into quiz_attempts (id, student_id, quiz_id, score, answers, attempted_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (id) do nothing
       returning version, server_version`,
      [id, userId, data.quizId, data.score, JSON.stringify(data.answers), data.attemptedAt],
    );
    if (res.rowCount) {
      return { changeId, status: 'applied', id, version: res.rows[0].version, serverVersion: res.rows[0].server_version };
    }
    const ex = await c.query<{ student_id: string; version: number; server_version: number }>(
      'select student_id, version, server_version from quiz_attempts where id = $1',
      [id],
    );
    if (ex.rows[0].student_id !== userId) return { changeId, status: 'rejected', reason: 'forbidden' };
    return { changeId, status: 'duplicate', id, version: ex.rows[0].version, serverVersion: ex.rows[0].server_version };
  }

  /**
   * Projects use optimistic versions. An edit made against the current version is applied. An edit
   * made against an older version is saved as a separate "conflict copy", so no work is lost and the
   * learner chooses what to keep.
   */
  private async applyProject(c: PoolClient, userId: string, change: ProjectChange): Promise<ChangeResult> {
    const { changeId, id, baseVersion, clientUpdatedAt } = change;

    const found = await c.query<{
      student_id: string;
      name: string;
      files: Record<string, string>;
      version: number;
      deleted: boolean;
      server_version: number;
    }>('select * from projects where id = $1 for update', [id]);
    const ex = found.rows[0];
    if (ex && ex.student_id !== userId) return { changeId, status: 'rejected', reason: 'forbidden' };

    if (change.op === 'delete') {
      if (!ex || ex.deleted) {
        return { changeId, status: 'merged', id, version: ex?.version, serverVersion: ex?.server_version };
      }
      if (baseVersion !== ex.version) {
        // Edited since the learner decided to delete it. Keep the work.
        return { changeId, status: 'conflict', id, version: ex.version, serverVersion: ex.server_version, reason: 'edited_since' };
      }
      const r = await c.query<{ version: number; server_version: number }>(
        `update projects set deleted = true, version = version + 1, client_updated_at = $2
         where id = $1 returning version, server_version`,
        [id, clientUpdatedAt],
      );
      return { changeId, status: 'applied', id, version: r.rows[0].version, serverVersion: r.rows[0].server_version };
    }

    const { name, files } = change.data;

    if (!ex) {
      const r = await c.query<{ version: number; server_version: number }>(
        `insert into projects (id, student_id, name, files, client_updated_at)
         values ($1, $2, $3, $4, $5) returning version, server_version`,
        [id, userId, name, JSON.stringify(files), clientUpdatedAt],
      );
      return { changeId, status: 'applied', id, version: r.rows[0].version, serverVersion: r.rows[0].server_version };
    }

    if (!ex.deleted && ex.name === name && sameFiles(ex.files, files)) {
      return { changeId, status: 'merged', id, version: ex.version, serverVersion: ex.server_version };
    }

    if (baseVersion === ex.version) {
      const r = await c.query<{ version: number; server_version: number }>(
        `update projects set name = $2, files = $3, deleted = false, version = version + 1, client_updated_at = $4
         where id = $1 returning version, server_version`,
        [id, name, JSON.stringify(files), clientUpdatedAt],
      );
      return { changeId, status: 'applied', id, version: r.rows[0].version, serverVersion: r.rows[0].server_version };
    }

    const copyId = randomUUID();
    const copy = await c.query<{ server_version: number }>(
      `insert into projects (id, student_id, name, files, conflict_of, client_updated_at)
       values ($1, $2, $3, $4, $5, $6) returning server_version`,
      [copyId, userId, `${name} (conflict copy)`.slice(0, 120), JSON.stringify(files), id, clientUpdatedAt],
    );
    return {
      changeId,
      status: 'conflict',
      id,
      conflictId: copyId,
      version: ex.version,
      serverVersion: copy.rows[0].server_version,
    };
  }
}
