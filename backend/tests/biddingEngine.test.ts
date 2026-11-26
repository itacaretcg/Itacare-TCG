import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getMinIncrement, evaluateProxyBid, calculateAntiSniping } from '../src/biddingEngine.js';

describe('Bidding Engine (Proxy Bidding & Anti-Sniping)', () => {
  it('deve calcular corretamente a tabela de incrementos dinamicos', () => {
    assert.equal(getMinIncrement(25), 2);
    assert.equal(getMinIncrement(50), 2);
    assert.equal(getMinIncrement(50.01), 5);
    assert.equal(getMinIncrement(150), 5);
    assert.equal(getMinIncrement(200), 5);
    assert.equal(getMinIncrement(200.01), 10);
    assert.equal(getMinIncrement(1000), 10);
    assert.equal(getMinIncrement(1000.01), 50);
    assert.equal(getMinIncrement(5000), 50);
  });

  it('deve resolver disputa de proxy bidding corretamente', () => {
    // 1. Primeiro lance do leilão
    const res1 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: 50,
      currentWinnerId: undefined,
      currentLeaderMaxBid: 0,
      newBidUserId: 'userA',
      newMaxBid: 100
    });
    assert.equal(res1.winnerId, 'userA');
    assert.equal(res1.newCurrentPrice, 50);
    assert.equal(res1.isLeaderOutbid, false);

    // 2. Concorrente entra com maxBid menor que o teto do líder
    const res2 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: res1.newCurrentPrice,
      currentWinnerId: res1.winnerId,
      currentLeaderMaxBid: 100,
      newBidUserId: 'userB',
      newMaxBid: 70
    });
    assert.equal(res2.winnerId, 'userA'); // Líder A se mantém
    assert.equal(res2.newCurrentPrice, 75); // 70 + incremento de 5
    assert.equal(res2.isLeaderOutbid, false);

    // 3. Concorrente entra com maxBid maior que o teto do líder anterior
    const res3 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: res2.newCurrentPrice,
      currentWinnerId: res2.winnerId,
      currentLeaderMaxBid: 100,
      newBidUserId: 'userC',
      newMaxBid: 120
    });
    assert.equal(res3.winnerId, 'userC'); // C assume a liderança
    assert.equal(res3.newCurrentPrice, 105); // Teto de A (100) + incremento de 5
    assert.equal(res3.isLeaderOutbid, true);

    // 4. Empate exato de maxBid: o líder anterior mantém a liderança
    const res4 = evaluateProxyBid({
      startingPrice: 50,
      currentPrice: res3.newCurrentPrice,
      currentWinnerId: res3.winnerId,
      currentLeaderMaxBid: 120,
      newBidUserId: 'userD',
      newMaxBid: 120
    });
    assert.equal(res4.winnerId, 'userC'); // C mantém por antiguidade
    assert.equal(res4.newCurrentPrice, 120); // Sobe para o teto compartilhado
    assert.equal(res4.isLeaderOutbid, false);
  });

  it('deve estender o prazo com anti-sniping se lance ocorrer nos ultimos 120s', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    const endingSoon = new Date('2026-11-26T12:01:00Z'); // Faltam 60 segundos
    const res = calculateAntiSniping(endingSoon, 120, now);
    assert.equal(res.extended, true);
    assert.equal(res.newEndTime.getTime(), now.getTime() + 120000);
  });

  it('nao deve estender o prazo se ainda restar mais de 120s', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    const endingLater = new Date('2026-11-26T12:10:00Z'); // Faltam 10 minutos
    const res = calculateAntiSniping(endingLater, 120, now);
    assert.equal(res.extended, false);
    assert.equal(res.newEndTime.getTime(), endingLater.getTime());
  });
});
