# Liege of Swarms

A fair, free-to-play, zero-microtransaction base-building and raid simulation web app inspired by Clash of Clans. Progression is deterministic and stored locally in the browser (`localStorage` with base64 JSON export/import), with no account logins, no backend database, and no pay-to-win speedups.

## Architecture

- `/core`: Deterministic simulation core written in Blood and compiled to WebAssembly (`wasm32-unknown-unknown` `cdylib`).
  - `effects.blood`: Swappable `SimClock` / `MockClockControl` and seeded `SimRng` typed effects.
  - `domain.blood`: 40x40 grid primitives, Core 1-7 progression tiers, 7 Defenses (including `is_mythical` for Brute bonus damage), 4 Traps, 4 Offense Buildings, 7 Units, 6 Totems, and 4 Transcendents.
  - `bench.blood`: Capped passive Bench buff calculator (`+12.0%` max HP and `+12.0%` max ATK).
  - `state.blood`: Grid placement/collision, exclusive builder/building upgrade rules, saturating offline elapsed-time progression (`elapsed = now - last_saved_timestamp`), and strictly 1 active Transcendent per raid.
  - `wasm_abi.blood`: Numeric and JSON `@export` WASM boundary (`liege_*`).
  - `core_tests.blood` & `verify_tests.blood`: Unit tests, `std.Tape` property tests, and exhaustive finite-state verification tests (`@tag("verify")`).
- `/web`: HTML5, Tailwind CSS, TypeScript, and nearest-neighbor HTML5 Canvas frontend (`imageSmoothingEnabled = false`, `image-rendering: pixelated`).
  - `src/wasm.ts`: Typed WASM loader and `blood_alloc` / `blood_free` JSON bridge.
  - `src/assets.ts`: Manifest-driven sprite loader.
  - `src/storage.ts`: `localStorage` persistence and base64 JSON export/import.
  - `assets/manifest.json` & `assets/sprites/*.png`: Temporary earthy-fantasy pixel-art sprites referenced through a single central manifest so custom art can be swapped in with zero code changes.
- `/scripts`:
  - `build.ps1`: Runs sprite generation, `blood check`, `blood lint`, `blood test`, `blood test --tag verify`, Blood WASM compilation (`web/wasm/liege_core.wasm`), and TypeScript compilation.
  - `generate_sprites.py`: Deterministic pure-Python pixel-art PNG and manifest generator.

## Build and Verify

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build.ps1
```

Manual `/core` commands:

```powershell
cd core
blood check
blood lint
blood test
blood test --tag verify
blood build liege_core --emit cdylib --target wasm32-unknown-unknown -o ..\web\wasm\liege_core.wasm
```

Manual `/web` commands:

```powershell
cd web
npm install
npm run build
```

## Swapping Pixel-Art Assets

Replace any PNG in `web/assets/sprites/` or update its path and dimensions in `web/assets/manifest.json`. The canvas renderer loads all sprites exclusively through the manifest keys (`tile.grass`, `tile.stone`, `building.core`, `defense.ballista`, `defense.sharpshooter_tower`, `unit.heretic`, `unit.sharpshooter`).

## Git Workflow

- Branches: `dev` and `main` only. Active development runs on `dev`.
- Task flow: Issue -> PR (`dev` to `main`) -> Code Review -> Merge -> Update Docs.
- Commits: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
