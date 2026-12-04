import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { commissionTierForUnits, isFeeCategory, resolveSellerCommission } from '../src/commission.js';

describe('Commission Logic & Tiers', () => {
  it('deve identificar corretamente categorias tarifadas e isentas', () => {
    // Single cards nunca pagam taxa
    assert.equal(isFeeCategory('single'), false);

    // Produtos lacrados e acessórios pagam comissão
    assert.equal(isFeeCategory('booster'), true);
    assert.equal(isFeeCategory('box'), true);
    assert.equal(isFeeCategory('deck'), true);
    assert.equal(isFeeCategory('acessorio'), true);
  });

  it('deve calcular os degraus de comissão decrescente por volume', () => {
    // Novo vendedor (0 vendas de lacrado): 10%
    const tier0 = commissionTierForUnits(0);
    assert.equal(tier0.rate, 0.1);
    assert.equal(tier0.nextTierAt, 10);
    assert.equal(tier0.nextRate, 0.09);

    // 15 unidades: 9%
    const tier15 = commissionTierForUnits(15);
    assert.equal(tier15.rate, 0.09);
    assert.equal(tier15.nextTierAt, 25);
    assert.equal(tier15.nextRate, 0.08);

    // 50 unidades: 7%
    const tier50 = commissionTierForUnits(50);
    assert.equal(tier50.rate, 0.07);
    assert.equal(tier50.nextTierAt, 100);

    // 250 unidades: piso mínimo de 5%
    const tier250 = commissionTierForUnits(250);
    assert.equal(tier250.rate, 0.05);
    assert.equal(tier250.nextTierAt, null);
    assert.equal(tier250.nextRate, null);
  });

  it('deve respeitar taxa personalizada do admin (0%, promoção 5%) e voltar ao automático quando null', () => {
    const partner = resolveSellerCommission({ feeUnitsSold: 0, customCommissionRate: 0 });
    assert.equal(partner.rate, 0);
    assert.equal(partner.isCustom, true);
    assert.equal(partner.nextTierAt, null);

    const promo = resolveSellerCommission({ feeUnitsSold: 0, customCommissionRate: 0.05 });
    assert.equal(promo.rate, 0.05);
    assert.equal(promo.isCustom, true);

    const fractional = resolveSellerCommission({ feeUnitsSold: 0, customCommissionRate: 0.025 });
    assert.equal(fractional.rate, 0.025);
    assert.equal(fractional.isCustom, true);

    const auto = resolveSellerCommission({ feeUnitsSold: 15, customCommissionRate: null });
    assert.equal(auto.rate, 0.09);
    assert.equal(auto.isCustom, false);
    assert.equal(auto.nextTierAt, 25);
  });
});
