import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeOverallStars } from '../src/reviews.js';

test('computeOverallStars calcula a media das 3 notas, arredondada a 1 casa', () => {
  assert.equal(computeOverallStars(4, 5, 3), 4);
  assert.equal(computeOverallStars(5, 5, 5), 5);
  assert.equal(computeOverallStars(5, 4, 4), 4.3);
});
