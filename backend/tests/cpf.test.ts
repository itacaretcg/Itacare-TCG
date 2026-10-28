import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidCpf, isValidCnpj, onlyDigits } from '../src/cpf.js';

describe('CPF & CNPJ Validator', () => {
  it('deve extrair somente dígitos', () => {
    assert.equal(onlyDigits('123.456.789-00'), '12345678900');
    assert.equal(onlyDigits('12.345.678/0001-90'), '12345678000190');
    assert.equal(onlyDigits('abc-123_xyz'), '123');
  });

  it('deve validar CPFs válidos conhecidos', () => {
    // CPFs com dígitos verificadores matematicamente válidos
    assert.equal(isValidCpf('52998224725'), true);
    assert.equal(isValidCpf('529.982.247-25'), true);
  });

  it('deve rejeitar CPFs com tamanho incorreto ou caracteres inválidos', () => {
    assert.equal(isValidCpf('123'), false);
    assert.equal(isValidCpf(''), false);
    assert.equal(isValidCpf('123456789012'), false);
  });

  it('deve rejeitar CPFs com todos os dígitos iguais', () => {
    assert.equal(isValidCpf('00000000000'), false);
    assert.equal(isValidCpf('11111111111'), false);
    assert.equal(isValidCpf('99999999999'), false);
  });

  it('deve rejeitar CPFs com dígito verificador incorreto', () => {
    assert.equal(isValidCpf('52998224726'), false);
  });

  it('deve validar CNPJs válidos conhecidos', () => {
    // CNPJ matematicamente válido
    assert.equal(isValidCnpj('11222333000181'), true);
    assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  });

  it('deve rejeitar CNPJs com todos os dígitos iguais ou tamanho inválido', () => {
    assert.equal(isValidCnpj('00000000000000'), false);
    assert.equal(isValidCnpj('11111111111111'), false);
    assert.equal(isValidCnpj('123'), false);
    assert.equal(isValidCnpj(''), false);
  });

  it('deve rejeitar CNPJ com dígito verificador incorreto', () => {
    assert.equal(isValidCnpj('11222333000182'), false);
  });
});
