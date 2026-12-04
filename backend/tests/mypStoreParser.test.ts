import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSellerGames,
  hasSellerProfileHeader,
  parseMypStorePage,
  parseMypUsername,
} from '../src/mypStoreParser.js';

describe('parseMypUsername (anti-SSRF e normalização)', () => {
  it('aceita username puro, @username e URLs oficiais do mypcards.com', () => {
    assert.equal(parseMypUsername('Wallax'), 'wallax');
    assert.equal(parseMypUsername('  @Wallax  '), 'wallax');
    assert.equal(parseMypUsername('https://mypcards.com/Wallax'), 'wallax');
    assert.equal(parseMypUsername('https://www.mypcards.com/Wallax/pokemon?page=2'), 'wallax');
    assert.equal(parseMypUsername('mypcards.com/Loja_Top-1/onepiece'), 'loja_top-1');
  });

  it('rejeita domínios externos, IPs, path traversal e segmentos reservados', () => {
    assert.equal(parseMypUsername('https://evil.com/Wallax'), null);
    assert.equal(parseMypUsername('http://127.0.0.1/Wallax'), null);
    assert.equal(parseMypUsername('https://mypcards.com.evil.com/Wallax'), null);
    assert.equal(parseMypUsername('http://[::1]/Wallax'), null);
    assert.equal(parseMypUsername('pokemon'), null);
    assert.equal(parseMypUsername('api'), null);
    assert.equal(parseMypUsername('../etc/passwd'), null);
    assert.equal(parseMypUsername('https://mypcards.com/%E0%A4%A'), null);
    assert.equal(parseMypUsername(''), null);
    assert.equal(parseMypUsername('a'), null);
  });
});

describe('extractSellerGames e hasSellerProfileHeader', () => {
  it('detecta cabeçalho do vendedor e jogos disponíveis na loja', () => {
    const html = `
      <div class="usuario-titulo-com-estrelas">
        <h2 class="nome-vendedor"><a href="/Wallax">Wallax</a></h2>
      </div>
      <nav>
        <a href="/Wallax/pokemon">Pokémon</a>
        <a href="/Wallax/onepiece">One Piece</a>
        <a href="/Wallax/avaliacao">Avaliações</a>
        <a href="/Wallax/mensagem">Mensagem</a>
      </nav>
    `;
    assert.equal(hasSellerProfileHeader(html), true);
    assert.deepEqual(extractSellerGames(html, 'wallax'), ['pokemon', 'onepiece']);
  });

  it('infere o jogo pelo card quando não há abas explícitas de jogo', () => {
    const html = `
      <h2 class="nome-vendedor">Loja</h2>
      <li class="stream-item" data-key="1">
        <div class="card" data-ga-item-id="magic_ltr_001">
          <a class="card-img-link" href="/magic/produto/123/the-one-ring"></a>
        </div>
      </li>
    `;
    assert.deepEqual(extractSellerGames(html, 'loja'), ['magic']);
  });

  it('retorna false quando a página não possui cabeçalho de vendedor', () => {
    assert.equal(hasSellerProfileHeader('<html><body>Página não encontrada</body></html>'), false);
  });
});

describe('parseMypStorePage', () => {
  const sampleHtml = `
    <ul id="produtos-lista-principal">
      <li class="stream-item" data-key="11906284">
        <div class="card" data-ga-item-id="pokemon_pre_012/131">
          <span class="card-coracao heart-add" data-id="260318"></span>
          <a class="card-img-link" href="/pokemon/produto/260318/ogerpon-mascara-turquesa-ex">
            <img class="card-thumb" src="https://img.mypcards.com/img/2/2000/pokemon_pre_012_131/pokemon_pre_012_131_pt_thumb.jpg">
          </a>
          <div class="card-dados mostra-qualidade">
            <div class="card-name">
              <h3 title="Ogerpon Máscara Turquesa ex (012/131)"> Ogerpon Máscara Turquesa ex (012/131) </h3>
              <div class="card-subname">
                <span class="nome-original ">Teal Mask Ogerpon ex</span>
                <span class="card-edicao" title="Escarlate e Violeta: Evoluções Prismáticas">PRE</span>
              </div>
            </div>
            <div class="card-qualidade">
              <div>
                <span class="chip-verde chip-inline chip-com-bandeira" title="NM - Quase nova">
                  <span class="flag-icon flag-icon-sm lazy-bg" title="Português" style="background-image: url(/flags/4x3/br.svg);"></span>NM
                </span>
              </div>
            </div>
            <div class="card-estatistica">
              <span class="quantidade"><span class="quantidade-num">2</span> un</span>
              <span class="card-preco moeda">R$&nbsp;20,00</span>
            </div>
          </div>
        </div>
      </li>

      <li class="stream-item" data-key="12905190">
        <div class="card" data-ga-item-id="pokemon_pr-sm_sm17">
          <span class="card-coracao heart-add" data-id="40333"></span>
          <a class="card-img-link" href="/pokemon/produto/40333/nidoran">
            <img class="card-thumb" src="https://img.mypcards.com/img/2/999/card_en_thumb.jpg">
          </a>
          <div class="card-dados mostra-qualidade">
            <div class="card-name">
              <h3 title="Nidoran &amp; Pikachu &#039;EX&#039; (SM17)"> Nidoran &amp; Pikachu &#039;EX&#039; (SM17) </h3>
              <div class="card-subname">
                <span class="nome-original "></span>
                <span class="card-edicao" title="Sol &amp; Lua Promos">PR-SM</span>
              </div>
            </div>
            <div class="card-qualidade">
              <div>
                <span class="chip-laranja chip-inline" title="SP - Pouco jogada">
                  <span class="flag-icon" title="Inglês" style="background-image: url(/flags/4x3/us.svg);"></span>SP
                </span>
                <span class="chip-roxo chip-inline" title="Reverse Foil">Reverse Foil</span>
              </div>
            </div>
            <div class="card-estatistica">
              <span class="quantidade"><span class="quantidade-num">1</span> un</span>
              <span class="card-preco moeda">R$\u00a01.250,50</span>
            </div>
          </div>
        </div>
      </li>

      <li class="stream-item" data-key="12905200">
        <div class="card" data-ga-item-id="pokemon_sv8_099/191">
          <span class="card-coracao heart-add" data-id="55500"></span>
          <a class="card-img-link" href="/pokemon/produto/55500/pikachu">
            <img class="card-thumb" src="https://img.mypcards.com/img/2/999/pika_jp_thumb.jpg">
          </a>
          <div class="card-dados">
            <div class="card-name">
              <h3>Pikachu (099/191)</h3>
              <div class="card-subname">
                <span class="card-edicao" title="Fagulhas Impetuosas">SSP</span>
              </div>
            </div>
            <div class="card-qualidade">
              <span class="chip-vermelho" title="DM - Danificada">
                <span class="flag-icon" title="Japonês" style="background-image: url(/flags/4x3/jp.svg);"></span>DM
              </span>
              <span class="chip-azul" title="Energy Symbol">Energy Symbol</span>
            </div>
            <div class="card-estatistica">
              <span class="quantidade"><span class="quantidade-num">3</span> un</span>
              <span class="card-preco moeda">R$ 5,00</span>
            </div>
          </div>
        </div>
      </li>

      <!-- Item sem imagem válida (placeholder MYP) -> skippedNoImage -->
      <li class="stream-item" data-key="9990001">
        <div class="card" data-ga-item-id="pokemon_sv8_001/191">
          <span class="card-coracao" data-id="99901"></span>
          <a class="card-img-link" href="/pokemon/produto/99901/sem-foto">
            <img class="card-thumb" src="https://img.mypcards.com/geral/carta-nao-encontrada.png">
          </a>
          <div class="card-dados">
            <div class="card-name">
              <h3>Carta Sem Foto (001/191)</h3>
              <span class="card-edicao" title="Set">SSP</span>
            </div>
            <div class="card-qualidade"><span class="chip-verde" title="NM - Quase nova">NM</span></div>
            <div class="card-estatistica">
              <span class="quantidade"><span class="quantidade-num">1</span> un</span>
              <span class="card-preco moeda">R$ 2,00</span>
            </div>
          </div>
        </div>
      </li>

      <!-- Produto selado sem card-edicao e sem card-qualidade -> skippedNonSingles -->
      <li class="stream-item" data-key="9990002">
        <div class="card" data-ga-item-id="pokemon_selado_etb">
          <span class="card-coracao" data-id="99902"></span>
          <a class="card-img-link" href="/pokemon/produto/99902/etb-evolucoes">
            <img class="card-thumb" src="https://img.mypcards.com/img/2/999/etb_thumb.jpg">
          </a>
          <div class="card-dados">
            <div class="card-name"><h3>Elite Trainer Box Evoluções</h3></div>
            <div class="card-estatistica">
              <span class="quantidade"><span class="quantidade-num">1</span> un</span>
              <span class="card-preco moeda">R$ 450,00</span>
            </div>
          </div>
        </div>
      </li>
    </ul>
  `;

  it('extrai singles com normalização completa, preço BRL com milhar, entidades HTML e filtros', () => {
    const res = parseMypStorePage(sampleHtml, 'pokemon');
    assert.equal(res.items.length, 3);
    assert.equal(res.skippedNoImage, 1);
    assert.equal(res.skippedNonSingles, 1);
    assert.equal(res.hasMore, false);

    const first = res.items[0]!;
    assert.equal(first.mypStockKey, '11906284');
    assert.equal(first.mypProductId, '260318');
    assert.equal(first.mypCardCode, 'pokemon_pre_012/131');
    assert.equal(first.name, 'Ogerpon Máscara Turquesa ex');
    assert.equal(first.originalName, 'Teal Mask Ogerpon ex');
    assert.equal(first.cardNumber, '012/131');
    assert.equal(first.editionCode, 'PRE');
    assert.equal(first.setName, 'Escarlate e Violeta: Evoluções Prismáticas');
    assert.equal(first.condition, 'NM');
    assert.equal(first.cardLanguage, 'pt');
    assert.equal(first.variant, 'normal');
    assert.equal(first.mypPrice, 20);
    assert.equal(first.mypStock, 2);
    assert.equal(first.imageUrl, 'https://img.mypcards.com/img/2/2000/pokemon_pre_012_131/pokemon_pre_012_131_pt_thumb.jpg');
    assert.equal(first.imageZoomUrl, 'https://img.mypcards.com/img/2/2000/pokemon_pre_012_131/pokemon_pre_012_131_pt.jpg');
    assert.ok(first.catalogRef.startsWith('card:myp:'));
    assert.ok(first.catalogRef.endsWith('__260318'));

    const second = res.items[1]!;
    assert.equal(second.name, "Nidoran & Pikachu 'EX'");
    assert.equal(second.setName, 'Sol & Lua Promos');
    assert.equal(second.condition, 'LP');
    assert.equal(second.cardLanguage, 'en');
    assert.equal(second.variant, 'reverse_holo');
    assert.equal(second.mypPrice, 1250.5);

    const third = res.items[2]!;
    assert.equal(third.condition, 'DMG');
    assert.equal(third.cardLanguage, 'jp');
    assert.equal(third.variant, 'energy_symbol');
    assert.equal(third.mypPrice, 5);
    assert.equal(third.mypStock, 3);
  });

  it('sinaliza hasMore=true quando há 20 itens e botão carregar mais', () => {
    const item = `
      <li class="stream-item" data-key="K__IDX">
        <div class="card" data-ga-item-id="pokemon_mep_001">
          <span class="card-coracao" data-id="100"></span>
          <a class="card-img-link" href="/pokemon/produto/100/card">
            <img class="card-thumb" src="https://img.mypcards.com/img/1/a_thumb.jpg">
          </a>
          <div class="card-name"><h3>Card (001)</h3><span class="card-edicao" title="Promo">MEP</span></div>
          <div class="card-qualidade"><span class="chip-verde" title="NM - Quase nova">NM</span></div>
          <div class="card-estatistica"><span class="quantidade-num">1</span><span class="card-preco moeda">R$ 1,00</span></div>
        </div>
      </li>`;
    const list = Array.from({ length: 20 }, (_, i) => item.replace('K__IDX', String(i + 1))).join('');
    const html = `<ul>${list}</ul><button id="btn-carregar-mais-itens">Carregar mais</button>`;
    const res = parseMypStorePage(html, 'pokemon');
    assert.equal(res.items.length, 20);
    assert.equal(res.hasMore, true);
  });

  it('detecta variantes Foil, Reverse Foil, Pokeball Foil e Masterball Foil via span ou data-resumo', () => {
    const html = `
      <ul id="produtos-lista-principal">
        <li class="stream-item" data-key="201">
          <div class="card" data-ga-item-id="pokemon_sw_004/132">
            <a class="card-img-link" href="/pokemon/produto/40727/entei">
              <img class="card-thumb" src="https://img.mypcards.com/img/1/entei_thumb.jpg">
            </a>
            <div class="card-dados">
              <div class="card-name"><h3>Entei (004/132)</h3><span class="card-edicao" title="Maravilhas Secretas">SW</span></div>
              <div class="card-qualidade">
                <div>
                  <span class="chip-verde" title="NM - Quase nova">NM</span>
                  <button data-resumo='{"versao":"Foil"}'></button>
                </div>
              </div>
              <div class="card-estatistica"><span class="quantidade-num">1</span><span class="card-preco">R$ 10,00</span></div>
            </div>
          </div>
        </li>
        <li class="stream-item" data-key="202">
          <div class="card" data-ga-item-id="pokemon_pre_010/131">
            <a class="card-img-link" href="/pokemon/produto/260310/eevee">
              <img class="card-thumb" src="https://img.mypcards.com/img/1/eevee_thumb.jpg">
            </a>
            <div class="card-dados">
              <div class="card-name"><h3>Eevee (010/131)</h3><span class="card-edicao" title="Evoluções Prismáticas">PRE</span></div>
              <div class="card-qualidade">
                <div><span class="chip-verde" title="NM - Quase nova">NM</span></div>
                <span title="Pokeball Foil">Pokeball Foil</span>
              </div>
              <div class="card-estatistica"><span class="quantidade-num">1</span><span class="card-preco">R$ 25,00</span></div>
            </div>
          </div>
        </li>
        <li class="stream-item" data-key="203">
          <div class="card" data-ga-item-id="pokemon_pre_011/131">
            <a class="card-img-link" href="/pokemon/produto/260311/umbreon">
              <img class="card-thumb" src="https://img.mypcards.com/img/1/umbreon_thumb.jpg">
            </a>
            <div class="card-dados">
              <div class="card-name"><h3>Umbreon (011/131)</h3><span class="card-edicao" title="Evoluções Prismáticas">PRE</span></div>
              <div class="card-qualidade">
                <div><span class="chip-verde" title="NM - Quase nova">NM</span></div>
                <span title="Masterball Foil">Masterball Foil</span>
              </div>
              <div class="card-estatistica"><span class="quantidade-num">1</span><span class="card-preco">R$ 80,00</span></div>
            </div>
          </div>
        </li>
      </ul>
    `;
    const res = parseMypStorePage(html, 'pokemon');
    assert.equal(res.items.length, 3);
    assert.equal(res.items[0]?.variant, 'foil');
    assert.equal(res.items[1]?.variant, 'poke_ball');
    assert.equal(res.items[2]?.variant, 'master_ball');
  });
});
