import { koreaToday } from '../lib/event-cleanup.js';

export function eventStore(env, request = fetch) {
  const base = env.SUPABASE_URL?.replace(/\/$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  async function db(path, method = 'GET', body) {
    if (!base || !key) throw new Error('Database not configured');
    const response = await request(`${base}/rest/v1/${path}`, {
      method, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`Database HTTP ${response.status}`);
    return response.status === 204 || method !== 'GET' ? null : response.json();
  }
  return {
    async list() {
      const rows = await db(`events?access_mode=eq.public&date=gte.${koreaToday()}&select=id,title,type,date,start_time,end_time,area,venue,fee,spots,status,level,source_cafe,source_board_key,source_url,collected_at&order=date.asc,start_time.asc&limit=1000`);
      return rows.map(row => ({ id: row.id, title: row.title, type: row.type, date: row.date, startTime: row.start_time, endTime: row.end_time, area: row.area, venue: row.venue, fee: row.fee, spots: row.spots, status: row.status, level: row.level, sourceCafe: row.source_cafe, sourceBoardKey: row.source_board_key, sourceUrl: row.source_url, collectedAt: row.collected_at, accessMode: 'public' }));
    },
    async upsert(events) {
      if (!events.length) return;
      await db('events?on_conflict=id', 'POST', events.map(event => ({
        id: event.id, title: event.title, type: event.type, date: event.date,
        start_time: event.startTime, end_time: event.endTime, area: event.area, venue: event.venue,
        fee: Number(event.fee || 0), spots: Number(event.spots || 0), status: event.status, level: event.level,
        source_cafe: event.sourceCafe, source_board_key: event.sourceBoardKey, source_url: event.sourceUrl,
        summary: '', body_text: '', contact: null, raw: null, access_mode: 'public',
        collected_by_user_id: 'cloudflare', collected_at: event.collectedAt
      })));
    },
    async prune(now = new Date()) { await db(`events?date=lt.${koreaToday(now)}`, 'DELETE'); }
  };
}
