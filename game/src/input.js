// input.js — mouse + keyboard input, hotspot cycling, cursor kinds.
// One job: turn raw events into game actions. The game logic lives in main.js;
// this file only decides WHAT was pointed at / pressed and calls back.
import { CFG } from "./config.js";

export const CURSOR_KIND = {
  examine: "eye",
  talk: "talk",
  take: "hand",
  use: "hand",
  machine: "gear",
};

// Convert a mouse event on the (CSS-scaled) canvas to 1280x720 canvas coords.
export function eventToCanvas(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * CFG.W,
    y: ((e.clientY - r.top) / r.height) * CFG.H,
  };
}

export function hotspotAt(hotspots, x, y) {
  return hotspots.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) || null;
}

export function inventorySlotAt(x, y, count) {
  // Inventory strip: slots start x=16, each 150px wide, y INV_Y..INV_Y+INV_H.
  if (y < CFG.INV_Y || y > CFG.INV_Y + CFG.INV_H) return -1;
  const i = Math.floor((x - 16) / 150);
  return i >= 0 && i < count ? i : -1;
}

// Attach listeners. callbacks:
//   onMove(x,y), onClick(x,y), onDoubleClick(x,y), onKey(key),
//   onInventoryClick(index), onDialogueClick(), onEndingClick(x,y)
export function attachInput(canvas, callbacks) {
  let lastClick = 0;
  let lastPos = null;

  canvas.addEventListener("mousemove", (e) => {
    const p = eventToCanvas(canvas, e);
    callbacks.onMove(p.x, p.y);
  });
  canvas.addEventListener("mouseleave", () => callbacks.onMove(-1, -1));

  canvas.addEventListener("click", (e) => {
    const p = eventToCanvas(canvas, e);
    const now = performance.now();
    const isDouble = lastPos && now - lastClick < 350 &&
      Math.hypot(p.x - lastPos.x, p.y - lastPos.y) < 24;
    lastClick = now;
    lastPos = p;
    if (isDouble) callbacks.onDoubleClick(p.x, p.y);
    else callbacks.onClick(p.x, p.y);
  });

  window.addEventListener("keydown", (e) => {
    // Ignore repeats for Tab cycling; allow the game to decide.
    if (["Tab", "Space", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault();
    callbacks.onKey(e.key);
  });

  return { detach() {} };
}

// Keyboard cycling: Tab / Shift-Tab move focus through hotspots.
export function cycleFocus(hotspots, currentId, dir) {
  if (!hotspots.length) return null;
  const idx = hotspots.findIndex((h) => h.id === currentId);
  const next = idx < 0 ? (dir > 0 ? 0 : hotspots.length - 1)
    : (idx + dir + hotspots.length) % hotspots.length;
  return hotspots[next];
}
