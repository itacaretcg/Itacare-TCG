import 'dotenv/config';
import { searchTcgCards, resolveTcgCardById } from '../src/tcg/registry.js';

interface TestCase {
  game: string;
  query: string;
  description: string;
  verify: (results: any[]) => boolean;
}

const testCases: TestCase[] = [
  // 1. One Piece
  {
    game: 'onepiece',
    query: 'Cavendish',
    description: 'One Piece - Name "Cavendish" should find multiple editions including Royal Blood (OP10-045)',
    verify: (res) => res.length >= 10 && res.some((c) => c.number?.toLowerCase().includes('op10-045')),
  },
  {
    game: 'onepiece',
    query: 'OP10-045',
    description: 'One Piece - Code "OP10-045" should return Cavendish (including Parallel Art)',
    verify: (res) => res.length >= 2 && res.some((c) => c.name.toLowerCase().includes('cavendish')),
  },
  {
    game: 'onepiece',
    query: 'SP OP10-045',
    description: 'One Piece - Code with SP prefix "SP OP10-045" should find Cavendish',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('cavendish')),
  },
  {
    game: 'onepiece',
    query: 'Luffy',
    description: 'One Piece - Name "Luffy" should find Monkey.D.Luffy cards',
    verify: (res) => res.length >= 10 && res.some((c) => c.name.toLowerCase().includes('luffy')),
  },

  // 2. Dragon Ball Super Fusion World
  {
    game: 'dbsfusion',
    query: 'FB04-129',
    description: 'DBS Fusion - Code "FB04-129" should return Son Goku (Ultra Limit)',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('goku') && c.number?.includes('FB04-129')),
  },
  {
    game: 'dbsfusion',
    query: 'goku 129',
    description: 'DBS Fusion - Multi-term "goku 129" should return Son Goku FB04-129',
    verify: (res) => res.length >= 1 && res.some((c) => c.number?.includes('FB04-129')),
  },
  {
    game: 'dbsfusion',
    query: 'Son Goku',
    description: 'DBS Fusion - Name "Son Goku" should return list of Goku cards',
    verify: (res) => res.length >= 20 && res.some((c) => c.name.toLowerCase().includes('goku')),
  },

  // 3. Dragon Ball Super Masters
  {
    game: 'dbsmasters',
    query: 'BT7-001',
    description: 'DBS Masters - Code "BT7-001" should return card',
    verify: (res) => res.length >= 1 && res.some((c) => c.number?.toLowerCase().includes('bt7-001')),
  },

  // 4. Gundam
  {
    game: 'gundam',
    query: 'ST01-001',
    description: 'Gundam - Code "ST01-001" should return Gundam unit',
    verify: (res) => res.length >= 1 && res.some((c) => c.number?.toLowerCase().includes('st01-001')),
  },

  // 5. Yu-Gi-Oh!
  {
    game: 'yugioh',
    query: 'Dark Magician',
    description: 'Yu-Gi-Oh! - Name "Dark Magician"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('dark magician')),
  },
  {
    game: 'yugioh',
    query: 'LOB-005',
    description: 'Yu-Gi-Oh! - Set Code "LOB-005" should return Dark Magician (Legend of Blue Eyes)',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('dark magician')),
  },

  // 6. Digimon
  {
    game: 'digimon',
    query: 'Agumon',
    description: 'Digimon - Name "Agumon"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('agumon')),
  },
  {
    game: 'digimon',
    query: 'BT1-010',
    description: 'Digimon - Code "BT1-010" should return Agumon',
    verify: (res) => res.length >= 1 && res.some((c) => c.number?.toLowerCase().includes('bt1-010')),
  },

  // 7. Lorcana
  {
    game: 'lorcana',
    query: 'Elsa',
    description: 'Lorcana - Name "Elsa"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('elsa')),
  },

  // 8. Magic: The Gathering
  {
    game: 'magic',
    query: 'Black Lotus',
    description: 'Magic - Name "Black Lotus"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('black lotus')),
  },

  // 9. Pokémon
  {
    game: 'pokemon',
    query: 'Pikachu',
    description: 'Pokemon - Name "Pikachu"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('pikachu')),
  },
  {
    game: 'pokemon',
    query: '025/165',
    description: 'Pokemon - Number "025/165"',
    verify: (res) => res.length >= 1 && res.some((c) => c.name.toLowerCase().includes('pikachu')),
  },
];

async function runAudit() {
  console.log('====================================================');
  console.log('   AUDITORIA GERAL DE BUSCA DE CARTAS EM TODOS OS TCGS');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  for (const t of testCases) {
    const t0 = Date.now();
    try {
      const results = await searchTcgCards(t.game, t.query);
      const ok = t.verify(results);
      const elapsed = Date.now() - t0;
      if (ok) {
        passed++;
        console.log(`[PASS] [${t.game.toUpperCase()}] "${t.query}" -> ${results.length} resultados (${elapsed}ms)`);
        console.log(`       Top 1: ${results[0]?.name} (#${results[0]?.number}) - ${results[0]?.set}`);
      } else {
        failed++;
        console.error(`[FAIL] [${t.game.toUpperCase()}] "${t.query}" -> Falhou na verificação! Resultados: ${results.length}`);
        if (results.length > 0) {
          console.error(`       Primeiro: ${results[0]?.name} (#${results[0]?.number})`);
        }
      }
    } catch (err: any) {
      failed++;
      console.error(`[ERROR] [${t.game.toUpperCase()}] "${t.query}":`, err.message);
    }
  }

  console.log('\n====================================================');
  console.log(`RESULTADO FINAL: ${passed} PASSOU | ${failed} FALHOU`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runAudit().catch((err) => {
  console.error('Audit crashed:', err);
  process.exit(1);
});

