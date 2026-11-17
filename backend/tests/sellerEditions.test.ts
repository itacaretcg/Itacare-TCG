import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupEditionsByNormalizedSetName } from '../src/sellerEditions.js';

test('groupEditionsByNormalizedSetName junta "ME: X" e "X" na mesma entrada', () => {
  const result = groupEditionsByNormalizedSetName([
    { _id: 'ME: 30th Celebration', count: 3 },
    { _id: '30th Celebration', count: 2 },
  ]);
  assert.deepEqual(result, [{ setName: '30th Celebration', count: 5 }]);
});

test('groupEditionsByNormalizedSetName mantem edicoes distintas separadas', () => {
  const result = groupEditionsByNormalizedSetName([
    { _id: 'Scarlet & Violet', count: 4 },
    { _id: 'Paldean Fates', count: 1 },
  ]);
  assert.deepEqual(result.map((r) => r.setName).sort(), ['Paldean Fates', 'Scarlet & Violet']);
});
