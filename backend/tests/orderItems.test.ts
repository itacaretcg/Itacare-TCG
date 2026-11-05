import test from 'node:test';
import assert from 'node:assert/strict';
import { Order } from '../src/models.js';
import mongoose from 'mongoose';

test('Order item schema supports cardNumber, setName, and image fields', () => {
  const dummySeller = new mongoose.Types.ObjectId();
  const dummyProduct = new mongoose.Types.ObjectId();
  const dummyBuyer = new mongoose.Types.ObjectId();

  const order = new Order({
    buyer: dummyBuyer,
    deliveryId: 'retirada',
    deliveryRegion: 'Retirada na Loja',
    deliveryFee: 0,
    subtotal: 100,
    total: 100,
    items: [
      {
        product: dummyProduct,
        name: 'Pikachu ex',
        price: 50,
        qty: 1,
        seller: dummySeller,
        sellerName: 'Loja Teste',
        cardNumber: '057/091',
        setName: 'Surging Sparks',
        imageUrl: 'https://images.pokemontcg.io/sv8/57.png',
        imageZoomUrl: 'https://images.pokemontcg.io/sv8/57_hires.png',
        game: 'pokemon',
        rarity: 'double-rare',
        condition: 'NM',
      },
    ],
  });

  const item = order.items[0];
  assert.equal(item.name, 'Pikachu ex');
  assert.equal(item.cardNumber, '057/091');
  assert.equal(item.setName, 'Surging Sparks');
  assert.equal(item.imageUrl, 'https://images.pokemontcg.io/sv8/57.png');
  assert.equal(item.imageZoomUrl, 'https://images.pokemontcg.io/sv8/57_hires.png');
  assert.equal(item.rarity, 'double-rare');
  assert.equal(item.condition, 'NM');
});

