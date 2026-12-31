import { loadAssetBundle, type AssetBundle } from "./assets.js";
import {
  centerCameraOnGrid,
  clampCamera,
  MAX_CAMERA_ZOOM,
  MIN_CAMERA_ZOOM,
  renderGameCanvas,
  screenToTile,
  zoomCameraAt,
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
  type BuildingKindJson,
  type CampaignStagePayload,
  type CoreCatalogPayload,
  type Footprint,
  type GridPos,
  type PlacedBuildingPayload,
  type RaidReplayPayload,
  type UnitLevelsPayload,
  type UnitStatsReportPayload,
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
  { id: "awakening", label: "Awakening Chamber", kind: { Offense: { kind: "AwakeningChamber" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.awakening_chamber" },
  { id: "training", label: "Training Center", kind: { Offense: { kind: "TrainingCenter" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.training_center" },
  { id: "hub", label: "Hub", kind: { Offense: { kind: "Hub" } }, footprint: { w: 4, h: 4 }, spriteKey: "offense.hub" },
  { id: "shrine", label: "Transcendent Shrine", kind: { Offense: { kind: "TranscendentShrine" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.transcendent_shrine" },
  { id: "forge", label: "Totem Forge", kind: { Offense: { kind: "TotemForge" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.totem_forge" },
];

const UNIT_LIST = ["Heretics", "Sharpshooter", "Crusader", "CavalryKnights", "Brutes", "Gryphon", "Wyrm"];
const TRANSCENDENT_LIST = ["Krypton", "Euphenia", "Midas", "CountRaatid"];
const TOTEM_LIST = ["Power", "Endurance", "Immortality", "Focus", "Redemption", "Mist"];

function unitLevelFromVillage(levels: UnitLevelsPayload, kind: string): number {
  switch (kind) {
    case "Heretics":
      return levels.heretics;
    case "Sharpshooter":
      return levels.sharpshooter;
    case "Crusader":
      return levels.crusader;
    case "CavalryKnights":
      return levels.cavalry_knights;
    case "Brutes":
      return levels.brutes;
    case "Gryphon":
      return levels.gryphon;
    default:
      return levels.wyrm;
  }
}

function canPlaceLocally(village: VillageStatePayload, pos: GridPos, fp: Footprint, gridW: number, gridH: number): boolean {
  if (village.buildings.length >= 256 || pos.x < 0 || pos.y < 0 || pos.x + fp.w > gridW || pos.y + fp.h > gridH) {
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

function formatDuration(secs: number): string {
  if (secs < 60) {
    return `${secs}s`;
  }
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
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
  const canvasTitleEl = document.getElementById("canvas-title");
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const tabBaseBtn = document.getElementById("tab-base") as HTMLButtonElement | null;
  const tabCampaignBtn = document.getElementById("tab-campaign") as HTMLButtonElement | null;
  const tabRaidBtn = document.getElementById("tab-raid") as HTMLButtonElement | null;
  const basePanel = document.getElementById("panel-base");
  const campaignPanel = document.getElementById("panel-campaign");
  const raidPanel = document.getElementById("panel-raid");
  const buildPaletteEl = document.getElementById("build-palette");
  const inspectorEl = document.getElementById("building-inspector");
  const awakeningEl = document.getElementById("awakening-panel");
  const benchEl = document.getElementById("bench-panel");
  const campaignListEl = document.getElementById("campaign-list");
  const raidTargetBannerEl = document.getElementById("raid-target-banner");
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

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener("change", (ev) => {
    reducedMotion = ev.matches;
  });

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
    }, 3500);
  }

  let core: LiegeCoreWasm;
  let bundle: AssetBundle;
  let catalog: CoreCatalogPayload;
  let campaigns: CampaignStagePayload[];
  try {
    [core, bundle] = await Promise.all([
      LiegeCoreWasm.load("./wasm/liege_core.wasm"),
      loadAssetBundle("./assets/manifest.json"),
    ]);
    catalog = core.catalog();
    campaigns = core.campaigns();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = err instanceof Error ? err.message : "Failed to initialize";
    }
    return;
  }

  let nowSecs = Math.floor(Date.now() / 1000);
  let village = loadAndAdvanceVillage(core, nowSecs);
  saveVillageLocal(village);
  let unitStatsReport: UnitStatsReportPayload = core.unitStats(village);

  let mode: "base" | "campaign" | "raid" = "base";
  let camera: GridCamera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.15);
  let selectedPalette: BuildPaletteItem | null = null;
  let selectedBuildingId: number | null = 1;
  let hoverTile: GridPos | null = null;

  let activeCampaignId: number | null = campaigns[0]?.id ?? null;
  let raidTargetCampaignId: number | null = null;

  let raidBrush: RaidBrush = { category: "unit", kind: "Heretics" };
  let raidMarkers: RaidMarkers = { units: [], transcendents: [], totems: [] };
  let replay: RaidReplayPayload | null = null;
  let replayFrameIdx = 0;
  let playing = false;
  let raidClaimed = false;
  let playbackSpeed = 1;
  let lastAnimTs = 0;
  let frameAccumMs = 0;
  let lastDrawTs = 0;
  let inspectorTimerEl: HTMLElement | null = null;
  let labTimerEl: HTMLElement | null = null;

  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  function activeMapVillage(): VillageStatePayload {
    if (mode === "campaign" && activeCampaignId !== null) {
      const stage = campaigns.find((c) => c.id === activeCampaignId);
      if (stage) {
        return stage.village;
      }
    }
    if (mode === "raid" && raidTargetCampaignId !== null) {
      const stage = campaigns.find((c) => c.id === raidTargetCampaignId);
      if (stage) {
        return stage.village;
      }
    }
    return village;
  }

  function redraw(animTimeMs: number): void {
    if (!canvas) {
      return;
    }
    const mapVillage = activeMapVillage();
    let ghost: PlacementGhost | null = null;
    if (mode === "base" && selectedPalette && hoverTile) {
      ghost = {
        kind: selectedPalette.kind,
        footprint: selectedPalette.footprint,
        pos: hoverTile,
        valid: canPlaceLocally(village, hoverTile, selectedPalette.footprint, catalog.grid_width, catalog.grid_height),
      };
    }
    const curFrame = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx] ?? null : null;
    const nextFrame = replay && replay.frames[replayFrameIdx + 1] ? replay.frames[replayFrameIdx + 1] ?? null : null;
    const frameIntervalMs = 200;
    const frameAlpha = playing && curFrame && nextFrame ? Math.min(1, frameAccumMs / frameIntervalMs) : 0;

    renderGameCanvas(canvas, bundle, camera, {
      mode,
      gridWidth: catalog.grid_width,
      gridHeight: catalog.grid_height,
      village: mapVillage,
      nowSecs,
      animTimeMs,
      reducedMotion,
      selectedBuildingId,
      hoverTile,
      placementGhost: ghost,
      raidMarkers,
      replayFrame: curFrame,
      nextReplayFrame: nextFrame,
      frameAlpha,
    });
  }

  function renderHud(): void {
    unitStatsReport = core.unitStats(village);
    if (statusEl) {
      statusEl.textContent = `WASM v${core.version()} | Core ${village.core_level}/${catalog.max_core_level}`;
    }
    if (hudResourcesEl) {
      const freeBuilders = Math.max(0, village.builder_count - village.upgrades.length);
      const totalStars = village.campaign_stars.reduce((acc, s) => acc + s, 0);
      const labText = village.active_research
        ? `Lab: ${labelFor(village.active_research.unit)} -> Lv ${village.active_research.target_level}`
        : `Lab: Lv ${unitStatsReport.chamber_level} Idle`;
      const items = [
        `Core Lv ${village.core_level}`,
        `Builders ${freeBuilders}/${village.builder_count}`,
        `Gold ${village.gold}`,
        `Elixir ${village.elixir}`,
        labText,
        `Campaign Stars ${totalStars}/21`,
      ];
      const badges = items.map((txt) => {
        const span = document.createElement("span");
        span.className = "px-2 py-1 bg-[#1b1917] border-2 border-[#3a3631] text-[#f5efe6] font-terminal text-lg";
        span.textContent = txt;
        return span;
      });
      hudResourcesEl.replaceChildren(...badges);
    }
    if (canvasTitleEl) {
      if (mode === "base") {
        canvasTitleEl.textContent = "YOUR VILLAGE (DRAG TO PAN, WHEEL TO ZOOM, CLICK TO BUILD OR UPGRADE)";
      } else if (mode === "campaign") {
        const st = campaigns.find((c) => c.id === activeCampaignId);
        canvasTitleEl.textContent = st
          ? `CAMPAIGN STAGE ${st.id}: ${st.name.toUpperCase()} (CORE ${st.recommended_core})`
          : "SINGLEPLAYER CAMPAIGNS";
      } else {
        const st = campaigns.find((c) => c.id === raidTargetCampaignId);
        canvasTitleEl.textContent = st
          ? `RAIDING CAMPAIGN STAGE ${st.id}: ${st.name.toUpperCase()}`
          : "PRACTICE RAID ON YOUR OWN VILLAGE";
      }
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
    inspectBtn.textContent = "Inspect / Select Building";
    inspectBtn.addEventListener("click", () => {
      selectedPalette = null;
      renderBuildPalette();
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
      p.textContent = "Click any building on the grid to inspect stats or start a timed upgrade.";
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

    if (typeof b.kind === "object" && "Defense" in b.kind) {
      const dSpec = catalog.defenses.find((d) => d.kind === (b.kind as { Defense: { kind: string } }).Defense.kind);
      if (dSpec) {
        const statsLine = document.createElement("div");
        statsLine.className = "font-terminal text-base text-[#d6cec0] bg-[#141210] p-2 border border-[#3a3631]";
        const mythTag = dSpec.is_mythical ? " | MYTHICAL (1.75x vs Brutes)" : "";
        const deadZone = dSpec.min_range_tiles > 0 ? ` | Min Range ${dSpec.min_range_tiles}` : "";
        statsLine.textContent = `Domain: ${dSpec.target_domain} | Range: ${dSpec.max_range_tiles}${deadZone}${mythTag}`;
        wrap.append(statsLine);
      }
    }

    inspectorTimerEl = null;
    const activeUpgrade = village.upgrades.find((u) => u.building_id === b.id);
    if (activeUpgrade) {
      const rem = Math.max(0, activeUpgrade.started_at_secs + activeUpgrade.duration_secs - nowSecs);
      const status = document.createElement("div");
      status.className = "font-terminal text-lg text-[#7be6ed]";
      status.textContent = `Upgrading to Lv ${activeUpgrade.target_level} (Builder #${activeUpgrade.builder_id + 1}, ${formatDuration(rem)} left)`;
      inspectorTimerEl = status;
      wrap.append(status);
    } else {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      const maxForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
      const preview = core.buildingUpgradeCost(b.kind, b.level);
      const hasBuilder = freeBuilderId(village) !== null;
      const canAfford = village.gold >= preview.gold && village.elixir >= preview.elixir;
      const canUp = b.level < maxForB && hasBuilder && canAfford;
      upBtn.disabled = !canUp;
      upBtn.className = canUp
        ? "min-h-[44px] w-full px-3 py-2 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-pixel text-[10px] hover:bg-[#493b24]"
        : "min-h-[44px] w-full px-3 py-2 border-2 border-[#3a3631] bg-[#1b1917] text-[#7d7463] font-pixel text-[10px] cursor-not-allowed";
      const costStr = preview.gold > 0 ? `${preview.gold}G` : `${preview.elixir}E`;
      upBtn.textContent =
        b.level >= maxForB
          ? b.kind === "Core"
            ? "MAX CORE LEVEL (7)"
            : "UPGRADE CORE FIRST"
          : !canAfford
            ? `NEED ${costStr} (${formatDuration(preview.duration_secs)})`
            : !hasBuilder
              ? "NO FREE BUILDER"
              : `UPGRADE LV ${b.level + 1} (${costStr}, ${formatDuration(preview.duration_secs)})`;
      upBtn.addEventListener("click", () => {
        const bId = freeBuilderId(village);
        if (bId === null) {
          showToast("No free builders available", true);
          return;
        }
        try {
          village = core.startUpgradeAuto(nowSecs, village, bId, b.id);
          saveVillageLocal(village);
          showToast(`Started timed upgrade for ${labelFor(kindName)}`);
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

  function renderAwakeningChamber(): void {
    if (!awakeningEl) {
      return;
    }
    const nodes: HTMLElement[] = [];

    labTimerEl = null;
    const header = document.createElement("div");
    header.className = "bg-[#1b1917] border-2 border-[#5b21b6] p-2 font-terminal text-lg text-[#e9d5ff]";
    if (unitStatsReport.chamber_level === 0) {
      header.textContent = "Place an Awakening Chamber from the Build Palette to level up Units.";
    } else if (village.active_research) {
      const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
      header.textContent = `Awakening ${labelFor(village.active_research.unit)} -> Lv ${village.active_research.target_level} (${formatDuration(rem)} left)`;
      labTimerEl = header;
    } else {
      header.textContent = `Awakening Chamber Lv ${unitStatsReport.chamber_level} (Max Unit Lv ${Math.min(unitStatsReport.chamber_level, village.core_level)})`;
    }
    nodes.push(header);

    for (const u of unitStatsReport.units) {
      const row = document.createElement("div");
      row.className = "bg-[#1b1917] border-2 border-[#3a3631] p-2 flex items-center justify-between gap-2";

      const left = document.createElement("div");
      left.className = "flex items-center gap-2 min-w-0";
      const sp = bundle.sprites.get(spriteKeyForUnit(u.kind));
      if (sp) {
        const img = document.createElement("img");
        img.src = `./${sp.entry.path}`;
        img.alt = labelFor(u.kind);
        img.className = "pixelated w-7 h-7 shrink-0";
        left.append(img);
      }
      const info = document.createElement("div");
      const nameRow = document.createElement("div");
      nameRow.className = "font-terminal text-lg text-[#f5efe6] leading-tight";
      nameRow.textContent = `${labelFor(u.kind)} Lv ${u.level} (Space ${u.housing_space})`;
      const statRow = document.createElement("div");
      statRow.className = "font-terminal text-sm text-[#7be6ed] leading-tight";
      const hpStr = u.buffed_hp > u.base_hp ? `${u.base_hp}->${u.buffed_hp}` : `${u.base_hp}`;
      const dpsStr = u.buffed_dps > u.base_dps ? `${u.base_dps}->${u.buffed_dps}` : `${u.base_dps}`;
      statRow.textContent = `HP ${hpStr} | DPS ${dpsStr}`;
      info.append(nameRow, statRow);
      left.append(info);

      const btn = document.createElement("button");
      btn.type = "button";
      const canAfford = village.elixir >= u.awakening_elixir_cost;
      const enabled = u.can_awaken_next && canAfford;
      btn.disabled = !enabled;
      btn.className = enabled
        ? "min-h-[44px] px-2 border-2 border-[#c084fc] bg-[#2a1a38] text-[#f3e8ff] font-terminal text-base shrink-0"
        : "min-h-[44px] px-2 border-2 border-[#3a3631] bg-[#141210] text-[#7d7463] font-terminal text-base shrink-0 cursor-not-allowed";
      btn.textContent =
        u.level >= catalog.max_core_level
          ? "MAX"
          : !u.can_awaken_next
            ? village.active_research
              ? "BUSY"
              : "UPG LAB"
            : `${u.awakening_elixir_cost}E / ${formatDuration(u.awakening_secs)}`;
      btn.addEventListener("click", () => {
        try {
          village = core.startAwakening(nowSecs, village, u.kind);
          saveVillageLocal(village);
          showToast(`Started awakening ${labelFor(u.kind)} to Lv ${u.level + 1}`);
          refreshAll();
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Awakening failed", true);
        }
      });

      row.append(left, btn);
      nodes.push(row);
    }

    awakeningEl.replaceChildren(...nodes);
  }

  function renderBench(): void {
    if (!benchEl) {
      return;
    }
    const buffs = unitStatsReport.bench_buffs;
    const wrap = document.createElement("div");
    wrap.className = "space-y-2";

    const summary = document.createElement("div");
    summary.className = "font-terminal text-lg text-[#7be6ed] bg-[#1b1917] p-2 border-2 border-[#3a3631]";
    summary.textContent = `Slots ${buffs.used_slots}/${buffs.max_slots} | +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP | +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK (Cap 12.0%)`;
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
      chip.textContent = `${labelFor(slot.unit)} Lv ${slot.level} x${slot.count} (Remove)`;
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
      opt.textContent = `${labelFor(u)} (Lv ${unitLevelFromVillage(village.unit_levels, u)})`;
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
      const chosen = select.value;
      const lv = unitLevelFromVillage(village.unit_levels, chosen);
      village.bench.push({ unit: chosen, level: lv, count: 6 });
      saveVillageLocal(village);
      refreshAll();
    });
    controls.append(select, addBtn);
    wrap.append(controls);

    benchEl.replaceChildren(wrap);
  }

  function renderCampaignList(): void {
    if (!campaignListEl) {
      return;
    }
    const cards: HTMLElement[] = [];
    for (const st of campaigns) {
      const earned = village.campaign_stars[st.id - 1] ?? 0;
      const starsStr = "*".repeat(earned) + "-".repeat(3 - earned);
      const selected = activeCampaignId === st.id;

      const card = document.createElement("div");
      card.className = selected
        ? "bg-[#2c251a] border-2 border-[#e8bc4c] p-3 space-y-2"
        : "bg-[#1b1917] border-2 border-[#3a3631] p-3 space-y-2";

      const top = document.createElement("div");
      top.className = "flex items-center justify-between gap-2";
      const title = document.createElement("div");
      title.className = "font-pixel text-[10px] text-[#e8bc4c]";
      title.textContent = `${st.id}. ${st.name}`;
      const badge = document.createElement("span");
      badge.className = "font-terminal text-lg text-[#7be6ed]";
      badge.textContent = `[${starsStr}] Core ${st.recommended_core}`;
      top.append(title, badge);

      const hint = document.createElement("p");
      hint.className = "font-terminal text-base text-[#d6cec0] leading-snug";
      hint.textContent = st.strategy_hint;

      const reward = document.createElement("div");
      reward.className = "font-terminal text-base text-[#f7df86]";
      reward.textContent = `Rewards: ${st.reward_gold} Gold / ${st.reward_elixir} Elixir`;

      const actions = document.createElement("div");
      actions.className = "flex gap-2";

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "min-h-[44px] flex-1 px-2 border-2 border-[#534f49] bg-[#24201c] text-[#f5efe6] font-terminal text-lg";
      previewBtn.textContent = "Preview Base";
      previewBtn.addEventListener("click", () => {
        activeCampaignId = st.id;
        renderCampaignList();
        renderHud();
      });

      const raidBtn = document.createElement("button");
      raidBtn.type = "button";
      raidBtn.className = "min-h-[44px] flex-1 px-2 border-2 border-[#7be6ed] bg-[#163136] text-[#e0faff] font-pixel text-[10px]";
      raidBtn.textContent = "RAID STAGE";
      raidBtn.addEventListener("click", () => {
        activeCampaignId = st.id;
        raidTargetCampaignId = st.id;
        raidMarkers = { units: [], transcendents: [], totems: [] };
        replay = null;
        playing = false;
        raidClaimed = false;
        setMode("raid");
      });

      actions.append(previewBtn, raidBtn);
      card.append(top, hint, reward, actions);
      cards.push(card);
    }
    campaignListEl.replaceChildren(...cards);
  }

  function renderRaidPalette(): void {
    if (!raidPaletteEl) {
      return;
    }
    const sections: HTMLElement[] = [];

    function addGroup(
      titleText: string,
      category: RaidBrush["category"],
      items: string[],
      spriteFn: (k: string) => string
    ): void {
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
        if (category === "unit") {
          const uStat = unitStatsReport.units.find((x) => x.kind === k);
          lbl.textContent = uStat
            ? `${labelFor(k)} L${uStat.level} (${uStat.buffed_hp}HP/${uStat.buffed_dps}DPS)`
            : labelFor(k);
        } else {
          lbl.textContent = labelFor(k);
        }
        btn.append(lbl);
        btn.addEventListener("click", () => {
          raidBrush = { category, kind: k };
          renderRaidPalette();
        });
        grid.append(btn);
      }
      sections.push(grid);
    }

    addGroup("UNITS (AWAKENED + BENCH STATS)", "unit", UNIT_LIST, spriteKeyForUnit);
    addGroup("TRANSCENDENT (STRICTLY 1 PER RAID)", "transcendent", TRANSCENDENT_LIST, spriteKeyForTranscendent);
    addGroup("TOTEMS (SPELLS)", "totem", TOTEM_LIST, spriteKeyForTotem);
    raidPaletteEl.replaceChildren(...sections);
  }

  function renderRaidSummary(): void {
    if (raidTargetBannerEl) {
      const stage = campaigns.find((c) => c.id === raidTargetCampaignId);
      raidTargetBannerEl.textContent = stage
        ? `Campaign Stage ${stage.id}: ${stage.name} | Hint: ${stage.strategy_hint}`
        : "Practice Mode: Attacking Your Own Village (Pick a Stage in Campaigns for Loot)";
    }
    if (!raidSummaryEl) {
      return;
    }
    const buffs = unitStatsReport.bench_buffs;
    const transLabel = raidMarkers.transcendents[0]
      ? labelFor(raidMarkers.transcendents[0].kind)
      : "None selected";
    const lines = [
      `Bench Passives Active: +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP / +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK`,
      `Planned Units: ${raidMarkers.units.length} | Totems: ${raidMarkers.totems.length}`,
      `Active Transcendent: ${transLabel}`,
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

  function setMode(next: "base" | "campaign" | "raid"): void {
    mode = next;
    playing = false;
    basePanel?.classList.toggle("hidden", mode !== "base");
    campaignPanel?.classList.toggle("hidden", mode !== "campaign");
    raidPanel?.classList.toggle("hidden", mode !== "raid");

    const activeCls = "min-h-[44px] px-3 border-2 border-[#e8bc4c] bg-[#362c1c] text-[#f7df86] font-pixel text-[10px]";
    const raidActiveCls = "min-h-[44px] px-3 border-2 border-[#7be6ed] bg-[#163136] text-[#e0faff] font-pixel text-[10px]";
    const idleCls = "min-h-[44px] px-3 border-2 border-[#3a3631] bg-[#1b1917] text-[#b7ae9e] font-pixel text-[10px]";

    if (tabBaseBtn) {
      tabBaseBtn.className = mode === "base" ? activeCls : idleCls;
    }
    if (tabCampaignBtn) {
      tabCampaignBtn.className = mode === "campaign" ? activeCls : idleCls;
    }
    if (tabRaidBtn) {
      tabRaidBtn.className = mode === "raid" ? raidActiveCls : idleCls;
    }
    refreshAll();
  }

  function refreshAll(): void {
    renderHud();
    renderBuildPalette();
    renderInspector();
    renderAwakeningChamber();
    renderBench();
    renderCampaignList();
    renderRaidPalette();
    renderRaidSummary();
  }

  function claimCampaignIfEligible(): void {
    if (raidClaimed || raidTargetCampaignId === null || !replay || replay.stars <= 0) {
      return;
    }
    raidClaimed = true;
    try {
      const claimed = core.claimCampaign(village, raidTargetCampaignId, replay.stars);
      village = claimed.village;
      saveVillageLocal(village);
      showToast(
        `Campaign Stage ${raidTargetCampaignId}: ${replay.stars} Stars! +${claimed.gold_awarded} Gold / +${claimed.elixir_awarded} Elixir`
      );
      refreshAll();
    } catch {
    }
  }

  function runRaidSimulation(preserveFrameTick = false): void {
    if (raidMarkers.units.length === 0 && raidMarkers.transcendents.length === 0) {
      showToast("Drop at least one Unit or Transcendent on the map first", true);
      return;
    }
    const parsedSeed = Number(seedInput?.value ?? "4242");
    const seed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? Math.floor(parsedSeed) : 4242;
    const targetMap = activeMapVillage();
    const prevIdx = preserveFrameTick ? replayFrameIdx : 0;
    try {
      replay = core.simulateRaid({
        seed,
        village: targetMap,
        attacker_core_level: village.core_level,
        attacker_bench: village.bench,
        units: raidMarkers.units,
        transcendents: raidMarkers.transcendents,
        totems: raidMarkers.totems,
        max_ticks: 600,
      });
      replayFrameIdx = Math.max(0, Math.min(replay.frames.length - 1, prevIdx));
      playing = true;
      frameAccumMs = 0;
      if (!preserveFrameTick) {
        showToast(`Raid live: ${replay.destruction_pct}% projected (${replay.stars} Stars, Seed ${seed})`);
      }
      refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Raid simulation failed", true);
    }
  }

  function populateQuickSwarm(): void {
    replay = null;
    playing = false;
    raidClaimed = false;
    const lvOf = (k: string): number => unitLevelFromVillage(village.unit_levels, k);
    raidMarkers = {
      units: [
        { tick: 0, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 12, y: 17 } },
        { tick: 0, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 12, y: 19 } },
        { tick: 2, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 12, y: 21 } },
        { tick: 4, kind: "Sharpshooter", level: lvOf("Sharpshooter"), pos: { x: 11, y: 18 } },
        { tick: 4, kind: "Sharpshooter", level: lvOf("Sharpshooter"), pos: { x: 11, y: 20 } },
        { tick: 6, kind: "Crusader", level: lvOf("Crusader"), pos: { x: 15, y: 12 } },
        { tick: 6, kind: "CavalryKnights", level: lvOf("CavalryKnights"), pos: { x: 18, y: 11 } },
        { tick: 8, kind: "Brutes", level: lvOf("Brutes"), pos: { x: 19, y: 27 } },
        { tick: 10, kind: "Gryphon", level: lvOf("Gryphon"), pos: { x: 27, y: 18 } },
        { tick: 12, kind: "Wyrm", level: lvOf("Wyrm"), pos: { x: 27, y: 20 } },
      ],
      transcendents: [
        { tick: 2, kind: "Euphenia", level: village.core_level, pos: { x: 12, y: 18 } },
      ],
      totems: [
        { tick: 14, kind: "Power", level: village.core_level, pos: { x: 17, y: 19 } },
        { tick: 24, kind: "Immortality", level: village.core_level, pos: { x: 19, y: 19 } },
      ],
    };
    runRaidSimulation(false);
  }

  tabBaseBtn?.addEventListener("click", () => setMode("base"));
  tabCampaignBtn?.addEventListener("click", () => setMode("campaign"));
  tabRaidBtn?.addEventListener("click", () => setMode("raid"));

  document.getElementById("btn-target-own")?.addEventListener("click", () => {
    raidTargetCampaignId = null;
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    playing = false;
    raidClaimed = false;
    refreshAll();
  });

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => {
    camera = zoomCameraAt(
      canvas,
      camera,
      Math.min(MAX_CAMERA_ZOOM, Number((camera.zoom + 0.25).toFixed(2))),
      canvas.width / 2,
      canvas.height / 2,
      catalog.grid_width,
      catalog.grid_height
    );
  });
  document.getElementById("btn-zoom-out")?.addEventListener("click", () => {
    camera = zoomCameraAt(
      canvas,
      camera,
      Math.max(MIN_CAMERA_ZOOM, Number((camera.zoom - 0.25).toFixed(2))),
      canvas.width / 2,
      canvas.height / 2,
      catalog.grid_width,
      catalog.grid_height
    );
  });
  document.getElementById("btn-reset-cam")?.addEventListener("click", () => {
    camera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.15);
  });

  document.getElementById("btn-quick-swarm")?.addEventListener("click", populateQuickSwarm);
  document.getElementById("btn-clear-raid")?.addEventListener("click", () => {
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    playing = false;
    raidClaimed = false;
    refreshAll();
  });
  document.getElementById("btn-simulate-raid")?.addEventListener("click", () => runRaidSimulation(false));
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
    frameAccumMs = 0;
    renderRaidSummary();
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
        camera = clampCamera(
          canvas,
          {
            ...camera,
            offsetX: Math.round(camStartX + dx * scaleX),
            offsetY: Math.round(camStartY + dy * scaleY),
          },
          catalog.grid_width,
          catalog.grid_height
        );
      }
    }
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
      }
    } else if (mode === "raid") {
      const targetMap = activeMapVillage();
      const currentTick = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx]?.tick ?? 0 : 0;
      const hadReplay = replay !== null;
      if (raidBrush.category !== "totem" && findBuildingAtTile(targetMap, tile) !== null) {
        showToast("Deploy units outside building footprints", true);
        return;
      }
      if (raidBrush.category === "unit") {
        if (raidMarkers.units.length >= 200) {
          showToast("Unit deployment cap reached (200 max)", true);
          return;
        }
        raidMarkers.units.push({
          tick: hadReplay ? currentTick : 0,
          kind: raidBrush.kind,
          level: unitLevelFromVillage(village.unit_levels, raidBrush.kind),
          pos: tile,
        });
        runRaidSimulation(hadReplay);
      } else if (raidBrush.category === "transcendent") {
        if (hadReplay && raidMarkers.transcendents.length >= 1) {
          showToast("Strictly 1 Transcendent can be deployed per raid", true);
          return;
        }
        raidMarkers.transcendents = [
          { tick: hadReplay ? currentTick : 0, kind: raidBrush.kind, level: village.core_level, pos: tile },
        ];
        runRaidSimulation(hadReplay);
        showToast(`Deployed ${labelFor(raidBrush.kind)} (1 max per raid)`);
      } else {
        if (raidMarkers.totems.length >= 32) {
          showToast("Totem deployment cap reached (32 max)", true);
          return;
        }
        raidMarkers.totems.push({
          tick: hadReplay ? currentTick : 4,
          kind: raidBrush.kind,
          level: village.core_level,
          pos: tile,
        });
        if (raidMarkers.units.length > 0 || raidMarkers.transcendents.length > 0) {
          runRaidSimulation(hadReplay);
        } else {
          renderRaidSummary();
        }
      }
    }
  });

  canvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const anchorX = (ev.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
      const anchorY = (ev.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
      const delta = ev.deltaY < 0 ? 0.15 : -0.15;
      const nextZoom = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, Number((camera.zoom + delta).toFixed(2))));
      camera = zoomCameraAt(canvas, camera, nextZoom, anchorX, anchorY, catalog.grid_width, catalog.grid_height);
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
    const panStep = 28;
    if (ev.key === "ArrowLeft" || ev.key === "a") {
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
      }
      camera = clampCamera(canvas, { ...camera, offsetX: camera.offsetX + panStep }, catalog.grid_width, catalog.grid_height);
    } else if (ev.key === "ArrowRight" || ev.key === "d") {
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
      }
      camera = clampCamera(canvas, { ...camera, offsetX: camera.offsetX - panStep }, catalog.grid_width, catalog.grid_height);
    } else if (ev.key === "ArrowUp" || ev.key === "w") {
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
      }
      camera = clampCamera(canvas, { ...camera, offsetY: camera.offsetY + panStep }, catalog.grid_width, catalog.grid_height);
    } else if (ev.key === "ArrowDown" || ev.key === "s") {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
      }
      camera = clampCamera(canvas, { ...camera, offsetY: camera.offsetY - panStep }, catalog.grid_width, catalog.grid_height);
    }
  });

  window.setInterval(() => {
    nowSecs = Math.floor(Date.now() / 1000);
    const anyUpgradeDone = village.upgrades.some((u) => nowSecs >= u.started_at_secs + u.duration_secs);
    const researchDone =
      village.active_research !== null &&
      nowSecs >= village.active_research.started_at_secs + village.active_research.duration_secs;
    const dueForIncome = nowSecs - village.last_saved_timestamp >= 30;

    if (anyUpgradeDone || researchDone || dueForIncome) {
      try {
        village = core.advanceVillage(nowSecs, village).village;
        saveVillageLocal(village);
        refreshAll();
      } catch {
      }
      return;
    }

    if (inspectorTimerEl && selectedBuildingId !== null) {
      const activeUp = village.upgrades.find((u) => u.building_id === selectedBuildingId);
      if (activeUp) {
        const rem = Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs);
        inspectorTimerEl.textContent = `Upgrading to Lv ${activeUp.target_level} (Builder #${activeUp.builder_id + 1}, ${formatDuration(rem)} left)`;
      }
    }
    if (labTimerEl && village.active_research) {
      const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
      labTimerEl.textContent = `Awakening ${labelFor(village.active_research.unit)} -> Lv ${village.active_research.target_level} (${formatDuration(rem)} left)`;
    }
  }, 1000);

  function tickAnimation(ts: number): void {
    if (lastAnimTs === 0) {
      lastAnimTs = ts;
    }
    const dt = Math.min(100, ts - lastAnimTs);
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
          claimCampaignIfEligible();
        }
        renderRaidSummary();
      }
    }

    if (!reducedMotion || ts - lastDrawTs >= 100) {
      lastDrawTs = ts;
      redraw(ts);
    }
    window.requestAnimationFrame(tickAnimation);
  }

  setMode("base");
  window.requestAnimationFrame(tickAnimation);
}

void boot();
