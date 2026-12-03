import { PUBLIC_BOARDS, collectPublicBoard } from '../lib/public-cafe-collector.js';
import { boardKey } from '../lib/cafe-fields.js';
import { eventStore } from './events.js';

export const schedules = ['*/5 * * * *', '1-59/5 * * * *', '2-59/5 * * * *'];
export async function collectScheduled(controller, env, { request = fetch } = {}) {
  const index = schedules.indexOf(controller.cron);
  if (index < 0) throw new Error('Unknown collection schedule');
  const board = PUBLIC_BOARDS[index];
  const now = new Date(controller.scheduledTime);
  const at = now.toISOString();
  const store = eventStore(env, request);
  try {
    const { events, report } = await collectPublicBoard(board, { request, now });
    await store.upsert(events);
    await env.STATE.prepare('INSERT INTO collector_reports(board,attempted_at,succeeded_at,ok,titles,events,error) VALUES(?,?,?,1,?,?,NULL) ON CONFLICT(board) DO UPDATE SET attempted_at=excluded.attempted_at,succeeded_at=excluded.succeeded_at,ok=1,titles=excluded.titles,events=excluded.events,error=NULL').bind(boardKey(board), at, at, report.titles, events.length).run();
    console.log(JSON.stringify({ board: boardKey(board), ok: true, titles: report.titles, events: events.length }));
  } catch (error) {
    // Only bounded status text is persisted; upstream HTML, cookies and credentials are never logged.
    const message = error instanceof SyntaxError ? 'Invalid listing JSON' : String(error.message || 'Collection failed').slice(0, 180);
    await env.STATE.prepare('INSERT INTO collector_reports(board,attempted_at,ok,error) VALUES(?,?,0,?) ON CONFLICT(board) DO UPDATE SET attempted_at=excluded.attempted_at,ok=0,error=excluded.error').bind(boardKey(board), at, message).run();
    throw new Error(`${boardKey(board)}: ${message}`);
  } finally {
    if (index === 0) {
      await store.prune(now);
      await env.STATE.batch([
        env.STATE.prepare('DELETE FROM sessions WHERE expires<=?').bind(now.getTime()),
        env.STATE.prepare('DELETE FROM rate_limits WHERE expires<=?').bind(now.getTime())
      ]);
    }
  }
}
