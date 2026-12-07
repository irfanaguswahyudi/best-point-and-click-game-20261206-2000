// state.js — game state: scene, inventory, flags, objectives, timer.
// One job: hold the truth about a playthrough. No rendering, no DOM.
import { CFG } from "./config.js";

export function createGameState() {
  return {
    scene: "shore",
    wren: { x: 560, y: CFG.GROUND_SHORE, tx: 560, walking: false, face: 1 },
    pendingAction: null, // { hotspotId, itemId } run when Wren arrives
    inventory: [
      { id: "brass-key", name: "Brass Key", count: 1 },
      { id: "oil-can", name: "Oil Can", count: 1 },
    ],
    selectedItem: null, // id of inventory item armed for use
    flags: {
      doorOiled: false,
      doorOpen: false,
      drawerOpen: false,
      lampLit: false,
      logbookRead: false,
      teaServed: false,
      crankOiled: false,
      crankNotch: 0, // 0..3
      reservoirFilled: false,
      wickLit: false,
      leverPulled: false,
      buoyCounted: false,
      metPip: false,
      metMara: false,
      pipTalks: 0,
    },
    timeLeft: CFG.STORM_SECONDS, // seconds
    shipWaiting: false,
    flareSeen: false,
    ending: false,
    paused: false,
    showLog: false,
    muted: false,
    hint: "",
    hintUntil: 0,
    hintStage: 1, // 1..3 — climbs with every H press, resets on a solved puzzle
    hintSolvedCount: 0,
    dialoguesFound: [], // line ids the player has seen
    log: [], // {who, text} dialogue history
    startedAt: Date.now(),
    playSeconds: 0,
  };
}

export function hasItem(state, id) {
  return state.inventory.some((it) => it.id === id && it.count > 0);
}

export function addItem(state, id, name) {
  const it = state.inventory.find((i) => i.id === id);
  if (it) it.count += 1;
  else state.inventory.push({ id, name, count: 1 });
}

export function removeItem(state, id) {
  const it = state.inventory.find((i) => i.id === id);
  if (it) it.count = Math.max(0, it.count - 1);
  if (it && it.count === 0) state.inventory = state.inventory.filter((i) => i.count > 0);
}

export function setFlag(state, key, value = true) {
  state.flags[key] = value;
}

export function getFlag(state, key) {
  return state.flags[key];
}

// The six story puzzles, in the order the story teaches them.
export function puzzleStates(state) {
  const f = state.flags;
  return [
    { id: "door", label: "Oil the salt-jammed door", done: f.doorOpen },
    { id: "drawer", label: "Find matches in the drawer", done: f.drawerOpen },
    { id: "lamp", label: "Light the lamp, read the logbook", done: f.logbookRead },
    { id: "tea", label: "Brew tea for Mara (optional)", done: f.teaServed },
    { id: "crank", label: "Oil the crank, set notch 3", done: f.crankOiled && f.crankNotch === 3 },
    { id: "lever", label: "Light the great lamp", done: f.leverPulled },
  ];
}

export function puzzlesSolved(state) {
  return puzzleStates(state).filter((p) => p.done).length;
}

// The three checklist objectives shown in the HUD.
export function objectives(state) {
  const f = state.flags;
  return [
    { label: "Open the lighthouse door", done: f.doorOpen },
    { label: "Read the logbook's lens code", done: f.logbookRead },
    { label: "Light the great lamp", done: f.leverPulled },
  ];
}

export function leverReady(state) {
  const f = state.flags;
  return f.reservoirFilled && f.wickLit && f.crankNotch === 3;
}

export function tickTimer(state, dt) {
  if (state.ending || state.paused) return;
  state.playSeconds += dt;
  if (state.timeLeft > 0) {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.timeLeft === 0) state.shipWaiting = true;
  }
}

export function timerText(state) {
  if (state.ending) return "THE LIGHT IS LIT";
  if (state.shipWaiting) return "SIGNALLED — GUIDE HER HOME";
  const s = Math.ceil(state.timeLeft);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `SHIP IN ${mm}:${ss}`;
}
