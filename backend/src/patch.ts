// Zod 4: `.partial()` continua aplicando `.default()` nos campos AUSENTES do corpo. Num PATCH
// isso sobrescrevia dado salvo com o valor padrão (ex.: pausar produto zerava imagem/descrição e
// voltava estoque pra 1; renomear a loja apagava a chave Pix). Mantém só o que o cliente enviou.
// Todo `.partial()` de rota PATCH tem que passar por aqui — tests/patchGuard.test.ts garante.
export function sentKeysOnly<T extends object>(data: T, body: unknown): Partial<T> {
  const sent = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(Object.entries(data).filter(([k]) => Object.hasOwn(sent, k))) as Partial<T>;
}
