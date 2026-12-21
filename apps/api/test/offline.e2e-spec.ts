import { HttpTransport, MemoryStore, NetworkError, SyncClient } from '@desloop/sync-client';
import { TestApp, createTestApp, resetDb, studentFixture } from './helpers';

/** Two devices for one learner, talking to the real API through a network we can switch off. */
describe('offline-first round trip', () => {
  let t: TestApp;
  let token: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDb(t.db);
    token = (await studentFixture(t.baseUrl)).student.accessToken;
  });

  async function device() {
    const net = { online: true };
    const flaky: typeof fetch = async (input, init) => {
      if (!net.online) throw new TypeError('fetch failed');
      return fetch(input, init);
    };
    const store = new MemoryStore();
    const client = await SyncClient.create({
      store,
      transport: new HttpTransport(t.baseUrl, () => token, flaky),
    });
    return { client, net, store };
  }

  it('lets a learner work with no connection and syncs it all later', async () => {
    const phone = await device();
    phone.net.online = false;

    await phone.client.recordProgress('html-intro', 3);
    await phone.client.recordProgress('html-intro', 5, true);
    await phone.client.recordQuizAttempt({ quizId: 'html-quiz', score: 80, answers: ['a', 'b'] });
    const projectId = await phone.client.saveProject({ name: 'My page', files: { 'index.html': '<h1>Hi</h1>' } });

    expect(await phone.client.trySync()).toEqual({ ok: false, offline: true });
    expect(await phone.client.pendingCount()).toBe(4); // two progress steps, one quiz attempt, one project

    phone.net.online = true;
    const result = await phone.client.trySync();
    expect(result.ok).toBe(true);
    expect(await phone.client.pendingCount()).toBe(0);

    // A second device signed in as the same learner sees everything.
    const laptop = await device();
    await laptop.client.sync();
    expect(await laptop.client.getProgress('html-intro')).toMatchObject({ furthestStep: 5, completed: true });
    expect(await laptop.client.listQuizAttempts('html-quiz')).toHaveLength(1);
    expect((await laptop.client.listProjects()).map((p) => p.id)).toEqual([projectId]);
  });

  it('merges progress made on two devices at once: furthest step wins, completion sticks', async () => {
    const phone = await device();
    const laptop = await device();
    phone.net.online = false;
    laptop.net.online = false;

    await phone.client.recordProgress('css-1', 7);
    await laptop.client.recordProgress('css-1', 4, true);

    phone.net.online = true;
    laptop.net.online = true;
    await phone.client.sync();
    await laptop.client.sync();
    await phone.client.sync();

    const expected = { furthestStep: 7, completed: true };
    expect(await phone.client.getProgress('css-1')).toMatchObject(expected);
    expect(await laptop.client.getProgress('css-1')).toMatchObject(expected);
  });

  it('keeps both versions when two devices edit the same project offline', async () => {
    const phone = await device();
    const id = await phone.client.saveProject({ name: 'Site', files: { 'index.html': 'start' } });
    await phone.client.sync();
    const laptop = await device();
    await laptop.client.sync();

    phone.net.online = false;
    laptop.net.online = false;
    await phone.client.saveProject({ id, name: 'Site', files: { 'index.html': 'phone edit' } });
    await laptop.client.saveProject({ id, name: 'Site', files: { 'index.html': 'laptop edit' } });

    phone.net.online = true;
    laptop.net.online = true;
    await phone.client.sync(); // first in wins
    const report = await laptop.client.sync(); // second becomes a conflict copy
    expect(report.conflicts).toHaveLength(1);
    await phone.client.sync();

    for (const d of [phone, laptop]) {
      const projects = await d.client.listProjects();
      expect(projects).toHaveLength(2);
      expect(projects.map((p) => p.data.files['index.html']).sort()).toEqual(['laptop edit', 'phone edit']);
      expect(projects.filter((p) => p.data.conflictOf === id)).toHaveLength(1);
    }
  });

  it('does not apply a change twice when the response is lost and the client retries', async () => {
    // Server applies the push, but the reply never reaches the phone.
    const real = global.fetch;
    let dropped = false;
    const lossy: typeof fetch = async (input, init) => {
      const res = await real(input, init);
      if (!dropped && String(input).includes('/sync/push')) {
        dropped = true;
        throw new TypeError('fetch failed');
      }
      return res;
    };
    const store = new MemoryStore();
    const client = await SyncClient.create({ store, transport: new HttpTransport(t.baseUrl, () => token, lossy) });
    await client.recordQuizAttempt({ quizId: 'q', score: 50, answers: [] });

    await expect(client.sync()).rejects.toBeInstanceOf(NetworkError);
    await client.sync();
    expect(await client.pendingCount()).toBe(0);

    const rows = await t.db.query('select count(*)::int as n from quiz_attempts where quiz_id = $1', ['q']);
    expect(rows.rows[0].n).toBe(1);
  });

  it('reports an expired sign-in instead of silently dropping the queue', async () => {
    const phone = await device();
    await phone.client.recordProgress('html-1', 2);
    token = 'not-a-valid-token';
    await expect(phone.client.sync()).rejects.toThrow();
    expect(await phone.client.pendingCount()).toBe(1);
  });
});
