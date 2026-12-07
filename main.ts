// THE LANTERN KEEPER'S LAST LIGHT — hand-in program.
//
// What it does: takes the finished game (game/) and the four screenshots
// (screenshots/) out of this repository and lays them into the output
// directory, then asks the kit's vendored library to describe them in
// dossier.json. That is the whole job: no building, no downloading, no
// network, nothing generated at run time.
//
// Where it runs: Node 22, standard library only, inside the grader's
// sandbox. The sandbox starts the program with its working directory at
// the filesystem root and the repository mounted read-only somewhere else,
// so every path below is anchored on this file's own directory (or on the
// two environment overrides the kit documents), never on process.cwd().
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.MAKEFUN_BOT_DIR
  ? resolve(process.env.MAKEFUN_BOT_DIR)
  : HERE;
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR
  ? resolve(process.env.MAKEFUN_OUTPUT_DIR)
  : "/output";

const SCREENSHOT_RE = /\.(png|jpe?g)$/i;

function abort(reason: string): never {
  console.error(`hand-in failed: ${reason}`);
  process.exit(1);
}

function mustBeDir(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    abort(`${label} is missing (looked for ${path})`);
  }
}

function listShots(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => !name.startsWith("."))
    .sort();
}

function handIn(): void {
  const gameDir = join(REPO_ROOT, "game");
  const shotsDir = join(REPO_ROOT, "screenshots");
  mustBeDir(gameDir, "game/");
  mustBeDir(shotsDir, "screenshots/");
  if (!existsSync(join(gameDir, "index.html"))) {
    abort("game/index.html is missing");
  }

  const shots = listShots(shotsDir);
  if (shots.length < 3 || shots.length > 4) {
    abort(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
  }
  for (const shot of shots) {
    if (!SCREENSHOT_RE.test(shot)) {
      abort(`screenshots/${shot} is not a PNG or JPEG`);
    }
    if (!statSync(join(shotsDir, shot)).isFile()) {
      abort(`screenshots/${shot} is not a regular file`);
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });
  // Empty the output first: a leftover file from an earlier run must never
  // ride along, or the two grader runs would disagree with each other.
  for (const entry of readdirSync(OUT_DIR)) {
    rmSync(join(OUT_DIR, entry), { recursive: true, force: true });
  }
  cpSync(gameDir, join(OUT_DIR, "game"), { recursive: true });
  cpSync(shotsDir, join(OUT_DIR, "screenshots"), { recursive: true });

  // The dossier is whatever the kit library writes from the files we just
  // laid down; the gate rebuilds it the same way and compares byte for byte.
  const dossier = buildDossier(OUT_DIR, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(OUT_DIR, "dossier.json"), dossier);
  console.log(
    `hand-in complete: game/ + ${shots.length} screenshots + dossier.json (${dossier.length} bytes) in ${OUT_DIR}`,
  );
}

handIn();
