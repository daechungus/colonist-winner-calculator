import type { WinProbResult } from '../types';

const PANEL_ID  = 'cwp-panel';
const HEADER_ID = 'cwp-header';
const LIST_ID   = 'cwp-players';

// ─── CSS injection (userscript only — extension uses the manifest CSS file) ───

export function injectStyles(css: string): void {
  const el = document.createElement('style');
  el.id = 'cwp-styles';
  el.textContent = css;
  document.head.appendChild(el);
}

// ─── Inject the panel into the page ──────────────────────────────────────────

export function initPanel(): void {
  if (document.getElementById(PANEL_ID)) return;

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.innerHTML = `
    <div class="cwp-header" id="${HEADER_ID}">Win Probability</div>
    <div class="cwp-players" id="${LIST_ID}">
      <div class="cwp-waiting">Waiting for game data…</div>
    </div>
    <div class="cwp-footer">Updates on your turn</div>
  `;

  document.body.appendChild(panel);
  makeDraggable(panel, document.getElementById(HEADER_ID)!);
}

// ─── Update the panel with new simulation results ─────────────────────────────

export function updatePanel(result: WinProbResult): void {
  const container = document.getElementById(LIST_ID);
  if (!container) return;

  // Sort descending by probability so the leader is always on top
  const sorted = [...result.players].sort((a, b) => b.prob - a.prob);

  container.innerHTML = '';

  for (const p of sorted) {
    const pct   = Math.round(p.prob * 100);
    const turns = Math.round(p.expectedTurns);

    const row = document.createElement('div');
    row.className = 'cwp-player';
    row.dataset.playerId = p.id;

    row.innerHTML = `
      <span class="cwp-name" title="${esc(p.id)}">${esc(trunc(p.id, 10))}</span>
      <div class="cwp-bar-track">
        <div class="cwp-bar" style="width:${pct}%"></div>
      </div>
      <span class="cwp-pct">${pct}%</span>
      <span class="cwp-turns">~${turns}t</span>
    `;

    container.appendChild(row);
  }
}

// ─── Drag-to-reposition ───────────────────────────────────────────────────────

function makeDraggable(panel: HTMLElement, handle: HTMLElement): void {
  let startX = 0, startY = 0, origLeft = 0, origTop = 0;

  handle.addEventListener('mousedown', (e: MouseEvent) => {
    e.preventDefault();
    const rect = panel.getBoundingClientRect();
    startX   = e.clientX;
    startY   = e.clientY;
    origLeft = rect.left;
    origTop  = rect.top;
    panel.style.right = 'auto'; // switch from right-anchored to left-anchored positioning

    function onMove(e: MouseEvent) {
      panel.style.left = `${origLeft + e.clientX - startX}px`;
      panel.style.top  = `${origTop  + e.clientY - startY}px`;
    }

    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function trunc(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
