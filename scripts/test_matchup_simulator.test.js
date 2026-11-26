import test from "node:test";
import assert from "node:assert/strict";
import {
  simulateArchetypeTournament,
  calculateCriticalCardJuice,
  auditDuelPacing,
  computeDuelDDA,
  verifyDuelDeterminism,
  hashDuelState,
  calculateLegendaryCardPerlinShake,
  ITACARE_ARCHETYPES,
} from "./matchup_simulator.js";

test("Itacaré TCG: Torneio headless de arquétipos calcula taxas de vitória equilibradas", () => {
  const tournament = simulateArchetypeTournament(100);

  assert.ok(tournament["surfistasTiririca_vs_guardioesMata"]);
  const aggroVsControl = tournament["surfistasTiririca_vs_guardioesMata"];

  // Ambos os arquétipos devem ter winrate viável (entre 10% e 90%)
  assert.ok(aggroVsControl.winRateA >= 0.1 && aggroVsControl.winRateA <= 0.9);
  assert.ok(aggroVsControl.avgRoundsA > 0);
  assert.ok(aggroVsControl.avgRoundsB > 0);
});

test("Itacaré TCG: Game feel de impacto de cartas calcula screenshake e hitstop", () => {
  const normalAttackJuice = calculateCriticalCardJuice(20, false);
  assert.ok(normalAttackJuice.hitstopFrames >= 1);
  assert.ok(normalAttackJuice.shakeOffset[0] > 0);

  const finisherJuice = calculateCriticalCardJuice(50, true);
  assert.ok(finisherJuice.hitstopFrames > normalAttackJuice.hitstopFrames);
  assert.ok(finisherJuice.shakeOffset[0] > normalAttackJuice.shakeOffset[0]);
  assert.ok(finisherJuice.cardDeformation[0] > 1.0);
});

test("Itacaré TCG [Visão 1]: Audit de pacing e Dynamic Difficulty Adjustment (DDA)", () => {
  // Simula 100 rodadas onde 20 delas estão com margin <= 0.25 (Golden Zone = 20%)
  const margins = [...new Array(80).fill(0.6), ...new Array(20).fill(0.18)];

  const analysis = auditDuelPacing(margins);
  assert.equal(analysis.goldenZoneCompliance, true);
  assert.equal(analysis.lowMarginShare, 0.20);
  assert.equal(analysis.pacingVerdict, "OPTIMAL_FLOW");

  // Jogador pressionado (< 25% HP margin e 70 hits tomados) recebe mercy window
  const ddaMercy = computeDuelDDA(0.12, 70, 0);
  assert.equal(ddaMercy.mercyWindowActive, true);
  assert.ok(ddaMercy.enemyDamageMultiplier < 1.0);
  assert.ok(ddaMercy.resourceDropBonus > 0);
});

test("Itacaré TCG [Visão 2]: Sentinela de regressão determinística de replays", () => {
  const checkpointA = {
    seed: 1337,
    totalSteps: 2,
    stepCheckpoints: [
      { step: 1, hash: hashDuelState({ hpA: 100, hpB: 100 }) },
      { step: 2, hash: hashDuelState({ hpA: 80, hpB: 85 }) },
    ],
    finalStateDigest: "tcg-digest-1",
  };

  const checkpointB = {
    seed: 1337,
    totalSteps: 2,
    stepCheckpoints: [
      { step: 1, hash: hashDuelState({ hpA: 100, hpB: 100 }) },
      { step: 2, hash: hashDuelState({ hpA: 80, hpB: 85 }) },
    ],
    finalStateDigest: "tcg-digest-1",
  };

  const checkpointC = {
    seed: 1337,
    totalSteps: 2,
    stepCheckpoints: [
      { step: 1, hash: hashDuelState({ hpA: 100, hpB: 100 }) },
      { step: 2, hash: hashDuelState({ hpA: 70, hpB: 85 }) }, // Dano divergente no step 2
    ],
    finalStateDigest: "tcg-digest-drift",
  };

  const passCheck = verifyDuelDeterminism(checkpointA, checkpointB);
  assert.equal(passCheck.isIdentical, true);
  assert.equal(passCheck.divergenceStep, null);

  const driftCheck = verifyDuelDeterminism(checkpointA, checkpointC);
  assert.equal(driftCheck.isIdentical, false);
  assert.equal(driftCheck.divergenceStep, 2);
});

test("Itacaré TCG [Visão 3]: Perlin Trauma Shake para impactos de cartas míticas com FOV kick", () => {
  const shake = calculateLegendaryCardPerlinShake(0.85, 0.4);
  assert.ok(typeof shake.offsetX === "number");
  assert.ok(typeof shake.offsetY === "number");
  assert.ok(typeof shake.rotationDeg === "number");
  assert.ok(shake.fovKickDeg > 0.0);
  assert.ok(shake.fovKickDeg <= 4.0);
});
