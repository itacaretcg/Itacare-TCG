import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Auction, Bid, User, AuctionSpoiler } from '../src/models.js';

describe('Auction & Bid Mongoose Schemas', () => {
  it('deve instanciar um modelo de Auction com valores padrao obrigatorios', () => {
    const auction = new Auction({
      title: 'Charizard Base Set',
      game: 'pokemon',
      condition: 'NM',
      photos: ['https://res.cloudinary.com/demo/image/upload/sample.jpg'],
      startingPrice: 100,
      currentPrice: 100,
      startTime: new Date(),
      endTime: new Date(Date.now() + 86400000),
      createdBy: '507f1f77bcf86cd799439011'
    });
    assert.equal(auction.antiSnipingSeconds, 120);
    assert.equal(auction.status, 'scheduled');
    assert.equal(auction.paymentStatus, 'none');
    assert.equal(auction.totalBids, 0);
    assert.equal(auction.commissionRatePercent, 5);
  });

  it('deve instanciar um modelo de Bid com status inicial active', () => {
    const bid = new Bid({
      auctionId: '507f1f77bcf86cd799439011',
      userId: '507f1f77bcf86cd799439012',
      maxBid: 150,
      placedAmount: 100
    });
    assert.equal(bid.status, 'active');
    assert.equal(bid.maxBid, 150);
    assert.equal(bid.placedAmount, 100);
  });

  it('deve conter o campo auctionStrikes default 0 no User', () => {
    const user = new User({
      name: 'Teste',
      email: 'teste@exemplo.com',
      passwordHash: 'hash123'
    });
    assert.equal(user.auctionStrikes, 0);
  });

  it('deve instanciar um modelo de AuctionSpoiler com active default true e campos corretos', () => {
    const spoiler = new AuctionSpoiler({
      title: 'Lugia Legendada',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      setName: 'HeartGold & SoulSilver',
      game: 'pokemon',
      createdBy: '507f1f77bcf86cd799439011'
    });
    assert.equal(spoiler.active, true);
    assert.equal(spoiler.setName, 'HeartGold & SoulSilver');
    assert.equal(spoiler.title, 'Lugia Legendada');
    assert.equal(spoiler.game, 'pokemon');
  });
});
