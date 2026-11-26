/**
 * Itacaré TCG - Headless Matchup & Card Balance Simulator
 * Powered by alphalabs-core GameStudioEngine (Módulo 44)
 * 
 * Simula centenas de duelos em microssegundos para calibrar custos de mana,
 * curvas de dano e garantir que nenhum arquétipo de Itacaré quebre o meta.
 * Inclui Pacing de Pressão, Sentinela de Regressão e Perlin Trauma Shake.
 * Zero dependências externas (Pure Node.js ESM).
 */

import {
  GameEconomyBalanceEngine,
  GameFeelJuiceEngine,
  PressurePacingCurveEngine,
  SeededRegressionSentinel,
  PerlinTraumaShakeEngine,
} from "../../alphalabs-core/ts/dist/gameStudioEngine.js";

export const ITACARE_ARCHETYPES = {
  surfistasTiririca: {
    name: "Surfistas de Tiririca (Aggro)",
    manaCurve: [1, 2, 2, 3, 3, 4],
    avgDps: 24,
    hp: 90,
  },
  guardioesMata: {
    name: "Guardiões da Mata Atlântica (Control)",
    manaCurve: [2, 3, 4, 5, 6, 7],
    avgDps: 19,
    hp: 115,
  },
  mestresCapoeira: {
    name: "Mestres de Capoeira (Midrange)",
    manaCurve: [2, 2, 3, 4, 4, 5],
    avgDps: 21,
    hp: 100,
  },
};

export function simulateArchetypeTournament(rounds = 100) {
  const results = {};

  const pairs = [
    ["surfistasTiririca", "guardioesMata"],
    ["surfistasTiririca", "mestresCapoeira"],
    ["mestresCapoeira", "guardioesMata"],
  ];

  for (const [keyA, keyB] of pairs) {
    const deckA = ITACARE_ARCHETYPES[keyA];
    const deckB = ITACARE_ARCHETYPES[keyB];

    const match = GameEconomyBalanceEngine.simulateCardMatchup(
      deckA.avgDps,
      deckA.hp,
      deckB.avgDps,
      deckB.hp,
      rounds
    );

    results[`${keyA}_vs_${keyB}`] = {
      deckA: deckA.name,
      deckB: deckB.name,
      winRateA: match.winRateA,
      winRateB: Math.round((1.0 - match.winRateA) * 100) / 100,
      avgRoundsA: match.avgRoundsToKillA,
      avgRoundsB: match.avgRoundsToKillB,
      isBalanced: match.winRateA >= 0.35 && match.winRateA <= 0.65,
    };
  }

  return results;
}

export function calculateCriticalCardJuice(damage, isFinisher = false) {
  const hitstop = GameFeelJuiceEngine.calculateHitstopFrames(damage, isFinisher);
  const shake = GameFeelJuiceEngine.calculateScreenShake(
    isFinisher ? 0.9 : 0.4,
    Math.PI / 4,
    18.0,
    10.0
  );
  const squash = GameFeelJuiceEngine.calculateSquashStretch(isFinisher ? 0.35 : 0.15);

  return {
    hitstopFrames: hitstop,
    shakeOffset: [shake.offsetX, shake.offsetY],
    shakeAngleDeg: shake.angleDeg,
    cardDeformation: [squash.scaleX, squash.scaleY],
  };
}

/**
 * Visão Estratégica 1: Avalia Pacing de Pressão em Duelos do Torneio
 */
export function auditDuelPacing(marginHistory) {
  return PressurePacingCurveEngine.analyzePacing(marginHistory);
}

export function computeDuelDDA(currentMargin, consecutiveHitsTaken = 0, consecutiveHitsDealt = 0) {
  return PressurePacingCurveEngine.calculateDda(currentMargin, consecutiveHitsTaken, consecutiveHitsDealt);
}

/**
 * Visão Estratégica 2: Sentinela de Regressão Determinística de Gameplay
 */
export function verifyDuelDeterminism(runA, runB) {
  return SeededRegressionSentinel.compareRuns(runA, runB);
}

export function hashDuelState(state) {
  return SeededRegressionSentinel.hashState(state);
}

/**
 * Visão Estratégica 3: Perlin Trauma Shake para impactos de cartas míticas
 */
export function calculateLegendaryCardPerlinShake(trauma, timeSec = 0.5) {
  return PerlinTraumaShakeEngine.calculateShake(trauma, timeSec, {
    maxTranslationPx: 20.0,
    maxAngleDeg: 8.0,
    maxFovKickDeg: 4.0,
  });
}
