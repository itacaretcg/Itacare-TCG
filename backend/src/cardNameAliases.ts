/**
 * Tabela de equivalência e expansão de nomes PT ↔ EN para busca no catálogo.
 *
 * Mapeia termos comuns em português (Treinadores, Estádios, Itens e variantes regionais
 * ou de Dono/Treinador) para o nome oficial em inglês gravado no banco de dados e APIs
 * externas (pokemontcg.io, Serebii, TCGdex).
 *
 * Exemplo:
 *  - "Ordem da Chefia"       → ["Boss's Orders"]
 *  - "Maçarico"              → ["Blowtorch"]
 *  - "Torre de Interferência"→ ["Jamming Tower"]
 *  - "Spiritomb da Cíntia"   → ["Cynthia's Spiritomb"]
 *  - "Magcargo do Ethan"     → ["Ethan's Magcargo"]
 *  - "Obstagoon de Galar"    → ["Galarian Obstagoon"]
 *  - "Vulpix de Alola"       → ["Alolan Vulpix"]
 *  - "Zorua de Hisui"        → ["Hisuian Zorua"]
 */

export const DIRECT_CARD_ALIASES: Record<string, string[]> = {
  // Treinadores / Apoiadores / Itens / Estádios mais comuns
  'ordem da chefia': ['Boss\'s Orders'],
  'ordens da chefia': ['Boss\'s Orders'],
  'chefia': ['Boss\'s Orders'],
  'maçarico': ['Blowtorch'],
  'macarico': ['Blowtorch'],
  'torre de interferência': ['Jamming Tower'],
  'torre de interferencia': ['Jamming Tower'],
  'mélia': ['Briar', 'Mela'],
  'melia': ['Briar', 'Mela'],
  'amarílis': ['Amarys', 'Lisia'],
  'amarilis': ['Amarys', 'Lisia'],
  'emma': ['Penny', 'Emma'],
  'nuno': ['Arven'],
  'gênia': ['Geeta'],
  'genia': ['Geeta'],
  'crispim': ['Crispin'],
  'pipa': ['Iono'],
  'determinação da cíntia': ['Cynthia\'s Ambition'],
  'determinacao da cintia': ['Cynthia\'s Ambition'],
  'determinação de cíntia': ['Cynthia\'s Ambition'],
  'sentimento da cíntia': ['Cynthia\'s Feelings'],
  'sentimento de cíntia': ['Cynthia\'s Feelings'],
  'vitalidade da sada': ['Sada\'s Vitality'],
  'vitalidade de sada': ['Sada\'s Vitality'],
  'cenário do turo': ['Turo\'s Scenario'],
  'cenario do turo': ['Turo\'s Scenario'],
  'guia de exploração': ['Explorer\'s Guidance'],
  'guia de exploracao': ['Explorer\'s Guidance'],
  'pesquisa de professores': ['Professor\'s Research'],
  'pesquisa de professor': ['Professor\'s Research'],
  'pesquisa de professora': ['Professor\'s Research'],
  'professor nogueira': ['Professor Kukui'],
  'aspirador perdido': ['Lost Vacuum'],
  'super vara': ['Super Rod'],
  'doce raro': ['Rare Candy'],
  'ultra bola': ['Ultra Ball'],
  'bola ninho': ['Nest Ball'],
  'bola rápida': ['Quick Ball'],
  'bola rapida': ['Quick Ball'],
  'grande bola': ['Great Ball'],
  'bola pesada de hisui': ['Hisuian Heavy Ball'],
  'substituição': ['Switch'],
  'substituicao': ['Switch'],
  'corda de fuga': ['Escape Rope'],
  'carrinho de substituição': ['Switch Cart'],
  'carrinho de substituicao': ['Switch Cart'],
  'passe de batalha vip': ['Battle VIP Pass'],
  'corretor de energia': ['Energy Switch'],
  'substituição de energia': ['Energy Switch'],
  'substituicao de energia': ['Energy Switch'],
  'recuperação de energia': ['Energy Retrieval'],
  'recuperacao de energia': ['Energy Retrieval'],
  'trombeta de vidro': ['Glass Trumpet'],
  'poção': ['Potion'],
  'pocao': ['Potion'],
  'hiperpoção': ['Hyper Potion'],
  'hiperpocao': ['Hyper Potion'],
  'poção máxima': ['Max Potion'],
  'pocao maxima': ['Max Potion'],
  'fórmula brilhante': ['Sparkling Crystal'],
  'formula brilhante': ['Sparkling Crystal'],
  'tambor do despertar': ['Awakening Drum'],
  'faixa da bravura': ['Bravery Charm'],
  'faixa da coragem': ['Bravery Charm'],
  'cinto de desafio': ['Defiance Band'],
  'botas resistentes': ['Heavy-Duty Boots'],
  'banco espaçoso': ['Area Zero Underdepths'],
  'banco espacoso': ['Area Zero Underdepths'],
  'mina de galar': ['Galar Mine'],
  'estádio colapsado': ['Collapsed Stadium'],
  'estadio colapsado': ['Collapsed Stadium'],
  'corte da calamidade': ['Calamitous Wasteland'],
  'templo de sinnoh': ['Temple of Sinnoh'],
  // 30th Anniversary Classic
  'rayquaza ex classic': ['Rayquaza-EX'],
  'rayquaza classic': ['Rayquaza-EX'],
  'classic 30 anos': ['Classic Collection'],
};

// Mapa de nomes de treinadores PT → EN para cartas tipo "X do Y" ou "X da Y"
const TRAINER_NAME_MAP: Record<string, string> = {
  'cíntia': 'Cynthia',
  'cintia': 'Cynthia',
  'cynthia': 'Cynthia',
  'ethan': 'Ethan',
  'ash': 'Ash',
  'n': 'N',
  'lillie': 'Lillie',
  'lílian': 'Lillie',
  'lilian': 'Lillie',
  'marnie': 'Marnie',
  'steven': 'Steven',
  'red': 'Red',
  'blue': 'Blue',
  'green': 'Green',
  'silver': 'Silver',
  'gold': 'Ethan',
  'kieran': 'Kieran',
  'carmine': 'Carmine',
  'arven': 'Arven',
  'nuno': 'Arven',
  'penny': 'Penny',
  'emma': 'Penny',
  'iono': 'Iono',
  'pipa': 'Iono',
  'giovanni': 'Giovanni',
  'equipe rocket': 'Team Rocket',
  'rocket': 'Team Rocket',
};

/**
 * Normaliza e busca aliases para uma consulta de texto.
 * Devolve uma lista de strings candidatas que ampliam a busca (incluindo a original).
 */
export function getCardNameAliases(rawQuery: string): string[] {
  const q = rawQuery.trim();
  if (!q || q.length < 2) return [];

  const lower = q.toLowerCase();
  const aliases = new Set<string>();

  // 1. Match direto de dicionário
  if (DIRECT_CARD_ALIASES[lower]) {
    for (const a of DIRECT_CARD_ALIASES[lower]) {
      aliases.add(a);
    }
  }

  // 2. Formas Regionais:
  // "X de Galar" → "Galarian X"
  const galarMatch = q.match(/^(.+?)\s+de\s+galar$/i);
  if (galarMatch && galarMatch[1]) {
    const pkm = galarMatch[1].trim();
    aliases.add(`Galarian ${pkm}`);
  }

  // "X de Alola" → "Alolan X"
  const alolaMatch = q.match(/^(.+?)\s+de\s+alola$/i);
  if (alolaMatch && alolaMatch[1]) {
    const pkm = alolaMatch[1].trim();
    aliases.add(`Alolan ${pkm}`);
  }

  // "X de Hisui" → "Hisuian X"
  const hisuiMatch = q.match(/^(.+?)\s+de\s+hisui$/i);
  if (hisuiMatch && hisuiMatch[1]) {
    const pkm = hisuiMatch[1].trim();
    aliases.add(`Hisuian ${pkm}`);
  }

  // "X de Paldea" → "Paldean X"
  const paldeaMatch = q.match(/^(.+?)\s+de\s+paldea$/i);
  if (paldeaMatch && paldeaMatch[1]) {
    const pkm = paldeaMatch[1].trim();
    aliases.add(`Paldean ${pkm}`);
  }

  // 3. Pokémon de Treinador:
  // "X da Cíntia" → "Cynthia's X"
  // "X do Ethan"  → "Ethan's X"
  const trainerMatch = q.match(/^(.+?)\s+d[ao]\s+([a-zA-ZÀ-ÿ\s]+)$/i);
  if (trainerMatch && trainerMatch[1] && trainerMatch[2]) {
    const pkm = trainerMatch[1].trim();
    const trainerRaw = trainerMatch[2].trim().toLowerCase();
    const trainerEn = TRAINER_NAME_MAP[trainerRaw] || (trainerRaw.charAt(0).toUpperCase() + trainerRaw.slice(1));
    if (trainerEn) {
      aliases.add(`${trainerEn}'s ${pkm}`);
      aliases.add(`${pkm}`); // Fallback para o nome do Pokémon puro
    }
  }

  return Array.from(aliases);
}
