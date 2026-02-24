import { initPanel } from '../ui/panel';
import { startWatcher } from './watcher';
import { triggerCompute } from './bridge';

initPanel();
startWatcher(triggerCompute);
