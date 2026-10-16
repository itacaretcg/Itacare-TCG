import { config } from './config.js';
import { seedProducts, seedSellers } from './data.js';
import { Product, Seller } from './models.js';

// Dados de demonstração (vendedores @exemplo.com, cartas fictícias) — só fazem sentido em
// desenvolvimento. Em produção, um banco vazio deve ficar vazio até o admin ou os vendedores
// reais cadastrarem algo.
export async function seedIfEmpty() {
  if (config.isProd) return;
  if ((await Seller.estimatedDocumentCount()) > 0) return;
  const sellers = await Seller.insertMany(seedSellers);
  const now = Date.now();
  await Product.insertMany(
    seedProducts.map(({ seller, status, ...p }, i) => ({
      ...p,
      seller: sellers[seller]!._id,
      status: status ?? 'ativo',
      stock: 5,
      // espaça as datas para "Últimas Ofertas" ter uma ordem estável
      createdAt: new Date(now - i * 86_400_000),
    })),
  );
  console.log('[seed] Banco populado com vendedores e produtos de exemplo.');
}

/** Preenche condition/rarity em produtos antigos que existiam antes desses campos (idempotente). */
export async function backfillProductDefaults() {
  // .lean() lê o documento bruto do Mongo, sem os defaults do schema aplicados em memória
  // (com um doc "hidratado" normal, `condition`/`rarity` nunca pareceriam undefined).
  const missing = await Product.find({ $or: [{ condition: { $exists: false } }, { rarity: { $exists: false } }] }).lean();
  if (missing.length === 0) return;
  const conditions = ['NM', 'NM', 'NM', 'LP', 'MP'] as const;
  const rarities = ['common', 'uncommon', 'rare', 'holo', 'ultra'] as const;
  await Promise.all(
    missing.map((doc, i) =>
      Product.updateOne(
        { _id: doc._id },
        {
          $set: {
            condition: doc.condition ?? conditions[i % conditions.length],
            rarity: doc.rarity ?? rarities[i % rarities.length],
          },
        },
      ),
    ),
  );
  console.log(`[seed] ${missing.length} produto(s) atualizado(s) com condição/raridade padrão.`);
}
