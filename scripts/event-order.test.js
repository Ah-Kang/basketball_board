import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEvents } from '../public/event-order.js';

const event = (id, date, startTime, sourceKind) => ({ id, date, startTime, sourceKind });
test('native games precede both cafes even when scheduled later', () => {
  const events = [
    event('nsb', '2026-12-03', '09:00'),
    event('native-late', '2026-12-06', '20:00', 'native'),
    event('bdr', '2026-12-03', '08:00', 'cafe'),
    event('native-early', '2026-12-04', '18:00', 'native')
  ];
  assert.deepEqual(events.sort(compareEvents).map(e => e.id), ['native-early', 'native-late', 'bdr', 'nsb']);
});
test('selected-day games retain time order within each source group', () => {
  const events = [
    event('cafe-late', '2026-12-03', '20:00'),
    event('native-late', '2026-12-03', '19:00', 'native'),
    event('cafe-early', '2026-12-03', '08:00'),
    event('native-early', '2026-12-03', '18:00', 'native')
  ];
  assert.deepEqual(events.sort(compareEvents).map(e => e.id), ['native-early', 'native-late', 'cafe-early', 'cafe-late']);
});
test('equal times retain incoming order and cafe-only lists remain chronological', () => {
  const events = [event('late', '2026-12-04', '08:00'), event('first', '2026-12-03', '18:00'), event('second', '2026-12-03', '18:00')];
  assert.deepEqual(events.sort(compareEvents).map(e => e.id), ['first', 'second', 'late']);
});
