// Gera o "BR Code" Pix (payload EMV estático, o mesmo texto por trás de um QR Pix "copia e
// cola"). É só montagem de string + um checksum — não depende de nenhum serviço externo, então
// funciona 100% offline com a própria chave Pix que o vendedor cadastrar.
// Referência: manual "BR Code" do Banco Central / Arranjo Pix.

const tlv = (id: string, value: string): string => `${id}${String(value.length).padStart(2, '0')}${value}`;

// O campo (nome/cidade do recebedor) só aceita um alfabeto bem restrito. Sanear em vez de
// rejeitar: um nome de loja com acento ou símbolo não pode quebrar a geração do QR.
function sanitizeField(value: string, maxLen: number, fallback: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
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

export function isValidPixKey(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.length >= 3 && trimmed.length <= 77;
}

export function buildPixPayload(opts: { pixKey: string; merchantName: string; merchantCity: string; amount: number; txid?: string }): string {
  const merchantName = sanitizeField(opts.merchantName, 25, 'LOJA');
  const merchantCity = sanitizeField(opts.merchantCity, 15, 'BRASIL');
  const txid = sanitizeField(opts.txid ?? '', 25, '***').replace(/ /g, '') || '***';
  const amount = opts.amount.toFixed(2);

  const merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', opts.pixKey.trim());
  const additionalData = tlv('05', txid);

  const payload =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', '11') + // Point of Initiation Method (11 = estático)
    tlv('26', merchantAccountInfo) +
    tlv('52', '0000') + // Merchant Category Code (genérico)
    tlv('53', '986') + // Transaction Currency (BRL)
    tlv('54', amount) +
    tlv('58', 'BR') +
    tlv('59', merchantName) +
    tlv('60', merchantCity) +
    tlv('62', additionalData);

  // O CRC é calculado sobre o payload inteiro já incluindo o ID+tamanho do próprio campo 63.
  const withCrcHeader = `${payload}6304`;
  return `${withCrcHeader}${crc16(withCrcHeader)}`;
}
