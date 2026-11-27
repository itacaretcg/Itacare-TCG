import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, CONDITION_LABEL, TOP_GAMES, EXTENDED_GAMES, type CardType, type Condition, type Product, type ProductPage, type PublicSeller } from '../lib/api';
import ProductCard, { ProductRow } from '../components/ProductCard';
import { ChevronDown, GridIcon, MenuIcon, SearchIcon, TagIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';
import { TypeStrip } from './Home';

const EMPTY_FACETS: ProductPage['facets'] = { category: {}, condition: {} };
type View = 'grid' | 'list';

const CATEGORIES = [
  { id: '', label: 'Todos' },
  { id: 'single', label: 'Single Cards' },
  { id: 'set', label: 'Sets / Coleções' },
  { id: 'booster', label: 'Boosters' },
  { id: 'box', label: 'TCG Boxes' },
  { id: 'deck', label: 'Decks' },
  { id: 'acessorio', label: 'Acessórios' },
];

const SORTS = [
  { id: 'newest', label: 'Mais recentes' },
  { id: 'price_asc', label: 'Menor preço' },
  { id: 'price_desc', label: 'Maior preço' },
];

const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [priceDraft, setPriceDraft] = useState({ min: '', max: '' });
  const [searchDraft, setSearchDraft] = useState('');
  const [facets, setFacets] = useState(EMPTY_FACETS);
  const [sellers, setSellers] = useState<PublicSeller[]>([]);
  const [view, setView] = useState<View>('grid');

  const tcgScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollTcgLeft, setCanScrollTcgLeft] = useState(false);
  const [canScrollTcgRight, setCanScrollTcgRight] = useState(true);

  const checkTcgScroll = () => {
    const el = tcgScrollRef.current;
    if (!el) return;
    setCanScrollTcgLeft(el.scrollLeft > 6);
    setCanScrollTcgRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  };

  const scrollTcgTabs = (direction: 'left' | 'right') => {
    const el = tcgScrollRef.current;
    if (!el) return;
    const amount = Math.max(220, Math.floor(el.clientWidth * 0.6));
    el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  const q = params.get('q') ?? '';
  const game = params.get('game') ?? '';
  const category = params.get('category') ?? '';
  const type = params.get('type') ?? '';
  const condition = params.get('condition') ?? '';
  const seller = params.get('seller') ?? params.get('sellerId') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const minPrice = params.get('minPrice') ?? '';
  const maxPrice = params.get('maxPrice') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;

  useEffect(() => setPriceDraft({ min: minPrice, max: maxPrice }), [minPrice, maxPrice]);
  // Filtro por tipo elemental só faz sentido pra Single Cards — some ele da URL ao sair dessa aba,
  // senão o filtro ficava "preso" escondido ao navegar pra Boosters/Boxes/Decks/Acessórios.
  useEffect(() => { if (category !== 'single' && type) setFilter({ type: '' }); }, [category]);
  // Sincroniza com o "q" da URL (ex.: busca feita pelo header) sem brigar com o que o usuário
  // está digitando agora — só quando o valor de fora muda de verdade.
  useEffect(() => setSearchDraft(q), [q]);
  useEffect(() => {
    if (searchDraft === q) return;
    const t = setTimeout(() => setFilter({ q: searchDraft }), 450);
    return () => clearTimeout(t);
  }, [searchDraft]);

  useEffect(() => {
    api.sellers()
      .then((data) => setSellers(data || []))
      .catch((err) => console.error('Erro ao buscar lojas:', err));
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .products({ q, game, category, type, condition, sellerId: seller, sort, minPrice, maxPrice, page, limit: 24 })
      .then((r) => {
        setProducts(r.items);
        setTotal(r.total);
        setPages(r.pages);
        setFacets(r.facets);
        setError('');
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [q, game, category, type, condition, seller, sort, minPrice, maxPrice, page]);

  useEffect(() => {
    const el = tcgScrollRef.current;
    if (!el) return;
    checkTcgScroll();
    const frame = requestAnimationFrame(checkTcgScroll);
    el.addEventListener('scroll', checkTcgScroll, { passive: true });
    window.addEventListener('resize', checkTcgScroll);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', checkTcgScroll);
      window.removeEventListener('resize', checkTcgScroll);
    };
  }, []);

  useEffect(() => {
    if (!game) return;
    const el = tcgScrollRef.current;
    if (!el) return;
    const activePill = el.querySelector<HTMLElement>('.catalog-tcg-pill.is-active, .catalog-tcg-more-select.is-active');
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [game]);

  const setFilter = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('page'); // qualquer mudança de filtro volta para a primeira página
    setParams(next);
  };

  const goToPage = (p: number) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set('page', String(p));
    else next.delete('page');
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const applyPrice = () => setFilter({ minPrice: priceDraft.min, maxPrice: priceDraft.max });

  const currentSeller = sellers.find((s) => s.id === seller);

  const activeFilters = [
    game && { key: 'game', label: `Jogo: ${[...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal / Multijogos' }].find((g) => g.id === game)?.label || game}` },
    seller && { key: 'seller', label: `Loja: ${currentSeller ? currentSeller.name : 'Loja selecionada'}` },
    q && { key: 'q', label: `Busca: ${q}` },
    condition && { key: 'condition', label: CONDITION_LABEL[condition as Condition] },
    (minPrice || maxPrice) && { key: 'price', label: `R$ ${minPrice || '0'} – ${maxPrice || '∞'}` },
  ].filter(Boolean) as { key: string; label: string }[];

  const clearFilter = (key: string) => {
    if (key === 'price') return setFilter({ minPrice: '', maxPrice: '' });
    if (key === 'seller') return setFilter({ seller: '', sellerId: '' });
    setFilter({ [key]: '' });
  };

  return (
    <section className="section">
      <PageTitle
        icon={<TagIcon />}
        title={category ? CATEGORIES.find((c) => c.id === category)?.label : 'Todos os produtos'}
        subtitle="Cartas, boosters, boxes e acessórios de vendedores de Itacaré e região."
      />

      {/* Barra de Filtro de Card Games (Multi-TCG) com rolagem e setas */}
      <div className="catalog-tcg-filter-bar">
        <div className="catalog-tcg-wrapper">
          <button
            type="button"
            className="catalog-tcg-nav-btn prev"
            onClick={() => scrollTcgTabs('left')}
            disabled={!canScrollTcgLeft}
            aria-label="Rolar card games para a esquerda"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div
            ref={tcgScrollRef}
            className="catalog-tcg-pills"
            role="tablist"
            aria-label="Filtrar por jogo"
            onScroll={checkTcgScroll}
          >
            <button
              type="button"
              className={`catalog-tcg-pill ${!game ? 'is-active' : ''}`}
              onClick={() => setFilter({ game: '' })}
            >
              ⚡ Todos os TCGs
            </button>
            {TOP_GAMES.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`catalog-tcg-pill ${game === g.id ? 'is-active' : ''}`}
                onClick={() => setFilter({ game: game === g.id ? '' : g.id })}
              >
                <span className="tcg-pill-icon">{g.icon}</span>
                <span>{g.label}</span>
              </button>
            ))}
            <div className="catalog-tcg-more-wrap">
              <select
                aria-label="Mais jogos"
                className={`catalog-tcg-more-select ${EXTENDED_GAMES.some((eg) => eg.id === game) ? 'is-active' : ''}`}
                value={EXTENDED_GAMES.some((eg) => eg.id === game) ? game : ''}
                onChange={(e) => setFilter({ game: e.target.value })}
              >
                <option value="">Mais TCGs…</option>
                {EXTENDED_GAMES.map((eg) => (
                  <option key={eg.id} value={eg.id}>{eg.label}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            className="catalog-tcg-nav-btn next"
            onClick={() => scrollTcgTabs('right')}
            disabled={!canScrollTcgRight}
            aria-label="Rolar card games para a direita"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="tabs">
        {CATEGORIES.map((c) => {
          const count = c.id ? facets.category[c.id] ?? 0 : (!category ? total : Object.values(facets.category).reduce((n, v) => n + v, 0));
          return (
            <button key={c.id} className={category === c.id ? 'tab on' : 'tab'} onClick={() => setFilter({ category: c.id })}>
              {c.label} <span className="tab-count">({count})</span>
            </button>
          );
        })}
      </div>
      {category === 'single' && (
        <TypeStrip active={type} onPick={(t: CardType) => setFilter({ type: type === t ? '' : t })} />
      )}

      <div className="catalog-bar">
        <label className="card-picker-search catalog-search">
          <SearchIcon />
          <input
            type="search"
            placeholder="Buscar nesta lista por nome..."
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            aria-label="Buscar nesta lista"
          />
        </label>
        <div className="catalog-controls">
          <label className="select-wrap">
            <select
              value={seller}
              onChange={(e) => setFilter({ seller: e.target.value, sellerId: '' })}
              aria-label="Filtrar por loja"
            >
              <option value="">Todas as lojas</option>
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.isOfficial ? '⭐ ' : '🏪 '}{s.name} {s.productCount !== undefined ? `(${s.productCount})` : ''}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="select-wrap">
            <select value={condition} onChange={(e) => setFilter({ condition: e.target.value })}>
              <option value="">Qualquer condição</option>
              {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]} ({facets.condition[c] ?? 0})</option>)}
            </select>
            <ChevronDown />
          </label>
          <form
            className="price-range"
            onSubmit={(e) => { e.preventDefault(); applyPrice(); }}
          >
            <input inputMode="numeric" placeholder="Mín." value={priceDraft.min} onChange={(e) => setPriceDraft({ ...priceDraft, min: e.target.value })} />
            <span>–</span>
            <input inputMode="numeric" placeholder="Máx." value={priceDraft.max} onChange={(e) => setPriceDraft({ ...priceDraft, max: e.target.value })} />
            <button type="submit" className="btn btn-ghost btn-sm">Ir</button>
          </form>
          <label className="select-wrap">
            <select value={sort} onChange={(e) => setFilter({ sort: e.target.value })}>
              {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <ChevronDown />
          </label>
          <div className="view-toggle" role="group" aria-label="Formato da lista">
            <button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} aria-label="Ver em grade" onClick={() => setView('grid')}>
              <GridIcon />
            </button>
            <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} aria-label="Ver em lista" onClick={() => setView('list')}>
              <MenuIcon />
            </button>
          </div>
        </div>
      </div>

      <div className="catalog-bar">
        <span className="chip chip-static result-count">{loading ? 'Buscando...' : `${total} ${total === 1 ? 'produto' : 'produtos'}`}</span>
        {activeFilters.length > 0 && (
          <div className="chip-row">
            {activeFilters.map((f) => (
              <button key={f.key} className="chip" onClick={() => clearFilter(f.key)}>{f.label} ✕</button>
            ))}
            {currentSeller && (
              <Link
                to={`/loja/${currentSeller.id}`}
                className="chip"
                style={{ background: '#f0f9ff', borderColor: '#bae6fd', color: '#0369a1', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                title="Acessar vitrine completa desta loja"
              >
                🏪 Ver vitrine da loja ↗
              </Link>
            )}
            <button className="chip chip-clear" onClick={() => setParams({})}>Limpar tudo</button>
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {loading ? (
        <p className="empty">Carregando...</p>
      ) : products.length === 0 ? (
        <p className="empty">Nenhum produto encontrado com esses filtros.</p>
      ) : (
        <>
          {view === 'grid' ? (
            <div className="grid-4">
              {products.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          ) : (
            <div className="rows">
              {products.map((p) => <ProductRow key={p.id} product={p} />)}
            </div>
          )}
          {pages > 1 && (
            <nav className="pager" aria-label="Paginação">
              <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>← Anterior</button>
              <span className="muted">Página {page} de {pages}</span>
              <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => goToPage(page + 1)}>Próxima →</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
