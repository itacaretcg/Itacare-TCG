import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOffersFilter } from '../src/offersFilter.js';

test('buildOffersFilter monta filtro vazio sem query params', () => {
  assert.deepEqual(buildOffersFilter({}), {});
});

test('buildOffersFilter inclui condition/cardLanguage/variant quando presentes', () => {
  const filter = buildOffersFilter({ condition: 'NM', cardLanguage: 'en', variant: 'foil' });
  assert.deepEqual(filter, { condition: 'NM', cardLanguage: 'en', variant: 'foil' });
});

test('buildOffersFilter inclui stock com $gte quando minStock vem', () => {
  const filter = buildOffersFilter({ minStock: '3' });
  assert.deepEqual(filter, { stock: { $gte: 3 } });
});

test('buildOffersFilter ignora minStock invalido (nao numerico)', () => {
  assert.deepEqual(buildOffersFilter({ minStock: 'abc' }), {});
});
