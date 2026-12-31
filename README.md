# Liege of Swarms

A fair, free-to-play, zero-microtransaction base-building and raid simulation web app inspired by Clash of Clans. Progression is deterministic and stored locally in the browser (`localStorage` with base64 JSON export/import), with no account logins, no backend database, and no pay-to-win speedups.

## Tech Stack

- **Simulation Core:** [Blood](https://blood-lang.org) ([github.com/anomalyco/blood](https://github.com/anomalyco/blood)) compiled to [WebAssembly](https://webassembly.org) (`wasm32-unknown-unknown` `cdylib`) via [LLVM / Clang / wasm-ld](https://llvm.org). Uses Blood's typed effects (`SimClock`, `SimRng`), compile-time ownership checks, `std.Tape` property tests, and finite-state invariant verification (`blood check`, `blood lint`, `blood test --tag verify`).
- **Web Frontend:** [TypeScript](https://www.typescriptlang.org), [HTML5 Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) (2.5D isometric nearest-neighbor pixel-art rendering with `imageSmoothingEnabled = false` and `image-rendering: pixelated`), and [Tailwind CSS](https://tailwindcss.com).
- **Pixel-Art Asset Pipeline:** [Python 3](https://www.python.org) pure-stdlib PNG generator producing 40 cohesive earthy-fantasy sprites (including forest pines and meadow boulders) wired through a single central JSON manifest (`web/assets/manifest.json`).
- **Persistence:** Browser `localStorage` with portable base64 JSON export/import and zero backend servers.

## Features

- **Fair Real-Time Upgrades (Core 1-7):** Every building (Citadel Core, all 7 Defenses, all 5 Offense Buildings, and Stone Walls) has deterministic Gold/Elixir costs and real-time upgrade timers calculated via `elapsed = now - last_saved_timestamp` with zero gem speedups.
- **Awakening Chamber (Unit Laboratory):** Dedicated research building that levels up Units (`1..=7`, capped by Awakening Chamber and Core level) in a single-slot research queue running independently from builders, automatically updating Bench and Raid stats on completion.
- **The Bench (Capped Passive Buffs):** Assign Units to unlocked Bench slots (`1..=4` across Core 1-7) for modest, hard-capped passive HP and Attack Power bonuses (`+12.0%` max HP and `+12.0%` max ATK), applied live in raid combat and displayed next to base unit stats.
- **Balanced Unit Roster:** All 7 Units (`Heretics`, `Sharpshooter`, `Crusader`, `Cavalry Knights`, `Brutes`, `Gryphon`, `Wyrm`) are verified across levels 1-7 for monotonic scaling and clear tank vs glass-cannon tradeoffs, with `Brutes` taking `1.75x` damage from mythical defenses (`Mythical Thorns`, `Mystical Elve's Watchtower`, `Wrathful Orb`).
- **7 Singleplayer Campaigns (Core 1 through Core 7):** Pre-determined strategy fortresses (`Outpost of Thorns`, `Wallbreaker's Gate`, `Skyguard Bastion`, `Briar Hollow`, `Spire of the Elven Watch`, `Crucible of the Wrathful Orb`, and `Citadel of the Swarm Liege`) with base previews, tactical hints, star tracking (`0..=3`), and fair Gold/Elixir rewards.
- **2.5D Isometric Clearing & Seamless Camera:** Clash of Clans style `2:1` isometric diamond perspective with depth-sorted buildings, elevated ground plinths, animated pixel-art sprites, cursor-anchored zoom, and an infinite frustum-culled meadow and pine forest backdrop with zero black edges at any zoom level.
- **Autonomous Raid AI & Deterministic Replays:** Clicking the battlefield in Raid mode deploys Units, Transcendents, and Totems directly into live autonomous combat powered by 40x40 A* pathfinding around walls, target preference locks, melee impact sparks, seeded PRNG replays, all 4 Traps, all 6 Totems, all 4 Transcendents (strictly 1 deployed per raid), smooth 60 FPS keyframe interpolation, Play/Pause/Speed/Scrubber controls, and `prefers-reduced-motion` support.

## Architecture

- `/core`: Blood simulation core compiled to `web/wasm/liege_core.wasm`.
  - `effects.blood`: Swappable `SimClock` / `MockClockControl` and deterministic `SeededRng`.
  - `domain.blood`: 40x40 grid primitives, Core 1-7 progression tiers, 7 Defenses, 4 Traps, 5 Offense Buildings (including `AwakeningChamber`), balanced 7 Units, 6 Totems, and 4 Transcendents.
  - `bench.blood`: Capped Bench passive buff calculator and rounding-safe basis-point scaling.
  - `state.blood`: Building placement/collision, 256-building cap, timed building upgrades, Awakening Chamber research queue, offline elapsed-time progression, and invariant validation.
  - `pathfinding.blood`: Deterministic 40x40 A* pathfinding (`Ground`, `WallBreaker`, `Airborne`).
  - `combat.blood`: Tick-based deterministic raid simulation engine with compact `RaidReplay` frames.
  - `campaign.blood`: 7 pre-determined singleplayer campaign bases and fair star reward claiming.
  - `wasm_abi.blood`: Numeric and JSON `@export` WASM boundary (`liege_*`).
  - `core_tests.blood`, `combat_tests.blood`, `verify_tests.blood`: Unit, property, replay, and exhaustive balance/invariant verification suites.
- `/web`: TypeScript + HTML5 Canvas + Tailwind CSS app and 40 pixel-art sprites referenced via `web/assets/manifest.json`.
- `/scripts`: `build.ps1` (full sprite, Blood, WASM, and TypeScript build) and `generate_sprites.py`.

## Build, Verify, and Run Locally

Build everything (sprites, `blood check`, `blood lint`, `blood test`, `blood test --tag verify`, WASM, and TypeScript):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
```

Run the web app locally with explicit `application/wasm` MIME support:

```powershell
cd web
npm install
npm run build
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=process.cwd();const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.wasm':'application/wasm','.svg':'image/svg+xml'};http.createServer((req,res)=>{const clean=decodeURIComponent((req.url||'/').split('?')[0]);const rel=clean==='/'?'index.html':clean.replace(/^\/+/,'');const file=path.resolve(root,rel);if(!file.startsWith(root)){res.writeHead(403);res.end('Forbidden');return;}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end('Not found');return;}res.writeHead(200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);});}).listen(5173,'127.0.0.1',()=>console.log('Serving http://127.0.0.1:5173/'));"
```

Then open `http://127.0.0.1:5173/` in your browser.

## Swapping Pixel-Art Assets

Replace any PNG in `web/assets/sprites/` or update its entry in `web/assets/manifest.json`. The renderer loads all 40 sprites exclusively through manifest keys so custom pixel art can be swapped in with zero code changes.

## Git Workflow

- Branches: `dev` and `main` only. Active development runs on `dev`.
- Task flow: Issue -> PR (`dev` to `main`) -> Code Review -> Merge -> Update Docs.
- Commits: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
