import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPixPayload, isValidPixKey, normalizePixKey } from '../src/pix.js';

describe('Pix EMV & BR Code Payload', () => {
  it('deve validar tamanhos permitidos de chaves Pix', () => {
    assert.equal(isValidPixKey('contato@itacaretcg.com.br'), true);
    assert.equal(isValidPixKey('73999998888'), true);
    assert.equal(isValidPixKey('12345678901'), true);
    assert.equal(isValidPixKey('a'.repeat(77)), true);
    assert.equal(isValidPixKey('ab'), false); // menos de 3
    assert.equal(isValidPixKey('a'.repeat(78)), false); // mais de 77
  });

  it('deve validar e normalizar chaves Pix por tipo no padrão DICT/BR Code', () => {
    // Telefone: E.164 com +55 (sem isso os bancos rejeitam o QR/copia-e-cola)
    assert.equal(normalizePixKey('73999998888', 'phone'), '+5573999998888');
    assert.equal(normalizePixKey('(73) 99999-8888', 'phone'), '+5573999998888');
    assert.equal(normalizePixKey('073999998888', 'phone'), '+5573999998888');
    assert.equal(normalizePixKey('5573999998888', 'phone'), '+5573999998888');
    assert.equal(normalizePixKey('+55 (73) 99999-8888', 'phone'), '+5573999998888');
    assert.equal(normalizePixKey('7332511234', 'phone'), '+557332511234');
    assert.equal(isValidPixKey('(73) 99999-8888', 'phone'), true);
    assert.equal(isValidPixKey('99998888', 'phone'), false); // faltando DDD
    assert.equal(isValidPixKey('00999998888', 'phone'), false); // DDD inválido

    // CPF / CNPJ: somente dígitos
    assert.equal(normalizePixKey('529.982.247-25', 'cpf'), '52998224725');
    assert.equal(normalizePixKey('11.222.333/0001-81', 'cnpj'), '11222333000181');
    assert.equal(isValidPixKey('529.982.247-25', 'cpf'), true);
    assert.equal(isValidPixKey('52998224726', 'cpf'), false);
    assert.equal(isValidPixKey('11.222.333/0001-81', 'cnpj'), true);

    // E-mail
    assert.equal(normalizePixKey(' Contato@ItacareTCG.com.br ', 'email'), 'contato@itacaretcg.com.br');
    assert.equal(isValidPixKey('Contato@ItacareTCG.com.br', 'email'), true);
    assert.equal(isValidPixKey('invalido', 'email'), false);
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

  it('deve incluir +55 automaticamente no BR Code quando a chave for telefone', () => {
    const payload = buildPixPayload({
      pixKey: '(73) 99999-8888',
      pixKeyType: 'phone',
      merchantName: 'Loja do Sul',
      merchantCity: 'Itacaré',
      amount: 25,
    });

    assert.match(payload, /26360014br\.gov\.bcb\.pix0114\+5573999998888/);
    assert.match(payload, /540525\.00/);
    assert.match(payload, /6304[A-F0-9]{4}$/);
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
