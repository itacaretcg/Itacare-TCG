import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProxyBid, calculateAntiSniping } from '../src/biddingEngine.js';
import { shouldCloseAuction, shouldTriggerDefault } from '../src/auctionWorker.js';

describe('Auction End-to-End Simulation (Lifecycle & Bidding War)', () => {
  it('deve simular uma guerra de lances completa com proxy bidding e soft-close', () => {
    const startingPrice = 100;
    let currentPrice = startingPrice;
    let currentWinner: string | undefined = undefined;
    let leaderMaxBid = 0;

    // 1. Usuário 1 dá lance com teto de R$ 150
    const bid1 = evaluateProxyBid({
      startingPrice,
      currentPrice,
      currentWinnerId: currentWinner,
      currentLeaderMaxBid: leaderMaxBid,
      newBidUserId: 'user_ash',
      newMaxBid: 150,
    });

    assert.equal(bid1.winnerId, 'user_ash');
    assert.equal(bid1.newCurrentPrice, 100); // Entra pelo preço inicial
    currentPrice = bid1.newCurrentPrice;
    currentWinner = bid1.winnerId;
    leaderMaxBid = 150;

    // 2. Usuário 2 dá lance com teto de R$ 130 (inferior ao teto de Ash)
    const bid2 = evaluateProxyBid({
      startingPrice,
      currentPrice,
      currentWinnerId: currentWinner,
      currentLeaderMaxBid: leaderMaxBid,
      newBidUserId: 'user_gary',
      newMaxBid: 130,
    });

    assert.equal(bid2.winnerId, 'user_ash'); // Ash continua liderando
    assert.equal(bid2.newCurrentPrice, 135); // 130 + incremento de R$ 5
    currentPrice = bid2.newCurrentPrice;

    // 3. Usuário 3 (Kaiba) entra com teto de R$ 250 nos últimos 30 segundos
    const bid3 = evaluateProxyBid({
      startingPrice,
      currentPrice,
      currentWinnerId: currentWinner,
      currentLeaderMaxBid: leaderMaxBid,
      newBidUserId: 'user_kaiba',
      newMaxBid: 250,
    });

    assert.equal(bid3.winnerId, 'user_kaiba'); // Kaiba assume
    // Preço cobrindo o teto do líder anterior (150) + incremento de R$ 5 (pois 150 está na faixa 50-200)
    assert.equal(bid3.newCurrentPrice, 155);
    currentPrice = bid3.newCurrentPrice;
    currentWinner = bid3.winnerId;
    leaderMaxBid = 250;

    // 4. Checagem Anti-Sniping no momento do lance de Kaiba
    const scheduledEnd = new Date('2026-11-26T20:00:00Z');
    const bidTime = new Date('2026-11-26T19:59:30Z'); // Faltam 30 segundos
    const antiSniping = calculateAntiSniping(scheduledEnd, 120, bidTime);

    assert.equal(antiSniping.extended, true);
    assert.equal(antiSniping.newEndTime.getTime(), bidTime.getTime() + 120 * 1000);

    // 5. Verificação de fechamento do martelo após a extensão
    const afterExtension = new Date(antiSniping.newEndTime.getTime() + 1000);
    assert.equal(
      shouldCloseAuction({ status: 'active', endTime: antiSniping.newEndTime }, afterExtension),
      true
    );

    // 6. Verificação de calote (se Kaiba não pagar em 24h)
    const deadline = new Date(afterExtension.getTime() + 24 * 60 * 60 * 1000);
    const dayAfterDeadline = new Date(deadline.getTime() + 1000);
    assert.equal(
      shouldTriggerDefault(
        { status: 'ended', paymentStatus: 'pending', paymentDeadline: deadline },
        dayAfterDeadline
      ),
      true
    );
  });
});
