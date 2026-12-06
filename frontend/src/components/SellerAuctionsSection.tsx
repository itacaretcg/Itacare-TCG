import { useState, useEffect, useCallback, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  fetchSellerAuctions,
  createSellerAuction,
  updateSellerAuction,
  activateSellerAuction,
  cancelSellerAuction,
  deleteSellerAuction,
  fetchSellerAuctionSpoilers,
  createSellerAuctionSpoiler,
  updateSellerAuctionSpoiler,
  deleteSellerAuctionSpoiler,
  type PublicAuction,
  type PublicAuctionSpoiler,
} from '../services/auctionService';
import { api, brl, TOP_GAMES, EXTENDED_GAMES } from '../lib/api';
import Modal from './Modal';
import ModalHero from './ModalHero';
import ImageZoom from './ImageZoom';
import { PackagePlusIcon, TagIcon } from './Icons';

function toLocalDatetimeInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getGameLabel(gameId?: string) {
  const allGames = [...TOP_GAMES, ...EXTENDED_GAMES];
  const found = allGames.find((g) => g.id === gameId);
  if (!found) return gameId || 'Pokémon';
  return 'icon' in found ? `${found.icon} ${found.label}` : found.label;
}

export default function SellerAuctionsSection() {
  const { user } = useAuth();

  // Abas do Lojista: Meus Lotes de Leilão e Meus Spoilers
  const [activeTab, setActiveTab] = useState<'auctions' | 'spoilers'>('auctions');

  const [auctions, setAuctions] = useState<PublicAuction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'active' | 'scheduled' | 'ended' | 'cancelled'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Modal de Confirmação customizado (substitui window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    confirmTone?: 'danger' | 'gold' | 'blue';
    onConfirm: () => void | Promise<void>;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Spoilers de Leilão do Lojista
  const [spoilers, setSpoilers] = useState<PublicAuctionSpoiler[]>([]);
  const [isSpoilersModalOpen, setIsSpoilersModalOpen] = useState(false);
  const [editingSpoiler, setEditingSpoiler] = useState<PublicAuctionSpoiler | null>(null);
  const [spoilerTitle, setSpoilerTitle] = useState('');
  const [spoilerImageUrl, setSpoilerImageUrl] = useState('');
  const [spoilerSetName, setSpoilerSetName] = useState('');
  const [spoilerGame, setSpoilerGame] = useState('pokemon');
  const [spoilerDescription, setSpoilerDescription] = useState('');
  const [spoilerEstimatedDate, setSpoilerEstimatedDate] = useState('');
  const [spoilerSubmitting, setSpoilerSubmitting] = useState(false);
  const [spoilerError, setSpoilerError] = useState('');

  // Formulário de Criação de Leilão
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [game, setGame] = useState('pokemon');
  const [setName, setSetName] = useState('');
  const [rarity, setRarity] = useState('');
  const [condition, setCondition] = useState<'NM' | 'LP' | 'MP' | 'HP' | 'DMG'>('NM');
  const [startingPrice, setStartingPrice] = useState(10);
  const [startTime, setStartTime] = useState(() => toLocalDatetimeInput(new Date()));
  const [endTime, setEndTime] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000))
  );
  const [antiSnipingSeconds, setAntiSnipingSeconds] = useState(120);
  const [paymentWindowHours, setPaymentWindowHours] = useState(48);
  const [startImmediately, setStartImmediately] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoInput, setPhotoInput] = useState('');
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Formulário de Edição de Leilão
  const [editingAuction, setEditingAuction] = useState<PublicAuction | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editGame, setEditGame] = useState('pokemon');
  const [editSetName, setEditSetName] = useState('');
  const [editRarity, setEditRarity] = useState('');
  const [editCondition, setEditCondition] = useState<'NM' | 'LP' | 'MP' | 'HP' | 'DMG'>('NM');
  const [editStartingPrice, setEditStartingPrice] = useState(10);
  const [editEndTime, setEditEndTime] = useState('');
  const [editPaymentWindowHours, setEditPaymentWindowHours] = useState(48);
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [editPhotoInput, setEditPhotoInput] = useState('');
  const [editUploadingPhotos, setEditUploadingPhotos] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const loadAuctions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchSellerAuctions({ status: filter, limit: 50 });
      setAuctions(res.auctions || []);
    } catch (err: any) {
      console.error('Falha ao listar meus leilões:', err);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const loadSpoilers = useCallback(async () => {
    try {
      const res = await fetchSellerAuctionSpoilers();
      setSpoilers(res.spoilers || []);
    } catch (err: any) {
      console.error('Falha ao listar meus spoilers:', err);
    }
  }, []);

  useEffect(() => {
    loadAuctions();
  }, [loadAuctions]);

  useEffect(() => {
    loadSpoilers();
  }, [loadSpoilers]);

  // Upload de fotos
  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>, isEdit = false) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (isEdit) setEditUploadingPhotos(true);
    else setUploadingPhotos(true);

    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const res = await api.uploadImage(file);
        if (res && res.url) {
          uploadedUrls.push(res.url);
        }
      }

      if (isEdit) {
        setEditPhotos((prev) => [...prev, ...uploadedUrls]);
      } else {
        setPhotos((prev) => [...prev, ...uploadedUrls]);
      }
    } catch (err: any) {
      const msg = err.message || 'Erro ao enviar fotos do leilão';
      if (isEdit) setEditError(msg);
      else setErrorMsg(msg);
    } finally {
      if (isEdit) setEditUploadingPhotos(false);
      else setUploadingPhotos(false);
      e.target.value = '';
    }
  };

  const handleAddPhotoUrl = (isEdit = false) => {
    const url = isEdit ? editPhotoInput.trim() : photoInput.trim();
    if (!url) return;
    if (isEdit) {
      setEditPhotos((prev) => [...prev, url]);
      setEditPhotoInput('');
    } else {
      setPhotos((prev) => [...prev, url]);
      setPhotoInput('');
    }
  };

  const handleRemovePhoto = (index: number, isEdit = false) => {
    if (isEdit) {
      setEditPhotos((prev) => prev.filter((_, i) => i !== index));
    } else {
      setPhotos((prev) => prev.filter((_, i) => i !== index));
    }
  };

  // --- Handlers de Spoilers do Lojista ---
  const openNewSpoilerModal = () => {
    setEditingSpoiler(null);
    setSpoilerTitle('');
    setSpoilerImageUrl('');
    setSpoilerSetName('');
    setSpoilerGame('pokemon');
    setSpoilerDescription('');
    setSpoilerEstimatedDate('');
    setSpoilerError('');
    setIsSpoilersModalOpen(true);
  };

  const openEditSpoilerModal = (sp: PublicAuctionSpoiler) => {
    setEditingSpoiler(sp);
    setSpoilerTitle(sp.title);
    setSpoilerImageUrl(sp.imageUrl);
    setSpoilerSetName(sp.setName);
    setSpoilerGame(sp.game || 'pokemon');
    setSpoilerDescription(sp.description || '');
    setSpoilerEstimatedDate(sp.estimatedDate || '');
    setSpoilerError('');
    setIsSpoilersModalOpen(true);
  };

  const handleSaveSpoiler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spoilerTitle.trim() || !spoilerImageUrl.trim() || !spoilerSetName.trim()) {
      setSpoilerError('Título, imagem e expansão são campos obrigatórios.');
      return;
    }

    setSpoilerSubmitting(true);
    setSpoilerError('');

    try {
      if (editingSpoiler) {
        await updateSellerAuctionSpoiler(editingSpoiler.id || editingSpoiler._id!, {
          title: spoilerTitle.trim(),
          imageUrl: spoilerImageUrl.trim(),
          setName: spoilerSetName.trim(),
          game: spoilerGame,
          description: spoilerDescription.trim() || undefined,
          estimatedDate: spoilerEstimatedDate.trim() || undefined,
        });
      } else {
        await createSellerAuctionSpoiler({
          title: spoilerTitle.trim(),
          imageUrl: spoilerImageUrl.trim(),
          setName: spoilerSetName.trim(),
          game: spoilerGame,
          description: spoilerDescription.trim() || undefined,
          estimatedDate: spoilerEstimatedDate.trim() || undefined,
        });
      }

      setIsSpoilersModalOpen(false);
      await loadSpoilers();
    } catch (err: any) {
      setSpoilerError(err.message || 'Erro ao salvar spoiler');
    } finally {
      setSpoilerSubmitting(false);
    }
  };

  const handleDeleteSpoiler = (sp: PublicAuctionSpoiler) => {
    setConfirmModal({
      isOpen: true,
      title: 'Excluir Meu Spoiler de Leilão',
      message: `Tem certeza de que deseja remover o spoiler da carta "${sp.title}"?`,
      confirmText: 'Sim, Excluir Spoiler',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await deleteSellerAuctionSpoiler(sp.id || sp._id!);
          await loadSpoilers();
        } catch (err: any) {
          alert(err.message || 'Erro ao excluir spoiler');
        }
      },
    });
  };

  // --- Handlers de Leilão do Lojista ---
  const handleCreateAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (photos.length === 0) {
      setErrorMsg('Envie pelo menos uma foto real da carta para o leilão.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      await createSellerAuction({
        title: title.trim(),
        description: description.trim() || undefined,
        game,
        setName: setName.trim() || undefined,
        rarity: rarity.trim() || undefined,
        condition,
        photos,
        startingPrice: Number(startingPrice),
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        antiSnipingSeconds: Number(antiSnipingSeconds) || 120,
        paymentWindowHours: Number(paymentWindowHours) || 48,
        startImmediately,
      });

      setIsModalOpen(false);
      resetForm();
      await loadAuctions();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar leilão');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (auc: PublicAuction) => {
    setEditingAuction(auc);
    setEditTitle(auc.title);
    setEditDescription(auc.description || '');
    setEditGame(auc.game || 'pokemon');
    setEditSetName(auc.setName || '');
    setEditRarity(auc.rarity || '');
    setEditCondition(auc.condition as any);
    setEditStartingPrice(auc.startingPrice);
    setEditEndTime(toLocalDatetimeInput(new Date(auc.endTime)));
    setEditPaymentWindowHours(auc.paymentWindowHours || 48);
    setEditPhotos(auc.photos || []);
    setEditPhotoInput('');
    setEditError('');
    setIsEditModalOpen(true);
  };

  const handleUpdateAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAuction) return;

    if (editPhotos.length === 0) {
      setEditError('O leilão deve ter pelo menos uma foto real da carta.');
      return;
    }

    setEditSubmitting(true);
    setEditError('');

    try {
      await updateSellerAuction(editingAuction.id, {
        title: editTitle.trim(),
        description: editDescription.trim() || undefined,
        game: editGame,
        setName: editSetName.trim() || undefined,
        rarity: editRarity.trim() || undefined,
        condition: editCondition,
        photos: editPhotos,
        startingPrice: editingAuction.totalBids === 0 ? Number(editStartingPrice) : undefined,
        endTime: new Date(editEndTime).toISOString(),
        paymentWindowHours: Number(editPaymentWindowHours) || 48,
      });

      setIsEditModalOpen(false);
      setEditingAuction(null);
      await loadAuctions();
    } catch (err: any) {
      setEditError(err.message || 'Erro ao atualizar leilão');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleActivateAuction = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Iniciar Meu Leilão Ao Vivo',
      message: 'Deseja iniciar este lote imediatamente e colocá-lo Ao Vivo na vitrine oficial para disputa pública de lances?',
      confirmText: 'Sim, Iniciar Ao Vivo',
      confirmTone: 'gold',
      onConfirm: async () => {
        try {
          await activateSellerAuction(id);
          await loadAuctions();
        } catch (err: any) {
          alert(err.message || 'Erro ao iniciar leilão');
        }
      },
    });
  };

  const handleCancelAuction = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Cancelar Disputa do Leilão',
      message: 'Tem certeza de que deseja cancelar este lote? Esta ação encerrará a disputa e marcará o lote como cancelado.',
      confirmText: 'Sim, Cancelar Leilão',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await cancelSellerAuction(id);
          await loadAuctions();
        } catch (err: any) {
          alert(err.message || 'Erro ao cancelar leilão');
        }
      },
    });
  };

  const handleDeleteAuction = (id: string, title?: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Excluir Lote Definitivamente',
      message: `Tem certeza de que deseja excluir permanentemente o lote "${title || 'selecionado'}" e todos os seus lances? Esta ação apagará o lote do sistema e não poderá ser desfeita.`,
      confirmText: 'Sim, Excluir Definitivamente',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await deleteSellerAuction(id);
          await loadAuctions();
        } catch (err: any) {
          alert(err.message || 'Erro ao excluir lote');
        }
      },
    });
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setGame('pokemon');
    setSetName('');
    setRarity('');
    setCondition('NM');
    setStartingPrice(10);
    setStartTime(toLocalDatetimeInput(new Date()));
    setEndTime(toLocalDatetimeInput(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)));
    setAntiSnipingSeconds(120);
    setPaymentWindowHours(48);
    setStartImmediately(true);
    setPhotos([]);
    setPhotoInput('');
    setErrorMsg('');
  };

  return (
    <div className="admin-auctions-wrap">
      {/* Informações da Qualificação do Lojista */}
      <div
        className="seller-auction-qual-banner"
        style={{
          background: 'linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)',
          borderRadius: 14,
          padding: '16px 20px',
          marginBottom: 20,
          border: '1px solid #bfdbfe',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <span
            style={{
              background: '#2563eb',
              color: '#fff',
              fontSize: '0.75rem',
              fontWeight: 800,
              padding: '2px 8px',
              borderRadius: 6,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            ⭐ Leiloeiro Oficial Qualificado
          </span>
          <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: '#1e3a8a' }}>
            Você possui mais de 25 produtos cadastrados na sua loja. Seus lotes competem diretamente na vitrine oficial de leilões!
          </p>
        </div>
        <div className="seller-auction-qual-fee" style={{ textAlign: 'right' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', display: 'block' }}>Taxa por Arrematação:</span>
          <strong style={{ fontSize: '1.05rem', color: '#15803d' }}>5% de comissão</strong>
        </div>
      </div>

      {/* Abas do Lojista: Meus Lotes de Leilão vs Meus Spoilers */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: '0 auto 24px', width: '100%' }}>
        <div className="filter-chips" style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`chip ${activeTab === 'auctions' ? 'on' : ''}`}
            onClick={() => setActiveTab('auctions')}
            style={{ fontWeight: 700, padding: '8px 20px', borderRadius: 999 }}
          >
            🔨 Meus Lotes de Leilão ({auctions.length})
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'spoilers' ? 'on' : ''}`}
            onClick={() => setActiveTab('spoilers')}
            style={{ fontWeight: 700, padding: '8px 20px', borderRadius: 999 }}
          >
            🔥 Meus Spoilers & Próximas Atrações ({spoilers.length})
          </button>
        </div>

        {/* Botão de ação (+ Novo Leilão / + Novo Spoiler) */}
        <div className="auction-panel-actions" style={{ marginTop: 14, width: '100%', display: 'flex', justifyContent: 'center' }}>
          {activeTab === 'auctions' ? (
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => {
                resetForm();
                setIsModalOpen(true);
              }}
              style={{ fontWeight: 700, borderRadius: 10, padding: '10px 22px' }}
            >
              <PackagePlusIcon /> + Criar Novo Leilão da Minha Loja
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-gold"
              onClick={openNewSpoilerModal}
              style={{ fontWeight: 700, borderRadius: 10, padding: '10px 22px' }}
            >
              🔥 + Criar Spoiler da Minha Loja
            </button>
          )}
        </div>
      </div>

      {/* ABA 1: MEUS LOTES DE LEILÃO */}
      {activeTab === 'auctions' && (
        <div className="panel" style={{ borderRadius: 14 }}>
          <header className="panel-head" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 12px' }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
              🔨 Meus Lotes de Leilão ({auctions.length})
            </h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Gerencie seus lotes. Cada lote arrematado possui taxa de 5% da plataforma para garantia de pagamento e entrega.
            </p>
          </header>

          {/* Filtros de Status */}
          <div style={{ padding: '0 20px 16px', display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(['all', 'active', 'scheduled', 'ended', 'cancelled'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`chip ${filter === s ? 'on' : ''}`}
                onClick={() => setFilter(s)}
                style={{ fontSize: '0.82rem', padding: '5px 14px' }}
              >
                {s === 'all'
                  ? 'Todos os Meus Lotes'
                  : s === 'active'
                  ? '🔴 Ao Vivo'
                  : s === 'scheduled'
                  ? '📅 Agendados'
                  : s === 'ended'
                  ? '🏁 Encerrados'
                  : 'Cancelados'}
              </button>
            ))}
          </div>

          {/* Tabela de Leilões do Lojista */}
          {loading ? (
            <p className="empty" style={{ padding: '32px 0' }}>Carregando seus leilões...</p>
          ) : auctions.length === 0 ? (
            <p className="empty" style={{ padding: '32px 0' }}>Você ainda não cadastrou nenhum lote nesta categoria.</p>
          ) : (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Lote / Carta</th>
                    <th>Jogo</th>
                    <th>Estado</th>
                    <th>Preço Atual</th>
                    <th>Lances</th>
                    <th>Status</th>
                    <th>Término</th>
                    <th style={{ textAlign: 'center' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {auctions.map((auc) => (
                    <tr key={auc.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          {auc.photos[0] ? (
                            <ImageZoom
                              src={auc.photos[0]}
                              alt={auc.title}
                              style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'contain', background: '#f8fafc', border: '1px solid #e2e8f0' }}
                            />
                          ) : (
                            <div style={{ width: 44, height: 44, borderRadius: 6, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              🃏
                            </div>
                          )}
                          <div>
                            <strong>{auc.title}</strong>
                            {auc.setName && <span className="muted small" style={{ display: 'block' }}>{auc.setName}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge" style={{ fontSize: '0.78rem' }}>{getGameLabel(auc.game)}</span>
                      </td>
                      <td>
                        <span className="cond-tag">{auc.condition}</span>
                      </td>
                      <td>
                        <strong style={{ color: '#0f766e', fontSize: '0.95rem' }}>{brl(auc.currentPrice)}</strong>
                        <span className="muted small" style={{ display: 'block', fontSize: '0.72rem' }}>Inicial: {brl(auc.startingPrice)}</span>
                      </td>
                      <td>
                        <span style={{ fontWeight: 700 }}>{auc.totalBids}</span>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            auc.status === 'active'
                              ? 'badge-success'
                              : auc.status === 'scheduled'
                              ? 'badge-info'
                              : auc.status === 'ended'
                              ? 'badge-warning'
                              : 'badge-danger'
                          }`}
                          style={{ fontSize: '0.78rem', textTransform: 'uppercase' }}
                        >
                          {auc.status === 'active'
                            ? '🔴 Ao Vivo'
                            : auc.status === 'scheduled'
                            ? '📅 Agendado'
                            : auc.status === 'ended'
                            ? '🏁 Encerrado'
                            : 'Cancelado'}
                        </span>
                      </td>
                      <td>
                        <span className="muted small">{new Date(auc.endTime).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          {auc.status === 'scheduled' && (
                            <button
                              type="button"
                              className="btn btn-xs btn-gold"
                              onClick={() => handleActivateAuction(auc.id)}
                              title="Iniciar este leilão imediatamente (colocar Ao Vivo)"
                            >
                              🔴 Ao Vivo
                            </button>
                          )}
                          <Link
                            to={`/leiloes/${auc.id}`}
                            className="btn btn-xs btn-outline"
                            title="Ver página pública do leilão"
                            target="_blank"
                            rel="noreferrer"
                          >
                            👁️
                          </Link>
                          {auc.status !== 'ended' && auc.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn btn-xs btn-outline"
                              onClick={() => openEditModal(auc)}
                              title="Editar lote de leilão"
                            >
                              ✏️
                            </button>
                          )}
                          {auc.status === 'active' && (
                            <button
                              type="button"
                              className="btn btn-xs btn-outline"
                              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                              onClick={() => handleCancelAuction(auc.id)}
                              title="Cancelar disputa do leilão"
                            >
                              🛑
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-xs btn-outline"
                            style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                            onClick={() => handleDeleteAuction(auc.id, auc.title)}
                            title="Excluir leilão definitivamente"
                            aria-label="Excluir leilão definitivamente"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA 2: MEUS SPOILERS DE LEILÃO */}
      {activeTab === 'spoilers' && (
        <div className="panel" style={{ borderRadius: 14 }}>
          <header className="panel-head" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 12px' }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
              🔥 Meus Spoilers de Próximos Leilões ({spoilers.length})
            </h3>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Cartas raras da sua loja preparadas para atiçar os colecionadores antes de entrar em disputa oficial.
            </p>
          </header>

          {spoilers.length === 0 ? (
            <p className="empty" style={{ padding: '32px 0' }}>
              Nenhum spoiler cadastrado para sua loja. Clique no botão acima para criar o primeiro!
            </p>
          ) : (
            <div className="admin-spoilers-grid" style={{ padding: 20 }}>
              {spoilers.map((sp) => (
                <div key={sp.id || sp._id} className="admin-spoiler-card card">
                  <div className="admin-spoiler-thumb">
                    <img src={sp.imageUrl} alt={sp.title} />
                    <span className="badge-game">{getGameLabel(sp.game)}</span>
                  </div>
                  <div className="admin-spoiler-body">
                    <h4>{sp.title}</h4>
                    <p className="kicker">{sp.setName}</p>
                    {sp.description && <p className="desc">{sp.description}</p>}
                    <div className="admin-spoiler-meta">
                      <span>📅 Previsão:</span>
                      <span className="muted small">{sp.estimatedDate || 'Em breve'}</span>
                    </div>
                  </div>
                  <div className="admin-spoiler-actions">
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      onClick={() => openEditSpoilerModal(sp)}
                    >
                      ✏️ Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                      onClick={() => handleDeleteSpoiler(sp)}
                    >
                      🗑️ Excluir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL DE CRIAÇÃO DE LEILÃO DO LOJISTA */}
      {isModalOpen && (
        <Modal labelledBy="seller-create-modal-title" onClose={() => setIsModalOpen(false)}>
          <div style={{ maxWidth: 650, width: '100%', margin: '0 auto', padding: '4px 0' }}>
            <ModalHero
              titleId="seller-create-modal-title"
              icon={<TagIcon />}
              tone="gold"
              title="Novo Lote de Leilão da Minha Loja"
              subtitle="Cadastre uma carta real da sua loja para ser disputada publicamente por lances na plataforma."
            />

            {errorMsg && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateAuction} className="form" style={{ marginTop: 16 }}>
              <div className="form-group">
                <label>Título do Lote / Carta *</label>
                <input
                  type="text"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Charizard Base Set 1st Edition Shadowless"
                  required
                />
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Jogo (TCG) *</label>
                  <select
                    className="input"
                    value={game}
                    onChange={(e) => setGame(e.target.value)}
                  >
                    <optgroup label="Principais">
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

                <div className="form-group">
                  <label>Estado de Conservação *</label>
                  <select
                    className="input"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as any)}
                  >
                    <option value="NM">Near Mint (NM) - Impecável</option>
                    <option value="LP">Lightly Played (LP/SP) - Pouco Uso</option>
                    <option value="MP">Moderately Played (MP) - Marcas Médias</option>
                    <option value="HP">Heavily Played (HP) - Desgaste Intenso</option>
                    <option value="DMG">Damaged (DMG) - Danificada</option>
                  </select>
                </div>
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Coleção / Expansão</label>
                  <input
                    type="text"
                    className="input"
                    value={setName}
                    onChange={(e) => setSetName(e.target.value)}
                    placeholder="Ex: Base Set / Evolutions"
                  />
                </div>
                <div className="form-group">
                  <label>Raridade</label>
                  <input
                    type="text"
                    className="input"
                    value={rarity}
                    onChange={(e) => setRarity(e.target.value)}
                    placeholder="Ex: Secret Rare, Holo"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Descrição do Lote / Detalhes de Autenticidade</label>
                <textarea
                  className="input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descreva detalhes específicos da carta, marcas no verso, centrado, etc."
                />
              </div>

              {/* Upload de Fotos Reais */}
              <div className="form-group">
                <label>Fotos Reais da Carta (Obrigatório) *</label>
                <div className="auction-photo-input-row" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Cole a URL de uma foto ou envie arquivo ao lado"
                    value={photoInput}
                    onChange={(e) => setPhotoInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => handleAddPhotoUrl(false)}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    + Adicionar URL
                  </button>
                  <label
                    className="btn btn-secondary"
                    style={{ whiteSpace: 'nowrap', cursor: 'pointer', margin: 0 }}
                  >
                    {uploadingPhotos ? 'Enviando...' : '📁 Enviar Arquivo'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => handleFileUpload(e, false)}
                      style={{ display: 'none' }}
                      disabled={uploadingPhotos}
                    />
                  </label>
                </div>

                {photos.length > 0 && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                    {photos.map((p, idx) => (
                      <div
                        key={idx}
                        style={{
                          position: 'relative',
                          width: 70,
                          height: 70,
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid #cbd5e1',
                        }}
                      >
                        <img
                          src={p}
                          alt={`Foto ${idx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx, false)}
                          style={{
                            position: 'absolute',
                            top: 2,
                            right: 2,
                            background: 'rgba(0,0,0,0.6)',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '50%',
                            width: 18,
                            height: 18,
                            fontSize: 10,
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Configurações Financeiras e Temporais */}
              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Lance Inicial (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="input"
                    value={startingPrice}
                    onChange={(e) => setStartingPrice(Number(e.target.value))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Prazo de Pagamento do Vencedor (Horas)</label>
                  <input
                    type="number"
                    min="12"
                    max="168"
                    className="input"
                    value={paymentWindowHours}
                    onChange={(e) => setPaymentWindowHours(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Início do Leilão</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Término Previsto</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div style={{ margin: '14px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  id="sellerStartNow"
                  checked={startImmediately}
                  onChange={(e) => setStartImmediately(e.target.checked)}
                />
                <label htmlFor="sellerStartNow" style={{ margin: 0, fontWeight: 700, cursor: 'pointer' }}>
                  🔴 Iniciar lote imediatamente ao publicar (Lote Ao Vivo agora)
                </label>
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '10px 14px',
                  fontSize: '0.82rem',
                  color: '#64748b',
                  marginBottom: 16,
                }}
              >
                🔒 <strong>Taxa da Plataforma:</strong> Será retido 5% do valor arrematado quando o vencedor concluir o pagamento.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-gold"
                  disabled={submitting || uploadingPhotos}
                  style={{ fontWeight: 700 }}
                >
                  {submitting ? 'Publicando...' : uploadingPhotos ? 'Enviando fotos...' : 'Publicar Meu Leilão'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* MODAL DE EDIÇÃO DE LEILÃO DO LOJISTA */}
      {isEditModalOpen && (
        <Modal labelledBy="seller-edit-modal-title" onClose={() => setIsEditModalOpen(false)}>
          <div style={{ maxWidth: 650, width: '100%', margin: '0 auto', padding: '4px 0' }}>
            <ModalHero
              titleId="seller-edit-modal-title"
              icon={<TagIcon />}
              tone="gold"
              title="Editar Meu Lote de Leilão"
              subtitle="Atualize os dados, fotos ou o horário de término do seu lote."
            />

            {editError && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                {editError}
              </div>
            )}

            <form onSubmit={handleUpdateAuction} className="form" style={{ marginTop: 16 }}>
              <div className="form-group">
                <label>Título do Lote / Carta *</label>
                <input
                  type="text"
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Jogo (TCG) *</label>
                  <select
                    className="input"
                    value={editGame}
                    onChange={(e) => setEditGame(e.target.value)}
                  >
                    <optgroup label="Principais">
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

                <div className="form-group">
                  <label>Estado de Conservação *</label>
                  <select
                    className="input"
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as any)}
                  >
                    <option value="NM">Near Mint (NM)</option>
                    <option value="LP">Lightly Played (LP/SP)</option>
                    <option value="MP">Moderately Played (MP)</option>
                    <option value="HP">Heavily Played (HP)</option>
                    <option value="DMG">Damaged (DMG)</option>
                  </select>
                </div>
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Coleção / Expansão</label>
                  <input
                    type="text"
                    className="input"
                    value={editSetName}
                    onChange={(e) => setEditSetName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Raridade</label>
                  <input
                    type="text"
                    className="input"
                    value={editRarity}
                    onChange={(e) => setEditRarity(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Descrição</label>
                <textarea
                  className="input"
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </div>

              {/* Upload de Fotos no Edit */}
              <div className="form-group">
                <label>Fotos da Carta (Obrigatório) *</label>
                <div className="auction-photo-input-row" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="URL da foto"
                    value={editPhotoInput}
                    onChange={(e) => setEditPhotoInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => handleAddPhotoUrl(true)}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    + URL
                  </button>
                  <label
                    className="btn btn-secondary"
                    style={{ whiteSpace: 'nowrap', cursor: 'pointer', margin: 0 }}
                  >
                    {editUploadingPhotos ? 'Enviando...' : '📁 Arquivo'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => handleFileUpload(e, true)}
                      style={{ display: 'none' }}
                      disabled={editUploadingPhotos}
                    />
                  </label>
                </div>

                {editPhotos.length > 0 && (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                    {editPhotos.map((p, idx) => (
                      <div
                        key={idx}
                        style={{
                          position: 'relative',
                          width: 70,
                          height: 70,
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid #cbd5e1',
                        }}
                      >
                        <img
                          src={p}
                          alt={`Foto ${idx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx, true)}
                          style={{
                            position: 'absolute',
                            top: 2,
                            right: 2,
                            background: 'rgba(0,0,0,0.6)',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '50%',
                            width: 18,
                            height: 18,
                            fontSize: 10,
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-group">
                  <label>Lance Inicial (R$) {editingAuction && editingAuction.totalBids > 0 && '(Travado)'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="input"
                    value={editStartingPrice}
                    onChange={(e) => setEditStartingPrice(Number(e.target.value))}
                    disabled={Boolean(editingAuction && editingAuction.totalBids > 0)}
                  />
                </div>

                <div className="form-group">
                  <label>Prazo de Pagamento (Horas)</label>
                  <input
                    type="number"
                    min="12"
                    max="168"
                    className="input"
                    value={editPaymentWindowHours}
                    onChange={(e) => setEditPaymentWindowHours(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Data e Horário de Término</label>
                <input
                  type="datetime-local"
                  className="input"
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-gold"
                  disabled={editSubmitting || editUploadingPhotos}
                  style={{ fontWeight: 700 }}
                >
                  {editSubmitting ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* MODAL DE SPOILER DO LOJISTA */}
      {isSpoilersModalOpen && (
        <Modal labelledBy="seller-spoiler-modal-title" onClose={() => setIsSpoilersModalOpen(false)}>
          <div style={{ maxWidth: 520, width: '100%', margin: '0 auto', padding: '4px 0' }}>
            <ModalHero
              titleId="seller-spoiler-modal-title"
              icon={<TagIcon />}
              tone="gold"
              title={editingSpoiler ? 'Editar Meu Spoiler' : 'Novo Spoiler da Minha Loja'}
              subtitle="Anuncie uma carta rara da sua loja antes de iniciar o leilão para atrair compradores."
            />

            {spoilerError && (
              <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                {spoilerError}
              </div>
            )}

            <form onSubmit={handleSaveSpoiler} className="form" style={{ marginTop: 14 }}>
              <div className="form-group">
                <label>Nome da Carta / Título *</label>
                <input
                  type="text"
                  className="input"
                  value={spoilerTitle}
                  onChange={(e) => setSpoilerTitle(e.target.value)}
                  placeholder="Ex: Rayquaza VMAX Alt Art"
                  required
                />
              </div>

              <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label>Jogo (TCG) *</label>
                  <select
                    className="input"
                    value={spoilerGame}
                    onChange={(e) => setSpoilerGame(e.target.value)}
                  >
                    {TOP_GAMES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.icon} {g.label}
                      </option>
                    ))}
                    {EXTENDED_GAMES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Coleção / Expansão *</label>
                  <input
                    type="text"
                    className="input"
                    value={spoilerSetName}
                    onChange={(e) => setSpoilerSetName(e.target.value)}
                    placeholder="Ex: Céus em Evolução"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>URL da Imagem da Carta *</label>
                <input
                  type="text"
                  className="input"
                  value={spoilerImageUrl}
                  onChange={(e) => setSpoilerImageUrl(e.target.value)}
                  placeholder="https://exemplo.com/carta.jpg"
                  required
                />
              </div>

              <div className="form-group">
                <label>Previsão / Chamada</label>
                <input
                  type="text"
                  className="input"
                  value={spoilerEstimatedDate}
                  onChange={(e) => setSpoilerEstimatedDate(e.target.value)}
                  placeholder="Ex: Próxima Sexta-feira 20h / Em breve"
                />
              </div>

              <div className="form-group">
                <label>Descrição do Spoiler</label>
                <textarea
                  className="input"
                  rows={2}
                  value={spoilerDescription}
                  onChange={(e) => setSpoilerDescription(e.target.value)}
                  placeholder="Breve comentário ou raridade da carta..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setIsSpoilersModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-gold"
                  disabled={spoilerSubmitting}
                  style={{ fontWeight: 700 }}
                >
                  {spoilerSubmitting ? 'Salvando...' : 'Publicar Spoiler'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* MODAL DE CONFIRMAÇÃO REUTILIZÁVEL */}
      {confirmModal.isOpen && (
        <Modal labelledBy="seller-confirm-modal-title" onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}>
          <div style={{ maxWidth: 440, width: '100%', margin: '0 auto', textAlign: 'center', padding: '10px 0' }}>
            <div style={{ fontSize: '2.8rem', marginBottom: 12 }}>
              {confirmModal.confirmTone === 'danger' ? '⚠️' : '🔨'}
            </div>
            <h3 id="seller-confirm-modal-title" style={{ fontSize: '1.3rem', fontWeight: 800, margin: '0 0 8px' }}>
              {confirmModal.title}
            </h3>
            <p style={{ color: '#64748b', fontSize: '0.92rem', lineHeight: 1.5, margin: '0 0 24px' }}>
              {confirmModal.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                style={{ minWidth: 100 }}
              >
                Voltar
              </button>
              <button
                type="button"
                className={`btn ${confirmModal.confirmTone === 'danger' ? 'btn-danger' : 'btn-gold'}`}
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                  await fn();
                }}
                style={{ fontWeight: 700, minWidth: 140 }}
              >
                {confirmModal.confirmText || 'Confirmar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
