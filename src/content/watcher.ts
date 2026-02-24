import type { GameState, Resource } from '../types';
import { RESOURCES } from '../types';
import { state } from './state';

// ─── Debug logging ────────────────────────────────────────────────────────────
// Enable in DevTools console: localStorage.setItem('cwp_debug', '1')
const isDebug = () => localStorage.getItem('cwp_debug') === '1';
const log = (...args: unknown[]) => { if (isDebug()) console.log('[CWP]', ...args); };

// ─── DOM selectors — CALIBRATE against live Colonist.io game ─────────────────
// Open a game, open DevTools, and run:
//   document.querySelector(GAME_LOG_SELECTOR)     → should return the log container
//   document.querySelector(USERNAME_SELECTOR)     → should return your username element
//   document.querySelectorAll(PLAYER_NAME_SELECTOR) → should list all player name elements
const GAME_LOG_SELECTOR   = '#game-log-text';           // TODO: verify
const USERNAME_SELECTOR   = '.username.current-player'; // TODO: verify
const PLAYER_NAME_SELECTOR = '.player-name';            // TODO: verify

// ─── Resource name aliases from Colonist.io log text ─────────────────────────
const RESOURCE_ALIASES: Record<string, Resource> = {
  wood:   'wood', lumber: 'wood',
  brick:  'brick', clay:   'brick',
  grain:  'grain', wheat:  'grain',
  ore:    'ore',
  wool:   'wool',  sheep:  'wool',
};

// ─── Log event types ──────────────────────────────────────────────────────────
type BuildItem = 'settlement' | 'city' | 'road';

type LogEvent =
  | { kind: 'TURN_START';    player: string }
  | { kind: 'RESOURCE_GAIN'; player: string; resource: Resource; amount: number }
  | { kind: 'BUILD';         player: string; item: BuildItem }
  | { kind: 'LARGEST_ARMY'; player: string }
  | { kind: 'LONGEST_ROAD'; player: string }
  | { kind: 'UNKNOWN' };

// ─── Log message parser ───────────────────────────────────────────────────────
// All regexes tagged CALIBRATE — adjust after inspecting real game log text.

function parseLogMessage(text: string): LogEvent {
  const t = text.trim();

  // CALIBRATE: "It is Alice's turn." or "Alice's turn."
  const turnMatch = t.match(/^(?:It is )?(.+?)'s turn\.?$/i);
  if (turnMatch) {
    return { kind: 'TURN_START', player: turnMatch[1].trim() };
  }

  // CALIBRATE: "Alice received 2 ore." or "Alice received 1 wood."
  const gainMatch = t.match(/^(.+?) received (\d+) (\w+)\.?$/i);
  if (gainMatch) {
    const resource = RESOURCE_ALIASES[gainMatch[3].toLowerCase()];
    if (resource) {
      return {
        kind: 'RESOURCE_GAIN',
        player: gainMatch[1].trim(),
        resource,
        amount: parseInt(gainMatch[2], 10),
      };
    }
  }

  // CALIBRATE: "Alice placed a Settlement." / "Alice placed a City." / "Alice placed a Road."
  // Also handles "built a ..."
  const buildMatch = t.match(/^(.+?) (?:placed|built) a (Settlement|City|Road)\.?$/i);
  if (buildMatch) {
    const item = buildMatch[2].toLowerCase() as BuildItem;
    return { kind: 'BUILD', player: buildMatch[1].trim(), item };
  }

  // CALIBRATE: "Largest Army: Alice" or "Alice takes the Largest Army"
  const laMatch = t.match(/(?:Largest Army[:\s]+(.+)|(.+?) takes (?:the )?Largest Army)/i);
  if (laMatch) {
    return { kind: 'LARGEST_ARMY', player: (laMatch[1] ?? laMatch[2]).trim() };
  }

  // CALIBRATE: "Longest Road: Alice" or "Alice takes the Longest Road"
  const lrMatch = t.match(/(?:Longest Road[:\s]+(.+)|(.+?) takes (?:the )?Longest Road)/i);
  if (lrMatch) {
    return { kind: 'LONGEST_ROAD', player: (lrMatch[1] ?? lrMatch[2]).trim() };
  }

  return { kind: 'UNKNOWN' };
}

// ─── Event handler ────────────────────────────────────────────────────────────

function handleEvent(
  event: LogEvent,
  myUsername: string,
  onMyTurn: (snapshot: GameState) => void,
): void {
  log('Event:', event);

  switch (event.kind) {
    case 'TURN_START':
      state.incrementTurn(event.player);
      if (event.player === myUsername) {
        log('Triggering compute for my turn...');
        onMyTurn(state.getSnapshot());
      }
      break;

    case 'RESOURCE_GAIN':
      state.recordResourceGain(event.player, event.resource, event.amount);
      break;

    case 'BUILD':
      state.recordBuild(event.player, event.item);
      break;

    case 'LARGEST_ARMY':
      state.setLargestArmy(event.player);
      break;

    case 'LONGEST_ROAD':
      state.setLongestRoad(event.player);
      break;
  }
}

// ─── MutationObserver setup ───────────────────────────────────────────────────

function attachObserver(
  logEl: Element,
  myUsername: string,
  onMyTurn: (snapshot: GameState) => void,
): void {
  const seen = new Set<string>();

  function processNode(node: Node): void {
    const text = node.textContent?.trim();
    if (!text) return;
    // Use first 150 chars as a dedup key (guards against React re-mounting same messages)
    const key = text.slice(0, 150);
    if (seen.has(key)) return;
    seen.add(key);
    const event = parseLogMessage(text);
    handleEvent(event, myUsername, onMyTurn);
  }

  const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      m.addedNodes.forEach(processNode);
    }
  });

  observer.observe(logEl, { childList: true, subtree: true });
  log('Observer attached to', logEl);
}


// ─── Username detection ───────────────────────────────────────────────────────
// CALIBRATE: try selectors in order until one returns a non-empty string.

function findMyUsername(): string {
  const selectors = [
    USERNAME_SELECTOR,
    '[data-current-user]',
    '.profile-username',
    '.navbar-username',
  ];
  for (const sel of selectors) {
    const text = document.querySelector(sel)?.textContent?.trim();
    if (text) return text;
  }
  return '';
}

// ─── Player name extraction ───────────────────────────────────────────────────
// CALIBRATE: returns all player names visible in the game's player list.

function findPlayerNames(): string[] {
  return Array.from(document.querySelectorAll(PLAYER_NAME_SELECTOR))
    .map(el => el.textContent?.trim() ?? '')
    .filter(Boolean);
}

// ─── Initialisation (polls until the React-rendered game log appears) ─────────

export function startWatcher(onMyTurn: (snapshot: GameState) => void): void {
  let initialized = false;

  const interval = setInterval(() => {
    if (initialized) {
      clearInterval(interval);
      return;
    }

    const logEl = document.querySelector(GAME_LOG_SELECTOR);
    if (!logEl) {
      log('Game log not found yet, retrying...');
      return;
    }

    const myUsername = findMyUsername();
    if (!myUsername) {
      log('Username not found yet, retrying... (check USERNAME_SELECTOR)');
      return;
    }

    const playerNames = findPlayerNames();
    if (playerNames.length < 2) {
      log('Not enough players found yet, retrying... (check PLAYER_NAME_SELECTOR)');
      return;
    }

    state.initPlayers(playerNames, myUsername);
    attachObserver(logEl, myUsername, onMyTurn);
    initialized = true;

    console.log(`[CWP] Watcher initialized. me="${myUsername}", players=[${playerNames.join(', ')}]`);

    // Log all three selectors for calibration convenience
    if (isDebug()) {
      log('Verify selectors:');
      log('  GAME_LOG_SELECTOR   →', document.querySelector(GAME_LOG_SELECTOR));
      log('  USERNAME_SELECTOR   →', document.querySelector(USERNAME_SELECTOR));
      log('  PLAYER_NAME_SELECTOR→', document.querySelectorAll(PLAYER_NAME_SELECTOR));
    }
  }, 500);
}

// Re-export RESOURCES to avoid importing types.ts directly in index.ts
export { RESOURCES };
