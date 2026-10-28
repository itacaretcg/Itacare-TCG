import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { packageForItems } from '../src/melhorEnvio.js';

describe('Melhor Envio Package Calculation', () => {
  it('deve retornar especificações padrão para carrinho vazio', () => {
    const pkg = packageForItems([]);
    assert.equal(pkg.height, 4);
    assert.equal(pkg.width, 12);
    assert.equal(pkg.length, 16);
    assert.equal(pkg.weight, 0.02); // peso padrão de single
  });

  it('deve calcular pacote para cartas avulsas (single)', () => {
    const pkg = packageForItems([{ category: 'single', qty: 5 }]);
    assert.equal(pkg.height, 4);
    assert.equal(pkg.width, 12);
    assert.equal(pkg.length, 16);
    assert.ok(pkg.weight >= 0.1);
  });

  it('deve adotar as dimensões da maior categoria presente no pacote misto', () => {
    // Mistura de box (maior) com single e booster
    const pkg = packageForItems([
      { category: 'single', qty: 10 },
      { category: 'box', qty: 1 },
      { category: 'booster', qty: 3 },
    ]);

    // Box tem altura 13, largura 16, comprimento 22
    assert.equal(pkg.height, 13);
    assert.equal(pkg.width, 16);
    assert.equal(pkg.length, 22);

    // Peso somado: 10*0.02 (0.2) + 1*0.7 (0.7) + 3*0.06 (0.18) = 1.08 kg
    assert.ok(Math.abs(pkg.weight - 1.08) < 0.01);
  });
});
