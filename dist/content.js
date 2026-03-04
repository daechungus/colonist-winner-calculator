"use strict";
(() => {
  // src/ui/panel.ts
  var PANEL_ID = "cwp-panel";
  var HEADER_ID = "cwp-header";
  var LIST_ID = "cwp-players";
  function initPanel() {
    if (document.getElementById(PANEL_ID)) return;
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.innerHTML = `
    <div class="cwp-header" id="${HEADER_ID}">Win Probability</div>
    <div class="cwp-players" id="${LIST_ID}">
      <div class="cwp-waiting">Waiting for game data\u2026</div>
    </div>
    <div class="cwp-footer">Updates on your turn</div>
  `;
    document.body.appendChild(panel);
    makeDraggable(panel, document.getElementById(HEADER_ID));
  }
  function updatePanel(result) {
    const container = document.getElementById(LIST_ID);
    if (!container) return;
    const sorted = [...result.players].sort((a, b) => b.prob - a.prob);
    container.innerHTML = "";
    for (const p of sorted) {
      const pct = Math.round(p.prob * 100);
      const turns = Math.round(p.expectedTurns);
      const row = document.createElement("div");
      row.className = "cwp-player";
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
  function makeDraggable(panel, handle) {
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const rect = panel.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      panel.style.right = "auto";
      function onMove(e2) {
        panel.style.left = `${origLeft + e2.clientX - startX}px`;
        panel.style.top = `${origTop + e2.clientY - startY}px`;
      }
      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      }
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }
  function esc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function trunc(s, n) {
    return s.length > n ? `${s.slice(0, n)}\u2026` : s;
  }

  // src/types.ts
  var RESOURCES = ["wood", "brick", "grain", "ore", "wool"];

  // src/content/state.ts
  var MAX_SETTLEMENTS = 5;
  var MAX_CITIES = 4;
  function zeroResources() {
    return Object.fromEntries(RESOURCES.map((r) => [r, 0]));
  }
  function makePlayer(id, isUser) {
    return {
      id,
      isUser,
      vp: 2,
      // every player starts with 2 settlements from initial placement
      settlements: 2,
      cities: 0,
      hasLargestArmy: false,
      hasLongestRoad: false,
      ratePerTurn: zeroResources(),
      totalReceived: zeroResources(),
      turnsElapsed: 0
    };
  }
  function recomputeVP(p) {
    p.vp = p.settlements + p.cities * 2 + (p.hasLargestArmy ? 2 : 0) + (p.hasLongestRoad ? 2 : 0);
  }
  var StateManager = class {
    constructor() {
      this.gs = { players: [], myPlayerId: "", turnNumber: 0 };
    }
    initPlayers(names, myName) {
      this.gs.myPlayerId = myName;
      this.gs.players = names.map((n) => makePlayer(n, n === myName));
    }
    find(id) {
      return this.gs.players.find((p) => p.id === id);
    }
    recordResourceGain(playerId, resource, amount) {
      const p = this.find(playerId);
      if (!p) return;
      p.totalReceived[resource] += amount;
      this.refreshRates(p);
    }
    refreshRates(p) {
      const denom = Math.max(p.turnsElapsed, 1);
      for (const r of RESOURCES) {
        p.ratePerTurn[r] = p.totalReceived[r] / denom;
      }
    }
    recordBuild(playerId, item) {
      const p = this.find(playerId);
      if (!p) return;
      if (item === "settlement") {
        p.settlements = Math.min(p.settlements + 1, MAX_SETTLEMENTS);
      } else if (item === "city") {
        if (p.settlements > 0) p.settlements--;
        p.cities = Math.min(p.cities + 1, MAX_CITIES);
      }
      recomputeVP(p);
    }
    setLargestArmy(winnerId) {
      for (const p of this.gs.players) {
        p.hasLargestArmy = p.id === winnerId;
        recomputeVP(p);
      }
    }
    setLongestRoad(winnerId) {
      for (const p of this.gs.players) {
        p.hasLongestRoad = p.id === winnerId;
        recomputeVP(p);
      }
    }
    /**
     * Called when a player's own turn begins.
     * Increments their turn counter (used as the rate denominator) and the global turn number.
     */
    incrementTurn(playerId) {
      const p = this.find(playerId);
      if (!p) return;
      p.turnsElapsed++;
      this.refreshRates(p);
      this.gs.turnNumber++;
    }
    getSnapshot() {
      return JSON.parse(JSON.stringify(this.gs));
    }
    isInitialized() {
      return this.gs.players.length > 0;
    }
  };
  var state = new StateManager();

  // src/content/watcher.ts
  var isDebug = () => localStorage.getItem("cwp_debug") === "1";
  var log = (...args) => {
    if (isDebug()) console.log("[CWP]", ...args);
  };
  var GAME_LOG_SELECTOR = "#game-log-text";
  var USERNAME_SELECTOR = ".username.current-player";
  var PLAYER_NAME_SELECTOR = ".player-name";
  var RESOURCE_ALIASES = {
    wood: "wood",
    lumber: "wood",
    brick: "brick",
    clay: "brick",
    grain: "grain",
    wheat: "grain",
    ore: "ore",
    wool: "wool",
    sheep: "wool"
  };
  function parseLogMessage(text) {
    const t = text.trim();
    const turnMatch = t.match(/^(?:It is )?(.+?)'s turn\.?$/i);
    if (turnMatch) {
      return { kind: "TURN_START", player: turnMatch[1].trim() };
    }
    const gainMatch = t.match(/^(.+?) received (\d+) (\w+)\.?$/i);
    if (gainMatch) {
      const resource = RESOURCE_ALIASES[gainMatch[3].toLowerCase()];
      if (resource) {
        return {
          kind: "RESOURCE_GAIN",
          player: gainMatch[1].trim(),
          resource,
          amount: parseInt(gainMatch[2], 10)
        };
      }
    }
    const buildMatch = t.match(/^(.+?) (?:placed|built) a (Settlement|City|Road)\.?$/i);
    if (buildMatch) {
      const item = buildMatch[2].toLowerCase();
      return { kind: "BUILD", player: buildMatch[1].trim(), item };
    }
    const laMatch = t.match(/(?:Largest Army[:\s]+(.+)|(.+?) takes (?:the )?Largest Army)/i);
    if (laMatch) {
      return { kind: "LARGEST_ARMY", player: (laMatch[1] ?? laMatch[2]).trim() };
    }
    const lrMatch = t.match(/(?:Longest Road[:\s]+(.+)|(.+?) takes (?:the )?Longest Road)/i);
    if (lrMatch) {
      return { kind: "LONGEST_ROAD", player: (lrMatch[1] ?? lrMatch[2]).trim() };
    }
    return { kind: "UNKNOWN" };
  }
  function handleEvent(event, myUsername, onMyTurn) {
    log("Event:", event);
    switch (event.kind) {
      case "TURN_START":
        state.incrementTurn(event.player);
        if (event.player === myUsername) {
          log("Triggering compute for my turn...");
          onMyTurn(state.getSnapshot());
        }
        break;
      case "RESOURCE_GAIN":
        state.recordResourceGain(event.player, event.resource, event.amount);
        break;
      case "BUILD":
        state.recordBuild(event.player, event.item);
        break;
      case "LARGEST_ARMY":
        state.setLargestArmy(event.player);
        break;
      case "LONGEST_ROAD":
        state.setLongestRoad(event.player);
        break;
    }
  }
  function attachObserver(logEl, myUsername, onMyTurn) {
    const seen = /* @__PURE__ */ new Set();
    function processNode(node) {
      const text = node.textContent?.trim();
      if (!text) return;
      const key = text.slice(0, 150);
      if (seen.has(key)) return;
      seen.add(key);
      const event = parseLogMessage(text);
      handleEvent(event, myUsername, onMyTurn);
    }
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach(processNode);
      }
    });
    observer.observe(logEl, { childList: true, subtree: true });
    log("Observer attached to", logEl);
  }
  function findMyUsername() {
    const selectors = [
      USERNAME_SELECTOR,
      "[data-current-user]",
      ".profile-username",
      ".navbar-username"
    ];
    for (const sel of selectors) {
      const text = document.querySelector(sel)?.textContent?.trim();
      if (text) return text;
    }
    return "";
  }
  function findPlayerNames() {
    return Array.from(document.querySelectorAll(PLAYER_NAME_SELECTOR)).map((el) => el.textContent?.trim() ?? "").filter(Boolean);
  }
  function startWatcher(onMyTurn) {
    let initialized = false;
    const interval = setInterval(() => {
      if (initialized) {
        clearInterval(interval);
        return;
      }
      const logEl = document.querySelector(GAME_LOG_SELECTOR);
      if (!logEl) {
        log("Game log not found yet, retrying...");
        return;
      }
      const myUsername = findMyUsername();
      if (!myUsername) {
        log("Username not found yet, retrying... (check USERNAME_SELECTOR)");
        return;
      }
      const playerNames = findPlayerNames();
      if (playerNames.length < 2) {
        log("Not enough players found yet, retrying... (check PLAYER_NAME_SELECTOR)");
        return;
      }
      state.initPlayers(playerNames, myUsername);
      attachObserver(logEl, myUsername, onMyTurn);
      initialized = true;
      console.log(`[CWP] Watcher initialized. me="${myUsername}", players=[${playerNames.join(", ")}]`);
      if (isDebug()) {
        log("Verify selectors:");
        log("  GAME_LOG_SELECTOR   \u2192", document.querySelector(GAME_LOG_SELECTOR));
        log("  USERNAME_SELECTOR   \u2192", document.querySelector(USERNAME_SELECTOR));
        log("  PLAYER_NAME_SELECTOR\u2192", document.querySelectorAll(PLAYER_NAME_SELECTOR));
      }
    }, 500);
  }

  // src/content/bridge.ts
  function triggerCompute(snapshot) {
    const msg = { type: "COMPUTE_WIN_PROB", state: snapshot };
    chrome.runtime.sendMessage(msg, (result) => {
      if (chrome.runtime.lastError) {
        console.warn("[CWP] Service worker error:", chrome.runtime.lastError.message);
        return;
      }
      updatePanel(result);
    });
  }

  // src/content/index.ts
  var script = document.createElement("script");
  script.src = chrome.runtime.getURL("dist/injected.js");
  (document.head ?? document.documentElement).appendChild(script);
  initPanel();
  startWatcher(triggerCompute);
})();
