import type { ComputeRequest, GameState, WinProbResult } from '../types';
import { updatePanel } from '../ui/panel';

export function triggerCompute(snapshot: GameState): void {
  const msg: ComputeRequest = { type: 'COMPUTE_WIN_PROB', state: snapshot };

  chrome.runtime.sendMessage(msg, (result: WinProbResult) => {
    if (chrome.runtime.lastError) {
      console.warn('[CWP] Service worker error:', chrome.runtime.lastError.message);
      return;
    }
    updatePanel(result);
  });
}
