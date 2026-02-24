// src/types.ts
var RESOURCES = ["wood", "brick", "grain", "ore", "wool"];

// src/worker/simulator.ts
var N_ITERATIONS = 500;
var MAX_TURNS = 200;
var PRIOR_RATE = 0.15;
var MIN_TURNS = 5;
var CITY_COST = { ore: 3, grain: 2 };
var SETTLEMENT_COST = { wood: 1, brick: 1, grain: 1, wool: 1 };
function zeroHand() {
  return { wood: 0, brick: 0, grain: 0, ore: 0, wool: 0 };
}
function canAfford(hand, cost) {
  for (const [r, n] of Object.entries(cost)) {
    if (hand[r] < n) return false;
  }
  return true;
}
function spend(hand, cost) {
  for (const [r, n] of Object.entries(cost)) {
    hand[r] -= n;
  }
}
function poissonSample(lambda) {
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
function singleSim(player) {
  let vp = player.vp;
  let settlements = player.settlements;
  let cities = player.cities;
  let settlementsLeft = Math.max(0, 5 - settlements);
  let citiesLeft = Math.max(0, 4 - cities);
  const hand = zeroHand();
  const usesPrior = player.turnsElapsed < MIN_TURNS;
  let turns = 0;
  while (vp < 10 && turns < MAX_TURNS) {
    turns++;
    for (const r of RESOURCES) {
      const empirical = player.ratePerTurn[r];
      const rate = usesPrior ? Math.max(empirical, PRIOR_RATE) : empirical;
      hand[r] += poissonSample(rate);
    }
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
  }
  return turns;
}
function computeWinProb(state) {
  const expectedTurns = state.players.map((p) => {
    let total2 = 0;
    for (let i = 0; i < N_ITERATIONS; i++) {
      total2 += singleSim(p);
    }
    return { id: p.id, expectedTurns: total2 / N_ITERATIONS };
  });
  const rates = expectedTurns.map((r) => 1 / Math.max(r.expectedTurns, 1));
  const total = rates.reduce((a, b) => a + b, 0);
  return {
    type: "WIN_PROB_RESULT",
    players: expectedTurns.map((r, i) => ({
      id: r.id,
      prob: rates[i] / total,
      expectedTurns: r.expectedTurns
    }))
  };
}

// src/worker/index.ts
chrome.runtime.onMessage.addListener(
  (msg, _sender, sendResponse) => {
    if (msg.type === "COMPUTE_WIN_PROB") {
      const result = computeWinProb(msg.state);
      sendResponse(result);
      return true;
    }
    return false;
  }
);
