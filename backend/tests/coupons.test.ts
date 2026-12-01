import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCouponDiscount,
  FREE_SHIPPING_NOT_APPLICABLE,
  normalizeCouponCode,
  NOT_ELIGIBLE_MESSAGE,
  resolveCouponDiscount,
  splitProportionally,
} from '../src/coupons.js';
import { Coupon, Order } from '../src/models.js';

describe('Cupons — cálculo do desconto (só loja oficial)', () => {
  it('percentual incide só sobre o subtotal da loja oficial', () => {
    const d = computeCouponDiscount({ type: 'percentual', value: 10 }, { subtotal: 200, deliveryShare: 20 });
    assert.deepEqual(d, { itemsDiscount: 20, shippingDiscount: 0 });
  });

  it('percentual acima de 100 é travado em 100%', () => {
    const d = computeCouponDiscount({ type: 'percentual', value: 150 }, { subtotal: 80, deliveryShare: 0 });
    assert.equal(d.itemsDiscount, 80);
  });

  it('valor fixo nunca passa do subtotal da loja oficial', () => {
    assert.equal(computeCouponDiscount({ type: 'fixo', value: 30 }, { subtotal: 100, deliveryShare: 0 }).itemsDiscount, 30);
    assert.equal(computeCouponDiscount({ type: 'fixo', value: 500 }, { subtotal: 100, deliveryShare: 0 }).itemsDiscount, 100);
  });

  it('frete grátis zera só a fatia de frete da loja oficial', () => {
    const d = computeCouponDiscount({ type: 'frete_gratis', value: 0 }, { subtotal: 100, deliveryShare: 12.5 });
    assert.deepEqual(d, { itemsDiscount: 0, shippingDiscount: 12.5 });
  });

  it('carrinho sem item da loja oficial recusa o cupom', () => {
    const r = resolveCouponDiscount({ type: 'percentual', value: 10 }, { subtotal: 0, deliveryShare: 0 });
    assert.deepEqual(r, { ok: false, message: NOT_ELIGIBLE_MESSAGE });
  });

  it('frete grátis com frete já zerado recusa com mensagem clara', () => {
    const r = resolveCouponDiscount({ type: 'frete_gratis', value: 0 }, { subtotal: 100, deliveryShare: 0 });
    assert.deepEqual(r, { ok: false, message: FREE_SHIPPING_NOT_APPLICABLE });
  });

  it('arredonda em centavos', () => {
    const d = computeCouponDiscount({ type: 'percentual', value: 15 }, { subtotal: 33.33, deliveryShare: 0 });
    assert.equal(d.itemsDiscount, 5);
  });
});

describe('Cupons — rateio entre grupos da loja oficial', () => {
  it('soma exata mesmo com dízima', () => {
    const parts = splitProportionally(10, [1, 1, 1]);
    assert.equal(Math.round(parts.reduce((n, p) => n + p, 0) * 100) / 100, 10);
  });

  it('proporcional ao peso de cada grupo', () => {
    assert.deepEqual(splitProportionally(30, [100, 200]), [10, 20]);
  });

  it('sem desconto ou sem peso devolve zeros', () => {
    assert.deepEqual(splitProportionally(0, [50, 50]), [0, 0]);
    assert.deepEqual(splitProportionally(10, [0, 0]), [0, 0]);
  });
});

describe('Cupons — schema', () => {
  it('normaliza código para maiúsculas sem espaços', () => {
    assert.equal(normalizeCouponCode('  natal10 '), 'NATAL10');
  });

  it('Coupon grava código em maiúsculas e rejeita tipo inválido', () => {
    const c = new Coupon({ code: 'verao', type: 'percentual', value: 10 });
    assert.equal(c.code, 'VERAO');
    assert.ok(new Coupon({ code: 'X1', type: 'brinde' }).validateSync()?.errors.type);
  });

  it('Order sem cupom fica com código vazio e desconto zero', () => {
    const o = new Order({ deliveryId: 'retirada', deliveryRegion: 'x', deliveryFee: 0, subtotal: 1, total: 1, items: [] });
    assert.equal(o.couponCode, '');
    assert.equal(o.couponDiscount, 0);
  });
});
