# Liege of Swarms

[![Live Demo on Vercel](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://liege-of-swarms.vercel.app)
[![Blood](https://img.shields.io/badge/Blood-0.0.28-9B1B30?style=for-the-badge)](https://github.com/anomalyco/blood)
[![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white)](https://webassembly.org)
[![LLVM](https://img.shields.io/badge/LLVM%20%2F%20Clang-262D3A?style=for-the-badge&logo=llvm&logoColor=white)](https://llvm.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![HTML5 Canvas](https://img.shields.io/badge/HTML5%20Canvas-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Python 3](https://img.shields.io/badge/Python%203-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org)
[![OpenGameArt CC0 Audio](https://img.shields.io/badge/SFX-OpenGameArt%20CC0-3E9148?style=for-the-badge)](https://opengameart.org)

Play live at **[liege-of-swarms.vercel.app](https://liege-of-swarms.vercel.app)**.

A fair, free-to-play, zero-microtransaction base-building and raid simulation web app inspired by Clash of Clans. Progression is deterministic and stored locally in the browser (`localStorage` with base64 JSON export/import), with no account logins, no backend database, and no pay-to-win speedups.

## Tech Stack

- **Simulation Core:** [Blood](https://blood-lang.org) ([github.com/anomalyco/blood](https://github.com/anomalyco/blood)) compiled to [WebAssembly](https://webassembly.org) (`wasm32-unknown-unknown` `cdylib`) via [LLVM / Clang / wasm-ld](https://llvm.org). Uses Blood's typed effects (`SimClock`, `SimRng`), compile-time ownership checks, `std.Tape` property tests, and finite-state invariant verification (`blood check`, `blood lint`, `blood test --tag verify`).
- **Web Frontend:** [TypeScript](https://www.typescriptlang.org), [HTML5 Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) (2.5D isometric nearest-neighbor pixel-art rendering with `imageSmoothingEnabled = false`, `image-rendering: pixelated`, and screen-space frustum culling), and [Tailwind CSS](https://tailwindcss.com).
- **Pixel-Art Asset Pipeline:** [Python 3](https://www.python.org) pure-stdlib PNG/ICO generators (`scripts/generate_sprites.py` and `scripts/generate_icon.py`, guided by the installed `create-game-assets` pixel-art skill) producing 173 earthy-fantasy 2.5D isometric 3/4 perspective sprites (including distinct Level 1 through Level 7 visual upgrades for all 18 buildings: 126 level sprites, 18 base sprites, 3 Archivist Vex tutorial portraits, and 26 unit, hero, trap, totem, and environment sprites) plus a crisp pixel-art Crystal Core shield crest (`logo.png`, multi-size favicons, and `favicon.ico`) wired through a single central JSON manifest (`web/assets/manifest.json` v6).
- **Audio (BGM & SFX):** 2 looping [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) medieval BGM tracks (`Medieval: Market Day` for Village mode and `Cavern and Blade` for Battle mode, with smooth crossfade and independent on-HUD Audio Mixer `VOL` sliders + mute toggles) plus 25 auditioned CC0 OpenGameArt combat, war-horn, siege, conquest fanfare, and Undertale-style dialogue blip SFX files from [OpenGameArt.org](https://opengameart.org) managed in `web/src/audio.ts`.
- **Persistence:** Browser `localStorage` with portable `.json` save file download/upload and Base64 export/import, with zero account logins and zero backend servers.

## Features

- **Interactive Gameplay Tutorial (Clash-Style Flow + Undertale Dialogue Box):** Guided 7-step playable walkthrough hosted by **Archivist Vex** (`web/src/tutorial.ts`) inside a classic pitch-black, white-bordered Undertale-style dialogue box with animated 48x48 pixel portraits, character-by-character typewriter reveal, retro speech blips, UI spotlight rings (including manual strategic troop deployment directly from the Units tray), skip option, and on-demand replay from Save & Settings.
- **Classic Clash-Inspired Contextual UI & Unified Fantasy Typography:** Full-bleed edge-to-edge 2.5D isometric village canvas paired with a single unified fantasy serif font (`Alegreya` with lining tabular numerals), custom pixel-art Liege of Swarms Crystal Core crest & multi-size favicons, and clean floating corner HUD overlays (Core/Builders/Capacity, Swarm Tokens & Swarm Essence storage bars, Runic Milestones, Attack, Shop, Layout, BGM, SFX, Audio Mixer `VOL` sliders, Save). Management screens (`Awakening Chamber`, `Army Capacity & Bench`, `Transcendent Shrine`, `Totem Forge`, `Core Tiers`, and `Building Info`) remain hidden until their specific building is clicked.
- **Loot Storage Caps & Resource Vaults (Token Vault & Essence Vessel):** Blood core strictly enforces Swarm Tokens and Swarm Essence storage limits (Crystal Core base capacity plus completed **Token Vault** and **Essence Vessel** levels 1-7) across both passive offline income and campaign rewards so players expand storage as they progress without overflowing.
- **Blood-Driven Progression, Paid Construction, Instant Walls, Consecutive Wall-Row Dragging & 2-Day Max Timers (Core 1-7):** No free builds: every structure (18 buildings total, including **Brimstone Brazier** anti-swarm splash cauldrons and mythical **Frost Obelisk** crystal spires) has Swarm Tokens / Swarm Essence build costs, per-Core unlock levels and max counts, and builder construction timers (Stone Walls build and upgrade instantly for Swarm Tokens without requiring a builder; clicking any placed Wall displays glowing golden directional arrows you can drag or tap to extend consecutive wall rows rapidly, and Shop wall placement also supports straight-row dragging). All build, upgrade, and awakening timers scale fairly up to a verified 48-hour (2-day) hard cap at Core 7 via `elapsed = now - last_saved_timestamp` with zero gem speedups.
- **Clash-Style Village Layout Editor & Accurate 2.5D Hitboxes:** Dedicated Layout Editor mode with direct drag-and-drop repositioning for placed buildings and traps, non-destructive draft editing, `Remove All`, `Stash`, grouped Unplaced Stash Tray for continuous Wall and building placement, `Reset`, and atomic Blood-validated `Save Layout` (`liege_apply_layout_json` with ABI cache validation). Outside Layout mode, Village mode preserves click-to-select + `Move`. Front-to-back 2.5D visual + isometric diamond picking (`pickBuildingAtScreen`), warm gold hover aim lock, and footprint-centered dragging make targeting and moving buildings effortless.
- **Army Capacity Limits & Core 4+ Transcendents:** Blood core computes and strictly enforces total Army Capacity (Crystal Core base + completed Hub bonuses), Totem Capacity, spaced-out Unit unlocks (Core 1 through Core 6), and Transcendent unlocks starting at Core 4 (`Krypton` C4, `Euphenia` C5, `Midas` C6, `Count Raatid` C7) with strictly 1 Transcendent per battle.
- **Awakening Chamber (Unit Laboratory):** Dedicated research building (unlocked at Core 2) that levels up unlocked Units (`1..=7`, capped by Awakening Chamber and Core level) in a single-slot research queue running independently from builders, automatically updating Bench and Raid stats on completion.
- **The Bench (Capped Passive Buffs):** Assign Units to unlocked Bench slots (`1..=4` across Core 1-7) for modest, hard-capped passive HP and Attack Power bonuses (`+12.0%` max HP and `+12.0%` max ATK), applied live in raid combat and displayed next to base unit stats and Capacity.
- **Balanced Unit Roster & Defense-Targeting AI:** All 7 Units (`Heretics`, `Sharpshooter`, `Crusader`, `Cavalry Knights`, `Brutes`, `Gryphon`, `Wyrm`) are verified across levels 1-7 for monotonic scaling and clear tank vs glass-cannon tradeoffs. `Crusader`, `Brutes`, and `Gryphon` prioritize revealed Defenses first, `Cavalry Knights` smash through walls, and `Brutes` take `1.75x` damage from mythical defenses (`Mythical Thorns`, `Mystical Elve's Watchtower`, `Wrathful Orb`, `Frost Obelisk`).
- **12 Singleplayer Campaigns & Runic Stone Tablet Milestones (Core 1 through Core 7):** Pre-determined strategy fortresses (`Outpost of Thorns`, `Wallbreaker's Gate`, `Skyguard Bastion`, `Briar Hollow`, `Spire of the Elven Watch`, `Crucible of the Wrathful Orb`, `Citadel of the Swarm Liege`, `Ember Bastion`, `Glacier Keep`, `Vault of the Swarm`, `Twin Spire Sanctum`, and `Throne of the Eternal Liege`) featuring an engraved **Runic Stone Tablet** with 3 ancient lighting Runes (**Rune I Valor** at 50% Destruction, **Rune II Crystal Shatter** on Core Down, and **Rune III Ascension** on 100% Full Clear; 36 Runes total) plus a Victory / Defeat summary screen and storage-capped Swarm Tokens / Swarm Essence rewards.
- **2.5D Isometric Clearing, Zero-Lag Zoom-Out & Toggleable Raid Timeline:** Clash of Clans style `2:1` isometric diamond perspective anchored by the glowing **Crystal Core**, all 126 building-level 2.5D sprites (Lv 1 through Lv 7), static batched terrain with smooth zoom transitions, precomputed sparse forest border props, full viewport frustum culling, hoisted per-raid navigation grids with waypoint caching, stutter-free mid-battle unit deployment, Speed-Up controls (`1x/2x/4x/8x`) with a side `TIMELINE` toggle for optional tick scrubbing, all 4 Traps, all 6 Totems, all 4 Transcendents (strictly 1 per raid), smooth 60 FPS keyframe interpolation, and `prefers-reduced-motion` support.

## Architecture

- `/core`: Blood simulation core compiled to `web/wasm/liege_core.wasm`.
  - `effects.blood`: Swappable `SimClock` / `MockClockControl` and deterministic `SeededRng`.
  - `domain.blood`: 40x40 grid primitives, Core 1-7 progression tiers (with base storage), 9 Defenses (including `BrimstoneBrazier` and `FrostObelisk`), 2 Storage Buildings (`TokenVault`, `EssenceVessel`), 4 Traps, 5 Offense Buildings (including `AwakeningChamber`), balanced 7 Units, 6 Totems, and 4 Transcendents.
  - `bench.blood`: Capped Bench passive buff calculator and rounding-safe basis-point scaling.
  - `state.blood`: Building placement/relocation/collision (including trap checks), 256-building cap, loot storage cap enforcement, timed building upgrades, Awakening Chamber research queue, offline elapsed-time progression, and invariant validation.
  - `pathfinding.blood`: Deterministic 40x40 A* pathfinding (`Ground`, `WallBreaker`, `Airborne`).
  - `combat.blood`: Tick-based deterministic raid simulation engine with hoisted navigation grids, per-actor waypoint caching, Milestone scoring (`50%`, `Core Down`, `Full Clear`), and compact `RaidReplay` frames.
  - `campaign.blood`: 12 pre-determined singleplayer campaign bases and storage-capped Milestone reward claiming.
  - `wasm_abi.blood`: Numeric and JSON `@export` WASM boundary (`liege_*`, ABI v8 including `liege_build_building_json`, `liege_move_building_json`, `liege_apply_layout_json`, and `liege_village_limits_json` with storage caps).
  - `core_tests.blood`, `combat_tests.blood`, `verify_tests.blood`: Unit, property, replay, and exhaustive balance/storage/timer/capacity/layout/invariant verification suites (48 tests + 15 verify invariants).
- `/web`: TypeScript + HTML5 Canvas + Tailwind CSS app (including `web/src/tutorial.ts` Undertale-style interactive tutorial and `web/src/runes.ts` SVG Runic Stone Tablet), 173 2.5D pixel-art sprites (`web/assets/manifest.json`), 2 CC0 BGM tracks (`web/assets/bgm/manifest.json`), and 25 CC0 OpenGameArt SFX files (`web/assets/sfx/manifest.json`).
- `/scripts`: `build.ps1` (full sprite, Blood, WASM, and TypeScript build), `generate_sprites.py`, and `generate_icon.py`.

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

Replace any PNG in `web/assets/sprites/` or update its entry in `web/assets/manifest.json`. The renderer loads all 173 sprites (including all 126 building-level variants and 3 Archivist Vex portraits) exclusively through manifest keys so custom pixel art can be swapped in with zero code changes.

## Git Workflow

- Branches: `dev` and `main` only. Active development runs on `dev`.
- Task flow: Issue -> PR (`dev` to `main`) -> Code Review -> Merge -> Update Docs.
- Commits: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
