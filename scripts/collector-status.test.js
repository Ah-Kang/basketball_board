import test from 'node:test';
import assert from 'node:assert/strict';
import { collectorStatus, STALE_AFTER_MS } from '../lib/collector-status.js';

const now = Date.parse('2026-12-03T05:30:00Z');
const recent = new Date(now - 300000).toISOString();
const row = { board: 'daum:m.cafe.daum.net:/dongarry/Dilr', attempted_at: recent, succeeded_at: recent, ok: 1, titles: 20, events: 0 };
test('all configured boards are shown before first run', () => {
  const report = collectorStatus([], now);
  assert.equal(report.boards.length, 3);
  assert.ok(report.boards.every(board => board.state === 'pending'));
  assert.equal(report.staleAfterMs, 720000);
});
test('successful empty collection is healthy, not a failure', () => {
  const board = collectorStatus([row], now).boards[0];
  assert.equal(board.state, 'healthy'); assert.equal(board.events, 0);
});
test('failure retains last success but hides stale counts', () => {
  const board = collectorStatus([{ ...row, ok: 0, error: 'HTTP 403' }], now).boards[0];
  assert.equal(board.state, 'failed'); assert.equal(board.succeeded_at, recent);
  assert.equal(board.events, null); assert.equal(board.titles, null); assert.equal(board.error, 'HTTP 403');
});
test('no refresh for twelve minutes warns even when last run was successful', () => {
  const old = new Date(now - STALE_AFTER_MS).toISOString();
  assert.equal(collectorStatus([{ ...row, attempted_at: old, succeeded_at: old }], now).boards[0].state, 'stale');
  assert.equal(collectorStatus([{ ...row, succeeded_at: null }], now).boards[0].state, 'stale');
});
test('invalid timestamps and unknown boards cannot masquerade as healthy collection', () => {
  const result = collectorStatus([{ ...row, attempted_at: 'invalid' }, { ...row, board: 'unknown' }], now);
  assert.equal(result.boards[0].state, 'pending'); assert.equal(result.boards[0].attempted_at, null);
  assert.equal(result.boards.length, 3);
});
