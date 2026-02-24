import type { GameState, Player, Resource } from '../types';
import { RESOURCES } from '../types';

const MAX_SETTLEMENTS = 5;
const MAX_CITIES = 4;

function zeroResources(): Record<Resource, number> {
  return Object.fromEntries(RESOURCES.map(r => [r, 0])) as Record<Resource, number>;
}

function makePlayer(id: string, isUser: boolean): Player {
  return {
    id,
    isUser,
    vp: 2,              // every player starts with 2 settlements from initial placement
    settlements: 2,
    cities: 0,
    hasLargestArmy: false,
    hasLongestRoad: false,
    ratePerTurn: zeroResources(),
    totalReceived: zeroResources(),
    turnsElapsed: 0,
  };
}

function recomputeVP(p: Player): void {
  p.vp =
    p.settlements +
    p.cities * 2 +
    (p.hasLargestArmy ? 2 : 0) +
    (p.hasLongestRoad ? 2 : 0);
}

class StateManager {
  private gs: GameState = { players: [], myPlayerId: '', turnNumber: 0 };

  initPlayers(names: string[], myName: string): void {
    this.gs.myPlayerId = myName;
    this.gs.players = names.map(n => makePlayer(n, n === myName));
  }

  private find(id: string): Player | undefined {
    return this.gs.players.find(p => p.id === id);
  }

  recordResourceGain(playerId: string, resource: Resource, amount: number): void {
    const p = this.find(playerId);
    if (!p) return;
    p.totalReceived[resource] += amount;
    this.refreshRates(p);
  }

  private refreshRates(p: Player): void {
    const denom = Math.max(p.turnsElapsed, 1);
    for (const r of RESOURCES) {
      p.ratePerTurn[r] = p.totalReceived[r] / denom;
    }
  }

  recordBuild(playerId: string, item: 'settlement' | 'city' | 'road'): void {
    const p = this.find(playerId);
    if (!p) return;
    if (item === 'settlement') {
      p.settlements = Math.min(p.settlements + 1, MAX_SETTLEMENTS);
    } else if (item === 'city') {
      // upgrading a settlement to a city: net VP +1
      if (p.settlements > 0) p.settlements--;
      p.cities = Math.min(p.cities + 1, MAX_CITIES);
    }
    // roads don't affect VP
    recomputeVP(p);
  }

  setLargestArmy(winnerId: string): void {
    for (const p of this.gs.players) {
      p.hasLargestArmy = p.id === winnerId;
      recomputeVP(p);
    }
  }

  setLongestRoad(winnerId: string): void {
    for (const p of this.gs.players) {
      p.hasLongestRoad = p.id === winnerId;
      recomputeVP(p);
    }
  }

  /**
   * Called when a player's own turn begins.
   * Increments their turn counter (used as the rate denominator) and the global turn number.
   */
  incrementTurn(playerId: string): void {
    const p = this.find(playerId);
    if (!p) return;
    p.turnsElapsed++;
    this.refreshRates(p);
    this.gs.turnNumber++;
  }

  getSnapshot(): GameState {
    return JSON.parse(JSON.stringify(this.gs)) as GameState;
  }

  isInitialized(): boolean {
    return this.gs.players.length > 0;
  }
}

export const state = new StateManager();
