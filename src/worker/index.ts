import { computeWinProb } from './simulator';
import type { ComputeRequest, WinProbResult } from '../types';

chrome.runtime.onMessage.addListener(
  (msg: ComputeRequest, _sender, sendResponse): boolean => {
    if (msg.type === 'COMPUTE_WIN_PROB') {
      const result: WinProbResult = computeWinProb(msg.state);
      sendResponse(result);
      return true; // keep the message channel open for the async response
    }
    return false;
  }
);
