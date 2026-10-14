import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, CONDITION_LABEL, type CardType, type Condition, type Product } from '../lib/api';
import ProductCard from '../components/ProductCard';
import { ChevronDown, TagIcon } from '../components/Icons';
import PageTitle from '../components/PageTitle';
import { TypeStrip } from './Home';

const CATEGORIES = [
  { id: '', label: 'Todos' },
  { id: 'single', label: 'Single Cards' },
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

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const type = params.get('type') ?? '';
  const condition = params.get('condition') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const minPrice = params.get('minPrice') ?? '';
  const maxPrice = params.get('maxPrice') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;

  useEffect(() => setPriceDraft({ min: minPrice, max: maxPrice }), [minPrice, maxPrice]);

  useEffect(() => {
    setLoading(true);
    api
      .products({ q, category, type, condition, sort, minPrice, maxPrice, page, limit: 24 })
      .then((r) => {
        setProducts(r.items);
        setTotal(r.total);
        setPages(r.pages);
        setError('');
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [q, category, type, condition, sort, minPrice, maxPrice, page]);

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

  const activeFilters = [
    q && { key: 'q', label: `Busca: ${q}` },
    condition && { key: 'condition', label: CONDITION_LABEL[condition as Condition] },
    (minPrice || maxPrice) && { key: 'price', label: `R$ ${minPrice || '0'} – ${maxPrice || '∞'}` },
  ].filter(Boolean) as { key: string; label: string }[];

  const clearFilter = (key: string) => {
    if (key === 'price') return setFilter({ minPrice: '', maxPrice: '' });
    setFilter({ [key]: '' });
  };

  return (
    <section className="section">
      <PageTitle
        icon={<TagIcon />}
        title={category ? CATEGORIES.find((c) => c.id === category)?.label : 'Todos os produtos'}
        subtitle="Cartas, boosters, boxes e acessórios de vendedores de Itacaré e região."
      />
      <div className="tabs">
        {CATEGORIES.map((c) => (
          <button key={c.id} className={category === c.id ? 'tab on' : 'tab'} onClick={() => setFilter({ category: c.id })}>
            {c.label}
          </button>
        ))}
      </div>
      <TypeStrip active={type} onPick={(t: CardType) => setFilter({ type: type === t ? '' : t })} />

      <div className="catalog-bar">
        <p className="muted result-count">{loading ? 'Buscando...' : `${total} ${total === 1 ? 'produto' : 'produtos'}`}</p>
        <div className="catalog-controls">
          <label className="select-wrap">
            <select value={condition} onChange={(e) => setFilter({ condition: e.target.value })}>
              <option value="">Qualquer condição</option>
              {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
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
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="chip-row">
          {activeFilters.map((f) => (
            <button key={f.key} className="chip" onClick={() => clearFilter(f.key)}>{f.label} ✕</button>
          ))}
          <button className="link plain" onClick={() => setParams({})}>limpar tudo</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {loading ? (
        <p className="empty">Carregando...</p>
      ) : products.length === 0 ? (
        <p className="empty">Nenhum produto encontrado com esses filtros.</p>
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
    </section>
  );
}
