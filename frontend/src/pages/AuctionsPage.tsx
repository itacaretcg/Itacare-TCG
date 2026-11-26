import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fetchAuctions, type PublicAuction } from '../services/auctionService';
import { calculateTimeLeft } from '../hooks/useAuctionStream';

function AuctionCard({ auction }: { auction: PublicAuction }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTimeLeft(auction.endTime));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft(auction.endTime));
    }, 1000);
    return () => clearInterval(timer);
  }, [auction.endTime]);

  const isEndingSoon = !timeLeft.isOver && timeLeft.rawMs < 1000 * 60 * 10; // menos de 10 min
  const isLive = auction.status === 'active';

  return (
    <Link
      to={`/leiloes/${auction.id}`}
      className="block group rounded-2xl border border-white/10 bg-slate-900/60 p-4 shadow-xl backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-amber-500/50 hover:shadow-amber-500/10"
      style={{
        background: 'linear-gradient(145deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.8) 100%)',
        borderColor: isEndingSoon ? 'rgba(245, 158, 11, 0.6)' : undefined,
      }}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center">
        {auction.photos[0] ? (
          <img
            src={auction.photos[0]}
            alt={auction.title}
            className="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <span className="text-4xl">🃏</span>
        )}

        {/* Badges de Topo */}
        <div className="absolute top-2 left-2 flex gap-1 flex-wrap">
          <span className="rounded-full bg-slate-900/80 px-2.5 py-0.5 text-xs font-semibold text-white uppercase tracking-wider backdrop-blur-sm border border-white/10">
            {auction.game === 'pokemon' ? '⚡ Pokémon' : '👁️ Yu-Gi-Oh!'}
          </span>
          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300 border border-amber-500/30">
            {auction.condition}
          </span>
        </div>

        {/* Badge de Status / Tempo */}
        <div className="absolute bottom-2 inset-x-2">
          {isLive ? (
            <div
              className={`flex items-center justify-between rounded-lg px-2.5 py-1 text-xs font-semibold backdrop-blur-md border ${
                isEndingSoon
                  ? 'bg-red-500/25 border-red-500/50 text-red-200 animate-pulse'
                  : 'bg-slate-900/80 border-white/10 text-amber-300'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                Ao Vivo
              </span>
              <span>
                {timeLeft.isOver
                  ? 'Encerrado'
                  : `${String(timeLeft.hours).padStart(2, '0')}:${String(timeLeft.minutes).padStart(2, '0')}:${String(
                      timeLeft.seconds
                    ).padStart(2, '0')}`}
              </span>
            </div>
          ) : auction.status === 'scheduled' ? (
            <div className="rounded-lg bg-blue-500/20 px-2 py-1 text-center text-xs font-semibold text-blue-200 border border-blue-500/30">
              📅 Em Breve
            </div>
          ) : (
            <div className="rounded-lg bg-slate-800/80 px-2 py-1 text-center text-xs font-medium text-slate-400 border border-white/5">
              Encerrado
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-1">
        <h3 className="line-clamp-1 text-sm font-semibold text-white group-hover:text-amber-400 transition-colors">
          {auction.title}
        </h3>
        {auction.setName && (
          <p className="line-clamp-1 text-xs text-slate-400">{auction.setName}</p>
        )}

        <div className="mt-2 flex items-baseline justify-between pt-2 border-t border-white/5">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              {auction.totalBids === 0 ? 'Lance Inicial' : 'Maior Lance'}
            </span>
            <span className="text-lg font-bold text-amber-400">
              R$ {auction.currentPrice.toFixed(2).replace('.', ',')}
            </span>
          </div>
          <span className="text-xs text-slate-400 font-medium">
            {auction.totalBids} {auction.totalBids === 1 ? 'lance' : 'lances'}
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function AuctionsPage() {
  const [statusTab, setStatusTab] = useState<'active' | 'scheduled' | 'ended'>('active');
  const [gameFilter, setGameFilter] = useState<'all' | 'pokemon' | 'yugioh'>('all');
  const [auctions, setAuctions] = useState<PublicAuction[]>([]);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header do Hub de Leilões */}
      <div className="text-center sm:text-left sm:flex sm:items-end sm:justify-between pb-6 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2 justify-center sm:justify-start">
            <span className="text-2xl">🔨</span>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
              Oficial Itacaré TCG
            </span>
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Leilões de Cartas Raras
          </h1>
          <p className="mt-2 text-sm text-slate-400 max-w-2xl">
            Disputa ao vivo em tempo real com lances automáticos, proteção anti-sniping e garantia de envio seguro para todo o Brasil.
          </p>
        </div>
      </div>

      {/* Barra de Filtros e Abas */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Abas de Status */}
        <div className="flex rounded-xl bg-slate-900/80 p-1 border border-white/10 backdrop-blur-sm">
          <button
            onClick={() => setStatusTab('active')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              statusTab === 'active'
                ? 'bg-amber-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Ao Vivo
          </button>
          <button
            onClick={() => setStatusTab('scheduled')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              statusTab === 'scheduled'
                ? 'bg-amber-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Em Breve
          </button>
          <button
            onClick={() => setStatusTab('ended')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              statusTab === 'ended'
                ? 'bg-amber-500 text-slate-950 shadow-md font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Encerrados
          </button>
        </div>

        {/* Filtro por Jogo */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setGameFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
              gameFilter === 'all'
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-white/10 bg-slate-900/50 text-slate-400 hover:text-white'
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => setGameFilter('pokemon')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
              gameFilter === 'pokemon'
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-white/10 bg-slate-900/50 text-slate-400 hover:text-white'
            }`}
          >
            ⚡ Pokémon
          </button>
          <button
            onClick={() => setGameFilter('yugioh')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
              gameFilter === 'yugioh'
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-white/10 bg-slate-900/50 text-slate-400 hover:text-white'
            }`}
          >
            👁️ Yu-Gi-Oh!
          </button>
        </div>
      </div>

      {/* Grid de Lotes */}
      <div className="mt-8">
        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] w-full rounded-2xl bg-slate-800/40 animate-pulse border border-white/5"
              />
            ))}
          </div>
        ) : auctions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-slate-900/30 p-12 text-center">
            <span className="text-4xl">🔨</span>
            <h3 className="mt-3 text-lg font-semibold text-white">Nenhum leilão nesta categoria</h3>
            <p className="mt-1 text-sm text-slate-400">
              {statusTab === 'active'
                ? 'Não há leilões ao vivo no momento. Fique atento aos próximos agendados!'
                : 'Em breve novos lotes serão disponibilizados pelos administradores.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {auctions.map((auc) => (
              <AuctionCard key={auc.id} auction={auc} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
