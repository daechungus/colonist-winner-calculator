import { initPanel } from '../ui/panel';
import { startWatcher } from './watcher';
import { triggerCompute } from './bridge';

// Inject the page-context diagnostic script before colonist.io's JS runs.
// Must run at document_start (see manifest.json) so WebSocket is patched first.
const script = document.createElement('script');
script.src = chrome.runtime.getURL('dist/injected.js');
(document.head ?? document.documentElement).appendChild(script);

initPanel();
startWatcher(triggerCompute);
