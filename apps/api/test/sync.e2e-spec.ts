import { TestApp, createTestApp, http, nowIso, resetDb, studentFixture, uuid } from './helpers';

type Json = Record<string, any>;

describe('sync', () => {
  let t: TestApp;
  let token: string;
  let studentId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    const f = await studentFixture(t.baseUrl);
    token = f.student.accessToken;
    studentId = f.student.user.id;
  });

  const push = (changes: Json[], tk = token, deviceId = 'device-a') =>
    http(t.baseUrl, 'POST', '/sync/push', { token: tk, body: { deviceId, changes } });
  const pull = (since = 0, limit = 200, tk = token) =>
    http(t.baseUrl, 'GET', `/sync/pull?since=${since}&limit=${limit}`, { token: tk });

  const progress = (lessonId: string, furthestStep: number, completed = false, extra: Json = {}): Json => ({
    changeId: uuid(),
    entity: 'lesson_progress',
    op: 'upsert',
    id: uuid(),
    clientUpdatedAt: nowIso(),
    data: { lessonId, furthestStep, completed },
    ...extra,
  });

  const project = (id: string, baseVersion: number, name = 'Web page', files: Json = { 'index.html': '<h1>Hi</h1>' }): Json => ({
    changeId: uuid(),
    entity: 'project',
    op: 'upsert',
    id,
    baseVersion,
    clientUpdatedAt: nowIso(),
    data: { name, files },
  });

  describe('lesson progress', () => {
    it('applies a new record and returns server versions', async () => {
      const change = progress('html-1', 3);
      const res = await push([change]);
      expect(res.status).toBe(200);
      expect(res.body.results[0]).toMatchObject({
        changeId: change.changeId,
        status: 'applied',
        id: change.id,
        version: 1,
      });
      expect(res.body.results[0].serverVersion).toBeGreaterThan(0);
    });

    it('treats a retry of the same change as a duplicate and applies nothing twice', async () => {
      const change = progress('html-1', 3);
      const first = await push([change]);
      const retry = await push([change]);
      expect(retry.body.results[0]).toMatchObject({
        status: 'duplicate',
        id: first.body.results[0].id,
        version: first.body.results[0].version,
        serverVersion: first.body.results[0].serverVersion,
      });
      const { rows } = await t.db.query('select version from lesson_progress');
      expect(rows).toEqual([{ version: 1 }]);
    });

    it('never moves progress backwards, and completion sticks', async () => {
      await push([progress('html-1', 5, true)]);
      const lower = await push([progress('html-1', 2, false)]);
      expect(lower.body.results[0].status).toBe('merged');
      const higher = await push([progress('html-1', 8, false)]);
      expect(higher.body.results[0].status).toBe('merged');

      const { rows } = await t.db.query('select furthest_step, completed from lesson_progress');
      expect(rows).toEqual([{ furthest_step: 8, completed: true }]);
    });

    it('merges two devices that used different local ids into one row with one canonical id', async () => {
      const a = progress('css-1', 4);
      const b = progress('css-1', 6);
      const ra = await push([a], token, 'phone');
      const rb = await push([b], token, 'laptop');
      expect(ra.body.results[0].id).toBe(a.id);
      expect(rb.body.results[0]).toMatchObject({ status: 'merged', id: a.id });

      const { rows } = await t.db.query('select id, furthest_step from lesson_progress');
      expect(rows).toEqual([{ id: a.id, furthest_step: 6 }]);
    });

    it('does not bump the server version when nothing changed', async () => {
      const first = await push([progress('js-1', 5)]);
      const noop = await push([progress('js-1', 5)]);
      expect(noop.body.results[0].serverVersion).toBe(first.body.results[0].serverVersion);
    });
  });

  describe('quiz attempts', () => {
    const attempt = (id = uuid()): Json => ({
      changeId: uuid(),
      entity: 'quiz_attempt',
      op: 'upsert',
      id,
      clientUpdatedAt: nowIso(),
      data: { quizId: 'quiz-1', score: 80.5, answers: ['a', 'c'], attemptedAt: nowIso() },
    });

    it('appends an attempt once and reports a re-send as a duplicate', async () => {
      const id = uuid();
      const first = await push([attempt(id)]);
      expect(first.body.results[0].status).toBe('applied');
      const again = await push([attempt(id)]); // new change id, same attempt id
      expect(again.body.results[0].status).toBe('duplicate');
      const { rows } = await t.db.query('select score from quiz_attempts');
      expect(rows).toEqual([{ score: 80.5 }]);
    });
  });

  describe('projects', () => {
    it('applies edits made against the current version', async () => {
      const id = uuid();
      const created = await push([project(id, 0)]);
      expect(created.body.results[0]).toMatchObject({ status: 'applied', version: 1 });
      const edited = await push([project(id, 1, 'Web page', { 'index.html': '<h1>Edited</h1>' })]);
      expect(edited.body.results[0]).toMatchObject({ status: 'applied', version: 2 });
    });

    it('keeps both versions when an edit was made against an older version', async () => {
      const id = uuid();
      await push([project(id, 0)]);
      await push([project(id, 1, 'Web page', { 'index.html': 'laptop edit' })]);

      // The phone was offline and still thinks the project is at version 1.
      const stale = await push([project(id, 1, 'Web page', { 'index.html': 'phone edit' })], token, 'phone');
      const result = stale.body.results[0];
      expect(result.status).toBe('conflict');
      expect(result.conflictId).toEqual(expect.any(String));
      expect(result.id).toBe(id);

      const original = await t.db.query('select files, version from projects where id = $1', [id]);
      expect(original.rows[0]).toMatchObject({ files: { 'index.html': 'laptop edit' }, version: 2 });

      const copy = await t.db.query('select name, files, conflict_of from projects where id = $1', [result.conflictId]);
      expect(copy.rows[0]).toMatchObject({
        name: 'Web page (conflict copy)',
        files: { 'index.html': 'phone edit' },
        conflict_of: id,
      });

      const pulled = await pull();
      const copyChange = pulled.body.changes.find((c: Json) => c.id === result.conflictId);
      expect(copyChange.data.conflictOf).toBe(id);
    });

    it('does not create a conflict copy when the stale edit has the same content', async () => {
      const id = uuid();
      await push([project(id, 0)]);
      await push([project(id, 1, 'Web page', { 'index.html': 'v2' })]);
      const same = await push([project(id, 1, 'Web page', { 'index.html': 'v2' })]);
      expect(same.body.results[0].status).toBe('merged');
      const { rows } = await t.db.query('select count(*)::int as n from projects');
      expect(rows[0].n).toBe(1);
    });

    it('soft-deletes against the right version and keeps the project if it was edited since', async () => {
      const id = uuid();
      await push([project(id, 0)]);
      const edit = await push([project(id, 1, 'Web page', { 'index.html': 'v2' })]);
      expect(edit.body.results[0].version).toBe(2);

      const del = (baseVersion: number): Json => ({
        changeId: uuid(),
        entity: 'project',
        op: 'delete',
        id,
        baseVersion,
        clientUpdatedAt: nowIso(),
      });

      const stale = await push([del(1)]);
      expect(stale.body.results[0]).toMatchObject({ status: 'conflict', reason: 'edited_since' });

      const ok = await push([del(2)]);
      expect(ok.body.results[0]).toMatchObject({ status: 'applied', version: 3 });

      const { rows } = await t.db.query('select deleted from projects where id = $1', [id]);
      expect(rows).toEqual([{ deleted: true }]);
      const pulled = await pull();
      expect(pulled.body.changes.find((c: Json) => c.id === id)).toMatchObject({ deleted: true });
    });

    it('rejects a project over the size limit', async () => {
      const big = project(uuid(), 0, 'Big', { 'big.txt': 'x'.repeat(600 * 1024) });
      const res = await push([big]);
      expect(res.body.results[0]).toMatchObject({ status: 'rejected', reason: 'invalid' });
    });
  });

  describe('batches', () => {
    it('rejects a bad change without sinking the good ones around it', async () => {
      const good1 = progress('a', 1);
      const bad = { changeId: uuid(), entity: 'lesson_progress', op: 'upsert', id: 'not-a-uuid', data: {} };
      const good2 = progress('b', 2);
      const res = await push([good1, bad, good2]);
      expect(res.body.results.map((r: Json) => r.status)).toEqual(['applied', 'rejected', 'applied']);
      expect(res.body.results[1].changeId).toBe(bad.changeId);
      const { rows } = await t.db.query('select count(*)::int as n from lesson_progress');
      expect(rows[0].n).toBe(2);
    });

    it('refuses more than 200 changes in one push', async () => {
      const res = await push(Array.from({ length: 201 }, (_, i) => progress(`l${i}`, 1)));
      expect(res.status).toBe(400);
    });

    it('handles an unknown entity as a rejected change', async () => {
      const res = await push([{ changeId: uuid(), entity: 'payments', op: 'upsert', id: uuid() }]);
      expect(res.body.results[0].status).toBe('rejected');
    });
  });

  describe('pull', () => {
    it('returns changes in server-version order and pages with a cursor', async () => {
      await push([progress('l1', 1), progress('l2', 1), progress('l3', 1), progress('l4', 1), progress('l5', 1)]);

      const page1 = await pull(0, 2);
      expect(page1.body.changes).toHaveLength(2);
      expect(page1.body.hasMore).toBe(true);

      const page2 = await pull(page1.body.nextSince, 2);
      const page3 = await pull(page2.body.nextSince, 2);
      expect(page3.body.changes).toHaveLength(1);
      expect(page3.body.hasMore).toBe(false);

      const all = [...page1.body.changes, ...page2.body.changes, ...page3.body.changes];
      const versions = all.map((c: Json) => c.serverVersion);
      expect(new Set(all.map((c: Json) => c.data.lessonId)).size).toBe(5);
      expect([...versions].sort((a, b) => a - b)).toEqual(versions);
    });

    it('returns nothing new when caught up, and only newer changes afterwards', async () => {
      await push([progress('l1', 1)]);
      const first = await pull();
      const caughtUp = await pull(first.body.nextSince);
      expect(caughtUp.body).toMatchObject({ changes: [], hasMore: false, nextSince: first.body.nextSince });

      await push([progress('l2', 1)]);
      const next = await pull(first.body.nextSince);
      expect(next.body.changes.map((c: Json) => c.data.lessonId)).toEqual(['l2']);
    });

    it('validates paging parameters', async () => {
      expect((await http(t.baseUrl, 'GET', '/sync/pull?since=-1', { token })).status).toBe(400);
      expect((await http(t.baseUrl, 'GET', '/sync/pull?limit=0', { token })).status).toBe(400);
      expect((await http(t.baseUrl, 'GET', '/sync/pull?limit=501', { token })).status).toBe(400);
    });
  });

  describe('isolation between students', () => {
    it('keeps one student’s data out of another’s pull', async () => {
      await push([progress('private-lesson', 9)]);
      const other = await studentFixture(t.baseUrl, 'other@example.com', 'other_kid');
      const pulled = await pull(0, 200, other.student.accessToken);
      expect(pulled.body.changes).toEqual([]);
    });

    it('rejects pushing to a record id owned by another student, for every entity', async () => {
      const progressChange = progress('shared', 5);
      const projectId = uuid();
      const quizId = uuid();
      await push([
        progressChange,
        project(projectId, 0),
        {
          changeId: uuid(),
          entity: 'quiz_attempt',
          op: 'upsert',
          id: quizId,
          clientUpdatedAt: nowIso(),
          data: { quizId: 'q', score: 1, answers: [], attemptedAt: nowIso() },
        },
      ]);

      const other = await studentFixture(t.baseUrl, 'other@example.com', 'other_kid');
      const res = await push(
        [
          { ...progress('shared', 99), id: progressChange.id },
          project(projectId, 1, 'Stolen', { 'index.html': 'mine now' }),
          {
            changeId: uuid(),
            entity: 'quiz_attempt',
            op: 'upsert',
            id: quizId,
            clientUpdatedAt: nowIso(),
            data: { quizId: 'q', score: 100, answers: [], attemptedAt: nowIso() },
          },
        ],
        other.student.accessToken,
      );
      expect(res.body.results.map((r: Json) => [r.status, r.reason])).toEqual([
        ['rejected', 'forbidden'],
        ['rejected', 'forbidden'],
        ['rejected', 'forbidden'],
      ]);

      const { rows } = await t.db.query(
        'select (select furthest_step from lesson_progress where id = $1) as step, (select name from projects where id = $2) as name',
        [progressChange.id, projectId],
      );
      expect(rows[0]).toEqual({ step: 5, name: 'Web page' });
    });

    it('does not let a retried change id from one student answer for another', async () => {
      const shared = progress('l1', 3);
      await push([shared]);
      const other = await studentFixture(t.baseUrl, 'other@example.com', 'other_kid');
      const res = await push([{ ...shared, id: uuid() }], other.student.accessToken);
      expect(res.body.results[0].status).toBe('applied');
      const mine = await pull(0, 200, other.student.accessToken);
      expect(mine.body.changes).toHaveLength(1);
    });
  });

  describe('concurrency', () => {
    it('serializes simultaneous pushes from two devices of the same student', async () => {
      const lesson = 'race';
      const pushes = Array.from({ length: 8 }, (_, i) => push([progress(lesson, i + 1)], token, `dev-${i}`));
      const results = await Promise.all(pushes);
      expect(results.every((r) => r.status === 200)).toBe(true);
      const { rows } = await t.db.query('select furthest_step from lesson_progress where lesson_id = $1', [lesson]);
      expect(rows).toEqual([{ furthest_step: 8 }]);
    });
  });

  it('writes an audit entry per push with status counts and no learner data', async () => {
    await push([progress('secret-lesson-name', 1), progress('another', 1)], token, 'tablet-1');
    const { rows } = await t.db.query(`select actor_id, meta from audit_log where action = 'sync.push'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_id).toBe(studentId);
    expect(rows[0].meta).toEqual({ deviceId: 'tablet-1', counts: { applied: 2 } });
    expect(JSON.stringify(rows[0].meta)).not.toContain('secret-lesson-name');
  });
});
