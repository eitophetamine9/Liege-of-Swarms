# Liege of Swarms Technical Documentation

Technical architecture, simulation core design, WebAssembly ABI, frontend modules, asset generation pipeline, and verification workflows for **Liege of Swarms**.

For a player-friendly overview of the game, see [README.md](./README.md).

## Architecture & File Structure

The project enforces a strict boundary between the deterministic **Blood** simulation core (`/core`, compiled to WebAssembly) and the **TypeScript + HTML5 Canvas** web client (`/web`). All gameplay math, collision checks, pathfinding, storage caps, timers, and combat ticks execute inside the compiled WASM module (`web/wasm/liege_core.wasm`) with zero backend servers.

```text
Liege-of-Swarms/
├── README.md                         # Player-friendly overview and quick guide
├── DOCUMENTATION.md                  # Technical & coding documentation (this file)
├── core/                             # Deterministic simulation core (Blood 0.0.28 -> WASM)
│   ├── AGENTS.md                     # Blood language conventions and store rules
│   ├── package.blood                 # Blood package manifest
│   ├── effects.blood                 # Swappable SimClock / MockClockControl & SeededRng effects
│   ├── domain.blood                  # 40x40 grid, Core 1-7 tiers, 9 Defenses, 2 Storages, 5 Offense, 4 Traps, 7 Units, 6 Totems, 4 Transcendents
│   ├── bench.blood                   # Capped Bench passive buff calculator (basis-point safe scaling)
│   ├── state.blood                   # Placement/collision, layout commit, storage caps, timers, offline progression
│   ├── pathfinding.blood             # Deterministic 40x40 A* pathfinding (Ground, WallBreaker, Airborne)
│   ├── combat.blood                  # Tick-based deterministic raid engine, hoisted nav grids, waypoint caching, replays
│   ├── campaign.blood                # 12 singleplayer campaign bases and storage-capped reward claiming
│   ├── wasm_abi.blood                # @export numeric & JSON WASM boundary (ABI v8)
│   ├── core_tests.blood              # Unit & std.Tape property tests (village, storage, bench, timers, layout)
│   ├── combat_tests.blood            # Deterministic combat, AI targeting, mythical bonus, and replay tests
│   └── verify_tests.blood            # @tag("verify") exhaustive invariant & balance checks
├── scripts/                          # Automated build and pixel-art asset generators
│   ├── build.ps1                     # End-to-end pipeline: sprites -> Blood check/lint/test/verify -> WASM -> tsc
│   ├── generate_sprites.py           # Pure-stdlib PNG generator for all 173 2.5D sprites & web/assets/manifest.json (v6)
│   └── generate_icon.py              # Pure-stdlib PNG/ICO generator for pixel-art Crystal Core crest & favicons
└── web/                              # Browser client (TypeScript + HTML5 Canvas + Tailwind CSS)
    ├── index.html                    # Full-bleed canvas, Village/Layout/Raid HUDs, Audio Mixer popover, modals, tutorial mount
    ├── styles.css                    # Clash-inspired dark stone/brass theme, Runic Tablet, Undertale box, custom sliders
    ├── package.json                  # TypeScript toolchain and build scripts
    ├── tsconfig.json                 # Strict TypeScript compiler configuration
    ├── vercel.json                   # Static deployment headers (WASM max-age=0 must-revalidate, audio MIME types)
    ├── favicon.ico                   # Multi-frame 16x16 + 32x32 pixel-art ICO
    ├── wasm/
    │   └── liege_core.wasm           # Compiled Blood cdylib (wasm32-unknown-unknown, ABI v8)
    ├── src/
    │   ├── wasm.ts                   # Typed WASM loader, ABI v8 validation, cache-busting retry, JSON FFI wrappers
    │   ├── main.ts                   # App controller, Village/Layout/Raid state, CoC wall-row dragging, HUD & modals
    │   ├── renderer.ts               # 2.5D 2:1 isometric canvas renderer, frustum culling, hitboxes, wall extend arrows
    │   ├── tutorial.ts               # 7-step Clash-style interactive tutorial with Undertale typewriter dialogue box
    │   ├── audio.ts                  # SoundManager (Web Audio SFX + dialogue blips) & BgmManager (crossfade loops)
    │   ├── runes.ts                  # Engraved SVG Runic Stone Tablet (HUD, Campaign, Result variants)
    │   ├── sprites_map.ts            # Building/unit/trap/totem/portrait sprite key & label resolvers
    │   ├── assets.ts                 # Manifest-driven HTMLImageElement bundle loader
    │   └── storage.ts                # localStorage persistence, 12-stage normalization, .json & Base64 export/import
    └── assets/
        ├── manifest.json             # Central sprite manifest (v6, 173 keys)
        ├── logo.png                  # 128x128 4x nearest-neighbor pixel-art crest
        ├── favicon-16x16.png         # 16x16 native pixel-art favicon
        ├── favicon-32x32.png         # 32x32 native pixel-art favicon
        ├── apple-touch-icon.png      # 180x180 pixel-art touch icon
        ├── bgm/                      # CC0 OpenGameArt Village & Battle BGM tracks + manifest.json
        ├── sfx/                      # 25 CC0 OpenGameArt SFX WAV/OGG files (incl. dialogue_blip.wav) + manifest.json
        └── sprites/                  # 173 2.5D isometric pixel-art PNGs (126 building Lv 1-7 + 18 base + 29 static/portraits)
```

## Simulation Core (`/core`)

Written in **Blood 0.0.28** and compiled to `wasm32-unknown-unknown` (`cdylib`) using LLVM/Clang/`wasm-ld`.

### Key Modules & Invariants

- **Typed Effects (`effects.blood`):** Clock (`SimClock`) and RNG (`SimRng`) are effect interfaces so unit tests and `@tag("verify")` checks inject `MockClockControl` and `SeededRng` for 100% deterministic offline math and raid replays.
- **Data-Driven Domain (`domain.blood`):**
  - `CoreTier` (Core 1 through Core 7) defines Core HP, builder cap, base housing, Bench slots (`1..=4`), Totem capacity, hourly passive rates, and `base_storage` (`1,500` to `25,000`).
  - `DefenseKind` (9 defenses): `Ballista`, `SharpshooterTower`, `RocketeersExperiment`, `AntiAirArtillery`, `MythicalThorns`, `MysticalElvesWatchtower`, `WrathfulOrb`, `BrimstoneBrazier`, and `FrostObelisk`. Defenses tagged `is_mythical: true` deal `1.75x` damage to `Brutes`.
  - `StorageKind` (2 storages): `TokenVault` (Swarm Tokens) and `EssenceVessel` (Swarm Essence), each scaling from `+2,000` (Lv 1) to `+36,000` (Lv 7).
  - `OffenseBuildingKind` (5 buildings): `TrainingCenter`, `Hub`, `TranscendentShrine`, `TotemForge`, `AwakeningChamber`.
  - `UnitKind` (7 units), `TotemKind` (6 totems), `TranscendentKind` (4 heroes unlocking at Core 4 through Core 7, max 1 per raid), and `TrapKind` (4 hidden traps).
- **Village State & Storage Caps (`state.blood`):**
  - Enforces grid bounds (`40x40`), non-overlapping building + trap footprints, `256` max buildings, per-Core unlock gates & max counts, builder assignment locks (a building cannot be upgraded by two builders at once), instant `0s` Stone Wall construction/upgrades (zero builders required), and a hard `172,800s` (48-hour) timer cap across Core 1-7.
  - `max_token_storage(state)` and `max_essence_storage(state)` sum Crystal Core base storage plus completed (`level >= 1`) storage vaults. Both `advance_offline_progression` and `claim_campaign_stars` clamp new gains at storage caps without subtracting legacy overflow.
  - `apply_layout` atomically validates and commits full village + trap coordinate updates for the Layout Editor.
- **Combat & Pathfinding (`pathfinding.blood`, `combat.blood`):**
  - Hoists per-raid navigation grids once per state change and caches per-actor waypoints for stutter-free mid-battle deployments.
  - Supports defense-first targeting (`Crusader`, `Brutes`, `Gryphon`), wall-breaking (`CavalryKnights`), airborne pathing (`Gryphon`, `Wyrm`, `Euphenia`, `CountRaatid`), traps, all 6 Totem auras, Transcendent passives, and Milestone scoring (`50%`, `Core Down`, `100% Full Clear`).
- **Verification Suite (`core_tests.blood`, `combat_tests.blood`, `verify_tests.blood`):**
  - **48 unit & property tests** (`blood test`) covering offline clock progression, Bench passive caps (`std.Tape` property test), storage caps, layout commit validation, and deterministic raid replays.
  - **15 exhaustive invariant checks** (`blood test --tag verify`) proving single-Transcendent enforcement, Core 4+ Transcendent gating, monotonic unit scaling, storage affordability across Core 1-7, 12 non-overlapping campaign layouts, and `<= 48h` timer ceilings.

## WASM ABI Boundary (`wasm_abi.blood` <-> `web/src/wasm.ts`)

All memory transfers allocate via `blood_alloc` / `blood_free` in WASM linear memory using length-prefixed UTF-8 JSON buffers (with automatic `-2` buffer-growth retry in `LiegeCoreWasm.readJsonOut`).

- **Current ABI Version:** `8` (`EXPECTED_WASM_ABI = 8` in `web/src/wasm.ts`).
- **Cache Safety:** `web/vercel.json` serves `/wasm/*.wasm` with `Cache-Control: public, max-age=0, must-revalidate`, `web/src/main.ts` requests `./wasm/liege_core.wasm?v=8`, and `LiegeCoreWasm.load` validates `liege_core_version() >= EXPECTED_WASM_ABI` plus `hasLayoutExport()`, automatically retrying with a timestamped `cache: "reload"` fetch if a stale proxy binary is ever returned.
- **Key Exports:**
  - `liege_core_version`, `liege_max_core_level`, `liege_defense_effective_dps`
  - `liege_catalog_json`, `liege_campaigns_json`, `liege_starter_village_json`
  - `liege_village_limits_json` (returns `army_capacity`, `totem_capacity`, `max_gold`, `max_elixir`, and unlocked rosters)
  - `liege_advance_village_json`, `liege_build_building_json`, `liege_move_building_json`, `liege_apply_layout_json`
  - `liege_start_upgrade_auto_json`, `liege_start_awakening_json`, `liege_toggle_orb_mode_json`, `liege_building_upgrade_cost_json`
  - `liege_bench_buffs_json`, `liege_unit_stats_json`, `liege_claim_campaign_json`, `liege_simulate_raid_json`

> **Note on Internal Save Keys:** Internal JSON fields retain `gold` and `elixir` keys for full backward compatibility with existing `localStorage`, `.json`, and Base64 saves, while all UI surfaces present them as **Swarm Tokens** and **Swarm Essence**.

## Web Frontend (`/web`)

- **2.5D Isometric Renderer (`renderer.ts`):** Uses a `2:1` isometric projection (`ISO_TILE_W = 32`, `ISO_TILE_H = 16`) with `imageSmoothingEnabled = false`, viewport frustum culling, batched terrain checkerboards with smooth zoom fade, front-to-back depth sorting, ambient building glows, and accurate dual-test hitboxes (`pickBuildingAtScreen`, `pickTrapAtScreen`, `pickWallArrowAtScreen`).
- **Consecutive Wall-Row Dragging (`main.ts` + `renderer.ts`):** Selecting a placed Stone Wall while under cap displays glowing directional arrows on valid open cardinal neighbors; clicking builds 1 wall, and dragging extends a straight row (with cardinal axis pivoting) and commits all valid tiles sequentially via `core.buildBuilding`. Shop Wall placement also supports straight-row drag building.
- **Layout Editor (`main.ts`):** Non-destructive draft copy of buildings and traps supporting direct drag-and-drop repositioning on placed entities, primary-button + `activePointerId` multi-touch safety, `Remove All`, `Stash`, grouped Unplaced Stash Tray, `Reset`, and atomic `core.applyLayout` commit.
- **Interactive Tutorial (`tutorial.ts`):** 7-step playable onboarding state machine (`welcome`, `open_shop`, `build_vault`, `upgrade_building`, `enter_raid`, `deploy_troops`, `graduation`) rendered in an Undertale-style dialogue box with `portrait.herald.{idle,talk,excited}`, typewriter reveal, `dialogue_blip` SFX, UI spotlights, automatic non-overlapping top docking when modals/docks open, and `prefers-reduced-motion` support.
- **Audio (`audio.ts`):** `SoundManager` (throttled Web Audio buffer playback across 25 CC0 SFX with pitch jitter and mute/volume persistence) + `BgmManager` (looping `HTMLAudioElement` tracks with `fadeSeq`-guarded crossfading between `village` and `battle` themes, synced across HUD `VOL` Audio Mixer popover and Save & Settings sliders).
- **Persistence (`storage.ts`):** Saves automatically to `localStorage`, normalizes legacy saves (padding `<12` `campaign_stars` arrays), and supports `.json` save file download (`liege-of-swarms-save` envelope), `.json` file upload, raw JSON paste, and Base64 export/import.

## Pixel-Art Asset Pipeline (`/scripts`)

All sprites and icons are procedurally generated with zero external Python packages (pure Python 3 stdlib `zlib`/`struct`) following hue-shifted 4-step material ramps, fixed top-left lighting, selective outlines, and binary alpha (`{0, 255}`):

- `scripts/generate_sprites.py`: Generates all **173 sprites** (18 buildings x 7 distinct level sprites = 126 level variants, 18 base sprites, 3 Archivist Vex 48x48 portraits, and 26 unit/hero/trap/totem/prop sprites) and writes `web/assets/manifest.json` (version `6`).
- `scripts/generate_icon.py`: Generates the native `32x32` and `16x16` pixel-art Crystal Core shield crest into `web/assets/logo.png` (`128x128` 4x nearest-neighbor), `favicon-32x32.png`, `favicon-16x16.png`, `apple-touch-icon.png`, and multi-frame `web/favicon.ico`.
- **Zero-Code Asset Swapping:** Replace any PNG under `web/assets/sprites/` or update its path in `web/assets/manifest.json`; the renderer loads every sprite exclusively by manifest key.

## Build, Verify, and Run Locally

### Full Pipeline (Sprites + Blood Check/Lint/Test/Verify + WASM + TypeScript)

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
```

### Regenerate Pixel-Art Icons Only

```powershell
py -3 scripts/generate_icon.py
```

### Run Web Client Locally

Serve `/web` with explicit `application/wasm` and audio MIME types:

```powershell
cd web
npm install
npm run build
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=process.cwd();const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.ico':'image/x-icon','.wasm':'application/wasm','.svg':'image/svg+xml','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg'};http.createServer((req,res)=>{const clean=decodeURIComponent((req.url||'/').split('?')[0]);const rel=clean==='/'?'index.html':clean.replace(/^\/+/,'');const file=path.resolve(root,rel);if(!file.startsWith(root)){res.writeHead(403);res.end('Forbidden');return;}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end('Not found');return;}res.writeHead(200,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);});}).listen(5173,'127.0.0.1',()=>console.log('Serving http://127.0.0.1:5173/'));"
```

Then open `http://127.0.0.1:5173/` in your browser.

## Deployment & Repository Conventions

- **Vercel Deployment:** Linked to `main` with Root Directory set to `web` (`buildCommand: "npm run build"`, `outputDirectory: "."`, configured in `web/vercel.json`). Every push to `main` deploys automatically to `https://liege-of-swarms.vercel.app`.
- **Branches:** `dev` and `main` only. Active development happens on `dev`.
- **Workflow:** `Issue -> PR (dev to main) -> Code Review -> Merge -> Update Docs`.
- **Code Style:** Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`), comment-free source files, and no em dashes in prose or docs.
