import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPercentAdjustment,
  resolvePublishAction,
} from '../src/mypImportRoutes.js';

describe('applyPercentAdjustment', () => {
  it('aplica descontos, acréscimos e arredondamento de 2 casas corretamente', () => {
    assert.equal(applyPercentAdjustment(30, -10), 27);
    assert.equal(applyPercentAdjustment(5, -5), 4.75);
    assert.equal(applyPercentAdjustment(10, 0), 10);
    assert.equal(applyPercentAdjustment(10, 15), 11.5);
    assert.equal(applyPercentAdjustment(19.99, -5), 18.99);
  });

  it('respeita o piso mínimo de R$ 0,10 em descontos extremos', () => {
    assert.equal(applyPercentAdjustment(0.15, -90), 0.1);
    assert.equal(applyPercentAdjustment(0.05, -50), 0.1);
  });
});

describe('resolvePublishAction (Review Focus #5)', () => {
  it('cria produto novo para item arquivado sem vínculo', () => {
    assert.equal(resolvePublishAction({ syncState: 'arquivado', publishedProductId: null }, false), 'create');
  });

  it('atualiza produto existente quando syncState é alterado e produto existe', () => {
    assert.equal(resolvePublishAction({ syncState: 'alterado', publishedProductId: 'prod-1' }, true), 'update');
  });

  it('recria produto quando publishedProductId ficou órfão após exclusão manual em Meus anúncios', () => {
    assert.equal(resolvePublishAction({ syncState: 'alterado', publishedProductId: 'prod-gone' }, false), 'create');
    assert.equal(resolvePublishAction({ syncState: 'publicado', publishedProductId: 'prod-gone' }, false), 'create');
  });

  it('pula item já publicado e sincronizado com produto existente', () => {
    assert.equal(resolvePublishAction({ syncState: 'publicado', publishedProductId: 'prod-1' }, true), 'skip');
  });
});
