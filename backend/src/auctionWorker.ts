/**
 * Worker Autônomo de Ciclo de Vida de Leilões e Sentinela Anti-Calote
 * Itacaré TCG
 */

import { Auction, Bid, Order, Seller, User, type IAuction, type OrderDoc } from './models.js';
import { auctionEvents } from './auctionEvents.js';
import { notify } from './notify.js';
import { mails } from './mail.js';
import { createPixPayment, mpEnabled } from './mercadopago.js';
import { buildPixPayload, normalizePixKey } from './pix.js';
import type { PixKeyType } from './data.js';

const brl = (v: number) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;

/**
 * Cria o Order para o vencedor do leilão (1º colocado ou 2º colocado na Segunda Chance),
 * pré-gera o QR Code Pix (Mercado Pago se Loja Oficial; Pix direto se vendedor normal)
 * e dispara notificações no sino + e-mail.
 */
async function createAuctionWinnerOrderAndNotify(params: {
  auction: IAuction;
  winnerId: unknown;
  amount: number;
  windowHours: number;
  isSecondChance: boolean;
}): Promise<OrderDoc> {
  const { auction, winnerId, amount, windowHours, isSecondChance } = params;

  // Busca a loja do leilão ou a loja oficial
  let lotSeller: any = null;
  if (auction.seller) {
    lotSeller = await Seller.findById(auction.seller);
  }
  if (!lotSeller) {
    lotSeller = (await Seller.findOne({ isOfficial: true })) || (await Seller.findOne());
  }

  const sellerId = lotSeller?._id || auction.createdBy;
  const sellerName = lotSeller?.name || auction.sellerName || 'Itacaré TCG Oficial';
  const sellerCity = lotSeller?.city || 'Itacaré';
  const isOfficialLot = Boolean(lotSeller?.isOfficial);
  const auctionFeeRate = (auction as any).commissionRatePercent ? (auction as any).commissionRatePercent / 100 : 0.05;

  let paymentGroup: Record<string, unknown>;
  let pixCode = '';
  const paymentMethod: 'mercadopago' | 'pix_direto' = isOfficialLot ? 'mercadopago' : 'pix_direto';

  if (isOfficialLot) {
    paymentGroup = {
      seller: sellerId,
      sellerName,
      subtotal: amount,
      deliveryShare: 0,
      discount: 0,
      amount,
      method: 'mercadopago',
      status: 'pendente',
    };
  } else {
    const pixKeyType = (lotSeller?.pixKeyType || 'random') as PixKeyType;
    const normalizedPixKey = lotSeller?.pixKey ? normalizePixKey(lotSeller.pixKey, pixKeyType) : '';
    const pixPayload = normalizedPixKey
      ? buildPixPayload({
          pixKey: normalizedPixKey,
          pixKeyType,
          merchantName: sellerName,
          merchantCity: sellerCity,
          amount,
        })
      : '';
    pixCode = pixPayload;
    paymentGroup = {
      seller: sellerId,
      sellerName,
      subtotal: amount,
      deliveryShare: 0,
      discount: 0,
      amount,
      method: 'pix_direto',
      status: 'pendente',
      pixKey: normalizedPixKey,
      pixPayload,
    };
  }

  const order = new Order({
    channel: 'online',
    buyer: winnerId,
    deliveryId: 'quotedByCep',
    deliveryRegion: 'costa',
    deliveryFee: 0,
    subtotal: amount,
    total: amount,
    status: 'pendente',
    stockDeducted: true,
    notes: isSecondChance
      ? `[Segunda Chance] Vencedor anterior não pagou. Lote ofertado ao 2º colocado: ${auction.title}`
      : `Pedido gerado automaticamente pelo encerramento do Leilão: ${auction.title}`,
    items: [
      {
        product: auction._id,
        name: isSecondChance ? `[Segunda Chance - Leilão] ${auction.title}` : `[Leilão Vencedor] ${auction.title}`,
        price: amount,
        qty: 1,
        seller: sellerId,
        sellerName,
        category: 'single',
        isAuction: true,
        auctionFeeRate,
        game: auction.game,
        condition: auction.condition,
        imageUrl: auction.photos[0] || '',
      },
    ],
    paymentGroups: [paymentGroup],
  });

  await order.save();

  const winner = await User.findById(winnerId, 'name email cpf').lean();

  // Para leilão da Loja Oficial (Mercado Pago), tenta pré-gerar o QR Code Pix imediatamente
  // com validade compatível com a janela do leilão. Se o comprador ainda não tiver CPF cadastrado
  // ou o MP oscilar, o pedido segue normalmente e ele gera o QR na página do pedido.
  if (isOfficialLot && mpEnabled && winner?.email && winner?.cpf) {
    try {
      const [firstName, ...restName] = (winner.name || 'Cliente').trim().split(/\s+/);
      const pix = await createPixPayment({
        externalReference: `${order._id}:${sellerId}`,
        amount,
        description: `Leilão Itacaré TCG — ${auction.title}`.slice(0, 120),
        payerEmail: winner.email,
        payerFirstName: firstName || 'Cliente',
        payerLastName: restName.join(' ') || firstName || 'Cliente',
        payerCpf: winner.cpf,
        expirationMinutes: Math.min(windowHours, 48) * 60,
      });
      const grp = order.paymentGroups[0];
      if (grp) {
        grp.mpPixPaymentId = pix.paymentId;
        grp.mpPixQrCode = pix.qrCode;
        grp.mpPixExpiresAt = new Date(pix.expiresAt);
        await order.save();
        pixCode = pix.qrCode;
      }
    } catch (err: any) {
      console.warn(`[AuctionWorker] Não foi possível pré-gerar Pix MP para pedido ${order._id}:`, err?.message ?? err);
    }
  }

  // Notifica vencedor no sino do site
  if (winnerId) {
    void notify(String(winnerId), {
      icon: isSecondChance ? '⚡' : '🏆',
      title: isSecondChance ? 'Segunda chance no leilão!' : 'Você venceu o leilão!',
      body: `${auction.title} por ${brl(amount)}. ${pixCode ? 'Seu QR Code Pix já está pronto — ' : ''}pague em até ${windowHours}h.`,
      link: `/pedido/${order._id}`,
    });
  }

  // Envia e-mail ao vencedor com link do pedido e Pix Copia e Cola (quando gerado)
  if (winner?.email) {
    void mails.auctionWon(winner.email, winner.name || 'Colecionador', {
      orderId: String(order._id),
      auctionTitle: auction.title,
      sellerName,
      amount,
      windowHours,
      paymentMethod,
      pixCode: pixCode || undefined,
      isSecondChance,
    });
  }

  // Notifica o vendedor do lote no sino
  if (lotSeller?.userId) {
    void notify(String(lotSeller.userId), {
      icon: '🔨',
      title: isSecondChance ? 'Leilão repassado ao 2º colocado' : 'Seu leilão encerrou!',
      body: `"${auction.title}" arrematado por ${brl(amount)}. Aguardando pagamento (${isOfficialLot ? 'Mercado Pago' : 'Pix direto'}).`,
      link: '/vender/painel',
    });
  }

  return order;
}

export function shouldActivateAuction(
  auction: { status: string; startTime: Date },
  now: Date = new Date()
): boolean {
  return auction.status === 'scheduled' && new Date(auction.startTime).getTime() <= now.getTime();
}

export function shouldCloseAuction(
  auction: { status: string; endTime: Date },
  now: Date = new Date()
): boolean {
  return auction.status === 'active' && new Date(auction.endTime).getTime() <= now.getTime();
}

export function shouldTriggerDefault(
  auction: { status: string; paymentStatus: string; paymentDeadline?: Date },
  now: Date = new Date()
): boolean {
  if (auction.status !== 'ended' || auction.paymentStatus !== 'pending' || !auction.paymentDeadline) {
    return false;
  }
  return new Date(auction.paymentDeadline).getTime() <= now.getTime();
}

/**
 * Ativa leilões agendados que chegaram ao horário de início
 */
export async function processScheduledAuctions(now: Date = new Date()): Promise<number> {
  const scheduled = await Auction.find({
    status: 'scheduled',
    startTime: { $lte: now },
  });

  let activated = 0;
  for (const auction of scheduled) {
    auction.status = 'active';
    await auction.save();
    auctionEvents.emitAuctionUpdate(auction._id.toString(), {
      event: 'AUCTION_STARTED',
      status: 'active',
      currentPrice: auction.currentPrice,
      endTime: auction.endTime,
    });
    activated++;
  }
  return activated;
}

/**
 * Fecha leilões ativos expirados, bate o martelo e gera Order para o vencedor
 */
export async function processExpiredAuctions(now: Date = new Date()): Promise<number> {
  const expired = await Auction.find({
    status: 'active',
    endTime: { $lte: now },
  });

  let closed = 0;
  for (const auction of expired) {
    auction.status = 'ended';

    if (auction.totalBids > 0 && auction.currentWinner) {
      auction.paymentStatus = 'pending';
      auction.finalWinner = auction.currentWinner;
      const windowHours = (auction as any).paymentWindowHours || 48;
      auction.paymentDeadline = new Date(now.getTime() + windowHours * 60 * 60 * 1000);

      const order = await createAuctionWinnerOrderAndNotify({
        auction,
        winnerId: auction.finalWinner,
        amount: auction.currentPrice,
        windowHours,
        isSecondChance: false,
      });

      auction.orderId = order._id;
      await auction.save();

      // Transmite evento de encerramento via SSE
      auctionEvents.emitAuctionUpdate(auction._id.toString(), {
        event: 'AUCTION_ENDED',
        status: 'ended',
        winnerId: auction.finalWinner.toString(),
        finalPrice: auction.currentPrice,
        orderId: order._id.toString(),
      });
    } else {
      // Leilão deserto
      auction.paymentStatus = 'none';
      await auction.save();

      auctionEvents.emitAuctionUpdate(auction._id.toString(), {
        event: 'AUCTION_ENDED',
        status: 'ended',
        isDesert: true,
      });
    }
    closed++;
  }
  return closed;
}

/**
 * Sentinela Anti-Calote: Se o vencedor não pagar em 24h, aplica strike e repassa ao 2º colocado
 */
export async function processUnpaidDefaults(now: Date = new Date()): Promise<number> {
  const defaults = await Auction.find({
    status: 'ended',
    paymentStatus: 'pending',
    paymentDeadline: { $lte: now },
  });

  let processed = 0;
  for (const auction of defaults) {
    const defaultedWinnerId = auction.finalWinner;

    // Cancela o pedido não pago anterior
    if (auction.orderId) {
      await Order.updateOne({ _id: auction.orderId }, { status: 'cancelado' });
    }

    // Aplica strike no usuário inadimplente e notifica no sino
    if (defaultedWinnerId) {
      await User.updateOne({ _id: defaultedWinnerId }, { $inc: { auctionStrikes: 1 } });
      void notify(String(defaultedWinnerId), {
        icon: '⏰',
        title: 'Leilão cancelado por falta de pagamento',
        body: `O prazo de pagamento do leilão "${auction.title}" expirou e foi registrado 1 strike na sua conta.`,
        link: `/leiloes/${auction._id}`,
      });
    }

    // Busca o 2º maior lance de um usuário diferente do vencedor faltoso
    const secondPlaceBid = await Bid.findOne({
      auctionId: auction._id,
      userId: { $ne: defaultedWinnerId },
    }).sort({ maxBid: -1, createdAt: 1 });

    if (secondPlaceBid) {
      const secondChanceHours = (auction as any).paymentWindowHours || 48;
      const newOrder = await createAuctionWinnerOrderAndNotify({
        auction,
        winnerId: secondPlaceBid.userId,
        amount: secondPlaceBid.maxBid,
        windowHours: secondChanceHours,
        isSecondChance: true,
      });

      auction.secondPlace = {
        user: secondPlaceBid.userId,
        bid: secondPlaceBid._id,
        amount: secondPlaceBid.maxBid,
        offeredAt: now,
        deadline: new Date(now.getTime() + secondChanceHours * 60 * 60 * 1000),
      };
      auction.finalWinner = secondPlaceBid.userId;
      auction.orderId = newOrder._id;
      auction.paymentDeadline = new Date(now.getTime() + secondChanceHours * 60 * 60 * 1000);
      await auction.save();

      auctionEvents.emitAuctionUpdate(auction._id.toString(), {
        event: 'SECOND_CHANCE_OFFER',
        newWinnerId: secondPlaceBid.userId.toString(),
        amount: secondPlaceBid.maxBid,
      });
    } else {
      // Não há 2º colocado; marca como cancelado/deserto
      auction.status = 'cancelled';
      auction.paymentStatus = 'defaulted';
      await auction.save();
    }

    processed++;
  }
  return processed;
}

/**
 * Inicializa o loop contínuo do worker em background
 */
export function startAuctionWorker(intervalMs: number = 15000): NodeJS.Timeout {
  return setInterval(async () => {
    try {
      const now = new Date();
      await processScheduledAuctions(now);
      await processExpiredAuctions(now);
      await processUnpaidDefaults(now);
    } catch (err) {
      console.error('[AuctionWorker] Erro no tick do worker de leilões:', err);
    }
  }, intervalMs);
}
