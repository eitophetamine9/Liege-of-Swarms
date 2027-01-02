# Liege of Swarms

[![Live Demo on Vercel](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://liege-of-swarms.vercel.app)
[![Blood](https://img.shields.io/badge/Blood-0.0.28-9B1B30?style=for-the-badge)](https://github.com/anomalyco/blood)
[![WebAssembly](https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white)](https://webassembly.org)
[![LLVM](https://img.shields.io/badge/LLVM%20%2F%20Clang-262D3A?style=for-the-badge&logo=llvm&logoColor=white)](https://llvm.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![HTML5 Canvas](https://img.shields.io/badge/HTML5%20Canvas-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Python 3](https://img.shields.io/badge/Python%203-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org)
[![OpenGameArt CC0 Audio](https://img.shields.io/badge/SFX%20%26%20BGM-OpenGameArt%20CC0-3E9148?style=for-the-badge)](https://opengameart.org)

Play live in your browser at **[liege-of-swarms.vercel.app](https://liege-of-swarms.vercel.app)**.

**Liege of Swarms** is a fair, free-to-play base-building and tactical raid game inspired by Clash of Clans. There are no account logins, no pay-to-win gems, and no microtransactions. Everything runs directly in your browser and saves locally on your device, with one-click `.json` save file export and import so you can back up or move your village anywhere.

## What Makes It Fun

- **Build Your Stronghold (Core 1 to Core 7):** Grow your village around your glowing **Core**. Construct 19 distinct buildings (9 Defenses, 6 Offense buildings including the **Builder's Workshop**, 2 Resource Vaults, Stone Walls, and your Core), each with unique pixel-art upgrades from Level 1 through Level 7.
- **Fair Real-Time Progression, Extra Builders & Offline Queueing:** No gems or paywalls. Earn up to **7 active Builders** through Core upgrades, **Builder's Workshops** (Core 3+), and Campaign Rune milestones (18 and 30 Runes), queue 1 next upgrade per builder with a 100% cancel refund, and watch animated pixel builders hammer away on your base. Stone Walls build and upgrade instantly, and every timed upgrade scales fairly up to a 2-day maximum cap at Core 7 while progressing reliably offline and in background tabs.
- **Swarm Tokens, Swarm Essence & Loot Storage:** Earn **Swarm Tokens** and **Swarm Essence** from passive village income, campaigns, and Skirmish raids. Expand and upgrade your **Token Vaults** and **Essence Vessels** to raise your storage caps as your stronghold grows.
- **Fast Wall Building & 3-Slot Layout Editor:** Click any placed Stone Wall and drag its golden arrows to lay consecutive wall rows in a single stroke. Open the **Layout Editor** anytime to manage **3 Saved Layout Slots** (**Home**, **Fortress**, and **Progress**), copy your active base into a spare slot, drag and drop placed buildings and traps freely, stash everything to redesign from scratch, and save or activate layouts atomically.
- **Mobile Landscape Port & Installable Offline PWA:** Play comfortably on phones and tablets in landscape with two-finger pinch-to-zoom and pan, safe-area edge insets, a portrait rotate overlay, an optional **Fullscreen Landscape** toggle, Safari/iOS battle music parity, and one-tap **Install App** support for offline play.
- **My Army, Saved Recipes & Facility Unlocks:** Prepare your exact army composition before battle in the Clash-inspired **My Army** camp screen (Units, Totems, 1 active **Transcendent**, and **The Bench**) and save up to 4 one-click **Saved Recipes**. Upgrade your **Training Center** to unlock stronger Units, your **Totem Forge** for Totems, and your **Transcendent Shrine** (Core 4+) for Transcendents.
- **12 Campaigns & Endless Random-Seed Skirmishes:** Plan your own attacks across **12 Singleplayer Campaign Fortresses**, **Practice Raids**, a shared **Daily Fortress**, or **Endless Skirmish** procedural fortresses generated deterministically from any seed across 6 tactical archetypes (with `NEXT BASE` scouting and shareable seed codes like `CORE5-849201`).
- **Awakening Chamber & Runic Stone Tablet Milestones:** Level up unlocked Units inside the **Awakening Chamber**, and light up to 3 ancient Runes on the stone tablet every raid: **Rune I Valor** (50% Destruction), **Rune II Core Shatter** (Core Down), and **Rune III Ascension** (100% Full Clear).
- **Interactive Guided Tutorial:** New players are welcomed by **Archivist Vex** in an Undertale-style interactive dialogue box that walks you through building, upgrading, and commanding your first raid (with Skip and Replay options).
- **Medieval BGM, Sound Effects & Portable Saves:** Toggle or tune independent **Music (BGM)** and **Sound Effects (SFX)** sliders right from the `VOL` button on screen, and back up your village anytime using `.json` file download/upload or Base64 codes.

## How to Play

1. **Follow Archivist Vex's Tutorial:** Learn the ropes by opening the **Shop**, placing a **Token Vault**, upgrading a structure, and launching your first manual raid on **Outpost of Thorns**.
2. **Defend Your Clearing:** Build **Ballistas**, **Sharpshooter Towers**, **Brimstone Braziers**, **Rocketeer's Experiments**, **Anti-air Artillery**, **Mythical Thorns**, **Frost Obelisks**, **Mystical Elve's Watchtowers**, and **Wrathful Orbs**, then shape your walls with golden extend arrows or the **Layout Editor**.
3. **Train Your Army & Research Upgrades:** Open **ARMY** (or click your **Training Center**, **Hub**, **Totem Forge**, or **Transcendent Shrine**) to build your **My Army** loadout, save **Saved Recipes**, and manage **The Bench**. Upgrade your **Training Center** to unlock new Units and use your **Awakening Chamber** to level them up.
4. **Conquer Campaigns & Endless Skirmishes:** Open **ATTACK** to raid all **12 Campaigns** or switch to **Endless Skirmish** to tackle the **Daily Fortress** or roll random-seed bases by Core level and archetype. Deploy your trained troops manually on open grass, adjust speed (`1x` to `8x`), or toggle the optional side timeline scrubber.
5. **Back Up Your Village:** Open **SAVE** in the top-right corner to download a `.json` save file, import an existing `.json` or Base64 save, adjust audio sliders, or replay the tutorial.

## Technical Documentation

Interested in the Blood WebAssembly simulation core, repository file structure, WASM ABI, asset generator, tests, or building from source? Read **[DOCUMENTATION.md](./DOCUMENTATION.md)**.
