# Liege of Swarms

A fair, free-to-play, zero-microtransaction base-building and raid simulation web app inspired by Clash of Clans. Progression is deterministic and stored locally in the browser (`localStorage` with base64 JSON export/import), with no account logins, no backend database, and no pay-to-win speedups.

## Tech Stack

- **Simulation Core:** [Blood](https://blood-lang.org) ([github.com/anomalyco/blood](https://github.com/anomalyco/blood)) compiled to [WebAssembly](https://webassembly.org) (`wasm32-unknown-unknown` `cdylib`) via [LLVM / Clang / wasm-ld](https://llvm.org). Uses Blood's typed effects (`SimClock`, `SimRng`), compile-time ownership checks, `std.Tape` property tests, and finite-state invariant verification (`blood check`, `blood lint`, `blood test --tag verify`).
- **Web Frontend:** [TypeScript](https://www.typescriptlang.org), [HTML5 Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) (2.5D isometric nearest-neighbor pixel-art rendering with `imageSmoothingEnabled = false` and `image-rendering: pixelated`), and [Tailwind CSS](https://tailwindcss.com).
- **Pixel-Art Asset Pipeline:** [Python 3](https://www.python.org) pure-stdlib PNG generator producing 40 cohesive earthy-fantasy 2.5D isometric 3/4 perspective sprites (including forest pines and meadow boulders) wired through a single central JSON manifest (`web/assets/manifest.json`).
- **Sound Effects:** 23 curated [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) audio assets from [Kenney.nl](https://kenney.nl/assets?q=audio) (RPG Audio, Impact Sounds, Interface Sounds, and Music Jingles) played through a throttled Web Audio `SoundManager` (`web/src/audio.ts`) with pitch randomization, mute toggle, and volume slider.
- **Persistence:** Browser `localStorage` with portable base64 JSON export/import and zero backend servers.

## Features

- **Classic Clash-Inspired Contextual UI:** Full-bleed edge-to-edge 2.5D isometric village canvas with clean floating corner HUD overlays (Core/Builders/Capacity, Gold/Elixir, Milestones, Attack, Shop, SFX, Save). Management screens (`Awakening Chamber`, `Army Capacity & Bench`, `Transcendent Shrine`, `Totem Forge`, `Core Tiers`, and `Building Info`) remain hidden until their specific building is clicked.
- **Building Relocation & Fair Real-Time Upgrades (Core 1-7):** Relocate existing buildings freely across valid grass tiles (with live isometric green/red ghost previews and trap/building collision checks) and run deterministic Gold/Elixir timed upgrades via `elapsed = now - last_saved_timestamp` with zero gem speedups.
- **Awakening Chamber (Unit Laboratory):** Dedicated research building that levels up Units (`1..=7`, capped by Awakening Chamber and Core level) in a single-slot research queue running independently from builders, automatically updating Bench and Raid stats on completion.
- **The Bench (Capped Passive Buffs):** Assign Units to unlocked Bench slots (`1..=4` across Core 1-7) for modest, hard-capped passive HP and Attack Power bonuses (`+12.0%` max HP and `+12.0%` max ATK), applied live in raid combat and displayed next to base unit stats and Capacity.
- **Balanced Unit Roster & Defense-Targeting AI:** All 7 Units (`Heretics`, `Sharpshooter`, `Crusader`, `Cavalry Knights`, `Brutes`, `Gryphon`, `Wyrm`) are verified across levels 1-7 for monotonic scaling and clear tank vs glass-cannon tradeoffs. `Crusader`, `Brutes`, and `Gryphon` prioritize revealed Defenses first, `Cavalry Knights` smash through walls, and `Brutes` take `1.75x` damage from mythical defenses (`Mythical Thorns`, `Mystical Elve's Watchtower`, `Wrathful Orb`).
- **7 Singleplayer Campaigns & 3 Milestones (Core 1 through Core 7):** Pre-determined strategy fortresses (`Outpost of Thorns`, `Wallbreaker's Gate`, `Skyguard Bastion`, `Briar Hollow`, `Spire of the Elven Watch`, `Crucible of the Wrathful Orb`, and `Citadel of the Swarm Liege`) awarding up to 3 Milestones per raid (`50% Destruction`, `Core Down`, and `Full Clear` at 100%) with a Victory / Defeat summary screen and fair Gold/Elixir rewards.
- **2.5D Isometric Clearing & Stutter-Free Live Raids:** Clash of Clans style `2:1` isometric diamond perspective with 2.5D 3/4 sprites, elevated plinths, seamless frustum-culled meadow and pine forest backdrop with zero black edges at any zoom level, hoisted per-raid navigation grids with waypoint caching, stutter-free mid-battle unit deployment, all 4 Traps, all 6 Totems, all 4 Transcendents (strictly 1 per raid), smooth 60 FPS keyframe interpolation, and `prefers-reduced-motion` support.

## Architecture

- `/core`: Blood simulation core compiled to `web/wasm/liege_core.wasm`.
  - `effects.blood`: Swappable `SimClock` / `MockClockControl` and deterministic `SeededRng`.
  - `domain.blood`: 40x40 grid primitives, Core 1-7 progression tiers, 7 Defenses, 4 Traps, 5 Offense Buildings (including `AwakeningChamber`), balanced 7 Units, 6 Totems, and 4 Transcendents.
  - `bench.blood`: Capped Bench passive buff calculator and rounding-safe basis-point scaling.
  - `state.blood`: Building placement/relocation/collision (including trap checks), 256-building cap, timed building upgrades, Awakening Chamber research queue, offline elapsed-time progression, and invariant validation.
  - `pathfinding.blood`: Deterministic 40x40 A* pathfinding (`Ground`, `WallBreaker`, `Airborne`).
  - `combat.blood`: Tick-based deterministic raid simulation engine with hoisted navigation grids, per-actor waypoint caching, Milestone scoring (`50%`, `Core Down`, `Full Clear`), and compact `RaidReplay` frames.
  - `campaign.blood`: 7 pre-determined singleplayer campaign bases and fair Milestone reward claiming.
  - `wasm_abi.blood`: Numeric and JSON `@export` WASM boundary (`liege_*`, including `liege_move_building_json`).
  - `core_tests.blood`, `combat_tests.blood`, `verify_tests.blood`: Unit, property, replay, and exhaustive balance/invariant verification suites.
- `/web`: TypeScript + HTML5 Canvas + Tailwind CSS app, 40 2.5D pixel-art sprites (`web/assets/manifest.json`), and 23 CC0 Kenney audio files (`web/assets/sfx/manifest.json`).
- `/scripts`: `build.ps1` (full sprite, Blood, WASM, and TypeScript build) and `generate_sprites.py`.

## Build, Verify, and Run Locally

Build everything (sprites, `blood check`, `blood lint`, `blood test`, `blood test --tag verify`, WASM, and TypeScript):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
```

Run the web app locally with explicit `application/wasm` and audio MIME support:

```powershell
cd web
npm install
npm run build
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=process.cwd();const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.wasm':'application/wasm','.svg':'image/svg+xml','.ogg':'audio/ogg','.wav':'audio/wav'};http.createServer((req,res)=>{const clean=decodeURIComponent((req.url||'/').split('?')[0]);const rel=clean==='/'?'index.html':clean.replace(/^\/+/,'');const file=path.resolve(root,rel);if(!file.startsWith(root)){res.writeHead(403);res.end('Forbidden');return;}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end('Not found');return;}res.writeHead(200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);});}).listen(5173,'127.0.0.1',()=>console.log('Serving http://127.0.0.1:5173/'));"
```

Then open `http://127.0.0.1:5173/` in your browser.

## Swapping Pixel-Art Assets

Replace any PNG in `web/assets/sprites/` or update its entry in `web/assets/manifest.json`. The renderer loads all 40 sprites exclusively through manifest keys so custom pixel art can be swapped in with zero code changes.

## Git Workflow

- Branches: `dev` and `main` only. Active development runs on `dev`.
- Task flow: Issue -> PR (`dev` to `main`) -> Code Review -> Merge -> Update Docs.
- Commits: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
