import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  TCG_SHOWCASE,
  TOP_GAMES,
  type PokemonEditionSummary,
  type TcgShowcaseItem,
} from '../lib/api';

function GameSetMedia({
  logo,
  displayName,
  gameIcon,
  gameCode,
}: {
  logo?: string | null;
  displayName: string;
  gameIcon: string;
  gameCode: string;
}) {
  const [hasError, setHasError] = useState(false);

  if (logo && !hasError) {
    return (
      <div className="game-set-logo-wrap">
        <img
          src={logo}
          alt={displayName}
          loading="lazy"
          className="game-set-logo-img"
          onError={() => setHasError(true)}
        />
      </div>
    );
  }

  return (
    <div className="game-set-fallback-art">
      <span className="game-set-fallback-icon">{gameIcon}</span>
      <span className="game-set-fallback-code">{gameCode}</span>
    </div>
  );
}

export default function GameSets() {
  const { game: urlGame } = useParams<{ game?: string }>();
  const navigate = useNavigate();
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false);
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(true);

  const checkTabsScroll = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setCanScrollTabsLeft(el.scrollLeft > 6);
    setCanScrollTabsRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  };

  const scrollTabs = (direction: 'left' | 'right') => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const amount = Math.max(200, Math.floor(el.clientWidth * 0.6));
    el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    checkTabsScroll();
    el.addEventListener('scroll', checkTabsScroll, { passive: true });
    window.addEventListener('resize', checkTabsScroll);
    return () => {
      el.removeEventListener('scroll', checkTabsScroll);
      window.removeEventListener('resize', checkTabsScroll);
    };
  }, []);

  // Garante que o jogo selecionado seja válido; padrão 'pokemon'
  // Suporta também URLs com sub-jogos (ex: dbsmasters -> Dragon Ball Super com Masters selecionado)
  const activeGameMeta = useMemo(() => {
    if (!urlGame) return TCG_SHOWCASE[0];
    const lower = urlGame.toLowerCase();
    const direct = TCG_SHOWCASE.find((g) => g.id.toLowerCase() === lower);
    if (direct) return direct;
    const parent = TCG_SHOWCASE.find((g) =>
      g.subGames?.some((sg) => sg.id.toLowerCase() === lower)
    );
    if (parent) return parent;

    // Se o jogo não existe na lista oficial de TCGs, retorna null (não inventa jogo fantasma)
    return null;
  }, [urlGame]);

  const activeGameId = activeGameMeta?.id || '';

  const [selectedSubGame, setSelectedSubGame] = useState<string | null>(() => {
    if (!activeGameMeta) return null;
    if (!urlGame) return null;
    const lower = urlGame.toLowerCase();
    const isSub = activeGameMeta.subGames?.find((sg) => sg.id.toLowerCase() === lower);
    if (isSub) return isSub.id;
    return activeGameMeta.subGames && activeGameMeta.subGames.length > 0
      ? activeGameMeta.subGames[0].id
      : null;
  });

  // Atualiza sub-jogo ao navegar entre jogos diferentes
  useEffect(() => {
    if (!activeGameMeta) {
      setSelectedSubGame(null);
      return;
    }
    if (activeGameMeta.subGames && activeGameMeta.subGames.length > 0) {
      const lower = urlGame?.toLowerCase();
      const match = activeGameMeta.subGames.find((sg) => sg.id.toLowerCase() === lower);
      setSelectedSubGame(match ? match.id : activeGameMeta.subGames[0].id);
    } else {
      setSelectedSubGame(null);
    }
  }, [activeGameMeta, urlGame]);

  const effectiveGameId = selectedSubGame || activeGameId;
  const currentSubGame = useMemo(() => {
    return activeGameMeta?.subGames?.find((sg) => sg.id === effectiveGameId);
  }, [activeGameMeta, effectiveGameId]);

  const heroBannerUrl = currentSubGame?.bannerUrl || activeGameMeta?.bannerUrl;
  const heroBannerPosition = currentSubGame?.bannerPosition || activeGameMeta?.bannerPosition;

  const [sets, setSets] = useState<PokemonEditionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Busca as coleções do jogo ativo ou do sub-jogo selecionado
  useEffect(() => {
    if (!activeGameMeta) {
      setSets([]);
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .searchSets('', effectiveGameId)
      .then((res) => {
        if (!cancelled) {
          setSets(res.items || []);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message || 'Erro ao carregar coleções.');
          setSets([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeGameMeta, effectiveGameId]);

  // Filtra por termo de busca localmente com resposta instantânea
  const filteredSets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sets;
    return sets.filter((s) => {
      const name = (s.name || '').toLowerCase();
      const pt = (s.namePt || '').toLowerCase();
      const en = (s.nameEn || '').toLowerCase();
      const code = (s.code || '').toLowerCase();
      return name.includes(q) || pt.includes(q) || en.includes(q) || code.includes(q);
    });
  }, [sets, searchQuery]);

  return (
    <div className="game-sets-page">
      {/* Abas superiores com troca de jogo estilo Jornada Games */}
      <nav className="game-tabs-bar" aria-label="Navegar por jogo">
        <div className="game-tabs-wrapper">
          <button
            type="button"
            className="game-tabs-nav-btn prev"
            onClick={() => scrollTabs('left')}
            disabled={!canScrollTabsLeft}
            aria-label="Rolar jogos para a esquerda"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div ref={tabsScrollRef} className="game-tabs-scroll">
            {TCG_SHOWCASE.map((g: TcgShowcaseItem) => {
              const isActive = g.id === activeGameId;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`game-tab-pill ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setSearchQuery('');
                    navigate(`/colecoes/${g.id}`);
                  }}
                  style={isActive ? ({ ['--tab-color' as string]: g.accentColor } as React.CSSProperties) : undefined}
                >
                  <span className="game-tab-icon">{g.icon}</span>
                  <span className="game-tab-name">{g.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="game-tabs-nav-btn next"
            onClick={() => scrollTabs('right')}
            disabled={!canScrollTabsRight}
            aria-label="Rolar jogos para a direita"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </nav>

      {/* Se o jogo for inválido / inexistente na URL */}
      {!activeGameMeta ? (
        <div className="no-offers-banner card" style={{ marginTop: '1.5rem' }}>
          <div className="no-offers-art">
            <img src="/logo.png" alt="Lugia Itacaré TCG" className="no-offers-mascot" />
          </div>
          <div className="no-offers-body">
            <span className="no-offers-badge">Jogo não encontrado</span>
            <h2>Card Game não encontrado</h2>
            <p>
              Não encontramos nenhum TCG oficial cadastrado com o endereço <strong>"{urlGame}"</strong>.
              Navegue pelos 21 card games oficiais na barra acima ou explore as coleções de Pokémon TCG.
            </p>
            <div className="no-offers-btns" style={{ marginTop: '1.25rem' }}>
              <Link to="/colecoes/pokemon" className="btn btn-gold btn-lg">
                ⚡ Ver coleções de Pokémon TCG
              </Link>
              <Link to="/" className="btn btn-outline">
                Voltar ao Início
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Header do Jogo Ativo */}
          <div className="game-sets-hero" style={{ ['--accent' as string]: activeGameMeta.accentColor }}>
        {heroBannerUrl && (
          <div className="game-sets-hero-bg">
            <img
              src={heroBannerUrl}
              alt={activeGameMeta.name}
              className="game-sets-hero-img"
              style={heroBannerPosition ? { objectPosition: heroBannerPosition } : undefined}
              onError={(e) => {
                // Se a imagem falhar por qualquer motivo, oculta suavemente
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="game-sets-hero-overlay" />
          </div>
        )}

        <div className="game-sets-hero-content">
          <div className="game-sets-hero-badge">
            <span className="game-sets-hero-icon" aria-hidden>{activeGameMeta.icon}</span>
            <span>{currentSubGame?.badge || activeGameMeta.badge || 'TCG'}</span>
          </div>
          <h1 className="game-sets-hero-title">
            Sets e Coleções de {activeGameMeta.name}
            {currentSubGame ? ` · ${currentSubGame.name}` : ''}
          </h1>
          <p className="game-sets-hero-subtitle">
            {loading
              ? 'Carregando coleções oficiais...'
              : `${sets.length} coleç${sets.length === 1 ? 'ão' : 'ões'} encontrada${sets.length === 1 ? '' : 's'}. Selecione um set para ver todas as cartas.`}
          </p>
        </div>
      </div>

      {/* Sub-abas de modalidade / versão para jogos unificados (Dragon Ball Super, Star Wars) */}
      {activeGameMeta.subGames && activeGameMeta.subGames.length > 0 && (
        <div className="game-sub-tabs-wrapper">
          <span className="game-sub-tabs-label">Formato / Versão:</span>
          <div className="game-sub-tabs" role="tablist" aria-label={`Formatos de ${activeGameMeta.name}`}>
            {activeGameMeta.subGames.map((sg) => {
              const isSelected = effectiveGameId === sg.id;
              return (
                <button
                  key={sg.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`game-sub-tab-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedSubGame(sg.id);
                  }}
                  style={isSelected ? ({ ['--sub-accent' as string]: activeGameMeta.accentColor } as React.CSSProperties) : undefined}
                >
                  <span className="game-sub-tab-dot" aria-hidden>●</span>
                  <span className="game-sub-tab-name">{sg.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Barra de Filtro de Busca */}
      <div className="game-sets-toolbar">
        <div className="game-sets-search-box">
          <svg
            className="game-sets-search-icon"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            className="game-sets-search-input"
            placeholder={`Buscar em ${activeGameMeta.name} por nome ou código (ex: 151, OP-05, Reinado Delta...)`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="game-sets-clear-btn"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar busca"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Estado de Carregamento */}
      {loading && (
        <div className="game-sets-loading-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="game-set-skeleton-card" />
          ))}
        </div>
      )}

      {/* Erro */}
      {!loading && error && (
        <div className="game-sets-error-box">
          <p className="error">{error}</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setLoading(true);
              api
                .searchSets('', activeGameId)
                .then((res) => setSets(res.items || []))
                .catch((e: Error) => setError(e.message))
                .finally(() => setLoading(false));
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Vazio */}
      {!loading && !error && filteredSets.length === 0 && (
        <div className="game-sets-empty-box">
          <span className="game-sets-empty-icon">🔍</span>
          <h3>Nenhuma coleção encontrada</h3>
          <p>
            {searchQuery
              ? `Nenhum set correspondeu ao termo "${searchQuery}". Tente outro nome ou código.`
              : `Não encontramos sets cadastrados para ${activeGameMeta.name} no momento.`}
          </p>
          {searchQuery && (
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() => setSearchQuery('')}
            >
              Limpar busca
            </button>
          )}
        </div>
      )}

      {/* Grade de Sets */}
      {!loading && !error && filteredSets.length > 0 && (
        <div className="game-sets-grid">
          {filteredSets.map((s) => {
            const setRef = s.setRef || s.id;
            const displayName = s.namePt || s.nameEn || s.name;
            const logo = s.logoUrl || s.symbolUrl;

            return (
              <article key={s.id} className="game-set-card">
                {/* Visual do Set (Logo ou Imagem de Fundo) */}
                <Link
                  to={`/busca/colecao/${encodeURIComponent(setRef)}`}
                  className="game-set-card-media"
                  aria-label={`Ver cartas de ${displayName}`}
                >
                  <GameSetMedia
                    logo={logo}
                    displayName={displayName}
                    gameIcon={activeGameMeta.icon}
                    gameCode={s.code || activeGameMeta.id.toUpperCase()}
                  />

                  {s.code && (
                    <span className="game-set-code-badge">
                      {s.code}
                    </span>
                  )}
                </Link>

                {/* Conteúdo do Set */}
                <div className="game-set-card-body">
                  <div className="game-set-meta-row">
                    {typeof s.totalCards === 'number' && s.totalCards > 0 && (
                      <span className="game-set-cards-count">
                        {s.totalCards} carta{s.totalCards === 1 ? '' : 's'}
                      </span>
                    )}
                    {s.releaseDate && (
                      <span className="game-set-release-date">
                        {s.releaseDate.slice(0, 4)}
                      </span>
                    )}
                  </div>

                  <h3 className="game-set-title">
                    <Link to={`/busca/colecao/${encodeURIComponent(setRef)}`} title={displayName}>
                      {displayName}
                    </Link>
                  </h3>

                  {s.nameEn && s.namePt && s.namePt !== s.nameEn && (
                    <p className="game-set-subtitle">{s.nameEn}</p>
                  )}

                  {/* Ações */}
                  <div className="game-set-actions">
                    <Link
                      to={`/busca/colecao/${encodeURIComponent(setRef)}`}
                      className="game-set-btn-primary"
                    >
                      <span>Ver cartas da coleção</span>
                      <span aria-hidden>→</span>
                    </Link>

                    <Link
                      to={`/produtos?game=${effectiveGameId}&q=${encodeURIComponent(displayName)}`}
                      className="game-set-btn-secondary"
                      title="Ver anúncios à venda desta coleção"
                    >
                      Comprar agora
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}

