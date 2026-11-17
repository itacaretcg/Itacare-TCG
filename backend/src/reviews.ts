import mongoose from 'mongoose';
import { Review, Seller } from './models.js';

/** Nota geral calculada a partir das 3 notas por critério (envio, embalagem, exatidão) —
 * pura, sem tocar Mongo, usada tanto na rota de criação quanto testável isoladamente. */
export function computeOverallStars(shipping: number, packaging: number, accuracy: number): number {
  return Math.round(((shipping + packaging + accuracy) / 3) * 10) / 10;
}

/** Recalcula média/contagem do vendedor a partir dos registros reais — chamado sempre que uma
 * avaliação nova é criada. Reagregar (em vez de só incrementar) evita que a média desvie com
 * arredondamento acumulado ao longo de muitas avaliações. */
export async function recomputeSellerRating(sellerId: string) {
  const [agg] = await Review.aggregate<{
    _id: null; avg: number; count: number;
    shippingAvg: number | null; packagingAvg: number | null; accuracyAvg: number | null;
    detailedCount: number;
  }>([
    { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
    {
      $group: {
        _id: null,
        avg: { $avg: '$stars' },
        count: { $sum: 1 },
        shippingAvg: { $avg: '$shippingStars' },
        packagingAvg: { $avg: '$packagingStars' },
        accuracyAvg: { $avg: '$accuracyStars' },
        detailedCount: { $sum: { $cond: [{ $ifNull: ['$shippingStars', false] }, 1, 0] } },
      },
    },
  ]);
  await Seller.updateOne(
    { _id: sellerId },
    {
      ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0,
      ratingCount: agg?.count ?? 0,
      shippingRatingAvg: agg?.shippingAvg ? Math.round(agg.shippingAvg * 10) / 10 : 0,
      packagingRatingAvg: agg?.packagingAvg ? Math.round(agg.packagingAvg * 10) / 10 : 0,
      accuracyRatingAvg: agg?.accuracyAvg ? Math.round(agg.accuracyAvg * 10) / 10 : 0,
      detailedRatingCount: agg?.detailedCount ?? 0,
    },
  );
}
