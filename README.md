# Liege of Swarms

A fair, free-to-play, zero-microtransaction base-building and raid simulation web app inspired by Clash of Clans. Progression is deterministic and stored locally in the browser (`localStorage` with base64 JSON export/import), with no account logins, no backend database, and no pay-to-win speedups.

## Architecture

- `/core`: Deterministic simulation core written in Blood and compiled to WebAssembly (`wasm32-unknown-unknown` `cdylib`).
  - `effects.blood`: Swappable `SimClock` / `MockClockControl` and deterministic `SeededRng` typed effects.
  - `domain.blood`: 40x40 grid primitives, Core 1-7 progression tiers, 7 Defenses (including `is_mythical` for Brute 1.75x bonus damage), 4 Traps, 4 Offense Buildings, 7 Units, 6 Totems, and 4 Transcendents.
  - `bench.blood`: Capped passive Bench buff calculator (`+12.0%` max HP and `+12.0%` max ATK).
  - `state.blood`: Grid placement/collision, exclusive builder/building upgrade rules, `WrathfulOrb` mode toggle, saturating offline elapsed-time progression (`elapsed = now - last_saved_timestamp`), and strictly 1 active Transcendent per raid.
  - `pathfinding.blood`: Deterministic 40x40 grid A* pathfinding around walls (`PathMode.Ground`, `PathMode.WallBreaker` for Cavalry Knights, `PathMode.Airborne` for flying units).
  - `combat.blood`: Deterministic tick-based raid combat simulator (10 ticks/sec) with seeded PRNG, all 7 Defenses, 4 Traps, 7 Units, 6 Totems, 4 Transcendents, Bench passives, and compact `RaidReplay` frame output.
  - `wasm_abi.blood`: Numeric and JSON `@export` WASM boundary (`liege_*`), including placement, upgrades, Wrathful Orb mode toggle, offline progression, Bench calculation, and raid simulation.
  - `core_tests.blood`, `combat_tests.blood`, and `verify_tests.blood`: Unit tests, `std.Tape` property tests, deterministic replay tests, and exhaustive finite-state verification tests (`@tag("verify")`).
- `/web`: HTML5, Tailwind CSS, TypeScript, and interactive nearest-neighbor HTML5 Canvas frontend (`imageSmoothingEnabled = false`, `image-rendering: pixelated`).
  - `src/wasm.ts`: Typed WASM loader and dynamic `blood_alloc` / `blood_free` JSON bridge.
  - `src/renderer.ts`: Interactive 40x40 pixel-art grid camera (drag to pan, wheel/+/- to zoom, WASD/Arrows, click/tap to place) for both Base Builder and Raid Playback modes.
  - `src/sprites_map.ts` & `src/assets.ts`: Manifest-driven pixel-art sprite loader covering all 37 sprites.
  - `src/storage.ts`: Safe `localStorage` persistence and base64 JSON export/import.
  - `src/main.ts`: Base Builder UI (build palette, building inspector, fair real-time upgrade timers, Wrathful Orb mode toggle, Bench slot manager, base64 save modal) and Raid Simulator UI (army/Transcendent/Totem drop placement, Quick Swarm preset, seed control, Play/Pause/Speed/Scrubber replay playback).
  - `assets/manifest.json` & `assets/sprites/*.png`: 37 cohesive earthy-fantasy pixel-art PNG sprites referenced through a single central manifest so custom art can be swapped in with zero code changes.
- `/scripts`:
  - `build.ps1`: Runs sprite generation, `blood check`, `blood lint`, `blood test`, `blood test --tag verify`, Blood WASM compilation (`web/wasm/liege_core.wasm`), and TypeScript compilation.
  - `generate_sprites.py`: Deterministic pure-Python pixel-art PNG and manifest generator.

## Build, Verify, and Run Locally

Build everything (sprites, Blood checks/tests/verify, WASM, TypeScript):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
```

Run the web app locally:

```powershell
cd web
npm install
npm run build
py -3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/` in your browser.

## Swapping Pixel-Art Assets

Replace any PNG in `web/assets/sprites/` or update its path and dimensions in `web/assets/manifest.json`. The canvas renderer loads all 37 tiles, buildings, defenses, offense buildings, traps, units, transcendents, totems, and rubble sprites exclusively through manifest keys.

## Git Workflow

- Branches: `dev` and `main` only. Active development runs on `dev`.
- Task flow: Issue -> PR (`dev` to `main`) -> Code Review -> Merge -> Update Docs.
- Commits: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
