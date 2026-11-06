import test from 'node:test';
import assert from 'node:assert/strict';
import { bahiaDay } from '../src/analyticsController.js';

test('bahiaDay formats current date in America/Bahia as YYYY-MM-DD', () => {
  const d = new Date('2026-11-06T03:00:00Z');
  const day = bahiaDay(d);
  assert.equal(day, '2026-11-06');
});

