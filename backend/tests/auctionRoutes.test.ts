import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { maskUsername, sanitizePublicAuction, sanitizePublicBid } from '../src/auctionRoutes.js';
import { getAuctioneerQualification } from '../src/auth.js';

describe('Auction Routes & Privacy Obfuscation', () => {
  it('deve ofuscar o nome de usuario corretamente para privacidade publica', () => {
    assert.equal(maskUsername('Wallax'), 'W***x');
    assert.equal(maskUsername('Joao'), 'J***o');
    assert.equal(maskUsername('Al'), 'A***');
    assert.equal(maskUsername('A'), 'A***');
    assert.equal(maskUsername(''), 'Anônimo');
  });

  it('deve sanear o lance publico sem expor o maxBid confidencial', () => {
    const rawBid = {
      _id: 'bid123',
      auctionId: 'auc123',
      userId: { _id: 'u123', name: 'Wallax' },
      maxBid: 250, // Este valor secreto NÃO pode ser exposto!
      placedAmount: 110,
      createdAt: new Date('2026-11-26T12:00:00Z')
    };

    const publicBid = sanitizePublicBid(rawBid);
    assert.equal(publicBid.placedAmount, 110);
    assert.equal(publicBid.userMasked, 'W***x');
    assert.equal((publicBid as any).maxBid, undefined);
  });

  it('deve sanear o leilao publico ofuscando o lider atual', () => {
    const rawAuction = {
      _id: 'auc123',
      title: 'Charizard Base Set',
      currentPrice: 150,
      totalBids: 5,
      currentWinner: { _id: 'u123', name: 'Ash Ketchum' }
    };

    const publicAuction = sanitizePublicAuction(rawAuction);
    assert.equal(publicAuction.title, 'Charizard Base Set');
    assert.equal(publicAuction.currentPrice, 150);
    assert.equal(publicAuction.currentWinnerMasked, 'A***m');
  });

  it('deve qualificar admin como leiloeiro oficial automaticamente', async () => {
    const qual = await getAuctioneerQualification('admin123', 'admin');
    assert.equal(qual.isAuctioneer, true);
    assert.equal(qual.isSeller, true);
  });
});
