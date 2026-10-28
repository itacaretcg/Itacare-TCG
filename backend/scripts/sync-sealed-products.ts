// Baixa o catálogo de produtos lacrados de Pokémon (boosters, boxes, acessórios) do espelho
// gratuito da TCGplayer em tcgcsv.com e indexa no Mongo pra busca instantânea no anúncio do
// vendedor (ver sealedCatalog.ts). Sem isso, teríamos que varrer ~250 coleções inteiras a cada
// busca — lento e capaz de levar um bloqueio de IP.
// Uso: npm run sync-sealed-products -w backend
// Repetir de tempos em tempos (a cada lançamento de coleção nova é o bastante — tcgcsv.com
// só atualiza os dados dele 1x/dia mesmo).
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { SealedProduct } from '../src/models.js';

const USER_AGENT = 'ItacareTCG/1.0 (contato: itacaretcg@gmail.com)';
const POKEMON_CATEGORY_ID = 3;
const SLEEP_MS = 120;

type TcgcsvGroup = { groupId: number; name: string };
type TcgcsvExtendedDataEntry = { name: string };
type TcgcsvProduct = {
  productId: number;
  name: string;
  imageUrl: string;
  url: string;
  extendedData?: TcgcsvExtendedDataEntry[];
};
type TcgcsvEnvelope<T> = { success: boolean; results: T[] };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

// Cartas avulsas sempre trazem "Number" (número na coleção) no extendedData; produto lacrado,
// não — é a distinção que os próprios dados da TCGplayer sugerem (não há um campo "é lacrado").
// "Code Card - ..." entra nesse mesmo balaio (não tem "Number" nem é fisicamente entregável) —
// é um código de resgate digital, não dá pra anunciar/vender igual um produto real.
const isSealedProduct = (p: TcgcsvProduct) =>
  !(p.extendedData ?? []).some((f) => f.name === 'Number') && !/^code card\b/i.test(p.name);

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('Conectado ao Mongo. Buscando coleções de Pokémon na TCGplayer...');

  const groupsRes = await getJson<TcgcsvEnvelope<TcgcsvGroup>>(`https://tcgcsv.com/tcgplayer/${POKEMON_CATEGORY_ID}/groups`);
  const groups = groupsRes.results;
  console.log(`${groups.length} coleções encontradas. Baixando produtos de cada uma...`);

  let upserts = 0;
  let scanned = 0;
  for (const [i, group] of groups.entries()) {
    await sleep(SLEEP_MS);
    let products: TcgcsvProduct[];
    try {
      const productsRes = await getJson<TcgcsvEnvelope<TcgcsvProduct>>(
        `https://tcgcsv.com/tcgplayer/${POKEMON_CATEGORY_ID}/${group.groupId}/products`,
      );
      products = productsRes.results;
    } catch (err) {
      // Coleção sem produtos cadastrados devolve 404 — não é erro, é só pular.
      console.warn(`  [${i + 1}/${groups.length}] ${group.name}: ${(err as Error).message}`);
      continue;
    }

    const sealed = products.filter(isSealedProduct);
    scanned += products.length;
    for (const p of sealed) {
      await SealedProduct.updateOne(
        { tcgplayerId: p.productId },
        {
          $set: {
            name: p.name,
            setName: group.name,
            imageUrl: p.imageUrl,
            imageZoomUrl: p.imageUrl.replace('_200w.jpg', '_in_1000x1000.jpg'),
            sourceUrl: p.url,
          },
        },
        { upsert: true },
      );
      upserts += 1;
    }
    console.log(`  [${i + 1}/${groups.length}] ${group.name}: ${sealed.length} produto(s) lacrado(s)`);
  }

  console.log(`\nPronto. ${upserts} produtos lacrados indexados (de ${scanned} itens escaneados em ${groups.length} coleções).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Falha na sincronização:', err.message ?? err);
  process.exit(1);
});
