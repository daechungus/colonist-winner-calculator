import type { GameState, Player, Resource, WinProbResult } from '../types';
import { RESOURCES } from '../types';

// ─── Simulation constants ─────────────────────────────────────────────────────

const N_ITERATIONS   = 500;
const MAX_TURNS      = 200;  // safety cap per simulation to prevent infinite loops
const PRIOR_RATE     = 0.15; // resources/turn applied when turnsElapsed < MIN_TURNS
const MIN_TURNS      = 5;    // turns of data required before trusting empirical rates

// Build costs
const CITY_COST:       Partial<Record<Resource, number>> = { ore: 3, grain: 2 };
const SETTLEMENT_COST: Partial<Record<Resource, number>> = { wood: 1, brick: 1, grain: 1, wool: 1 };

// ─── Helpers ──────────────────────────────────────────────────────────────────

type Hand = Record<Resource, number>;

function zeroHand(): Hand {
  return { wood: 0, brick: 0, grain: 0, ore: 0, wool: 0 };
}

function canAfford(hand: Hand, cost: Partial<Record<Resource, number>>): boolean {
  for (const [r, n] of Object.entries(cost) as [Resource, number][]) {
    if (hand[r] < n) return false;
  }
  return true;
}

function spend(hand: Hand, cost: Partial<Record<Resource, number>>): void {
  for (const [r, n] of Object.entries(cost) as [Resource, number][]) {
    hand[r] -= n;
  }
}

/**
 * Knuth's algorithm for sampling from a Poisson distribution.
 * Accurate for lambda < ~10, which covers all plausible per-resource rates in Catan.
 */
function poissonSample(lambda: number): number {
  if (lambda <= 0) return 0;
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L);
  return k - 1;
}

// ─── Single simulation run ────────────────────────────────────────────────────

function singleSim(player: Player): number {
  let vp           = player.vp;
  let settlements  = player.settlements;
  let cities       = player.cities;
  let settlementsLeft = Math.max(0, 5 - settlements);
  let citiesLeft      = Math.max(0, 4 - cities);

  const hand = zeroHand();
  const usesPrior = player.turnsElapsed < MIN_TURNS;
  let turns = 0;

  while (vp < 10 && turns < MAX_TURNS) {
    turns++;

    // Sample resource income for this turn
    for (const r of RESOURCES) {
      const empirical = player.ratePerTurn[r];
      const rate = usesPrior ? Math.max(empirical, PRIOR_RATE) : empirical;
      hand[r] += poissonSample(rate);
    }

    // Greedy build: cities first (highest VP per build), then settlements
    if (citiesLeft > 0 && settlements > 0 && canAfford(hand, CITY_COST)) {
      spend(hand, CITY_COST);
      vp++;
      cities++;
      settlements--;
      citiesLeft--;
    } else if (settlementsLeft > 0 && canAfford(hand, SETTLEMENT_COST)) {
      spend(hand, SETTLEMENT_COST);
      vp++;
      settlements++;
      settlementsLeft--;
    }
    // No Dev Card purchases in V1
  }

  return turns; // MAX_TURNS if they never reached 10 VP
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function computeWinProb(state: GameState): WinProbResult {
  // Run N_ITERATIONS simulations per player, compute expected turns to 10 VP
  const expectedTurns = state.players.map(p => {
    let total = 0;
    for (let i = 0; i < N_ITERATIONS; i++) {
      total += singleSim(p);
    }
    return { id: p.id, expectedTurns: total / N_ITERATIONS };
  });

  // Win probability is inversely proportional to expected turns
  const rates = expectedTurns.map(r => 1 / Math.max(r.expectedTurns, 1));
  const total = rates.reduce((a, b) => a + b, 0);

  return {
    type: 'WIN_PROB_RESULT',
    players: expectedTurns.map((r, i) => ({
      id: r.id,
      prob: rates[i] / total,
      expectedTurns: r.expectedTurns,
    })),
  };
}
