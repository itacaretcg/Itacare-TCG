import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, RARITY_CLASS, RARITY_LABEL, type CardHit, type CatalogHit, type CatalogSearchPage, type PublicSeller } from '../lib/api';
import ImageZoom from '../components/ImageZoom';
import PageTitle from '../components/PageTitle';
import { ChevronRight, SearchIcon, ShopIcon } from '../components/Icons';

const CARDS_PAGE_SIZE = 40;
// Só a prévia do carrossel — ver todos os produtos do catálogo vai pra /busca/produtos, que pagina.
const PRODUCTS_PREVIEW_SIZE = 16;

/** "030/217": número de carta isolado (coleção/total), sem nome junto — busca precisa, uma
 * carta específica. Produto lacrado não tem numeração de carta, então nem faz sentido buscar
 * nessa fonte; só o catálogo de cartas participa. */
const NUMBER_QUERY_RX = /^[A-Za-z]*\d+[A-Za-z]*\s*\/\s*[A-Za-z]*\d+[A-Za-z]*$/;

/** Busca em todas as fontes externas (PokémonTCG/TCGdex/catálogo local) e no nosso catálogo de
 * produtos lacrados — mesmo quando ninguém vende ainda. Cada resultado só navega pra ficha de
 * ofertas (Task 5); quem quiser vender clica "Adicionar à minha loja" lá. */
export default function GlobalSearch() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const [cards, setCards] = useState<CardHit[]>([]);
  const [cardsTotal, setCardsTotal] = useState(0);
  const [cardsPage, setCardsPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [products, setProducts] = useState<CatalogHit[]>([]);
  const [sellers, setSellers] = useState<PublicSeller[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const productsTrackRef = useRef<HTMLUListElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const trimmed = q.trim();
    setCardsPage(1);
    if (!trimmed) { setCards([]); setCardsTotal(0); setProducts([]); setSellers([]); return; }
    setBusy(true);
    setError('');
    const emptyPage: CatalogSearchPage = { items: [], total: 0, hasMore: false };
    const productsPromise = NUMBER_QUERY_RX.test(trimmed) ? Promise.resolve(emptyPage) : api.catalogSearch(trimmed, 1, PRODUCTS_PREVIEW_SIZE);
    const sellersPromise = NUMBER_QUERY_RX.test(trimmed) ? Promise.resolve<PublicSeller[]>([]) : api.sellers({ q: trimmed }).catch(() => []);
    Promise.all([productsPromise, api.cardSearch(trimmed, 1, CARDS_PAGE_SIZE), sellersPromise])
      .then(([p, c, s]) => { setProducts(p.items); setCards(c.items); setCardsTotal(c.total); setSellers(s); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [q]);

  // Reavalia os botões do carrossel sempre que a lista muda (posição volta ao início).
  useEffect(() => {
    const el = productsTrackRef.current;
    if (!el) return;
    setCanScrollLeft(false);
    setCanScrollRight(el.scrollWidth > el.clientWidth + 4);
  }, [products]);

  const updateCarouselButtons = () => {
    const el = productsTrackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  const loadMoreCards = () => {
    const trimmed = q.trim();
    if (!trimmed || loadingMore) return;
    const nextPage = cardsPage + 1;
    setLoadingMore(true);
    api
      .cardSearch(trimmed, nextPage, CARDS_PAGE_SIZE)
      .then((c) => { setCards((prev) => [...prev, ...c.items]); setCardsPage(nextPage); setCardsTotal(c.total); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingMore(false));
  };

  const scrollProducts = (dir: 1 | -1) => {
    const el = productsTrackRef.current;
    if (!el) return;
    el.scrollBy({ left: el.clientWidth * 0.9 * dir, behavior: 'smooth' });
  };

  const noResults = !busy && !error && q.trim() && cards.length === 0 && products.length === 0 && sellers.length === 0;

  return (
    <section className="section">
      <PageTitle icon={<SearchIcon />} title={q ? `Busca por "${q}"` : 'Busca global'} subtitle="Resultados de lojas, produtos e catálogo global — clique pra visitar ou ver quem vende" backTo="/" />

      {busy && <p className="empty">Buscando...</p>}
      {error && <p className="error">{error}</p>}
      {noResults && <p className="empty">Nada encontrado para "{q}" — tente um termo mais curto ou em inglês.</p>}

      {sellers.length > 0 && (
        <section className="search-section">
          <div className="search-section-head">
            <h4>Lojas e Vendedores ({sellers.length})</h4>
            <span className="search-section-rule" aria-hidden />
            <Link to={`/lojas?q=${encodeURIComponent(q)}`} className="search-section-more">Ver todas</Link>
          </div>
          <div className="sellers-grid sellers-grid-compact">
            {sellers.slice(0, 6).map((s) => (
              <Link key={s.id} to={`/loja/${s.id}`} className="card seller-profile-card">
                <div className="seller-profile-card-head">
                  <span className="store-icon">
                    {s.logoUrl ? <img src={s.logoUrl} alt="" /> : <ShopIcon />}
                  </span>
                  <div className="seller-profile-card-title">
                    <div className="seller-profile-name-row">
                      <strong>{s.name}</strong>
                      {s.isOfficial && <span className="official-badge">Oficial</span>}
                    </div>
                    <span className="muted small">
                      {s.city || 'Brasil'}{s.state ? ` - ${s.state}` : ''} · {s.productCount ?? 0} anúncios
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {products.length > 0 && (
        <section className="search-section">
          <div className="search-section-head">
            <h4>Produtos</h4>
            <span className="search-section-rule" aria-hidden />
            <Link to={`/busca/produtos?q=${encodeURIComponent(q)}`} className="search-section-more">Ver todos</Link>
          </div>
          {/* Uma linha só, sempre — uma segunda linha com 1 item sobrando (lixo visual) era pior
              que deixar o resto num scroll horizontal, igual uma vitrine/slide. */}
          <div className="products-carousel">
            {canScrollLeft && (
              <button type="button" className="products-carousel-nav prev" onClick={() => scrollProducts(-1)} aria-label="Ver produtos anteriores">
                <ChevronRight />
              </button>
            )}
            <ul className="products-carousel-track" ref={productsTrackRef} onScroll={updateCarouselButtons}>
              {products.map((p) => (
                <li key={p.id}>
                  <Link to={`/produtos/ofertas/${encodeURIComponent(`sealed:${p.id}`)}`} className="card-pick">
                    <span className="card-pick-art">
                      <img src={p.imageUrl} alt="" loading="lazy" />
                    </span>
                    <span className="card-pick-name">{p.name}</span>
                    <span className="card-pick-meta">{p.setName}</span>
                  </Link>
                  <ImageZoom src={p.imageUrl} zoomSrc={p.imageZoomUrl || undefined} alt={`${p.name} · ${p.setName}`} className="card-pick-zoom" />
                </li>
              ))}
            </ul>
            {canScrollRight && (
              <button type="button" className="products-carousel-nav next" onClick={() => scrollProducts(1)} aria-label="Ver mais produtos">
                <ChevronRight />
              </button>
            )}
          </div>
        </section>
      )}

      {cards.length > 0 && (() => {
        const seenKeys = new Set<string>();
        const uniqueCards = cards.filter((c) => {
          const normName = c.name
            .toLowerCase()
            .replace(/\s*-\s*[a-z0-9\.\-]+(?:\/[a-z0-9\.\-]+)?$/i, '')
            .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
            .trim();
          const cleanNum = (c.number || '').toLowerCase().trim();
          const parts = cleanNum.split('/').map((p) => p.replace(/^0+(?=\d)/, '').trim());
          const base = parts[0] || '';
          const total = parts[1] || null;
          const normSet = (c.set || '')
            .toLowerCase()
            .replace(/^(sv|swsh|sm|bw|xy|dp|ex|me|b&w)\s*:\s*/i, '')
            .replace(/[^a-z0-9]/g, '');

          if (c.id && seenKeys.has(`id:${c.id}`)) return false;
          if (c.imageUrl && seenKeys.has(`img:${c.imageUrl}`)) return false;

          const kTotal = total && base ? `${normName}|total:${total}|num:${base}` : '';
          if (kTotal && seenKeys.has(kTotal)) return false;

          const kSet = normSet && base ? `${normName}|set:${normSet}|num:${base}` : '';
          if (kSet && seenKeys.has(kSet)) return false;

          const isPromo = /[a-z]/i.test(base);
          const isNumSearch = Boolean(
            q &&
            (/^\d+(\/\d+)?$/.test(q.trim()) ||
             /^[A-Za-z]*\d+[A-Za-z]*(?:\/[A-Za-z]*\d+[A-Za-z]*)?$/.test(q.trim()))
          );
          const kNameBase = base ? `${normName}|base:${base}` : '';
          if (kNameBase && (isPromo || isNumSearch) && seenKeys.has(kNameBase)) return false;

          if (c.id) seenKeys.add(`id:${c.id}`);
          if (c.imageUrl) seenKeys.add(`img:${c.imageUrl}`);
          if (kTotal) seenKeys.add(kTotal);
          if (kSet) seenKeys.add(kSet);
          if (kNameBase) seenKeys.add(kNameBase);
          return true;
        });

        return (
          <section className="search-section">
            <div className="search-section-head">
              <h4>Cartas avulsas</h4>
              <span className="search-section-rule" aria-hidden />
              {cardsTotal > 0 && <span className="search-section-count">{uniqueCards.length} de {cardsTotal}</span>}
            </div>
            <ul className="card-picker-grid">
              {uniqueCards.map((c) => (
                <li key={c.id} className={RARITY_CLASS[c.rarity]}>
                  <Link to={`/produtos/ofertas/${encodeURIComponent(`card:${c.id}`)}`} className="card-pick">
                    <span className="card-pick-art">
                      <img
                        src={c.imageUrl}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (c.imageLarge && img.src !== c.imageLarge && !img.dataset.triedLarge) {
                            img.dataset.triedLarge = 'true';
                            img.src = c.imageLarge;
                            return;
                          }
                          if (!img.dataset.triedEn) {
                            img.dataset.triedEn = 'true';
                            if (img.src.includes('_pt.')) {
                              img.src = img.src.replace('_pt.', '_en.');
                              return;
                            }
                            if (img.src.includes('/pt/')) {
                              img.src = img.src.replace('/pt/', '/en/');
                              return;
                            }
                          }
                          img.style.opacity = '0.35';
                        }}
                      />
                      {c.rarity !== 'common' && <span className={`rarity-tag ${RARITY_CLASS[c.rarity]}`}>{RARITY_LABEL[c.rarity]}</span>}
                    </span>
                    <span className="card-pick-name">{c.name}</span>
                    <span className="card-pick-meta">{c.set} · {c.number}</span>
                  </Link>
                  <ImageZoom src={c.imageUrl} zoomSrc={c.imageLarge} alt={`${c.name} · ${c.set}`} className="card-pick-zoom" />
                </li>
              ))}
            </ul>
            {cards.length < cardsTotal && (
              <div className="search-load-more">
                <button type="button" className="btn btn-outline" onClick={loadMoreCards} disabled={loadingMore}>
                  {loadingMore ? 'Carregando...' : 'Carregar mais cartas'}
                </button>
              </div>
            )}
          </section>
        );
      })()}
    </section>
  );
}
