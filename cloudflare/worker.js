import { createAuth } from '../lib/auth.js';
import { createAnalytics, isAdmin } from '../lib/analytics.js';
import { createMemberStore } from '../lib/members.js';
import { createGameStore, handleGames } from '../lib/native-games.js';
import { sessionStore, consumeRate } from './state.js';
import { eventStore } from './events.js';
import { collectScheduled } from './collector.js';
import { collectorStatus } from '../lib/collector-status.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// Keep the existing tested API handlers, adapting only their request/response transport.
export function transport(request) {
  const req = { method: request.method, headers: Object.fromEntries(request.headers), async *[Symbol.asyncIterator]() {
    if (!request.body) return;
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break; yield decoder.decode(value, { stream: true }); }
      yield decoder.decode();
    } finally { await reader.cancel(); }
  } };
  req.headers.host = new URL(request.url).host;
  let status = 200;
  let body = '';
  const headers = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  const res = {
    setHeader(name, value) { headers.set(name, value); },
    writeHead(code, values = {}) { status = code; for (const [key, value] of Object.entries(values)) headers.set(key, value); },
    end(value = '') { body = value; }
  };
  return { req, res, response: () => new Response(body, { status, headers }) };
}

async function input(req, limit = 8192) {
  let sameOrigin = false;
  try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch {}
  if (!sameOrigin || !req.headers['content-type']?.startsWith('application/json')) throw Object.assign(new Error('잘못된 요청입니다.'), { status: 403 });
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > limit) throw Object.assign(new Error('입력 내용이 너무 깁니다.'), { status: 413 }); }
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError();
  return value;
}

export async function handleRequest(request, env) {
  const path = new URL(request.url).pathname;
  if (path === '/health') return json({ ok: true, platform: 'cloudflare' });
  if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
  try {
    const { req, res, response } = transport(request);
    const events = eventStore(env);
    if (path === '/api/events' && req.method === 'GET') return json(await events.list());
    if (!env.STATE) return json({ error: '로그인 저장소를 준비 중입니다.' }, 503);
    const auth = createAuth({ env, sessionStore: sessionStore(env.STATE, 'auth'), rateLimit: () => consumeRate(env.STATE, 'auth', 60) });
    if (req.method === 'POST' && ['/api/login', '/api/signup', '/api/logout'].includes(path)) {
      const body = await input(req);
      if (path === '/api/logout') { res.setHeader('Set-Cookie', await auth.logout(req)); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); return response(); }
      const result = await (path === '/api/signup' ? auth.signup : auth.login)(body.email, body.password);
      if (result.cookie) res.setHeader('Set-Cookie', result.cookie);
      res.writeHead(result.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(result.error ? { error: result.error } : { user: result.user }));
      return response();
    }
    const user = await auth.user(req);
    if (path === '/api/session' && req.method === 'GET') return json({ required: false, configured: auth.configured, signupEnabled: auth.signupEnabled, user });
    const games = createGameStore({ env });
    if (path.startsWith('/api/analytics') || path === '/api/admin/analytics') {
      if (path === '/api/analytics/consent' && !await consumeRate(env.STATE, 'consent', 120)) return json({}, 429);
      const analytics = createAnalytics({ env, sessionStore: sessionStore(env.STATE, 'analytics') });
      await analytics.handle(req, res, path, user, async () => [...await events.list(), ...await games.list()]);
      return response();
    }
    if (path === '/api/games' || path.startsWith('/api/games/') || path === '/api/me/games') {
      await handleGames(req, res, path, user, games);
      return response();
    }
    if (path === '/api/collector') {
      if (!isAdmin(user, env)) return json({ error: '관리자만 접근할 수 있습니다.' }, 403);
      if (req.method !== 'GET') return json({}, 405);
      return json(collectorStatus((await env.STATE.prepare('SELECT * FROM collector_reports ORDER BY board').all()).results));
    }
    if (!user) return json({ error: '로그인해 주세요.' }, 401);
    if (['/api/me/profile', '/api/me/activities'].includes(path)) {
      const members = createMemberStore({ env });
      const profile = path.endsWith('/profile');
      if (req.method === 'GET') return json(await (profile ? members.profile(user) : members.activities(user)));
      if (req.method !== 'POST') return json({}, 405);
      const body = await input(req);
      if (profile) return json(await members.saveProfile(user, body));
      const event = (await events.list()).find(item => item.id === body.eventId);
      return json(await members.saveActivity(user, body.eventId, body.status, event));
    }
    return json({ error: '요청을 찾을 수 없습니다.' }, 404);
  } catch (error) {
    return json({ error: error.status ? error.message : error instanceof SyntaxError ? '입력 내용을 확인해 주세요.' : '일시적으로 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' }, error.status || (error instanceof SyntaxError ? 400 : 503));
  }
}

export default { fetch: handleRequest, scheduled: collectScheduled };
