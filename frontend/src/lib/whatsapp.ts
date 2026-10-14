/** Número de telefone (com ou sem formatação/DDI) → link wa.me. BR: adiciona o 55 se faltar. */
export function waLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  const withCountry = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${withCountry}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
