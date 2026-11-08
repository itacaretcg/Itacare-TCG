import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, type Category } from '../src/data.js';
import { FEE_CATEGORIES, isFeeCategory } from '../src/commission.js';

test('Set category definition and commission fee rules', () => {
  assert.ok((CATEGORIES as readonly string[]).includes('set'), 'CATEGORIES must include "set"');
  assert.ok((FEE_CATEGORIES as readonly string[]).includes('set'), 'FEE_CATEGORIES must include "set"');
  assert.equal(isFeeCategory('set' as Category), true);
  assert.equal(isFeeCategory('single'), false);
});

