import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuctionStream } from '../hooks/useAuctionStream';
import { placeBid } from '../services/auctionService';
import { useAuth } from '../lib/auth';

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
      <div className="mx-auto max-w-4xl py-20 text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
        <p className="mt-3 text-sm text-slate-400">Carregando sala de leilão ao vivo...</p>
      </div>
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
        message: `O lance mínimo deve ser de pelo menos R$ ${minNextBid.toFixed(2).replace('.', ',')}`,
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb e Indicador de Conexão */}
      <div className="flex items-center justify-between pb-4 border-b border-white/10">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Link to="/leiloes" className="hover:text-amber-400 transition-colors">
            ← Voltar para Leilões
          </Link>
          <span>/</span>
          <span className="text-slate-200 truncate max-w-xs">{auction.title}</span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
            }`}
          />
          <span className="text-slate-400">{isConnected ? 'Ao Vivo (SSE Conectado)' : 'Reconectando...'}</span>
        </div>
      </div>

      {/* Alerta de Prorrogação Anti-Sniping */}
      {isExtended && (
        <div className="mt-4 rounded-xl border border-amber-500/50 bg-amber-500/20 p-4 text-center backdrop-blur-md animate-bounce">
          <p className="text-sm font-bold text-amber-200">
            ⏱️ Soft Close Ativado! Novo lance no final: o cronômetro foi estendido em +2 minutos!
          </p>
        </div>
      )}

      {/* Grid Principal: Galeria + Box de Disputa */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Coluna da Galeria de Fotos Reais */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-white/10 bg-slate-950 flex items-center justify-center p-4 shadow-2xl">
            {auction.photos[selectedPhotoIndex] ? (
              <img
                src={auction.photos[selectedPhotoIndex]}
                alt={auction.title}
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="text-6xl">🃏</span>
            )}

            <div className="absolute top-3 left-3 flex gap-2">
              <span className="rounded-full bg-slate-900/90 px-3 py-1 text-xs font-bold text-white border border-white/10">
                {auction.game === 'pokemon' ? '⚡ Pokémon TCG' : '👁️ Yu-Gi-Oh!'}
              </span>
              <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300 border border-amber-500/30">
                {auction.condition}
              </span>
            </div>
          </div>

          {/* Miniaturas de Fotos Reais */}
          {auction.photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-2">
              {auction.photos.map((photo, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedPhotoIndex(idx)}
                  className={`relative aspect-[3/4] h-20 flex-shrink-0 overflow-hidden rounded-lg border-2 bg-slate-950 p-1 transition-all ${
                    selectedPhotoIndex === idx
                      ? 'border-amber-500 scale-105'
                      : 'border-white/10 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={photo} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}

          {/* Descrição e Detalhes do Lote */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 backdrop-blur-sm">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Detalhes da Carta
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-400">Coleção:</span>
                <p className="font-semibold text-white">{auction.setName || 'Não informada'}</p>
              </div>
              <div>
                <span className="text-slate-400">Raridade:</span>
                <p className="font-semibold text-white">{auction.rarity || 'Não informada'}</p>
              </div>
              <div>
                <span className="text-slate-400">Estado de Conservação:</span>
                <p className="font-semibold text-amber-300">{auction.condition}</p>
              </div>
              <div>
                <span className="text-slate-400">Anti-Sniping:</span>
                <p className="font-semibold text-white">+{auction.antiSnipingSeconds}s se lance no final</p>
              </div>
            </div>
            {auction.description && (
              <p className="mt-4 text-xs text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                {auction.description}
              </p>
            )}
          </div>
        </div>

        {/* Coluna de Disputa de Lances ao Vivo */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-xl">
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{auction.title}</h1>

            {/* Cronômetro Regressivo em Destaque */}
            <div className="mt-4 rounded-2xl border border-white/10 bg-slate-950/60 p-4 text-center">
              <span className="text-xs uppercase tracking-widest text-slate-400 font-medium">
                {isLive ? 'Tempo Restante para o Martelo' : 'Status do Leilão'}
              </span>
              {isLive ? (
                <div className="mt-2 flex items-center justify-center gap-3">
                  <div className="rounded-xl bg-slate-900 px-3 py-2 border border-white/10">
                    <span className="text-2xl font-black text-amber-400">
                      {String(timeLeft.hours).padStart(2, '0')}
                    </span>
                    <span className="block text-[10px] text-slate-400">Horas</span>
                  </div>
                  <span className="text-xl font-bold text-slate-600">:</span>
                  <div className="rounded-xl bg-slate-900 px-3 py-2 border border-white/10">
                    <span className="text-2xl font-black text-amber-400">
                      {String(timeLeft.minutes).padStart(2, '0')}
                    </span>
                    <span className="block text-[10px] text-slate-400">Min</span>
                  </div>
                  <span className="text-xl font-bold text-slate-600">:</span>
                  <div className="rounded-xl bg-slate-900 px-3 py-2 border border-white/10">
                    <span className="text-2xl font-black text-amber-400">
                      {String(timeLeft.seconds).padStart(2, '0')}
                    </span>
                    <span className="block text-[10px] text-slate-400">Seg</span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xl font-bold text-slate-300 uppercase">
                  {auction.status === 'scheduled' ? '📅 Inicia em breve' : '🔨 Leilão Encerrado'}
                </p>
              )}
            </div>

            {/* Preço Atual e Líder */}
            <div className="mt-6 flex items-baseline justify-between border-b border-white/10 pb-6">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {auction.totalBids === 0 ? 'Lance Inicial' : 'Maior Lance Atual'}
                </span>
                <div className="text-4xl font-black text-amber-400 tracking-tight">
                  R$ {auction.currentPrice.toFixed(2).replace('.', ',')}
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-400">Líder Atual:</span>
                <p className="text-sm font-bold text-slate-200">
                  {auction.currentWinnerMasked || 'Nenhum lance'}
                </p>
                <span className="text-xs text-slate-400">
                  {auction.totalBids} {auction.totalBids === 1 ? 'lance' : 'lances'}
                </span>
              </div>
            </div>

            {/* Painel de Ação de Lance */}
            {isLive ? (
              <form onSubmit={handlePlaceBid} className="mt-6 space-y-4">
                <div>
                  <div className="flex justify-between text-xs text-slate-400 mb-1">
                    <span>Seu Lance Máximo (Proxy Bidding):</span>
                    <span>Mínimo: R$ {minNextBid.toFixed(2).replace('.', ',')}</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">
                      R$
                    </span>
                    <input
                      type="number"
                      step="1"
                      min={minNextBid}
                      value={bidAmount}
                      onChange={(e) =>
                        setBidAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                      }
                      placeholder={minNextBid.toFixed(2)}
                      className="w-full rounded-xl border border-white/10 bg-slate-950 py-3 pl-12 pr-4 text-lg font-bold text-white placeholder-slate-600 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {/* Botões de Incremento Rápido */}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(2)}
                    className="flex-1 rounded-lg border border-white/10 bg-slate-800/60 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    +R$ 2
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(5)}
                    className="flex-1 rounded-lg border border-white/10 bg-slate-800/60 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    +R$ 5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(10)}
                    className="flex-1 rounded-lg border border-white/10 bg-slate-800/60 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    +R$ 10
                  </button>
                </div>

                {/* Feedback de Lance */}
                {feedback && (
                  <div
                    className={`rounded-xl p-3 text-xs font-semibold ${
                      feedback.type === 'success'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-red-500/20 text-red-300 border border-red-500/30'
                    }`}
                  >
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 active:scale-[0.99] transition-all disabled:opacity-50"
                >
                  {submitting ? 'Processando Lance...' : 'Confirmar Lance Máximo'}
                </button>

                <p className="text-[11px] text-slate-500 text-center">
                  🔒 Seu valor máximo permanece confidencial. O sistema cobre lances concorrentes pelo menor valor possível até o seu teto.
                </p>
              </form>
            ) : isEnded ? (
              <div className="mt-6 rounded-2xl bg-slate-950/50 p-4 border border-white/5 text-center">
                <span className="text-3xl">🏆</span>
                <h3 className="mt-2 text-base font-bold text-white">Leilão Finalizado</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Vencedor:{' '}
                  <span className="font-semibold text-amber-400">
                    {auction.currentWinnerMasked || 'Sem lances'}
                  </span>{' '}
                  pelo valor de R$ {auction.currentPrice.toFixed(2).replace('.', ',')}.
                </p>
              </div>
            ) : null}
          </div>

          {/* Histórico de Lances em Tempo Real */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5 backdrop-blur-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Histórico de Lances ({bids.length})
            </h3>
            {bids.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">
                Ainda não há lances registrados neste lote. Seja o primeiro!
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {bids.map((b, i) => (
                  <div
                    key={b.id || i}
                    className="flex items-center justify-between rounded-lg bg-slate-950/40 px-3 py-2 text-xs border border-white/5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-300">{b.userMasked}</span>
                      {i === 0 && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          Atual Líder
                        </span>
                      )}
                    </div>
                    <span className="font-bold text-amber-400">
                      R$ {b.placedAmount.toFixed(2).replace('.', ',')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
