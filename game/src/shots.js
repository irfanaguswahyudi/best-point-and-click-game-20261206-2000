// shots.js — deterministic states for ?shot=cover|study|lamp|ending&seed=7.
// One job: put the game in an exact, screenshot-ready state. Seed is cosmetic
// only (stars/rain); it never changes puzzles, flags or dialogue.
import { createGameState, addItem } from "./state.js";
import { SCENES } from "./world.js";
import { startDialogue } from "./dialogue.js";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function baseState(shot, seed) {
  const state = createGameState();
  state.seed = seed;
  return state;
}

export function applyShot(game, shot, seed = 7) {
  const { state, dlg } = game;
  const fresh = baseState(shot, seed);
  Object.assign(state, fresh);
  dlg.queue = [];
  dlg.current = null;
  dlg.active = false;

  if (shot === "cover") {
    // Shore, Wren mid-path, Pip's opening line on screen, key + oil in hand.
    state.scene = "shore";
    state.wren.x = 560;
    state.wren.tx = 560;
    state.timeLeft = 581; // 09:41 on the storm timer
    startDialogue(dlg, ["d01"]);
  } else if (shot === "study") {
    // Study: lamp lit, logbook read, tea served — Mara remembers.
    state.scene = "study";
    state.wren.x = 500;
    state.wren.tx = 500;
    state.timeLeft = 420;
    state.flags.drawerOpen = true;
    state.flags.lampLit = true;
    state.flags.logbookRead = true;
    state.flags.teaServed = true;
    addItem(state, "matches", "Matches");
    startDialogue(dlg, ["d14"]);
  } else if (shot === "lamp") {
    // Lamp room: crank on notch 3, reservoir full, wick lit — lever ready.
    state.scene = "lamp";
    state.wren.x = 740;
    state.wren.tx = 740;
    state.timeLeft = 180;
    state.flags.drawerOpen = true;
    state.flags.lampLit = true;
    state.flags.logbookRead = true;
    state.flags.crankOiled = true;
    state.flags.crankNotch = 3;
    state.flags.reservoirFilled = true;
    state.flags.wickLit = true;
    state.flags.buoyCounted = true;
    addItem(state, "matches", "Matches");
    startDialogue(dlg, ["d41"]);
  } else if (shot === "ending") {
    // Ending screen with stats.
    state.scene = "lamp";
    state.wren.x = 1120;
    state.wren.tx = 1120;
    state.timeLeft = 0;
    state.shipWaiting = true;
    state.flags.drawerOpen = true;
    state.flags.lampLit = true;
    state.flags.logbookRead = true;
    state.flags.teaServed = true;
    state.flags.crankOiled = true;
    state.flags.crankNotch = 3;
    state.flags.reservoirFilled = true;
    state.flags.wickLit = true;
    state.flags.leverPulled = true;
    state.flags.doorOpen = true;
    state.flags.doorOiled = true;
    addItem(state, "matches", "Matches");
    state.dialoguesFound = ["d01", "d02", "d07", "d08", "d13", "d14", "d15", "d21", "d22", "d23", "d24", "d25", "d26", "d29", "d30", "d31", "d32", "d33", "d34", "d35", "d36", "d37", "d38", "d39", "d40", "d41", "d42", "d43", "d44", "d45"];
    state.playSeconds = 487;
    state.ending = true;
  } else {
    return false;
  }
  // Put Wren on the right ground line for the scene.
  const scene = SCENES[state.scene];
  state.wren.y = scene.ground;
  return true;
}
