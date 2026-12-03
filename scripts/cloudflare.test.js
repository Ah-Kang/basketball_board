import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { sessionStore, consumeRate } from '../cloudflare/state.js';
import { createAuth } from '../lib/auth.js';
import { createAnalytics } from '../lib/analytics.js';
import { handleRequest, transport } from '../cloudflare/worker.js';
import { collectScheduled, schedules } from '../cloudflare/collector.js';
import { collectPublicBoard, PUBLIC_BOARDS } from '../lib/public-cafe-collector.js';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0001_state.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      let args = [];
      return { bind(...values) { args = values; return this; },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { return sqlite.prepare(sql).run(...args); }
      };
    },
    async batch(statements) { const result = []; for (const statement of statements) result.push(await statement.run()); return result; }
  };
}
const baseEnv = { NODE_ENV: 'production', SELF_SIGNUP_ENABLED: 'true', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test', ADMIN_EMAILS: 'admin@test.com' };

test('D1 sessions survive new handlers, hash tokens, expire and revoke', async () => {
  const db = database(); let now = 1000;
  const auth = () => createAuth({ env: baseEnv, now: () => now, sessionStore: sessionStore(db, 'auth', () => now), request: async url => new Response(JSON.stringify(url.includes('/token?') ? { access_token: 'test', expires_in: 60 } : { id: randomUUID(), email: 'user@test.com', email_confirmed_at: '2026-01-01' })) });
  const login = await auth().login('user@test.com', 'password');
  assert.equal(login.status, 200);
  const req = { headers: { cookie: login.cookie.split(';')[0] } };
  assert.equal((await auth().user(req)).email, 'user@test.com');
  const saved = db.sqlite.prepare('SELECT * FROM sessions').get();
  assert.notEqual(saved.token_hash, req.headers.cookie.split('=')[1]);
  assert.ok(!saved.value.includes('access_token'));
  await auth().logout(req);
  assert.equal(await auth().user(req), null);
  const next = await auth().login('user@test.com', 'password');
  now += 60001;
  assert.equal(await auth().user({ headers: { cookie: next.cookie.split(';')[0] } }), null);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS total FROM sessions').get().total, 0);
});

test('shared rate limits are atomic across instances and reset each minute', async () => {
  const db = database();
  assert.equal(await consumeRate(db, 'auth', 2, 1000), true);
  assert.equal(await consumeRate(db, 'auth', 2, 1001), true);
  assert.equal(await consumeRate(db, 'auth', 2, 1002), false);
  assert.equal(await consumeRate(db, 'auth', 2, 61000), true);
});

test('analytics consent and withdrawal survive new Worker instances', async () => {
  const db = database(); const writes = []; let time = 1000;
  async function invoke(path, body, cookie = '') {
    const api = createAnalytics({ env: baseEnv, now: () => time, sessionStore: sessionStore(db, 'analytics', () => time), request: async (url, init) => { writes.push({ url, body: init.body }); return new Response(null, { status: 204 }); } });
    const io = transport(new Request(`https://app.test${path}`, { method: 'POST', headers: { origin: 'https://app.test', 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }));
    await api.handle(io.req, io.res, path, null, async () => [{ id: 'public', title: 'Game', accessMode: 'public' }]);
    return io.response();
  }
  const consent = await invoke('/api/analytics/consent', { accepted: true });
  const cookie = consent.headers.get('set-cookie').split(';')[0];
  const click = { id: randomUUID(), kind: 'click', eventId: 'public' };
  assert.equal((await invoke('/api/analytics/event', click, cookie)).status, 200);
  const count = writes.length;
  await invoke('/api/analytics/event', click, cookie);
  assert.equal(writes.length, count);
  time += 10000;
  await invoke('/api/analytics/event', { id: randomUUID(), kind: 'active', seconds: 90 }, cookie);
  assert.equal(JSON.parse(writes.at(-1).body).seconds, 10);
  await invoke('/api/analytics/consent', { accepted: false }, cookie);
  assert.equal((await invoke('/api/analytics/event', click, cookie)).status, 401);
});

test('public listing fetch uses no cookies and never fetches article bodies', async () => {
  const requests = [];
  const result = await collectPublicBoard(PUBLIC_BOARDS[1], { now: new Date('2026-12-03T03:00:00Z'), request: async (url, init) => {
    requests.push(url); assert.equal(init.credentials, 'omit'); assert.equal(init.redirect, 'manual'); assert.equal(init.headers.cookie, undefined);
    return new Response(JSON.stringify({ result: { articleList: [{ type: 'ARTICLE', item: { articleId: 123, subject: '[용인] 12/5 19:00~21:00 게스트 모집' } }] } }));
  } });
  assert.equal(requests.length, 1);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].bodyText, '');
  assert.equal(result.events[0].contact, null);
  assert.equal(result.events[0].accessMode, 'public');
});

test('cron collects only assigned board, saves status, and prunes only past cafe events', async () => {
  const db = database(); const calls = [];
  const env = { ...baseEnv, STATE: db };
  const now = Date.parse('2026-12-03T00:00:00Z');
  const request = async (url, init) => {
    calls.push({ url, init });
    if (url.startsWith('https://m.cafe.daum.net')) return new Response('articles.push({dataid: 123, fldid: "Dilr", title: "12/5 19:00~21:00 용인 게스트 모집"});');
    return new Response(null, { status: 204 });
  };
  await collectScheduled({ cron: schedules[0], scheduledTime: now }, env, { request });
  assert.equal(calls.filter(call => call.url.includes('cafe.daum.net')).length, 1);
  const payload = JSON.parse(calls.find(call => call.init.method === 'POST').init.body)[0];
  assert.equal(payload.raw, null); assert.equal(payload.collected_by_user_id, 'cloudflare');
  assert.ok(calls.some(call => call.init.method === 'DELETE' && call.url.endsWith('events?date=lt.2026-12-03')));
  const before = db.sqlite.prepare('SELECT * FROM collector_reports').get();
  assert.equal(before.ok, 1);
  await assert.rejects(collectScheduled({ cron: schedules[0], scheduledTime: now + 300000 }, env, { request: async url => new Response(null, { status: url.includes('cafe.daum.net') ? 403 : 204 }) }));
  const after = db.sqlite.prepare('SELECT * FROM collector_reports').get();
  assert.equal(after.ok, 0); assert.equal(after.succeeded_at, before.succeeded_at); assert.match(after.error, /HTTP 403/);
});

test('Worker routes serve assets, guard writes and admin access without a running Node server', async () => {
  const env = { ...baseEnv, STATE: database(), ASSETS: { fetch: async () => new Response('app') } };
  assert.equal(await (await handleRequest(new Request('https://app.test/'), env)).text(), 'app');
  assert.equal((await (await handleRequest(new Request('https://app.test/health'), env)).json()).platform, 'cloudflare');
  assert.equal((await (await handleRequest(new Request('https://app.test/api/session'), env)).json()).required, false);
  assert.equal((await handleRequest(new Request('https://app.test/api/games', { method: 'POST' }), env)).status, 401);
  assert.equal((await handleRequest(new Request('https://app.test/api/admin/analytics'), env)).status, 403);
  assert.equal((await handleRequest(new Request('https://app.test/api/collector'), env)).status, 403);
  assert.equal((await handleRequest(new Request('https://app.test/api/login', { method: 'POST', body: '{}' }), env)).status, 403);
});

test('collector status is readable only by an authenticated administrator', async () => {
  const db = database();
  const env = { ...baseEnv, STATE: db };
  const store = sessionStore(db, 'auth');
  await store.set('admin-test', { userId: randomUUID(), email: 'admin@test.com', expires: Date.now() + 60000 });
  await store.set('member-test', { userId: randomUUID(), email: 'member@test.com', expires: Date.now() + 60000 });
  const request = (token, method = 'GET') => new Request('https://app.test/api/collector', { method, headers: { cookie: `__Host-basketball_session=${token}` } });
  assert.equal((await handleRequest(request('member-test'), env)).status, 403);
  assert.equal((await handleRequest(request('forged'), env)).status, 403);
  assert.equal((await handleRequest(request('admin-test', 'POST'), env)).status, 405);
  const response = await handleRequest(request('admin-test'), env);
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.boards.length, 3);
  assert.ok(report.boards.every(board => board.state === 'pending'));
  assert.ok(report.checkedAt);
});
