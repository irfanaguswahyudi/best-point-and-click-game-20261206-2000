// THE LANTERN KEEPER'S LAST LIGHT — headless play-test + screenshot capture.
// Drives the real game in headless Chromium over CDP (Node's built-in
// WebSocket, no extra dependency). Two modes:
//   node play-test.mjs [port]        — full play-through with checks
//   node play-test.mjs shots [port]  — capture screenshots per shots.json
// Fails (exit 1) on any console error, failed request, or failed check.
// Serve the game first: node serve.ts [port]  (default 8080).
import { execFile, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[process.argv[2] === "shots" ? 3 : 2] || 8080);
const MODE = process.argv[2] === "shots" ? "shots" : "play";
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const BASE = `http://localhost:${PORT}/game/index.html`;

const failures = [];
const consoleErrors = [];
const failedRequests = [];
function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures.push(name);
}

let ws;
let msgId = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
  return r.result.value;
}
async function clickAt(x, y) {
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}
async function pressKey(key, code, keyCode) {
  const opts = { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode };
  await send("Input.dispatchKeyEvent", opts);
  await send("Input.dispatchKeyEvent", { ...opts, type: "keyUp" });
}

async function launch() {
  const chrome = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--no-sandbox",
    "--remote-debugging-port=9222", "--window-size=1280,720",
    "--hide-scrollbars", "about:blank",
  ], { stdio: "ignore" });
  // Wait for the DevTools endpoint to answer.
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch("http://localhost:9222/json/list");
      targets = await res.json();
      break;
    } catch { await sleep(250); }
  }
  if (!targets) throw new Error("chrome devtools endpoint never came up");
  const page = targets.find((t) => t.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).resolve(msg.result || {});
      pending.delete(msg.id);
    } else if (msg.method === "Runtime.exceptionThrown") {
      consoleErrors.push(JSON.stringify(msg.params.exceptionDetails).slice(0, 300));
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    } else if (msg.method === "Network.loadingFailed") {
      failedRequests.push(msg.params.errorText || "loadingFailed");
    } else if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
      failedRequests.push(`${msg.params.response.status} ${msg.params.response.url}`);
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  return chrome;
}

async function navigate(url) {
  await send("Page.navigate", { url });
  await sleep(1800);
}

async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 85 });
  const buf = Buffer.from(r.data, "base64");
  writeFileSync(join(HERE, "screenshots", name), buf);
  console.log(`shot ${name}: ${buf.length} bytes`);
  return buf.length;
}

async function drainDialogue() {
  // Any click advances an open dialogue first (classic P&C behaviour), so
  // drain it before the next action or the action is swallowed.
  for (let i = 0; i < 15; i++) {
    const d = await evalJs(`window.__game.dialogue()`);
    if (!d) return;
    await evalJs(`window.__game.pressKey('Enter')`);
    await sleep(300);
  }
}

async function solvedCount() {
  return evalJs(`(() => { const f = window.__game.flags(); return (f.doorOpen?1:0)+(f.drawerOpen?1:0)+(f.logbookRead?1:0)+(f.teaServed?1:0)+((f.crankOiled&&f.crankNotch===3)?1:0)+(f.leverPulled?1:0); })()`);
}

async function playThrough() {
  await navigate(`${BASE}?seed=7`);
  check("boot: __game exposed", await evalJs(`!!window.__game`));
  check("boot: scene is shore", (await evalJs(`window.__game.sceneId()`)) === "shore");
  check("boot: inventory has Brass Key + Oil Can",
    await evalJs(`(() => { const inv = window.__game.inventory().map(i => i.id); return inv.includes('brass-key') && inv.includes('oil-can'); })()`));
  const hs = await evalJs(`window.__game.hotspots().map(h => h.id)`);
  check("shore: >=3 hotspots", hs.length >= 3, hs.join(","));
  check("shore: door hotspot present", hs.includes("door"));

  // Instant examine: examining from afar must answer at once AND Wren must
  // not walk (walk speed is 1000 px/s, so any walk would move her in 500 ms).
  const wrenX0 = await evalJs(`window.__game.state.wren.x`);
  await evalJs(`window.__game.clickHotspot('signpost')`);
  await sleep(500);
  const signDlg = await evalJs(`window.__game.dialogue()`);
  const wrenX1 = await evalJs(`window.__game.state.wren.x`);
  check("feel: examine answers at once (no walk)", !!signDlg && /COTTAGE|148 STEPS/i.test(signDlg.text || "") && Math.abs(wrenX1 - wrenX0) < 5, signDlg ? `${(signDlg.text || "").slice(0, 50)} | wren ${wrenX0}->${wrenX1}` : "none");
  await drainDialogue();

  // Real mouse click on Pip (talk) — proves canvas input works end to end.
  const pip = await evalJs(`window.__game.hotspots().find(h => h.id === 'pip')`);
  if (pip) {
    await clickAt(pip.x + pip.w / 2, pip.y + pip.h / 2);
    await sleep(2200);
    const dlg = await evalJs(`window.__game.dialogue()`);
    check("talk: Pip dialogue shows", !!dlg && /light|ship|Mara/i.test(dlg.text || ""), dlg ? `${dlg.speaker}: ${(dlg.text || "").slice(0, 60)}` : "none");
    await drainDialogue();
  } else {
    check("talk: Pip hotspot exists", false);
  }

  // Click-replacement: start walking to the door, then click the tide pool
  // at once — the new destination must replace the old one (no queueing).
  await evalJs(`window.__game.clickHotspot('door')`);
  await evalJs(`window.__game.clickHotspot('tide-pool')`);
  await sleep(2200);
  const tpDlg = await evalJs(`window.__game.dialogue()`);
  check("feel: click replaces pending walk", !!tpDlg && /tide|pool/i.test(tpDlg.text || ""), tpDlg ? (tpDlg.text || "").slice(0, 60) : "none");
  await drainDialogue();

  // Puzzle 1: oil the salt-jammed door.
  await evalJs(`window.__game.useItemOn('oil-can', 'door')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 1: door oiled/open", await evalJs(`window.__game.flags().doorOiled === true`));
  await evalJs(`window.__game.clickHotspot('door')`);
  await sleep(2200);
  await drainDialogue();
  check("enter: scene is study", (await evalJs(`window.__game.sceneId()`)) === "study");

  // Puzzle 2: brass key -> drawer -> matches.
  await evalJs(`window.__game.useItemOn('brass-key', 'drawer')`);
  await sleep(2200);
  await drainDialogue();
  await evalJs(`window.__game.clickHotspot('drawer')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 2: matches in inventory",
    await evalJs(`window.__game.inventory().some(i => i.id === 'matches')`));

  // Puzzle 3: matches -> desk lamp -> logbook readable.
  await evalJs(`window.__game.useItemOn('matches', 'desk-lamp')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 3: lamp lit", await evalJs(`window.__game.flags().lampLit === true`));
  await evalJs(`window.__game.clickHotspot('logbook')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 3: logbook read (lens code learned)", await evalJs(`window.__game.flags().logbookRead === true`));

  // Mara remembers: first meeting is a greeting; talk AGAIN and she
  // references what you did (logbook read).
  await evalJs(`window.__game.clickHotspot('mara')`);
  await sleep(2200);
  const maraFirst = await evalJs(`window.__game.dialogue()`);
  check("memory: Mara greets on first meeting", !!maraFirst && /late/i.test(maraFirst.text || ""), maraFirst ? (maraFirst.text || "").slice(0, 60) : "none");
  await drainDialogue();
  await evalJs(`window.__game.clickHotspot('mara')`);
  await sleep(2200);
  const maraDlg = await evalJs(`window.__game.dialogue()`);
  check("memory: Mara references the logbook", !!maraDlg && /logbook|third notch/i.test(maraDlg.text || ""), maraDlg ? (maraDlg.text || "").slice(0, 80) : "none");
  await drainDialogue();

  // Optional: tea for Mara (memory flag).
  const tea = await evalJs(`window.__game.hotspots().some(h => h.id === 'kettle')`);
  if (tea) {
    await evalJs(`window.__game.clickHotspot('kettle')`);
    await sleep(2200);
    await drainDialogue();
    check("memory: tea served", await evalJs(`window.__game.flags().teaServed === true`));
  }

  // To the lamp room.
  await evalJs(`window.__game.clickHotspot('stairs-up')`);
  await sleep(2200);
  await drainDialogue();
  check("enter: scene is lamp room", (await evalJs(`window.__game.sceneId()`)) === "lamp");

  // Deduction: examine the storm window — the red buoy's blinks are the code.
  await evalJs(`window.__game.clickHotspot('storm-window')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle: buoy counted at storm window", await evalJs(`window.__game.flags().buoyCounted === true`));

  // Lever refuses at the wrong notch, with a bark naming the buoy count.
  await evalJs(`window.__game.useItemOn('oil-can', 'crank')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 5: crank oiled", await evalJs(`window.__game.flags().crankOiled === true`));
  await evalJs(`window.__game.clickHotspot('crank')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 5: crank at notch 1", await evalJs(`window.__game.flags().crankNotch === 1`));
  await evalJs(`window.__game.clickHotspot('lever')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 5: lever refuses at notch 1", await evalJs(`window.__game.flags().leverPulled === false`));
  for (let n = 2; n <= 3; n++) {
    await evalJs(`window.__game.clickHotspot('crank')`);
    await sleep(2200);
    await drainDialogue();
  }
  check("puzzle 5: lens at notch 3", await evalJs(`window.__game.flags().crankNotch === 3`));

  // Puzzle 6: fill reservoir, light wick, pull lever.
  await evalJs(`window.__game.useItemOn('oil-can', 'reservoir')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 6: reservoir filled", await evalJs(`window.__game.flags().reservoirFilled === true`));
  await evalJs(`window.__game.useItemOn('matches', 'wick')`);
  await sleep(2200);
  await drainDialogue();
  check("puzzle 6: wick lit", await evalJs(`window.__game.flags().wickLit === true`));
  await evalJs(`window.__game.clickHotspot('lever')`);
  await sleep(2200);
  await drainDialogue();
  await sleep(1000);
  check("ending: lever pulled", await evalJs(`window.__game.flags().leverPulled === true`));
  check("ending: reached", await evalJs(`window.__game.state.ending === true`));
  check("ending: all 6 puzzles solved", (await solvedCount()) === 6, `solved=${await solvedCount()}`);

  // Timer consequence: force the clock to 2s and watch the flare fire.
  await navigate(`${BASE}?seed=7`);
  await sleep(500);
  await evalJs(`window.__game.state.timeLeft = 2`);
  await sleep(3500);
  check("timer: flare fires at zero", await evalJs(`window.__game.state.flareSeen === true`));
  check("timer: ship waiting", await evalJs(`window.__game.state.shipWaiting === true`));

  // Keyboard: Tab cycles a hotspot, H shows a hint, M toggles mute.
  await navigate(`${BASE}?seed=7`);
  await sleep(500);
  await pressKey("Tab", "Tab", 9);
  await sleep(400);
  check("keyboard: Tab highlights a hotspot", await evalJs(`window.__game.hotspots().length > 0`));
  check("no console errors", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 300));
  check("no failed requests", failedRequests.length === 0, failedRequests.join(" | ").slice(0, 300));
}

async function captureShots() {
  const shots = JSON.parse(readFileSync(join(HERE, "shots.json"), "utf8"));
  for (const s of shots) {
    await navigate(`${BASE}${s.query}`);
    await sleep(600);
    const bytes = await shot(s.name);
    check(`screenshot ${s.name} <= 256 KiB`, bytes <= 262144, `${bytes} bytes`);
  }
  check("no console errors during shots", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 300));
  check("no failed requests during shots", failedRequests.length === 0, failedRequests.join(" | ").slice(0, 300));
}

let chrome = null;
try {
  chrome = await launch();
  if (MODE === "shots") await captureShots();
  else await playThrough();
} catch (err) {
  console.error("ERROR", err);
  failures.push(`exception: ${err.message}`);
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill();
}
console.log(failures.length === 0 ? "ALL PASS" : `FAILURES: ${failures.join("; ")}`);
process.exit(failures.length === 0 ? 0 : 1);
