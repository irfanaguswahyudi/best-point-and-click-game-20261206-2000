// main.js — boot + game loop + input wiring + window.__game test hook.
// One job: own the frame. All rules live in world.js, all paint in render.js.
import { CFG } from "./config.js";
import { createGameState, hasItem, tickTimer, puzzlesSolved } from "./state.js";
import { SCENES, ITEMS, hotspotById, resolveInteraction, hintFor } from "./world.js";
import { createDialogue, startDialogue, advanceDialogue, talkToPip, talkToMara } from "./dialogue.js";
import { render, endingButtonRect } from "./render.js";
import { attachInput, hotspotAt, inventorySlotAt, cycleFocus, eventToCanvas } from "./input.js";
import { AudioSynth } from "./audio.js";
import { applyShot } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

let state = createGameState();
let dlg = createDialogue(state);
const audio = new AudioSynth();

const game = {
  state,
  dlg,
  audio,
  mouse: { x: -1, y: -1 },
  hover: null,
  focusedId: null,
  time: 0,
};

// ------------------------------------------------------------------ actions
function gotoScene(id) {
  const scene = SCENES[id];
  if (!scene) return;
  state.scene = id;
  state.wren.x = scene.wrenStart;
  state.wren.tx = scene.wrenStart;
  state.wren.y = scene.ground;
  state.wren.walking = false;
  state.pendingAction = null;
  state.selectedItem = null;
  game.focusedId = null;
  game.moveMarker = null;
  audio.play("motif");
  audio.setScene(id, state.flags);
}

function showBark(bark) {
  dlg.current = { id: "bark", who: bark.who, text: bark.text };
  dlg.active = true;
  dlg.queue = [];
  state.log.push({ who: bark.who, text: bark.text });
}

function advanceOrCloseDialogue() {
  if (dlg.queue.length) {
    advanceDialogue(dlg);
  } else if (dlg.current) {
    dlg.current = null;
    dlg.active = false;
  }
}

// Run the interaction for a hotspot AFTER Wren arrives (or instantly on run).
function runInteraction(hotspotId, itemId) {
  const res = resolveInteraction(state, hotspotId, itemId);
  if (res.sound) audio.play(res.sound);
  state.selectedItem = null;
  if (res.lines === "__PIP__") {
    talkToPip(dlg);
    audio.play("talk");
  } else if (res.lines === "__MARA__") {
    talkToMara(dlg);
    audio.play("talk");
  } else if (res.lines && res.lines.length) {
    startDialogue(dlg, res.lines);
  } else if (res.bark) {
    showBark(res.bark);
  }
  if (res.goto) gotoScene(res.goto);
  // The soundscape follows the room — and the hum once the crank is oiled.
  audio.setScene(state.scene, state.flags);
}

// Walk to x, then run the pending action on arrival.
function walkTo(x, action) {
  const scene = SCENES[state.scene];
  state.wren.tx = Math.max(60, Math.min(1240, x));
  state.wren.face = state.wren.tx >= state.wren.x ? 1 : -1;
  state.wren.walking = true;
  // Gold ring shows where Wren is headed (see render.js drawMoveMarker).
  game.moveMarker = { x: state.wren.tx, until: game.time + 0.9 };
  state.pendingAction = action || null;
}

function interactWith(hotspot, itemId) {
  // Instant when no walk is needed: examining is looking from afar, so it
  // never waits for Wren — and any other kind runs at once when Wren is
  // already standing within 40px of the hotspot. Anything further away
  // still walks first, with the action pending on arrival.
  if (hotspot.kind === "examine" || Math.abs(state.wren.x - hotspot.wrenX) <= 40) {
    state.pendingAction = null;
    state.wren.walking = false;
    state.wren.tx = state.wren.x;
    runInteraction(hotspot.id, itemId || null);
    return;
  }
  walkTo(hotspot.wrenX, { hotspotId: hotspot.id, itemId: itemId || null });
}

function restart() {
  const params = new URLSearchParams(location.search);
  state = createGameState();
  dlg = createDialogue(state);
  game.state = state;
  game.dlg = dlg;
  game.focusedId = null;
  game.hover = null;
  const shot = params.get("shot");
  if (shot) applyShot(game, shot, Number(params.get("seed") || 7));
}

// ------------------------------------------------------------------ input
function handlePointClick(x, y) {
  audio.ensure();
  if (state.ending) {
    const b = endingButtonRect();
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) restart();
    return;
  }
  if (state.paused) {
    state.paused = false;
    return;
  }
  if (state.showLog) {
    state.showLog = false;
    return;
  }
  // Dialogue on screen: any click advances it (classic P&C behaviour).
  if (dlg.active) {
    advanceOrCloseDialogue();
    return;
  }
  // Inventory slots. Click once to arm, click the armed item to read it.
  const slot = inventorySlotAt(x, y, state.inventory.length);
  if (slot >= 0) {
    const it = state.inventory[slot];
    if (state.selectedItem === it.id) {
      state.selectedItem = null;
      showBark({ who: "Wren", text: ITEMS[it.id].desc });
    } else {
      state.selectedItem = it.id;
    }
    audio.play("click");
    return;
  }
  // Hotspot?
  const scene = SCENES[state.scene];
  const h = hotspotAt(scene.hotspots, x, y);
  if (h) {
    interactWith(h, state.selectedItem);
    audio.play("click");
    return;
  }
  // Empty ground: just walk there.
  walkTo(x, null);
}

function handleDoubleClick(x, y) {
  audio.ensure();
  if (dlg.active || state.ending || state.paused) return;
  const scene = SCENES[state.scene];
  const h = hotspotAt(scene.hotspots, x, y);
  if (h) {
    // Run: teleport to the hotspot, then interact at once.
    state.wren.x = h.wrenX;
    state.wren.tx = h.wrenX;
    state.wren.walking = false;
    runInteraction(h.id, state.selectedItem);
    return;
  }
  state.wren.x = Math.max(60, Math.min(1240, x));
  state.wren.tx = state.wren.x;
  state.wren.walking = false;
}

function handleKey(key) {
  audio.ensure();
  const scene = SCENES[state.scene];
  if (key === "Escape") {
    if (state.showLog) state.showLog = false;
    else state.paused = !state.paused;
    return;
  }
  if (state.paused) {
    if (key === "r" || key === "R") restart();
    return;
  }
  if (key === "m" || key === "M") {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    return;
  }
  if (key === "l" || key === "L") {
    state.showLog = !state.showLog;
    return;
  }
  if (state.showLog) return;
  if (key === "h" || key === "H") {
    state.hint = hintFor(state);
    state.hintUntil = game.time + 6;
    // Hints escalate: each press deepens the hint, up to stage 3.
    state.hintStage = Math.min(3, state.hintStage + 1);
    return;
  }
  if (key === "Tab") {
    const next = cycleFocus(scene.hotspots, game.focusedId, 1);
    game.focusedId = next ? next.id : null;
    return;
  }
  if (key === "Enter" || key === " ") {
    if (dlg.active) {
      advanceOrCloseDialogue();
      return;
    }
    const id = game.focusedId || (scene.hotspots[0] && scene.hotspots[0].id);
    const h = id && hotspotById(state.scene, id);
    if (h) interactWith(h, state.selectedItem);
    return;
  }
  if (/^[1-6]$/.test(key)) {
    const idx = Number(key) - 1;
    if (state.inventory[idx]) {
      const id = state.inventory[idx].id;
      state.selectedItem = state.selectedItem === id ? null : id;
      audio.play("click");
    }
    return;
  }
}

attachInput(canvas, {
  onMove(x, y) {
    game.mouse.x = x;
    game.mouse.y = y;
    const scene = SCENES[state.scene];
    game.hover = state.ending || state.paused ? null : hotspotAt(scene.hotspots, x, y);
  },
  onClick: handlePointClick,
  onDoubleClick: handleDoubleClick,
  onKey: handleKey,
});

canvas.style.cursor = "none";

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  tickTimer(state, dt);
  // The storm timer has a consequence: at 0:00 a red flare goes up, once.
  if (state.timeLeft === 0 && !state.flareSeen && !state.ending) {
    state.flareSeen = true;
    showBark({ who: "Narrator", text: "A red flare arcs over the rocks — the ship is out of time!" });
    audio.play("bell");
  }
  // A solved puzzle resets the hint ladder to stage 1.
  const solved = puzzlesSolved(state);
  if (solved > state.hintSolvedCount) {
    state.hintSolvedCount = solved;
    state.hintStage = 1;
  }
  if (state.hint && game.time > state.hintUntil) state.hint = "";
  // Walking.
  if (state.wren.walking) {
    const dx = state.wren.tx - state.wren.x;
    const step = CFG.WALK_SPEED * dt;
    if (Math.abs(dx) <= step) {
      state.wren.x = state.wren.tx;
      state.wren.walking = false;
      const action = state.pendingAction;
      state.pendingAction = null;
      if (action) runInteraction(action.hotspotId, action.itemId);
    } else {
      state.wren.x += Math.sign(dx) * step;
    }
  }
  // Ending screen appears once the lever dialogue has played out.
  if (state.flags.leverPulled && !state.ending && !dlg.active) {
    state.ending = true;
    audio.play("bell");
  }
  render(ctx, game);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ boot
(function boot() {
  const params = new URLSearchParams(location.search);
  const shot = params.get("shot");
  const seed = Number(params.get("seed") || 7);
  if (shot) applyShot(game, shot, seed);
  audio.setScene(state.scene, state.flags);
  requestAnimationFrame(frame);
})();

// ------------------------------------------------------------------ test hook
// Exact shape the headless play-test expects. Every method below calls the
// SAME code path as a real mouse/keyboard event — no state shortcuts.
// (Reads game.state / game.dlg so it stays correct across restarts.)
window.__game = {
  get state() { return game.state; },
  sceneId() {
    return game.state.scene;
  },
  hotspots() {
    return SCENES[game.state.scene].hotspots.map((h) => ({
      id: h.id,
      label: h.label,
      kind: h.kind,
      x: h.x,
      y: h.y,
      w: h.w,
      h: h.h,
    }));
  },
  clickHotspot(id) {
    const h = hotspotById(game.state.scene, id);
    if (!h) return false;
    handlePointClick(h.x + h.w / 2, h.y + h.h / 2);
    return true;
  },
  useItemOn(itemId, hotspotId) {
    if (!hasItem(game.state, itemId)) return false;
    const h = hotspotById(game.state.scene, hotspotId);
    if (!h) return false;
    game.state.selectedItem = itemId;
    handlePointClick(h.x + h.w / 2, h.y + h.h / 2);
    return true;
  },
  pressKey(key) {
    handleKey(key);
    return true;
  },
  dialogue() {
    const c = game.dlg.current;
    return c ? { speaker: c.who, text: c.text } : null;
  },
  inventory() {
    return game.state.inventory.map((it) => ({ id: it.id, name: it.name, count: it.count }));
  },
  flags() {
    return { ...game.state.flags };
  },
  version: "lantern-1",
};
