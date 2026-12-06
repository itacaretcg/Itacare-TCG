import { useState, useEffect, useCallback, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  fetchAuctions,
  fetchAdminAuctions,
  createAdminAuction,
  updateAdminAuction,
  activateAdminAuction,
  cancelAdminAuction,
  deleteAdminAuction,
  fetchAdminAuctionAudit,
  fetchAdminAuctionSpoilers,
  createAdminAuctionSpoiler,
  updateAdminAuctionSpoiler,
  deleteAdminAuctionSpoiler,
  notifyPendingAuctionWinners,
  type PublicAuction,
  type PublicAuctionSpoiler,
} from '../services/auctionService';
import { api, brl, TOP_GAMES, EXTENDED_GAMES } from '../lib/api';
import Modal from './Modal';
import ModalHero from './ModalHero';
import ImageZoom from './ImageZoom';
import { BarChartIcon, PackagePlusIcon, TagIcon } from './Icons';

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

export default function AdminAuctionsSection() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // Aba ativa na seção de leilões: 'auctions' (Lotes em Leilão), 'spoilers' (Spoilers) ou 'audit' (Auditoria)
  const [adminTab, setAdminTab] = useState<'auctions' | 'spoilers' | 'audit'>('auctions');

  const [auctions, setAuctions] = useState<PublicAuction[]>([]);
  const [loading, setLoading] = useState(true);
  const [notifyingWinners, setNotifyingWinners] = useState(false);
  const [notifyBanner, setNotifyBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'scheduled' | 'ended' | 'cancelled'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  // Auditoria em aba dedicada
  const [selectedAuditAuctionId, setSelectedAuditAuctionId] = useState<string>('');
  const [auditData, setAuditData] = useState<{ auction: any; bids: any[] } | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);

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

  // Spoilers de Leilão
  const [spoilers, setSpoilers] = useState<PublicAuctionSpoiler[]>([]);
  const [isSpoilersModalOpen, setIsSpoilersModalOpen] = useState(false);
  const [editingSpoiler, setEditingSpoiler] = useState<PublicAuctionSpoiler | null>(null);
  const [spoilerTitle, setSpoilerTitle] = useState('');
  const [spoilerImageUrl, setSpoilerImageUrl] = useState('');
  const [spoilerSetName, setSpoilerSetName] = useState('');
  const [spoilerGame, setSpoilerGame] = useState<string>('pokemon');
  const [spoilerEstimatedDate, setSpoilerEstimatedDate] = useState('');
  const [spoilerSubmitting, setSpoilerSubmitting] = useState(false);
  const [spoilerError, setSpoilerError] = useState('');
  const [uploadingSpoiler, setUploadingSpoiler] = useState(false);

  // Formulário de Criação de Leilão
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [game, setGame] = useState<string>('pokemon');
  const [setName, setSetName] = useState('');
  const [rarity, setRarity] = useState('');
  const [condition, setCondition] = useState('NM');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [startImmediately, setStartImmediately] = useState(true);
  const [startingPrice, setStartingPrice] = useState<number | ''>(50);
  const [startDateTime, setStartDateTime] = useState(() => toLocalDatetimeInput(new Date()));
  const [endDateTime, setEndDateTime] = useState(() => {
    const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // 3 dias
    return toLocalDatetimeInput(d);
  });
  const [paymentWindowHours, setPaymentWindowHours] = useState<number>(48);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Formulário de Edição de Leilão
  const [editingAuction, setEditingAuction] = useState<PublicAuction | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editGame, setEditGame] = useState('pokemon');
  const [editSetName, setEditSetName] = useState('');
  const [editRarity, setEditRarity] = useState('');
  const [editCondition, setEditCondition] = useState('NM');
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [editStartingPrice, setEditStartingPrice] = useState<number | ''>(50);
  const [editEndTime, setEditEndTime] = useState('');
  const [editPaymentWindowHours, setEditPaymentWindowHours] = useState<number>(48);
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editUploadingPhotos, setEditUploadingPhotos] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminAuctions({ status: filter === 'all' ? 'any' : filter, limit: 50 });
      setAuctions(res.auctions);
    } catch (err) {
      console.error('Falha ao listar leilões no painel:', err);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Auto-refresh silencioso dos leilões a cada 6 segundos para acompanhar lances ao vivo
  useEffect(() => {
    if (adminTab !== 'auctions') return;
    const interval = setInterval(() => {
      fetchAdminAuctions({ status: filter === 'all' ? 'any' : filter, limit: 50 })
        .then((res) => setAuctions(res.auctions))
        .catch(() => {});
    }, 6000);
    return () => clearInterval(interval);
  }, [adminTab, filter]);

  const loadSpoilers = useCallback(async () => {
    try {
      const res = await fetchAdminAuctionSpoilers();
      setSpoilers(res.spoilers || []);
    } catch (err) {
      console.error('Falha ao listar spoilers no admin:', err);
    }
  }, []);

  useEffect(() => {
    loadSpoilers();
  }, [loadSpoilers]);

  // --- Handlers de Upload de Fotos ---
  const handleUploadSpoilerPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSpoiler(true);
    setSpoilerError('');
    try {
      const res = await api.uploadImage(file);
      if (res?.url) {
        setSpoilerImageUrl(res.url);
      }
    } catch (err: any) {
      setSpoilerError(err.message || 'Erro ao enviar foto do spoiler');
    } finally {
      setUploadingSpoiler(false);
      e.target.value = '';
    }
  };

  const handleUploadAuctionPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingPhotos(true);
    setErrorMsg('');
    try {
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const res = await api.uploadImage(file);
        if (res?.url) {
          urls.push(res.url);
        }
      }
      setPhotos((prev) => [...prev, ...urls]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao enviar fotos do leilão');
    } finally {
      setUploadingPhotos(false);
      e.target.value = '';
    }
  };

  const handleUploadEditAuctionPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setEditUploadingPhotos(true);
    setEditError('');
    try {
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const res = await api.uploadImage(file);
        if (res?.url) {
          urls.push(res.url);
        }
      }
      setEditPhotos((prev) => [...prev, ...urls]);
    } catch (err: any) {
      setEditError(err.message || 'Erro ao enviar fotos');
    } finally {
      setEditUploadingPhotos(false);
      e.target.value = '';
    }
  };

  // --- Handlers de Spoilers ---
  const handleOpenNewSpoiler = () => {
    setEditingSpoiler(null);
    setSpoilerTitle('');
    setSpoilerImageUrl('');
    setSpoilerSetName('');
    setSpoilerGame('pokemon');
    setSpoilerEstimatedDate('');
    setSpoilerError('');
    setIsSpoilersModalOpen(true);
  };

  const handleOpenEditSpoiler = (sp: PublicAuctionSpoiler) => {
    setEditingSpoiler(sp);
    setSpoilerTitle(sp.title);
    setSpoilerImageUrl(sp.imageUrl);
    setSpoilerSetName(sp.setName);
    setSpoilerGame(sp.game || 'pokemon');
    setSpoilerEstimatedDate(sp.estimatedDate || '');
    setSpoilerError('');
    setIsSpoilersModalOpen(true);
  };

  const handleCreateOrUpdateSpoiler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spoilerImageUrl.trim()) {
      setSpoilerError('Selecione ou envie uma foto para o spoiler da carta.');
      return;
    }
    if (!spoilerSetName.trim()) {
      setSpoilerError('Nome da expansão é obrigatório.');
      return;
    }

    try {
      setSpoilerSubmitting(true);
      setSpoilerError('');
      if (editingSpoiler) {
        await updateAdminAuctionSpoiler(editingSpoiler.id || editingSpoiler._id!, {
          title: spoilerTitle.trim(),
          imageUrl: spoilerImageUrl.trim(),
          setName: spoilerSetName.trim(),
          game: spoilerGame,
          estimatedDate: spoilerEstimatedDate.trim(),
        });
      } else {
        await createAdminAuctionSpoiler({
          title: spoilerTitle.trim(),
          imageUrl: spoilerImageUrl.trim(),
          setName: spoilerSetName.trim(),
          game: spoilerGame,
          estimatedDate: spoilerEstimatedDate.trim(),
        });
      }
      setIsSpoilersModalOpen(false);
      setEditingSpoiler(null);
      loadSpoilers();
    } catch (err: any) {
      setSpoilerError(err.message || 'Erro ao salvar spoiler');
    } finally {
      setSpoilerSubmitting(false);
    }
  };

  const handleDeleteSpoiler = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Excluir Spoiler de Leilão',
      message: 'Tem certeza de que deseja excluir este spoiler? O lote prévio será removido da vitrine pública imediatamente.',
      confirmText: 'Sim, Excluir',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await deleteAdminAuctionSpoiler(id);
          loadSpoilers();
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        } catch (err: any) {
          alert(err.message || 'Erro ao excluir spoiler');
        }
      },
    });
  };

  // --- Handlers de Leilão ---
  const handleAddPhoto = () => {
    if (!photoUrl.trim()) return;
    setPhotos((prev) => [...prev, photoUrl.trim()]);
    setPhotoUrl('');
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddEditPhoto = () => {
    if (!editPhotoUrl.trim()) return;
    setEditPhotos((prev) => [...prev, editPhotoUrl.trim()]);
    setEditPhotoUrl('');
  };

  const handleRemoveEditPhoto = (idx: number) => {
    setEditPhotos((prev) => prev.filter((_, i) => i !== idx));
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
        startTime: startImmediately ? new Date().toISOString() : new Date(startDateTime).toISOString(),
        endTime: new Date(endDateTime).toISOString(),
        paymentWindowHours: Number(paymentWindowHours) || 48,
        antiSnipingSeconds: 120,
        startImmediately,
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

  const handleOpenEditAuction = (auc: PublicAuction) => {
    setEditingAuction(auc);
    setEditTitle(auc.title);
    setEditDescription(auc.description || '');
    setEditGame(auc.game || 'pokemon');
    setEditSetName(auc.setName || '');
    setEditRarity(auc.rarity || '');
    setEditCondition(auc.condition || 'NM');
    setEditPhotos(auc.photos || []);
    setEditStartingPrice(auc.startingPrice);
    setEditEndTime(toLocalDatetimeInput(new Date(auc.endTime)));
    setEditPaymentWindowHours(auc.paymentWindowHours || 48);
    setEditError('');
  };

  const handleUpdateAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAuction) return;
    if (editPhotos.length === 0) {
      setEditError('O leilão deve ter pelo menos uma foto real da carta.');
      return;
    }
    if (!editStartingPrice || editStartingPrice <= 0) {
      setEditError('O lance inicial deve ser maior que zero.');
      return;
    }

    try {
      setEditSubmitting(true);
      setEditError('');
      await updateAdminAuction(editingAuction.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        game: editGame,
        setName: editSetName.trim(),
        rarity: editRarity.trim(),
        condition: editCondition,
        photos: editPhotos,
        startingPrice: Number(editStartingPrice),
        endTime: new Date(editEndTime).toISOString(),
        paymentWindowHours: Number(editPaymentWindowHours) || 48,
      });
      setEditingAuction(null);
      loadList();
    } catch (err: any) {
      setEditError(err.message || 'Erro ao atualizar leilão');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleActivateAuction = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Iniciar Leilão Ao Vivo',
      message: 'Deseja iniciar este leilão imediatamente e colocá-lo Ao Vivo na vitrine oficial para disputa pública de lances?',
      confirmText: 'Sim, Iniciar Ao Vivo',
      confirmTone: 'gold',
      onConfirm: async () => {
        try {
          await activateAdminAuction(id);
          loadList();
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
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
      message: 'Tem certeza de que deseja cancelar este leilão? Esta ação encerrará a disputa e marcará o lote como cancelado.',
      confirmText: 'Sim, Cancelar Leilão',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await cancelAdminAuction(id);
          loadList();
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        } catch (err: any) {
          alert(err.message || 'Erro ao cancelar leilão');
        }
      },
    });
  };

  const handleDeleteAuction = (id: string, title?: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Excluir Leilão Definitivamente',
      message: `Tem certeza de que deseja excluir permanentemente o leilão "${title || 'selecionado'}" e todos os seus lances? Esta ação apagará o lote do sistema e não poderá ser desfeita.`,
      confirmText: 'Sim, Excluir Definitivamente',
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await deleteAdminAuction(id);
          loadList();
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        } catch (err: any) {
          alert(err.message || 'Erro ao excluir leilão');
        }
      },
    });
  };

  const handleLoadAuditForAuction = async (id: string) => {
    setSelectedAuditAuctionId(id);
    if (!id) {
      setAuditData(null);
      return;
    }
    setAuditLoading(true);
    try {
      const data = await fetchAdminAuctionAudit(id);
      setAuditData(data);
    } catch (err: any) {
      alert(err.message || 'Erro ao carregar auditoria');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleOpenAudit = (id: string) => {
    handleLoadAuditForAuction(id);
    setAdminTab('audit');
  };

  return (
    <div className="auction-panel-root" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Abas Superiores de Alternância: Lotes de Leilão vs Spoilers vs Auditoria */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, margin: '0 auto 12px', width: '100%' }}>
        <div className="chip-row" style={{ margin: 0, display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8, width: '100%' }}>
          <button
            type="button"
            className={`chip ${adminTab === 'auctions' ? 'on' : ''}`}
            onClick={() => setAdminTab('auctions')}
            style={{ fontSize: '0.92rem', padding: '8px 18px', fontWeight: 700 }}
          >
            🔨 Lotes em Leilão ({auctions.length})
          </button>
          <button
            type="button"
            className={`chip ${adminTab === 'spoilers' ? 'on' : ''}`}
            onClick={() => setAdminTab('spoilers')}
            style={{ fontSize: '0.92rem', padding: '8px 18px', fontWeight: 700 }}
          >
            🔥 Spoilers & Próximas Atrações ({spoilers.length})
          </button>
          {/* Aba de Auditoria disponível EXCLUSIVAMENTE para o Administrador da plataforma */}
          {isAdmin && (
            <button
              type="button"
              className={`chip ${adminTab === 'audit' ? 'on' : ''}`}
              onClick={() => {
                setAdminTab('audit');
                if (!selectedAuditAuctionId && auctions.length > 0) {
                  handleLoadAuditForAuction(auctions[0].id);
                }
              }}
              style={{ fontSize: '0.92rem', padding: '8px 18px', fontWeight: 700 }}
            >
              🔍 Auditoria de Lances
            </button>
          )}
        </div>

        {/* Botão de ação (+ Novo Leilão / + Novo Spoiler) rigorosamente centralizado */}
        {(adminTab === 'auctions' || adminTab === 'spoilers') && (
          <div className="auction-panel-actions" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 10, width: '100%' }}>
            {adminTab === 'auctions' ? (
              <>
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={() => setIsModalOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  <PackagePlusIcon /> + Novo Leilão
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-blue"
                    disabled={notifyingWinners}
                    onClick={() =>
                      setConfirmModal({
                        isOpen: true,
                        title: 'Notificar vencedores e 2º colocados?',
                        message:
                          'Para todos os leilões encerrados com pagamento pendente, o sistema vai gerar o QR Code Pix (Mercado Pago na loja oficial / Pix direto em vendedores), enviar notificação no sino + e-mail aos vencedores e avisar os 2º colocados sobre a Segunda Chance.',
                        confirmText: 'Gerar Pix e notificar agora',
                        confirmTone: 'blue',
                        onConfirm: async () => {
                          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                          setNotifyingWinners(true);
                          setNotifyBanner(null);
                          try {
                            const res = await notifyPendingAuctionWinners();
                            setNotifyBanner({ type: 'ok', text: res.message });
                          } catch (err: any) {
                            setNotifyBanner({ type: 'err', text: err?.message || 'Erro ao notificar vencedores.' });
                          } finally {
                            setNotifyingWinners(false);
                          }
                        },
                      })
                    }
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    {notifyingWinners ? 'Enviando notificações e gerando Pix...' : '🔔 Notificar vencedores e gerar Pix'}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="btn btn-gold"
                onClick={handleOpenNewSpoiler}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, margin: '0 auto' }}
              >
                + Novo Spoiler
              </button>
            )}
          </div>
        )}
        {notifyBanner && (
          <p
            className={notifyBanner.type === 'ok' ? 'success center' : 'error center'}
            style={{ margin: '10px auto 0', maxWidth: 680 }}
          >
            {notifyBanner.text}
          </p>
        )}
      </div>

      {/* ABA 1: GESTÃO DE LOTES DE LEILÃO */}
      {adminTab === 'auctions' && (
        <section className="panel">
          <header className="panel-head" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 12px' }}>
            <h3 style={{ margin: 0, textAlign: 'center' }}>
              {isAdmin ? `🔨 Lotes de Leilão da Plataforma (${auctions.length})` : `🔨 Meus Lotes de Leilão (${auctions.length})`}
            </h3>
            <p className="muted small" style={{ margin: '4px auto 0', textAlign: 'center', maxWidth: 640 }}>
              {isAdmin
                ? 'Controle geral de lotes ao vivo, agendados e encerrados em todas as lojas da plataforma.'
                : 'Gerencie os lotes criados pela sua loja. A taxa da plataforma é de 5% sobre os arremates.'}
            </p>
          </header>

          {/* Linha de Chips / Filtros */}
          <div style={{ padding: '0 16px 12px' }}>
            <div className="chip-row" style={{ justifyContent: 'center', margin: '4px 0 10px' }}>
              {(['all', 'active', 'scheduled', 'ended', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`chip ${filter === st ? 'on' : ''}`}
                  onClick={() => setFilter(st)}
                >
                  {st === 'all'
                    ? 'Todos'
                    : st === 'active'
                    ? '🔴 Ao Vivo'
                    : st === 'scheduled'
                    ? '📅 Agendados'
                    : st === 'ended'
                    ? '🏁 Encerrados'
                    : 'Cancelados'}
                </button>
              ))}
            </div>
          </div>

          {/* Tabela de Leilões */}
          <div className="table-wrap">
            {loading ? (
              <p className="empty" style={{ padding: '32px 0' }}>Carregando leilões cadastrados...</p>
            ) : auctions.length === 0 ? (
              <p className="empty" style={{ padding: '32px 0' }}>Nenhum leilão encontrado nesta categoria.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Jogo / Condição</th>
                    <th>Preço Atual</th>
                    <th>Lances</th>
                    <th>Líder</th>
                    <th>Prazo Pagamento</th>
                    <th>Encerramento</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {auctions.map((auc) => (
                    <tr key={auc.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {auc.photos[0] ? (
                            <ImageZoom
                              src={auc.photos[0]}
                              alt=""
                              style={{
                                width: 36,
                                height: 48,
                                objectFit: 'contain',
                                borderRadius: 6,
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 36,
                                height: 48,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: '#f1f5f9',
                                borderRadius: 6,
                              }}
                            >
                              🃏
                            </div>
                          )}
                          <div>
                            <strong style={{ display: 'block', fontSize: '0.88rem' }}>{auc.title}</strong>
                            {auc.setName && <span className="muted small">{auc.setName}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="product-row-game-badge">
                          {getGameLabel(auc.game)}
                        </span>
                        <span className="cond-tag">{auc.condition}</span>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--blue-dark)', fontSize: '0.95rem' }}>
                          {brl(auc.currentPrice)}
                        </strong>
                      </td>
                      <td>
                        <strong>{auc.totalBids}</strong>
                      </td>
                      <td>
                        <span className="muted small">{auc.currentWinnerMasked || '-'}</span>
                      </td>
                      <td>
                        <span className="cond-tag" style={{ background: '#f8fafc', color: 'var(--ink)' }}>
                          ⏱️ {auc.paymentWindowHours || 48}h
                        </span>
                      </td>
                      <td>
                        <span className="muted small">
                          {new Date(auc.endTime).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </td>
                      <td>
                        <span
                          className="cond-tag"
                          style={{
                            background:
                              auc.status === 'active'
                                ? '#e6f7ed'
                                : auc.status === 'scheduled'
                                ? '#e0f2fe'
                                : auc.status === 'ended'
                                ? '#f3e8ff'
                                : '#fee2e2',
                            color:
                              auc.status === 'active'
                                ? '#1e7e34'
                                : auc.status === 'scheduled'
                                ? '#0369a1'
                                : auc.status === 'ended'
                                ? '#7e22ce'
                                : '#b91c1c',
                          }}
                        >
                          {auc.status === 'active'
                            ? 'Ao Vivo'
                            : auc.status === 'scheduled'
                            ? 'Agendado'
                            : auc.status === 'ended'
                            ? 'Encerrado'
                            : 'Cancelado'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {auc.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => handleActivateAuction(auc.id)}
                            className="table-btn ok"
                            style={{ marginRight: 6, fontWeight: 700 }}
                            title="Iniciar este leilão imediatamente (colocar Ao Vivo)"
                          >
                            🔴 Iniciar
                          </button>
                        )}
                        <Link
                          to={`/leiloes/${auc.id}`}
                          target="_blank"
                          className="table-btn ok"
                          style={{ textDecoration: 'none', marginRight: 6 }}
                        >
                          Ver Sala
                        </Link>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleOpenAudit(auc.id)}
                            className="table-btn"
                            title="Abrir Auditoria de Lances deste lote"
                            aria-label="Auditoria"
                            style={{ marginRight: 4, padding: '3px 8px' }}
                          >
                            🔍
                          </button>
                        )}
                        {auc.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditAuction(auc)}
                            className="table-btn"
                            title="Editar lote de leilão"
                            aria-label="Editar lote"
                            style={{ marginRight: 4, padding: '3px 8px' }}
                          >
                            ✏️
                          </button>
                        )}
                        {auc.status !== 'cancelled' && auc.status !== 'ended' && (
                          <button
                            type="button"
                            onClick={() => handleCancelAuction(auc.id)}
                            className="table-btn warning"
                            title="Cancelar disputa do leilão"
                            aria-label="Cancelar disputa"
                            style={{ marginRight: 4, padding: '3px 8px' }}
                          >
                            🚫
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteAuction(auc.id, auc.title)}
                          className="table-btn danger"
                          title="Excluir leilão definitivamente"
                          aria-label="Excluir leilão definitivamente"
                          style={{ padding: '3px 8px' }}
                        >
                          🗑️
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* ABA 2: GESTÃO DIRETA DE SPOILERS */}
      {adminTab === 'spoilers' && (
        <section className="panel">
          <header className="panel-head" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 12px' }}>
            <h3 style={{ margin: 0, textAlign: 'center' }}>
              {isAdmin ? `🔥 Spoilers de Próximos Leilões (${spoilers.length})` : `🔥 Meus Spoilers de Próximos Leilões (${spoilers.length})`}
            </h3>
            <p className="muted small" style={{ margin: '4px auto 0', textAlign: 'center', maxWidth: 640 }}>
              {isAdmin
                ? 'Cartas raras e expansões preparadas para atiçar os colecionadores antes do leilão oficial.'
                : 'Cartas raras da sua loja preparadas para atiçar os colecionadores antes de entrar em leilão.'}
            </p>
          </header>

          <div className="table-wrap">
            {spoilers.length === 0 ? (
              <p className="empty" style={{ padding: '32px 0' }}>
                Nenhum spoiler cadastrado. Clique em "+ Novo Spoiler" acima para publicar o primeiro!
              </p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Carta</th>
                    <th>Expansão</th>
                    <th>Jogo TCG</th>
                    <th>Previsão / Observação</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {spoilers.map((sp) => (
                    <tr key={sp.id || sp._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <ImageZoom
                            src={sp.imageUrl}
                            alt={sp.title}
                            style={{
                              width: 38,
                              height: 52,
                              objectFit: 'contain',
                              borderRadius: 6,
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                            }}
                          />
                          <strong style={{ fontSize: '0.9rem' }}>{sp.title}</strong>
                        </div>
                      </td>
                      <td>
                        <span className="cond-tag" style={{ background: '#f0f7ff', color: 'var(--blue-dark)' }}>
                          📦 {sp.setName}
                        </span>
                      </td>
                      <td>
                        <span className="product-row-game-badge">{getGameLabel(sp.game)}</span>
                      </td>
                      <td>
                        <span className="muted small">{sp.estimatedDate || 'Em breve'}</span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditSpoiler(sp)}
                          className="table-btn"
                          title="Editar spoiler"
                          aria-label="Editar spoiler"
                          style={{ marginRight: 4, padding: '3px 8px' }}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSpoiler(sp.id || sp._id!)}
                          className="table-btn danger"
                          title="Excluir spoiler"
                          aria-label="Excluir spoiler"
                          style={{ padding: '3px 8px' }}
                        >
                          🗑️
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* ABA 3: AUDITORIA DE LANCES & ANTI-FRAUDE (Aba dedicada espaçosa) */}
      {adminTab === 'audit' && (
        <section className="panel">
          <header className="panel-head" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 20px 12px' }}>
            <h3 style={{ margin: 0, textAlign: 'center' }}>🔍 Auditoria de Lances & Registro Anti-Fraude</h3>
            <p className="muted small" style={{ margin: '4px auto 0', textAlign: 'center', maxWidth: 640 }}>
              Inspeção da caixa-preta de lances: carimbo de data/hora, lances secretos de robô (maxBid), endereços IP e desempates matemáticos.
            </p>
          </header>

          {/* Seletor de Lote para Auditoria */}
          <div className="auction-audit-toolbar" style={{ padding: '0 20px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div className="auction-audit-selector-row" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
              <label htmlFor="audit-auction-selector" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                Selecionar Lote para Auditar:
              </label>
              <select
                id="audit-auction-selector"
                value={selectedAuditAuctionId}
                onChange={(e) => handleLoadAuditForAuction(e.target.value)}
                style={{ width: '100%', maxWidth: 420, minWidth: 0, padding: '8px 12px', borderRadius: 8, border: '1px solid #d5e3ee', background: '#fff' }}
              >
                <option value="">Selecione um lote cadastrado...</option>
                {auctions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.status === 'active' ? 'Ao Vivo' : a.status === 'ended' ? 'Encerrado' : a.status}) - {a.totalBids} lances
                  </option>
                ))}
              </select>
              {selectedAuditAuctionId && (
                <button
                  type="button"
                  className="table-btn"
                  onClick={() => handleLoadAuditForAuction(selectedAuditAuctionId)}
                  title="Atualizar dados de auditoria"
                >
                  🔄 Atualizar
                </button>
              )}
            </div>
          </div>

          {auditLoading ? (
            <p className="empty" style={{ padding: '40px 0' }}>Carregando dados confidenciais de auditoria...</p>
          ) : !auditData ? (
            <div style={{ textAlign: 'center', padding: '48px 20px' }}>
              <span style={{ fontSize: '3rem', display: 'block', marginBottom: 10 }}>🔍📋</span>
              <strong style={{ display: 'block', fontSize: '1.05rem', color: 'var(--ink)' }}>
                Nenhum lote selecionado para auditoria
              </strong>
              <p className="muted small" style={{ maxWidth: 460, margin: '6px auto 16px' }}>
                Escolha um lote no seletor acima para auditar o log detalhado de lances ou clique no ícone 🔍 na tabela de leilões.
              </p>
            </div>
          ) : (
            <div style={{ padding: '0 20px 24px' }}>
              {/* Card de Resumo do Lote Auditado */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px', marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <span className="cond-tag" style={{ background: '#e0f2fe', color: '#0369a1', fontWeight: 700 }}>
                      {auditData.auction.status === 'active' ? '🔴 Ao Vivo' : auditData.auction.status === 'ended' ? '🏁 Encerrado' : auditData.auction.status}
                    </span>
                    <h4 style={{ margin: '6px 0 2px', fontSize: '1.15rem' }}>{auditData.auction.title}</h4>
                    <span className="muted small">Lote ID: #{auditData.auction.id || auditData.auction._id}</span>
                  </div>
                  <div className="auction-audit-metrics" style={{ display: 'flex', gap: 20, textAlign: 'right', flexWrap: 'wrap' }}>
                    <div>
                      <span className="muted small" style={{ display: 'block' }}>Preço Atual na Mesa</span>
                      <strong style={{ fontSize: '1.25rem', color: 'var(--blue-dark)' }}>{brl(auditData.auction.currentPrice)}</strong>
                    </div>
                    <div>
                      <span className="muted small" style={{ display: 'block' }}>Total de Lances</span>
                      <strong style={{ fontSize: '1.25rem' }}>{auditData.bids.length}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabela de Lances Auditados */}
              {auditData.bids.length === 0 ? (
                <p className="empty" style={{ padding: '24px 0' }}>Nenhum lance registrado neste lote até o momento.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Data / Hora</th>
                        <th>Participante</th>
                        <th>Lance na Mesa</th>
                        <th>Lance Máx. Real (maxBid)</th>
                        <th>Status / Desempate</th>
                        <th>Endereço IP</th>
                        <th>Dispositivo / User-Agent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditData.bids.map((b: any) => (
                        <tr key={b.id || b._id}>
                          <td>
                            <span className="muted small">
                              {new Date(b.createdAt).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          </td>
                          <td>
                            <strong>{b.userId?.name || b.userId?.email || 'Usuário'}</strong>
                            <span className="muted small" style={{ display: 'block', fontSize: '0.72rem' }}>
                              {b.userId?.phone || b.userId?._id || ''}
                            </span>
                          </td>
                          <td>
                            <strong style={{ color: 'var(--blue)' }}>{brl(b.placedAmount || b.amount)}</strong>
                          </td>
                          <td>
                            <strong style={{ color: 'var(--orange)' }}>{brl(b.maxBid)}</strong>
                          </td>
                          <td>
                            <span className="cond-tag">{b.status}</span>
                          </td>
                          <td>
                            <code style={{ fontSize: '0.75rem', background: '#f1f5f9', padding: '2px 6px', borderRadius: 4 }}>
                              {b.ipAddress || '-'}
                            </code>
                          </td>
                          <td>
                            <span className="muted small" title={b.userAgent} style={{ maxWidth: 220, display: 'inline-block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {b.userAgent || '-'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Modal de Criação de Lote Oficial */}
      {isModalOpen && (
        <Modal labelledBy="create-auction-modal-title" onClose={() => setIsModalOpen(false)} wide panelClassName="modal-tone-gold">
          <form className="admin-form" onSubmit={handleCreateAuction}>
            <ModalHero
              titleId="create-auction-modal-title"
              tone="gold"
              title={isAdmin ? "Novo Leilão Oficial" : "Novo Lote de Leilão da Minha Loja"}
              subtitle={isAdmin ? "Cadastre um lote exclusivo de cartas raras para ser disputado ao vivo pelos clientes no site." : "Cadastre uma carta rara da sua loja para ser disputada ao vivo pelos clientes no site."}
              icon={<PackagePlusIcon />}
            />

            <div
              style={{
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                borderRadius: 8,
                padding: '10px 14px',
                fontSize: '0.85rem',
                color: 'var(--text-color, #1e293b)',
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: '1.1rem' }}>⚖️</span>
              <span>
                <strong>Taxa da Plataforma:</strong> 5% sobre o valor final arrematado. Você recebe 95% do valor líquido após a conclusão e entrega do pedido.
              </span>
            </div>

            {errorMsg && (
              <div
                style={{
                  background: '#fdecea',
                  color: '#b3261e',
                  padding: '10px 14px',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  marginBottom: 12,
                }}
              >
                {errorMsg}
              </div>
            )}

            <div className="admin-field">
              <label>Título do Lote *</label>
              <input
                type="text"
                required
                placeholder="Ex: Charizard Base Set 1ª Edição Shadowless"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Jogo TCG *</label>
                <select value={game} onChange={(e) => setGame(e.target.value)}>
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
              <div className="admin-field">
                <label>Estado de Conservação *</label>
                <select value={condition} onChange={(e) => setCondition(e.target.value)}>
                  <option value="NM">Near Mint (NM)</option>
                  <option value="LP">Lightly / Slightly Played (LP / SP)</option>
                  <option value="MP">Moderately Played (MP)</option>
                  <option value="HP">Heavily Played (HP)</option>
                  <option value="DMG">Damaged (DMG)</option>
                </select>
              </div>
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Coleção / Expansão</label>
                <input
                  type="text"
                  placeholder="Ex: Base Set 1999"
                  value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                />
              </div>
              <div className="admin-field">
                <label>Raridade</label>
                <input
                  type="text"
                  placeholder="Ex: Holo Rare Secret"
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value)}
                />
              </div>
            </div>

            {/* Inserção de Fotos da Carta com Upload Nativo */}
            <div className="admin-field" style={{ textAlign: 'center' }}>
              <label style={{ textAlign: 'center', width: '100%' }}>Fotos Reais da Carta * (Upload do PC / Celular)</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', margin: '6px 0' }}>
                <label className="btn btn-blue" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {uploadingPhotos ? '⏳ Enviando foto(s)...' : '📁 Escolher fotos do PC / Celular'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    disabled={uploadingPhotos}
                    onChange={handleUploadAuctionPhotos}
                  />
                </label>
              </div>
              <span className="muted small" style={{ display: 'block', textAlign: 'center', marginTop: 4 }}>
                Selecione fotos nítidas do seu dispositivo
              </span>
              {photos.length > 0 && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, overflowX: 'auto', paddingBottom: 4, justifyContent: 'center' }}>
                  {photos.map((p, i) => (
                    <div
                      key={i}
                      style={{
                        position: 'relative',
                        width: 64,
                        height: 84,
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: '1px solid #d5e3ee',
                        background: '#f8fafc',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <img src={p} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(i)}
                        title="Remover foto"
                        style={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          background: 'rgba(239, 68, 68, 0.9)',
                          color: '#fff',
                          border: 0,
                          borderRadius: 4,
                          fontSize: '11px',
                          cursor: 'pointer',
                          padding: '2px 5px',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Opção de Início Imediato */}
            <div style={{ margin: '14px 0 10px', padding: '12px 16px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, textAlign: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, color: '#166534', margin: 0 }}>
                <input
                  type="checkbox"
                  checked={startImmediately}
                  onChange={(e) => setStartImmediately(e.target.checked)}
                />
                🔴 Iniciar leilão imediatamente ao publicar (Lote Ao Vivo agora)
              </label>
              <span className="muted small" style={{ display: 'block', marginTop: 6, textAlign: 'center' }}>
                {startImmediately
                  ? 'O lote entra imediatamente na vitrine pública com cronômetro ativo e aceitando lances dos usuários.'
                  : 'Desmarque caso queira agendar uma data futura para o início.'}
              </span>
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: startImmediately ? '1fr 1fr 1fr' : '1fr 1fr 1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Lance Inicial (R$) *</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={startingPrice}
                  onChange={(e) => setStartingPrice(parseFloat(e.target.value) || '')}
                />
              </div>
              {!startImmediately && (
                <div className="admin-field">
                  <label>Data de Início *</label>
                  <input
                    type="datetime-local"
                    required
                    value={startDateTime}
                    onChange={(e) => setStartDateTime(e.target.value)}
                  />
                </div>
              )}
              <div className="admin-field">
                <label>Data de Encerramento *</label>
                <input
                  type="datetime-local"
                  required
                  value={endDateTime}
                  onChange={(e) => setEndDateTime(e.target.value)}
                />
              </div>
              <div className="admin-field">
                <label>Prazo p/ Pagamento *</label>
                <select
                  value={paymentWindowHours}
                  onChange={(e) => setPaymentWindowHours(Number(e.target.value))}
                >
                  <option value={24}>24 horas (1 dia)</option>
                  <option value={48}>48 horas (2 dias)</option>
                  <option value={72}>72 horas (3 dias)</option>
                  <option value={96}>96 horas (4 dias)</option>
                  <option value={120}>120 horas (5 dias)</option>
                </select>
              </div>
            </div>

            <div className="admin-field">
              <label>Descrição do Lote e Detalhes da Carta</label>
              <textarea
                rows={3}
                placeholder="Detalhes de cantos, centragem, brilho holo e eventuais marcas de tempo..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 24 }}>
              <button type="button" className="btn btn-outline" onClick={() => setIsModalOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-gold" disabled={submitting || uploadingPhotos}>
                {submitting ? 'Publicando...' : uploadingPhotos ? 'Enviando foto...' : 'Publicar Leilão'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Edição de Lote Oficial */}
      {editingAuction && (
        <Modal labelledBy="edit-auction-modal-title" onClose={() => setEditingAuction(null)} wide panelClassName="modal-tone-gold">
          <form className="admin-form" onSubmit={handleUpdateAuction}>
            <ModalHero
              titleId="edit-auction-modal-title"
              tone="gold"
              title="Editar Leilão Oficial"
              subtitle={`Edite as informações, fotos, prazo ou detalhes do lote #${editingAuction.id.slice(-6).toUpperCase()}`}
              icon={<PackagePlusIcon />}
            />

            {editError && (
              <div
                style={{
                  background: '#fdecea',
                  color: '#b3261e',
                  padding: '10px 14px',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  marginBottom: 12,
                }}
              >
                {editError}
              </div>
            )}

            <div className="admin-field">
              <label htmlFor="edit-auc-title">Título do Lote *</label>
              <input
                id="edit-auc-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label htmlFor="edit-auc-game">Jogo TCG *</label>
                <select id="edit-auc-game" value={editGame} onChange={(e) => setEditGame(e.target.value)}>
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
              <div className="admin-field">
                <label htmlFor="edit-auc-condition">Estado de Conservação *</label>
                <select id="edit-auc-condition" value={editCondition} onChange={(e) => setEditCondition(e.target.value)}>
                  <option value="NM">Near Mint (NM)</option>
                  <option value="LP">Lightly / Slightly Played (LP / SP)</option>
                  <option value="MP">Moderately Played (MP)</option>
                  <option value="HP">Heavily Played (HP)</option>
                  <option value="DMG">Damaged (DMG)</option>
                </select>
              </div>
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label htmlFor="edit-auc-setname">Coleção / Expansão</label>
                <input
                  id="edit-auc-setname"
                  type="text"
                  value={editSetName}
                  onChange={(e) => setEditSetName(e.target.value)}
                />
              </div>
              <div className="admin-field">
                <label htmlFor="edit-auc-rarity">Raridade</label>
                <input
                  id="edit-auc-rarity"
                  type="text"
                  value={editRarity}
                  onChange={(e) => setEditRarity(e.target.value)}
                />
              </div>
            </div>

            {/* Inserção de Fotos da Carta com Upload Nativo */}
            <div className="admin-field" style={{ textAlign: 'center' }}>
              <label style={{ textAlign: 'center', width: '100%' }}>Fotos Reais da Carta * (Upload do PC / Celular)</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', margin: '6px 0' }}>
                <label className="btn btn-blue" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {editUploadingPhotos ? '⏳ Enviando foto(s)...' : '📁 Escolher fotos do PC / Celular'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    disabled={editUploadingPhotos}
                    onChange={handleUploadEditAuctionPhotos}
                  />
                </label>
              </div>
              <span className="muted small" style={{ display: 'block', textAlign: 'center', marginTop: 4 }}>
                Envie fotos nítidas do seu dispositivo
              </span>
              {editPhotos.length > 0 && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, overflowX: 'auto', paddingBottom: 4, justifyContent: 'center' }}>
                  {editPhotos.map((p, i) => (
                    <div
                      key={i}
                      style={{
                        position: 'relative',
                        width: 64,
                        height: 84,
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: '1px solid #d5e3ee',
                        background: '#f8fafc',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <img src={p} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      <button
                        type="button"
                        onClick={() => handleRemoveEditPhoto(i)}
                        title="Remover foto"
                        style={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          background: 'rgba(239, 68, 68, 0.9)',
                          color: '#fff',
                          border: 0,
                          borderRadius: 4,
                          fontSize: '11px',
                          cursor: 'pointer',
                          padding: '2px 5px',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Lance Inicial (R$) *</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  disabled={editingAuction.totalBids > 0}
                  title={editingAuction.totalBids > 0 ? 'Não é possível alterar o lance inicial pois já existem lances registrados.' : ''}
                  value={editStartingPrice}
                  onChange={(e) => setEditStartingPrice(parseFloat(e.target.value) || '')}
                />
              </div>
              <div className="admin-field">
                <label>Data de Encerramento *</label>
                <input
                  type="datetime-local"
                  required
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                />
              </div>
              <div className="admin-field">
                <label>Prazo p/ Pagamento *</label>
                <select
                  value={editPaymentWindowHours}
                  onChange={(e) => setEditPaymentWindowHours(Number(e.target.value))}
                >
                  <option value={24}>24 horas (1 dia)</option>
                  <option value={48}>48 horas (2 dias)</option>
                  <option value={72}>72 horas (3 dias)</option>
                  <option value={96}>96 horas (4 dias)</option>
                  <option value={120}>120 horas (5 dias)</option>
                </select>
              </div>
            </div>

            <div className="admin-field">
              <label>Descrição do Lote e Detalhes da Carta</label>
              <textarea
                rows={3}
                placeholder="Detalhes de cantos, centragem, brilho holo e eventuais marcas de tempo..."
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>

            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 24 }}>
              <button type="button" className="btn btn-outline" onClick={() => setEditingAuction(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-gold" disabled={editSubmitting || editUploadingPhotos}>
                {editSubmitting ? 'Salvando...' : editUploadingPhotos ? 'Enviando foto...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Gestão/Edição de Spoiler */}
      {isSpoilersModalOpen && (
        <Modal labelledBy="spoilers-modal-title" onClose={() => setIsSpoilersModalOpen(false)} wide panelClassName="modal-tone-gold">
          <ModalHero
            titleId="spoilers-modal-title"
            tone="gold"
            title={editingSpoiler ? 'Editar Spoiler de Leilão' : 'Novo Spoiler de Leilão'}
            subtitle="Cadastre ou atualize a imagem e a expansão da carta para exibir na vitrine como spoiler aos colecionadores."
            icon={<TagIcon />}
          />

          {/* Formulário de Criação / Edição de Spoiler */}
          <form className="admin-form" onSubmit={handleCreateOrUpdateSpoiler} style={{ marginTop: 16 }}>
            {spoilerError && (
              <div
                style={{
                  background: '#fdecea',
                  color: '#b3261e',
                  padding: '8px 12px',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  marginBottom: 10,
                }}
              >
                {spoilerError}
              </div>
            )}

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Título da Carta / Lote *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Charizard Gold Star"
                  value={spoilerTitle}
                  onChange={(e) => setSpoilerTitle(e.target.value)}
                />
              </div>
              <div className="admin-field">
                <label>Expansão / Coleção *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Dragon Frontiers / Base Set 1999"
                  value={spoilerSetName}
                  onChange={(e) => setSpoilerSetName(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-field-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="admin-field">
                <label>Jogo TCG *</label>
                <select value={spoilerGame} onChange={(e) => setSpoilerGame(e.target.value)}>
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
              <div className="admin-field">
                <label>Previsão / Observação</label>
                <input
                  type="text"
                  placeholder="Ex: Sexta-feira 20h / Em breve"
                  value={spoilerEstimatedDate}
                  onChange={(e) => setSpoilerEstimatedDate(e.target.value)}
                />
              </div>
            </div>

            {/* Upload de Foto do Spoiler */}
            <div className="admin-field" style={{ textAlign: 'center' }}>
              <label style={{ textAlign: 'center', width: '100%' }}>Foto da Carta / Spoiler * (Upload do PC / Celular)</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', margin: '6px 0' }}>
                <label className="btn btn-blue" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {uploadingSpoiler ? '⏳ Enviando foto...' : '📁 Escolher foto do PC / Celular'}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingSpoiler}
                    onChange={handleUploadSpoilerPhoto}
                  />
                </label>
              </div>
              <span className="muted small" style={{ display: 'block', textAlign: 'center', marginTop: 4 }}>
                Selecione uma imagem nítida da carta
              </span>

              {/* Preview da Foto do Spoiler */}
              {spoilerImageUrl && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px auto 0', background: '#f8fafc', padding: 8, borderRadius: 8, border: '1px solid #e2e8f0', width: 'fit-content' }}>
                  <img
                    src={spoilerImageUrl}
                    alt="Preview"
                    style={{ width: 48, height: 64, objectFit: 'contain', borderRadius: 4, background: '#fff', border: '1px solid #cbd5e1' }}
                  />
                  <div style={{ fontSize: '0.85rem', textAlign: 'left' }}>
                    <span style={{ display: 'block', color: 'var(--ink)', fontWeight: 600 }}>Foto carregada</span>
                    <button
                      type="button"
                      className="table-btn danger"
                      style={{ marginTop: 4, padding: '2px 8px', fontSize: '0.75rem' }}
                      onClick={() => setSpoilerImageUrl('')}
                    >
                      Remover foto
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 24 }}>
              <button type="button" className="btn btn-outline" onClick={() => setIsSpoilersModalOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-gold" disabled={spoilerSubmitting || uploadingSpoiler}>
                {spoilerSubmitting ? 'Salvando...' : uploadingSpoiler ? 'Enviando foto...' : editingSpoiler ? 'Salvar Alterações' : '+ Publicar Spoiler na Vitrine'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Confirmação Customizado (substitui window.confirm) */}
      {confirmModal.isOpen && (
        <Modal
          labelledBy="auction-confirm-dialog-title"
          onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <div style={{ textAlign: 'center', padding: '16px 12px' }}>
            <div style={{ fontSize: '3.2rem', marginBottom: 12 }}>
              {confirmModal.confirmTone === 'danger' ? '⚠️' : '🔴'}
            </div>
            <h3 id="auction-confirm-dialog-title" style={{ margin: '0 0 10px', fontSize: '1.35rem', color: 'var(--ink)', textAlign: 'center' }}>
              {confirmModal.title}
            </h3>
            <p className="muted" style={{ fontSize: '0.94rem', lineHeight: 1.55, maxWidth: 440, margin: '0 auto 24px', textAlign: 'center' }}>
              {confirmModal.message}
            </p>
            {/* Botões centralizados */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                style={{ padding: '10px 22px', minWidth: 110 }}
              >
                Voltar
              </button>
              <button
                type="button"
                className="btn"
                onClick={confirmModal.onConfirm}
                style={{
                  padding: '10px 24px',
                  minWidth: 140,
                  background: confirmModal.confirmTone === 'danger' ? '#dc2626' : 'var(--gold)',
                  color: '#fff',
                  border: 0,
                  fontWeight: 700,
                }}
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
