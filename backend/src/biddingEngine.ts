/**
 * Motor de Lances Autônomo (Proxy Bidding & Anti-Sniping)
 * Itacaré TCG
 */

export interface EvaluateBidParams {
  startingPrice: number;
  currentPrice: number;
  currentWinnerId?: string;
  currentLeaderMaxBid: number;
  newBidUserId: string;
  newMaxBid: number;
}

export interface BiddingResult {
  winnerId: string;
  newCurrentPrice: number;
  isLeaderOutbid: boolean;
  placedAmount: number;
}

/**
 * Tabela de incrementos mínimos dinâmicos por faixa de valor
 */
export function getMinIncrement(currentPrice: number): number {
  if (currentPrice <= 50) return 2;
  if (currentPrice <= 200) return 5;
  if (currentPrice <= 1000) return 10;
  return 50;
}

/**
 * Avalia um novo lance contra a liderança atual usando Proxy Bidding.
 * - Valores de maxBid são secretos.
 * - Preço público sobe apenas o necessário para bater o concorrente anterior.
 */
export function evaluateProxyBid(params: EvaluateBidParams): BiddingResult {
  const {
    startingPrice,
    currentPrice,
    currentWinnerId,
    currentLeaderMaxBid,
    newBidUserId,
    newMaxBid,
  } = params;

  // Caso 1: Primeiro lance registrado no lote
  if (!currentWinnerId || currentLeaderMaxBid <= 0) {
    return {
      winnerId: newBidUserId,
      newCurrentPrice: startingPrice,
      isLeaderOutbid: false,
      placedAmount: startingPrice,
    };
  }

  // Caso 2: Novo lance é menor ou igual ao teto do líder atual
  if (newMaxBid <= currentLeaderMaxBid) {
    const increment = getMinIncrement(newMaxBid);
    const neededPrice = newMaxBid + increment;
    const newPrice = Math.min(currentLeaderMaxBid, neededPrice);
    return {
      winnerId: currentWinnerId,
      newCurrentPrice: Math.max(currentPrice, newPrice),
      isLeaderOutbid: false,
      placedAmount: newMaxBid,
    };
  }

  // Caso 3: Novo lance supera o líder atual
  const increment = getMinIncrement(currentLeaderMaxBid);
  const neededPrice = currentLeaderMaxBid + increment;
  const newPrice = Math.min(newMaxBid, neededPrice);
  return {
    winnerId: newBidUserId,
    newCurrentPrice: Math.max(currentPrice, newPrice),
    isLeaderOutbid: true,
    placedAmount: newPrice,
  };
}

/**
 * Calcula prorrogação anti-sniping se o lance ocorrer no final do leilão
 */
export function calculateAntiSniping(
  endTime: Date,
  antiSnipingSeconds: number,
  now: Date = new Date()
): { extended: boolean; newEndTime: Date } {
  const remainingMs = endTime.getTime() - now.getTime();
  const thresholdMs = antiSnipingSeconds * 1000;

  if (remainingMs <= thresholdMs && remainingMs >= 0) {
    return {
      extended: true,
      newEndTime: new Date(now.getTime() + thresholdMs),
    };
  }

  return {
    extended: false,
    newEndTime: endTime,
  };
}
