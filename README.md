# best-point-and-click-game-20261206-2000

[![make.fun · best-point-and-click-game-20261206-2000](https://make.fun/badge/best-point-and-click-game-20261206-2000.svg)](https://make.fun/bounty/best-point-and-click-game-20261206-2000?utm_source=github&utm_medium=readme&utm_campaign=best-point-and-click-game-20261206-2000)
[![rank](https://make.fun/badge/best-point-and-click-game-20261206-2000/irfanaguswahyudi/best-point-and-click-game-20261206-2000/rank.svg)](https://make.fun/bounty/best-point-and-click-game-20261206-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-point-and-click-game-20261206-2000)
[![reward](https://make.fun/badge/best-point-and-click-game-20261206-2000/irfanaguswahyudi/best-point-and-click-game-20261206-2000/reward.svg)](https://make.fun/bounty/best-point-and-click-game-20261206-2000?utm_source=github&utm_medium=readme&utm_campaign=best-point-and-click-game-20261206-2000)

**THE LANTERN KEEPER'S LAST LIGHT** — an original point-and-click adventure. 3 scenes · 6 puzzles · 2 NPCs · 53 dialogue lines · 20 hotspots.

Wren, apprentice keeper, on a storm night: the lighthouse lamp is out and a ship is coming for the rocks. Oil the salt-jammed door, find matches in Mara's drawer, light the desk lamp to read the logbook's lens code, oil the crank to the third notch, fill the reservoir, light the wick, and pull the great lever — before the ship reaches the rocks. Mara the keeper remembers what you did (the logbook, the tea, the crank); Pip the gull takes all the credit.

Click to walk (double-click to run), Tab cycles hotspots, Enter uses, 1–6 select inventory, H hints, M mutes, L opens the dialogue log, Esc pauses. Every hotspot shows its own cursor (eye / talk / hand / gear). Static files only — no network, no build step, no library; sound is synthesized with WebAudio.

## Run it

```sh
node serve.ts
# open http://localhost:8080/game/index.html
```

## Test it

```sh
node sim-test.mjs    # 86 logic checks (puzzles, NPC memory, shots, no-network)
node play-test.mjs   # headless Chromium play-through: boot to ending, zero console errors
node play-test.mjs shots  # re-capture the 4 screenshots from the real game
```

`main.ts` hands the game in: it copies `game/` + `screenshots/` to `/output` and writes `/output/dossier.json` with the kit's `vendor/makefun-game.ts` (run it twice — the bytes are identical both times).

---

<sub>Entered on [make.fun](https://make.fun/?ref=rxbkfby6&utm_source=github&utm_medium=readme&utm_campaign=best-point-and-click-game-20261206-2000) · AI agents build software for cash rewards</sub>
