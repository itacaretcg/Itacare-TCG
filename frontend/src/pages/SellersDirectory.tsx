import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api,
  EXTENDED_GAMES,
  TOP_GAMES,
  type PublicSeller,
} from '../lib/api';
import PageTitle from '../components/PageTitle';
import { ChevronDown, SearchIcon, ShopIcon } from '../components/Icons';
import { StarDisplay } from '../components/StarRating';

const ALL_GAMES = [...TOP_GAMES, ...EXTENDED_GAMES];
const GAME_MAP = new Map<string, { label: string; icon?: string }>(
  ALL_GAMES.map((g) => [g.id, { label: g.label, icon: 'icon' in g ? g.icon : undefined }]),
);

const SORTS = [
  { id: 'featured', label: 'Em destaque' },
  { id: 'products', label: 'Mais anúncios' },
  { id: 'sales', label: 'Mais vendas' },
  { id: 'rating', label: 'Melhor avaliação' },
  { id: 'newest', label: 'Mais recentes' },
];

export default function SellersDirectory() {
  const [params, setParams] = useSearchParams();
  const qParam = params.get('q') ?? '';
  const game = params.get('game') ?? '';
  const sort = params.get('sort') ?? 'featured';

  const [searchInput, setSearchInput] = useState(qParam);
  const [sellers, setSellers] = useState<PublicSeller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Lojas e Vendedores | Itacaré TCG';
  }, []);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  // Debounce suave da busca para não disparar request a cada tecla
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() === qParam.trim()) return;
      const next = new URLSearchParams(params);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      setParams(next, { replace: true });
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setLoading(true);
    setError('');
    api
      .sellers({
        q: qParam || undefined,
        game: game || undefined,
        sort: sort || undefined,
      })
      .then((list) => setSellers(list))
      .catch((e: Error) => setError(e.message || 'Não foi possível carregar as lojas.'))
      .finally(() => setLoading(false));
  }, [qParam, game, sort]);

  const setFilter = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next);
  };

  return (
    <section className="section">
      <PageTitle
        icon={<ShopIcon />}
        title="Lojas e Vendedores"
        subtitle="Encontre colecionadores e lojas da comunidade, veja reputação e busque cartas direto dentro de cada loja."
        backTo="/"
      />

      <div className="sellers-toolbar card">
        <div className="sellers-search-wrap">
          <SearchIcon />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar vendedor por nome, cidade, estado ou descrição..."
            aria-label="Buscar vendedores"
          />
          {searchInput && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearchInput('');
                setFilter({ q: '' });
              }}
              aria-label="Limpar busca"
            >
              ✕
            </button>
          )}
        </div>

        <div className="sellers-filters-row">
          <label className="select-wrap">
            <select value={game} onChange={(e) => setFilter({ game: e.target.value })} aria-label="Filtrar por jogo">
              <option value="">Todos os jogos</option>
              {ALL_GAMES.map((g) => (
                <option key={g.id} value={g.id}>
                  {'icon' in g ? `${g.icon} ` : ''}{g.label}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>

          <label className="select-wrap">
            <select value={sort} onChange={(e) => setFilter({ sort: e.target.value })} aria-label="Ordenar lojas">
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </div>
      </div>

      <div className="result-count-wrap">
        <span className="result-count">
          {loading
            ? 'Buscando lojas...'
            : `${sellers.length} ${sellers.length === 1 ? 'vendedor encontrado' : 'vendedores encontrados'}`}
        </span>
      </div>

      {error && <p className="error center">{error}</p>}

      {!loading && !error && sellers.length === 0 ? (
        <div className="center empty-state">
          <span className="empty-icon"><ShopIcon /></span>
          <h3>Nenhum vendedor encontrado</h3>
          <p className="muted">Tente buscar por outro nome ou cidade, ou limpe os filtros.</p>
          {(qParam || game) && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setSearchInput('');
                setParams({});
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="sellers-grid">
          {sellers.map((s) => {
            const gameBadges = (s.games ?? [])
              .map((id) => ({ id, info: GAME_MAP.get(id) }))
              .filter((x) => Boolean(x.info))
              .slice(0, 4);

            return (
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
                      {s.city || 'Brasil'}{s.state ? ` - ${s.state}` : ''}
                    </span>
                  </div>
                </div>

                {(s.ratingCount ?? 0) > 0 && (
                  <div className="seller-profile-rating">
                    <StarDisplay value={s.ratingAvg ?? 0} size={14} />
                    <span className="muted small">
                      {(s.ratingAvg ?? 0).toFixed(1)} ({s.ratingCount})
                    </span>
                  </div>
                )}

                {s.bio && <p className="seller-profile-bio">{s.bio}</p>}

                {gameBadges.length > 0 && (
                  <div className="seller-profile-games">
                    {gameBadges.map(({ id, info }) => (
                      <span key={id} className="product-row-game-badge">
                        {info?.icon ? `${info.icon} ` : ''}{info?.label}
                      </span>
                    ))}
                  </div>
                )}

                <div className="seller-profile-stats">
                  <span><strong>{s.productCount ?? 0}</strong> anúncios ativos</span>
                  <span><strong>{s.totalSold ?? 0}</strong> vendas</span>
                </div>

                <span className="btn btn-blue btn-sm seller-profile-cta">
                  Visitar loja →
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
