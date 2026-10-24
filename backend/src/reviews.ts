import mongoose from 'mongoose';
import { Review, Seller } from './models.js';

/** Recalcula média/contagem do vendedor a partir dos registros reais — chamado sempre que uma
 * avaliação nova é criada. Reagregar (em vez de só incrementar) evita que a média desvie com
 * arredondamento acumulado ao longo de muitas avaliações. */
export async function recomputeSellerRating(sellerId: string) {
  const [agg] = await Review.aggregate<{ _id: null; avg: number; count: number }>([
    { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
    { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
  ]);
  await Seller.updateOne(
    { _id: sellerId },
    { ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg?.count ?? 0 },
  );
}
