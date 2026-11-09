import { config } from './config.js';
import { type GameId, inferGameFromProduct, seedProducts, seedSellers } from './data.js';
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

/** Preenche condition/rarity e game em produtos antigos que existiam antes desses campos (idempotente). */
export async function backfillProductDefaults() {
  // 1. Preenche condition e rarity em produtos antigos
  const missingCond = await Product.find({ $or: [{ condition: { $exists: false } }, { rarity: { $exists: false } }] }).lean();
  if (missingCond.length > 0) {
    const conditions = ['NM', 'NM', 'NM', 'LP', 'MP'] as const;
    const rarities = ['common', 'uncommon', 'rare', 'holo', 'ultra'] as const;
    await Promise.all(
      missingCond.map((doc, i) =>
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
    console.log(`[seed] ${missingCond.length} produto(s) atualizado(s) com condição/raridade padrão.`);
  }

  // 2. Preenche game para produtos legados que não possuíam o campo game no banco
  const missingGame = await Product.find({
    $or: [{ game: { $exists: false } }, { game: null }],
  }).lean();

  if (missingGame.length > 0) {
    const ops = missingGame.map((doc) => {
      const isAcessorio = doc.category === 'acessorio';
      const nameLower = (doc.name || '').toLowerCase();
      const isPokemonThemed =
        nameLower.includes('pokemon') ||
        nameLower.includes('pokémon') ||
        nameLower.includes('treinador avançado') ||
        nameLower.includes('escuridão absoluta') ||
        nameLower.includes('caos ascendente');
      const game: GameId = isAcessorio && !isPokemonThemed ? 'universal' : 'pokemon';
      return {
        updateOne: {
          filter: { _id: doc._id },
          update: { $set: { game } },
        },
      };
    });
    await Product.bulkWrite(ops);
    console.log(`[seed] ${missingGame.length} produto(s) atualizado(s) com campo de jogo (game) padrão.`);
  }

  // 3. Reconcilia produtos que foram salvos como 'pokemon' por engano mas pertencem a outro jogo (ex.: Lorcana, Gundam)
  await reconcileProductGames();
}

export async function reconcileProductGames() {
  const candidates = await Product.find({
    $or: [{ game: 'pokemon' }, { game: { $exists: false } }, { game: null }, { game: '' as any }],
  }).lean();

  const ops: { updateOne: { filter: { _id: unknown }; update: { $set: { game: GameId } } } }[] = [];
  for (const doc of candidates) {
    const inferred = inferGameFromProduct(doc.catalogRef, doc.setName, doc.name);
    if (inferred && inferred !== 'pokemon' && doc.game !== inferred) {
      ops.push({
        updateOne: {
          filter: { _id: doc._id },
          update: { $set: { game: inferred } },
        },
      });
      console.log(`[reconcileProductGames] Produto "${doc.name}" (${doc._id}) corrigido para game="${inferred}"`);
    }
  }

  if (ops.length > 0) {
    await Product.bulkWrite(ops);
    console.log(`[reconcileProductGames] ${ops.length} produto(s) corrigido(s) com o jogo correto.`);
  }
}
