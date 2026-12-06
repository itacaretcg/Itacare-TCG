import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  api,
  CONDITION_LABEL,
  EXTENDED_GAMES,
  RARITY_LABEL,
  TOP_GAMES,
  VARIANT_LABEL,
  type CardVariant,
  type Condition,
  type Product,
  type Rarity,
  type Review,
  type SellerStorefront as Storefront,
} from '../lib/api';
import ProductCard from '../components/ProductCard';
import Modal from '../components/Modal';
import { ChevronDown, SearchIcon, ShopIcon } from '../components/Icons';
import { StarDisplay } from '../components/StarRating';

const ALL_GAMES = [...TOP_GAMES, ...EXTENDED_GAMES, { id: 'universal', label: 'Universal', icon: '🌐' }];

const SORTS = [
  { id: 'newest', label: 'Mais recentes' },
  { id: 'price_asc', label: 'Menor preço' },
  { id: 'price_desc', label: 'Maior preço' },
];
const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'];
const VARIANTS: CardVariant[] = ['normal', 'reverse_holo', 'foil', 'poke_ball', 'master_ball', 'dusk_ball', 'friend_ball', 'energy_symbol'];
// Categorias de produto selado agrupadas na aba "Produtos" (tudo que não é carta avulsa).
const SEALED_CATEGORIES = ['deck', 'set', 'booster', 'box', 'acessorio'];
type StoreTab = 'avulsas' | 'produtos' | 'edicoes';
const TABS: { id: StoreTab; label: string }[] = [
  { id: 'avulsas', label: 'Avulsas' },
  { id: 'produtos', label: 'Produtos' },
  { id: 'edicoes', label: 'Edições' },
];

export default function SellerStorefront() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();

  const [store, setStore] = useState<Storefront | null>(null);
  const [storeError, setStoreError] = useState('');

  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [shareLabel, setShareLabel] = useState('Compartilhar loja');

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reviewsPages, setReviewsPages] = useState(1);
  const [reviewsOpen, setReviewsOpen] = useState(false);

  const [editions, setEditions] = useState<{ setName: string; count: number }[]>([]);
  const [editionsLoading, setEditionsLoading] = useState(false);
  const [editionsError, setEditionsError] = useState('');

  useEffect(() => {
    api.sellerReviews(id, reviewsPage).then((r) => {
      setReviews(r.items);
      setReviewsTotal(r.total);
      setReviewsPages(r.pages);
    }).catch(() => undefined);
  }, [id, reviewsPage]);

  const condition = params.get('condition') ?? '';
  const rarity = params.get('rarity') ?? '';
  const variant = params.get('variant') ?? '';
  const game = params.get('game') ?? '';
  const qParam = params.get('q') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const page = Number(params.get('page') ?? '1') || 1;
  const tab = (params.get('tab') as StoreTab | null) ?? 'avulsas';
  const setName = params.get('setName') ?? '';

  const [searchInput, setSearchInput] = useState(qParam);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() === qParam.trim()) return;
      const next = new URLSearchParams(params);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      next.delete('page');
      setParams(next, { replace: true });
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Header/bio/estatísticas vêm de um fetch só (não precisa de paginação pra isso).
  useEffect(() => {
    api.sellerStorefront(id).then((s) => {
      setStore(s);
      if (s?.name) document.title = `${s.name} | Loja no Itacaré TCG`;
    }).catch((e: Error) => setStoreError(e.message));
  }, [id]);

  // A grade de produtos usa o mesmo endpoint paginado/filtrável do catálogo geral, só que
  // travado num vendedor — dá paginação de graça pra lojas com muito produto. A aba "Avulsas"
  // fixa category=single; a aba "Produtos" manda as categorias de produto selado em lista
  // (vira ?category=...&category=... repetido, com $in no backend). A aba "Edições" não usa
  // esse endpoint (ver efeito abaixo).
  useEffect(() => {
    if (tab === 'edicoes') return;
    setLoading(true);
    api
      .products({
        sellerId: id,
        category: tab === 'produtos' ? SEALED_CATEGORIES : 'single',
        setName: tab === 'avulsas' ? setName : undefined,
        condition: tab === 'produtos' ? undefined : condition,
        rarity: tab === 'produtos' ? undefined : rarity,
        variant: tab === 'produtos' ? undefined : variant,
        game: game || undefined,
        q: qParam || undefined,
        sort,
        page,
        limit: 24,
      })
      .then((r) => {
        setProducts(r.items);
        setTotal(r.total);
        setPages(r.pages);
        setListError('');
      })
      .catch((e: Error) => setListError(e.message))
      .finally(() => setLoading(false));
  }, [id, tab, setName, condition, rarity, variant, game, qParam, sort, page]);

  // Aba "Edições": lista as edições (setName) distintas do vendedor com contagem, sem paginação.
  useEffect(() => {
    if (tab !== 'edicoes') return;
    setEditionsLoading(true);
    api
      .sellerEditions(id)
      .then((r) => {
        setEditions(r);
        setEditionsError('');
      })
      .catch((e: Error) => setEditionsError(e.message))
      .finally(() => setEditionsLoading(false));
  }, [id, tab]);

  const setFilter = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('page');
    setParams(next);
  };

  const goToPage = (p: number) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set('page', String(p));
    else next.delete('page');
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: store?.name, text: `Confira a loja ${store?.name} no Itacaré TCG`, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setShareLabel('Link copiado!');
    setTimeout(() => setShareLabel('Compartilhar loja'), 2000);
  };

  const sellerGames = useMemo(() => {
    if (!store) return [];
    const ids = new Set(store.products.map((p) => p.game || 'pokemon'));
    return ALL_GAMES.filter((g) => ids.has(g.id));
  }, [store]);

  const filteredEditions = useMemo(() => {
    const term = searchInput.trim().toLowerCase();
    if (!term) return editions;
    return editions.filter((e) => e.setName.toLowerCase().includes(term));
  }, [editions, searchInput]);

  if (storeError) return <p className="error">{storeError}</p>;
  if (!store) return <p className="empty">Carregando...</p>;

  return (
    <section className="section">
      <div className="store-top-bar">
        <Link to="/lojas" className="btn btn-ghost btn-sm">
          ← Ver todas as lojas e vendedores
        </Link>
        <button
          type="button"
          className="store-reviews-btn"
          onClick={() => setReviewsOpen(true)}
        >
          <span className="store-reviews-btn-star" aria-hidden="true">★</span>
          <span>Avaliações</span>
          {store.ratingCount > 0 ? (
            <span className="store-reviews-btn-badge">
              {store.ratingAvg.toFixed(1)} · {store.ratingCount}
            </span>
          ) : (
            <span className="store-reviews-btn-badge is-empty">0</span>
          )}
        </button>
      </div>
      <header className="store-head card">
        <span className="store-icon lg">{store.logoUrl ? <img src={store.logoUrl} alt="" /> : <ShopIcon />}</span>
        <div>
          <div className="store-name-row">
            <h1>{store.name}</h1>
            {store.isOfficial && <span className="official-badge lg">Oficial</span>}
          </div>
          {sellerGames.length > 0 && (
            <div className="store-game-badges">
              {sellerGames.map((g) => (
                <span key={g.id} className="product-row-game-badge">{'icon' in g ? `${g.icon} ` : ''}{g.label}</span>
              ))}
            </div>
          )}
          <p className="muted">
            {store.city}{store.state ? ` - ${store.state}` : ''} · vendedor desde {new Date(store.createdAt).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
          </p>
        </div>
        <button type="button" className="btn btn-ghost store-share" onClick={onShare}>{shareLabel}</button>
      </header>

      <div className="stats store-stats">
        <div className="stat"><span className="stat-head">Produtos ativos</span><strong>{store.products.length}</strong></div>
        <div className="stat"><span className="stat-head">Cartas vendidas</span><strong>{store.totalSold}</strong></div>
        <div className="stat"><span className="stat-head">Vendedor desde</span><strong>{new Date(store.createdAt).getFullYear()}</strong></div>
      </div>

      {store.bio && (
        <div className="panel card store-bio">
          <div className="panel-head"><h3>Sobre a loja</h3></div>
          <p>{store.bio}</p>
        </div>
      )}

      {/* Busca dedicada dentro da loja + abas (Avulsas / Produtos / Edições) na mesma linha */}
      <div className="store-search-bar card">
        <div className="sellers-search-wrap">
          <SearchIcon />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              tab === 'produtos'
                ? `Buscar boosters, boxes ou acessórios em ${store.name}...`
                : tab === 'edicoes'
                  ? `Buscar edição em ${store.name}...`
                  : `Buscar carta, coleção ou número em ${store.name}...`
            }
            aria-label={`Buscar dentro da loja ${store.name}`}
          />
          {searchInput && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearchInput('');
                setFilter({ q: '' });
              }}
              aria-label="Limpar busca na loja"
            >
              ✕
            </button>
          )}
        </div>

        <div className="store-tabs-row" role="tablist" aria-label="Categorias da loja">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`chip ${tab === t.id ? 'on' : ''}`}
              onClick={() => setFilter({ tab: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="store-catalog-body">
      {tab === 'edicoes' ? (
        <>
          {editionsError && <p className="error">{editionsError}</p>}
          {editionsLoading ? (
            <p className="empty">Carregando...</p>
          ) : editionsError ? null : filteredEditions.length === 0 ? (
            <p className="empty">
              {searchInput.trim()
                ? 'Nenhuma edição encontrada para esta busca.'
                : 'Este vendedor ainda não tem edições cadastradas.'}
            </p>
          ) : (
            <div className="chip-row">
              {filteredEditions.map((e) => (
                <button key={e.setName} type="button" className="chip" onClick={() => setFilter({ tab: 'avulsas', setName: e.setName })}>
                  {e.setName}<span className="chip-count">{e.count}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {tab === 'avulsas' && setName && (
            <div className="chip-row">
              <button type="button" className="chip chip-clear" onClick={() => setFilter({ setName: '' })}>Edição: {setName} ✕</button>
            </div>
          )}

          <div className="catalog-bar">
            <span className="result-count">{loading ? 'Buscando...' : `${total} ${total === 1 ? 'produto' : 'produtos'}`}</span>
            <div className="catalog-controls">
              {sellerGames.length > 1 && (
                <label className="select-wrap">
                  <select value={game} onChange={(e) => setFilter({ game: e.target.value })} aria-label="Filtrar por jogo">
                    <option value="">Todos os jogos</option>
                    {sellerGames.map((g) => (
                      <option key={g.id} value={g.id}>
                        {'icon' in g ? `${g.icon} ` : ''}{g.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              {tab !== 'produtos' && (
                <>
                  <label className="select-wrap">
                    <select value={variant} onChange={(e) => setFilter({ variant: e.target.value })} aria-label="Filtrar por versão">
                      <option value="">Qualquer versão</option>
                      {VARIANTS.map((v) => <option key={v} value={v}>{VARIANT_LABEL[v]}</option>)}
                    </select>
                    <ChevronDown />
                  </label>
                  <label className="select-wrap">
                    <select value={condition} onChange={(e) => setFilter({ condition: e.target.value })}>
                      <option value="">Qualquer condição</option>
                      {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
                    </select>
                    <ChevronDown />
                  </label>
                  <label className="select-wrap">
                    <select value={rarity} onChange={(e) => setFilter({ rarity: e.target.value })}>
                      <option value="">Qualquer raridade</option>
                      {RARITIES.map((r) => <option key={r} value={r}>{RARITY_LABEL[r]}</option>)}
                    </select>
                    <ChevronDown />
                  </label>
                </>
              )}
              <label className="select-wrap">
                <select value={sort} onChange={(e) => setFilter({ sort: e.target.value })}>
                  {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <ChevronDown />
              </label>
            </div>
          </div>

          {listError && <p className="error">{listError}</p>}
          {loading ? (
            <p className="empty">Carregando...</p>
          ) : products.length === 0 ? (
            <p className="empty">Este vendedor ainda não tem produtos ativos com esses filtros.</p>
          ) : (
            <>
              <div className="grid-4">
                {products.map((p) => <ProductCard key={p.id} product={p} />)}
              </div>
              {pages > 1 && (
                <nav className="pager" aria-label="Paginação">
                  <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>← Anterior</button>
                  <span className="muted">Página {page} de {pages}</span>
                  <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => goToPage(page + 1)}>Próxima →</button>
                </nav>
              )}
            </>
          )}
        </>
      )}
      </div>

      {reviewsOpen && (
        <Modal
          labelledBy="store-reviews-modal-title"
          onClose={() => setReviewsOpen(false)}
          overlayClassName="review-modal-overlay"
          panelClassName="store-reviews-modal-panel"
        >
          <div className="srm-wrap">
            <header className="srm-hero">
              <span className="srm-hero-glow" aria-hidden="true" />
              <div className="srm-hero-top">
                <span className="srm-avatar" aria-hidden="true">
                  {store.logoUrl ? <img src={store.logoUrl} alt="" /> : <ShopIcon />}
                </span>
                <div className="srm-hero-info">
                  <span className="srm-kicker">Reputação verificada</span>
                  <h2 id="store-reviews-modal-title" className="srm-title">
                    {store.name}
                  </h2>
                </div>
              </div>

              <div className="srm-score-banner">
                {store.ratingCount > 0 ? (
                  <>
                    <div className="srm-score-main">
                      <strong className="srm-score-num">{store.ratingAvg.toFixed(1)}</strong>
                      <div className="srm-score-stars">
                        <StarDisplay value={store.ratingAvg} size={18} />
                        <span>
                          {store.ratingCount} avaliaç{store.ratingCount === 1 ? 'ão' : 'ões'}
                        </span>
                      </div>
                    </div>

                    {store.detailedRatingCount > 0 && (
                      <div className="srm-criteria">
                        <div className="srm-criterion">
                          <span className="srm-criterion-label">Eficiência no envio</span>
                          <div className="srm-criterion-stars">
                            <StarDisplay value={store.shippingRatingAvg} size={14} />
                            <strong>{store.shippingRatingAvg.toFixed(1)}</strong>
                          </div>
                        </div>
                        <div className="srm-criterion">
                          <span className="srm-criterion-label">Embalagem</span>
                          <div className="srm-criterion-stars">
                            <StarDisplay value={store.packagingRatingAvg} size={14} />
                            <strong>{store.packagingRatingAvg.toFixed(1)}</strong>
                          </div>
                        </div>
                        <div className="srm-criterion">
                          <span className="srm-criterion-label">Exatidão do envio</span>
                          <div className="srm-criterion-stars">
                            <StarDisplay value={store.accuracyRatingAvg} size={14} />
                            <strong>{store.accuracyRatingAvg.toFixed(1)}</strong>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="srm-score-empty">Esta loja ainda não possui avaliações registradas.</p>
                )}
              </div>
            </header>

            <div className="srm-body">
              {reviewsTotal === 0 ? (
                <div className="srm-empty">
                  <span className="srm-empty-star" aria-hidden="true">★</span>
                  <strong>Nenhuma avaliação ainda</strong>
                  <p className="muted small">
                    Assim que compradores confirmarem entregas desta loja, as avaliações aparecerão aqui.
                  </p>
                </div>
              ) : (
                <>
                  <div className="srm-list-head">
                    <h3>Comentários dos compradores</h3>
                    <span className="srm-list-count">{reviewsTotal}</span>
                  </div>
                  <div className="srm-list">
                    {reviews.map((r) => (
                      <article key={r.id} className="srm-review-card">
                        <div className="srm-review-head">
                          <div className="srm-review-author">
                            <span className="srm-review-initial" aria-hidden="true">
                              {(r.buyerName || '?').trim().charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <strong>{r.buyerName}</strong>
                              <span className="srm-review-date">
                                {new Date(r.createdAt).toLocaleDateString('pt-BR')}
                              </span>
                            </div>
                          </div>
                          <StarDisplay value={r.stars} size={15} />
                        </div>
                        {r.comment && <p className="srm-review-comment">{r.comment}</p>}
                      </article>
                    ))}
                  </div>
                  {reviewsPages > 1 && (
                    <nav className="pager srm-pager" aria-label="Paginação de avaliações">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={reviewsPage <= 1}
                        onClick={() => setReviewsPage((p) => p - 1)}
                      >
                        ← Anterior
                      </button>
                      <span className="muted small">Página {reviewsPage} de {reviewsPages}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={reviewsPage >= reviewsPages}
                        onClick={() => setReviewsPage((p) => p + 1)}
                      >
                        Próxima →
                      </button>
                    </nav>
                  )}
                </>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
