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
│   ├── domain.blood                  # 40x40 grid, Core 1-7 tiers, 9 Defenses, 2 Storages, 6 Offense (incl. BuildersWorkshop), 4 Traps, 7 Units, 6 Totems, 4 Transcendents
│   ├── bench.blood                   # Capped Bench passive buff calculator (basis-point safe scaling)
│   ├── state.blood                   # Placement/collision, 3-slot layout persistence, storage caps, builder capacity, upgrade queue, army comp/recipes, offline chaining
│   ├── pathfinding.blood             # Deterministic 40x40 A* pathfinding (Ground, WallBreaker, Airborne)
│   ├── combat.blood                  # Tick-based deterministic raid engine, trained army enforcement, hoisted nav grids, waypoint caching, replays
│   ├── campaign.blood                # 12 singleplayer campaign bases and storage-capped reward claiming
│   ├── procedural.blood              # Deterministic SeededRng procedural Skirmish fortress generator (6 archetypes + scout/loot)
│   ├── wasm_abi.blood                # @export numeric & JSON WASM boundary (ABI v11)
│   ├── core_tests.blood              # Unit & std.Tape property tests (village, storage, builders, queue chaining, army comp/recipes, skirmish, layout slots)
│   ├── combat_tests.blood            # Deterministic combat, AI targeting, mythical bonus, trained comp enforcement, and replay tests
│   └── verify_tests.blood            # @tag("verify") exhaustive invariant & balance checks (incl. 98-seed procedural skirmish & layout slot invariants)
├── scripts/                          # Automated build and pixel-art asset generators
│   ├── build.ps1                     # End-to-end pipeline: sprites -> Blood check/lint/test/verify -> WASM -> tsc
│   ├── generate_sprites.py           # Pure-stdlib PNG generator for all 183 2.5D sprites & web/assets/manifest.json (v7)
│   └── generate_icon.py              # Pure-stdlib PNG/ICO generator for pixel-art Core crest, favicons, and 192x192/512x512 PWA icons
└── web/                              # Browser client (TypeScript + HTML5 Canvas + Tailwind CSS + Offline PWA)
    ├── index.html                    # Full-bleed canvas, Village/Layout/Raid HUDs, rotate overlay, Builders & Audio Mixer popovers, modals, tutorial mount
    ├── styles.css                    # Clash-inspired dark stone/brass theme, My Army camp UI, compact mobile landscape CSS, safe-area insets, Runic Tablet
    ├── manifest.webmanifest          # Installable landscape PWA manifest (display: standalone, orientation: landscape, maskable icons)
    ├── sw.js                         # Offline service worker (network-first shell/JS/WASM, cache-first sprites/audio/icons, Range-safe)
    ├── package.json                  # TypeScript toolchain and build scripts
    ├── tsconfig.json                 # Strict TypeScript compiler configuration
    ├── vercel.json                   # Static deployment headers (WASM max-age=0, sw.js no-store, manifest/audio MIME types)
    ├── favicon.ico                   # Multi-frame 16x16 + 32x32 pixel-art ICO
    ├── wasm/
    │   └── liege_core.wasm           # Compiled Blood cdylib (wasm32-unknown-unknown, ABI v11)
    ├── src/
    │   ├── wasm.ts                   # Typed WASM loader, ABI v11 validation, cache-busting retry, JSON FFI wrappers
    │   ├── main.ts                   # App controller, Village/3-Slot Layout/Raid/Skirmish state, pinch-to-zoom & pan, PWA install, offline sync
    │   ├── army_modal.ts             # Clash-inspired My Army & Saved Recipes UI (Transcendent banner, Units/Totems/Bench trays)
    │   ├── renderer.ts               # 2.5D 2:1 isometric canvas renderer, viewport min-zoom floor, alpha-masked hitboxes, animated builders, wall arrows
    │   ├── tutorial.ts               # 7-step Clash-style interactive tutorial with Undertale typewriter dialogue box
    │   ├── audio.ts                  # SoundManager (Web Audio SFX + dialogue blips) & BgmManager (crossfade loops + Safari MP3 fallback)
    │   ├── runes.ts                  # Engraved SVG Runic Stone Tablet (HUD, Campaign, Result variants)
    │   ├── sprites_map.ts            # Building/unit/trap/totem/portrait/builder sprite key & label resolvers
    │   ├── assets.ts                 # Manifest-driven HTMLImageElement loader with precomputed 1-bit alpha hitmasks
    │   └── storage.ts                # localStorage persistence, legacy queue/army/campaign/layout-slot normalization, .json & Base64 export/import
    └── assets/
        ├── manifest.json             # Central sprite manifest (v7, 183 keys)
        ├── logo.png                  # 128x128 4x nearest-neighbor pixel-art crest
        ├── favicon-16x16.png         # 16x16 native pixel-art favicon
        ├── favicon-32x32.png         # 32x32 native pixel-art favicon
        ├── apple-touch-icon.png      # 180x180 pixel-art touch icon
        ├── icon-192x192.png          # 192x192 padded maskable pixel-art PWA icon
        ├── icon-512x512.png          # 512x512 padded maskable pixel-art PWA icon
        ├── bgm/                      # CC0 OpenGameArt Village (.mp3) & Battle (.ogg + .mp3 Safari fallback) tracks + manifest.json (v2)
        ├── sfx/                      # 25 CC0 OpenGameArt SFX WAV/OGG files (incl. dialogue_blip.wav) + manifest.json
        └── sprites/                  # 183 2.5D isometric pixel-art PNGs (133 building Lv 1-7 + 19 base + 31 static/portraits/builders)
```

## Simulation Core (`/core`)

Written in **Blood 0.0.28** and compiled to `wasm32-unknown-unknown` (`cdylib`) using LLVM/Clang/`wasm-ld`.

### Key Modules & Invariants

- **Typed Effects (`effects.blood`):** Clock (`SimClock`) and RNG (`SimRng`) are effect interfaces so unit tests and `@tag("verify")` checks inject `MockClockControl` and `SeededRng` for 100% deterministic offline math and raid replays.
- **Data-Driven Domain (`domain.blood`):**
  - `CoreTier` (Core 1 through Core 7) defines Core HP, builder cap, base housing, Bench slots (`1..=4`), Totem capacity, hourly passive rates, and `base_storage` (`1,500` to `25,000`).
  - `DefenseKind` (9 defenses): `Ballista`, `SharpshooterTower`, `RocketeersExperiment`, `AntiAirArtillery`, `MythicalThorns`, `MysticalElvesWatchtower`, `WrathfulOrb`, `BrimstoneBrazier`, and `FrostObelisk`. Defenses tagged `is_mythical: true` deal `1.75x` damage to `Brutes`.
  - `StorageKind` (2 storages): `TokenVault` (Swarm Tokens) and `EssenceVessel` (Swarm Essence), each scaling from `+2,000` (Lv 1) to `+36,000` (Lv 7).
  - `OffenseBuildingKind` (6 buildings): `TrainingCenter`, `Hub`, `TranscendentShrine`, `TotemForge`, `AwakeningChamber`, `BuildersWorkshop` (Core 3+, max 2, each completed workshop grants `+1` active builder).
  - `UnitKind` (7 units), `TotemKind` (6 totems), `TranscendentKind` (4 heroes unlocking at Core 4 through Core 7, max 1 per raid), and `TrapKind` (4 hidden traps).
- **Village State, Facility Unlocks, Trained Army, Expanded Builders & Storage Caps (`state.blood`):**
  - Enforces grid bounds (`40x40`), non-overlapping building + trap footprints, `256` max buildings, per-Core unlock gates & max counts, builder assignment locks (a building cannot be upgraded by two builders at once), instant `0s` Stone Wall construction/upgrades (zero builders required), and a hard `172,800s` (48-hour) timer cap across Core 1-7.
  - Facility-driven unlocks: **Training Center** level unlocks Units (`Lv 1..6`), **Totem Forge** level unlocks Totems (`Lv 1..6`; `totem_capacity = 0` until a Totem Forge is built), and **Transcendent Shrine** level + `Core 4+` unlocks Transcendents (`Lv 1..4`).
  - Persistent `army_comp: ArmyComposition` and up to 4 `saved_recipes: Vec<ArmyRecipe>` validated in Blood (`set_army_comp`, `save_army_recipe`, `delete_army_recipe`) and strictly enforced in raids via `RaidPlan.attacker_army_comp`.
  - `effective_builder_count(state)` scales up to `7` builders (`min(7, Core base + completed BuildersWorkshops + Rune milestones at 18 and 30 campaign stars)`).
  - Free 1-slot-per-builder `queued_upgrades` (`queue_upgrade` / `cancel_queued_upgrade` with 100% refund): `advance_offline_progression` runs an earliest-finish event loop that dispatches queued upgrades at exact completion timestamps `finish_t` so overnight and background-tab progressions chain deterministically.
  - `max_token_storage(state)` and `max_essence_storage(state)` sum Core base storage plus completed (`level >= 1`) storage vaults. Both `advance_offline_progression`, `claim_campaign_stars`, and `claim_skirmish_loot` clamp new gains at storage caps without subtracting legacy overflow.
  - `apply_layout` and the 3-slot layout manager (`save_layout_slot`, `activate_layout_slot`, `copy_layout_slot`, slots `0: Home`, `1: Fortress`, `2: Progress`) atomically validate and commit full village + trap coordinate sets, keep the populated active slot synchronized across live placements/moves, preserve legacy layouts before switching slots, and reject copies from empty non-active slots.
- **Procedural Random-Seed Skirmish Fortresses (`procedural.blood`):**
  - Uses Blood's deterministic `SeededRng` effect (`generate_skirmish_stage`) to build valid, non-overlapping 40x40 fortresses strictly inside `[7..33) x [7..33)` across 6 tactical archetypes (`CitadelRing`, `VaultLabyrinth`, `SkyguardBastion`, `MythicalKillbox`, `TwinCourtyard`, `TrappedGauntlet`, plus `Auto`) for any `Core 1..=7` and seed.
  - Provides fair scouting (`pay_scout_fee`: `40 * target_core` Swarm Tokens) and storage-capped loot claiming (`claim_skirmish_loot`).
- **Combat & Pathfinding (`pathfinding.blood`, `combat.blood`):**
  - Hoists per-raid navigation grids once per state change and caches per-actor waypoints for stutter-free mid-battle deployments.
  - Supports defense-first targeting (`Crusader`, `Brutes`, `Gryphon`), wall-breaking (`CavalryKnights`), airborne pathing (`Gryphon`, `Wyrm`, `Euphenia`, `CountRaatid`), traps, all 6 Totem auras, Transcendent passives, trained army count enforcement, and Milestone scoring (`50%`, `Core Down`, `100% Full Clear`).
- **Verification Suite (`core_tests.blood`, `combat_tests.blood`, `verify_tests.blood`):**
  - **64 unit & property tests** (`blood test`) covering offline clock progression, queued upgrade chaining, builder milestones, facility unlocks, trained army & recipe validation, procedural skirmish determinism, 3-slot layout persistence & live-edit synchronization, Bench passive caps (`std.Tape` property test), storage caps, layout commit validation, and deterministic raid replays.
  - **20 exhaustive invariant checks** (`blood test --tag verify`) proving single-Transcendent enforcement, Core 4+ & Shrine Transcendent gating, monotonic unit scaling, storage affordability across Core 1-7, effective builder cap (`<= 7`), 12 non-overlapping campaign layouts, 98 procedural skirmish fortresses across Core 1-7 and all archetypes, layout-slot invariants, and `<= 48h` timer ceilings.

## WASM ABI Boundary (`wasm_abi.blood` <-> `web/src/wasm.ts`)

All memory transfers allocate via `blood_alloc` / `blood_free` in WASM linear memory using length-prefixed UTF-8 JSON buffers (with automatic `-2` buffer-growth retry in `LiegeCoreWasm.readJsonOut`).

- **Current ABI Version:** `11` (`EXPECTED_WASM_ABI = 11` in `web/src/wasm.ts`).
- **Cache Safety:** `web/vercel.json` serves `/wasm/*.wasm` with `Cache-Control: public, max-age=0, must-revalidate` and `/sw.js` with `no-cache, no-store, must-revalidate`. `web/src/main.ts` requests `./wasm/liege_core.wasm?v=11`, and `LiegeCoreWasm.load` validates `liege_core_version() >= EXPECTED_WASM_ABI`, `hasLayoutExport()`, `hasQueueExports()`, `hasArmyAndSkirmishExports()`, and `hasLayoutSlotExports()`, automatically retrying with a timestamped `cache: "reload"` fetch if a stale proxy binary is ever returned.
- **Key Exports:**
  - `liege_core_version`, `liege_max_core_level`, `liege_defense_effective_dps`
  - `liege_catalog_json`, `liege_campaigns_json`, `liege_starter_village_json`
  - `liege_village_limits_json` (returns `army_capacity`, `totem_capacity`, `max_gold`, `max_elixir`, `max_builders`, `core_builders`, `workshop_builders`, `rune_builders`, `total_runes`, `next_rune_builder_at`, `training_center_level`, `totem_forge_level`, `shrine_level`, and unlocked rosters)
  - `liege_advance_village_json`, `liege_build_building_json`, `liege_move_building_json`, `liege_apply_layout_json`
  - `liege_save_layout_slot_json`, `liege_activate_layout_slot_json`, `liege_copy_layout_slot_json`
  - `liege_start_upgrade_auto_json`, `liege_queue_upgrade_json`, `liege_cancel_queued_upgrade_json`, `liege_start_awakening_json`, `liege_toggle_orb_mode_json`, `liege_building_upgrade_cost_json`
  - `liege_set_army_comp_json`, `liege_save_recipe_json`, `liege_delete_recipe_json`
  - `liege_generate_skirmish_json`, `liege_pay_scout_json`, `liege_claim_skirmish_json`
  - `liege_bench_buffs_json`, `liege_unit_stats_json`, `liege_claim_campaign_json`, `liege_simulate_raid_json`

> **Note on Internal Save Keys:** Internal JSON fields retain `gold` and `elixir` keys for full backward compatibility with existing `localStorage`, `.json`, and Base64 saves, while all UI surfaces present them as **Swarm Tokens** and **Swarm Essence**.

## Web Frontend (`/web`)

- **2.5D Isometric Renderer (`renderer.ts` + `assets.ts`):** Uses a `2:1` isometric projection (`ISO_TILE_W = 32`, `ISO_TILE_H = 16`) with `imageSmoothingEnabled = false`, viewport-aware minimum zoom floor (`getEffectiveMinZoom`, clamped `1.0..1.35`), frustum culling, batched terrain checkerboards with smooth zoom fade, front-to-back depth sorting, ambient building glows, animated 24x24 pixel builders walking/hammering at active construction sites, and precomputed 1-bit alpha-masked sprite hitboxes (`pickBuildingAtScreen`, `pickTrapAtScreen`, `pickWallArrowAtScreen`).
- **My Army & Saved Recipes UI (`army_modal.ts`):** Clash-of-Clans-inspired wide modal (`MY ARMY` | `SAVED RECIPES`) combining the tall vertical Transcendent banner (`0/1` or `1/1`), Units tray + Training Center roster, Totems tray + Totem Forge roster, Bench slots, 4 saved recipe slots, and direct `BATTLE` CTA.
- **Endless Skirmish Mode (`main.ts`):** Adds a `CAMPAIGNS (12)` | `ENDLESS SKIRMISH` tab switcher in the Attack modal with a deterministic UTC `YYYYMMDD` Daily Fortress, custom Target Core / Archetype / Seed & `CORE<N>-<SEED>` code scouting, pre-battle `NEXT BASE` rerolls, `COPY SEED`, and storage-capped loot claiming.
- **Builders HUD Popover & Offline Tab Sync (`main.ts`):** Clickable top-left `BUILDERS` pill opens `#builders-popover` with Core/Workshop/Rune builder breakdowns, live countdowns, one-click camera `FOCUS`, and queued upgrade cancellation. `visibilitychange`, `focus`, `pageshow`, and `pagehide` listeners flush saves and run instant no-op-guarded offline catch-up when returning from background tabs.
- **Consecutive Wall-Row Dragging (`main.ts` + `renderer.ts`):** Selecting a placed Stone Wall while under cap displays glowing directional arrows on valid open cardinal neighbors; clicking builds 1 wall, and dragging extends a straight row (with cardinal axis pivoting) and commits all valid tiles sequentially via `core.buildBuilding`. Shop Wall placement also supports straight-row drag building.
- **3-Slot Layout Editor (`main.ts`):** Non-destructive draft copy of buildings and traps across 3 named slots (`Home`, `Fortress`, `Progress`) with `COPY ACTIVE`, `SAVE SLOT`, `SAVE & ACTIVATE`, smart Unplaced Stash loading for newly constructed buildings/traps not yet positioned in an older slot, direct drag-and-drop repositioning, primary-button + `activePointerId` multi-touch safety, `Remove All`, `Stash`, grouped Unplaced Stash Tray, `Reset`, and atomic Blood WASM validation.
- **Mobile Landscape Port & Offline PWA (`main.ts`, `styles.css`, `manifest.webmanifest`, `sw.js`):** Supports two-finger pinch-to-zoom and midpoint pan on `#game-canvas` (with clean reset on `lostpointercapture`, `window.blur`, and `visibilitychange`), a portrait rotate overlay (`#rotate-landscape-overlay`), `env(safe-area-inset-*)` notch padding, compact landscape mobile rules (`@media (max-height: 520px)`), a `FULLSCREEN LANDSCAPE` helper (`requestFullscreen` + `screen.orientation.lock("landscape")`), an `INSTALL APP` button (`beforeinstallprompt`), and a service worker precaching the app shell, compiled JS modules, WASM binary, manifests, and icons with network-first shell updates, cache-first media assets, and `Range`-request passthrough.
- **Interactive Tutorial (`tutorial.ts`):** 7-step playable onboarding state machine (`welcome`, `open_shop`, `build_vault`, `upgrade_building`, `enter_raid`, `deploy_troops`, `graduation`) rendered in an Undertale-style dialogue box with `portrait.herald.{idle,talk,excited}`, typewriter reveal, `dialogue_blip` SFX, UI spotlights, automatic non-overlapping top docking when modals/docks open, and `prefers-reduced-motion` support.
- **Audio (`audio.ts`):** `SoundManager` (throttled Web Audio buffer playback across 25 CC0 SFX with pitch jitter and mute/volume persistence) + `BgmManager` (looping `HTMLAudioElement` tracks with `fadeSeq`-guarded crossfading between `village` and `battle` themes, strict Ogg Vorbis `canPlayType` check falling back to `battle_bgm.mp3` on Safari/iOS WebKit, synced across HUD `VOL` Audio Mixer popover and Save & Settings sliders).
- **Persistence (`storage.ts`):** Saves automatically to `localStorage`, normalizes legacy saves (padding `<12` `campaign_stars` arrays, capping imported layout slot entries, and seeding active layout slots), and supports `.json` save file download (`liege-of-swarms-save` envelope), `.json` file upload, raw JSON paste, and Base64 export/import.

## Pixel-Art Asset Pipeline (`/scripts`)

All sprites and icons are procedurally generated with zero external Python packages (pure Python 3 stdlib `zlib`/`struct`) following hue-shifted 4-step material ramps, fixed top-left lighting, selective outlines, and binary alpha (`{0, 255}`):

- `scripts/generate_sprites.py`: Generates all **183 sprites** (19 buildings x 7 distinct level sprites = 133 level variants, 19 base sprites, 3 Archivist Vex 48x48 portraits, 2 animated 24x24 builder frames, and 26 unit/hero/trap/totem/prop sprites) and writes `web/assets/manifest.json` (version `7`).
- `scripts/generate_icon.py`: Generates the native `32x32` and `16x16` pixel-art Core shield crest into `web/assets/logo.png` (`128x128` 4x nearest-neighbor), `favicon-32x32.png`, `favicon-16x16.png`, `apple-touch-icon.png`, padded maskable `icon-192x192.png` and `icon-512x512.png`, and multi-frame `web/favicon.ico`.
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
