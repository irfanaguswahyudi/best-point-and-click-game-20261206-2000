// sim-test.mjs — Node logic tests for THE LANTERN KEEPER'S LAST LIGHT.
// Drives the real puzzle rules in game/src/world.js from a fresh state.
// Run from the package dir:  node sim-test.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { createGameState, hasItem, puzzlesSolved, objectives, leverReady, timerText } from "./game/src/state.js";
import {
  SCENES, DIALOGUE, DIALOGUE_COUNT, LOGBOOK_TEXT, BARKS, HINTS, allHotspots,
  resolveInteraction, pipLineIds, maraLineIds, hintFor,
} from "./game/src/world.js";
import { endingClosingLine, endingReplayLine } from "./game/src/render.js";
import { createDialogue, startDialogue, advanceDialogue, talkToPip, talkToMara } from "./game/src/dialogue.js";
import { applyShot } from "./game/src/shots.js";

const PKG = dirname(fileURLToPath(import.meta.url));
let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; console.log(`  FAIL ${name}`); }
}
function eq(a, b, name) { ok(a === b, `${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`); }

// Fresh game (state + dialogue engine) like main.js builds it.
function freshGame() {
  const state = createGameState();
  return { state, dlg: createDialogue(state) };
}
// Resolve an interaction the way main.js does after Wren arrives.
function interact(game, hotspotId, itemId = null) {
  const res = resolveInteraction(game.state, hotspotId, itemId);
  if (res.lines === "__PIP__") talkToPip(game.dlg);
  else if (res.lines === "__MARA__") talkToMara(game.dlg);
  else if (res.lines && res.lines.length) startDialogue(game.dlg, res.lines);
  else if (res.bark) game.dlg.current = { id: "bark", who: res.bark.who, text: res.bark.text };
  if (res.goto) {
    game.state.scene = res.goto;
    game.state.wren.x = SCENES[res.goto].wrenStart;
  }
  return res;
}
function advanceAll(game) {
  while (game.dlg.queue.length) advanceDialogue(game.dlg);
  game.dlg.current = null;
  game.dlg.active = false;
}

console.log("== 1. initial state ==");
{
  const g = freshGame();
  eq(g.state.scene, "shore", "starts on the shore");
  ok(hasItem(g.state, "brass-key"), "starts with Brass Key");
  ok(hasItem(g.state, "oil-can"), "starts with Oil Can");
  eq(g.state.inventory.length, 2, "inventory has exactly 2 items at start");
  eq(g.state.timeLeft, 600, "storm timer starts at 10:00");
  eq(timerText(g.state), "SHIP IN 10:00", "timer text 10:00");
  eq(g.state.flareSeen, false, "flareSeen starts false");
  eq(g.state.hintStage, 1, "hint stage starts at 1");
  eq(puzzlesSolved(g.state), 0, "0 puzzles solved at start");
  eq(objectives(g.state).filter((o) => o.done).length, 0, "0 objectives done at start");
}

console.log("== 2. dialogue data ==");
{
  eq(DIALOGUE_COUNT, 53, "exactly 53 dialogue lines");
  const ids = Object.keys(DIALOGUE);
  eq(new Set(ids).size, 53, "dialogue ids unique");
  ok(ids.every((id) => DIALOGUE[id].who && DIALOGUE[id].text.length > 5), "every line has speaker + text");
  ok(ids.every((id) => /^d\d\d$/.test(id)), "ids are d01..d53");
  // Every line id referenced by the rules exists.
  const g = freshGame();
  const refs = new Set();
  for (const s of Object.values(SCENES)) {
    for (const h of s.hotspots) {
      for (const item of [null, "brass-key", "oil-can", "matches"]) {
        const gg = freshGame();
        const r = resolveInteraction(gg.state, h.id, item);
        if (Array.isArray(r.lines)) r.lines.forEach((id) => refs.add(id));
      }
    }
  }
  const missing = [...refs].filter((id) => !DIALOGUE[id]);
  eq(missing.length, 0, `all referenced line ids exist (referenced ${refs.size})`);
  void g;
}

console.log("== 3. wrong-order guards ==");
{
  const g = freshGame();
  interact(g, "door");
  eq(g.state.flags.doorOpen, false, "door stays locked without oil");
  ok(g.dlg.current && g.dlg.current.text.includes("Locked solid"), "locked door line shown");
  advanceAll(g);
  interact(g, "door", "brass-key");
  eq(g.state.flags.doorOpen, false, "key alone cannot open salt-jammed door");
  advanceAll(g);
  // Study guards need the door open first — open it properly, then test.
  interact(g, "door", "oil-can");
  eq(g.state.flags.doorOpen, true, "oil opens the door (puzzle 1)");
  interact(g, "door");
  eq(g.state.scene, "study", "open door leads to the study");
  interact(g, "logbook");
  eq(g.state.flags.logbookRead, false, "logbook unreadable in the dark");
  interact(g, "desk-lamp", "matches");
  eq(g.state.flags.lampLit, false, "no matches yet — lamp stays dark");
  interact(g, "drawer");
  eq(g.state.flags.drawerOpen, false, "drawer stays shut without the key");
  interact(g, "drawer", "oil-can");
  eq(g.state.flags.drawerOpen, false, "oil does not open the drawer");
  interact(g, "stairs-up");
  eq(g.state.scene, "lamp", "stairs lead to the lamp room");
  interact(g, "wick", "matches");
  eq(g.state.flags.wickLit, false, "wick cannot light with empty reservoir");
  interact(g, "crank");
  eq(g.state.flags.crankNotch, 0, "crank will not turn without oil");
  interact(g, "lever");
  eq(g.state.flags.leverPulled, false, "lever refuses before oil+flame+notch");
  ok(!leverReady(g.state), "lever not ready in fresh lamp room");
}

console.log("== 4. full puzzle chain, in story order ==");
{
  const g = freshGame();
  interact(g, "door", "oil-can");
  ok(g.state.flags.doorOpen && puzzlesSolved(g.state) === 1, "puzzle 1: door oiled + open");
  interact(g, "door");
  eq(g.state.scene, "study", "enter the study");
  interact(g, "drawer", "brass-key");
  ok(g.state.flags.drawerOpen && hasItem(g.state, "matches"), "puzzle 2: drawer opens, matches found");
  eq(puzzlesSolved(g.state), 2, "2 puzzles solved");
  interact(g, "desk-lamp", "matches");
  ok(g.state.flags.lampLit, "desk lamp lit with matches");
  interact(g, "logbook");
  ok(g.state.flags.logbookRead, "puzzle 3: logbook read, lens code learned");
  ok(!g.dlg.current.text.toLowerCase().includes("third notch"), "logbook line gives NO number — the answer must be counted");
  ok(g.dlg.current.text.includes("Count its light"), "logbook line points at the buoy's light");
  advanceAll(g);
  interact(g, "kettle");
  ok(g.state.flags.teaServed, "puzzle 4 (optional): tea brewed for Mara");
  eq(puzzlesSolved(g.state), 4, "4 puzzles solved after tea");
  interact(g, "stairs-up");
  eq(g.state.scene, "lamp", "climb to the lamp room");
  interact(g, "crank", "oil-can");
  ok(g.state.flags.crankOiled, "crank oiled");
  interact(g, "crank");
  interact(g, "crank");
  interact(g, "crank");
  eq(g.state.flags.crankNotch, 3, "crank turned to notch 3");
  ok(puzzlesSolved(g.state) === 5, "puzzle 5: crank oiled + notch 3");
  interact(g, "reservoir", "oil-can");
  ok(g.state.flags.reservoirFilled, "reservoir filled");
  interact(g, "wick", "matches");
  ok(g.state.flags.wickLit, "wick lit");
  ok(leverReady(g.state), "lever ready: oil + flame + notch 3");
  const res = interact(g, "lever");
  ok(g.state.flags.leverPulled, "puzzle 6: lever pulled");
  eq(res.ending, true, "lever triggers the ending");
  eq(puzzlesSolved(g.state), 6, "all 6 puzzles solved");
  eq(objectives(g.state).every((o) => o.done), true, "all 3 objectives done");
  advanceAll(g);
  ok(g.state.dialoguesFound.length >= 10, `dialogue discovery tracked (${g.state.dialoguesFound.length} lines)`);
}

console.log("== 5. NPC memory (dialogue changes with flags) ==");
{
  const g = freshGame();
  eq(pipLineIds(g.state).join(), "d01,d02", "Pip first meeting: intro + salt hint");
  talkToPip(g.dlg);
  ok(g.state.flags.metPip, "Pip remembers meeting Wren");
  eq(maraLineIds(g.state).join(), "d13", "Mara first line: scolding, ship coming");
  ok(DIALOGUE.d13.text.includes("leg"), "d13: Mara's leg is no good on the stairs");
  talkToMara(g.dlg);
  ok(g.state.flags.metMara, "Mara remembers meeting Wren");
  g.state.flags.lampLit = true;
  eq(maraLineIds(g.state).join(), "d18", "Mara after lamp lit: read the logbook");
  g.state.flags.logbookRead = true;
  eq(maraLineIds(g.state).join(), "d14", "Mara after logbook: lens answers the buoy");
  g.state.flags.teaServed = true;
  eq(maraLineIds(g.state).join(), "d17", "Mara after tea+logbook: proper keeper");
  // Buoy counted + logbook read (no tea): Mara confirms the count.
  const gm = freshGame();
  gm.state.flags.metMara = true;
  gm.state.flags.logbookRead = true;
  gm.state.flags.buoyCounted = true;
  eq(maraLineIds(gm.state).join(), "d50", "Mara after buoy counted + logbook: three blinks, red only");
  gm.state.flags.teaServed = true;
  eq(maraLineIds(gm.state).join(), "d17", "Mara: tea+logbook still wins over d50");
  g.state.flags.teaServed = false;
  g.state.flags.logbookRead = false;
  g.state.flags.teaServed = true;
  eq(maraLineIds(g.state).join(), "d15", "Mara after tea only: remembers mother");
  g.state.flags.teaServed = false;
  g.state.flags.crankOiled = true;
  eq(maraLineIds(g.state).join(), "d16", "Mara after crank oiled: smooth since '98");
  // Pip after the door opens.
  const g2 = freshGame();
  g2.state.flags.metPip = true;
  g2.state.flags.doorOpen = true;
  eq(pipLineIds(g2.state).join(), "d05", "Pip after door opens: cheers Wren on");
  // Hints follow progress — and escalate in stages.
  const g3 = freshGame();
  g3.state.hintStage = 3;
  ok(hintFor(g3.state).includes("lamp oil"), "shore hint stage 3 points at the lamp oil");
  g3.state.scene = "lamp";
  ok(hintFor(g3.state).includes("count the buoy's blinks"), "crank hint stage 3 points at the buoy's blinks");
}

console.log("== 6. deterministic shots ==");
{
  for (const [shot, scene, check] of [
    ["cover", "shore", (g) => g.dlg.current && g.dlg.current.who === "Pip" && g.state.inventory.length === 2],
    ["study", "study", (g) => g.state.flags.lampLit && g.state.flags.logbookRead && g.dlg.current.who === "Mara"],
    ["lamp", "lamp", (g) => g.state.flags.crankNotch === 3 && g.state.flags.wickLit && leverReady(g.state) && g.state.flags.buoyCounted && g.dlg.current.text === "Oil in. Wick lit. Notch three. One pull, and the dark loses."],
    ["ending", "lamp", (g) => g.state.ending && g.state.flags.leverPulled && g.state.dialoguesFound.length >= 30],
  ]) {
    const g = freshGame();
    ok(applyShot(g, shot, 7), `?shot=${shot} applies`);
    eq(g.state.scene, scene, `?shot=${shot} scene is ${scene}`);
    ok(check(g), `?shot=${shot} state is correct`);
  }
  const g = freshGame();
  eq(applyShot(g, "nope", 7), false, "unknown shot returns false");
  eq(applyShot(g, "cover", 7), true, "cover re-applies after a bad shot");
}

console.log("== 7. hotspots & content counts ==");
{
  eq(allHotspots().length, 20, "20 hotspots total");
  for (const [id, min] of [["shore", 5], ["study", 5], ["lamp", 5]]) {
    ok(SCENES[id].hotspots.length >= min, `${id} has ${SCENES[id].hotspots.length} hotspots`);
  }
  ok(Object.values(SCENES).every((s) => s.hotspots.some((h) => h.kind === "examine")), "every scene has an examine hotspot");
  ok(SCENES.shore.hotspots.some((h) => h.kind === "talk"), "shore has a talk hotspot (Pip)");
  ok(SCENES.study.hotspots.some((h) => h.kind === "talk"), "study has a talk hotspot (Mara)");
  ok(SCENES.lamp.hotspots.some((h) => h.kind === "machine"), "lamp room has machine hotspots");
  // Hotspot rects stay inside the 1280x720 canvas.
  ok(allHotspots().every((h) => h.x >= 0 && h.y >= 0 && h.x + h.w <= 1280 && h.y + h.h <= 720),
    "all hotspot rects inside canvas");
  // Every hotspot has a walk-to point inside the canvas.
  ok(allHotspots().every((h) => h.wrenX >= 0 && h.wrenX <= 1280), "all wrenX inside canvas");
}

console.log("== 8. no network / external references in game files ==");
{
  const files = ["index.html", ...readdirSync(join(PKG, "game", "src")).map((f) => join("src", f))];
  let clean = true;
  for (const f of files) {
    const text = readFileSync(join(PKG, "game", f), "utf8");
    for (const bad of ["http://", "https://", "fetch(", "XMLHttpRequest", "import(", "//cdn", "googleapis"]) {
      if (text.includes(bad)) { clean = false; console.log(`  FAIL ${f} contains ${bad}`); }
    }
  }
  ok(clean, "game files contain no network/external references");
  const total = files.reduce((n, f) => n + statSync(join(PKG, "game", f)).size, 0);
  console.log(`  game source total: ${(total / 1024).toFixed(1)} KiB`);
  ok(total <= 110 * 1024, "game source ≤ 110 KiB");
}

console.log("== 9. deduction puzzle: count the buoy, no free answer ==");
{
  // No line hands the player the number before they count the buoy.
  ok(!DIALOGUE.d26.text.toLowerCase().includes("third notch"), "d26 gives no number — only 'count the buoy'");
  ok(DIALOGUE.d26.text.includes("Count its light"), "d26 tells Wren to count the buoy's light");
  ok(!DIALOGUE.d14.text.toLowerCase().includes("third notch"), "d14 (Mara, logbook read) gives no number");
  ok(!DIALOGUE.d17.text.toLowerCase().includes("third notch"), "d17 (Mara, tea+logbook) gives no number");
  eq(DIALOGUE.d41.text, "Oil in. Wick lit. Notch three. One pull, and the dark loses.", "d41 rewritten, no self-address");
  // Crank wraps 3 → 1 with a bark, and turns with a ratchet.
  const g = freshGame();
  g.state.scene = "lamp";
  g.state.flags.crankOiled = true;
  g.state.flags.crankNotch = 3;
  const res = interact(g, "crank");
  eq(g.state.flags.crankNotch, 1, "crank wraps 3 → 1");
  ok(res.bark && res.bark.text === "The crank clicks back to one.", "wrap bark: clicks back to one");
  eq(res.sound, "ratchet", "crank turn plays the ratchet");
  const res2 = interact(g, "crank");
  eq(g.state.flags.crankNotch, 2, "crank turns on from 1 → 2 after the wrap");
  eq(res2.sound, "ratchet", "second turn also ratchets");
  // Storm window counts the buoy — but only once the logbook has been
  // read. Before that it only wonders which light the lens answers.
  const g2 = freshGame();
  g2.state.scene = "lamp";
  interact(g2, "storm-window");
  eq(g2.dlg.current.id, "d52", "storm window before logbook: d52, two lights out of step");
  ok(!g2.state.flags.buoyCounted, "storm window before logbook: buoyCounted stays false");
  ok(!g2.dlg.current.text.toLowerCase().includes("three"), "d52 names no number");
  g2.state.flags.logbookRead = true;
  interact(g2, "storm-window");
  ok(g2.state.flags.buoyCounted, "storm window after logbook sets buoyCounted");
  ok(g2.dlg.current.text.includes("Three blinks"), "storm window line counts three blinks");
  // Lever refused at notch 2 (oil + flame ready): dynamic bark names the
  // notch it sits on, but never the number the buoy blinked.
  const g3 = freshGame();
  g3.state.scene = "lamp";
  g3.state.flags.buoyCounted = true;
  g3.state.flags.crankOiled = true;
  g3.state.flags.crankNotch = 2;
  g3.state.flags.reservoirFilled = true;
  g3.state.flags.wickLit = true;
  const r3 = interact(g3, "lever");
  eq(g3.state.flags.leverPulled, false, "lever refuses at notch 2");
  ok(r3.bark && r3.bark.text.includes("notch 2"), "refusal bark names the current notch");
  ok(r3.bark && !r3.bark.text.toLowerCase().includes("three"), "refusal bark never says the answer number");
  ok(r3.bark && r3.bark.text.includes("doesn't match"), "refusal bark says the light doesn't match");
  ok(!r3.lines || !r3.lines.length, "refusal is a bark, not a static dialogue line");
  eq(leverReady(g3.state), false, "leverReady false at notch 2 even with oil+flame");
  g3.state.flags.crankNotch = 3;
  eq(leverReady(g3.state), true, "leverReady true at notch 3");
  // Lever refused AT notch 3: the bark names the missing piece, one at a time.
  const g5 = freshGame();
  g5.state.scene = "lamp";
  g5.state.flags.buoyCounted = true;
  g5.state.flags.crankOiled = true;
  g5.state.flags.crankNotch = 3;
  const r5 = interact(g5, "lever");
  eq(g5.state.flags.leverPulled, false, "lever refuses at notch 3 with a dry reservoir");
  ok(r5.bark && r5.bark.text.includes("reservoir is dry"), "diagnostic: dry reservoir named first");
  g5.state.flags.reservoirFilled = true;
  const r6 = interact(g5, "lever");
  eq(g5.state.flags.leverPulled, false, "lever refuses at notch 3 with a cold wick");
  ok(r6.bark && r6.bark.text.includes("wick is cold"), "diagnostic: cold wick named next");
  // d33 and d40 no longer leak the answer.
  eq(DIALOGUE.d33.text, "Notch two. The lens turns, but the light falls short of the water.", "d33 rewritten: no 'almost there' leak");
  ok(!DIALOGUE.d40.text.toLowerCase().includes("third"), "d40 rewritten: no number in the generic refusal");
  // Lever refused before counting: bark points at the buoy.
  const g4 = freshGame();
  g4.state.scene = "lamp";
  g4.state.flags.crankOiled = true;
  g4.state.flags.crankNotch = 2;
  const r4 = interact(g4, "lever");
  ok(r4.bark && r4.bark.text.includes("watch the buoy"), "uncounted refusal points at the buoy");
}

console.log("== 10. re-reading, timer states, flare flag, staged hints ==");
{
  // Portrait: d27 until the logbook is read, then the new d49.
  const g = freshGame();
  g.state.scene = "study";
  interact(g, "portrait");
  eq(g.dlg.current.id, "d27", "portrait before logbook: d27");
  advanceAll(g);
  g.state.flags.logbookRead = true;
  interact(g, "portrait");
  eq(g.dlg.current.id, "d49", "portrait after logbook: new d49");
  ok(g.dlg.current.text.includes("red buoy"), "d49 ties Mara to the red buoy");
  // timerText: three states.
  const t1 = freshGame();
  eq(timerText(t1.state), "SHIP IN 10:00", "timer: countdown");
  t1.state.shipWaiting = true;
  eq(timerText(t1.state), "SIGNALLED — GUIDE HER HOME", "timer: signalled once time runs out");
  t1.state.ending = true;
  eq(timerText(t1.state), "THE LIGHT IS LIT", "timer: lit at the ending");
  eq(freshGame().state.flareSeen, false, "flareSeen starts false");
  // Hint escalation: stage 1 notice, 2 connect, 3 spell out; clamps at 3.
  const h = freshGame();
  h.state.hintStage = 1;
  ok(hintFor(h.state).includes("Something's wrong with the door"), "door hint stage 1: notice");
  h.state.hintStage = 2;
  ok(hintFor(h.state).includes("jammed, not locked"), "door hint stage 2: connect the evidence");
  h.state.hintStage = 3;
  ok(hintFor(h.state).includes("lamp oil"), "door hint stage 3: spell out the action");
  h.state.hintStage = 9;
  ok(hintFor(h.state).includes("lamp oil"), "hint stage clamps at 3");
  const hc = freshGame();
  hc.state.scene = "lamp";
  hc.state.hintStage = 3;
  ok(hintFor(hc.state).includes("count the buoy's blinks"), "crank hint stage 3: count the buoy");
  const hl = freshGame();
  hl.state.scene = "lamp";
  hl.state.flags.crankOiled = true;
  hl.state.flags.crankNotch = 3;
  hl.state.flags.reservoirFilled = true;
  hl.state.flags.wickLit = true;
  hl.state.hintStage = 1;
  ok(hintFor(hl.state).includes("something's missing"), "lever hint stage 1: notice");
  hl.state.hintStage = 3;
  ok(hintFor(hl.state).includes("buoy's count"), "lever hint stage 3: spell out the action");
  const hd = freshGame();
  hd.state.scene = "study";
  hd.state.flags.drawerOpen = true;
  hd.state.hintStage = 3;
  ok(hintFor(hd.state).includes("matches from the drawer"), "logbook-dark hint stage 3: matches");
}

console.log("== 11. R3: two-signal deduction + ending lines ==");
{
  // Two signals: the logbook names the RED buoy and warns it is NOT the
  // white harbour light — and still hands out no number.
  ok(LOGBOOK_TEXT.toLowerCase().includes("red"), "logbook names the RED buoy");
  ok(LOGBOOK_TEXT.toLowerCase().includes("white harbour"), "logbook warns: not the white harbour light");
  ok(!LOGBOOK_TEXT.toLowerCase().includes("third notch"), "logbook gives no number");
  ok(DIALOGUE.d26.text.toLowerCase().includes("red"), "d26 names the RED buoy");
  ok(DIALOGUE.d26.text.toLowerCase().includes("white harbour"), "d26 warns: not the white harbour light");
  ok(!DIALOGUE.d26.text.toLowerCase().includes("third notch"), "d26 still gives no number");
  // d39 counts BOTH signals: red three, white two.
  const d39 = DIALOGUE.d39.text.toLowerCase();
  ok(d39.includes("red") && d39.includes("three"), "d39: red buoy blinks three");
  ok(d39.includes("white") && d39.includes("twice"), "d39: white harbour light answers twice");
  ok(d39.includes("lens wants the red"), "d39: the lens wants the red one");
  ok(DIALOGUE.d39.text.includes("Three blinks"), "d39 still counts 'Three blinks'");
  // Storm window still sets buoyCounted — but only after the logbook.
  const g = freshGame();
  g.state.scene = "lamp";
  g.state.flags.logbookRead = true;
  interact(g, "storm-window");
  ok(g.state.flags.buoyCounted, "storm window still sets buoyCounted (after logbook)");
  // Ending closing line: flare > tea > default.
  const e1 = freshGame();
  eq(endingClosingLine(e1.state), "The ship is safe. Mara is proud. Pip takes all the credit.", "closing: default, no flare no tea");
  const e2 = freshGame();
  e2.state.flags.teaServed = true;
  eq(endingClosingLine(e2.state), "The ship is safe. Mara sips her tea. Pip takes all the credit.", "closing: tea line when tea served");
  const e3 = freshGame();
  e3.state.flareSeen = true;
  eq(endingClosingLine(e3.state), "The ship is safe, though her mast is splintered — the flare came just in time.", "closing: flare line when the flare went up");
  const e4 = freshGame();
  e4.state.flareSeen = true;
  e4.state.flags.teaServed = true;
  ok(endingClosingLine(e4.state).includes("splintered"), "closing: flare wins over tea");
  // Replay line: the margin note (d51) is the hook now — it wins over
  // the tea line and the count line until the player has read it.
  const r1 = freshGame();
  r1.state.dialoguesFound = ["d01", "d02"];
  eq(endingReplayLine(r1.state), "The logbook's margin hides why the harbour light lied — play again to find it.", "replay: d51 unread → margin hook");
  const r1b = freshGame();
  r1b.state.flags.teaServed = true;
  r1b.state.dialoguesFound = ["d01", "d02"];
  eq(endingReplayLine(r1b.state), "The logbook's margin hides why the harbour light lied — play again to find it.", "replay: margin hook wins over tea");
  const r2 = freshGame();
  r2.state.flags.teaServed = true;
  r2.state.dialoguesFound = ["d01", "d02", "d51"];
  eq(endingReplayLine(r2.state), "50 lines still out there — play again to hear them all.", "replay: tea served + d51 read → count line");
  const r2b = freshGame();
  r2b.state.dialoguesFound = ["d01", "d02", "d51"];
  eq(endingReplayLine(r2b.state), "Mara's goodbye changes over tea — play again to share it.", "replay: d51 read, no tea → tea-tied line");
  const r3 = freshGame();
  r3.state.dialoguesFound = Object.keys(DIALOGUE);
  eq(endingReplayLine(r3.state), null, "replay: no line once all 53 are found");
}

console.log("== 12. R4: leak plug, Mara's memory, logbook margin, timer status ==");
{
  // No answer leak anywhere in dialogue / barks / hints / logbook, except
  // the window observation (d39) and the lines that only play after the
  // player has already reached notch 3 (d34, d41).
  const banned = ["third notch", "notch three", "three times"];
  const leakIn = (t) => banned.some((p) => t.toLowerCase().includes(p));
  const allowed = new Set(["d39", "d34", "d41"]);
  const badDialogue = Object.entries(DIALOGUE)
    .filter(([id, l]) => !allowed.has(id) && leakIn(l.text))
    .map(([id]) => id);
  eq(badDialogue.length, 0, `no leak phrases in dialogue outside d39/d34/d41 (bad: ${badDialogue.join(",") || "none"})`);
  const badBarks = Object.entries(BARKS).filter(([, b]) => leakIn(b.text)).map(([id]) => id);
  eq(badBarks.length, 0, `no leak phrases in barks (bad: ${badBarks.join(",") || "none"})`);
  const badHints = Object.values(HINTS).flat().filter((t) => leakIn(t));
  eq(badHints.length, 0, "no leak phrases in hints");
  ok(!leakIn(LOGBOOK_TEXT), "no leak phrases in the logbook text");
  ok(DIALOGUE.d39.text.includes("Three blinks"), "d39 still holds the observation (three blinks)");
  ok(DIALOGUE.d34.text.toLowerCase().includes("notch three"), "d34 names notch three — only after turning to 3");
  ok(DIALOGUE.d41.text.toLowerCase().includes("notch three"), "d41 names notch three — only after notch 3 is set");
  // d13 gives Mara a reason; d50/d51 exist and the count is 53.
  ok(DIALOGUE.d13.text.includes("leg"), "d13: Mara's leg is no good on the stairs");
  eq(DIALOGUE.d50.who, "Mara", "d50 is Mara's");
  ok(DIALOGUE.d50.text.includes("Three blinks"), "d50: Mara confirms the three blinks");
  ok(DIALOGUE.d51.text.includes("margin note"), "d51: the margin note in Mara's hand");
  eq(DIALOGUE_COUNT, 53, "dialogue count is 53 with d50 + d51 + d52 + d53");
  // Mara: buoy counted + logbook read → d50 (after tea+logbook, before logbook-only).
  const gm = freshGame();
  gm.state.flags.metMara = true;
  gm.state.flags.logbookRead = true;
  gm.state.flags.buoyCounted = true;
  eq(maraLineIds(gm.state).join(), "d50", "maraLineIds: buoyCounted + logbookRead → d50");
  gm.state.flags.teaServed = true;
  eq(maraLineIds(gm.state).join(), "d17", "maraLineIds: tea+logbook still wins over d50");
  // Logbook re-read after counting the buoy → d51 once, then the old bark.
  const g = freshGame();
  g.state.scene = "study";
  g.state.flags.lampLit = true;
  g.state.flags.logbookRead = true;
  g.state.flags.buoyCounted = true;
  interact(g, "logbook");
  eq(g.dlg.current.id, "d51", "logbook re-read after buoy: margin note d51");
  advanceAll(g);
  interact(g, "logbook");
  ok(g.dlg.current && g.dlg.current.text.includes("Count it, don't guess it"), "logbook third read: already-read bark again");
  const g2 = freshGame();
  g2.state.scene = "study";
  g2.state.flags.lampLit = true;
  g2.state.flags.logbookRead = true;
  interact(g2, "logbook");
  ok(g2.dlg.current && g2.dlg.current.text.includes("Count it, don't guess it"), "logbook re-read before buoy: already-read bark, no d51");
  // Timer is a status now, not a panic.
  const t1 = freshGame();
  t1.state.shipWaiting = true;
  eq(timerText(t1.state), "SIGNALLED — GUIDE HER HOME", "timer: signalled, guide her home");
}

console.log("== 13. R5: two-step deduction, Mara's confession, replay hook ==");
{
  // Fix 1 — the window before the logbook: d52, two lights, no number,
  // and the count is NOT set, so the lever still refuses afterwards.
  const w1 = freshGame();
  w1.state.scene = "lamp";
  interact(w1, "storm-window");
  eq(w1.dlg.current.id, "d52", "R5 window pre-logbook → d52");
  eq(w1.state.flags.buoyCounted, false, "R5 window pre-logbook: buoyCounted false");
  ok(DIALOGUE.d52.who === "Wren", "d52 is Wren's");
  ok(DIALOGUE.d52.text.includes("red") && DIALOGUE.d52.text.includes("white"), "d52 names both lights, red and white");
  ok(DIALOGUE.d52.text.includes("logbook"), "d52 points at the logbook");
  ok(!/\bthree\b|\btwo blinks\b|\d/.test(DIALOGUE.d52.text.toLowerCase().replace("two lights", "")), "d52 gives no count");
  const w2 = freshGame();
  w2.state.scene = "lamp";
  w2.state.flags.logbookRead = true;
  interact(w2, "storm-window");
  eq(w2.dlg.current.id, "d39", "R5 window post-logbook → d39");
  eq(w2.state.flags.buoyCounted, true, "R5 window post-logbook: buoyCounted true");
  // Fix 2 — Mara's confession once the margin note (d51) is read.
  const m1 = freshGame();
  m1.state.flags.metMara = true;
  m1.state.flags.logbookRead = true;
  m1.state.dialoguesFound = ["d51"];
  eq(maraLineIds(m1.state).join(), "d53", "R5 maraLineIds: d51 read + logbook → d53");
  ok(DIALOGUE.d53.who === "Mara", "d53 is Mara's");
  ok(DIALOGUE.d53.text.includes("Starling"), "d53 names the Starling");
  ok(DIALOGUE.d53.text.includes("harbour light lied"), "d53: the harbour light lied");
  // d53 beats d50 when both apply (buoy counted too), but tea+logbook
  // still wins over d53.
  m1.state.flags.buoyCounted = true;
  eq(maraLineIds(m1.state).join(), "d53", "R5 maraLineIds: d53 wins over d50");
  m1.state.flags.teaServed = true;
  eq(maraLineIds(m1.state).join(), "d17", "R5 maraLineIds: tea+logbook still wins over d53");
  // Fix 3 — replay hook, all three branches.
  const p1 = freshGame();
  p1.state.dialoguesFound = ["d01"];
  ok(endingReplayLine(p1.state).includes("margin"), "R5 replay: d51 unread → margin hook");
  const p2 = freshGame();
  p2.state.dialoguesFound = ["d01", "d51"];
  ok(endingReplayLine(p2.state).includes("changes over tea"), "R5 replay: d51 read, no tea → tea line");
  const p3 = freshGame();
  p3.state.flags.teaServed = true;
  p3.state.dialoguesFound = ["d01", "d51"];
  ok(endingReplayLine(p3.state).startsWith("51 lines still out there"), "R5 replay: d51 read + tea → count line");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
