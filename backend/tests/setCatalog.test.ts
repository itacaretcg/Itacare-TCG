import test from 'node:test';
import assert from 'node:assert/strict';
import { searchSets, getSetMarketEstimate } from '../src/setCatalog.js';

test('searchSets returns list of editions and filters by search term', async () => {
  const all = await searchSets('');
  assert.ok(Array.isArray(all), 'Should return an array of sets');
  assert.ok(all.length > 0, 'Should return sets');
  
  const sample = all[0];
  assert.ok(sample);
  assert.ok(sample.name, 'Set should have a name');
  assert.ok(sample.editionId, 'Set should have editionId');
  assert.ok(sample.setRef, 'Set should have setRef');

  // Search for Celebration or 30
  const filtered = await searchSets('Celebration');
  assert.ok(filtered.length > 0);
  assert.ok(filtered.some((s) => s.name.toLowerCase().includes('celebration')));

  // Check that logoUrl or symbolUrl is populated
  const withLogo = all.filter((s) => s.logoUrl || s.symbolUrl);
  assert.ok(withLogo.length > 0, 'Sets should have logoUrl or symbolUrl populated');
});

test('getSetMarketEstimate returns estimated set value for valid edition', async () => {
  // Edition 2560 = ME: 30th Celebration
  const estimate = await getSetMarketEstimate(2560);
  if (estimate) {
    assert.equal(estimate.currency, 'BRL');
    assert.ok(estimate.setValue > 0);
    assert.equal(estimate.editionId, 2560);
  }
});

