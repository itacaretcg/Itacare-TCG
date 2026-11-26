import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fetchAuctions, fetchAuctionSpoilers, type PublicAuction, type PublicAuctionSpoiler } from '../services/auctionService';
import { calculateTimeLeft } from '../hooks/useAuctionStream';
import { brl, TOP_GAMES, EXTENDED_GAMES } from '../lib/api';
import { useAuth } from '../lib/auth';
import ImageZoom from '../components/ImageZoom';

function getGameLabel(gameId?: string) {
  const allGames = [...TOP_GAMES, ...EXTENDED_GAMES];
  const found = allGames.find((g) => g.id === gameId);
  if (!found) return gameId || 'Pokémon';
  return 'icon' in found ? `${found.icon} ${found.label}` : found.label;
}

function AuctionCard({ auction }: { auction: PublicAuction }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTimeLeft(auction.endTime));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft(auction.endTime));
    }, 1000);
    return () => clearInterval(timer);
  }, [auction.endTime]);

  const isEndingSoon = !timeLeft.isOver && timeLeft.rawMs < 1000 * 60 * 10;
  const isLive = auction.status === 'active';

  const timerText = timeLeft.isOver
    ? 'Encerrado'
    : `${String(timeLeft.hours).padStart(2, '0')}:${String(timeLeft.minutes).padStart(2, '0')}:${String(
        timeLeft.seconds
      ).padStart(2, '0')}`;

  return (
    <article className="card product-card">
      <Link to={`/leiloes/${auction.id}`} className="product-card-media" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="thumb-wrap" style={{ position: 'relative', overflow: 'hidden', borderRadius: 14 }}>
          {auction.photos[0] ? (
            <img
              src={auction.photos[0]}
              alt={auction.title}
              className="thumb-image"
              style={{
                width: '100%',
                height: 220,
                objectFit: 'contain',
                padding: '8px',
                background: '#f8fafc',
              }}
              loading="lazy"
            />
          ) : (
            <div
              style={{
                width: '100%',
                height: 220,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '3rem',
                background: '#f1f5f9',
              }}
            >
              🃏
            </div>
          )}

          {/* Badges superiores */}
          <span className="product-card-game-badge">
            {getGameLabel(auction.game)}
          </span>
          <span
            className="cond-tag"
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 6,
            }}
          >
            {auction.condition}
          </span>
        </div>

        {/* Barra de Status e Cronômetro */}
        <div className="auction-card-status-bar">
          {isLive ? (
            <>
              <span className="auction-live-tag">
                <span className="auction-live-dot" /> AO VIVO
              </span>
              <span className={`timer ${isEndingSoon ? 'ending' : ''}`}>
                ⏱️ {timerText}
              </span>
            </>
          ) : auction.status === 'scheduled' ? (
            <>
              <span className="cond-tag" style={{ background: '#e0f2fe', color: '#0369a1' }}>
                📅 Em Breve
              </span>
              <span className="muted small">Aguardando início</span>
            </>
          ) : (
            <>
              <span className="muted small" style={{ fontWeight: 600 }}>
                Encerrado
              </span>
              <span className="muted small">Finalizado</span>
            </>
          )}
        </div>

        {/* Informações da Carta */}
        <div className="product-card-body" style={{ marginTop: 8 }}>
          {auction.setName && (
            <p className="kicker" style={{ fontSize: '0.72rem', marginBottom: 2 }}>
              {auction.setName}
            </p>
          )}
          <h3 title={auction.title} style={{ margin: '4px 0 8px', fontSize: '1rem' }}>
            {auction.title}
          </h3>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
            <div>
              <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--muted)', display: 'block', fontWeight: 700 }}>
                {auction.totalBids === 0 ? 'Lance Inicial' : 'Maior Lance'}
              </span>
              <p className="price" style={{ margin: 0, fontWeight: 800 }}>
                {brl(auction.currentPrice)}
              </p>
            </div>
            <span className="muted small" style={{ fontWeight: 600 }}>
              {auction.totalBids} {auction.totalBids === 1 ? 'lance' : 'lances'}
            </span>
          </div>

          <div style={{ marginTop: 12 }}>
            <span className={`btn btn-block ${isLive ? 'btn-gold' : 'btn-outline'}`} style={{ fontSize: '0.85rem', padding: '8px 12px' }}>
              {isLive ? 'Participar do Leilão' : 'Ver Detalhes'}
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}

export default function AuctionsPage() {
  const { user } = useAuth();
  const [mainTab, setMainTab] = useState<'auctions' | 'spoilers'>('auctions');
  const [statusTab, setStatusTab] = useState<'all' | 'active' | 'scheduled' | 'ended'>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [auctions, setAuctions] = useState<PublicAuction[]>([]);
  const [spoilers, setSpoilers] = useState<PublicAuctionSpoiler[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAuctionSpoilers()
      .then((res) => setSpoilers(res.spoilers || []))
      .catch((err) => console.error('Falha ao carregar spoilers de leilão:', err));
  }, []);

  useEffect(() => {
    let isCancelled = false;
    setLoading(true);

    fetchAuctions({ status: statusTab, game: gameFilter, limit: 30 })
      .then((res) => {
        if (!isCancelled) {
          setAuctions(res.auctions);
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar leilões:', err);
      })
      .finally(() => {
        if (!isCancelled) setLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [statusTab, gameFilter]);

  // Trava de Manutenção para usuários comuns enquanto o recurso está sendo finalizado
  if (user?.role !== 'admin') {
    return (
      <section className="section" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="card" style={{ maxWidth: 560, padding: '40px 28px', textAlign: 'center', margin: '40px auto', borderRadius: 20, boxShadow: '0 8px 32px rgba(10,50,90,0.08)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: 12 }}>🔨✨</div>
          <span className="cond-tag" style={{ background: '#fef3c7', color: '#92400e', fontWeight: 700, padding: '4px 12px', fontSize: '0.8rem', borderRadius: 8 }}>
            🛠️ EM MANUTENÇÃO & DESENVOLVIMENTO
          </span>
          <h2 style={{ margin: '14px 0 8px', color: 'var(--ink)' }}>Arena de Leilões Itacaré TCG</h2>
          <p className="muted" style={{ lineHeight: 1.6, fontSize: '0.95rem' }}>
            Nossa arena de leilões ao vivo está sendo afinada com sistema autônomo de lances (Proxy Bidding), cronômetro dinâmico e spoilers exclusivos. O acesso está temporariamente reservado para testes da equipe.
          </p>
          <div style={{ marginTop: 20, padding: '12px 16px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.84rem', color: 'var(--muted)' }}>
            🔒 <strong>Em breve:</strong> Fique de olho no catálogo e em nossas novidades para participar dos primeiros leilões!
          </div>
          <div style={{ marginTop: 24 }}>
            <Link to="/produtos" className="btn btn-blue" style={{ padding: '10px 22px' }}>
              Explorar Catálogo de Cartas
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      {/* Banner de Topo com Tema Tropical e Lugia Colecionador Flutuando ao Lado Direito */}
      <div className="auction-hero-box">
        <div className="auction-hero-content">
          <span
            className="auction-live-tag"
            style={{ background: 'rgba(255,255,255,0.22)', border: '1px solid rgba(255,255,255,0.4)', color: '#fff' }}
          >
            🔨 LEILÕES OFICIAIS ITACARÉ TCG
          </span>
          <h1>Leilões de Cartas Raras</h1>
          <p>
            Disputa transparente e 100% autônoma pelo site com Proxy Bidding (lances automáticos),
            proteção anti-sniping contra bots e garantia de autenticidade com envio protegido.
          </p>
        </div>
        <div className="auction-hero-mascot">
          <img
            src="/artes/lugia-card.jpg"
            alt="Lugia Colecionador com Carta"
            className="auction-lugia-art"
            title="Mascote Oficial dos Leilões Itacaré TCG"
          />
        </div>
      </div>

      {/* Abas Principais: Lotes em Leilão vs Spoilers */}
      <div className="chip-row" style={{ margin: '0 0 24px', gap: 10 }}>
        <button
          type="button"
          className={`chip ${mainTab === 'auctions' ? 'on' : ''}`}
          onClick={() => setMainTab('auctions')}
          style={{ fontSize: '0.95rem', padding: '10px 20px', fontWeight: 700 }}
        >
          🔨 Lotes em Leilão {auctions.length > 0 && <span style={{ opacity: 0.75, marginLeft: 4 }}>({auctions.length})</span>}
        </button>
        <button
          type="button"
          className={`chip ${mainTab === 'spoilers' ? 'on' : ''}`}
          onClick={() => setMainTab('spoilers')}
          style={{ fontSize: '0.95rem', padding: '10px 20px', fontWeight: 700 }}
        >
          🔥 Spoilers & Próximas Atrações {spoilers.length > 0 && <span style={{ opacity: 0.75, marginLeft: 4 }}>({spoilers.length})</span>}
        </button>
      </div>

      {mainTab === 'spoilers' ? (
        /* Seção de Spoilers dos Próximos Leilões (com Imagem e Expansão) */
        <section className="auction-spoilers-container" style={{ margin: 0 }}>
          <div className="auction-spoilers-head">
            <div>
              <h3>🔥 Spoilers & Próximas Atrações</h3>
              <p>Lotes especiais e cartas raras já preparadas pela administração para os próximos leilões.</p>
            </div>
            <span className="cond-tag" style={{ background: '#fff3dc', color: '#b24100', fontWeight: 700, padding: '4px 12px', borderRadius: 8 }}>
              ✨ Confirmados para breve
            </span>
          </div>

          {spoilers.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', background: '#fff', borderRadius: 14, border: '1px dashed #d5e3ee' }}>
              <span style={{ fontSize: '2.4rem', display: 'block', marginBottom: 6 }}>🃏✨</span>
              <strong style={{ display: 'block', color: 'var(--ink)', fontSize: '1rem' }}>
                Novos spoilers de leilão sendo preparados!
              </strong>
              <p className="muted small" style={{ margin: '4px auto 0', maxWidth: 480 }}>
                A administração está catalogando as próximas cartas raras e expansões lendárias que entrarão em disputa.
              </p>
            </div>
          ) : (
            <div className="auction-spoilers-grid">
              {spoilers.map((sp) => (
                <div key={sp.id || sp._id} className="auction-spoiler-card">
                  <div className="auction-spoiler-thumb-wrap">
                    <ImageZoom
                      src={sp.imageUrl}
                      alt={sp.title}
                      className="auction-spoiler-zoom"
                    />
                    <span className="product-card-game-badge">{getGameLabel(sp.game)}</span>
                    <span className="auction-spoiler-tag">Spoiler</span>
                  </div>
                  <span className="auction-spoiler-expansion" title={`Expansão: ${sp.setName}`}>
                    📦 Expansão: {sp.setName}
                  </span>
                  <strong className="auction-spoiler-title" title={sp.title}>
                    {sp.title}
                  </strong>
                  {sp.estimatedDate ? (
                    <span className="auction-spoiler-meta">📅 Previsão: {sp.estimatedDate}</span>
                  ) : (
                    <span className="auction-spoiler-meta">✨ Em breve no catálogo de lotes</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Barra de Filtros com Status e Seletor de Todos os TCGs */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
            {/* Chips de Status */}
            <div className="chip-row" style={{ margin: 0 }}>
              <button
                type="button"
                className={`chip ${statusTab === 'all' ? 'on' : ''}`}
                onClick={() => setStatusTab('all')}
              >
                🔥 Todos os Lotes
              </button>
              <button
                type="button"
                className={`chip ${statusTab === 'active' ? 'on' : ''}`}
                onClick={() => setStatusTab('active')}
              >
                🔴 Ao Vivo
              </button>
              <button
                type="button"
                className={`chip ${statusTab === 'scheduled' ? 'on' : ''}`}
                onClick={() => setStatusTab('scheduled')}
              >
                📅 Em Breve
              </button>
              <button
                type="button"
                className={`chip ${statusTab === 'ended' ? 'on' : ''}`}
                onClick={() => setStatusTab('ended')}
              >
                🏁 Encerrados
              </button>
            </div>

            {/* Seletor de TCGs com Todos os Jogos da Plataforma */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {/* Chips de Acesso Rápido aos Principais */}
              <div className="chip-row" style={{ margin: 0 }}>
                <button
                  type="button"
                  className={`chip ${gameFilter === 'all' ? 'on' : ''}`}
                  onClick={() => setGameFilter('all')}
                >
                  Todos
                </button>
                <button
                  type="button"
                  className={`chip ${gameFilter === 'pokemon' ? 'on' : ''}`}
                  onClick={() => setGameFilter('pokemon')}
                >
                  ⚡ Pokémon
                </button>
                <button
                  type="button"
                  className={`chip ${gameFilter === 'onepiece' ? 'on' : ''}`}
                  onClick={() => setGameFilter('onepiece')}
                >
                  🏴‍☠️ One Piece
                </button>
                <button
                  type="button"
                  className={`chip ${gameFilter === 'yugioh' ? 'on' : ''}`}
                  onClick={() => setGameFilter('yugioh')}
                >
                  👁️ Yu-Gi-Oh!
                </button>
              </div>

              {/* Campo de Seleção com Todos os TCGs */}
              <select
                value={gameFilter}
                onChange={(e) => setGameFilter(e.target.value)}
                className="auction-tcg-select"
                aria-label="Selecionar TCG"
              >
                <option value="all">🌐 Selecionar outro TCG ({TOP_GAMES.length + EXTENDED_GAMES.length} disponíveis)</option>
                <optgroup label="Principais TCGs">
                  {TOP_GAMES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.icon} {g.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Outros TCGs">
                  {EXTENDED_GAMES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          {/* Grid de Cards */}
          {loading ? (
            <p className="empty">Carregando leilões em tempo real...</p>
          ) : auctions.length === 0 ? (
            <div className="card" style={{ padding: '48px 24px', textAlign: 'center', margin: '20px 0' }}>
              <span style={{ fontSize: '3rem', display: 'block', marginBottom: 12 }}>🔨</span>
              <h3 style={{ margin: '0 0 6px', color: 'var(--ink)' }}>Nenhum leilão disponível nesta categoria</h3>
              <p className="muted" style={{ maxWidth: 480, margin: '0 auto' }}>
                {statusTab === 'active'
                  ? 'Não há leilões ao vivo para este filtro no momento. Verifique a aba "Todos os Lotes" ou "Em Breve" para conferir os próximos lotes!'
                  : 'Novos lotes raros e colecionáveis serão cadastrados em breve pela administração.'}
              </p>
            </div>
          ) : (
            <div className="grid-4">
              {auctions.map((auc) => (
                <AuctionCard key={auc.id} auction={auc} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
