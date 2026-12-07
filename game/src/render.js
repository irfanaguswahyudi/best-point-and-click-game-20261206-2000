// render.js — paints everything on the 1280x720 canvas: the three scenes,
// Wren / Mara / Pip, hotspot rings + labels, and the full HUD
// (top bar, objectives, storm timer, dialogue bar, inventory, footer).
// One job: draw the current frame. No game logic, no DOM.
import { CFG } from "./config.js";
import { SCENES, DIALOGUE_COUNT, hotspotById } from "./world.js";
import { objectives, puzzlesSolved, timerText } from "./state.js";

// ---------------------------------------------------------------- helpers
export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hash(i) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Blink phase: `count` short pulses per cycle (0.3s on, 0.3s off), then dark.
// The red buoy pulses 3 times per cycle, the white harbour light 2 — the
// player must tell the two signals apart, not just count one light.
function blinkPhase(t, count, cycle = 3.6) {
  const step = 0.6;
  const phase = t % cycle;
  const idx = Math.floor(phase / step);
  return idx < count && (phase % step) < 0.3;
}

// The action preview text ("USE Oil Can ON ...") — one source, so the mouse
// tooltip and the keyboard hint bar always say the same thing.
function actionLabel(state, h) {
  if (state.selectedItem) {
    const name = state.inventory.find((i) => i.id === state.selectedItem)?.name || "";
    return `USE ${name} ON ${h.label}`;
  }
  if (h.kind === "talk") return `TALK TO ${h.label}`;
  if (h.kind === "examine") return `LOOK AT ${h.label}`;
  if (h.kind === "machine") return `OPERATE ${h.label}`;
  return `USE ${h.label}`;
}

// Ending closing line: a late flare leaves its mark on the story — it wins
// over the tea line, which wins over the default. (flareSeen is top-level
// state, not a flag.)
export function endingClosingLine(state) {
  if (state.flareSeen) return "The ship is safe, though her mast is splintered — the flare came just in time.";
  if (state.flags.teaServed) return "The ship is safe. Mara sips her tea. Pip takes all the credit.";
  return "The ship is safe. Mara is proud. Pip takes all the credit.";
}

// Replay line under the dialogue count; null once every line is found.
// The margin note (d51) is the hook now: until the player has read why the
// harbour light lied, that is what the replay line points at. Only then do
// the tea line and the count line get their turn.
export function endingReplayLine(state) {
  if (state.dialoguesFound.length >= DIALOGUE_COUNT) return null;
  if (!state.dialoguesFound.includes("d51")) return "The logbook's margin hides why the harbour light lied — play again to find it.";
  if (state.flags.teaServed) return `${DIALOGUE_COUNT - state.dialoguesFound.length} lines still out there — play again to hear them all.`;
  return "Mara's goodbye changes over tea — play again to share it.";
}

export function wrapText(ctx, text, maxW) {
  const words = text.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function pill(ctx, x, y, text, font, fg, bg) {
  ctx.font = font;
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = bg;
  rr(ctx, x, y, w, 26, 13);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 10, y + 14);
  return w;
}

// Cursor icons, drawn as vector glyphs (eye / talk bubble / hand / gear).
export function drawCursorIcon(ctx, kind, x, y, s = 11) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#1a1426";
  ctx.fillStyle = "#1a1426";
  ctx.lineWidth = 2;
  if (kind === "eye") {
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.quadraticCurveTo(0, -s * 0.9, s, 0);
    ctx.quadraticCurveTo(0, s * 0.9, -s, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "talk") {
    ctx.beginPath();
    rr(ctx, -s, -s * 0.8, s * 2, s * 1.5, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.4, s * 0.7);
    ctx.lineTo(-s * 0.1, s * 1.3);
    ctx.lineTo(s * 0.3, s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f2c230";
    ctx.fillRect(-s * 0.55, -s * 0.35, s * 1.1, 2);
    ctx.fillRect(-s * 0.55, s * 0.05, s * 0.7, 2);
  } else if (kind === "hand") {
    ctx.beginPath();
    ctx.arc(0, -s * 0.2, s * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-s * 0.55, -s * 0.2, s * 1.1, s * 0.9);
    ctx.beginPath();
    ctx.moveTo(-s * 0.55, s * 0.7);
    ctx.lineTo(0, s * 1.25);
    ctx.lineTo(s * 0.55, s * 0.7);
    ctx.closePath();
    ctx.fill();
  } else { // gear
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55);
      ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- characters
export function drawWren(ctx, x, groundY, face, t, walking) {
  const bob = walking ? Math.abs(Math.sin(t * 9)) * 3 : Math.sin(t * 2) * 1.2;
  const y = groundY - bob;
  ctx.save();
  ctx.translate(x, y);
  // ~1.35x, scaled about the feet so the ground line and walk-to point hold.
  ctx.scale(face * 1.35, 1.35);
  // legs / boots
  const step = walking ? Math.sin(t * 9) * 7 : 0;
  ctx.fillStyle = "#3a2a1a";
  ctx.fillRect(-8 + step, -16, 7, 16);
  ctx.fillRect(1 - step, -16, 7, 16);
  // yellow raincoat
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.moveTo(-16, -14);
  ctx.lineTo(-11, -52);
  ctx.lineTo(11, -52);
  ctx.lineTo(16, -14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d9a441";
  ctx.fillRect(-16, -20, 32, 4);
  // satchel strap, diagonal across the coat
  ctx.strokeStyle = "#7a5a1a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-13, -50);
  ctx.lineTo(13, -20);
  ctx.stroke();
  // hood + red hair — hood a touch larger so Wren reads at a glance
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.arc(0, -58, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e0523d";
  ctx.beginPath();
  ctx.arc(-3, -60, 9, Math.PI * 0.9, Math.PI * 2.1);
  ctx.fill();
  ctx.fillRect(-12, -63, 5, 13); // hair tuft
  // face
  ctx.fillStyle = "#f6d9b8";
  ctx.beginPath();
  ctx.arc(4, -57, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1426";
  ctx.beginPath();
  ctx.arc(7, -58, 1.6, 0, Math.PI * 2);
  ctx.fill();
  // little lantern in hand — held a touch higher, glow a touch bigger
  ctx.strokeStyle = "#7a5a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, -38);
  ctx.lineTo(20, -32);
  ctx.stroke();
  ctx.fillStyle = "#ffe9a8";
  ctx.beginPath();
  ctx.arc(21, -28, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,220,120,0.25)";
  ctx.beginPath();
  ctx.arc(21, -28, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMara(ctx, x, groundY, t) {
  ctx.save();
  ctx.translate(x, groundY);
  // armchair
  ctx.fillStyle = "#5a3423";
  rr(ctx, -52, -96, 104, 96, 14);
  ctx.fill();
  ctx.fillStyle = "#7a4a30";
  rr(ctx, -52, -96, 104, 34, 14);
  ctx.fill();
  // shawl body
  ctx.fillStyle = "#6e4a8a";
  ctx.beginPath();
  ctx.moveTo(-30, -10);
  ctx.lineTo(-22, -78);
  ctx.lineTo(22, -78);
  ctx.lineTo(30, -10);
  ctx.closePath();
  ctx.fill();
  // head + grey bun
  ctx.fillStyle = "#eec9a8";
  ctx.beginPath();
  ctx.arc(0, -92, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cfc8bd";
  ctx.beginPath();
  ctx.arc(-2, -104, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1426";
  ctx.beginPath();
  ctx.arc(5, -93, 1.8, 0, Math.PI * 2);
  ctx.arc(11, -93, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // blanket over knees
  ctx.fillStyle = "#8a5a3a";
  rr(ctx, -30, -26, 60, 26, 8);
  ctx.fill();
  // teacup in hand
  ctx.fillStyle = "#f5efe0";
  ctx.fillRect(24, -40, 12, 10);
  // walking cane, leaning on the armchair — Mara's leg is no good tonight
  ctx.strokeStyle = "#6b4a2f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(48, -8);
  ctx.lineTo(62, -92);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(62, -92, 6, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPip(ctx, x, y, t) {
  const bob = Math.sin(t * 3) * 1.5;
  ctx.save();
  ctx.translate(x, y + bob);
  // post
  ctx.fillStyle = "#4a2f1d";
  ctx.fillRect(-4, 0, 8, 46);
  // body
  ctx.fillStyle = "#f5f5f0";
  ctx.beginPath();
  ctx.ellipse(0, -8, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // wing
  ctx.fillStyle = "#d8d8cc";
  ctx.beginPath();
  ctx.ellipse(-2, -8, 13, 7, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // head + beak
  ctx.fillStyle = "#f5f5f0";
  ctx.beginPath();
  ctx.arc(16, -20, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8734a";
  ctx.beginPath();
  ctx.moveTo(24, -21);
  ctx.lineTo(33, -18);
  ctx.lineTo(24, -16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#1a1426";
  ctx.beginPath();
  ctx.arc(18, -22, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // tail
  ctx.fillStyle = "#d8d8cc";
  ctx.beginPath();
  ctx.moveTo(-18, -10);
  ctx.lineTo(-30, -16);
  ctx.lineTo(-28, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- scenes
function drawSkySea(ctx, t, lit, shipWaiting) {
  const P = CFG.PALETTE;
  // dusk storm sky — dark slate/indigo up top, holding the orange band
  // at the horizon: the horizon glow is the focal light, the dark top
  // frames it and lets the lighthouse and Wren read against the sea.
  const sky = ctx.createLinearGradient(0, 46, 0, 380);
  sky.addColorStop(0, "#14102e");
  sky.addColorStop(0.35, "#33224e");
  sky.addColorStop(0.55, P.skyMid);
  sky.addColorStop(1, P.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 46, 1280, 340);
  // stars
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 40; i++) {
    const sx = hash(i) * 1280;
    const sy = 50 + hash(i + 100) * 130;
    ctx.globalAlpha = 0.35 + 0.5 * hash(i + 200);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  // low sun glow
  const glow = ctx.createRadialGradient(880, 330, 10, 880, 330, 180);
  glow.addColorStop(0, "rgba(255,190,90,0.55)");
  glow.addColorStop(1, "rgba(255,190,90,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(680, 150, 400, 360);
  // clouds
  ctx.fillStyle = "rgba(43,27,77,0.75)";
  for (let i = 0; i < 6; i++) {
    const cx = ((hash(i + 300) * 1400 + t * (6 + i * 2)) % 1500) - 120;
    const cy = 70 + i * 26;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 120, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 70, cy + 8, 90, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // sea
  const sea = ctx.createLinearGradient(0, 360, 0, 652);
  sea.addColorStop(0, P.seaMid);
  sea.addColorStop(1, P.seaDeep);
  ctx.fillStyle = sea;
  ctx.fillRect(0, 360, 1280, 292);
  // waves
  ctx.strokeStyle = "rgba(245,239,224,0.35)";
  ctx.lineWidth = 2;
  for (let r = 0; r < 5; r++) {
    const wy = 392 + r * 46;
    ctx.beginPath();
    for (let x = 0; x <= 1280; x += 16) {
      const yy = wy + Math.sin(x * 0.012 + t * 1.6 + r * 1.7) * 7;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // woodcut hatch on the waves: short dark strokes, all one direction
  ctx.strokeStyle = "rgba(10,8,20,0.35)";
  ctx.lineWidth = 2;
  for (let c = 0; c < 4; c++) {
    const hx = 80 + c * 300 + hash(c + 400) * 60;
    const hy = 420 + c * 40;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(hx + k * 16, hy + k * 5);
      ctx.lineTo(hx + k * 16 + 12, hy + k * 5 + 4);
      ctx.stroke();
    }
  }
  // distant ship — bigger now, with rocks and the red buoy beside it
  const shipX = 180 + Math.sin(t * 0.25) * 12;
  const shipY = 372;
  ctx.save();
  ctx.translate(shipX, shipY);
  ctx.scale(1.6, 1.6);
  ctx.fillStyle = "#101018";
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(46, 0);
  ctx.lineTo(34, 16);
  ctx.lineTo(-34, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-6, -32, 4, 34);
  ctx.fillRect(10, -24, 3, 26);
  ctx.fillStyle = "#f2c230";
  ctx.fillRect(-2, -16, 6, 5);
  ctx.restore();
  // rocks the ship is steering away from
  ctx.fillStyle = "#2c2438";
  ctx.beginPath();
  ctx.moveTo(shipX + 92, 392);
  ctx.lineTo(shipX + 112, 356);
  ctx.lineTo(shipX + 140, 392);
  ctx.closePath();
  ctx.fill();
  // woodcut hatch on the rocks: short dark strokes, all one direction
  ctx.strokeStyle = "rgba(10,8,20,0.5)";
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const hy = 384 - k * 8;
    ctx.beginPath();
    ctx.moveTo(shipX + 102 + k * 4, hy);
    ctx.lineTo(shipX + 118 + k * 4, hy);
    ctx.stroke();
  }
  // red buoy — blinks three, then dark: the lens code
  const blink = blinkPhase(t, 3);
  if (blink) {
    const bg = ctx.createRadialGradient(shipX + 170, 380, 2, shipX + 170, 380, 26);
    bg.addColorStop(0, "rgba(255,74,61,0.7)");
    bg.addColorStop(1, "rgba(255,74,61,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(shipX + 140, 350, 60, 60);
  }
  ctx.fillStyle = blink ? "#ff4a3d" : "#7a1a12";
  ctx.beginPath();
  ctx.arc(shipX + 170, 380, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2c2438";
  ctx.fillRect(shipX + 166, 386, 8, 6);
  // white harbour light, near the ship — blinks TWICE per cycle, not three.
  // Same sea, different signal: the lens answers the red one.
  const whiteBlink = blinkPhase(t, 2);
  const wx = shipX + 250, wy = 372;
  if (whiteBlink) {
    const wg = ctx.createRadialGradient(wx, wy, 2, wx, wy, 22);
    wg.addColorStop(0, "rgba(255,255,255,0.7)");
    wg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = wg;
    ctx.fillRect(wx - 22, wy - 22, 44, 44);
  }
  ctx.fillStyle = "#2c2438";
  ctx.fillRect(wx - 2, wy, 4, 14);
  ctx.fillStyle = whiteBlink ? "#ffffff" : "#8a8a7a";
  ctx.beginPath();
  ctx.arc(wx, wy, 4, 0, Math.PI * 2);
  ctx.fill();
  // red flare star, arcing over the rocks once the timer runs out
  if (shipWaiting) {
    const fx = 430 + Math.sin(t * 0.5) * 30;
    const fy = 116 - Math.abs(Math.sin(t * 0.5)) * 24;
    const fg = ctx.createRadialGradient(fx, fy, 2, fx, fy, 34);
    fg.addColorStop(0, "rgba(255,74,61,0.9)");
    fg.addColorStop(1, "rgba(255,74,61,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(fx - 34, fy - 34, 68, 68);
    ctx.strokeStyle = "#ff4a3d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(fx - 12, fy);
    ctx.lineTo(fx + 12, fy);
    ctx.moveTo(fx, fy - 12);
    ctx.lineTo(fx, fy + 12);
    ctx.stroke();
  }
}

function drawLighthouse(ctx, t, lit) {
  const P = CFG.PALETTE;
  // rocks
  ctx.fillStyle = "#2c2438";
  ctx.beginPath();
  ctx.moveTo(900, 652);
  ctx.lineTo(940, 520);
  ctx.lineTo(1180, 520);
  ctx.lineTo(1240, 652);
  ctx.closePath();
  ctx.fill();
  // woodcut hatch on the rocks: short dark strokes, all one direction
  ctx.strokeStyle = "rgba(10,8,20,0.45)";
  ctx.lineWidth = 2;
  for (let k = 0; k < 5; k++) {
    const hx = 950 + k * 52;
    const hy = 600 - k * 6;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + 26, hy + 8);
    ctx.stroke();
  }
  // tower (tapered)
  ctx.fillStyle = P.paper;
  ctx.beginPath();
  ctx.moveTo(985, 520);
  ctx.lineTo(1005, 150);
  ctx.lineTo(1115, 150);
  ctx.lineTo(1135, 520);
  ctx.closePath();
  ctx.fill();
  // red bands
  ctx.fillStyle = P.rust;
  ctx.beginPath();
  ctx.moveTo(996, 300);
  ctx.lineTo(1124, 300);
  ctx.lineTo(1128, 350);
  ctx.lineTo(992, 350);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1002, 200);
  ctx.lineTo(1118, 200);
  ctx.lineTo(1120, 240);
  ctx.lineTo(1000, 240);
  ctx.closePath();
  ctx.fill();
  // gallery + lamp room
  ctx.fillStyle = "#1a1426";
  ctx.fillRect(995, 118, 130, 34);
  ctx.fillStyle = lit ? "#ffe9a8" : "#3a3348";
  ctx.fillRect(1005, 84, 110, 34);
  ctx.strokeStyle = "#1a1426";
  ctx.lineWidth = 3;
  ctx.strokeRect(1005, 84, 110, 34);
  ctx.fillStyle = P.rust;
  ctx.beginPath();
  ctx.moveTo(995, 84);
  ctx.lineTo(1060, 52);
  ctx.lineTo(1125, 84);
  ctx.closePath();
  ctx.fill();
  // door
  ctx.fillStyle = "#4a2f1d";
  rr(ctx, 1032, 420, 56, 100, 8);
  ctx.fill();
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.arc(1078, 470, 4, 0, Math.PI * 2);
  ctx.fill();
  // keyway: round hole + key slot, so the lock reads at a glance
  ctx.fillStyle = "#1a1426";
  ctx.beginPath();
  ctx.arc(1060, 470, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(1058, 470, 4, 10);
  if (lit) {
    // sweeping beam
    const a = Math.sin(t * 0.7) * 0.5;
    ctx.save();
    ctx.translate(1060, 100);
    ctx.rotate(a);
    const beam = ctx.createLinearGradient(0, 0, -700, 0);
    beam.addColorStop(0, "rgba(255,233,168,0.5)");
    beam.addColorStop(1, "rgba(255,233,168,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(-700, -90);
    ctx.lineTo(-700, 90);
    ctx.lineTo(0, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const glow = ctx.createRadialGradient(1060, 100, 4, 1060, 100, 120);
    glow.addColorStop(0, "rgba(255,233,168,0.8)");
    glow.addColorStop(1, "rgba(255,233,168,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(940, 0, 240, 220);
  }
}

function drawShore(ctx, game) {
  const { state, time: t } = game;
  const lit = state.flags.leverPulled;
  drawSkySea(ctx, t, lit, state.shipWaiting);
  // Dark shadow masses for depth (layout, hotspots and base colours
  // untouched): a cliff at the far left behind the ship, a low headland
  // on the horizon, and the lighthouse's long shadow falling left across
  // the beach. All three sit clear of the ship, the hotspots and Wren.
  ctx.fillStyle = "#1e1830";
  ctx.beginPath();
  ctx.moveTo(0, 380);
  ctx.lineTo(50, 310);
  ctx.lineTo(105, 345);
  ctx.lineTo(100, 520);
  ctx.lineTo(0, 520);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(245,239,224,0.15)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 380);
  ctx.lineTo(50, 310);
  ctx.lineTo(105, 345);
  ctx.stroke();
  ctx.fillStyle = "#221c38";
  ctx.beginPath();
  ctx.moveTo(0, 362);
  ctx.lineTo(80, 340);
  ctx.lineTo(150, 362);
  ctx.closePath();
  ctx.fill();
  // beach path
  ctx.fillStyle = "#8a6a4a";
  ctx.beginPath();
  ctx.moveTo(420, 652);
  ctx.lineTo(560, 500);
  ctx.lineTo(700, 500);
  ctx.lineTo(860, 652);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.ellipse(560 + (hash(i + 50) - 0.5) * 180, 520 + i * 16, 26, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  drawLighthouse(ctx, t, lit);
  // The lighthouse's long shadow, falling left across the beach.
  ctx.fillStyle = "rgba(10,8,20,0.35)";
  ctx.beginPath();
  ctx.moveTo(980, 545);
  ctx.lineTo(720, 652);
  ctx.lineTo(860, 652);
  ctx.lineTo(1030, 560);
  ctx.closePath();
  ctx.fill();
  // rowboat (upside down)
  ctx.fillStyle = "#7a4a30";
  ctx.beginPath();
  ctx.moveTo(310, 500);
  ctx.quadraticCurveTo(405, 440, 500, 500);
  ctx.lineTo(480, 508);
  ctx.quadraticCurveTo(405, 462, 330, 508);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#5a3423";
  ctx.fillRect(390, 452, 30, 8);
  // tide pool
  ctx.fillStyle = "#2a5a8a";
  ctx.beginPath();
  ctx.ellipse(195, 470, 85, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(245,239,224,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(195, 470, 70, 19, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#e8734a";
  ctx.beginPath();
  ctx.arc(170, 466, 4, 0, Math.PI * 2);
  ctx.arc(215, 474, 3, 0, Math.PI * 2);
  ctx.fill();
  // signpost
  ctx.fillStyle = "#4a2f1d";
  ctx.fillRect(858, 400, 10, 110);
  ctx.fillStyle = "#8a6a4a";
  ctx.fillRect(820, 392, 86, 22);
  ctx.fillRect(826, 420, 74, 20);
  ctx.fillStyle = "#1a1426";
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("LAMP ROOM", 826, 407);
  ctx.fillText("COTTAGE", 832, 434);
  // Pip on his post
  drawPip(ctx, 668, 330, t);
  // rain streaks
  ctx.strokeStyle = "rgba(200,210,255,0.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const rx = (hash(i + 700) * 1280 + t * 260) % 1280;
    const ry = (hash(i + 800) * 600 + t * 420) % 560 + 46;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 6, ry + 16);
    ctx.stroke();
  }
  // Wren
  drawWren(ctx, state.wren.x, CFG.GROUND_SHORE, state.wren.face, t, state.wren.walking);
}

function drawStudy(ctx, game) {
  const { state, time: t } = game;
  const f = state.flags;
  const P = CFG.PALETTE;
  // walls + floor
  const wall = ctx.createLinearGradient(0, 46, 0, 520);
  wall.addColorStop(0, "#7a5236");
  wall.addColorStop(1, "#5a3a24");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 46, 1280, 474);
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(0, 500, 1280, 152);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  for (let y = 520; y < 652; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }
  // window with rain + lightning
  ctx.fillStyle = "#1c2a44";
  ctx.fillRect(560, 90, 220, 170);
  ctx.strokeStyle = P.woodDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(560, 90, 220, 170);
  ctx.beginPath();
  ctx.moveTo(670, 90);
  ctx.lineTo(670, 260);
  ctx.moveTo(560, 175);
  ctx.lineTo(780, 175);
  ctx.stroke();
  ctx.strokeStyle = "rgba(200,210,255,0.5)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    const rx = 570 + hash(i + 900) * 200;
    const ry = 100 + ((hash(i + 950) * 140 + t * 300) % 140);
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 12);
    ctx.stroke();
  }
  if ((t % 9) < 0.18) {
    ctx.fillStyle = "rgba(255,255,220,0.18)";
    ctx.fillRect(560, 90, 220, 170);
  }
  // portrait (young Mara)
  ctx.fillStyle = "#d9a441";
  ctx.fillRect(130, 130, 120, 150);
  ctx.fillStyle = "#2b4a6e";
  ctx.fillRect(138, 138, 104, 134);
  ctx.fillStyle = "#eec9a8";
  ctx.beginPath();
  ctx.arc(190, 190, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6e4a8a";
  ctx.beginPath();
  ctx.moveTo(160, 272);
  ctx.lineTo(170, 216);
  ctx.lineTo(210, 216);
  ctx.lineTo(220, 272);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#3a2a1a";
  ctx.beginPath();
  ctx.arc(190, 176, 24, Math.PI, 0);
  ctx.fill();
  // desk
  ctx.fillStyle = P.wood;
  ctx.fillRect(280, 360, 480, 26);
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(290, 386, 20, 114);
  ctx.fillRect(730, 386, 20, 114);
  // drawer
  ctx.fillStyle = f.drawerOpen ? "#8a6a4a" : P.wood;
  ctx.fillRect(580, 386, 120, 60);
  ctx.strokeStyle = "#1a1426";
  ctx.lineWidth = 2;
  ctx.strokeRect(580, 386, 120, 60);
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.arc(640, 416, 5, 0, Math.PI * 2);
  ctx.fill();
  if (f.drawerOpen) {
    ctx.fillStyle = "#2a1a10";
    ctx.fillRect(586, 392, 108, 18);
  }
  // logbook (open book)
  ctx.fillStyle = "#f5efe0";
  ctx.beginPath();
  ctx.moveTo(440, 330);
  ctx.quadraticCurveTo(500, 316, 510, 332);
  ctx.quadraticCurveTo(520, 316, 580, 330);
  ctx.lineTo(580, 358);
  ctx.quadraticCurveTo(520, 344, 510, 358);
  ctx.quadraticCurveTo(500, 344, 440, 358);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#8a7a5a";
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(452, 336 + i * 7);
    ctx.lineTo(500, 336 + i * 7);
    ctx.moveTo(520, 336 + i * 7);
    ctx.lineTo(568, 336 + i * 7);
    ctx.stroke();
  }
  // desk lamp
  ctx.fillStyle = "#1a1426";
  ctx.fillRect(352, 330, 8, 30);
  ctx.beginPath();
  ctx.ellipse(356, 362, 26, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = f.lampLit ? "#ffe9a8" : "#3a3348";
  ctx.beginPath();
  ctx.moveTo(330, 332);
  ctx.lineTo(356, 296);
  ctx.lineTo(382, 332);
  ctx.closePath();
  ctx.fill();
  if (f.lampLit) {
    const g = ctx.createRadialGradient(356, 320, 4, 356, 320, 150);
    g.addColorStop(0, "rgba(255,220,130,0.5)");
    g.addColorStop(1, "rgba(255,220,130,0)");
    ctx.fillStyle = g;
    ctx.fillRect(200, 170, 320, 300);
  }
  // kettle + stove
  ctx.fillStyle = "#2c2438";
  ctx.fillRect(760, 400, 110, 14);
  ctx.fillStyle = "#3a3a44";
  ctx.beginPath();
  ctx.arc(815, 378, 30, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(785, 378, 60, 22);
  ctx.fillStyle = "#d9a441";
  ctx.fillRect(840, 356, 10, 20);
  if (f.teaServed) {
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(810 + i * 8, 356);
      ctx.quadraticCurveTo(806 + i * 8, 336, 812 + i * 8, 322);
      ctx.stroke();
    }
  }
  // rug
  ctx.fillStyle = "#7a3b3b";
  ctx.beginPath();
  ctx.ellipse(640, 560, 260, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f2c230";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(640, 560, 220, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  // stairs up (right) + door out (left)
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(1140, 280, 100, 220);
  ctx.fillStyle = "#8a6a4a";
  for (let i = 0; i < 6; i++) ctx.fillRect(1146, 300 + i * 30, 88, 12);
  ctx.fillStyle = "#4a2f1d";
  ctx.fillRect(20, 280, 90, 220);
  ctx.fillStyle = "#f2c230";
  ctx.beginPath();
  ctx.arc(96, 390, 4, 0, Math.PI * 2);
  ctx.fill();
  // Mara in her armchair
  drawMara(ctx, 1020, 470, t);
  // Wren
  drawWren(ctx, state.wren.x, CFG.GROUND_STUDY, state.wren.face, t, state.wren.walking);
}

function drawLampRoom(ctx, game) {
  const { state, time: t } = game;
  const f = state.flags;
  const P = CFG.PALETTE;
  // circular room walls
  const wall = ctx.createLinearGradient(0, 46, 0, 520);
  wall.addColorStop(0, "#2c2f4a");
  wall.addColorStop(1, "#1a1c30");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 46, 1280, 474);
  ctx.fillStyle = "#12121f";
  ctx.fillRect(0, 500, 1280, 152);
  // rivets
  ctx.fillStyle = "rgba(217,164,65,0.5)";
  for (let i = 0; i < 24; i++) ctx.fillRect(40 + i * 52, 70, 4, 4);
  // storm window with ship — bigger now, and the flare shows once time runs out
  ctx.fillStyle = "#1c2a44";
  ctx.fillRect(940, 140, 190, 170);
  ctx.strokeStyle = P.brass;
  ctx.lineWidth = 6;
  ctx.strokeRect(940, 140, 190, 170);
  ctx.fillStyle = "#2a5a8a";
  ctx.fillRect(950, 240, 170, 60);
  ctx.save();
  ctx.translate(1030, 258);
  ctx.scale(1.5, 1.5);
  ctx.translate(-1030, -258);
  ctx.fillStyle = "#101018";
  ctx.beginPath();
  ctx.moveTo(990, 258);
  ctx.lineTo(1070, 258);
  ctx.lineTo(1058, 272);
  ctx.lineTo(1002, 272);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(1024, 232, 4, 28);
  ctx.restore();
  // red buoy, seen through the storm window — a DIAMOND, three blinks per
  // cycle, low in the sea beside the ship. The white harbour light is a
  // CIRCLE, two blinks, high and far to the right: same sea, different
  // signal, and the lens answers the red one.
  const redBlink = blinkPhase(t, 3);
  const bx = 962, by = 266;
  if (redBlink) {
    const bg = ctx.createRadialGradient(bx, by, 2, bx, by, 30);
    bg.addColorStop(0, "rgba(255,74,61,0.7)");
    bg.addColorStop(1, "rgba(255,74,61,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(bx - 30, by - 30, 60, 60);
  }
  ctx.fillStyle = redBlink ? "#ff4a3d" : "#7a1a12";
  ctx.beginPath();
  ctx.moveTo(bx, by - 11);
  ctx.lineTo(bx + 11, by);
  ctx.lineTo(bx, by + 11);
  ctx.lineTo(bx - 11, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#2c2438";
  ctx.fillRect(bx - 5, by + 11, 10, 5);
  // white harbour light, seen through the storm window — two blinks per
  // cycle, steady as a heartbeat. Not the buoy: the lens wants the red one.
  const whiteBlink = blinkPhase(t, 2);
  if (whiteBlink) {
    const wg = ctx.createRadialGradient(1108, 196, 2, 1108, 196, 30);
    wg.addColorStop(0, "rgba(255,255,255,0.8)");
    wg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = wg;
    ctx.fillRect(1078, 166, 60, 60);
  }
  ctx.fillStyle = whiteBlink ? "#ffffff" : "#6a6a72";
  ctx.beginPath();
  ctx.arc(1108, 196, 7, 0, Math.PI * 2);
  ctx.fill();
  if (state.shipWaiting) {
    const fg = ctx.createRadialGradient(1000, 168, 2, 1000, 168, 26);
    fg.addColorStop(0, "rgba(255,74,61,0.9)");
    fg.addColorStop(1, "rgba(255,74,61,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(974, 142, 52, 52);
    ctx.strokeStyle = "#ff4a3d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(990, 168);
    ctx.lineTo(1010, 168);
    ctx.moveTo(1000, 158);
    ctx.lineTo(1000, 178);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(200,210,255,0.5)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const rx = 950 + hash(i + 1100) * 170;
    const ry = 150 + ((hash(i + 1150) * 140 + t * 320) % 140);
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 12);
    ctx.stroke();
  }
  // GREAT FRESNEL LENS (focal point, centre)
  // Three states: dark and dull before the wick, a small pilot glow once the
  // wick is lit, and full blaze only when the lever is pulled (or at the ending).
  // The beam to the sea exists ONLY in the last state.
  const cx = 755, cy = 300;
  const lit = f.wickLit;
  const beamOn = f.leverPulled || state.ending;
  const pilot = lit && !beamOn;
  if (beamOn) {
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 260);
    g.addColorStop(0, "rgba(255,233,168,0.75)");
    g.addColorStop(1, "rgba(255,233,168,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 260, cy - 260, 520, 520);
  } else if (pilot) {
    const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 120);
    g.addColorStop(0, "rgba(255,220,140,0.35)");
    g.addColorStop(1, "rgba(255,220,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 120, cy - 120, 240, 240);
  }
  ctx.fillStyle = "#3a2f1a";
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = beamOn ? "#ffe9a8" : pilot ? "#c9a854" : "#5a5a72";
  ctx.beginPath();
  ctx.arc(cx, cy, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#d9a441";
  ctx.lineWidth = 4;
  for (let r = 24; r <= 96; r += 24) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - 96, cy);
  ctx.lineTo(cx + 96, cy);
  ctx.moveTo(cx, cy - 96);
  ctx.lineTo(cx, cy + 96);
  ctx.stroke();
  // wick flame at lens centre-bottom — small pilot flame until the lever
  if (lit) {
    const fs = beamOn ? 1 : 0.55;
    ctx.fillStyle = "#ff9a3d";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 26 * fs);
    ctx.quadraticCurveTo(cx + 12 * fs, cy - 4 * fs, cx, cy + 8 * fs);
    ctx.quadraticCurveTo(cx - 12 * fs, cy - 4 * fs, cx, cy - 26 * fs);
    ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath();
    ctx.ellipse(cx, cy - 2, 5 * fs, 9 * fs, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // lens pedestal
  ctx.fillStyle = "#4a3a22";
  ctx.fillRect(cx - 60, cy + 96, 120, 24);
  ctx.fillRect(cx - 80, cy + 120, 160, 80);
  // crank (left)
  const crankX = 300, crankY = 380;
  ctx.fillStyle = "#4a3a22";
  ctx.fillRect(crankX - 10, crankY - 10, 20, 130);
  ctx.strokeStyle = "#d9a441";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(crankX, crankY, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 5;
  const rot = f.crankNotch * (Math.PI / 6) + (f.crankOiled ? Math.sin(t * 0.4) * 0.05 : 0);
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(crankX, crankY);
    ctx.lineTo(crankX + Math.cos(a) * 52, crankY + Math.sin(a) * 52);
    ctx.stroke();
  }
  ctx.fillStyle = "#d9a441";
  ctx.beginPath();
  ctx.arc(crankX, crankY, 12, 0, Math.PI * 2);
  ctx.fill();
  // handle knob at the end of one spoke, so the crank reads as turnable
  const knobX = crankX + Math.cos(rot) * 52;
  const knobY = crankY + Math.sin(rot) * 52;
  ctx.fillStyle = "#8a6a20";
  ctx.beginPath();
  ctx.arc(knobX, knobY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d9a441";
  ctx.beginPath();
  ctx.arc(knobX, knobY, 5, 0, Math.PI * 2);
  ctx.fill();
  // notch marks 1-2-3
  ctx.fillStyle = "#f5efe0";
  ctx.font = "bold 15px sans-serif";
  ctx.textAlign = "center";
  for (let n = 1; n <= 3; n++) {
    const a = -Math.PI / 2 + (n - 1) * 0.5;
    ctx.fillText(String(n), crankX + Math.cos(a) * 74, crankY + Math.sin(a) * 74 + 5);
  }
  ctx.textAlign = "left";
  // reservoir tank
  ctx.fillStyle = "#3a3a44";
  rr(ctx, 470, 400, 140, 90, 10);
  ctx.fill();
  ctx.fillStyle = f.reservoirFilled ? "#8a6a20" : "#22222a";
  ctx.fillRect(480, 420, 120, f.reservoirFilled ? 56 : 8);
  ctx.fillStyle = "#d9a441";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("OIL", 520, 412);
  // great lever (right)
  ctx.fillStyle = "#1a1a26";
  ctx.fillRect(1180, 300, 26, 170);
  const leverAngle = f.leverPulled ? -0.9 : 0.35;
  ctx.save();
  ctx.translate(1193, 460);
  ctx.rotate(leverAngle);
  ctx.fillStyle = "#d9a441";
  ctx.fillRect(-6, -150, 12, 150);
  // ridged grip, so the lever reads as something to grab
  ctx.fillStyle = "#1a1426";
  for (let gy = -142; gy < -30; gy += 16) ctx.fillRect(-6, gy, 12, 4);
  ctx.fillStyle = P.rust;
  ctx.beginPath();
  ctx.arc(0, -156, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // stairs down (left)
  ctx.fillStyle = "#1a1a26";
  ctx.fillRect(60, 400, 110, 100);
  ctx.fillStyle = "#8a6a4a";
  for (let i = 0; i < 4; i++) ctx.fillRect(66, 420 + i * 20, 98, 9);
  // sweeping beam once the lever is pulled (or at the ending) — never before
  if (beamOn) {
    const a = Math.sin(t * 0.7) * 0.6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const beam = ctx.createLinearGradient(0, 0, 520, 0);
    beam.addColorStop(0, "rgba(255,233,168,0.45)");
    beam.addColorStop(1, "rgba(255,233,168,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(520, -110);
    ctx.lineTo(520, 110);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  drawWren(ctx, state.wren.x, CFG.GROUND_LAMP, state.wren.face, t, state.wren.walking);
}

// ---------------------------------------------------------------- hotspots
function drawHotspots(ctx, game) {
  const { state, hover, focusedId, time: t } = game;
  const scene = SCENES[state.scene];
  for (const h of scene.hotspots) {
    const isHover = hover && hover.id === h.id;
    const isFocus = focusedId === h.id;
    const cx = h.x + h.w / 2;
    const cy = h.y + h.h / 2;
    const pulse = 0.5 + 0.3 * Math.sin(t * 3 + h.x);
    // dashed ring
    ctx.save();
    ctx.strokeStyle = isHover || isFocus ? "#f2c230" : `rgba(242,194,48,${0.36 + pulse * 0.3})`;
    ctx.lineWidth = isHover || isFocus ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, h.w / 2 + 6, h.h / 2 + 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // label pill above (or below if near the top)
    let labelY = h.y < 90 ? h.y + h.h + 8 : h.y - 30;
    const lx = Math.max(6, Math.min(1274 - 220, cx - 90));
    ctx.font = "bold 14px sans-serif";
    const tw = ctx.measureText(h.label).width;
    const pw = tw + 44;
    const px = Math.max(6, Math.min(1274 - pw, cx - pw / 2));
    // Never let a label hide under the OBJECTIVES panel (x 964..1264, y 56..158):
    // a pill that would intersect it drops below its hotspot instead.
    if (px < 1264 && px + pw > 964 && labelY < 158 && labelY + 26 > 56) {
      labelY = h.y + h.h + 8;
    }
    ctx.fillStyle = isHover || isFocus ? "#f2c230" : "rgba(16,12,28,0.88)";
    rr(ctx, px, labelY, pw, 26, 13);
    ctx.fill();
    ctx.strokeStyle = "#f2c230";
    ctx.lineWidth = 1.5;
    rr(ctx, px, labelY, pw, 26, 13);
    ctx.stroke();
    // icon
    ctx.fillStyle = isHover || isFocus ? "#1a1426" : "#f2c230";
    drawCursorIcon(ctx, h.kind === "talk" ? "talk" : h.kind === "machine" ? "gear" : h.kind === "examine" ? "eye" : "hand", px + 16, labelY + 13, 8);
    ctx.fillStyle = isHover || isFocus ? "#1a1426" : "#f5efe0";
    ctx.textBaseline = "middle";
    ctx.fillText(h.label, px + 30, labelY + 14);
  }
}

// ---------------------------------------------------------------- HUD
function drawTopBar(ctx, game) {
  const { state } = game;
  const scene = SCENES[state.scene];
  ctx.fillStyle = CFG.PALETTE.hudBg;
  ctx.fillRect(0, 0, 1280, CFG.TOPBAR_H);
  ctx.fillStyle = CFG.PALETTE.hudLine;
  ctx.fillRect(0, CFG.TOPBAR_H - 2, 1280, 2);
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 19px Georgia, serif";
  ctx.textBaseline = "middle";
  ctx.fillText(CFG.TITLE, 16, 24);
  ctx.fillStyle = "#f5efe0";
  ctx.font = "13px sans-serif";
  ctx.fillText(scene.chapter, 16, 40);
  // timer pill (right)
  const tt = timerText(state);
  ctx.font = "bold 16px sans-serif";
  const tw = ctx.measureText(tt).width + 28;
  ctx.fillStyle = state.shipWaiting ? "#c0392b" : "#2a5a8a";
  rr(ctx, 1280 - tw - 16, 8, tw, 30, 15);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(tt, 1280 - tw - 2, 24);
}

function drawObjectives(ctx, game) {
  const obs = objectives(game.state);
  const x = 964, y = 56, w = 300;
  const h = 30 + obs.length * 24;
  ctx.fillStyle = "rgba(16,12,28,0.82)";
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = "#f2c230";
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 10);
  ctx.stroke();
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 13px sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("OBJECTIVES", x + 12, y + 16);
  ctx.font = "14px sans-serif";
  obs.forEach((o, i) => {
    const oy = y + 36 + i * 24;
    ctx.fillStyle = o.done ? "#7dd87d" : "#f5efe0";
    ctx.fillText(o.done ? "✓" : "○", x + 12, oy);
    ctx.fillStyle = o.done ? "#9a9a8a" : "#f5efe0";
    ctx.fillText(o.label, x + 32, oy);
  });
}

function drawDialogueBar(ctx, game) {
  const { dlg } = game;
  if (!dlg || !dlg.current) return;
  const y = CFG.DIALOG_Y, h = CFG.DIALOG_H;
  ctx.fillStyle = "rgba(16,12,28,0.92)";
  rr(ctx, 16, y, 1248, h, 12);
  ctx.fill();
  ctx.strokeStyle = "#f2c230";
  ctx.lineWidth = 2;
  rr(ctx, 16, y, 1248, h, 12);
  ctx.stroke();
  // speaker portrait (mini)
  const who = dlg.current.who;
  const px = 36, py = y + 14;
  ctx.fillStyle = who === "Mara" ? "#6e4a8a" : who === "Pip" ? "#f5f5f0" : who === "Narrator" ? "#2a5a8a" : "#f2c230";
  rr(ctx, px, py, 64, 64, 8);
  ctx.fill();
  ctx.fillStyle = "#1a1426";
  ctx.font = "bold 26px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(who[0], px + 32, py + 40);
  ctx.textAlign = "left";
  // speaker name
  const colors = { Wren: "#f2c230", Mara: "#c9a7ff", Pip: "#ffffff", Narrator: "#9ab8d8" };
  ctx.fillStyle = colors[who] || "#f5efe0";
  ctx.font = "bold 16px sans-serif";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(who.toUpperCase(), 116, y + 26);
  // text
  ctx.fillStyle = "#f5efe0";
  ctx.font = "20px Georgia, serif";
  const lines = wrapText(ctx, dlg.current.text, 1080);
  lines.slice(0, 2).forEach((ln, i) => ctx.fillText(ln, 116, y + 54 + i * 26));
  // continue hint
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("▼ CLICK TO CONTINUE", 1248, y + h - 12);
  ctx.textAlign = "left";
}

function drawHintBar(ctx, game) {
  const { state } = game;
  if (game.dlg && game.dlg.current) return;
  // Keyboard focus (Tab) shows the same action preview a hover shows —
  // but only when the mouse isn't hovering a hotspot, so mouse behaviour
  // is unchanged. A live H hint still wins over the preview.
  let text = state.hint || CFG.MECHANIC;
  if (!state.hint && !game.hover && game.focusedId) {
    const h = hotspotById(state.scene, game.focusedId);
    if (h) text = actionLabel(state, h);
  }
  ctx.fillStyle = "rgba(16,12,28,0.78)";
  rr(ctx, 16, 548, 1248, 36, 10);
  ctx.fill();
  ctx.fillStyle = "#f2c230";
  ctx.font = "italic bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 640, 567);
  ctx.textAlign = "left";
}

function drawItemIcon(ctx, id, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#1a1426";
  ctx.fillStyle = "#1a1426";
  ctx.lineWidth = 2;
  if (id === "brass-key") {
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.4, 0);
    ctx.lineTo(s * 1.1, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.85, 0);
    ctx.lineTo(s * 0.85, s * 0.4);
    ctx.moveTo(s * 1.05, 0);
    ctx.lineTo(s * 1.05, s * 0.4);
    ctx.stroke();
  } else if (id === "oil-can") {
    ctx.fillRect(-s * 0.6, -s * 0.3, s * 1.1, s * 0.8);
    ctx.beginPath();
    ctx.moveTo(s * 0.5, -s * 0.2);
    ctx.lineTo(s * 1.1, -s * 0.7);
    ctx.lineTo(s * 1.1, -s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-s * 0.3, -s * 0.45, s * 0.25, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === "matches") {
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(-s * 0.6, -s * 0.5, s * 1.2, s * 1);
    ctx.fillStyle = "#f5efe0";
    ctx.fillRect(-s * 0.6, -s * 0.5, s * 1.2, s * 0.3);
    ctx.strokeStyle = "#f5efe0";
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, s * 0.1);
    ctx.lineTo(s * 0.3, s * 0.1);
    ctx.moveTo(-s * 0.3, s * 0.35);
    ctx.lineTo(s * 0.3, s * 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

function drawInventory(ctx, game) {
  const { state } = game;
  const y = CFG.INV_Y;
  ctx.fillStyle = "rgba(16,12,28,0.9)";
  ctx.fillRect(0, y, 1280, CFG.INV_H);
  ctx.fillStyle = "#f2c230";
  ctx.fillRect(0, y, 1280, 2);
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 13px sans-serif";
  ctx.textBaseline = "middle";
  // label above strip is too small; put INVENTORY at left inside strip
  ctx.fillText("INVENTORY", 16, y + 23);
  state.inventory.forEach((it, i) => {
    const sx = 130 + i * 150;
    const selected = state.selectedItem === it.id;
    ctx.fillStyle = selected ? "#f2c230" : "rgba(245,239,224,0.12)";
    rr(ctx, sx, y + 6, 140, 32, 8);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      rr(ctx, sx, y + 6, 140, 32, 8);
      ctx.stroke();
    }
    drawItemIcon(ctx, it.id, sx + 20, y + 22, 12);
    ctx.fillStyle = selected ? "#1a1426" : "#f5efe0";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(it.name + (it.count > 1 ? " ×" + it.count : ""), sx + 38, y + 23);
  });
  // keys hint, right side
  ctx.fillStyle = "#9a9a8a";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("1–6 select · TAB cycle · H hint · M mute · L log · ESC menu", 1264, y + 23);
  ctx.textAlign = "left";
}

function drawFooter(ctx) {
  ctx.fillStyle = "#1a1426";
  ctx.fillRect(0, CFG.FOOTER_Y, 1280, CFG.FOOTER_H);
  ctx.fillStyle = "#8a7f5a"; // dim gold: the content count sits below the game, not in it
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(CFG.FOOTER, 640, CFG.FOOTER_Y + 10);
  ctx.textAlign = "left";
}

function drawCursor(ctx, game) {
  const { mouse, hover, state } = game;
  if (!mouse || mouse.x < 0) return;
  const kind = hover ? (hover.kind === "talk" ? "talk" : hover.kind === "machine" ? "gear" : hover.kind === "examine" ? "eye" : "hand") : null;
  ctx.save();
  ctx.fillStyle = "rgba(242,194,48,0.95)";
  ctx.beginPath();
  ctx.arc(mouse.x, mouse.y, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#1a1426";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (kind) drawCursorIcon(ctx, kind, mouse.x, mouse.y, 9);
  else {
    ctx.fillStyle = "#1a1426";
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (hover) {
    const action = actionLabel(state, hover);
    ctx.font = "bold 13px sans-serif";
    const w = ctx.measureText(action).width + 18;
    const lx = Math.max(6, Math.min(1274 - w, mouse.x + 22));
    const ly = Math.max(50, mouse.y - 34);
    ctx.fillStyle = "rgba(16,12,28,0.92)";
    rr(ctx, lx, ly, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = "#f2c230";
    ctx.textBaseline = "middle";
    ctx.fillText(action, lx + 9, ly + 13);
  }
}

// ---------------------------------------------------------------- overlays
export function endingButtonRect() {
  return { x: 490, y: 520, w: 300, h: 56 };
}

function drawEnding(ctx, game) {
  const { state } = game;
  // Lighter veil than a full blackout: the lit lens and its beam stay
  // visible behind the ending text, so the shot reads as a triumph, not a void.
  ctx.fillStyle = "rgba(10,8,20,0.72)";
  ctx.fillRect(0, 0, 1280, 720);
  const glow = ctx.createRadialGradient(640, 330, 20, 640, 330, 420);
  glow.addColorStop(0, "rgba(242,194,48,0.28)");
  glow.addColorStop(1, "rgba(242,194,48,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("THE LIGHT IS LIT", 640, 150);
  ctx.fillStyle = "#f5efe0";
  ctx.font = "italic 20px Georgia, serif";
  ctx.fillText("The ship turns away from the rocks. The storm goes on — but the light holds.", 640, 195);
  // The moment first, bigger and brighter — then the numbers below it.
  const closing = endingClosingLine(state);
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "italic 22px Georgia, serif";
  ctx.fillText(closing, 640, 252);
  const mins = Math.floor(state.playSeconds / 60);
  const secs = Math.floor(state.playSeconds % 60);
  const stats = [
    `Puzzles solved: ${puzzlesSolved(state)} / 6`,
    `Time to light the lamp: ${mins}:${String(secs).padStart(2, "0")}`,
  ];
  ctx.fillStyle = "#f5efe0";
  ctx.font = "17px Georgia, serif";
  stats.forEach((s, i) => ctx.fillText(s, 640, 302 + i * 32));
  // Dialogue discovery — small and dim, below the story stats.
  const found = state.dialoguesFound.length;
  ctx.fillStyle = "#9a9a8a";
  ctx.font = "italic 15px Georgia, serif";
  ctx.fillText(`Dialogue lines found: ${found} / ${DIALOGUE_COUNT}`, 640, 302 + 2 * 32);
  const replay = endingReplayLine(state);
  if (replay) {
    ctx.fillText(replay, 640, 302 + 3 * 32);
  }
  const b = endingButtonRect();
  ctx.fillStyle = "#f2c230";
  rr(ctx, b.x, b.y, b.w, b.h, 12);
  ctx.fill();
  ctx.fillStyle = "#1a1426";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText("PLAY AGAIN", 640, b.y + 36);
  ctx.fillStyle = "#9a9a8a";
  ctx.font = "14px sans-serif";
  ctx.fillText("THE LANTERN KEEPER'S LAST LIGHT — thank you for playing.", 640, 640);
  ctx.textAlign = "left";
}

function drawPaused(ctx) {
  ctx.fillStyle = "rgba(10,8,20,0.8)";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 40px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("PAUSED", 640, 300);
  ctx.fillStyle = "#f5efe0";
  ctx.font = "18px Georgia, serif";
  ctx.fillText("ESC resume · M mute · R restart · TAB cycle hotspots · H hint", 640, 350);
  ctx.textAlign = "left";
}

function drawLog(ctx, game) {
  ctx.fillStyle = "rgba(10,8,20,0.92)";
  rr(ctx, 140, 90, 1000, 520, 12);
  ctx.fill();
  ctx.strokeStyle = "#f2c230";
  ctx.lineWidth = 2;
  rr(ctx, 140, 90, 1000, 520, 12);
  ctx.stroke();
  ctx.fillStyle = "#f2c230";
  ctx.font = "bold 20px Georgia, serif";
  ctx.fillText("DIALOGUE LOG  (L to close)", 170, 130);
  ctx.font = "16px Georgia, serif";
  const lines = game.state.log.slice(-16);
  lines.forEach((l, i) => {
    ctx.fillStyle = "#f2c230";
    ctx.fillText(l.who + ":", 170, 165 + i * 26);
    ctx.fillStyle = "#f5efe0";
    const t = wrapText(ctx, l.text, 800)[0] || "";
    ctx.fillText(t, 250, 165 + i * 26);
  });
}

// While Wren walks to a queued action, a small label above her head says
// what she is about to do — the same actionLabel the cursor and hint bar
// use. It vanishes the moment she arrives and the action runs. If a
// hotspot label pill would sit under it, the pill steps up clear of it.
function drawPendingLabel(ctx, game) {
  const { state } = game;
  if (!state.pendingAction || !state.wren.walking || state.ending || state.paused) return;
  const h = hotspotById(state.scene, state.pendingAction.hotspotId);
  if (!h) return;
  const scene = SCENES[state.scene];
  const text = "→ " + actionLabel(state, h);
  ctx.font = "bold 13px sans-serif";
  const w = ctx.measureText(text).width + 18;
  // Label rects of every hotspot pill, so this pill can step up clear of them.
  const labelRects = scene.hotspots.map((hh) => {
    let ly = hh.y < 90 ? hh.y + hh.h + 8 : hh.y - 30;
    ctx.font = "bold 14px sans-serif";
    const pw = ctx.measureText(hh.label).width + 44;
    const px = Math.max(6, Math.min(1274 - pw, hh.x + hh.w / 2 - pw / 2));
    if (px < 1264 && px + pw > 964 && ly < 158 && ly + 26 > 56) ly = hh.y + hh.h + 8;
    return { x: px, y: ly, w: pw, h: 26 };
  });
  ctx.font = "bold 13px sans-serif";
  let y = scene.ground - 126; // just above Wren's head
  for (let step = 0; step < 3; step++) {
    const x = Math.max(6, Math.min(1274 - w, state.wren.x - w / 2));
    const hit = labelRects.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + 24 > r.y);
    if (!hit) {
      ctx.fillStyle = "rgba(16,12,28,0.92)";
      rr(ctx, x, y, w, 24, 12);
      ctx.fill();
      ctx.strokeStyle = "#f2c230";
      ctx.lineWidth = 1.5;
      rr(ctx, x, y, w, 24, 12);
      ctx.stroke();
      ctx.fillStyle = "#f2c230";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + 9, y + 13);
      return;
    }
    y -= 30;
  }
}

// Gold pulsing ring where Wren is walking to (set by walkTo in main.js).
function drawMoveMarker(ctx, game) {
  const { state, time: t } = game;
  const m = game.moveMarker;
  if (!m || t > m.until || !state.wren.walking) return;
  const scene = SCENES[state.scene];
  const pulse = 1 + 0.18 * Math.sin(t * 10);
  ctx.save();
  ctx.strokeStyle = "rgba(242,194,48,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(m.x, scene.ground + 4, 13 * pulse, 6 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- main entry
export function render(ctx, game) {
  const { state } = game;
  ctx.clearRect(0, 0, CFG.W, CFG.H);
  ctx.textBaseline = "alphabetic";
  if (state.scene === "shore") drawShore(ctx, game);
  else if (state.scene === "study") drawStudy(ctx, game);
  else drawLampRoom(ctx, game);
  drawMoveMarker(ctx, game);
  drawPendingLabel(ctx, game);
  // At the ending the hotspots are dead: their label pills would only show
  // through the veil and collide with the ending text (the OIL RESERVOIR
  // pill sat exactly behind "Dialogue lines found"). Hide them; the lit
  // lens and beam carry the frame instead.
  if (!state.ending) drawHotspots(ctx, game);
  drawTopBar(ctx, game);
  drawObjectives(ctx, game);
  // At the ending there is no dialogue or hint to show; the bars would only
  // peek out from under the ending veil around the PLAY AGAIN button.
  if (!state.ending) {
    drawDialogueBar(ctx, game);
    drawHintBar(ctx, game);
  }
  drawInventory(ctx, game);
  drawFooter(ctx);
  drawCursor(ctx, game);
  if (state.showLog) drawLog(ctx, game);
  if (state.paused) drawPaused(ctx);
  if (state.ending) drawEnding(ctx, game);
}
