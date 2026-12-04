/**
 * Rotas de Leilões (Públicas, SSE, Lances e Admin)
 * Itacaré TCG
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { Auction, Bid, User, AuctionSpoiler, Order, Seller } from './models.js';
import { requireAuth, requireAdmin, requireAuctioneer, getAuctioneerQualification } from './auth.js';
import { evaluateProxyBid, calculateAntiSniping, getMinIncrement } from './biddingEngine.js';
import { auctionEvents } from './auctionEvents.js';
import { backfillEndedAuctionNotifications } from './auctionWorker.js';

export const auctionRouter = Router();
export const adminAuctionRouter = Router();
export const sellerAuctionRouter = Router();

/**
 * Ofusca o nome do usuário para exibição pública (ex: "Wallax" -> "W***x")
 */
export function maskUsername(name?: string): string {
  if (!name || typeof name !== 'string') return 'Anônimo';
  const clean = name.trim();
  if (clean.length === 0) return 'Anônimo';
  if (clean.length === 1) return `${clean}***`;
  if (clean.length === 2) return `${clean[0]}***`;
  return `${clean[0]}***${clean[clean.length - 1]}`;
}

export function sanitizePublicBid(bid: any) {
  const user = bid.userId && typeof bid.userId === 'object' ? bid.userId : null;
  const userName = user?.nickname || user?.name || '';
  return {
    id: bid._id?.toString() || bid.id,
    placedAmount: bid.placedAmount,
    userMasked: maskUsername(userName),
    createdAt: bid.createdAt,
    status: bid.status,
  };
}

export function sanitizePublicAuction(auction: any) {
  const winner = auction.currentWinner && typeof auction.currentWinner === 'object' ? auction.currentWinner : null;
  const winnerName = winner?.nickname || winner?.name || '';

  return {
    id: auction._id?.toString() || auction.id,
    title: auction.title,
    description: auction.description,
    cardId: auction.cardId,
    game: auction.game,
    setName: auction.setName,
    rarity: auction.rarity,
    condition: auction.condition,
    photos: auction.photos || [],
    startingPrice: auction.startingPrice,
    currentPrice: auction.currentPrice,
    totalBids: auction.totalBids || 0,
    minNextBid: auction.currentPrice + getMinIncrement(auction.currentPrice),
    currentWinnerMasked: winnerName ? maskUsername(winnerName) : null,
    startTime: auction.startTime,
    endTime: auction.endTime,
    status: auction.status,
    paymentStatus: auction.paymentStatus,
    paymentWindowHours: auction.paymentWindowHours || 48,
    antiSnipingSeconds: auction.antiSnipingSeconds || 120,
    lastExtendedAt: auction.lastExtendedAt,
    createdAt: auction.createdAt,
  };
}

// ==========================================
// ROTAS PÚBLICAS & LANCES (/api/auctions)
// ==========================================

/**
 * Spoilers públicos de futuros leilões
 */
auctionRouter.get('/spoilers', async (_req: Request, res: Response) => {
  try {
    const spoilers = await AuctionSpoiler.find({ active: true })
      .sort({ createdAt: -1 })
      .limit(24)
      .lean();

    res.json({ spoilers });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar spoilers de leilão', error: err.message });
  }
});

/**
 * Listagem de leilões com filtros e paginação
 */
auctionRouter.get('/', async (req: Request, res: Response) => {
  try {
    const { status = 'all', game = 'all', page = '1', limit = '20' } = req.query;

    const now = new Date();
    // Auto-transição em background: ativa leilão agendado ou encerra leilão expirado sem bloquear a resposta HTTP
    void Auction.updateMany(
      { status: 'scheduled', startTime: { $lte: new Date(now.getTime() + 4 * 60 * 60 * 1000) } },
      { $set: { status: 'active', startTime: now } }
    ).catch(() => {});

    void Auction.updateMany(
      { status: 'active', endTime: { $lte: now } },
      { $set: { status: 'ended' } }
    ).catch(() => {});

    const filter: Record<string, unknown> = {};

    if (status === 'all') {
      filter.status = { $in: ['active', 'scheduled'] };
    } else if (status !== 'any') {
      filter.status = status;
    }
    if (game !== 'all') {
      filter.game = game;
    }

    const p = Math.max(1, parseInt(String(page), 10) || 1);
    const l = Math.min(50, Math.max(1, parseInt(String(limit), 10) || 20));

    const [auctions, total] = await Promise.all([
      Auction.find(filter)
        .populate('currentWinner', 'name nickname')
        .sort({ status: 1, endTime: 1, createdAt: -1 })
        .skip((p - 1) * l)
        .limit(l)
        .lean(),
      Auction.countDocuments(filter),
    ]);

    res.json({
      auctions: auctions.map(sanitizePublicAuction),
      total,
      page: p,
      pages: Math.ceil(total / l),
    });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar leilões', error: err.message });
  }
});

/**
 * Detalhes de um leilão específico + histórico recente de lances
 */
auctionRouter.get('/:id', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id)
      .populate('currentWinner', 'name nickname')
      .lean();

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const bids = await Bid.find({ auctionId: auction._id })
      .populate('userId', 'name nickname')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    res.json({
      auction: sanitizePublicAuction(auction),
      bids: bids.map(sanitizePublicBid),
    });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao carregar leilão', error: err.message });
  }
});

/**
 * Stream em tempo real via Server-Sent Events (SSE)
 */
auctionRouter.get('/:id/stream', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id)
      .populate('currentWinner', 'name nickname')
      .lean();

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // Evento inicial com os dados mais recentes
    const bids = await Bid.find({ auctionId: auction._id })
      .populate('userId', 'name nickname')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.write(
      `data: ${JSON.stringify({
        event: 'INIT',
        auction: sanitizePublicAuction(auction),
        bids: bids.map(sanitizePublicBid),
      })}\n\n`
    );

    // Registra conexão no hub
    auctionEvents.addClient(auction._id.toString(), res);
  } catch (err: any) {
    res.status(500).json({ message: 'Erro na conexão SSE', error: err.message });
  }
});

/**
 * Submissão de lance por usuário autenticado
 */
auctionRouter.post('/:id/bid', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;

    // Trava de inadimplência
    if ((user.auctionStrikes || 0) >= 2) {
      return res.status(403).json({
        message: 'Sua conta possui 2 ou mais advertências de inadimplência e está bloqueada para novos lances.',
      });
    }

    const bodySchema = z.object({
      maxBid: z.number().positive('O valor do lance deve ser positivo'),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const { maxBid } = parsed.data;
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const now = new Date();
    if (auction.status !== 'active' || now > new Date(auction.endTime)) {
      return res.status(400).json({ message: 'Este leilão não está aberto para lances no momento.' });
    }

    // Calcula valor mínimo permitido para entrar
    const minIncrement = getMinIncrement(auction.currentPrice);
    const minRequired = auction.totalBids === 0 ? auction.startingPrice : auction.currentPrice + minIncrement;

    if (maxBid < minRequired) {
      return res.status(400).json({
        message: `O lance mínimo atual é de R$ ${minRequired.toFixed(2)} (Incremento: R$ ${minIncrement.toFixed(2)})`,
      });
    }

    // Busca o lance líder atual para resolução de proxy bidding
    let leaderMaxBid = 0;
    if (auction.currentWinningBid) {
      const leaderBid = await Bid.findById(auction.currentWinningBid);
      if (leaderBid) {
        leaderMaxBid = leaderBid.maxBid;
        // Não pode cobrir a si mesmo com valor menor
        if (leaderBid.userId.toString() === user._id.toString() && maxBid <= leaderBid.maxBid) {
          return res.status(400).json({
            message: `Você já é o líder deste leilão com teto de R$ ${leaderBid.maxBid.toFixed(2)}. Digite um valor maior para aumentar seu teto.`,
          });
        }
      }
    }

    // Avalia o resultado da disputa
    const result = evaluateProxyBid({
      startingPrice: auction.startingPrice,
      currentPrice: auction.currentPrice,
      currentWinnerId: auction.currentWinner?.toString(),
      currentLeaderMaxBid: leaderMaxBid,
      newBidUserId: user._id.toString(),
      newMaxBid: maxBid,
    });

    // Salva o novo Bid no banco
    const bidDoc = new Bid({
      auctionId: auction._id,
      userId: user._id,
      maxBid: maxBid,
      placedAmount: result.placedAmount,
      status: result.winnerId === user._id.toString() ? 'active' : 'outbid',
      ipAddress: req.ip || '',
      userAgent: req.headers['user-agent'] || '',
    });
    await bidDoc.save();

    // Se o líder anterior foi superado, marca o lance anterior dele como outbid
    if (result.isLeaderOutbid && auction.currentWinningBid) {
      await Bid.updateOne({ _id: auction.currentWinningBid }, { status: 'outbid' });
    }

    // Anti-sniping
    const antiSniping = calculateAntiSniping(auction.endTime, auction.antiSnipingSeconds || 120, now);
    if (antiSniping.extended) {
      auction.endTime = antiSniping.newEndTime;
      auction.lastExtendedAt = now;
    }

    // Atualiza o leilão
    auction.currentPrice = result.newCurrentPrice;
    auction.totalBids += 1;
    if (result.winnerId === user._id.toString()) {
      auction.currentWinner = user._id;
      auction.currentWinningBid = bidDoc._id;
    }
    await auction.save();

    // Transmite atualização via SSE
    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_UPDATE',
      currentPrice: auction.currentPrice,
      totalBids: auction.totalBids,
      endTime: auction.endTime,
      extended: antiSniping.extended,
      lastBid: sanitizePublicBid({
        _id: bidDoc._id,
        placedAmount: result.placedAmount,
        userId: { nickname: user.nickname, name: user.name },
        createdAt: bidDoc.createdAt,
      }),
      currentWinnerMasked: maskUsername(user.nickname || user.name),
    });

    res.json({
      success: true,
      currentPrice: auction.currentPrice,
      isWinning: result.winnerId === user._id.toString(),
      extended: antiSniping.extended,
      message:
        result.winnerId === user._id.toString()
          ? 'Lance confirmado! Você está liderando o leilão.'
          : 'Seu lance foi superado pelo teto automático do concorrente.',
    });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao processar lance', error: err.message });
  }
});

// ==========================================
// ROTAS DE ADMINISTRAÇÃO GERAL (/api/admin/auctions)
// EXCLUSIVO PARA O ADMINISTRADOR DA PLATAFORMA
// ==========================================
adminAuctionRouter.use(requireAdmin);

/**
 * Reenvia notificações (sino + e-mail) e gera/corrige QR Code Pix para todos os leilões
 * já encerrados que ainda estão com pagamento pendente, além de avisar os 2º colocados.
 */
adminAuctionRouter.post('/notify-pending-winners', async (_req: Request, res: Response) => {
  try {
    const result = await backfillEndedAuctionNotifications();
    res.json({
      message:
        result.processedAuctions === 0
          ? 'Nenhum leilão encerrado com pagamento pendente encontrado.'
          : `${result.winnersNotified} vencedor(es) notificado(s), ${result.runnerUpsNotified} 2º colocado(s) avisado(s) e ${result.qrGeneratedCount} QR Code(s) Pix gerado(s).`,
      ...result,
    });
  } catch (err: any) {
    console.error('[AdminAuctions] Erro ao notificar vencedores pendentes:', err);
    res.status(500).json({ message: err?.message || 'Erro ao notificar vencedores dos leilões.' });
  }
});

/**
 * Listagem de todos os leilões da plataforma para o Admin geral
 */
adminAuctionRouter.get('/', async (req: Request, res: Response) => {
  try {
    const { status = 'all', page = '1', limit = '50' } = req.query;
    const filter: Record<string, unknown> = {};

    if (status !== 'all' && status !== 'any') {
      filter.status = status;
    }

    const p = Math.max(1, parseInt(String(page), 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));

    const [auctions, total] = await Promise.all([
      Auction.find(filter)
        .populate('currentWinner', 'name nickname email')
        .sort({ createdAt: -1 })
        .skip((p - 1) * l)
        .limit(l)
        .lean(),
      Auction.countDocuments(filter),
    ]);

    res.json({
      auctions: auctions.map(sanitizePublicAuction),
      total,
      page: p,
      pages: Math.ceil(total / l),
    });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar leilões no painel admin', error: err.message });
  }
});

/**
 * Listagem de todos os spoilers de leilão da plataforma para o Admin
 */
adminAuctionRouter.get('/spoilers', async (_req: Request, res: Response) => {
  try {
    const spoilers = await AuctionSpoiler.find().sort({ createdAt: -1 }).lean();
    res.json({ spoilers });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar spoilers no painel admin', error: err.message });
  }
});

/**
 * Criação de spoiler pelo admin
 */
adminAuctionRouter.post('/spoilers', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;

    const schema = z.object({
      title: z.string().min(2, 'Título muito curto'),
      imageUrl: z.string().min(5, 'URL da imagem é obrigatória'),
      setName: z.string().min(1, 'Nome da expansão é obrigatório'),
      game: z.string().default('pokemon'),
      description: z.string().optional(),
      estimatedDate: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const spoiler = await AuctionSpoiler.create({
      ...parsed.data,
      game: parsed.data.game as any,
      sellerName: 'Administração Itacaré TCG',
      createdBy: user._id,
    });

    res.status(201).json({ message: 'Spoiler publicado com sucesso', spoiler });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao criar spoiler', error: err.message });
  }
});

/**
 * Exclusão de spoiler pelo admin
 */
adminAuctionRouter.delete('/spoilers/:id', async (req: Request, res: Response) => {
  try {
    const spoiler = await AuctionSpoiler.findByIdAndDelete(req.params.id);
    if (!spoiler) {
      return res.status(404).json({ message: 'Spoiler não encontrado' });
    }
    res.json({ message: 'Spoiler excluído com sucesso' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao excluir spoiler', error: err.message });
  }
});

/**
 * Edição de spoiler pelo admin
 */
adminAuctionRouter.put('/spoilers/:id', async (req: Request, res: Response) => {
  try {
    const spoiler = await AuctionSpoiler.findById(req.params.id);
    if (!spoiler) {
      return res.status(404).json({ message: 'Spoiler não encontrado' });
    }

    const { title, imageUrl, setName, game, description, estimatedDate } = req.body;
    if (title) spoiler.title = title.trim();
    if (imageUrl) spoiler.imageUrl = imageUrl.trim();
    if (setName) spoiler.setName = setName.trim();
    if (game) spoiler.game = game;
    if (description !== undefined) spoiler.description = description;
    if (estimatedDate !== undefined) spoiler.estimatedDate = estimatedDate.trim();

    await spoiler.save();
    res.json({ message: 'Spoiler atualizado com sucesso', spoiler });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao atualizar spoiler', error: err.message });
  }
});

const auctionPayloadSchema = z.object({
  title: z.string().min(3, 'Título muito curto'),
  description: z.string().optional(),
  cardId: z.string().optional(),
  game: z.string().min(1, 'Jogo obrigatório').default('pokemon'),
  setName: z.string().optional(),
  rarity: z.string().optional(),
  condition: z
    .enum(['NM', 'LP', 'SP', 'MP', 'HP', 'DMG'])
    .default('NM')
    .transform((v) => (v === 'SP' ? 'LP' : v) as 'NM' | 'LP' | 'MP' | 'HP' | 'DMG'),
  photos: z.array(z.string()).min(1, 'Envie pelo menos uma foto real da carta'),
  startingPrice: z.number().positive('Preço inicial deve ser positivo'),
  startTime: z.string().transform((v) => new Date(v)),
  endTime: z.string().transform((v) => new Date(v)),
  antiSnipingSeconds: z.number().default(120),
  paymentWindowHours: z.number().min(1).default(48),
  startImmediately: z.boolean().optional().default(true),
});

/**
 * Criação de lote de leilão pelo admin
 */
adminAuctionRouter.post('/', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const parsed = auctionPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const data = parsed.data;
    if (data.endTime <= data.startTime) {
      return res.status(400).json({ message: 'A data de término deve ser posterior à data de início' });
    }

    const now = new Date();
    let startTime = data.startTime;
    let status: 'active' | 'scheduled' = 'scheduled';

    if (data.startImmediately || data.startTime <= new Date(now.getTime() + 4 * 60 * 60 * 1000)) {
      status = 'active';
      startTime = new Date(now.getTime() - 1000);
    } else {
      status = data.startTime <= now ? 'active' : 'scheduled';
    }

    const auction = new Auction({
      ...data,
      startTime,
      currentPrice: data.startingPrice,
      status,
      paymentWindowHours: data.paymentWindowHours || 48,
      commissionRatePercent: 5,
      createdBy: user._id,
    });

    await auction.save();
    res.status(201).json({ auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao criar leilão pelo admin', error: err.message });
  }
});

/**
 * Edição de lote de leilão pelo admin
 */
adminAuctionRouter.put('/:id', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const editSchema = z.object({
      title: z.string().min(3).optional(),
      description: z.string().optional(),
      game: z.string().optional(),
      setName: z.string().optional(),
      rarity: z.string().optional(),
      condition: z
        .enum(['NM', 'LP', 'SP', 'MP', 'HP', 'DMG'])
        .transform((v) => (v === 'SP' ? 'LP' : v) as 'NM' | 'LP' | 'MP' | 'HP' | 'DMG')
        .optional(),
      photos: z.array(z.string()).min(1).optional(),
      startingPrice: z.number().positive().optional(),
      endTime: z.string().transform((v) => new Date(v)).optional(),
      paymentWindowHours: z.number().min(1).optional(),
    });

    const parsed = editSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const data = parsed.data;

    if (data.startingPrice !== undefined && auction.totalBids > 0) {
      if (data.startingPrice > auction.currentPrice) {
        return res.status(400).json({ message: 'Não é possível aumentar o lance inicial acima do preço atual em leilão com lances.' });
      }
    }

    if (data.title !== undefined) auction.title = data.title;
    if (data.description !== undefined) auction.description = data.description;
    if (data.game !== undefined) auction.game = data.game as any;
    if (data.setName !== undefined) auction.setName = data.setName;
    if (data.rarity !== undefined) auction.rarity = data.rarity;
    if (data.condition !== undefined) auction.condition = data.condition;
    if (data.photos !== undefined) auction.photos = data.photos;
    if (data.startingPrice !== undefined && auction.totalBids === 0) {
      auction.startingPrice = data.startingPrice;
      auction.currentPrice = data.startingPrice;
    }
    if (data.endTime !== undefined) auction.endTime = data.endTime;
    if (data.paymentWindowHours !== undefined) auction.paymentWindowHours = data.paymentWindowHours;

    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_UPDATED',
      auction: sanitizePublicAuction(auction),
    });

    res.json({ message: 'Leilão atualizado com sucesso!', auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao atualizar leilão pelo admin', error: err.message });
  }
});

/**
 * Ativar leilão agendado imediatamente pelo admin (Ao Vivo)
 */
adminAuctionRouter.post('/:id/activate', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const now = new Date();
    auction.status = 'active';
    auction.startTime = now;
    if (auction.endTime <= now) {
      auction.endTime = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    }
    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_ACTIVATED',
      status: 'active',
      startTime: auction.startTime,
      endTime: auction.endTime,
    });

    res.json({ message: 'Leilão ativado com sucesso!', auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao ativar leilão pelo admin', error: err.message });
  }
});

/**
 * Cancelamento de leilão pelo admin
 */
adminAuctionRouter.post('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    auction.status = 'cancelled';
    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_CANCELLED',
      status: 'cancelled',
    });

    res.json({ message: 'Leilão cancelado com sucesso' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao cancelar leilão pelo admin', error: err.message });
  }
});

/**
 * Exclusão definitiva de leilão pelo admin (remove lote e lances)
 */
adminAuctionRouter.delete('/:id', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    await Bid.deleteMany({ auctionId: auction._id });

    if (auction.orderId) {
      await Order.updateOne({ _id: auction.orderId, status: 'pendente' }, { status: 'cancelado' }).catch(() => {});
    }

    await Auction.findByIdAndDelete(auction._id);

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_DELETED',
      id: auction._id.toString(),
    });

    res.json({ message: 'Leilão e lances excluídos definitivamente com sucesso!' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao excluir leilão pelo admin', error: err.message });
  }
});

/**
 * Auditoria completa de lances (valores reais de maxBid, IPs e UAs) - Apenas Admin
 */
adminAuctionRouter.get('/:id/audit', async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id).lean();
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const bids = await Bid.find({ auctionId: auction._id })
      .populate('userId', 'name nickname email cpf phone')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ auction, bids });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro na auditoria', error: err.message });
  }
});

// ==========================================
// ROTAS DO PAINEL DO LOJISTA (/api/seller/auctions)
// ISOLAMENTO TOTAL: LOJISTA SÓ VÊ, CRIA E EDITA OS SEUS PRÓPRIOS LEILÕES E SPOILERS
// NUNCA TEM ACESSO AOS LEILÕES DE OUTROS LOJISTAS NEM DO ADMIN
// ==========================================
sellerAuctionRouter.use(requireAuctioneer);

/**
 * Listagem exclusiva dos leilões do lojista logado
 */
sellerAuctionRouter.get('/', async (req: Request, res: Response) => {
  try {
    const { status = 'all', page = '1', limit = '50' } = req.query;
    const user = req.currentUser!;

    // Trava de ferro: SOMENTE leilões criados pelo próprio lojista
    const filter: Record<string, unknown> = {
      createdBy: user._id,
    };

    if (status !== 'all' && status !== 'any') {
      filter.status = status;
    }

    const p = Math.max(1, parseInt(String(page), 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));

    const [auctions, total] = await Promise.all([
      Auction.find(filter)
        .populate('currentWinner', 'name nickname email')
        .sort({ createdAt: -1 })
        .skip((p - 1) * l)
        .limit(l)
        .lean(),
      Auction.countDocuments(filter),
    ]);

    res.json({
      auctions: auctions.map(sanitizePublicAuction),
      total,
      page: p,
      pages: Math.ceil(total / l),
    });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar meus leilões', error: err.message });
  }
});

/**
 * Listagem exclusiva dos spoilers do lojista logado
 */
sellerAuctionRouter.get('/spoilers', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    // Trava de ferro: SOMENTE spoilers criados pelo próprio lojista
    const spoilers = await AuctionSpoiler.find({ createdBy: user._id }).sort({ createdAt: -1 }).lean();
    res.json({ spoilers });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao listar meus spoilers', error: err.message });
  }
});

/**
 * Criação de spoiler pelo lojista oficial
 */
sellerAuctionRouter.post('/spoilers', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const qual = await getAuctioneerQualification(user._id, user.role);

    const schema = z.object({
      title: z.string().min(2, 'Título muito curto'),
      imageUrl: z.string().min(5, 'URL da imagem é obrigatória'),
      setName: z.string().min(1, 'Nome da expansão é obrigatório'),
      game: z.string().default('pokemon'),
      description: z.string().optional(),
      estimatedDate: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const spoiler = await AuctionSpoiler.create({
      ...parsed.data,
      game: parsed.data.game as any,
      seller: qual.sellerId,
      sellerName: qual.sellerName || 'Minha Loja',
      createdBy: user._id,
    });

    res.status(201).json({ message: 'Spoiler publicado com sucesso', spoiler });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao criar spoiler', error: err.message });
  }
});

/**
 * Exclusão de spoiler pelo próprio lojista
 */
sellerAuctionRouter.delete('/spoilers/:id', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const spoiler = await AuctionSpoiler.findOneAndDelete({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!spoiler) {
      return res.status(404).json({ message: 'Spoiler não encontrado ou não pertence a você' });
    }

    res.json({ message: 'Spoiler excluído com sucesso' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao excluir spoiler', error: err.message });
  }
});

/**
 * Edição de spoiler pelo próprio lojista
 */
sellerAuctionRouter.put('/spoilers/:id', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const spoiler = await AuctionSpoiler.findOne({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!spoiler) {
      return res.status(404).json({ message: 'Spoiler não encontrado ou não pertence a você' });
    }

    const { title, imageUrl, setName, game, description, estimatedDate } = req.body;
    if (title) spoiler.title = title.trim();
    if (imageUrl) spoiler.imageUrl = imageUrl.trim();
    if (setName) spoiler.setName = setName.trim();
    if (game) spoiler.game = game;
    if (description !== undefined) spoiler.description = description;
    if (estimatedDate !== undefined) spoiler.estimatedDate = estimatedDate.trim();

    await spoiler.save();
    res.json({ message: 'Spoiler atualizado com sucesso', spoiler });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao atualizar spoiler', error: err.message });
  }
});

/**
 * Criação de leilão pelo próprio lojista
 */
sellerAuctionRouter.post('/', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const qual = await getAuctioneerQualification(user._id, user.role);

    const parsed = auctionPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const data = parsed.data;
    if (data.endTime <= data.startTime) {
      return res.status(400).json({ message: 'A data de término deve ser posterior à data de início' });
    }

    const now = new Date();
    let startTime = data.startTime;
    let status: 'active' | 'scheduled' = 'scheduled';

    if (data.startImmediately || data.startTime <= new Date(now.getTime() + 4 * 60 * 60 * 1000)) {
      status = 'active';
      startTime = new Date(now.getTime() - 1000);
    } else {
      status = data.startTime <= now ? 'active' : 'scheduled';
    }

    const auction = new Auction({
      ...data,
      startTime,
      currentPrice: data.startingPrice,
      status,
      paymentWindowHours: data.paymentWindowHours || 48,
      seller: qual.sellerId,
      sellerName: qual.sellerName || 'Minha Loja',
      commissionRatePercent: 5, // Taxa de 5% sobre todos os leilões
      createdBy: user._id,
    });

    await auction.save();
    res.status(201).json({ auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao criar leilão', error: err.message });
  }
});

/**
 * Edição de leilão pelo próprio lojista
 */
sellerAuctionRouter.put('/:id', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const auction = await Auction.findOne({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado ou não pertence a você' });
    }

    const editSchema = z.object({
      title: z.string().min(3).optional(),
      description: z.string().optional(),
      game: z.string().optional(),
      setName: z.string().optional(),
      rarity: z.string().optional(),
      condition: z
        .enum(['NM', 'LP', 'SP', 'MP', 'HP', 'DMG'])
        .transform((v) => (v === 'SP' ? 'LP' : v) as 'NM' | 'LP' | 'MP' | 'HP' | 'DMG')
        .optional(),
      photos: z.array(z.string()).min(1).optional(),
      startingPrice: z.number().positive().optional(),
      endTime: z.string().transform((v) => new Date(v)).optional(),
      paymentWindowHours: z.number().min(1).optional(),
    });

    const parsed = editSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Dados inválidos' });
    }

    const data = parsed.data;

    if (data.startingPrice !== undefined && auction.totalBids > 0) {
      if (data.startingPrice > auction.currentPrice) {
        return res.status(400).json({ message: 'Não é possível aumentar o lance inicial acima do preço atual em leilão com lances.' });
      }
    }

    if (data.title !== undefined) auction.title = data.title;
    if (data.description !== undefined) auction.description = data.description;
    if (data.game !== undefined) auction.game = data.game as any;
    if (data.setName !== undefined) auction.setName = data.setName;
    if (data.rarity !== undefined) auction.rarity = data.rarity;
    if (data.condition !== undefined) auction.condition = data.condition;
    if (data.photos !== undefined) auction.photos = data.photos;
    if (data.startingPrice !== undefined && auction.totalBids === 0) {
      auction.startingPrice = data.startingPrice;
      auction.currentPrice = data.startingPrice;
    }
    if (data.endTime !== undefined) auction.endTime = data.endTime;
    if (data.paymentWindowHours !== undefined) auction.paymentWindowHours = data.paymentWindowHours;

    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_UPDATED',
      auction: sanitizePublicAuction(auction),
    });

    res.json({ message: 'Leilão atualizado com sucesso!', auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao atualizar leilão', error: err.message });
  }
});

/**
 * Ativar leilão agendado imediatamente pelo próprio lojista (Ao Vivo)
 */
sellerAuctionRouter.post('/:id/activate', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const auction = await Auction.findOne({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado ou não pertence a você' });
    }

    const now = new Date();
    auction.status = 'active';
    auction.startTime = now;
    if (auction.endTime <= now) {
      auction.endTime = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    }
    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_ACTIVATED',
      status: 'active',
      startTime: auction.startTime,
      endTime: auction.endTime,
    });

    res.json({ message: 'Leilão ativado com sucesso!', auction: sanitizePublicAuction(auction) });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao ativar leilão', error: err.message });
  }
});

/**
 * Cancelamento de leilão pelo próprio lojista
 */
sellerAuctionRouter.post('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const auction = await Auction.findOne({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado ou não pertence a você' });
    }

    auction.status = 'cancelled';
    await auction.save();

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_CANCELLED',
      status: 'cancelled',
    });

    res.json({ message: 'Leilão cancelado com sucesso' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao cancelar leilão', error: err.message });
  }
});

/**
 * Exclusão definitiva de leilão pelo próprio lojista (remove lote e lances associados)
 */
sellerAuctionRouter.delete('/:id', async (req: Request, res: Response) => {
  try {
    const user = req.currentUser!;
    const auction = await Auction.findOne({
      _id: req.params.id,
      createdBy: user._id,
    });

    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado ou não pertence a você' });
    }

    // Exclui todos os lances feitos neste leilão
    await Bid.deleteMany({ auctionId: auction._id });

    // Se havia gerado pedido não pago, cancela
    if (auction.orderId) {
      await Order.updateOne({ _id: auction.orderId, status: 'pendente' }, { status: 'cancelado' }).catch(() => {});
    }

    // Remove o leilão
    await Auction.findByIdAndDelete(auction._id);

    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_DELETED',
      id: auction._id.toString(),
    });

    res.json({ message: 'Leilão e lances excluídos definitivamente com sucesso!' });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro ao excluir leilão', error: err.message });
  }
});

/**
 * Auditoria completa de lances (valores reais de maxBid, IPs e UAs) - Apenas Admin
 */
adminAuctionRouter.get('/:id/audit', requireAdmin, async (req: Request, res: Response) => {
  try {
    const auction = await Auction.findById(req.params.id).lean();
    if (!auction) {
      return res.status(404).json({ message: 'Leilão não encontrado' });
    }

    const bids = await Bid.find({ auctionId: auction._id })
      .populate('userId', 'name nickname email cpf phone')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ auction, bids });
  } catch (err: any) {
    res.status(500).json({ message: 'Erro na auditoria', error: err.message });
  }
});
