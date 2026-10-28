import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPixPayload, isValidPixKey } from '../src/pix.js';

describe('Pix EMV & BR Code Payload', () => {
  it('deve validar tamanhos permitidos de chaves Pix', () => {
    assert.equal(isValidPixKey('contato@itacaretcg.com.br'), true);
    assert.equal(isValidPixKey('73999998888'), true);
    assert.equal(isValidPixKey('12345678901'), true);
    assert.equal(isValidPixKey('a'.repeat(77)), true);
    assert.equal(isValidPixKey('ab'), false); // menos de 3
    assert.equal(isValidPixKey('a'.repeat(78)), false); // mais de 77
  });

  it('deve gerar payload Pix EMV estático completo', () => {
    const payload = buildPixPayload({
      pixKey: 'contato@itacaretcg.com.br',
      merchantName: 'Itacare TCG',
      merchantCity: 'Itacare',
      amount: 49.9,
      txid: 'PEDIDO123',
    });

    // Padrão EMV Bacen
    assert.match(payload, /^000201/); // Payload Format Indicator
    assert.match(payload, /010211/); // Static QR Code
    assert.match(payload, /26\d\d0014br\.gov\.bcb\.pix0125contato@itacaretcg\.com\.br/); // Merchant Account
    assert.match(payload, /5303986/); // Currency BRL (986)
    assert.match(payload, /540549\.90/); // Valor formatado com 2 decimais
    assert.match(payload, /5802BR/); // País BR
    assert.match(payload, /5911ITACARE TCG/); // Nome do comerciante sanear (sem acentos, maiúsculas)
    assert.match(payload, /6007ITACARE/); // Cidade
    assert.match(payload, /6304[A-F0-9]{4}$/); // CRC16 com 4 caracteres hexadecimais
  });

  it('deve sanear acentos e caracteres especiais no nome da loja', () => {
    const payload = buildPixPayload({
      pixKey: '73999998888',
      merchantName: 'Lojão do TCG & Cia!',
      merchantCity: 'São Paulo',
      amount: 15.0,
    });

    assert.ok(payload.includes('LOJAO DO TCG  CIA'));
    assert.ok(payload.includes('SAO PAULO'));
    assert.match(payload, /6304[A-F0-9]{4}$/);
  });
});
