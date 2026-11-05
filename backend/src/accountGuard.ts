import dns from 'node:dns/promises';

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '10minutemail.com',
  'jbsze.com',
  'yopmail.com',
  'yopmail.net',
  'yopmail.fr',
  'mailinator.com',
  'mailinator2.com',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  'guerrillamailblock.com',
  'sharklasers.com',
  'getairmail.com',
  'throwawaymail.com',
  'dispostable.com',
  'trashmail.com',
  'trashmail.net',
  'fakeinbox.com',
  'nada.ltd',
  'inboxbear.com',
  'burnermail.io',
  'crazymailing.com',
  'mohmal.com',
]);

const VALID_BRAZILIAN_DDDS = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18', '19', // SP
  '21', '22', '24', // RJ
  '27', '28', // ES
  '31', '32', '33', '34', '35', '37', '38', // MG
  '41', '42', '43', '44', '45', '46', // PR
  '47', '48', '49', // SC
  '51', '53', '54', '55', // RS
  '61', // DF
  '62', '64', // GO
  '63', // TO
  '65', '66', // MT
  '67', // MS
  '68', // AC
  '69', // RO
  '71', '73', '74', '75', '77', // BA
  '79', // SE
  '81', '87', // PE
  '82', // AL
  '83', // PB
  '84', // RN
  '85', '88', // CE
  '86', '89', // PI
  '91', '93', '94', // PA
  '92', '97', // AM
  '95', // RR
  '96', // AP
  '98', '99', // MA
]);

export class AccountGuardError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AccountGuardError';
    this.status = status;
  }
}

/**
 * Valida se o email pertence a um domínio real com MX configurado e não é descartável.
 */
export async function validateRegistrationEmail(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const domain = normalized.split('@')[1];

  if (!domain || !domain.includes('.')) {
    throw new AccountGuardError('Endereço de e-mail inválido.');
  }

  // 1. Bloqueio de domínios descartáveis conhecidos
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    throw new AccountGuardError('E-mails temporários ou descartáveis não são permitidos para cadastro.');
  }

  // Ignora em testes locais
  if (normalized.endsWith('@example.com') && process.env.NODE_ENV !== 'production') {
    return;
  }

  // 2. Checagem de DNS MX (timeout 3.5s)
  try {
    const mxRecords = await Promise.race([
      dns.resolveMx(domain),
      new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), 3500)),
    ]);

    if (!mxRecords || mxRecords.length === 0) {
      throw new AccountGuardError('O domínio do e-mail informado não possui servidores de e-mail válidos.');
    }
  } catch (err: any) {
    if (err instanceof AccountGuardError) throw err;
    if (err?.code === 'ENOTFOUND' || err?.code === 'ENODATA' || err?.code === 'NXDOMAIN') {
      throw new AccountGuardError('O domínio do e-mail informado não existe ou não pode receber mensagens.');
    }
    console.warn(`[accountGuard] DNS MX bypass por erro de rede para @${domain}:`, err?.message);
  }
}

/**
 * Valida telefone brasileiro (DDD válido e celular 9XXXX-XXXX).
 */
export function validateRegistrationPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');

  if (digits.length < 10 || digits.length > 11) {
    throw new AccountGuardError('Informe um número de telefone/celular brasileiro válido com DDD (ex: 73 99999-9999).');
  }

  if (/^(\d)\1+$/.test(digits) || digits === '1234567890' || digits === '12345678901') {
    throw new AccountGuardError('Número de telefone inválido. Informe o seu WhatsApp/telefone real.');
  }

  const ddd = digits.slice(0, 2);
  if (!VALID_BRAZILIAN_DDDS.has(ddd)) {
    throw new AccountGuardError(`O DDD "${ddd}" informado no telefone não é um DDD válido no Brasil.`);
  }

  if (digits.length === 11 && digits[2] !== '9') {
    throw new AccountGuardError('Celulares brasileiros com DDD devem iniciar com o dígito 9 (ex: 73 9XXXX-XXXX).');
  }

  return digits;
}
