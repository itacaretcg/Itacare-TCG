import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT = 'ItacareTCG/1.0 (contato: itacaretcg@gmail.com)';

type ExtendedItem = { name: string; value: string };
type TcgProduct = {
  productId: number;
  name: string;
  cleanName: string;
  imageUrl: string;
  categoryId: number;
  groupId: number;
  url: string;
  extendedData?: ExtendedItem[];
};

type CatalogCard = {
  id: string;
  name: string;
  set: string;
  setCode?: string;
  number: string;
  rarity: string;
  artist?: string;
  imageUrl: string;
  imageLarge: string;
  game: string;
  sourceUrl?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function syncGameCatalog(categoryId: number, gameSlug: string, outFile: string) {
  console.log(`Starting sync for ${gameSlug} (category ${categoryId})...`);
  const groupsRes = await fetchJson<{ results: Array<{ groupId: number; name: string; abbreviation?: string }> }>(
    `https://tcgcsv.com/tcgplayer/${categoryId}/groups`
  );
  const groups = groupsRes.results;
  console.log(`Found ${groups.length} groups for ${gameSlug}`);

  const allCards: CatalogCard[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    try {
      const prodRes = await fetchJson<{ results: TcgProduct[] }>(
        `https://tcgcsv.com/tcgplayer/${categoryId}/${group.groupId}/products`
      );
      for (const p of prodRes.results || []) {
        const ext = p.extendedData || [];
        const numEntry = ext.find((e) => e.name === 'Number');
        const rarityEntry = ext.find((e) => e.name === 'Rarity');
        const number = numEntry?.value || '';

        // Se não tem número e o nome parece booster/box/deck, pula
        const isSealed = !number && /booster|box|display|case|pack|deck|tin|sleeve|binder|portfolio/i.test(p.name);
        if (isSealed) continue;

        const cardId = `tcg:${p.productId}`;
        if (seenIds.has(cardId)) continue;
        seenIds.add(cardId);

        const img = p.imageUrl || '';
        const imgLarge = img.replace(/_200w\.jpg$/i, '_400w.jpg');

        allCards.push({
          id: cardId,
          name: p.name,
          set: group.name,
          setCode: group.abbreviation,
          number: number || (p.cleanName.match(/(\d+)/)?.[1] ?? ''),
          rarity: rarityEntry?.value || '',
          imageUrl: img,
          imageLarge: imgLarge,
          game: gameSlug,
          sourceUrl: p.url,
        });
      }
      process.stdout.write(`\r[${i + 1}/${groups.length}] Groups processed. Cards: ${allCards.length}`);
      await sleep(80);
    } catch (err: any) {
      console.warn(`\nError fetching group ${group.name} (${group.groupId}):`, err.message);
    }
  }

  console.log(`\nFinished ${gameSlug}: ${allCards.length} cards collected. Writing to ${outFile}...`);
  fs.writeFileSync(outFile, JSON.stringify(allCards, null, 2), 'utf8');
  console.log(`Wrote ${outFile} successfully!`);
}

async function run() {
  const dataDir = path.resolve(process.cwd(), 'src/catalogs');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  await syncGameCatalog(68, 'onepiece', path.join(dataDir, 'onepieceCards.json'));
  await syncGameCatalog(80, 'dbsfusion', path.join(dataDir, 'dbsfusionCards.json'));
  await syncGameCatalog(27, 'dbsmasters', path.join(dataDir, 'dbsmastersCards.json'));
  await syncGameCatalog(86, 'gundam', path.join(dataDir, 'gundamCards.json'));
}

if (process.argv[1]?.endsWith('sync-tcg-catalogs.ts')) {
  run().catch(console.error);
}
