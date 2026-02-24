// This entry point wires the engine together without any chrome.* APIs.
// The simulator runs synchronously in the same thread — no service worker needed.

import styles from '../ui/panel.css';
import { initPanel, injectStyles, updatePanel } from '../ui/panel';
import { startWatcher } from '../content/watcher';
import { computeWinProb } from '../worker/simulator';
import type { GameState } from '../types';

function onMyTurn(snapshot: GameState): void {
  const result = computeWinProb(snapshot);
  updatePanel(result);
}

injectStyles(styles);
initPanel();
startWatcher(onMyTurn);
