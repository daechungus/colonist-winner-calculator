export type Resource = 'wood' | 'brick' | 'grain' | 'ore' | 'wool';

export const RESOURCES: Resource[] = ['wood', 'brick', 'grain', 'ore', 'wool'];

export interface Player {
  id: string;             // Colonist username as it appears in the game log
  isUser: boolean;
  vp: number;             // derived: recomputed after every mutation
  settlements: number;    // current on-board count (max 5)
  cities: number;         // current on-board count (max 4)
  hasLargestArmy: boolean;
  hasLongestRoad: boolean;
  /** Empirical average: resources received per elapsed turn */
  ratePerTurn: Record<Resource, number>;
  /** Running totals for computing ratePerTurn */
  totalReceived: Record<Resource, number>;
  /** Number of own turns that have started — denominator for ratePerTurn */
  turnsElapsed: number;
}

export interface GameState {
  players: Player[];
  myPlayerId: string;
  turnNumber: number;
}

// ─── Message protocol: content script ↔ service worker ───────────────────────

export interface ComputeRequest {
  type: 'COMPUTE_WIN_PROB';
  state: GameState;
}

export interface WinProbResult {
  type: 'WIN_PROB_RESULT';
  players: Array<{
    id: string;
    prob: number;         // 0–1, normalised across all players
    expectedTurns: number;
  }>;
}
