// config.js — constants for THE LANTERN KEEPER'S LAST LIGHT.
// One job: every tunable number, colour and count in one place.
export const CFG = {
  W: 1280,
  H: 720,
  WALK_SPEED: 1000, // px per second — crossing the scene takes ~1.1 s max
  STORM_SECONDS: 600, // 10:00 countdown; story pressure only, never a fail state
  TITLE: "THE LANTERN KEEPER'S LAST LIGHT",
  SUBTITLE: "3 SCENES · 6 PUZZLES · 2 NPCS · 53 DIALOGUE LINES",
  FOOTER: "3 SCENES · 6 PUZZLES · 2 NPCS · 53 DIALOGUE LINES · 20 HOTSPOTS",
  MECHANIC: "CLICK TO WALK · TALK · USE — THE STORY IS THE PUZZLE",
  VERSION: "lantern-1",
  PALETTE: {
    ink: "#1a1426",
    paper: "#f5efe0",
    gold: "#f2c230",
    rust: "#c0392b",
    seaDeep: "#16324f",
    seaMid: "#2a5a8a",
    skyTop: "#2b1b4d",
    skyMid: "#7a3b6e",
    skyLow: "#e8734a",
    wood: "#6b4a2f",
    woodDark: "#4a2f1d",
    brass: "#d9a441",
    hudBg: "rgba(16,12,28,0.88)",
    hudLine: "#f2c230",
  },
  // Layout bands (canvas 1280x720)
  TOPBAR_H: 46,
  SCENE_TOP: 46,
  GROUND_SHORE: 512,
  GROUND_STUDY: 500,
  GROUND_LAMP: 500,
  DIALOG_Y: 548,
  DIALOG_H: 96,
  INV_Y: 652,
  INV_H: 44,
  FOOTER_Y: 700,
  FOOTER_H: 20,
};
