import { PUBLIC_BOARDS } from './public-cafe-collector.js';
import { boardKey } from './cafe-fields.js';

export const STALE_AFTER_MS = 12 * 60 * 1000;
export function collectorStatus(rows, now = Date.now()) {
  const reports = new Map(rows.map(row => [row.board, row]));
  const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  const boards = PUBLIC_BOARDS.map(board => {
    const row = reports.get(boardKey(board));
    const attempted_at = timestamp(row?.attempted_at);
    const succeeded_at = timestamp(row?.succeeded_at);
    const failed = row?.ok === 0;
    const stale = attempted_at && (now - Date.parse(attempted_at) >= STALE_AFTER_MS || !succeeded_at || now - Date.parse(succeeded_at) >= STALE_AFTER_MS);
    const state = failed ? 'failed' : !attempted_at ? 'pending' : stale ? 'stale' : 'healthy';
    return {
      board: boardKey(board), name: board.name, provider: board.provider, state,
      attempted_at, succeeded_at, ok: row?.ok ?? null,
      titles: row?.ok === 1 ? row.titles : null,
      events: row?.ok === 1 ? row.events : null,
      error: failed ? String(row.error || '수집에 실패했습니다.').slice(0, 180) : null
    };
  });
  return { enabled: true, platform: 'cloudflare', intervalMs: 300000, staleAfterMs: STALE_AFTER_MS, checkedAt: new Date(now).toISOString(), boards };
}
