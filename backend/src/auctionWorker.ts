/**
 * Worker Autônomo de Ciclo de Vida de Leilões e Sentinela Anti-Calote
 * Itacaré TCG
 */

import { Auction, Bid, Order, Seller, User, type IAuction } from './models.js';
import { auctionEvents } from './auctionEvents.js';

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
      const auctionFeeRate = (auction as any).commissionRatePercent ? (auction as any).commissionRatePercent / 100 : 0.05;

      // Cria pedido automático no marketplace
      const order = new Order({
        channel: 'online',
        buyer: auction.finalWinner,
        deliveryId: 'quotedByCep',
        deliveryRegion: 'costa',
        deliveryFee: 0,
        subtotal: auction.currentPrice,
        total: auction.currentPrice,
        status: 'pendente',
        notes: `Pedido gerado automaticamente pelo encerramento do Leilão: ${auction.title}`,
        items: [
          {
            product: auction._id, // Referência do lote
            name: `[Leilão Vencedor] ${auction.title}`,
            price: auction.currentPrice,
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
        paymentGroups: [
          {
            seller: sellerId,
            sellerName,
            subtotal: auction.currentPrice,
            deliveryShare: 0,
            amount: auction.currentPrice,
            method: 'mercadopago',
            status: 'pendente',
          },
        ],
      });

      await order.save();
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

    // Aplica strike no usuário inadimplente
    if (defaultedWinnerId) {
      await User.updateOne({ _id: defaultedWinnerId }, { $inc: { auctionStrikes: 1 } });
    }

    // Busca o 2º maior lance de um usuário diferente do vencedor faltoso
    const secondPlaceBid = await Bid.findOne({
      auctionId: auction._id,
      userId: { $ne: defaultedWinnerId },
    }).sort({ maxBid: -1, createdAt: 1 });

    if (secondPlaceBid) {
      // Cria nova Order para o 2º colocado
      let lotSeller: any = null;
      if (auction.seller) {
        lotSeller = await Seller.findById(auction.seller);
      }
      if (!lotSeller) {
        lotSeller = (await Seller.findOne({ isOfficial: true })) || (await Seller.findOne());
      }
      const sellerId = lotSeller?._id || auction.createdBy;
      const sellerName = lotSeller?.name || auction.sellerName || 'Itacaré TCG Oficial';
      const auctionFeeRate = (auction as any).commissionRatePercent ? (auction as any).commissionRatePercent / 100 : 0.05;

      const newOrder = new Order({
        channel: 'online',
        buyer: secondPlaceBid.userId,
        deliveryId: 'quotedByCep',
        deliveryRegion: 'costa',
        deliveryFee: 0,
        subtotal: secondPlaceBid.maxBid,
        total: secondPlaceBid.maxBid,
        status: 'pendente',
        notes: `[Segunda Chance] Vencedor anterior não pagou. Lote ofertado ao 2º colocado: ${auction.title}`,
        items: [
          {
            product: auction._id,
            name: `[Segunda Chance - Leilão] ${auction.title}`,
            price: secondPlaceBid.maxBid,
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
        paymentGroups: [
          {
            seller: sellerId,
            sellerName,
            subtotal: secondPlaceBid.maxBid,
            deliveryShare: 0,
            amount: secondPlaceBid.maxBid,
            method: 'mercadopago',
            status: 'pendente',
          },
        ],
      });

      await newOrder.save();

      const secondChanceHours = (auction as any).paymentWindowHours || 48;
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
