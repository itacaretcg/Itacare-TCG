import test from 'node:test';
import assert from 'node:assert/strict';
import { bahiaDay, deriveVisitorId } from '../src/analyticsController.js';

test('bahiaDay formats current date in America/Bahia as YYYY-MM-DD', () => {
  const d = new Date('2026-11-06T03:00:00Z');
  const day = bahiaDay(d);
  assert.equal(day, '2026-11-06');
});

test('deriveVisitorId derives deterministic cookieless visitor hash for same IP and UA on same day', () => {
  const fakeReqA = {
    headers: { 'user-agent': 'Mozilla/5.0 TestBrowser', 'x-forwarded-for': '187.55.12.34' },
    ip: '187.55.12.34',
    socket: {},
  } as any;

  const fakeReqB = {
    headers: { 'user-agent': 'Mozilla/5.0 TestBrowser', 'x-forwarded-for': '187.55.12.34' },
    ip: '187.55.12.34',
    socket: {},
  } as any;

  const vidA = deriveVisitorId(fakeReqA, 'test-salt');
  const vidB = deriveVisitorId(fakeReqB, 'test-salt');

  assert.equal(vidA, vidB);
  assert.equal(vidA.length, 32);

  // Diferente User-Agent ou IP gera hash diferente
  const fakeReqOther = {
    headers: { 'user-agent': 'Mozilla/5.0 DifferentBrowser', 'x-forwarded-for': '187.55.12.34' },
    ip: '187.55.12.34',
    socket: {},
  } as any;
  const vidOther = deriveVisitorId(fakeReqOther, 'test-salt');
  assert.notEqual(vidA, vidOther);
});

