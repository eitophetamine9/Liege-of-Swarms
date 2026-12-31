import { loadAssetBundle, type AssetBundle } from "./assets.js";
import {
  centerCameraOnGrid,
  renderGameCanvas,
  screenToTile,
  type GridCamera,
  type PlacementGhost,
  type RaidMarkers,
} from "./renderer.js";
import {
  buildingKindName,
  labelFor,
  spriteKeyForBuilding,
  spriteKeyForTotem,
  spriteKeyForTranscendent,
  spriteKeyForUnit,
} from "./sprites_map.js";
import {
  exportVillageBase64,
  importVillageBase64,
  loadVillageLocal,
  saveVillageLocal,
} from "./storage.js";
import {
  LiegeCoreWasm,
  type BenchBuffsResult,
  type BuildingKindJson,
  type CoreCatalogPayload,
  type Footprint,
  type GridPos,
  type PlacedBuildingPayload,
  type RaidReplayPayload,
  type VillageStatePayload,
} from "./wasm.js";

interface BuildPaletteItem {
  id: string;
  label: string;
  kind: BuildingKindJson;
  footprint: Footprint;
  spriteKey: string;
}

type RaidBrush =
  | { category: "unit"; kind: string }
  | { category: "transcendent"; kind: string }
  | { category: "totem"; kind: string };

const BUILD_PALETTE: BuildPaletteItem[] = [
  { id: "wall", label: "Stone Wall", kind: "Wall", footprint: { w: 1, h: 1 }, spriteKey: "building.wall" },
  { id: "ballista", label: "Ballista", kind: { Defense: { kind: "Ballista" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.ballista" },
  { id: "sharpshooter_tower", label: "Sharpshooter Tower", kind: { Defense: { kind: "SharpshooterTower" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.sharpshooter_tower" },
  { id: "rocketeer", label: "Rocketeer's Exp.", kind: { Defense: { kind: "RocketeersExperiment" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.rocketeers_experiment" },
  { id: "anti_air", label: "Anti-Air Artillery", kind: { Defense: { kind: "AntiAirArtillery" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.anti_air_artillery" },
  { id: "mythical_thorns", label: "Mythical Thorns", kind: { Defense: { kind: "MythicalThorns" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.mythical_thorns" },
  { id: "watchtower", label: "Elve's Watchtower", kind: { Defense: { kind: "MysticalElvesWatchtower" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.mystical_elves_watchtower" },
  { id: "wrathful_orb", label: "Wrathful Orb", kind: { Defense: { kind: "WrathfulOrb" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.wrathful_orb" },
  { id: "training", label: "Training Center", kind: { Offense: { kind: "TrainingCenter" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.training_center" },
  { id: "hub", label: "Hub", kind: { Offense: { kind: "Hub" } }, footprint: { w: 4, h: 4 }, spriteKey: "offense.hub" },
  { id: "shrine", label: "Transcendent Shrine", kind: { Offense: { kind: "TranscendentShrine" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.transcendent_shrine" },
  { id: "forge", label: "Totem Forge", kind: { Offense: { kind: "TotemForge" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.totem_forge" },
];

const UNIT_LIST = ["Heretics", "Sharpshooter", "Crusader", "CavalryKnights", "Brutes", "Gryphon", "Wyrm"];
const TRANSCENDENT_LIST = ["Krypton", "Euphenia", "Midas", "CountRaatid"];
const TOTEM_LIST = ["Power", "Endurance", "Immortality", "Focus", "Redemption", "Mist"];

function canPlaceLocally(village: VillageStatePayload, pos: GridPos, fp: Footprint, gridW: number, gridH: number): boolean {
  if (pos.x < 0 || pos.y < 0 || pos.x + fp.w > gridW || pos.y + fp.h > gridH) {
    return false;
  }
  for (const b of village.buildings) {
    const overlap =
      pos.x < b.pos.x + b.footprint.w &&
      pos.x + fp.w > b.pos.x &&
      pos.y < b.pos.y + b.footprint.h &&
      pos.y + fp.h > b.pos.y;
    if (overlap) {
      return false;
    }
  }
  return true;
}

function findBuildingAtTile(village: VillageStatePayload, tile: GridPos): PlacedBuildingPayload | null {
  for (const b of village.buildings) {
    if (
      tile.x >= b.pos.x &&
      tile.x < b.pos.x + b.footprint.w &&
      tile.y >= b.pos.y &&
      tile.y < b.pos.y + b.footprint.h
    ) {
      return b;
    }
  }
  return null;
}

function nextBuildingId(village: VillageStatePayload): number {
  let maxId = 0;
  for (const b of village.buildings) {
    if (b.id > maxId) {
      maxId = b.id;
    }
  }
  return maxId + 1;
}

function freeBuilderId(village: VillageStatePayload): number | null {
  const busy = new Set(village.upgrades.map((u) => u.builder_id));
  for (let id = 0; id < village.builder_count; id += 1) {
    if (!busy.has(id)) {
      return id;
    }
  }
  return null;
}

function upgradeDurationFor(catalog: CoreCatalogPayload, b: PlacedBuildingPayload): number {
  if (b.kind === "Core") {
    const nextTier = catalog.core_tiers.find((t) => t.level === b.level + 1);
    return nextTier ? Math.max(15, Math.min(nextTier.upgrade_secs, 60)) : 60;
  }
  if (b.kind === "Wall") {
    return 15;
  }
  if ("Defense" in b.kind) {
    const defKind = b.kind.Defense.kind;
    const def = catalog.defenses.find((d) => d.kind === defKind);
    return def ? Math.max(15, Math.min(def.upgrade_secs, 60)) : 20;
  }
  const offKind = b.kind.Offense.kind;
  const off = catalog.offense_buildings.find((o) => o.kind === offKind);
  return off ? Math.max(15, Math.min(off.upgrade_secs, 60)) : 20;
}

function loadAndAdvanceVillage(core: LiegeCoreWasm, nowSecs: number): VillageStatePayload {
  const saved = loadVillageLocal();
  if (saved) {
    try {
      return core.advanceVillage(nowSecs, saved).village;
    } catch {
      return core.starterVillage(nowSecs);
    }
  }
  return core.starterVillage(nowSecs);
}

async function boot(): Promise<void> {
  const statusEl = document.getElementById("core-status");
  const hudResourcesEl = document.getElementById("hud-resources");
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const tabBaseBtn = document.getElementById("tab-base") as HTMLButtonElement | null;
  const tabRaidBtn = document.getElementById("tab-raid") as HTMLButtonElement | null;
  const basePanel = document.getElementById("panel-base");
  const raidPanel = document.getElementById("panel-raid");
  const buildPaletteEl = document.getElementById("build-palette");
  const inspectorEl = document.getElementById("building-inspector");
  const benchEl = document.getElementById("bench-panel");
  const raidPaletteEl = document.getElementById("raid-palette");
  const raidSummaryEl = document.getElementById("raid-summary");
  const playbackBar = document.getElementById("playback-bar");
  const replayScrubber = document.getElementById("replay-scrubber") as HTMLInputElement | null;
  const replayReadout = document.getElementById("replay-readout");
  const seedInput = document.getElementById("raid-seed") as HTMLInputElement | null;
  const saveModal = document.getElementById("save-modal");
  const saveTextarea = document.getElementById("save-base64") as HTMLTextAreaElement | null;
  const toastEl = document.getElementById("toast-banner");

  if (!canvas) {
    return;
  }

  let toastTimer: number | null = null;
  function showToast(msg: string, isError = false): void {
    if (!toastEl) {
      return;
    }
    toastEl.textContent = msg;
    toastEl.className = isError
      ? "font-terminal text-lg px-3 py-1 border-2 border-[#dc2626] bg-[#3b1515] text-[#fecaca]"
      : "font-terminal text-lg px-3 py-1 border-2 border-[#c8962e] bg-[#2c251a] text-[#f7df86]";
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastEl.textContent = "";
      toastEl.className = "hidden";
    }, 3200);
  }

  let core: LiegeCoreWasm;
  let bundle: AssetBundle;
  let catalog: CoreCatalogPayload;
  try {
    [core, bundle] = await Promise.all([
      LiegeCoreWasm.load("./wasm/liege_core.wasm"),
      loadAssetBundle("./assets/manifest.json"),
    ]);
    catalog = core.catalog();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = err instanceof Error ? err.message : "Failed to initialize";
    }
    return;
  }

  let nowSecs = Math.floor(Date.now() / 1000);
  let village = loadAndAdvanceVillage(core, nowSecs);
  saveVillageLocal(village);

  let mode: "base" | "raid" = "base";
  let camera: GridCamera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.5);
  let selectedPalette: BuildPaletteItem | null = null;
  let selectedBuildingId: number | null = 1;
  let hoverTile: GridPos | null = null;

  let raidBrush: RaidBrush = { category: "unit", kind: "Heretics" };
  let raidMarkers: RaidMarkers = { units: [], transcendents: [], totems: [] };
  let replay: RaidReplayPayload | null = null;
  let replayFrameIdx = 0;
  let playing = false;
  let playbackSpeed = 1;
  let lastAnimTs = 0;
  let frameAccumMs = 0;

  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  function computeBench(): BenchBuffsResult {
    return core.computeBenchBuffs(village.core_level, village.bench);
  }

  function redraw(): void {
    if (!canvas) {
      return;
    }
    let ghost: PlacementGhost | null = null;
    if (mode === "base" && selectedPalette && hoverTile) {
      ghost = {
        kind: selectedPalette.kind,
        footprint: selectedPalette.footprint,
        pos: hoverTile,
        valid: canPlaceLocally(village, hoverTile, selectedPalette.footprint, catalog.grid_width, catalog.grid_height),
      };
    }
    const frame = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx] ?? null : null;
    renderGameCanvas(canvas, bundle, camera, {
      mode,
      gridWidth: catalog.grid_width,
      gridHeight: catalog.grid_height,
      village,
      nowSecs,
      selectedBuildingId,
      hoverTile,
      placementGhost: ghost,
      raidMarkers,
      replayFrame: frame,
    });
  }

  function renderHud(): void {
    if (statusEl) {
      statusEl.textContent = `WASM v${core.version()} | Core ${village.core_level}/${catalog.max_core_level}`;
    }
    if (hudResourcesEl) {
      const freeBuilders = Math.max(0, village.builder_count - village.upgrades.length);
      const items = [
        `Core Lv ${village.core_level}`,
        `Builders ${freeBuilders}/${village.builder_count}`,
        `Gold ${village.gold}`,
        `Elixir ${village.elixir}`,
        `Buildings ${village.buildings.length}`,
      ];
      const badges = items.map((txt) => {
        const span = document.createElement("span");
        span.className = "px-2 py-1 bg-[#1b1917] border-2 border-[#3a3631] text-[#f5efe6] font-terminal text-lg";
        span.textContent = txt;
        return span;
      });
      hudResourcesEl.replaceChildren(...badges);
    }
  }

  function renderBuildPalette(): void {
    if (!buildPaletteEl) {
      return;
    }
    const buttons: HTMLElement[] = [];

    const inspectBtn = document.createElement("button");
    inspectBtn.type = "button";
    inspectBtn.className =
      selectedPalette === null
        ? "min-h-[44px] px-2 py-1 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-terminal text-base text-left"
        : "min-h-[44px] px-2 py-1 border-2 border-[#3a3631] bg-[#1b1917] text-[#d6cec0] font-terminal text-base text-left hover:border-[#878075]";
    inspectBtn.textContent = "Inspect / Select";
    inspectBtn.addEventListener("click", () => {
      selectedPalette = null;
      renderBuildPalette();
      redraw();
    });
    buttons.push(inspectBtn);

    for (const item of BUILD_PALETTE) {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = selectedPalette?.id === item.id;
      btn.className = active
        ? "min-h-[44px] px-2 py-1 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-terminal text-base flex items-center gap-2 text-left"
        : "min-h-[44px] px-2 py-1 border-2 border-[#3a3631] bg-[#1b1917] text-[#f5efe6] font-terminal text-base flex items-center gap-2 text-left hover:border-[#878075]";
      const sprite = bundle.sprites.get(item.spriteKey);
      if (sprite) {
        const img = document.createElement("img");
        img.src = `./${sprite.entry.path}`;
        img.alt = item.label;
        img.className = "pixelated w-7 h-7 object-contain shrink-0";
        btn.append(img);
      }
      const lbl = document.createElement("span");
      lbl.textContent = `${item.label} (${item.footprint.w}x${item.footprint.h})`;
      btn.append(lbl);
      btn.addEventListener("click", () => {
        selectedPalette = item;
        renderBuildPalette();
        redraw();
      });
      buttons.push(btn);
    }
    buildPaletteEl.replaceChildren(...buttons);
  }

  function renderInspector(): void {
    if (!inspectorEl) {
      return;
    }
    const b = village.buildings.find((item) => item.id === selectedBuildingId) ?? null;
    if (!b) {
      const p = document.createElement("p");
      p.className = "font-terminal text-lg text-[#b7ae9e]";
      p.textContent = "Click a building on the grid to inspect or upgrade it.";
      inspectorEl.replaceChildren(p);
      return;
    }

    const kindName = buildingKindName(b.kind);
    const wrap = document.createElement("div");
    wrap.className = "space-y-2";

    const header = document.createElement("div");
    header.className = "flex items-center gap-3";
    const sprite = bundle.sprites.get(spriteKeyForBuilding(b.kind));
    if (sprite) {
      const img = document.createElement("img");
      img.src = `./${sprite.entry.path}`;
      img.alt = labelFor(kindName);
      img.className = "pixelated w-10 h-10 border-2 border-[#3a3631] bg-[#141210]";
      header.append(img);
    }
    const titleBox = document.createElement("div");
    const title = document.createElement("div");
    title.className = "font-pixel text-[11px] text-[#e8bc4c]";
    title.textContent = `${labelFor(kindName)} (Lv ${b.level})`;
    const coords = document.createElement("div");
    coords.className = "font-terminal text-base text-[#b7ae9e]";
    coords.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Size ${b.footprint.w}x${b.footprint.h}`;
    titleBox.append(title, coords);
    header.append(titleBox);
    wrap.append(header);

    const activeUpgrade = village.upgrades.find((u) => u.building_id === b.id);
    if (activeUpgrade) {
      const rem = Math.max(0, activeUpgrade.started_at_secs + activeUpgrade.duration_secs - nowSecs);
      const status = document.createElement("div");
      status.className = "font-terminal text-lg text-[#7be6ed]";
      status.textContent = `Upgrading to Lv ${activeUpgrade.target_level} (Builder #${activeUpgrade.builder_id + 1}, ${rem}s remaining)`;
      wrap.append(status);
    } else {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      const maxForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
      const canUp = b.level < maxForB && freeBuilderId(village) !== null;
      upBtn.disabled = !canUp;
      upBtn.className = canUp
        ? "min-h-[44px] w-full px-3 py-2 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-pixel text-[10px] hover:bg-[#493b24]"
        : "min-h-[44px] w-full px-3 py-2 border-2 border-[#3a3631] bg-[#1b1917] text-[#7d7463] font-pixel text-[10px] cursor-not-allowed";
      const dur = upgradeDurationFor(catalog, b);
      upBtn.textContent =
        b.level >= maxForB
          ? b.kind === "Core"
            ? "MAX CORE LEVEL (7)"
            : "UPGRADE CORE FIRST"
          : `UPGRADE TO LV ${b.level + 1} (${dur}S)`;
      upBtn.addEventListener("click", () => {
        const bId = freeBuilderId(village);
        if (bId === null) {
          showToast("No free builders available", true);
          return;
        }
        try {
          village = core.startUpgrade(nowSecs, village, bId, b.id, dur);
          saveVillageLocal(village);
          showToast(`Started upgrade for ${labelFor(kindName)}`);
          refreshAll();
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Upgrade rejected", true);
        }
      });
      wrap.append(upBtn);
    }

    if (typeof b.kind === "object" && "Defense" in b.kind && b.kind.Defense.kind === "WrathfulOrb") {
      const modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className =
        "min-h-[44px] w-full px-3 py-2 border-2 border-[#a855f7] bg-[#2a1a38] text-[#e9d5ff] font-terminal text-lg";
      modeBtn.textContent = `Orb Mode: ${b.orb_mode} (Click to Toggle)`;
      modeBtn.addEventListener("click", () => {
        try {
          village = core.toggleOrbMode(village, b.id);
          saveVillageLocal(village);
          showToast("Toggled Wrathful Orb mode");
          refreshAll();
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Mode toggle failed", true);
        }
      });
      wrap.append(modeBtn);
    }

    inspectorEl.replaceChildren(wrap);
  }

  function renderBench(): void {
    if (!benchEl) {
      return;
    }
    const buffs = computeBench();
    const wrap = document.createElement("div");
    wrap.className = "space-y-2";

    const summary = document.createElement("div");
    summary.className = "font-terminal text-lg text-[#7be6ed] bg-[#1b1917] p-2 border-2 border-[#3a3631]";
    summary.textContent = `Slots ${buffs.used_slots}/${buffs.max_slots} | +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP | +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK (Max 12.0%)`;
    wrap.append(summary);

    const list = document.createElement("div");
    list.className = "flex flex-wrap gap-1";
    for (let i = 0; i < village.bench.length; i += 1) {
      const slot = village.bench[i];
      if (!slot) {
        continue;
      }
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "min-h-[44px] px-2 py-1 border-2 border-[#c8962e] bg-[#2c251a] text-[#f7df86] font-terminal text-base";
      chip.textContent = `${labelFor(slot.unit)} x${slot.count} (Remove)`;
      chip.addEventListener("click", () => {
        village.bench.splice(i, 1);
        saveVillageLocal(village);
        refreshAll();
      });
      list.append(chip);
    }
    wrap.append(list);

    const controls = document.createElement("div");
    controls.className = "flex gap-2";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Select unit to assign to Bench");
    select.className = "min-h-[44px] flex-1 bg-[#1b1917] border-2 border-[#3a3631] px-2 font-terminal text-lg text-[#f5efe6]";
    for (const u of UNIT_LIST) {
      const opt = document.createElement("option");
      opt.value = u;
      opt.textContent = labelFor(u);
      select.append(opt);
    }
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "min-h-[44px] px-3 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-pixel text-[10px]";
    addBtn.textContent = "BENCH";
    addBtn.addEventListener("click", () => {
      if (village.bench.length >= buffs.max_slots) {
        showToast(`Bench full (${buffs.max_slots} max slots at Core Lv ${village.core_level})`, true);
        return;
      }
      village.bench.push({ unit: select.value, level: village.core_level, count: 6 });
      saveVillageLocal(village);
      refreshAll();
    });
    controls.append(select, addBtn);
    wrap.append(controls);

    benchEl.replaceChildren(wrap);
  }

  function renderRaidPalette(): void {
    if (!raidPaletteEl) {
      return;
    }
    const sections: HTMLElement[] = [];

    function addGroup(titleText: string, category: RaidBrush["category"], items: string[], spriteFn: (k: string) => string): void {
      const title = document.createElement("div");
      title.className = "font-pixel text-[10px] text-[#e8bc4c] mt-2 mb-1";
      title.textContent = titleText;
      sections.push(title);

      const grid = document.createElement("div");
      grid.className = "grid grid-cols-2 gap-1";
      for (const k of items) {
        const active = raidBrush.category === category && raidBrush.kind === k;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = active
          ? "min-h-[44px] px-2 py-1 border-2 border-[#7be6ed] bg-[#163136] text-[#e0faff] font-terminal text-base flex items-center gap-2 text-left"
          : "min-h-[44px] px-2 py-1 border-2 border-[#3a3631] bg-[#1b1917] text-[#f5efe6] font-terminal text-base flex items-center gap-2 text-left hover:border-[#878075]";
        const sprite = bundle.sprites.get(spriteFn(k));
        if (sprite) {
          const img = document.createElement("img");
          img.src = `./${sprite.entry.path}`;
          img.alt = labelFor(k);
          img.className = "pixelated w-6 h-6 object-contain shrink-0";
          btn.append(img);
        }
        const lbl = document.createElement("span");
        lbl.textContent = labelFor(k);
        btn.append(lbl);
        btn.addEventListener("click", () => {
          raidBrush = { category, kind: k };
          renderRaidPalette();
        });
        grid.append(btn);
      }
      sections.push(grid);
    }

    addGroup("UNITS (CLICK MAP TO DROP)", "unit", UNIT_LIST, spriteKeyForUnit);
    addGroup("TRANSCENDENT (STRICTLY 1 PER RAID)", "transcendent", TRANSCENDENT_LIST, spriteKeyForTranscendent);
    addGroup("TOTEMS (SPELLS)", "totem", TOTEM_LIST, spriteKeyForTotem);
    raidPaletteEl.replaceChildren(...sections);
  }

  function renderRaidSummary(): void {
    if (!raidSummaryEl) {
      return;
    }
    const transLabel = raidMarkers.transcendents[0]
      ? labelFor(raidMarkers.transcendents[0].kind)
      : "None selected";
    const lines = [
      `Planned Units: ${raidMarkers.units.length}`,
      `Active Transcendent: ${transLabel}`,
      `Planned Totems: ${raidMarkers.totems.length}`,
    ];
    if (replay) {
      const starText = "*".repeat(replay.stars) + "-".repeat(3 - replay.stars);
      lines.push(
        `Result: ${replay.destruction_pct}% Destruction | Stars [${starText}] | Seed ${replay.seed}`,
        `Core Destroyed: ${replay.core_destroyed ? "YES" : "NO"} | Units Survived: ${replay.units_survived}/${replay.units_deployed}`
      );
    }
    const nodes = lines.map((line) => {
      const row = document.createElement("div");
      row.textContent = line;
      return row;
    });
    raidSummaryEl.replaceChildren(...nodes);

    if (playbackBar && replayScrubber && replayReadout) {
      if (replay && replay.frames.length > 0) {
        playbackBar.classList.remove("hidden");
        replayScrubber.max = String(replay.frames.length - 1);
        replayScrubber.value = String(replayFrameIdx);
        const cur = replay.frames[replayFrameIdx];
        replayReadout.textContent = `Tick ${cur?.tick ?? 0}/${replay.total_ticks} | ${cur?.destruction_pct ?? 0}% | ${playbackSpeed}x`;
      } else {
        playbackBar.classList.add("hidden");
      }
    }
  }

  function setMode(next: "base" | "raid"): void {
    mode = next;
    playing = false;
    if (basePanel && raidPanel) {
      basePanel.classList.toggle("hidden", mode !== "base");
      raidPanel.classList.toggle("hidden", mode !== "raid");
    }
    if (tabBaseBtn && tabRaidBtn) {
      tabBaseBtn.className =
        mode === "base"
          ? "min-h-[44px] px-4 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-pixel text-[10px]"
          : "min-h-[44px] px-4 border-2 border-[#3a3631] bg-[#1b1917] text-[#b7ae9e] font-pixel text-[10px]";
      tabRaidBtn.className =
        mode === "raid"
          ? "min-h-[44px] px-4 border-2 border-[#7be6ed] bg-[#163136] text-[#e0faff] font-pixel text-[10px]"
          : "min-h-[44px] px-4 border-2 border-[#3a3631] bg-[#1b1917] text-[#b7ae9e] font-pixel text-[10px]";
    }
    refreshAll();
  }

  function refreshAll(): void {
    renderHud();
    renderBuildPalette();
    renderInspector();
    renderBench();
    renderRaidPalette();
    renderRaidSummary();
    redraw();
  }

  function populateQuickSwarm(): void {
    replay = null;
    playing = false;
    raidMarkers = {
      units: [
        { tick: 0, kind: "Heretics", level: village.core_level, pos: { x: 13, y: 17 } },
        { tick: 0, kind: "Heretics", level: village.core_level, pos: { x: 13, y: 19 } },
        { tick: 2, kind: "Heretics", level: village.core_level, pos: { x: 13, y: 21 } },
        { tick: 4, kind: "Sharpshooter", level: village.core_level, pos: { x: 12, y: 18 } },
        { tick: 4, kind: "Sharpshooter", level: village.core_level, pos: { x: 12, y: 20 } },
        { tick: 6, kind: "CavalryKnights", level: village.core_level, pos: { x: 18, y: 13 } },
        { tick: 8, kind: "Brutes", level: village.core_level, pos: { x: 19, y: 26 } },
        { tick: 10, kind: "Gryphon", level: village.core_level, pos: { x: 26, y: 18 } },
        { tick: 12, kind: "Wyrm", level: village.core_level, pos: { x: 26, y: 20 } },
      ],
      transcendents: [
        { tick: 2, kind: "Euphenia", level: village.core_level, pos: { x: 13, y: 18 } },
      ],
      totems: [
        { tick: 14, kind: "Power", level: village.core_level, pos: { x: 17, y: 19 } },
        { tick: 24, kind: "Immortality", level: village.core_level, pos: { x: 19, y: 19 } },
      ],
    };
    showToast("Loaded Quick Swarm raid preset");
    refreshAll();
  }

  function runRaidSimulation(): void {
    if (raidMarkers.units.length === 0 && raidMarkers.transcendents.length === 0) {
      showToast("Drop at least one Unit or Transcendent on the map first", true);
      return;
    }
    const parsedSeed = Number(seedInput?.value ?? "4242");
    const seed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? Math.floor(parsedSeed) : 4242;
    try {
      replay = core.simulateRaid({
        seed,
        village,
        units: raidMarkers.units,
        transcendents: raidMarkers.transcendents,
        totems: raidMarkers.totems,
        max_ticks: 300,
      });
      replayFrameIdx = 0;
      playing = true;
      frameAccumMs = 0;
      showToast(`Simulated ${replay.frames.length} deterministic frames (Seed ${seed})`);
      renderRaidSummary();
      redraw();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Raid simulation failed", true);
    }
  }

  tabBaseBtn?.addEventListener("click", () => setMode("base"));
  tabRaidBtn?.addEventListener("click", () => setMode("raid"));

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => {
    camera.zoom = Math.min(3, Number((camera.zoom + 0.5).toFixed(1)));
    redraw();
  });
  document.getElementById("btn-zoom-out")?.addEventListener("click", () => {
    camera.zoom = Math.max(1, Number((camera.zoom - 0.5).toFixed(1)));
    redraw();
  });
  document.getElementById("btn-reset-cam")?.addEventListener("click", () => {
    camera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.5);
    redraw();
  });

  document.getElementById("btn-quick-swarm")?.addEventListener("click", populateQuickSwarm);
  document.getElementById("btn-clear-raid")?.addEventListener("click", () => {
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    playing = false;
    refreshAll();
  });
  document.getElementById("btn-simulate-raid")?.addEventListener("click", runRaidSimulation);
  document.getElementById("btn-random-seed")?.addEventListener("click", () => {
    if (seedInput) {
      seedInput.value = String(Math.floor(Math.random() * 900000) + 100000);
    }
  });

  document.getElementById("btn-play-pause")?.addEventListener("click", () => {
    if (!replay) {
      return;
    }
    if (replayFrameIdx >= replay.frames.length - 1) {
      replayFrameIdx = 0;
    }
    playing = !playing;
    renderRaidSummary();
  });
  document.getElementById("btn-speed")?.addEventListener("click", () => {
    const speeds = [0.5, 1, 2, 4];
    const idx = speeds.indexOf(playbackSpeed);
    playbackSpeed = speeds[(idx + 1) % speeds.length] ?? 1;
    renderRaidSummary();
  });
  replayScrubber?.addEventListener("input", () => {
    if (!replay) {
      return;
    }
    playing = false;
    replayFrameIdx = Math.max(0, Math.min(replay.frames.length - 1, Number(replayScrubber.value)));
    renderRaidSummary();
    redraw();
  });

  document.getElementById("btn-open-save")?.addEventListener("click", () => {
    if (saveTextarea) {
      saveTextarea.value = exportVillageBase64(village);
    }
    saveModal?.classList.remove("hidden");
  });
  document.getElementById("btn-close-save")?.addEventListener("click", () => {
    saveModal?.classList.add("hidden");
  });
  document.getElementById("btn-copy-save")?.addEventListener("click", async () => {
    if (!saveTextarea) {
      return;
    }
    try {
      await navigator.clipboard.writeText(saveTextarea.value);
      showToast("Copied base64 save string");
    } catch {
      saveTextarea.select();
      showToast("Select and copy the base64 text");
    }
  });
  document.getElementById("btn-import-save")?.addEventListener("click", () => {
    if (!saveTextarea) {
      return;
    }
    try {
      const imported = importVillageBase64(saveTextarea.value);
      const advanced = core.advanceVillage(nowSecs, imported);
      village = advanced.village;
      saveVillageLocal(village);
      saveModal?.classList.add("hidden");
      showToast("Imported village save successfully");
      refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Invalid base64 save", true);
    }
  });
  document.getElementById("btn-reset-save")?.addEventListener("click", () => {
    village = core.starterVillage(nowSecs);
    saveVillageLocal(village);
    selectedBuildingId = 1;
    replay = null;
    saveModal?.classList.add("hidden");
    showToast("Reset to starter village");
    refreshAll();
  });

  canvas.addEventListener("pointerdown", (ev) => {
    isDragging = true;
    dragMoved = false;
    dragStartX = ev.clientX;
    dragStartY = ev.clientY;
    camStartX = camera.offsetX;
    camStartY = camera.offsetY;
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener("pointermove", (ev) => {
    hoverTile = screenToTile(canvas, camera, ev.clientX, ev.clientY);
    if (isDragging) {
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragMoved = true;
      }
      if (dragMoved) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);
        camera.offsetX = Math.round(camStartX + dx * scaleX);
        camera.offsetY = Math.round(camStartY + dy * scaleY);
      }
    }
    redraw();
  });

  canvas.addEventListener("pointercancel", (ev) => {
    isDragging = false;
    dragMoved = false;
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
  });

  canvas.addEventListener("pointerup", (ev) => {
    if (!isDragging) {
      return;
    }
    isDragging = false;
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
    if (dragMoved) {
      return;
    }
    const tile = screenToTile(canvas, camera, ev.clientX, ev.clientY);
    if (tile.x < 0 || tile.y < 0 || tile.x >= catalog.grid_width || tile.y >= catalog.grid_height) {
      return;
    }

    if (mode === "base") {
      if (selectedPalette) {
        const candidate: PlacedBuildingPayload = {
          id: nextBuildingId(village),
          kind: selectedPalette.kind,
          level: 1,
          pos: tile,
          footprint: selectedPalette.footprint,
          orb_mode: "SingleRamping",
        };
        try {
          village = core.placeBuilding(village, candidate);
          saveVillageLocal(village);
          selectedBuildingId = candidate.id;
          showToast(`Placed ${selectedPalette.label} at (${tile.x}, ${tile.y})`);
          refreshAll();
        } catch {
          showToast("Cannot place here (collision or out of bounds)", true);
        }
      } else {
        const hit = findBuildingAtTile(village, tile);
        selectedBuildingId = hit ? hit.id : null;
        renderInspector();
        redraw();
      }
    } else {
      replay = null;
      playing = false;
      if (raidBrush.category === "unit") {
        raidMarkers.units.push({
          tick: Math.min(40, raidMarkers.units.length * 2),
          kind: raidBrush.kind,
          level: village.core_level,
          pos: tile,
        });
      } else if (raidBrush.category === "transcendent") {
        raidMarkers.transcendents = [
          { tick: 2, kind: raidBrush.kind, level: village.core_level, pos: tile },
        ];
        showToast(`Active Transcendent set to ${labelFor(raidBrush.kind)} (1 max)`);
      } else {
        raidMarkers.totems.push({
          tick: 12 + raidMarkers.totems.length * 8,
          kind: raidBrush.kind,
          level: village.core_level,
          pos: tile,
        });
      }
      renderRaidSummary();
      redraw();
    }
  });

  canvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.25 : -0.25;
      camera.zoom = Math.max(0.75, Math.min(3, Number((camera.zoom + delta).toFixed(2))));
      redraw();
    },
    { passive: false }
  );

  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && saveModal && !saveModal.classList.contains("hidden")) {
      saveModal.classList.add("hidden");
      return;
    }
    if (saveModal && !saveModal.classList.contains("hidden")) {
      return;
    }
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }
    const panStep = 24;
    if (ev.key === "ArrowLeft" || ev.key === "a") {
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
      }
      camera.offsetX += panStep;
      redraw();
    } else if (ev.key === "ArrowRight" || ev.key === "d") {
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
      }
      camera.offsetX -= panStep;
      redraw();
    } else if (ev.key === "ArrowUp" || ev.key === "w") {
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
      }
      camera.offsetY += panStep;
      redraw();
    } else if (ev.key === "ArrowDown" || ev.key === "s") {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
      }
      camera.offsetY -= panStep;
      redraw();
    }
  });

  window.setInterval(() => {
    nowSecs = Math.floor(Date.now() / 1000);
    if (village.upgrades.length > 0 || nowSecs - village.last_saved_timestamp >= 10) {
      try {
        village = core.advanceVillage(nowSecs, village).village;
        saveVillageLocal(village);
        renderHud();
        renderInspector();
        renderBench();
        if (mode === "base") {
          redraw();
        }
      } catch {
      }
    }
  }, 1000);

  function tickAnimation(ts: number): void {
    if (lastAnimTs === 0) {
      lastAnimTs = ts;
    }
    const dt = ts - lastAnimTs;
    lastAnimTs = ts;
    if (playing && replay && replay.frames.length > 0) {
      frameAccumMs += dt * playbackSpeed;
      const frameIntervalMs = 200;
      if (frameAccumMs >= frameIntervalMs) {
        const advance = Math.floor(frameAccumMs / frameIntervalMs);
        frameAccumMs %= frameIntervalMs;
        replayFrameIdx = Math.min(replay.frames.length - 1, replayFrameIdx + advance);
        if (replayFrameIdx >= replay.frames.length - 1) {
          playing = false;
        }
        renderRaidSummary();
        redraw();
      }
    }
    window.requestAnimationFrame(tickAnimation);
  }

  setMode("base");
  window.requestAnimationFrame(tickAnimation);
}

void boot();
