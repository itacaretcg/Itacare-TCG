import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferDeckSection,
  normalizeBasicEnergyName,
  parseDeckTextList,
  parseMypDeckHtml,
  parseMypDeckUrl,
} from '../src/deckParser.js';

test('normalizeBasicEnergyName aceita todas as variacoes PT-BR e EN', () => {
  assert.deepEqual(normalizeBasicEnergyName('Basic {P} Energy'), { name: 'Energia Psíquica', isBasicEnergy: true });
  assert.deepEqual(normalizeBasicEnergyName('Energia Psíquica Básica'), { name: 'Energia Psíquica', isBasicEnergy: true });
  assert.deepEqual(normalizeBasicEnergyName('Energia Básica Planta'), { name: 'Energia de Grama', isBasicEnergy: true });
  assert.deepEqual(normalizeBasicEnergyName('Energia Planta Básica'), { name: 'Energia de Grama', isBasicEnergy: true });
  assert.deepEqual(normalizeBasicEnergyName('Energia Escuridão Básica'), { name: 'Energia de Escuridão', isBasicEnergy: true });
  assert.deepEqual(normalizeBasicEnergyName('Basic {D} Energy'), { name: 'Energia de Escuridão', isBasicEnergy: true });
  assert.equal(normalizeBasicEnergyName('Energia da Equipe Rocket').isBasicEnergy, false);
});

test('inferDeckSection corrige bug do MYP que joga cartas novas em Energia Basica', () => {
  assert.equal(inferDeckSection('Spidops da Equipe Rocket', 'energy'), 'pokemon');
  assert.equal(inferDeckSection('Hipnotizador da Equipe Rocket', 'energy'), 'trainer');
  assert.equal(inferDeckSection('Energia da Equipe Rocket', 'energy'), 'energy');
  assert.equal(inferDeckSection('Substituição de Energia', 'pokemon'), 'trainer');
});

test('parseDeckTextList aceita formato PTCGL completo (60 cartas) com headers e codigos', () => {
  const ptcgl = `
Pokémon: 19
3 Team Rocket's Mewtwo ex DRI 81
3 Team Rocket's Tarountula ASC 018 - TODAS Reverse Foil (padrão "R")
2 Team Rocket's Spidops DRI 20
3 Team Rocket's Grimer DRI 123
2 Team Rocket's Muk DRI 124
1 Team Rocket's Ekans DRI 112
1 Team Rocket's Arbok DRI 113
1 Team Rocket's Articuno DRI 51
1 Team Rocket's Mimikyu DRI 87
2 Team Rocket's Chingling DRI 85

Trainer: 28
4 Team Rocket's Transceiver DRI 178
3 Team Rocket's Giovanni DRI 174
2 Team Rocket's Ariana DRI 171
2 Team Rocket's Petrel DRI 176
2 Team Rocket's Proton DRI 177
1 Team Rocket's Archer DRI 170
2 Team Rocket's Factory DRI 173
1 Team Rocket's Hypnotizer ASC 206
3 Night Stretcher SFA 61
2 Energy Switch SVI 173
2 Ultra Ball SVI 196
1 Scramble Switch SSP 186 (ACE SPEC)
1 Lillie's Determination MEG 119
1 Urbain ASC 214
1 Poké Pad ASC 198

Energy: 13
4 Team Rocket's Energy DRI 182
4 Basic {P} Energy SVE 5
3 Basic {G} Energy SVE 1
2 Basic {D} Energy SVE 7
  `;

  const res = parseDeckTextList(ptcgl);
  assert.equal(res.totalCards, 60);
  assert.equal(res.warnings.length, 0);
  const mewtwo = res.items.find((i) => i.name === "Team Rocket's Mewtwo ex");
  assert.ok(mewtwo);
  assert.equal(mewtwo.qty, 3);
  assert.equal(mewtwo.setCode, 'DRI');
  assert.equal(mewtwo.cardNumber, '81');
  assert.equal(mewtwo.isCover, true);

  const tarountula = res.items.find((i) => i.name === "Team Rocket's Tarountula");
  assert.ok(tarountula);
  assert.match(tarountula.finish, /Reverse Foil/i);

  const scramble = res.items.find((i) => i.name === 'Scramble Switch');
  assert.ok(scramble);
  assert.match(scramble.finish, /ACE SPEC/i);

  const psychic = res.items.find((i) => i.name === 'Energia Psíquica');
  assert.ok(psychic);
  assert.equal(psychic.qty, 4);
  assert.equal(psychic.section, 'energy');
});

test('parseDeckTextList aceita formato MYP PT-BR puro sem cabecalhos', () => {
  const mypPt = `
3 Mewtwo ex da Equipe Rocket
2 Spidops da Equipe Rocket
4 Transmissor da Equipe Rocket
3 Maca Noturna
4 Energia Psíquica Básica
3 Energia Planta Básica
2 Energia Escuridão Básica
  `;
  const res = parseDeckTextList(mypPt);
  assert.equal(res.totalCards, 21);
  assert.equal(res.items.find((i) => i.name === 'Mewtwo ex da Equipe Rocket')?.section, 'pokemon');
  assert.equal(res.items.find((i) => i.name === 'Transmissor da Equipe Rocket')?.section, 'trainer');
  assert.equal(res.items.find((i) => i.name === 'Maca Noturna')?.section, 'trainer');
  assert.equal(res.items.find((i) => i.name === 'Energia Psíquica')?.section, 'energy');
  assert.equal(res.items.find((i) => i.name === 'Energia de Grama')?.section, 'energy');
  assert.equal(res.items.find((i) => i.name === 'Energia de Escuridão')?.section, 'energy');
});

test('parseMypDeckUrl aplica anti-SSRF estrito', () => {
  assert.equal(
    parseMypDeckUrl('https://mypcards.com/outros/produto/509288/deck-equipe-rocket-mewtwo-ex'),
    'https://mypcards.com/outros/produto/509288/deck-equipe-rocket-mewtwo-ex',
  );
  assert.equal(
    parseMypDeckUrl('www.mypcards.com/outros/produto/509288/deck-equipe-rocket-mewtwo-ex?foo=1'),
    'https://mypcards.com/outros/produto/509288/deck-equipe-rocket-mewtwo-ex',
  );
  assert.equal(parseMypDeckUrl('https://mypcards.com.evil.com/outros/produto/509288/x'), null);
  assert.equal(parseMypDeckUrl('http://127.0.0.1:8080/outros/produto/509288/x'), null);
  assert.equal(parseMypDeckUrl('https://mypcards.com/pokemon/produto/123/carta-avulsa'), null);
});

test('parseMypDeckHtml extrai cartas, capa, preco e corrige bug de Energia Basica do MYP', () => {
  const sampleHtml = `
    <meta property="og:image" content="https://img.mypcards.com/img/2/2264/pokemon_dri_081_182/pokemon_dri_081_182_pt.jpg">
    <h1 id="nome">Deck Equipe Rocket - Mewtwo ex</h1>
    <div class="share-social" data-share='{"text":"Encontrei Deck por R$100,00 no MYP!"}'></div>
    <dd class="article-editor">Deck completo 60 cartas + deckbox</dd>
    <div class="deck-lista">
      <div class="grude">
        <label>Básico <i>(3 cards)</i></label>
        <a href="/pokemon/produto/275697/mewtwo" class="deck-card-link-1"
           data-imgproduto="https://img.mypcards.com/img/2/2264/pokemon_dri_081_182/pokemon_dri_081_182_pt_thumb.jpg"
           data-preco-menor="3,00" data-preco-mediana="9,00">
          <span class="qtd-card">3</span>
          <span class="descricao-card">Mewtwo ex da Equipe Rocket DRI (81/182)</span>
        </a>
      </div>
      <div class="grude">
        <label>Energia Básica <i>(7 cards)</i></label>
        <a href="/pokemon/produto/1/energia" class="deck-card-link-1"
           data-imgproduto="https://img.mypcards.com/img/2/1/pokemon_sv_energy_9/pokemon_sv_energy_9_pt_thumb.jpg"
           data-preco-menor="0,05" data-preco-mediana="0,10">
          <span class="qtd-card">4</span>
          <span class="descricao-card">Energia Psíquica SV_Energy (13)</span>
        </a>
        <a href="/pokemon/produto/2/spidops" class="deck-card-link-1"
           data-imgproduto="https://img.mypcards.com/img/2/2/pokemon_asc_019_217/pokemon_asc_019_217_pt_thumb.jpg"
           data-preco-menor="0,10" data-preco-mediana="0,50">
          <span class="qtd-card">2</span>
          <span class="descricao-card">Spidops da Equipe Rocket ASC (19/217)</span>
        </a>
        <a href="/pokemon/produto/3/hipnotizador" class="deck-card-link-1"
           data-imgproduto="https://img.mypcards.com/img/2/3/pokemon_asc_206_217/pokemon_asc_206_217_pt_thumb.jpg"
           data-preco-menor="0,10" data-preco-mediana="0,50">
          <span class="qtd-card">1</span>
          <span class="descricao-card">Hipnotizador da Equipe Rocket ASC (206/217)</span>
        </a>
      </div>
    </div>
  `;

  const res = parseMypDeckHtml(sampleHtml, 'https://mypcards.com/outros/produto/509288/deck-equipe-rocket-mewtwo-ex');
  assert.equal(res.name, 'Deck Equipe Rocket - Mewtwo ex');
  assert.equal(res.description, 'Deck completo 60 cartas + deckbox');
  assert.equal(res.suggestedPrice, 100);
  assert.equal(res.totalCards, 10);

  const mewtwo = res.items.find((i) => i.name === 'Mewtwo ex da Equipe Rocket');
  assert.ok(mewtwo);
  assert.equal(mewtwo.isCover, true);
  assert.equal(mewtwo.imageUrl, 'https://img.mypcards.com/img/2/2264/pokemon_dri_081_182/pokemon_dri_081_182_pt.jpg');

  // Bug do MYP corrigido automaticamente!
  assert.equal(res.items.find((i) => i.name === 'Energia Psíquica')?.section, 'energy');
  assert.equal(res.items.find((i) => i.name === 'Spidops da Equipe Rocket')?.section, 'pokemon');
  assert.equal(res.items.find((i) => i.name === 'Hipnotizador da Equipe Rocket')?.section, 'trainer');
});
