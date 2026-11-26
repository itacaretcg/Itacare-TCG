import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldActivateAuction,
  shouldCloseAuction,
  shouldTriggerDefault
} from '../src/auctionWorker.js';

describe('Auction Lifecycle & Anti-Default Sentinel', () => {
  it('deve identificar leilao agendado que deve ser ativado', () => {
    const now = new Date('2026-11-26T10:00:00Z');
    const pastStart = { status: 'scheduled', startTime: new Date('2026-11-26T09:59:00Z') };
    const futureStart = { status: 'scheduled', startTime: new Date('2026-11-26T10:05:00Z') };

    assert.equal(shouldActivateAuction(pastStart, now), true);
    assert.equal(shouldActivateAuction(futureStart, now), false);
  });

  it('deve identificar leilao ativo cujo prazo expirou', () => {
    const now = new Date('2026-11-26T15:00:00Z');
    const expiredAuction = { status: 'active', endTime: new Date('2026-11-26T14:59:59Z') };
    const activeAuction = { status: 'active', endTime: new Date('2026-11-26T15:01:00Z') };

    assert.equal(shouldCloseAuction(expiredAuction, now), true);
    assert.equal(shouldCloseAuction(activeAuction, now), false);
  });

  it('deve identificar inadimplencia quando paymentDeadline expira', () => {
    const now = new Date('2026-11-27T15:00:00Z');
    const unpaidAuction = {
      status: 'ended',
      paymentStatus: 'pending',
      paymentDeadline: new Date('2026-11-27T14:59:59Z')
    };
    const paidAuction = {
      status: 'ended',
      paymentStatus: 'paid',
      paymentDeadline: new Date('2026-11-27T14:59:59Z')
    };
    const withinDeadlineAuction = {
      status: 'ended',
      paymentStatus: 'pending',
      paymentDeadline: new Date('2026-11-27T16:00:00Z')
    };

    assert.equal(shouldTriggerDefault(unpaidAuction, now), true);
    assert.equal(shouldTriggerDefault(paidAuction, now), false);
    assert.equal(shouldTriggerDefault(withinDeadlineAuction, now), false);
  });
});
