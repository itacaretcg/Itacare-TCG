import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchAuctions,
  createAdminAuction,
  cancelAdminAuction,
  fetchAdminAuctionAudit,
  type PublicAuction,
} from '../services/auctionService';

export default function AdminAuctionsSection() {
  const [auctions, setAuctions] = useState<PublicAuction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'active' | 'scheduled' | 'ended' | 'cancelled'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [auditData, setAuditData] = useState<{ auction: any; bids: any[] } | null>(null);

  // Formulário de Criação
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [game, setGame] = useState<'pokemon' | 'yugioh'>('pokemon');
  const [setName, setSetName] = useState('');
  const [rarity, setRarity] = useState('');
  const [condition, setCondition] = useState('NM');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [startingPrice, setStartingPrice] = useState<number | ''>(50);
  const [startDateTime, setStartDateTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [endDateTime, setEndDateTime] = useState(() => {
    const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // 3 dias
    return d.toISOString().slice(0, 16);
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAuctions({ status: filter, limit: 50 });
      setAuctions(res.auctions);
    } catch (err) {
      console.error('Falha ao listar leilões no admin:', err);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleAddPhoto = () => {
    if (!photoUrl.trim()) return;
    setPhotos((prev) => [...prev, photoUrl.trim()]);
    setPhotoUrl('');
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreateAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (photos.length === 0) {
      setErrorMsg('Adicione pelo menos uma foto real da carta.');
      return;
    }
    if (!startingPrice || startingPrice <= 0) {
      setErrorMsg('O preço inicial deve ser maior que zero.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg('');
      await createAdminAuction({
        title,
        description,
        game,
        setName,
        rarity,
        condition,
        photos,
        startingPrice: Number(startingPrice),
        startTime: new Date(startDateTime).toISOString(),
        endTime: new Date(endDateTime).toISOString(),
        antiSnipingSeconds: 120,
      });

      setIsModalOpen(false);
      // Reset form
      setTitle('');
      setDescription('');
      setPhotos([]);
      loadList();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar leilão');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAuction = async (id: string) => {
    if (!confirm('Tem certeza de que deseja cancelar este leilão?')) return;
    try {
      await cancelAdminAuction(id);
      loadList();
    } catch (err: any) {
      alert(err.message || 'Erro ao cancelar leilão');
    }
  };

  const handleOpenAudit = async (id: string) => {
    try {
      const data = await fetchAdminAuctionAudit(id);
      setAuditData(data);
    } catch (err: any) {
      alert(err.message || 'Erro ao abrir auditoria');
    }
  };

  return (
    <div className="space-y-6">
      {/* Topo com Botão de Criação */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <span>🔨</span> Gestão de Leilões
          </h2>
          <p className="text-xs text-slate-400">
            Controle de lotes, auditoria de lances e condução autônoma pelo sistema.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-md hover:from-amber-400 hover:to-amber-500 transition-all flex items-center gap-1.5 justify-center"
        >
          <span>+</span> Novo Leilão
        </button>
      </div>

      {/* Filtros */}
      <div className="flex gap-2 overflow-x-auto pb-1 text-xs">
        {(['all', 'active', 'scheduled', 'ended', 'cancelled'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilter(st)}
            className={`rounded-lg px-3 py-1.5 font-semibold capitalize transition-colors ${
              filter === st
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-900 border border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            {st === 'all'
              ? 'Todos'
              : st === 'active'
              ? 'Ao Vivo'
              : st === 'scheduled'
              ? 'Agendados'
              : st === 'ended'
              ? 'Encerrados'
              : 'Cancelados'}
          </button>
        ))}
      </div>

      {/* Tabela de Lotes */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/60 overflow-hidden backdrop-blur-md">
        {loading ? (
          <p className="p-8 text-center text-xs text-slate-400">Carregando leilões...</p>
        ) : auctions.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">Nenhum leilão encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 text-slate-400 uppercase tracking-wider text-[10px] border-b border-white/5">
                <tr>
                  <th className="px-4 py-3">Lote</th>
                  <th className="px-4 py-3">Jogo / Condição</th>
                  <th className="px-4 py-3">Preço Atual</th>
                  <th className="px-4 py-3">Lances</th>
                  <th className="px-4 py-3">Líder</th>
                  <th className="px-4 py-3">Término</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {auctions.map((auc) => (
                  <tr key={auc.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3 font-semibold text-white max-w-xs truncate">
                      <div className="flex items-center gap-2">
                        {auc.photos[0] && (
                          <img
                            src={auc.photos[0]}
                            alt=""
                            className="h-8 w-6 object-contain rounded bg-slate-950"
                          />
                        )}
                        <span className="truncate">{auc.title}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="capitalize">{auc.game}</span> •{' '}
                      <span className="text-amber-400 font-bold">{auc.condition}</span>
                    </td>
                    <td className="px-4 py-3 font-bold text-amber-400">
                      R$ {auc.currentPrice.toFixed(2).replace('.', ',')}
                    </td>
                    <td className="px-4 py-3">{auc.totalBids}</td>
                    <td className="px-4 py-3 font-medium text-slate-300">
                      {auc.currentWinnerMasked || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {new Date(auc.endTime).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          auc.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : auc.status === 'scheduled'
                            ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                            : auc.status === 'ended'
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {auc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <Link
                        to={`/leiloes/${auc.id}`}
                        target="_blank"
                        className="text-amber-400 hover:underline font-semibold"
                      >
                        Ver Sala
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleOpenAudit(auc.id)}
                        className="text-blue-400 hover:underline"
                      >
                        Auditoria
                      </button>
                      {auc.status !== 'cancelled' && auc.status !== 'ended' && (
                        <button
                          type="button"
                          onClick={() => handleCancelAuction(auc.id)}
                          className="text-red-400 hover:underline"
                        >
                          Cancelar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Criação de Lote */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <h3 className="text-lg font-bold text-white">Criar Novo Lote de Leilão</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white text-xl"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAuction} className="mt-4 space-y-4 text-xs">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-500/20 text-red-300 border border-red-500/30">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Título do Lote *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Charizard Base Set 1ª Edição"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Jogo *</label>
                  <select
                    value={game}
                    onChange={(e) => setGame(e.target.value as any)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  >
                    <option value="pokemon">Pokémon TCG</option>
                    <option value="yugioh">Yu-Gi-Oh!</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Condição *</label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  >
                    <option value="NM">Near Mint (NM)</option>
                    <option value="SP">Slightly Played (SP)</option>
                    <option value="MP">Moderately Played (MP)</option>
                    <option value="HP">Heavily Played (HP)</option>
                    <option value="DMG">Damaged (DMG)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Coleção</label>
                  <input
                    type="text"
                    placeholder="Ex: Base Set"
                    value={setName}
                    onChange={(e) => setSetName(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Raridade</label>
                  <input
                    type="text"
                    placeholder="Ex: Holo Rare"
                    value={rarity}
                    onChange={(e) => setRarity(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  />
                </div>
              </div>

              {/* Upload / Inserção de Fotos Reais */}
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Fotos Reais da Carta * (URL Cloudinary / CDN)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="https://res.cloudinary.com/..."
                    value={photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    className="flex-1 rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddPhoto}
                    className="rounded-xl bg-slate-800 px-4 font-bold text-white hover:bg-slate-700"
                  >
                    Adicionar
                  </button>
                </div>
                {photos.length > 0 && (
                  <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
                    {photos.map((p, i) => (
                      <div key={i} className="relative group h-14 w-12 rounded border border-white/20 overflow-hidden bg-slate-950 flex-shrink-0">
                        <img src={p} alt="" className="h-full w-full object-contain" />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(i)}
                          className="absolute inset-0 bg-red-600/80 text-white font-bold opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Lance Inicial (R$) *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={startingPrice}
                    onChange={(e) => setStartingPrice(parseFloat(e.target.value) || '')}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Início *</label>
                  <input
                    type="datetime-local"
                    required
                    value={startDateTime}
                    onChange={(e) => setStartDateTime(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Término *</label>
                  <input
                    type="datetime-local"
                    required
                    value={endDateTime}
                    onChange={(e) => setEndDateTime(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Descrição e Detalhes</label>
                <textarea
                  rows={2}
                  placeholder="Informações adicionais de conservação, cantos, espelho holo..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-950 p-2.5 text-white"
                />
              </div>

              <div className="pt-4 border-t border-white/10 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl bg-slate-800 px-4 py-2 font-bold text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-amber-500 px-5 py-2 font-bold text-slate-950 hover:bg-amber-400"
                >
                  {submitting ? 'Salvando...' : 'Publicar Leilão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Auditoria de Lances */}
      {auditData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div>
                <h3 className="text-base font-bold text-white">Auditoria Completa de Lances</h3>
                <p className="text-xs text-slate-400">{auditData.auction.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setAuditData(null)}
                className="text-slate-400 hover:text-white text-xl"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold text-amber-300">
                Lances Auditados ({auditData.bids.length}):
              </p>
              {auditData.bids.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Nenhum lance registrado.</p>
              ) : (
                <div className="divide-y divide-white/5 border border-white/5 rounded-xl bg-slate-950/60 p-2 text-xs">
                  {auditData.bids.map((b: any, i: number) => (
                    <div key={b._id || i} className="py-2 flex justify-between items-center">
                      <div>
                        <span className="font-bold text-white">{b.userId?.name || 'Desconhecido'}</span>{' '}
                        <span className="text-slate-400">({b.userId?.email})</span>
                        <div className="text-[10px] text-slate-500">
                          IP: {b.ipAddress || 'n/a'} • Status: {b.status} •{' '}
                          {new Date(b.createdAt).toLocaleString('pt-BR')}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="block font-bold text-emerald-400">
                          Público: R$ {b.placedAmount.toFixed(2)}
                        </span>
                        <span className="block text-[10px] text-amber-400 font-semibold">
                          Teto Oculto: R$ {b.maxBid.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
