import test from "node:test";
import assert from "node:assert/strict";
import {
  simulateArchetypeTournament,
  calculateCriticalCardJuice,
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
