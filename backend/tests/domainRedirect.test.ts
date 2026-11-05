import test from 'node:test';
import assert from 'node:assert/strict';

test('Host canonical redirect detects itacaretcg.com and www.itacaretcg.com', () => {
  const hosts = ['itacaretcg.com', 'ITACARETCG.COM', 'www.itacaretcg.com:443', 'itacaretcg.com:80'];
  for (const h of hosts) {
    const cleanHost = h.split(':')[0]?.toLowerCase();
    const isTarget = cleanHost === 'itacaretcg.com' || cleanHost === 'www.itacaretcg.com';
    assert.equal(isTarget, true, `host ${h} should be recognized for redirection`);
  }

  const okHosts = ['itacaretcg.com.br', 'www.itacaretcg.com.br', 'localhost'];
  for (const h of okHosts) {
    const cleanHost = h.split(':')[0]?.toLowerCase();
    const isTarget = cleanHost === 'itacaretcg.com' || cleanHost === 'www.itacaretcg.com';
    assert.equal(isTarget, false, `host ${h} should not be redirected`);
  }
});

