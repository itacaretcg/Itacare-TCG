import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, CONDITION_LABEL, TOP_GAMES, EXTENDED_GAMES, type CardType, type Condition, type Product, type ProductPage, type PublicSeller } from '../lib/api';
import ProductCard, { ProductRow } from '../components/ProductCard';
import { ChevronDown, GridIcon, MenuIcon, SearchIcon, TagIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';
import { TypeStrip } from './Home';

const EMPTY_FACETS: ProductPage['facets'] = { category: {}, condition: {} };
const CATALOG_CACHE_TTL_MS = 45_000;
const catalogPageCache = new Map<string, { expiresAt: number; data: ProductPage }>();
type View = 'grid' | 'list';

const CATEGORIES = [
  { id: '', label: 'Todos', icon: '✨' },
  { id: 'single', label: 'Single Cards', icon: '🃏' },
  { id: 'set', label: 'Sets / Coleções', icon: '🗂️' },
  { id: 'booster', label: 'Boosters', icon: '📦' },
  { id: 'box', label: 'TCG Boxes', icon: '🎁' },
  { id: 'deck', label: 'Decks', icon: '⚔️' },
  { id: 'acessorio', label: 'Acessórios', icon: '🛡️' },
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
  const [openMenu, setOpenMenu] = useState<'tcg' | 'category' | null>(null);
  const menusRef = useRef<HTMLDivElement>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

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
    const cacheKey = JSON.stringify({ q, game, category, type, condition, seller, sort, minPrice, maxPrice, page });
    const seq = ++reqSeqRef.current;
    const cached = catalogPageCache.get(cacheKey);
    const hasFreshCache = Boolean(cached && cached.expiresAt > Date.now());

    if (cached) {
      setProducts(cached.data.items);
      setTotal(cached.data.total);
      setPages(cached.data.pages);
      setFacets(cached.data.facets);
      setError('');
      setLoading(false);
      if (hasFreshCache) return;
    } else {
      setLoading(true);
    }

    api
      .products({ q, game, category, type, condition, sellerId: seller, sort, minPrice, maxPrice, page, limit: 24 })
      .then((r) => {
        if (catalogPageCache.size >= 80) {
          const oldest = catalogPageCache.keys().next().value;
          if (oldest) catalogPageCache.delete(oldest);
        }
        catalogPageCache.set(cacheKey, { expiresAt: Date.now() + CATALOG_CACHE_TTL_MS, data: r });
        if (seq !== reqSeqRef.current) return;
        setProducts(r.items);
        setTotal(r.total);
        setPages(r.pages);
        setFacets(r.facets);
        setError('');
      })
      .catch((e: Error) => {
        if (seq !== reqSeqRef.current) return;
        setError(e.message);
      })
      .finally(() => {
        if (seq === reqSeqRef.current) setLoading(false);
      });
  }, [q, game, category, type, condition, seller, sort, minPrice, maxPrice, page]);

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

  const activeGameObj = [...TOP_GAMES, ...EXTENDED_GAMES].find((g) => g.id === game);
  const activeCategoryObj = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]!;
  const allCategoriesTotal = !category
    ? total
    : Object.values(facets.category).reduce((n, v) => n + v, 0);
  const getCategoryCount = (catId: string) => (catId ? facets.category[catId] ?? 0 : allCategoriesTotal);

  return (
    <section className="section">
      <PageTitle
        icon={<TagIcon />}
        title={category ? activeCategoryObj.label : 'Todos os produtos'}
        subtitle="Cartas, boosters, boxes e acessórios de vendedores de Itacaré e região."
      />

      {/* Filtros compactos em 2 linhas */}
      <div className="catalog-toolbar card">
        {/* Linha 1: Todos os TCGs + Categoria (menus premium) + Buscador à direita */}
        <div className="catalog-filter-row-1" ref={menusRef}>
          {/* Dropdown Premium: TCGs */}
          <div className="catalog-menu-wrap">
            <button
              type="button"
              className={`catalog-menu-trigger${game ? ' is-selected' : ''}${openMenu === 'tcg' ? ' is-open' : ''}`}
              aria-expanded={openMenu === 'tcg'}
              aria-haspopup="listbox"
              onClick={() => setOpenMenu((m) => (m === 'tcg' ? null : 'tcg'))}
            >
              <span className="catalog-menu-icon" aria-hidden="true">
                {activeGameObj && 'icon' in activeGameObj ? activeGameObj.icon : '⚡'}
              </span>
              <span className="catalog-menu-label">
                {activeGameObj ? activeGameObj.label : 'Todos os TCGs'}
              </span>
              <ChevronDown />
            </button>

            {openMenu === 'tcg' && (
              <div className="catalog-menu-popover tcg-popover" role="listbox" aria-label="Selecionar Card Game">
                <div className="catalog-menu-head">
                  <span>Filtrar por Card Game</span>
                </div>
                <button
                  type="button"
                  role="option"
                  aria-selected={!game}
                  className={`catalog-menu-item is-all${!game ? ' is-active' : ''}`}
                  onClick={() => {
                    setFilter({ game: '' });
                    setOpenMenu(null);
                  }}
                >
                  <span className="catalog-menu-item-main">
                    <span aria-hidden="true">⚡</span>
                    <span>Todos os TCGs</span>
                  </span>
                  {!game && <span className="catalog-menu-check" aria-hidden="true">✓</span>}
                </button>

                <div className="catalog-menu-group-label">Principais</div>
                <div className="catalog-menu-grid">
                  {TOP_GAMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      role="option"
                      aria-selected={game === g.id}
                      className={`catalog-menu-item${game === g.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setFilter({ game: game === g.id ? '' : g.id });
                        setOpenMenu(null);
                      }}
                    >
                      <span className="catalog-menu-item-main">
                        <span aria-hidden="true">{g.icon}</span>
                        <span>{g.label}</span>
                      </span>
                      {game === g.id && <span className="catalog-menu-check" aria-hidden="true">✓</span>}
                    </button>
                  ))}
                </div>

                <div className="catalog-menu-group-label">Outros TCGs</div>
                <div className="catalog-menu-grid is-scrollable">
                  {EXTENDED_GAMES.map((eg) => (
                    <button
                      key={eg.id}
                      type="button"
                      role="option"
                      aria-selected={game === eg.id}
                      className={`catalog-menu-item${game === eg.id ? ' is-active' : ''}`}
                      onClick={() => {
                        setFilter({ game: game === eg.id ? '' : eg.id });
                        setOpenMenu(null);
                      }}
                    >
                      <span className="catalog-menu-item-main">
                        <span>{eg.label}</span>
                      </span>
                      {game === eg.id && <span className="catalog-menu-check" aria-hidden="true">✓</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Dropdown Premium: Categoria */}
          <div className="catalog-menu-wrap">
            <button
              type="button"
              className={`catalog-menu-trigger${category ? ' is-selected' : ''}${openMenu === 'category' ? ' is-open' : ''}`}
              aria-expanded={openMenu === 'category'}
              aria-haspopup="listbox"
              onClick={() => setOpenMenu((m) => (m === 'category' ? null : 'category'))}
            >
              <span className="catalog-menu-icon" aria-hidden="true">
                {category ? activeCategoryObj.icon : '🏷️'}
              </span>
              <span className="catalog-menu-label">
                {category ? activeCategoryObj.label : 'Categoria'}
              </span>
              <span className="catalog-menu-count">{getCategoryCount(category)}</span>
              <ChevronDown />
            </button>

            {openMenu === 'category' && (
              <div className="catalog-menu-popover category-popover" role="listbox" aria-label="Selecionar categoria">
                <div className="catalog-menu-head">
                  <span>Escolha uma categoria</span>
                </div>
                <div className="catalog-menu-list">
                  {CATEGORIES.map((c) => {
                    const count = getCategoryCount(c.id);
                    const isActive = category === c.id;
                    return (
                      <button
                        key={c.id || 'all'}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`catalog-menu-item${isActive ? ' is-active' : ''}`}
                        onClick={() => {
                          setFilter({ category: c.id });
                          setOpenMenu(null);
                        }}
                      >
                        <span className="catalog-menu-item-main">
                          <span aria-hidden="true">{c.icon}</span>
                          <span>{c.label}</span>
                        </span>
                        <span className="catalog-menu-item-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Buscador ocupando o restante da linha à direita */}
          <label className="catalog-search-inline">
            <SearchIcon />
            <input
              type="search"
              placeholder="Buscar nesta lista por nome..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              aria-label="Buscar nesta lista"
            />
            {searchDraft && (
              <button
                type="button"
                className="btn btn-ghost btn-sm catalog-search-clear"
                onClick={() => {
                  setSearchDraft('');
                  setFilter({ q: '' });
                }}
                aria-label="Limpar busca"
              >
                ✕
              </button>
            )}
          </label>
        </div>

        {/* Linha 2: Todas as lojas + Condição + Preço + Ordenação + Grade/Lista */}
        <div className="catalog-filter-row-2">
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

      {category === 'single' && (
        <TypeStrip active={type} onPick={(t: CardType) => setFilter({ type: type === t ? '' : t })} />
      )}

      <div className="catalog-bar catalog-results-meta">
        <span className="result-count">{loading ? 'Buscando...' : `${total} ${total === 1 ? 'produto' : 'produtos'}`}</span>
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
