import { ModulesService } from '../src/modules/modules.service';
import { PASSWORD, TestApp, createChild, createTestApp, http, loginStudent, registerParent, resetDb, studentFixture , contactFor } from './helpers';

describe('Social, Marketplace and Ventures', () => {
  let t: TestApp;
  let admin: string;
  const call = (m: 'GET' | 'POST' | 'PUT', path: string, token?: string, body?: unknown) => http(t.baseUrl, m, path, { token, body });
  const post = (token: string, key: string, body: unknown) => call('POST', `/social/communities/${key}/posts`, token, body);

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    const a = await registerParent(t.baseUrl, 'admin@example.com');
    await t.db.query(`update users set role = 'platform_admin' where id = $1`, [a.user.id]);
    admin = (await http(t.baseUrl, 'POST', '/auth/login', { body: { identifier: 'admin@example.com', password: PASSWORD } })).body.accessToken;
    for (const k of ['social', 'marketplace', 'ventures']) await call('PUT', `/studio/modules/${k}`, admin, { enabled: true });
    await t.app.get(ModulesService).reload();
  });

  async function adultLearner(email: string) {
    const r = await http(t.baseUrl, 'POST', '/auth/register', { body: { email, ...contactFor(email), password: PASSWORD, displayName: 'Kofi Mensah', role: 'adult_learner', confirmAdult: true } });
    expect(r.status).toBe(201);
    return r.body.accessToken as string;
  }
  async function teen(parent: string, username: string) {
    await http(t.baseUrl, 'POST', '/children', { token: parent, body: { displayName: 'Ama Boateng', username, password: 'kidpass1', ageBand: '13-17' } });
    return (await loginStudent(t.baseUrl, username, 'kidpass1')).accessToken;
  }
  async function consent(parent: string, token: string, on = true) {
    const kids = (await call('GET', '/social/children', parent)).body.children;
    for (const k of kids) await call('PUT', `/social/children/${k.id}`, parent, { enabled: on });
    return token;
  }

  describe('modules start off', () => {
    it('answers 404 until an admin switches them on', async () => {
      expect((await call('GET', '/market/info', admin)).status).toBe(200);
      await call('PUT', '/studio/modules/marketplace', admin, { enabled: false });
      await t.app.get(ModulesService).reload();
      expect((await call('GET', '/market/info', admin)).status).toBe(404);
    });
  });

  describe('Social', () => {
    it('a child cannot take part until the parent switches it on, and the parent can switch it off again', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('GET', '/social/communities', f.student.accessToken)).status).toBe(403);
      await call('PUT', `/social/children/${f.child.id}`, f.parent.accessToken, { enabled: true });
      const ok = await call('GET', '/social/communities', f.student.accessToken);
      expect(ok.status).toBe(200);
      expect(ok.body.communities.map((c: any) => c.key)).toEqual(['kids-builders', 'kids-robots']);
      await call('PUT', `/social/children/${f.child.id}`, f.parent.accessToken, { enabled: false });
      expect((await call('GET', '/social/communities', f.student.accessToken)).status).toBe(403);
    });

    it("a parent cannot change another family's child", async () => {
      const f = await studentFixture(t.baseUrl);
      const other = await registerParent(t.baseUrl, 'other@example.com');
      expect((await call('PUT', `/social/children/${f.child.id}`, other.accessToken, { enabled: true })).status).toBe(404);
    });

    it('7 to 12 year olds can only post from the list, and it appears straight away', async () => {
      const f = await studentFixture(t.baseUrl);
      await consent(f.parent.accessToken, f.student.accessToken);
      expect((await post(f.student.accessToken, 'kids-builders', { text: 'hello' })).status).toBe(400);
      expect((await post(f.student.accessToken, 'kids-builders', { phraseId: 999 })).status).toBe(400);
      const ok = await post(f.student.accessToken, 'kids-builders', { phraseId: 0 });
      expect(ok.status).toBe(201);
      const feed = await call('GET', '/social/communities/kids-builders/posts', f.student.accessToken);
      expect(feed.body.posts).toHaveLength(1);
      expect(feed.body.posts[0]).toMatchObject({ author: 'Amina', mine: true });
    });

    it('spaces are separated by age band: no reading or posting in another band', async () => {
      const f = await studentFixture(t.baseUrl);
      await consent(f.parent.accessToken, f.student.accessToken);
      const adult = await adultLearner('adult@example.com');
      expect((await post(f.student.accessToken, 'adults-learn', { phraseId: 0 })).status).toBe(404);
      expect((await call('GET', '/social/communities/teens-code/posts', f.student.accessToken)).status).toBe(404);
      expect((await post(adult, 'kids-builders', { text: 'Hi kids' })).status).toBe(404);
      expect((await call('GET', '/social/communities/kids-builders/posts', adult)).status).toBe(404);
    });

    it('teen posts wait for a moderator and show only a first name and an avatar', async () => {
      const f = await studentFixture(t.baseUrl);
      const tk = await teen(f.parent.accessToken, 'ama_b');
      await consent(f.parent.accessToken, tk);
      const p = await post(tk, 'teens-code', { text: 'Anyone built a quiz game in JavaScript?' });
      expect(p.status).toBe(201);
      expect(p.body.status).toBe('pending');


      const own = (await call('GET', '/social/communities/teens-code/posts', tk)).body.posts;
      expect(own[0].status).toBe('pending'); // the author sees their own, nobody else does
      const queue = (await call('GET', '/social/moderation', admin)).body.items;
      expect(queue).toHaveLength(1);
      await call('POST', `/social/moderation/${queue[0].id}/approve`, admin);
      const shown = (await call('GET', '/social/communities/teens-code/posts', tk)).body.posts[0];
      expect(shown).toMatchObject({ status: 'approved', author: 'Ama' });
      expect(JSON.stringify(shown)).not.toMatch(/Boateng|@|ama_b/);
    });

    it('other learners do not see a pending post', async () => {
      const f = await studentFixture(t.baseUrl);
      const tk = await teen(f.parent.accessToken, 'ama_b');
      await consent(f.parent.accessToken, tk);
      await post(tk, 'teens-code', { text: 'Waiting for review' });
      const adultFriend = await adultLearner('a2@example.com');
      expect(adultFriend).toBeTruthy();
      const other = await http(t.baseUrl, 'POST', '/children', { token: f.parent.accessToken, body: { displayName: 'Kojo', username: 'kojo_t', password: 'kidpass1', ageBand: '13-17' } });
      expect(other.status).toBe(201);
      const kt = (await loginStudent(t.baseUrl, 'kojo_t', 'kidpass1')).accessToken;
      await consent(f.parent.accessToken, kt);
      expect((await call('GET', '/social/communities/teens-code/posts', kt)).body.posts).toHaveLength(0);
    });

    it('refuses contact details and answers distress with care, and stores neither', async () => {
      const f = await studentFixture(t.baseUrl);
      const tk = await consent(f.parent.accessToken, await teen(f.parent.accessToken, 'ama_b'));
      for (const bad of ['mail me at ama@example.com', 'call 0244 123 456', 'see www.mysite.com', 'find me @amab', 'add me on Snapchat']) {
        const r = await post(tk, 'teens-code', { text: bad });
        expect([bad, r.status, r.body.code]).toEqual([bad, 422, 'contact']);
      }
      const d = await post(tk, 'teens-code', { text: 'i want to die' });
      expect(d.status).toBe(422);
      expect(d.body.code).toBe('distress');
      expect(d.body.message).toMatch(/grown-up you trust/);
      const { rows } = await t.db.query('select count(*)::int as n from social_posts');
      expect(rows[0].n).toBe(0);
    });

    it('adults post straight away; three reports hide a post until a moderator looks', async () => {
      const a1 = await adultLearner('a1@example.com');
      const a2 = await adultLearner('a2@example.com');
      const a3 = await adultLearner('a3@example.com');
      const a4 = await adultLearner('a4@example.com');
      const p = await post(a1, 'adults-learn', { text: 'Starting Python at 40. Any tips?' });
      expect(p.body.status).toBe('approved');
      expect((await call('POST', `/social/posts/${p.body.id}/report`, a1, { reason: 'x1' })).status).toBe(400); // own post
      for (const a of [a2, a3]) expect((await call('POST', `/social/posts/${p.body.id}/report`, a, { reason: 'spam' })).status).toBe(200);
      expect((await call('POST', `/social/posts/${p.body.id}/report`, a3, { reason: 'spam' })).status).toBe(409); // once each
      expect((await call('GET', '/social/communities/adults-learn/posts', a4)).body.posts).toHaveLength(1);
      await call('POST', `/social/posts/${p.body.id}/report`, a4, { reason: 'spam' });
      expect((await call('GET', '/social/communities/adults-learn/posts', a4)).body.posts).toHaveLength(0);
      const q = (await call('GET', '/social/moderation', admin)).body.items;
      expect(q[0]).toMatchObject({ id: p.body.id, reports: 3 });
      await call('POST', `/social/moderation/${p.body.id}/remove`, admin);
      expect((await call('GET', '/social/moderation', admin)).body.items).toHaveLength(0);
    });

    it('only a platform admin moderates, and a parent sees the weekly activity count', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('GET', '/social/moderation', f.parent.accessToken)).status).toBe(403);
      expect((await call('GET', '/social/moderation', f.student.accessToken)).status).toBe(403);
      await consent(f.parent.accessToken, f.student.accessToken);
      await post(f.student.accessToken, 'kids-robots', { phraseId: 2 });
      const kids = (await call('GET', '/social/children', f.parent.accessToken)).body.children;
      expect(kids[0]).toMatchObject({ enabled: true, postsThisWeek: 1 });
    });
  });

  describe('Marketplace', () => {
    const listing = { title: 'Landing page template', description: 'A clean one-page site for a small shop.', licence: 'personal-use', priceMinor: 0, files: { 'index.html': '<h1>Shop</h1>' } };

    async function verifiedSeller(email = 'seller@example.com') {
      const s = await adultLearner(email);
      expect((await call('POST', '/market/seller', s, { legalName: 'Kofi Mensah', confirm18: true })).status).toBe(200);
      const id = (await t.db.query('select id from users where email = $1', [email])).rows[0].id;
      await call('POST', `/market/review/sellers/${id}`, admin, { ok: true });
      return s;
    }

    it('children can neither browse, buy nor sell', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('GET', '/market/listings', f.student.accessToken)).status).toBe(403);
      expect((await call('POST', '/market/seller', f.student.accessToken, { legalName: 'Amina K', confirm18: true })).status).toBe(403);
      const teenTk = await teen(f.parent.accessToken, 'ama_b');
      expect((await call('POST', '/market/seller', teenTk, { legalName: 'Ama B', confirm18: true })).status).toBe(403);
    });

    it('only a verified seller can list, and nothing is visible before review', async () => {
      const s = await adultLearner('seller@example.com');
      expect((await call('POST', '/market/listings', s, listing)).status).toBe(403);
      await call('POST', '/market/seller', s, { legalName: 'Kofi Mensah', confirm18: true });
      expect((await call('POST', '/market/listings', s, listing)).status).toBe(403); // still pending
      const sv = await verifiedSeller('seller2@example.com');
      const made = await call('POST', '/market/listings', sv, listing);
      expect(made.status).toBe(201);
      const buyer = await adultLearner('buyer@example.com');
      expect((await call('GET', '/market/listings', buyer)).body.listings).toHaveLength(0);
      expect((await call('POST', `/market/listings/${made.body.id}/buy`, buyer)).status).toBe(404);
      await call('POST', `/market/review/listings/${made.body.id}/approve`, admin);
      const shown = (await call('GET', '/market/listings', buyer)).body.listings;
      expect(shown).toHaveLength(1);
      expect(shown[0]).not.toHaveProperty('files');
      expect(shown[0].licenceText).toMatch(/Buyer may use it for themselves/);
    });

    it('automatic checks stop risky files, and a seller needs the 18+ confirmation', async () => {
      const sv = await verifiedSeller();
      const bad = await call('POST', '/market/listings', sv, { ...listing, files: { 'a.js': 'eval(atob(x))', 'b.html': '<script src="https://evil.example/x.js"></script>' } });
      expect(bad.status).toBe(400);
      expect(bad.body.problems.length).toBe(2);
      const s2 = await adultLearner('s2@example.com');
      expect((await call('POST', '/market/seller', s2, { legalName: 'Kofi Mensah', confirm18: false })).status).toBe(400);
    });

    it('free items are received straight away, and files only go to owners', async () => {
      const sv = await verifiedSeller();
      const made = await call('POST', '/market/listings', sv, listing);
      await call('POST', `/market/review/listings/${made.body.id}/approve`, admin);
      const buyer = await adultLearner('buyer@example.com');
      expect((await call('GET', `/market/listings/${made.body.id}/download`, buyer)).status).toBe(403);
      expect((await call('POST', `/market/listings/${made.body.id}/buy`, buyer)).body.status).toBe('paid');
      expect((await call('POST', `/market/listings/${made.body.id}/buy`, buyer)).status).toBe(409);
      const dl = await call('GET', `/market/listings/${made.body.id}/download`, buyer);
      expect(dl.body.files['index.html']).toBe('<h1>Shop</h1>');
      expect((await call('GET', `/market/listings/${made.body.id}/download`, sv)).status).toBe(200); // the seller keeps access
      expect((await call('POST', `/market/listings/${made.body.id}/buy`, sv)).status).toBe(400); // not your own
    });

    it('a removed listing disappears from the shop', async () => {
      const sv = await verifiedSeller();
      const made = await call('POST', '/market/listings', sv, listing);
      await call('POST', `/market/review/listings/${made.body.id}/approve`, admin);
      await call('POST', `/market/review/listings/${made.body.id}/remove`, admin, { note: 'copied work' });
      const buyer = await adultLearner('buyer@example.com');
      expect((await call('GET', '/market/listings', buyer)).body.listings).toHaveLength(0);
      expect((await call('GET', '/market/my-listings', sv)).body.listings[0]).toMatchObject({ status: 'removed', reviewNote: 'copied work' });
    });

    it('paid items stay locked until Paystack confirms the right amount', async () => {
      const sv = await verifiedSeller();
      await t.db.query(`update market_sellers set subaccount_code = 'ACCT_x'`); // payouts are covered in referrals.e2e-spec
      await t.db.query(`insert into payee_profiles (user_id, legal_name, country, residency, no_tax_id_reason, method) select user_id, 'Test Seller', 'GH', 'resident', 'not registered for tax', 'paystack' from market_sellers`);
      const made = await call('POST', '/market/listings', sv, { ...listing, priceMinor: 5000 });
      await call('POST', `/market/review/listings/${made.body.id}/approve`, admin);
      const buyer = await adultLearner('buyer@example.com');
      // No payment provider is configured in tests, so a paid purchase is refused rather than given away.
      expect((await call('POST', `/market/listings/${made.body.id}/buy`, buyer)).status).toBe(503);
      expect((await call('GET', `/market/listings/${made.body.id}/download`, buyer)).status).toBe(403);
      // Settling: wrong amount does nothing, right amount unlocks it, and a replay is harmless.
      const lid = made.body.id;
      const buyerId = (await t.db.query('select id from users where email = $1', ['buyer@example.com'])).rows[0].id;
      await t.db.query(`insert into market_purchases (listing_id, buyer_id, reference, amount_minor, fee_minor, currency) values ($1, $2, 'mk_test', 5000, 500, 'GHS')`, [lid, buyerId]);
      const market = t.app.get((await import('../src/grow/market')).MarketService);
      await market.settle({ reference: 'mk_test', status: 'success', amount: 1, currency: 'GHS', id: 1 } as any);
      expect((await call('GET', `/market/listings/${lid}/download`, buyer)).status).toBe(403);
      await market.settle({ reference: 'mk_test', status: 'success', amount: 5000, currency: 'GHS', id: 1 } as any);
      await market.settle({ reference: 'mk_test', status: 'success', amount: 5000, currency: 'GHS', id: 1 } as any);
      expect((await call('GET', `/market/listings/${lid}/download`, buyer)).status).toBe(200);
      expect((await call('GET', '/market/my-listings', sv)).body.listings[0].sales).toBe(1);
    });
  });

  describe('Ventures', () => {
    async function mentor(email: string) {
      const m = await adultLearner(email);
      await call('POST', '/ventures/mentor', m, { expertise: 'Pricing and first customers', conflicts: 'None', confirm18: true });
      const id = (await t.db.query('select id from users where email = $1', [email])).rows[0].id;
      await call('POST', `/ventures/review/${id}`, admin, { ok: true });
      return { token: m, id };
    }

    it('is for adults only', async () => {
      const f = await studentFixture(t.baseUrl);
      expect((await call('GET', '/ventures/me', f.student.accessToken)).status).toBe(403);
      expect((await call('GET', '/ventures/mentors', f.student.accessToken)).status).toBe(403);
    });

    it('keeps a venture profile and counts readiness, ignoring unknown items', async () => {
      const a = await adultLearner('f@example.com');
      expect((await call('PUT', '/ventures/me', a, { name: 'Kofi Bakes', pitch: 'Fresh bread delivered before work.', checklist: { problem: true, pitch: true, nonsense: true } })).status).toBe(200);
      const me = (await call('GET', '/ventures/me', a)).body;
      expect(me.venture).toMatchObject({ name: 'Kofi Bakes', done: 2, total: 8 });
      expect(me.venture.checklist).not.toHaveProperty('nonsense');
    });

    it('only vetted mentors are listed, shown by first name with their conflicts, never an email', async () => {
      const founder = await adultLearner('f@example.com');
      const pending = await adultLearner('pend@example.com');
      await call('POST', '/ventures/mentor', pending, { expertise: 'Fundraising', conflicts: 'None', confirm18: true });
      const m = await mentor('m@example.com');
      const list = (await call('GET', '/ventures/mentors', founder)).body.mentors;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: m.id, name: 'Kofi', conflicts: 'None' });
      expect(JSON.stringify(list)).not.toMatch(/@example|Mensah/);
    });

    it('introductions need a saved venture, happen once, and share an email only if the founder agreed and the mentor accepted', async () => {
      const founder = await adultLearner('f@example.com');
      const m = await mentor('m@example.com');
      expect((await call('POST', '/ventures/intros', founder, { mentorId: m.id, message: 'Could you review my plan?' })).status).toBe(400);
      await call('PUT', '/ventures/me', founder, { name: 'Kofi Bakes', pitch: 'Fresh bread delivered before work.', checklist: {} });
      expect((await call('POST', '/ventures/intros', founder, { mentorId: m.id, message: 'Could you review my plan?', shareEmail: true })).status).toBe(201);
      expect((await call('POST', '/ventures/intros', founder, { mentorId: m.id, message: 'Again please' })).status).toBe(409);
      const before = (await call('GET', '/ventures/me', m.token)).body.introsReceived[0];
      expect(before.founderEmail).toBeNull();
      expect((await call('POST', `/ventures/intros/${before.id}`, m.token, { accept: true })).body.status).toBe('accepted');
      const after = (await call('GET', '/ventures/me', m.token)).body.introsReceived[0];
      expect(after.founderEmail).toBe('f@example.com');
      expect((await call('POST', `/ventures/intros/${before.id}`, founder, { accept: false })).status).toBe(404); // only the mentor answers
    });

    it('a founder who does not agree to share an email never has it shown', async () => {
      const founder = await adultLearner('f@example.com');
      const m = await mentor('m@example.com');
      await call('PUT', '/ventures/me', founder, { name: 'Kofi Bakes', pitch: 'Fresh bread delivered before work.', checklist: {} });
      await call('POST', '/ventures/intros', founder, { mentorId: m.id, message: 'Could you review my plan?' });
      const id = (await call('GET', '/ventures/me', m.token)).body.introsReceived[0].id;
      await call('POST', `/ventures/intros/${id}`, m.token, { accept: true });
      expect((await call('GET', '/ventures/me', m.token)).body.introsReceived[0].founderEmail).toBeNull();
    });
  });
});
