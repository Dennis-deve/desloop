import { LOAD_MONITOR } from '../src/common/availability';
import { LoadMonitor, priorityOf } from '../src/common/load-shed';
import { TestApp, createTestApp, http, resetDb, studentFixture } from './helpers';

describe('priorities', () => {
  it('protects payments, sign-in refresh and health, and sheds AI and heavy dashboards first', () => {
    expect(priorityOf('POST', '/billing/webhook')).toBe('critical');
    expect(priorityOf('POST', '/auth/refresh')).toBe('critical');
    expect(priorityOf('GET', '/health/ready')).toBe('critical');
    expect(priorityOf('POST', '/mentor/ask')).toBe('low');
    expect(priorityOf('POST', '/studio/generate')).toBe('low');
    expect(priorityOf('GET', '/parent/overview')).toBe('low');
    expect(priorityOf('GET', '/classes/abc/progress')).toBe('low');
    expect(priorityOf('POST', '/sync/push')).toBe('normal');
    expect(priorityOf('GET', '/content/catalog')).toBe('normal');
  });
});

describe('load levels', () => {
  const m = (inflight: number, lag = 0) => { const x = new LoadMonitor({ maxInflight: 10, lagMs: 200 }); x.inflight = inflight; x.setLagForTest(lag); return x; };
  it('is ok, then pressure, then overload', () => {
    expect(m(0).level()).toBe('ok');
    expect(m(6).level()).toBe('pressure');
    expect(m(10).level()).toBe('overload');
    expect(m(0, 100).level()).toBe('pressure');
    expect(m(0, 200).level()).toBe('overload');
  });
});

describe('availability through the API', () => {
  let t: TestApp;
  let monitor: LoadMonitor;
  let student: string;
  beforeAll(async () => { t = await createTestApp(); monitor = t.app.get<LoadMonitor>(LOAD_MONITOR); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    monitor.draining = false; monitor.inflight = 0; monitor.setLagForTest(0); monitor.shedCount = 0;
    await resetDb(t.db);
    student = (await studentFixture(t.baseUrl)).student.accessToken;
  });

  it('is ready when healthy', async () => {
    const r = await http(t.baseUrl, 'GET', '/health/ready');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ready', level: 'ok', draining: false });
  });

  it('sheds the AI mentor under pressure, with a retry hint, while lessons and sync keep working', async () => {
    monitor.inflight = Math.ceil(monitor.opts.maxInflight * 0.7);
    const ai = await fetch(`${t.baseUrl}/mentor/ask`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${student}` }, body: JSON.stringify({ question: 'hi', agent: 'mentor' }) });
    expect(ai.status).toBe(503);
    expect(Number(ai.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(await ai.json()).toMatchObject({ message: expect.stringContaining('busy') });
    expect((await http(t.baseUrl, 'GET', '/content/catalog', { token: student })).status).toBe(200);
    expect(monitor.shedCount).toBe(1);
  });

  it('under overload sheds normal traffic too, but never health, payments webhook or token refresh', async () => {
    monitor.setLagForTest(monitor.opts.lagMs + 1);
    expect((await http(t.baseUrl, 'GET', '/content/catalog', { token: student })).status).toBe(503);
    expect((await http(t.baseUrl, 'GET', '/health/ready')).status).toBe(200);
    expect((await http(t.baseUrl, 'GET', '/health')).status).toBe(200);
    expect((await http(t.baseUrl, 'POST', '/billing/webhook', { body: {} })).status).not.toBe(503); // reaches its own signature check
    expect((await http(t.baseUrl, 'POST', '/auth/refresh', { body: { refreshToken: 'x'.repeat(40) } })).status).not.toBe(503);
  });

  it('does not count a shed request as in flight, and returns to normal when load drops', async () => {
    monitor.setLagForTest(monitor.opts.lagMs + 1);
    await http(t.baseUrl, 'GET', '/content/catalog', { token: student });
    expect(monitor.inflight).toBe(0);
    monitor.setLagForTest(0);
    expect((await http(t.baseUrl, 'GET', '/content/catalog', { token: student })).status).toBe(200);
  });

  it('tells the load balancer to stop sending traffic while draining, and asks clients to reconnect', async () => {
    monitor.draining = true;
    const r = await fetch(`${t.baseUrl}/health/ready`);
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ status: 'draining' });
    const other = await fetch(`${t.baseUrl}/content/catalog`, { headers: { authorization: `Bearer ${student}` } });
    expect(other.status).toBe(200); // requests already in flight still finish
    expect(other.headers.get('connection')).toBe('close');
  });

  it('keeps counting correctly across many concurrent requests', async () => {
    await Promise.all(Array.from({ length: 30 }, () => http(t.baseUrl, 'GET', '/content/catalog', { token: student })));
    expect(monitor.inflight).toBe(0);
  });
});
