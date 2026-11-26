import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuctionStream } from '../hooks/useAuctionStream';
import { placeBid } from '../services/auctionService';
import { useAuth } from '../lib/auth';
import { brl, TOP_GAMES, EXTENDED_GAMES } from '../lib/api';
import { ArrowLeftIcon } from '../components/Icons';
import ImageZoom from '../components/ImageZoom';

function getGameLabel(gameId?: string) {
  const allGames = [...TOP_GAMES, ...EXTENDED_GAMES];
  const found = allGames.find((g) => g.id === gameId);
  if (!found) return gameId || 'Pokémon';
  return 'icon' in found ? `${found.icon} ${found.label}` : found.label;
}

export default function AuctionDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { auction, bids, isConnected, timeLeft, isExtended } = useAuctionStream(id);

  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [bidAmount, setBidAmount] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  if (!auction) {
    return (
      <section className="section" style={{ textAlign: 'center', padding: '60px 20px' }}>
        <p className="empty">Carregando sala de leilão ao vivo...</p>
      </section>
    );
  }

  // Trava de Manutenção para usuários comuns
  if (user?.role !== 'admin') {
    return (
      <section className="section" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="card" style={{ maxWidth: 560, padding: '40px 28px', textAlign: 'center', margin: '40px auto', borderRadius: 20, boxShadow: '0 8px 32px rgba(10,50,90,0.08)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: 12 }}>🔨✨</div>
          <span className="cond-tag" style={{ background: '#fef3c7', color: '#92400e', fontWeight: 700, padding: '4px 12px', fontSize: '0.8rem', borderRadius: 8 }}>
            🛠️ EM MANUTENÇÃO & DESENVOLVIMENTO
          </span>
          <h2 style={{ margin: '14px 0 8px', color: 'var(--ink)' }}>Sala de Leilão Itacaré TCG</h2>
          <p className="muted" style={{ lineHeight: 1.6, fontSize: '0.95rem' }}>
            A arena de leilões ao vivo está passando por ajustes de transmissão e novidades em proxy bidding. O acesso aos lotes está temporariamente reservado para testes da administração.
          </p>
          <div style={{ marginTop: 20, padding: '12px 16px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.84rem', color: 'var(--muted)' }}>
            🔒 <strong>Acesso Restrito:</strong> Em breve a sala estará liberada para disputa pública de lances.
          </div>
          <div style={{ marginTop: 24 }}>
            <Link to="/produtos" className="btn btn-blue" style={{ padding: '10px 22px' }}>
              Voltar ao Catálogo de Cartas
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const minNextBid = auction.minNextBid || auction.currentPrice + 2;

  const handleQuickAdd = (inc: number) => {
    const base = typeof bidAmount === 'number' && bidAmount >= minNextBid ? bidAmount : minNextBid;
    setBidAmount(Math.round((base + inc) * 100) / 100);
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setFeedback({ type: 'error', message: 'Você precisa entrar na sua conta para dar lances.' });
      return;
    }

    const value = typeof bidAmount === 'number' ? bidAmount : parseFloat(String(bidAmount));
    if (isNaN(value) || value < minNextBid) {
      setFeedback({
        type: 'error',
        message: `O lance mínimo deve ser de pelo menos ${brl(minNextBid)}`,
      });
      return;
    }

    try {
      setSubmitting(true);
      setFeedback(null);
      const res = await placeBid(auction.id, value);
      setFeedback({
        type: res.isWinning ? 'success' : 'error',
        message: res.message,
      });
      setBidAmount('');
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao registrar lance' });
    } finally {
      setSubmitting(false);
    }
  };

  const isLive = auction.status === 'active';
  const isEnded = auction.status === 'ended';

  return (
    <section className="section product-page-head">
      {/* Botão Voltar no padrão do site */}
      <Link to="/leiloes" className="round-btn product-back-btn" aria-label="Voltar para Leilões">
        <ArrowLeftIcon />
      </Link>

      {/* Barra de Status e Conexão SSE */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          paddingBottom: 10,
          borderBottom: '1px solid #eef2f6',
        }}
      >
        <span className="muted small">
          Leilões &gt; <strong>{auction.title}</strong>
        </span>
        <div
          className={`auction-live-badge-btn ${isConnected ? 'online' : 'offline'}`}
          title={isConnected ? 'Transmissão em tempo real ativa com o servidor via SSE' : 'Tentando reconectar...'}
        >
          <span className="auction-status-dot" />
          <span style={{ fontWeight: 600 }}>{isConnected ? 'Transmissão Ao Vivo Conectada' : 'Reconectando...'}</span>
          <span className="auction-live-chip">SSE ⚡</span>
        </div>
      </div>

      {/* Alerta de Prorrogação Anti-Sniping (Soft Close) */}
      {isExtended && (
        <div className="auction-soft-close-alert">
          ⏱️ Soft Close Ativado! Novo lance recebido no final: o cronômetro foi estendido em +2 minutos!
        </div>
      )}

      {/* Grid Principal do Leilão: Duas Colunas */}
      <div className="auction-detail-grid">
        {/* Coluna da Esquerda: Fotos Reais e Garantias */}
        <div>
          <div
            className="card"
            style={{
              padding: 16,
              textAlign: 'center',
              background: '#fff',
              position: 'relative',
              borderRadius: 'var(--radius)',
            }}
          >
            {auction.photos[selectedPhotoIndex] ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <ImageZoom
                  src={auction.photos[selectedPhotoIndex]}
                  alt={auction.title}
                  className="auction-detail-zoom-btn"
                />
                <span className="muted small" style={{ display: 'block', marginTop: 8, fontSize: '0.78rem' }}>
                  🔍 Clique na imagem para expandir em tela cheia
                </span>
              </div>
            ) : (
              <div style={{ padding: '80px 0', fontSize: '4rem' }}>🃏</div>
            )}

            {/* Badges Flutuantes sobre a foto */}
            <div style={{ position: 'absolute', top: 24, left: 24, display: 'flex', gap: 6, pointerEvents: 'none' }}>
              <span className="product-card-game-badge" style={{ position: 'static' }}>
                {getGameLabel(auction.game)}
              </span>
              <span className="cond-tag">{auction.condition}</span>
            </div>
          </div>

          {/* Miniaturas de Fotos Reais */}
          {auction.photos.length > 1 && (
            <div className="auction-thumbs-row">
              {auction.photos.map((photo, idx) => (
                <img
                  key={idx}
                  src={photo}
                  alt={`Foto ${idx + 1}`}
                  className={`auction-thumb-mini ${selectedPhotoIndex === idx ? 'active' : ''}`}
                  onClick={() => setSelectedPhotoIndex(idx)}
                />
              ))}
            </div>
          )}

          {/* Ficha Técnica da Carta */}
          <div className="panel" style={{ marginTop: 20 }}>
            <div className="panel-head">
              <h3>Ficha Técnica da Carta</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px', fontSize: '0.85rem' }}>
              <div>
                <span className="muted small" style={{ display: 'block' }}>Coleção / Expansão:</span>
                <strong>{auction.setName || 'Não informada'}</strong>
              </div>
              <div>
                <span className="muted small" style={{ display: 'block' }}>Raridade:</span>
                <strong>{auction.rarity || 'Não informada'}</strong>
              </div>
              <div>
                <span className="muted small" style={{ display: 'block' }}>Estado de Conservação:</span>
                <strong style={{ color: 'var(--blue)' }}>{auction.condition}</strong>
              </div>
              <div>
                <span className="muted small" style={{ display: 'block' }}>Anti-Sniping (Soft Close):</span>
                <strong>+{auction.antiSnipingSeconds}s se lance no final</strong>
              </div>
            </div>

            {auction.description && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #f1f5f9', fontSize: '0.85rem', color: '#475569' }}>
                {auction.description}
              </div>
            )}
          </div>

          {/* Selos de Garantia Itacaré TCG */}
          <div className="auction-guarantee-box">
            <strong style={{ display: 'block', color: 'var(--blue-dark)' }}>🛡️ Garantia Oficial Itacaré TCG</strong>
            <ul>
              <li>Carta inspecionada por especialistas antes da publicação do lote.</li>
              <li>Envio super seguro com Sleeve Protetor + Toploader Rígido.</li>
              <li>O vencedor terá {auction.paymentWindowHours || 48} horas para concluir o pagamento via Pix ou Cartão.</li>
            </ul>
          </div>
        </div>

        {/* Coluna da Direita: Disputa, Lances e Histórico */}
        <div>
          <p className="kicker" style={{ margin: '0 0 4px' }}>
            LEILÃO OFICIAL ITACARÉ TCG {auction.setName && `· ${auction.setName}`}
          </p>
          <h1 style={{ margin: '0 0 12px', fontSize: '1.9rem', color: 'var(--ink)' }}>{auction.title}</h1>

          {/* Painel Dourado de Lance e Disputa */}
          <div className="auction-bid-panel">
            {/* Topo do Painel */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {isLive ? (
                <span className="auction-live-tag">
                  <span className="auction-live-dot" /> AO VIVO
                </span>
              ) : (
                <span className="cond-tag">{auction.status === 'scheduled' ? '📅 Em Breve' : 'Encerrado'}</span>
              )}
              <span className="muted small">
                {auction.totalBids} {auction.totalBids === 1 ? 'lance registrado' : 'lances registrados'}
              </span>
            </div>

            {/* Cronômetro Central */}
            {isLive ? (
              <div className="auction-clock-box">
                <div className="auction-clock-unit">
                  <span className="auction-clock-val">{String(timeLeft.hours).padStart(2, '0')}</span>
                  <span className="auction-clock-lbl">Horas</span>
                </div>
                <span className="auction-clock-sep">:</span>
                <div className="auction-clock-unit">
                  <span className="auction-clock-val">{String(timeLeft.minutes).padStart(2, '0')}</span>
                  <span className="auction-clock-lbl">Minutos</span>
                </div>
                <span className="auction-clock-sep">:</span>
                <div className="auction-clock-unit">
                  <span className="auction-clock-val">{String(timeLeft.seconds).padStart(2, '0')}</span>
                  <span className="auction-clock-lbl">Segundos</span>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '16px 0', margin: '10px 0' }}>
                <strong style={{ fontSize: '1.2rem', color: 'var(--ink)' }}>
                  {auction.status === 'scheduled' ? 'Inicia em breve' : '🔨 Martelo Batido (Encerrado)'}
                </strong>
              </div>
            )}

            {/* Preço Atual e Líder */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', margin: '14px 0 10px' }}>
              <div>
                <span className="muted small" style={{ textTransform: 'uppercase', fontWeight: 700 }}>
                  {auction.totalBids === 0 ? 'Lance Inicial' : 'Maior Lance Atual'}
                </span>
                <p className="price big" style={{ margin: 0 }}>
                  {brl(auction.currentPrice)}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="muted small" style={{ display: 'block' }}>Líder da Disputa:</span>
                <strong style={{ color: 'var(--blue-dark)', fontSize: '0.95rem' }}>
                  {auction.currentWinnerMasked || 'Nenhum lance'}
                </strong>
              </div>
            </div>

            {/* Formulário de Lance ao Vivo */}
            {isLive && (
              <form onSubmit={handlePlaceBid} style={{ marginTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: '0.8rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--ink)' }}>Seu Lance Máximo (Proxy Bidding):</span>
                  <span className="muted">Mínimo: {brl(minNextBid)}</span>
                </div>

                {/* Input com prefixo R$ */}
                <div className="auction-bid-input-wrap">
                  <span>R$</span>
                  <input
                    type="number"
                    step="1"
                    min={minNextBid}
                    value={bidAmount}
                    onChange={(e) => setBidAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    placeholder={minNextBid.toFixed(2)}
                  />
                </div>

                {/* Botões de Incremento Rápido */}
                <div className="auction-quick-bids">
                  <button type="button" className="btn" onClick={() => handleQuickAdd(2)}>
                    + R$ 2
                  </button>
                  <button type="button" className="btn" onClick={() => handleQuickAdd(5)}>
                    + R$ 5
                  </button>
                  <button type="button" className="btn" onClick={() => handleQuickAdd(10)}>
                    + R$ 10
                  </button>
                  <button type="button" className="btn" onClick={() => handleQuickAdd(20)}>
                    + R$ 20
                  </button>
                </div>

                {/* Feedback de Lance */}
                {feedback && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      marginBottom: 12,
                      background: feedback.type === 'success' ? '#e6f7ed' : '#fdecea',
                      color: feedback.type === 'success' ? '#1e7e34' : '#b3261e',
                      border: `1px solid ${feedback.type === 'success' ? '#c3e6cb' : '#f5c6cb'}`,
                    }}
                  >
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-gold btn-block"
                  style={{ fontSize: '1rem', padding: '14px 20px', fontWeight: 800 }}
                >
                  {submitting ? 'Registrando Lance...' : 'Confirmar Lance Máximo'}
                </button>

                {/* Explicação de Proxy Bidding */}
                <div className="auction-proxy-tip">
                  💡 <strong>Como funciona o Proxy Bidding:</strong> você digita o valor máximo que aceita pagar e o sistema dá lances automaticamente apenas no menor valor necessário para superar concorrentes, até o seu teto.
                </div>
              </form>
            )}

            {isEnded && (
              <div style={{ textAlign: 'center', padding: '14px 0', borderTop: '1px solid #fed7aa', marginTop: 14 }}>
                <span style={{ fontSize: '2rem' }}>🏆</span>
                <h3 style={{ margin: '6px 0 2px' }}>Leilão Encerrado</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  Vencedor: <strong>{auction.currentWinnerMasked || 'Sem lances'}</strong> por{' '}
                  <strong style={{ color: 'var(--blue-dark)' }}>{brl(auction.currentPrice)}</strong>
                </p>
              </div>
            )}
          </div>

          {/* Histórico de Lances */}
          <div className="panel" style={{ marginTop: 24 }}>
            <div className="panel-head">
              <h3>Histórico de Lances ({bids.length})</h3>
            </div>
            {bids.length === 0 ? (
              <p className="empty" style={{ padding: '24px 0', margin: 0 }}>
                Nenhum lance registrado até o momento. Seja o primeiro a disputar!
              </p>
            ) : (
              <table className="auction-history-table">
                <thead>
                  <tr>
                    <th>Comprador</th>
                    <th>Horário</th>
                    <th style={{ textAlign: 'right' }}>Valor do Lance</th>
                  </tr>
                </thead>
                <tbody>
                  {bids.map((b, i) => (
                    <tr key={b.id || i}>
                      <td>
                        <strong>{b.userMasked}</strong>
                        {i === 0 && isLive && (
                          <span
                            className="cond-tag"
                            style={{ marginLeft: 8, fontSize: '0.68rem', background: '#fef3c7', color: '#92400e' }}
                          >
                            Líder
                          </span>
                        )}
                      </td>
                      <td className="muted small">
                        {b.createdAt ? new Date(b.createdAt).toLocaleTimeString('pt-BR') : 'Agora'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--blue-dark)' }}>
                        {brl(b.placedAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
