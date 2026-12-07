// world.js — the world: scenes, hotspots, items, ALL dialogue text (53 lines),
// the logbook, hints, and the pure puzzle rules (resolveInteraction).
// One job: know what exists and what happens when the player uses it.
// No rendering, no DOM — sim-test drives the whole game through this file.
import { hasItem, addItem, setFlag, leverReady } from "./state.js";

export const ITEMS = {
  "brass-key": { id: "brass-key", name: "Brass Key", desc: "Mara's key. Heavy, warm, smells of salt." },
  "oil-can": { id: "oil-can", name: "Oil Can", desc: "Lamp oil. Good for locks, cranks and reservoirs." },
  matches: { id: "matches", name: "Matches", desc: "Dry matches, from Mara's drawer." },
};

// Hotspot rects are canvas coords (1280x720). wrenX = where Wren walks to.
// kind: examine | talk | take | use | machine  (drives the cursor icon)
export const SCENES = {
  shore: {
    id: "shore",
    title: "THE SHORE",
    chapter: "CHAPTER 1 — THE STORM",
    ground: 512,
    wrenStart: 560,
    hotspots: [
      { id: "door", label: "LIGHTHOUSE DOOR", kind: "use", x: 985, y: 190, w: 120, h: 250, wrenX: 950 },
      { id: "lighthouse", label: "LIGHTHOUSE", kind: "examine", x: 960, y: 40, w: 170, h: 160, wrenX: 930 },
      { id: "pip", label: "PIP THE GULL", kind: "talk", x: 620, y: 290, w: 100, h: 100, wrenX: 640 },
      { id: "signpost", label: "SIGNPOST", kind: "examine", x: 820, y: 380, w: 90, h: 120, wrenX: 820 },
      { id: "rowboat", label: "ROWBOAT", kind: "examine", x: 300, y: 440, w: 210, h: 70, wrenX: 400 },
      { id: "tide-pool", label: "TIDE POOL", kind: "examine", x: 110, y: 430, w: 170, h: 80, wrenX: 190 },
    ],
  },
  study: {
    id: "study",
    title: "THE KEEPER'S STUDY",
    chapter: "CHAPTER 2 — THE KEEPER",
    ground: 500,
    wrenStart: 200,
    hotspots: [
      { id: "mara", label: "MARA", kind: "talk", x: 950, y: 190, w: 140, h: 210, wrenX: 880 },
      { id: "desk-lamp", label: "DESK LAMP", kind: "use", x: 300, y: 210, w: 120, h: 120, wrenX: 360 },
      { id: "logbook", label: "LOGBOOK", kind: "examine", x: 440, y: 300, w: 140, h: 80, wrenX: 500 },
      { id: "drawer", label: "DRAWER", kind: "use", x: 580, y: 370, w: 120, h: 90, wrenX: 620 },
      { id: "portrait", label: "PORTRAIT", kind: "examine", x: 130, y: 130, w: 120, h: 150, wrenX: 190 },
      { id: "kettle", label: "KETTLE", kind: "use", x: 760, y: 300, w: 110, h: 110, wrenX: 800 },
      { id: "stairs-up", label: "STAIRS TO LAMP ROOM", kind: "use", x: 1140, y: 280, w: 100, h: 200, wrenX: 1150 },
      { id: "door-out", label: "DOOR TO THE SHORE", kind: "use", x: 20, y: 280, w: 90, h: 200, wrenX: 90 },
    ],
  },
  lamp: {
    id: "lamp",
    title: "THE LAMP ROOM",
    chapter: "CHAPTER 3 — THE GREAT LENS",
    ground: 500,
    wrenStart: 180,
    hotspots: [
      { id: "crank", label: "CRANK", kind: "machine", x: 230, y: 300, w: 140, h: 160, wrenX: 300 },
      { id: "reservoir", label: "OIL RESERVOIR", kind: "use", x: 470, y: 380, w: 140, h: 100, wrenX: 540 },
      { id: "wick", label: "WICK", kind: "use", x: 690, y: 190, w: 130, h: 130, wrenX: 740 },
      { id: "storm-window", label: "STORM WINDOW", kind: "examine", x: 940, y: 140, w: 190, h: 170, wrenX: 1000 },
      { id: "lever", label: "GREAT LEVER", kind: "machine", x: 1150, y: 290, w: 90, h: 190, wrenX: 1120 },
      { id: "stairs-down", label: "STAIRS DOWN", kind: "use", x: 60, y: 400, w: 110, h: 110, wrenX: 120 },
    ],
  },
};

export function hotspotById(sceneId, hotspotId) {
  return SCENES[sceneId].hotspots.find((h) => h.id === hotspotId) || null;
}

export function allHotspots() {
  return Object.values(SCENES).flatMap((s) => s.hotspots.map((h) => ({ ...h, scene: s.id })));
}

// ---------------------------------------------------------------------------
// DIALOGUE — exactly 53 lines. ids d01..d53. `who`: Wren | Mara | Pip | Narrator
// ---------------------------------------------------------------------------
export const DIALOGUE = {
  d01: { who: "Pip", text: "The light's out, kid. Ship's coming. Mara's up top and the door's stuck again." },
  d02: { who: "Pip", text: "Salt eats that lock every winter. Oil it, or you'll be out here till spring." },
  d03: { who: "Pip", text: "That rowboat's been upside down since the storm of '98. Leave it." },
  d04: { who: "Pip", text: "Hurry, kid. The ship's lights are already past the red buoy." },
  d05: { who: "Pip", text: "Ha! The door! Go on, kid — Mara's up the stairs." },
  d06: { who: "Pip", text: "The tide pool's just for looking. Pretty, though. Like a tiny sea in a bowl." },
  d07: { who: "Wren", text: "Locked solid. Salt's crusted the whole lock white." },
  d08: { who: "Wren", text: "The oil seeps in... the lock turns! The door's open." },
  d09: { who: "Wren", text: "A tide pool, full of tiny crabs. They don't look worried. I wish I wasn't." },
  d10: { who: "Wren", text: "The rowboat's upside down and full of rain. No use tonight." },
  d11: { who: "Wren", text: "KEEPER'S COTTAGE — 1 MIN. LAMP ROOM — 148 STEPS. Someone scratched 'good luck' under it." },
  d12: { who: "Wren", text: "The lighthouse. Tall, white, dark. It should be burning." },
  d13: { who: "Mara", text: "Wren. You're late — and my leg's no good on those stairs tonight. The lamp's been out an hour and there's a ship out there." },
  d14: { who: "Mara", text: "You read my logbook. Good. Then you know the lens answers the buoy." },
  d15: { who: "Mara", text: "Tea. You remembered. Your mother made it the same way." },
  d16: { who: "Mara", text: "You oiled the crank? It hasn't turned smooth since '98." },
  d17: { who: "Mara", text: "Tea and homework? You're a proper keeper tonight. Watch the buoy, Wren — count it, don't guess it." },
  d18: { who: "Mara", text: "There. Light. Now read the logbook before you go up." },
  d19: { who: "Mara", text: "The lens code is in the logbook. Light the lamp first — it's too dark to read." },
  d20: { who: "Mara", text: "Up you go. Don't rush the crank — the lens is waiting." },
  d21: { who: "Wren", text: "The desk lamp's dead. I need matches." },
  d22: { who: "Wren", text: "Warm light. The whole room smells of paper and rain." },
  d23: { who: "Wren", text: "The drawer sticks. Your brass key should fit — it's Mara's key." },
  d24: { who: "Wren", text: "Matches! Dry ones, thank goodness." },
  d25: { who: "Wren", text: "Too dark to read a word. The logbook needs light." },
  d26: { who: "Wren", text: "'The lens answers the RED buoy — not the white harbour light. Count its light, then turn the crank to match — no more, no less.'" },
  d27: { who: "Wren", text: "Mara, young, standing by this very lamp. She looks... proud." },
  d28: { who: "Wren", text: "The kettle's warm. Mara takes her tea with two sugars. Always two." },
  d29: { who: "Wren", text: "Tea, two sugars, just how Mara likes it. She'll be pleased." },
  d30: { who: "Wren", text: "The crank won't budge. It's rusted stiff — needs oil." },
  d31: { who: "Wren", text: "Oiled and smooth. Now I can turn it to the right notch." },
  d32: { who: "Wren", text: "Notch one. The lens groans." },
  d33: { who: "Wren", text: "Notch two. The lens turns, but the light falls short of the water." },
  d34: { who: "Wren", text: "Notch three — the lens turns smooth and holds. The buoy's answer." },
  d35: { who: "Wren", text: "The reservoir's bone dry. The oil can should fill it." },
  d36: { who: "Wren", text: "Full. The oil glints like dark honey." },
  d37: { who: "Wren", text: "The wick's damp and dark. It needs oil in the reservoir first." },
  d38: { who: "Wren", text: "The wick catches! A small brave flame." },
  d39: { who: "Wren", text: "The red buoy blinks — one, two, three — then dark. Three blinks. The white harbour light answers twice, steady as a heartbeat. The lens wants the red one." },
  d40: { who: "Wren", text: "Not yet. The lamp needs oil, flame, and the lens set to the buoy's answer — in that order." },
  d41: { who: "Wren", text: "Oil in. Wick lit. Notch three. One pull, and the dark loses." },
  d42: { who: "Wren", text: "The great lever moves! The lens turns — LIGHT!" },
  d43: { who: "Narrator", text: "The light sweeps the sea. The ship turns away from the rocks." },
  d44: { who: "Mara", text: "You did it, Wren. The light is lit." },
  d45: { who: "Pip", text: "Told you the kid could do it. Told you!" },
  d46: { who: "Wren", text: "Same time tomorrow, Mara? ...Maybe with less storm." },
  d47: { who: "Narrator", text: "THE LIGHT IS LIT. The keeper's apprentice keeps the watch." },
  d48: { who: "Wren", text: "That won't work here. Think, Wren — what does the story need?" },
  d49: { who: "Wren", text: "The portrait: Mara, young, standing where the red buoy is now. She set the lens code herself, the winter the big storm took the old lamp." },
  d50: { who: "Mara", text: "Three blinks, you say? Then you were watching. The lens answers the red one — and only the red one." },
  d51: { who: "Wren", text: "The margin note, in Mara's hand: 'Red, not white. I learned that the winter the harbour light lied.'" },
  d52: { who: "Wren", text: "Two lights blink out there — red and white, out of step. Which one answers the lens? The logbook would know." },
  d53: { who: "Mara", text: "The harbour light lied that winter. I trusted it, and the Starling went down with all hands. That's why the lens answers the red one now." },
};

export const DIALOGUE_COUNT = Object.keys(DIALOGUE).length; // 53

export const LOGBOOK_TEXT =
  "Keeper's log, 6 Dec: salt eats the lock every winter — oil it. " +
  "The drawer keeps the matches; the brass key opens it. " +
  "The lens answers the RED buoy — not the white harbour light. Count its light, then turn the crank to match — no more, no less. " +
  "Oil the crank before you force it. Fill the reservoir before the wick. — M.";

// Short one-line barks for wrong / already-done uses (not counted as dialogue lines).
export const BARKS = {
  needOilFirst: { who: "Wren", text: "The key fits, but the lock is salt-jammed. Oil first." },
  needKey: { who: "Wren", text: "Locked. The brass key should open it." },
  alreadyLit: { who: "Wren", text: "It's already burning bright." },
  alreadyOpen: { who: "Wren", text: "Empty now — the matches are in my pocket." },
  needMatches: { who: "Wren", text: "I need matches to light it." },
  needLampFirst: { who: "Wren", text: "Too dark to read. Light the desk lamp first." },
  alreadyRead: { who: "Wren", text: "The lens answers the buoy. Count it, don't guess it." },
  needOilCrank: { who: "Wren", text: "It won't turn. The crank needs oil first." },
  crankWrap: { who: "Wren", text: "The crank clicks back to one." },
  alreadyFilled: { who: "Wren", text: "The reservoir is already full." },
  needOilReservoir: { who: "Wren", text: "The reservoir is empty. Fill it with oil first." },
  needMatchWick: { who: "Wren", text: "The wick is ready. It needs a match." },
  teaDone: { who: "Wren", text: "The kettle's empty now. Mara's already got her tea." },
  leverDone: { who: "Wren", text: "The light is already burning." },
  wrongItem: { who: "Wren", text: "That won't help here." },
};

// Contextual hints (H key). Each situation has 3 stages: notice, connect the
// evidence, then spell out the action. state.hintStage (1..3) picks the stage;
// it climbs with every H press and resets when a puzzle is solved.
export const HINTS = {
  door: [
    "Something's wrong with the door.",
    "Salt and sea air — the lock is jammed, not locked.",
    "Oil frees salt-jammed iron. You carry lamp oil.",
  ],
  logbookDark: [
    "Too dark to read a word in here.",
    "The logbook needs light — and the desk lamp is dead.",
    "Light the desk lamp with matches from the drawer.",
  ],
  crank: [
    "The crank is stiff — it wants something before it turns.",
    "Salt and rust bind old iron. The logbook says to oil it first.",
    "Oil the crank, then count the buoy's blinks — the lens answers the buoy.",
  ],
  lever: [
    "The lever won't move yet — something's missing.",
    "Oil, flame and the right notch — check each one in turn.",
    "Reservoir full, wick lit, crank on the buoy's count. Then pull.",
  ],
};

function stagedHint(state, key) {
  const stages = HINTS[key];
  const stage = Math.max(1, Math.min(3, state.hintStage || 1));
  return `Hint: ${stages[stage - 1]}`;
}

export function hintFor(state) {
  const f = state.flags;
  if (state.scene === "shore" && !f.doorOpen)
    return stagedHint(state, "door");
  if (state.scene === "study" && !f.drawerOpen)
    return "Hint: the drawer is stuck — the Brass Key opens it.";
  if (state.scene === "study" && !f.lampLit)
    return stagedHint(state, "logbookDark");
  if (state.scene === "study" && !f.logbookRead)
    return "Hint: read the Logbook once the lamp is lit — it holds the lens code.";
  if (state.scene === "lamp" && (!f.crankOiled || f.crankNotch < 3))
    return stagedHint(state, "crank");
  if (state.scene === "lamp" && !f.reservoirFilled)
    return "Hint: fill the Oil Reservoir with the Oil Can.";
  if (state.scene === "lamp" && !f.wickLit)
    return "Hint: light the Wick with Matches — only after the reservoir is full.";
  if (state.scene === "lamp" && !f.leverPulled)
    return stagedHint(state, "lever");
  return "Hint: talk to Pip and Mara — they remember what you did.";
}

// ---------------------------------------------------------------------------
// Puzzle rules. resolveInteraction(state, hotspotId, itemId|null) applies the
// effects and returns { lines: [dialogue ids], goto: sceneId|null, sound }.
// Called AFTER Wren walks to the hotspot — never teleports state directly.
// ---------------------------------------------------------------------------
export function resolveInteraction(state, hotspotId, itemId) {
  const f = state.flags;
  const noItem = !itemId;
  const use = (id) => itemId === id;

  // You can only use what you actually carry.
  if (itemId && !hasItem(state, itemId)) {
    return { lines: [], goto: null, sound: null, bark: BARKS.wrongItem };
  }

  switch (hotspotId) {
    case "door": {
      if (use("oil-can") && !f.doorOiled) {
        setFlag(state, "doorOiled"); setFlag(state, "doorOpen");
        return { lines: ["d08"], goto: null, sound: "unlock" };
      }
      if (use("oil-can")) return { lines: [], goto: "study", sound: "click", bark: null };
      if (f.doorOpen) return { lines: [], goto: "study", sound: "click" };
      if (use("brass-key")) return { lines: [], goto: null, sound: "click", bark: BARKS.needOilFirst };
      return { lines: ["d07"], goto: null, sound: "click" };
    }
    case "lighthouse": return { lines: ["d12"], goto: null, sound: null };
    case "tide-pool": return { lines: ["d09"], goto: null, sound: null };
    case "rowboat": return { lines: ["d10"], goto: null, sound: null };
    case "signpost": return { lines: ["d11"], goto: null, sound: null };
    case "pip": {
      // Talk: dialogue engine picks the lines (see dialogue.js pickPip).
      return { lines: "__PIP__", goto: null, sound: "talk" };
    }
    case "mara": {
      return { lines: "__MARA__", goto: null, sound: "talk" };
    }
    case "desk-lamp": {
      if (use("matches") && !f.lampLit) {
        setFlag(state, "lampLit");
        return { lines: ["d22"], goto: null, sound: "chime" };
      }
      if (f.lampLit) return { lines: ["d22"], goto: null, sound: null };
      if (noItem) return { lines: ["d21"], goto: null, sound: null };
      return { lines: [], goto: null, sound: "click", bark: BARKS.needMatches };
    }
    case "logbook": {
      if (!f.lampLit) return { lines: ["d25"], goto: null, sound: null };
      if (!f.logbookRead) {
        setFlag(state, "logbookRead");
        return { lines: ["d26"], goto: null, sound: "chime" };
      }
      // Re-reading after counting the buoy: the margin note, in Mara's hand.
      // Once only — after that it is just the old already-read bark.
      if (f.buoyCounted && !state.dialoguesFound.includes("d51")) {
        return { lines: ["d51"], goto: null, sound: "chime" };
      }
      return { lines: [], goto: null, sound: null, bark: BARKS.alreadyRead };
    }
    case "drawer": {
      if (use("brass-key") && !f.drawerOpen) {
        setFlag(state, "drawerOpen");
        addItem(state, "matches", "Matches");
        return { lines: ["d24"], goto: null, sound: "unlock" };
      }
      if (f.drawerOpen) return { lines: [], goto: null, sound: null, bark: BARKS.alreadyOpen };
      if (noItem) return { lines: ["d23"], goto: null, sound: null };
      if (use("oil-can")) return { lines: [], goto: null, sound: "click", bark: BARKS.needKey };
      return { lines: [], goto: null, sound: "click", bark: BARKS.needKey };
    }
    case "portrait": return { lines: [f.logbookRead ? "d49" : "d27"], goto: null, sound: null };
    case "kettle": {
      if (!f.teaServed) {
        setFlag(state, "teaServed");
        return { lines: ["d29", "d15"], goto: null, sound: "chime" };
      }
      return { lines: [], goto: null, sound: null, bark: BARKS.teaDone };
    }
    case "stairs-up": return { lines: [], goto: "lamp", sound: "click" };
    case "door-out": return { lines: [], goto: "shore", sound: "click" };
    case "stairs-down": return { lines: [], goto: "study", sound: "click" };
    case "crank": {
      if (use("oil-can") && !f.crankOiled) {
        setFlag(state, "crankOiled");
        return { lines: ["d31"], goto: null, sound: "unlock" };
      }
      if (!f.crankOiled) return { lines: ["d30"], goto: null, sound: null };
      if (noItem) {
        // Cyclic: 1 → 2 → 3 → 1. The count comes from the buoy, not the crank.
        const prev = f.crankNotch;
        const n = prev >= 3 ? 1 : prev + 1;
        setFlag(state, "crankNotch", n);
        if (n === 1 && prev === 3) {
          return { lines: [], goto: null, sound: "ratchet", bark: BARKS.crankWrap };
        }
        return { lines: [n === 1 ? "d32" : n === 2 ? "d33" : "d34"], goto: null, sound: "ratchet" };
      }
      return { lines: [], goto: null, sound: "click", bark: BARKS.needOilCrank };
    }
    case "reservoir": {
      if (use("oil-can") && !f.reservoirFilled) {
        setFlag(state, "reservoirFilled");
        return { lines: ["d36"], goto: null, sound: "chime" };
      }
      if (f.reservoirFilled) return { lines: ["d36"], goto: null, sound: null };
      if (noItem) return { lines: ["d35"], goto: null, sound: null };
      return { lines: [], goto: null, sound: "click", bark: BARKS.needOilReservoir };
    }
    case "wick": {
      if (use("matches") && f.reservoirFilled && !f.wickLit) {
        setFlag(state, "wickLit");
        return { lines: ["d38"], goto: null, sound: "chime" };
      }
      if (f.wickLit) return { lines: ["d38"], goto: null, sound: null };
      if (!f.reservoirFilled) return { lines: ["d37"], goto: null, sound: null };
      if (noItem) return { lines: [], goto: null, sound: null, bark: BARKS.needMatchWick };
      return { lines: [], goto: null, sound: "click", bark: BARKS.needMatchWick };
    }
    case "storm-window": {
      // Two-step deduction: without the logbook Wren can see two lights
      // blinking out of step but cannot tell which one the lens answers —
      // no count, no number. Only after reading the logbook does the
      // window give the count (d39) and set buoyCounted.
      if (!f.logbookRead) {
        return { lines: ["d52"], goto: null, sound: null };
      }
      setFlag(state, "buoyCounted");
      return { lines: ["d39"], goto: null, sound: null };
    }
    case "lever": {
      if (f.leverPulled) return { lines: [], goto: null, sound: null, bark: BARKS.leverDone };
      if (leverReady(state)) {
        setFlag(state, "leverPulled");
        return { lines: ["d42", "d43", "d44", "d45", "d46", "d47"], goto: null, sound: "bell", ending: true };
      }
      // Refused — and the bark says why, in the player's own terms.
      if (!f.buoyCounted) {
        return { lines: [], goto: null, sound: null, bark: { who: "Wren", text: "The lever won't budge. The lens isn't answering anything yet — watch the buoy." } };
      }
      if (f.crankNotch !== 3) {
        return { lines: [], goto: null, sound: null, bark: { who: "Wren", text: `The lever won't budge. The crank sits on notch ${f.crankNotch} — and the buoy's light doesn't match.` } };
      }
      // Notch is right — name the missing piece, one at a time, in story order.
      if (!f.reservoirFilled) {
        return { lines: [], goto: null, sound: null, bark: { who: "Wren", text: "The reservoir is dry. Fill it with oil first." } };
      }
      if (!f.wickLit) {
        return { lines: [], goto: null, sound: null, bark: { who: "Wren", text: "The wick is cold. It needs a match." } };
      }
      return { lines: ["d40"], goto: null, sound: null };
    }
    default:
      return { lines: ["d48"], goto: null, sound: null };
  }
}

// NPC talk pickers live in dialogue.js; these helpers say which line set fits.
export function pipLineIds(state) {
  const f = state.flags;
  if (!f.metPip) return ["d01", "d02"];
  if (f.doorOpen) return ["d05"];
  return f.pipTalks % 2 === 0 ? ["d04"] : ["d03"];
}

export function maraLineIds(state) {
  const f = state.flags;
  if (!f.metMara) return ["d13"];
  if (f.teaServed && f.logbookRead) return ["d17"];
  // Mara's confession: once Wren has read the margin note (d51), Mara
  // admits why the lens answers the red buoy — the winter the harbour
  // light lied and the Starling went down.
  if (state.dialoguesFound.includes("d51")) return ["d53"];
  if (f.buoyCounted && f.logbookRead) return ["d50"];
  if (f.logbookRead) return ["d14"];
  if (f.teaServed) return ["d15"];
  if (f.crankOiled) return ["d16"];
  if (leverReady(state)) return ["d20"];
  if (f.lampLit) return ["d18"];
  return ["d19"];
}

export { hasItem };
