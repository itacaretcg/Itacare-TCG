import { Product, type OrderDoc } from './models.js';

// Baixa `qty` do estoque e credita em soldCount; se o estoque zerar, desativa o anúncio
// (GET /api/products só lista status 'ativo' — assim o produto some do catálogo sozinho
// em vez de ficar "esgotado" esperando alguém notar e pausar manualmente).
export const stockSalePipeline = (qty: number) => [
  {
    $set: {
      status: { $cond: [{ $and: [{ $eq: ['$stock', qty] }, { $eq: ['$status', 'ativo'] }] }, 'inativo', '$status'] },
      stock: { $subtract: ['$stock', qty] },
      soldCount: { $add: ['$soldCount', qty] },
    },
  },
];

// Devolve `qty` ao estoque (pedido cancelado/estornado/revertido); só reativa automaticamente
// quando o estoque tinha zerado por venda — nunca reativa um 'inativo' que já estava com
// estoque positivo (pausado de propósito pelo vendedor/admin por outro motivo).
export const stockRestorePipeline = (qty: number) => [
  {
    $set: {
      status: { $cond: [{ $and: [{ $eq: ['$stock', 0] }, { $eq: ['$status', 'inativo'] }] }, 'ativo', '$status'] },
      stock: { $add: ['$stock', qty] },
      soldCount: { $subtract: ['$soldCount', qty] },
    },
  },
];

/**
 * Baixa o estoque dos itens do pedido de forma atômica (com rollback total se algum item não
 * tiver mais estoque suficiente) somente quando o pedido ainda não teve estoque debitado
 * (`order.stockDeducted === false`).
 */
export async function deductOrderStockIfNeeded(
  order: OrderDoc,
): Promise<{ ok: true; deductedNow: boolean } | { ok: false; failedName: string }> {
  if (order.stockDeducted !== false) {
    return { ok: true, deductedNow: false };
  }

  const decremented: { id: unknown; qty: number }[] = [];
  for (const it of order.items) {
    if ((it as { isAuction?: boolean }).isAuction) continue;
    const updated = await Product.findOneAndUpdate(
      { _id: it.product, stock: { $gte: it.qty } },
      stockSalePipeline(it.qty),
      { returnDocument: 'after', updatePipeline: true },
    );
    if (!updated) {
      await Promise.all(
        decremented.map((d) => Product.updateOne({ _id: d.id }, stockRestorePipeline(d.qty), { updatePipeline: true })),
      );
      return { ok: false, failedName: it.name || 'um dos itens' };
    }
    decremented.push({ id: it.product, qty: it.qty });
  }

  order.stockDeducted = true;
  return { ok: true, deductedNow: true };
}

/**
 * Devolve o estoque dos itens do pedido somente se ele já tinha sido baixado anteriormente.
 * Pedidos abandonados que nunca tiveram pagamento confirmado (`stockDeducted === false`) nunca
 * travaram a vitrine, portanto não devem somar estoque fantasma ao serem cancelados/excluídos.
 */
export async function restoreOrderStockIfDeducted(order: OrderDoc): Promise<boolean> {
  if (order.stockDeducted === false) return false;
  await Promise.all(
    order.items
      .filter((it) => !(it as { isAuction?: boolean }).isAuction)
      .map((it) => Product.updateOne({ _id: it.product }, stockRestorePipeline(it.qty), { updatePipeline: true })),
  );
  order.stockDeducted = false;
  return true;
}
