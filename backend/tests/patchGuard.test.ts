// Guarda contra o incidente de nov/2026: o Zod 4 passou a aplicar `.default()` mesmo em
// `.partial()`, e todo PATCH parcial gravou valor padrão por cima de dado real por um mês
// (10 cartas sem foto, risco de apagar chave Pix). tsc e testes unitários não pegaram.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import mongoose from 'mongoose';
import { sentKeysOnly } from '../src/patch.js';
import { Product } from '../src/models.js';

// PATCH_GUARD_SRC: só pra provar que o teste pega o bug (apontando pra uma cópia do código antigo).
const SRC = process.env.PATCH_GUARD_SRC ?? join(import.meta.dirname, '..', 'src');

describe('PATCH parcial nunca sobrescreve dado com valor padrão', () => {
  it('o Zod instalado aplica default no .partial() (a armadilha existe) e sentKeysOnly remove', () => {
    const schema = z.object({ imageUrl: z.string().default(''), stock: z.number().default(1), status: z.string() });
    const body = { status: 'inativo' };
    const parsed = schema.partial().parse(body);
    // Se um dia o Zod parar de fazer isso, ótimo — mas sentKeysOnly continua obrigatório.
    assert.deepEqual(sentKeysOnly(parsed, body), { status: 'inativo' });
  });

  it('toda rota que valida req.body com .partial() passa o resultado por sentKeysOnly', () => {
    const offenders: string[] = [];
    for (const file of readdirSync(SRC).filter((f) => f.endsWith('.ts'))) {
      const lines = readFileSync(join(SRC, file), 'utf8').split('\n');
      const code = (l: string) => l.replace(/\/\/.*$/, '');
      // Variáveis declaradas como `X = algo.partial(...)`.
      const partialVars = new Set(
        lines.map((l) => code(l).match(/(?:const|let)\s+(\w+)\s*=.*\.partial\(/)?.[1]).filter((v): v is string => !!v),
      );
      lines.forEach((raw, i) => {
        const l = code(raw);
        const m = l.match(/([\w.()]+)\.safeParse\(\s*req\.body/);
        if (!m) return;
        const usesPartial = m[1]!.includes('.partial(') || partialVars.has(m[1]!);
        if (!usesPartial) return;
        const handler = lines.slice(i, i + 25).join('\n');
        if (!handler.includes('sentKeysOnly(')) offenders.push(`${file}:${i + 1}  ${raw.trim()}`);
      });
    }
    assert.deepEqual(
      offenders,
      [],
      `PATCH com .partial() sem sentKeysOnly (Zod 4 grava os defaults por cima do que está salvo):\n${offenders.join('\n')}`,
    );
  });
});

describe('Trava do modelo: carta avulsa não perde a foto numa edição', () => {
  const base = { _id: new mongoose.Types.ObjectId(), name: 'Dedenne', price: 5, category: 'single', type: 'fairy', seller: new mongoose.Types.ObjectId(), imageUrl: 'https://x/a.jpg' };

  it('apagar a foto de uma carta avulsa existente é barrado', async () => {
    const doc = Product.hydrate(base);
    doc.imageUrl = '';
    await assert.rejects(doc.validate(), /não pode ficar sem foto/);
  });

  it('trocar a foto continua liberado', async () => {
    const doc = Product.hydrate(base);
    doc.imageUrl = 'https://x/b.jpg';
    await doc.validate();
  });

  it('editar outro campo de carta que já estava sem foto continua liberado (pra conseguir corrigir)', async () => {
    const doc = Product.hydrate({ ...base, imageUrl: '' });
    doc.stock = 3;
    await doc.validate();
  });

  it('produto lacrado pode ficar sem foto', async () => {
    const doc = Product.hydrate({ ...base, category: 'booster' });
    doc.imageUrl = '';
    await doc.validate();
  });
});
