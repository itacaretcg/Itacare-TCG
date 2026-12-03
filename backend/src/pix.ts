// Gera o "BR Code" Pix (payload EMV estático, o mesmo texto por trás de um QR Pix "copia e
// cola"). É só montagem de string + um checksum — não depende de nenhum serviço externo, então
// funciona 100% offline com a própria chave Pix que o vendedor cadastrar.
// Referência: manual "BR Code" do Banco Central / Arranjo Pix.

import { isValidCnpj, isValidCpf, onlyDigits } from './cpf.js';
import type { PixKeyType } from './data.js';

const tlv = (id: string, value: string): string => `${id}${String(value.length).padStart(2, '0')}${value}`;

// O campo (nome/cidade do recebedor) só aceita um alfabeto bem restrito. Sanear em vez de
// rejeitar: um nome de loja com acento ou símbolo não pode quebrar a geração do QR.
function sanitizeField(value: string, maxLen: number, fallback: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

// CRC16-CCITT (poly 0x1021, init 0xFFFF, sem XOR final, MSB-first) — exatamente o algoritmo
// exigido pelo campo 63 do BR Code.
function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Converte a chave Pix para o formato exato exigido pelo diretório DICT / BR Code do Banco Central:
 * - telefone: E.164 com DDI (+5573999998888); sem isso, apps de banco recusam o QR/copia-e-cola;
 * - CPF/CNPJ: somente dígitos (sem pontos, barra ou traço);
 * - e-mail / aleatória: sem espaços e em minúsculas.
 */
export function normalizePixKey(rawKey: string, type?: PixKeyType): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';

  if (type === 'phone') {
    if (trimmed.startsWith('+')) {
      const digits = onlyDigits(trimmed);
      return digits ? `+${digits}` : trimmed;
    }
    let digits = onlyDigits(trimmed);
    // Remove o '0' de operadora/tronco caso alguém digite 073999998888.
    if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
      digits = digits.slice(1);
    }
    if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return `+${digits}`;
    return digits ? `+${digits}` : trimmed;
  }

  if (type === 'cpf' || type === 'cnpj') return onlyDigits(trimmed);
  if (type === 'email' || type === 'random') return trimmed.toLowerCase();

  // Chamadas sem tipo explícito: limpa apenas máscaras inequívocas para não confundir CPF com telefone.
  if (/^\(\d{2}\)\s*\d{4,5}-?\d{4}$/.test(trimmed)) return `+55${onlyDigits(trimmed)}`;
  if (/^\+[\d\s()-]+$/.test(trimmed)) return `+${onlyDigits(trimmed)}`;
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed)) return onlyDigits(trimmed);
  if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(trimmed)) return onlyDigits(trimmed);
  return trimmed;
}

export function isValidPixKey(key: string, type?: PixKeyType): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (!type) return trimmed.length >= 3 && trimmed.length <= 77;

  switch (type) {
    case 'cpf':
      return isValidCpf(trimmed);
    case 'cnpj':
      return isValidCnpj(trimmed);
    case 'email':
      return trimmed.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    case 'phone': {
      const normalized = normalizePixKey(trimmed, 'phone');
      return normalized.startsWith('+55')
        ? /^\+55[1-9]\d{9,10}$/.test(normalized)
        : /^\+\d{10,15}$/.test(normalized);
    }
    case 'random':
      return trimmed.length >= 3 && trimmed.length <= 77;
  }
}

export function pixKeyValidationMessage(type?: PixKeyType): string {
  switch (type) {
    case 'phone':
      return 'Telefone Pix inválido — informe DDD + número (ex.: (73) 99999-8888).';
    case 'cpf':
      return 'CPF Pix inválido.';
    case 'cnpj':
      return 'CNPJ Pix inválido.';
    case 'email':
      return 'E-mail Pix inválido.';
    default:
      return 'Chave Pix inválida.';
  }
}

export function buildPixPayload(opts: {
  pixKey: string;
  pixKeyType?: PixKeyType;
  merchantName: string;
  merchantCity: string;
  amount: number;
  txid?: string;
}): string {
  const pixKey = normalizePixKey(opts.pixKey, opts.pixKeyType);
  const merchantName = sanitizeField(opts.merchantName, 25, 'LOJA');
  const merchantCity = sanitizeField(opts.merchantCity, 15, 'BRASIL');
  const txid = sanitizeField(opts.txid ?? '', 25, '***').replace(/ /g, '') || '***';

  const merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', pixKey);
  const additionalData = tlv('05', txid);

  const payload =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', '11') + // Point of Initiation Method (11 = estático)
    tlv('26', merchantAccountInfo) +
    tlv('52', '0000') + // Merchant Category Code (genérico)
    tlv('53', '986') + // Transaction Currency (BRL)
    (opts.amount > 0 ? tlv('54', opts.amount.toFixed(2)) : '') +
    tlv('58', 'BR') +
    tlv('59', merchantName) +
    tlv('60', merchantCity) +
    tlv('62', additionalData);

  // O CRC é calculado sobre o payload inteiro já incluindo o ID+tamanho do próprio campo 63.
  const withCrcHeader = `${payload}6304`;
  return `${withCrcHeader}${crc16(withCrcHeader)}`;
}
