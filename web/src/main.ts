import { loadAssetBundle, type AssetBundle } from "./assets.js";
import { SoundManager } from "./audio.js";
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
  type CampaignClaimResultPayload,
  type CampaignStagePayload,
  type CoreCatalogPayload,
  type Footprint,
  type GridPos,
  type PlacedBuildingPayload,
  type RaidFramePayload,
  type RaidReplayPayload,
  type UnitLevelsPayload,
  type UnitStatsReportPayload,
  type VillageStatePayload,
} from "./wasm.js";

interface BuildPaletteItem {
  id: string;
  label: string;
  category: "Defenses" | "Offense" | "Walls";
  kind: BuildingKindJson;
  footprint: Footprint;
  spriteKey: string;
}

type RaidBrush =
  | { category: "unit"; kind: string }
  | { category: "transcendent"; kind: string }
  | { category: "totem"; kind: string };

type ActiveModal =
  | null
  | "shop"
  | "attack"
  | "awakening"
  | "bench"
  | "shrine"
  | "forge"
  | "core_tiers"
  | "building_info"
  | "settings";

const BUILD_PALETTE: BuildPaletteItem[] = [
  { id: "ballista", label: "Ballista", category: "Defenses", kind: { Defense: { kind: "Ballista" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.ballista" },
  { id: "sharpshooter_tower", label: "Sharpshooter Tower", category: "Defenses", kind: { Defense: { kind: "SharpshooterTower" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.sharpshooter_tower" },
  { id: "rocketeer", label: "Rocketeer's Exp.", category: "Defenses", kind: { Defense: { kind: "RocketeersExperiment" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.rocketeers_experiment" },
  { id: "anti_air", label: "Anti-Air Artillery", category: "Defenses", kind: { Defense: { kind: "AntiAirArtillery" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.anti_air_artillery" },
  { id: "mythical_thorns", label: "Mythical Thorns", category: "Defenses", kind: { Defense: { kind: "MythicalThorns" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.mythical_thorns" },
  { id: "watchtower", label: "Elve's Watchtower", category: "Defenses", kind: { Defense: { kind: "MysticalElvesWatchtower" } }, footprint: { w: 3, h: 3 }, spriteKey: "defense.mystical_elves_watchtower" },
  { id: "wrathful_orb", label: "Wrathful Orb", category: "Defenses", kind: { Defense: { kind: "WrathfulOrb" } }, footprint: { w: 2, h: 2 }, spriteKey: "defense.wrathful_orb" },
  { id: "awakening", label: "Awakening Chamber", category: "Offense", kind: { Offense: { kind: "AwakeningChamber" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.awakening_chamber" },
  { id: "training", label: "Training Center", category: "Offense", kind: { Offense: { kind: "TrainingCenter" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.training_center" },
  { id: "hub", label: "Hub", category: "Offense", kind: { Offense: { kind: "Hub" } }, footprint: { w: 4, h: 4 }, spriteKey: "offense.hub" },
  { id: "shrine", label: "Transcendent Shrine", category: "Offense", kind: { Offense: { kind: "TranscendentShrine" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.transcendent_shrine" },
  { id: "forge", label: "Totem Forge", category: "Offense", kind: { Offense: { kind: "TotemForge" } }, footprint: { w: 3, h: 3 }, spriteKey: "offense.totem_forge" },
  { id: "wall", label: "Stone Wall", category: "Walls", kind: "Wall", footprint: { w: 1, h: 1 }, spriteKey: "building.wall" },
];

const UNIT_LIST = ["Heretics", "Sharpshooter", "Crusader", "CavalryKnights", "Brutes", "Gryphon", "Wyrm"];
const TRANSCENDENT_LIST = ["Krypton", "Euphenia", "Midas", "CountRaatid"];
const TOTEM_LIST = ["Power", "Endurance", "Immortality", "Focus", "Redemption", "Mist"];

const UNIT_AI_LABEL: Record<string, string> = {
  Heretics: "Any Building",
  Sharpshooter: "Ranged Any",
  Crusader: "Defenses First",
  CavalryKnights: "Wall Breaker",
  Brutes: "Defenses First",
  Gryphon: "Air Defenses First",
  Wyrm: "Air Ranged",
};

const TRANSCENDENT_DESC: Record<string, string> = {
  Krypton: "Ground glass-cannon. Gains major damage and haste when HP drops below 60%.",
  Euphenia: "Airborne guardian. Passively buffs all Unit HP and ATK while drawing defense aggro.",
  Midas: "Ground tactician. Stuns targeted buildings briefly on hit with a short cooldown.",
  CountRaatid: "Airborne lord. Boosts airborne Unit ATK and enrages when 80% of air units fall.",
};

const TOTEM_DESC: Record<string, string> = {
  Power: "Boosts Unit attack power and movement haste inside the aura.",
  Endurance: "Restores Unit and Transcendent HP continuously inside the aura.",
  Immortality: "Grants brief total invulnerability to Units and Transcendents.",
  Focus: "Forces all Units in range to lock directly onto Defenses.",
  Redemption: "Revives a fallen Unit or Transcendent in range at partial HP.",
  Mist: "Cloaks player Units in range so enemy Defenses cannot target them.",
};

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

function canPlaceLocally(
  village: VillageStatePayload,
  pos: GridPos,
  fp: Footprint,
  gridW: number,
  gridH: number,
  ignoreId: number | null = null
): boolean {
  if (ignoreId === null && village.buildings.length >= 256) {
    return false;
  }
  if (pos.x < 0 || pos.y < 0 || pos.x + fp.w > gridW || pos.y + fp.h > gridH) {
    return false;
  }
  for (const b of village.buildings) {
    if (ignoreId !== null && b.id === ignoreId) {
      continue;
    }
    const overlap =
      pos.x < b.pos.x + b.footprint.w &&
      pos.x + fp.w > b.pos.x &&
      pos.y < b.pos.y + b.footprint.h &&
      pos.y + fp.h > b.pos.y;
    if (overlap) {
      return false;
    }
  }
  for (const tr of village.traps) {
    const overlap =
      pos.x < tr.pos.x + 1 &&
      pos.x + fp.w > tr.pos.x &&
      pos.y < tr.pos.y + 1 &&
      pos.y + fp.h > tr.pos.y;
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

function frameCoreDestroyed(targetMap: VillageStatePayload, frame: RaidFramePayload | null): boolean {
  if (!frame) {
    return false;
  }
  const coreBuilding = targetMap.buildings.find((b) => b.kind === "Core");
  if (!coreBuilding) {
    return false;
  }
  const snap = frame.buildings.find((b) => b.id === coreBuilding.id);
  return snap ? snap.destroyed : false;
}

function computeMilestonesLocal(pct: number, coreDown: boolean): number {
  let count = 0;
  if (pct >= 50) {
    count += 1;
  }
  if (coreDown) {
    count += 1;
  }
  if (pct >= 100) {
    count += 1;
  }
  return count;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const villageHud = document.getElementById("village-hud");
  const raidHud = document.getElementById("raid-hud");
  const hudCoreMeta = document.getElementById("hud-core-meta");
  const hudActiveTimers = document.getElementById("hud-active-timers");
  const hudGold = document.getElementById("hud-gold");
  const hudElixir = document.getElementById("hud-elixir");
  const hudMilestonesTotal = document.getElementById("hud-milestones-total");
  const btnToggleSfx = document.getElementById("btn-toggle-sfx") as HTMLButtonElement | null;
  const btnRaidSfx = document.getElementById("btn-raid-sfx") as HTMLButtonElement | null;
  const toastEl = document.getElementById("toast-banner");

  const placementBanner = document.getElementById("placement-banner");
  const placementBannerText = document.getElementById("placement-banner-text");
  const contextDock = document.getElementById("context-dock");
  const ctxSprite = document.getElementById("ctx-sprite") as HTMLImageElement | null;
  const ctxTitle = document.getElementById("ctx-title");
  const ctxSubtitle = document.getElementById("ctx-subtitle");
  const ctxActions = document.getElementById("ctx-actions");

  const raidStageTitle = document.getElementById("raid-stage-title");
  const raidStageHint = document.getElementById("raid-stage-hint");
  const raidDestructionPct = document.getElementById("raid-destruction-pct");
  const msBadge50 = document.getElementById("ms-badge-50");
  const msBadgeCore = document.getElementById("ms-badge-core");
  const msBadgeFull = document.getElementById("ms-badge-full");
  const btnPlayPause = document.getElementById("btn-play-pause") as HTMLButtonElement | null;
  const btnSpeed = document.getElementById("btn-speed") as HTMLButtonElement | null;
  const raidScrubberBar = document.getElementById("raid-scrubber-bar");
  const replayScrubber = document.getElementById("replay-scrubber") as HTMLInputElement | null;
  const replayReadout = document.getElementById("replay-readout");
  const raidTrayCards = document.getElementById("raid-tray-cards");
  const raidBenchPill = document.getElementById("raid-bench-pill");
  const trayTabUnits = document.getElementById("tray-tab-units") as HTMLButtonElement | null;
  const trayTabTranscendents = document.getElementById("tray-tab-transcendents") as HTMLButtonElement | null;
  const trayTabTotems = document.getElementById("tray-tab-totems") as HTMLButtonElement | null;
  const seedInput = document.getElementById("raid-seed") as HTMLInputElement | null;

  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalIcon = document.getElementById("modal-icon") as HTMLImageElement | null;
  const modalTitle = document.getElementById("modal-title");
  const modalSubtitle = document.getElementById("modal-subtitle");
  const modalBody = document.getElementById("modal-body");

  const resultModal = document.getElementById("result-modal");
  const resultKicker = document.getElementById("result-kicker");
  const resultTitle = document.getElementById("result-title");
  const resultStageName = document.getElementById("result-stage-name");
  const resMs50 = document.getElementById("res-ms-50");
  const resMsCore = document.getElementById("res-ms-core");
  const resMsFull = document.getElementById("res-ms-full");
  const resMs50State = document.getElementById("res-ms-50-state");
  const resMsCoreState = document.getElementById("res-ms-core-state");
  const resMsFullState = document.getElementById("res-ms-full-state");
  const resultStats = document.getElementById("result-stats");
  const resultLoot = document.getElementById("result-loot");
  const resultActions = document.getElementById("result-actions");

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
      ? "clash-pill px-4 py-2 text-xs sm:text-sm font-bold border-[#ef4444] text-[#fecaca]"
      : "clash-pill px-4 py-2 text-xs sm:text-sm font-bold border-[#f7d66b] text-[#fff2c2]";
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
  let sfx: SoundManager;
  let catalog: CoreCatalogPayload;
  let campaigns: CampaignStagePayload[];
  try {
    [core, bundle, sfx] = await Promise.all([
      LiegeCoreWasm.load("./wasm/liege_core.wasm"),
      loadAssetBundle("./assets/manifest.json"),
      SoundManager.load("./assets/sfx/manifest.json"),
    ]);
    catalog = core.catalog();
    campaigns = core.campaigns();
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to initialize simulation", true);
    return;
  }

  function resizeCanvas(preserveView = true): void {
    if (!canvas) {
      return;
    }
    const oldW = canvas.width;
    const oldH = canvas.height;
    const nextW = Math.max(640, Math.floor(window.innerWidth));
    const nextH = Math.max(480, Math.floor(window.innerHeight));
    if (oldW === nextW && oldH === nextH) {
      return;
    }
    canvas.width = nextW;
    canvas.height = nextH;
    if (preserveView && camera) {
      camera = clampCamera(
        canvas,
        {
          ...camera,
          offsetX: Math.round(camera.offsetX + (nextW - oldW) / 2),
          offsetY: Math.round(camera.offsetY + (nextH - oldH) / 2),
        },
        catalog.grid_width,
        catalog.grid_height
      );
    }
  }

  canvas.width = Math.max(640, Math.floor(window.innerWidth));
  canvas.height = Math.max(480, Math.floor(window.innerHeight));

  let nowSecs = Math.floor(Date.now() / 1000);
  let village = loadAndAdvanceVillage(core, nowSecs);
  saveVillageLocal(village);
  let unitStatsReport: UnitStatsReportPayload = core.unitStats(village);

  let mode: "base" | "raid" = "base";
  let camera: GridCamera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.2);
  let selectedPalette: BuildPaletteItem | null = null;
  let selectedBuildingId: number | null = null;
  let movingBuildingId: number | null = null;
  let hoverTile: GridPos | null = null;
  let activeModal: ActiveModal = null;

  let raidTargetCampaignId: number | null = null;
  let raidTrayCategory: RaidBrush["category"] = "unit";
  let raidBrush: RaidBrush = { category: "unit", kind: "Heretics" };
  let raidMarkers: RaidMarkers = { units: [], transcendents: [], totems: [] };
  let replay: RaidReplayPayload | null = null;
  let replayFrameIdx = 0;
  let playing = false;
  let battleLocked = false;
  let raidClaimed = false;
  let lastClaimResult: CampaignClaimResultPayload | null = null;
  let endedSnapshot: {
    pct: number;
    coreDown: boolean;
    fullClear: boolean;
    milestonesEarned: number;
    unitsDeployed: number;
    unitsSurvived: number;
    seed: number;
  } | null = null;
  let resultShown = false;
  let lastFocusedEl: HTMLElement | null = null;
  let playbackSpeed = 1;
  let lastAnimTs = 0;
  let frameAccumMs = 0;
  let lastDrawTs = 0;

  let prevDestroyedCount = 0;
  let prevMs50 = false;
  let prevMsCore = false;
  let prevMsFull = false;
  let awakeningTimerBannerEl: HTMLElement | null = null;

  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  function syncSfxButtons(): void {
    const label = sfx.isMuted() ? "SFX OFF" : "SFX ON";
    if (btnToggleSfx) {
      btnToggleSfx.textContent = label;
    }
    if (btnRaidSfx) {
      btnRaidSfx.textContent = label;
    }
  }

  function activeMapVillage(): VillageStatePayload {
    if (mode === "raid" && raidTargetCampaignId !== null) {
      const stage = campaigns.find((c) => c.id === raidTargetCampaignId);
      if (stage) {
        return stage.village;
      }
    }
    return village;
  }

  function totalArmyCapacity(v: VillageStatePayload): number {
    const tier = catalog.core_tiers.find((t) => t.level === v.core_level);
    let total = tier?.max_housing ?? 30;
    for (const b of v.buildings) {
      if (typeof b.kind === "object" && "Offense" in b.kind && b.kind.Offense.kind === "Hub") {
        total += 25 + Math.max(0, b.level - 1) * 15;
      }
    }
    return total;
  }

  function resetMilestoneTrackers(): void {
    prevDestroyedCount = 0;
    prevMs50 = false;
    prevMsCore = false;
    prevMsFull = false;
  }

  function syncTrackersToFrame(frame: RaidFramePayload | null): void {
    if (!frame) {
      resetMilestoneTrackers();
      return;
    }
    const targetMap = activeMapVillage();
    prevDestroyedCount = frame.buildings.reduce((acc, b) => acc + (b.destroyed ? 1 : 0), 0);
    prevMs50 = frame.destruction_pct >= 50;
    prevMsCore = frameCoreDestroyed(targetMap, frame);
    prevMsFull = frame.destruction_pct >= 100;
  }

  function redraw(animTimeMs: number): void {
    if (!canvas) {
      return;
    }
    const mapVillage = activeMapVillage();
    let ghost: PlacementGhost | null = null;
    if (mode === "base" && hoverTile) {
      if (movingBuildingId !== null) {
        const moving = village.buildings.find((b) => b.id === movingBuildingId);
        if (moving) {
          ghost = {
            kind: moving.kind,
            footprint: moving.footprint,
            pos: hoverTile,
            valid: canPlaceLocally(village, hoverTile, moving.footprint, catalog.grid_width, catalog.grid_height, moving.id),
          };
        }
      } else if (selectedPalette) {
        ghost = {
          kind: selectedPalette.kind,
          footprint: selectedPalette.footprint,
          pos: hoverTile,
          valid: canPlaceLocally(village, hoverTile, selectedPalette.footprint, catalog.grid_width, catalog.grid_height, null),
        };
      }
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
      movingBuildingId,
      hoverTile,
      placementGhost: ghost,
      raidMarkers,
      replayFrame: curFrame,
      nextReplayFrame: nextFrame,
      frameAlpha,
    });
  }

  function renderVillageHud(): void {
    unitStatsReport = core.unitStats(village);
    const freeBuilders = Math.max(0, village.builder_count - village.upgrades.length);
    const totalMilestones = village.campaign_stars.reduce((acc, s) => acc + s, 0);

    if (hudCoreMeta) {
      hudCoreMeta.textContent = `Core Lv ${village.core_level}/${catalog.max_core_level} | Builders ${freeBuilders}/${village.builder_count} | Capacity ${totalArmyCapacity(village)}`;
    }
    if (hudGold) {
      hudGold.textContent = String(village.gold);
    }
    if (hudElixir) {
      hudElixir.textContent = String(village.elixir);
    }
    if (hudMilestonesTotal) {
      hudMilestonesTotal.textContent = `Milestones ${totalMilestones}/21`;
    }

    if (hudActiveTimers) {
      const parts: string[] = [];
      for (const up of village.upgrades) {
        const b = village.buildings.find((x) => x.id === up.building_id);
        const rem = Math.max(0, up.started_at_secs + up.duration_secs - nowSecs);
        if (b) {
          parts.push(`${labelFor(buildingKindName(b.kind))} Lv${up.target_level}: ${formatDuration(rem)}`);
        }
      }
      if (village.active_research) {
        const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
        parts.push(`Awakening ${labelFor(village.active_research.unit)} Lv${village.active_research.target_level}: ${formatDuration(rem)}`);
      }
      if (parts.length > 0) {
        hudActiveTimers.textContent = parts.join(" | ");
        hudActiveTimers.classList.remove("hidden");
      } else {
        hudActiveTimers.classList.add("hidden");
      }
    }

    renderPlacementBanner();
    renderContextDock();
  }

  function renderPlacementBanner(): void {
    if (!placementBanner || !placementBannerText) {
      return;
    }
    if (mode !== "base") {
      placementBanner.classList.add("hidden");
      return;
    }
    if (movingBuildingId !== null) {
      const b = village.buildings.find((x) => x.id === movingBuildingId);
      if (b) {
        placementBannerText.textContent = `Moving ${labelFor(buildingKindName(b.kind))}: Click any valid grass tile to place`;
        placementBanner.classList.remove("hidden");
        return;
      }
    }
    if (selectedPalette) {
      placementBannerText.textContent = `Placing ${selectedPalette.label} (${selectedPalette.footprint.w}x${selectedPalette.footprint.h}): Click any valid grass tile`;
      placementBanner.classList.remove("hidden");
      return;
    }
    placementBanner.classList.add("hidden");
  }

  function renderContextDock(): void {
    if (!contextDock || !ctxTitle || !ctxSubtitle || !ctxActions || !ctxSprite) {
      return;
    }
    if (mode !== "base" || movingBuildingId !== null || selectedPalette !== null || selectedBuildingId === null) {
      contextDock.classList.add("hidden");
      return;
    }
    const b = village.buildings.find((item) => item.id === selectedBuildingId);
    if (!b) {
      contextDock.classList.add("hidden");
      return;
    }
    const kindName = buildingKindName(b.kind);
    const sp = bundle.sprites.get(spriteKeyForBuilding(b.kind));
    if (sp) {
      ctxSprite.src = `./${sp.entry.path}`;
      ctxSprite.alt = labelFor(kindName);
    }
    ctxTitle.textContent = `${labelFor(kindName)} (Lv ${b.level})`;

    const activeUp = village.upgrades.find((u) => u.building_id === b.id);
    if (activeUp) {
      const rem = Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs);
      ctxSubtitle.textContent = `Upgrading to Lv ${activeUp.target_level} (${formatDuration(rem)} left)`;
    } else {
      ctxSubtitle.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`;
    }

    const buttons: HTMLElement[] = [];

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "clash-btn clash-btn-stone px-3 text-xs";
    infoBtn.textContent = "INFO";
    infoBtn.addEventListener("click", () => {
      sfx.play("panel_open", 0.03);
      openModal("building_info");
    });
    buttons.push(infoBtn);

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "clash-btn clash-btn-gold px-3 text-xs";
    moveBtn.textContent = "MOVE";
    moveBtn.addEventListener("click", () => {
      sfx.play("ui_click", 0.04);
      movingBuildingId = b.id;
      renderPlacementBanner();
      renderContextDock();
    });
    buttons.push(moveBtn);

    if (!activeUp) {
      const maxForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
      const preview = core.buildingUpgradeCost(b.kind, b.level);
      const hasBuilder = freeBuilderId(village) !== null;
      const canAfford = village.gold >= preview.gold && village.elixir >= preview.elixir;
      const canUp = b.level < maxForB && hasBuilder && canAfford;
      const costStr = preview.gold > 0 ? `${preview.gold}G` : `${preview.elixir}E`;

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.disabled = !canUp;
      upBtn.className = "clash-btn clash-btn-emerald px-3 text-xs";
      upBtn.textContent =
        b.level >= maxForB
          ? b.kind === "Core"
            ? "MAX LV 7"
            : "UPG CORE FIRST"
          : !hasBuilder
            ? "NO BUILDER"
            : `UPGRADE (${costStr}, ${formatDuration(preview.duration_secs)})`;
      upBtn.addEventListener("click", () => {
        const bId = freeBuilderId(village);
        if (bId === null) {
          sfx.play("ui_error", 0.02);
          showToast("No free builders available", true);
          return;
        }
        try {
          village = core.startUpgradeAuto(nowSecs, village, bId, b.id);
          saveVillageLocal(village);
          sfx.play("upgrade_start", 0.04);
          showToast(`Upgrading ${labelFor(kindName)} to Lv ${b.level + 1}`);
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Upgrade rejected", true);
        }
      });
      buttons.push(upBtn);
    }

    if (b.kind === "Core") {
      const tiersBtn = document.createElement("button");
      tiersBtn.type = "button";
      tiersBtn.className = "clash-btn clash-btn-gold px-3 text-xs";
      tiersBtn.textContent = "CORE TIERS";
      tiersBtn.addEventListener("click", () => {
        sfx.play("panel_open", 0.03);
        openModal("core_tiers");
      });
      buttons.push(tiersBtn);
    } else if (typeof b.kind === "object" && "Offense" in b.kind) {
      const ok = b.kind.Offense.kind;
      if (ok === "AwakeningChamber") {
        const labBtn = document.createElement("button");
        labBtn.type = "button";
        labBtn.className = "clash-btn clash-btn-arcane px-3.5 text-xs";
        labBtn.textContent = "AWAKEN UNITS";
        labBtn.addEventListener("click", () => {
          sfx.play("panel_open", 0.03);
          openModal("awakening");
        });
        buttons.push(labBtn);
      } else if (ok === "Hub" || ok === "TrainingCenter") {
        const benchBtn = document.createElement("button");
        benchBtn.type = "button";
        benchBtn.className = "clash-btn clash-btn-gold px-3.5 text-xs";
        benchBtn.textContent = "ARMY & BENCH";
        benchBtn.addEventListener("click", () => {
          sfx.play("panel_open", 0.03);
          openModal("bench");
        });
        buttons.push(benchBtn);
      } else if (ok === "TranscendentShrine") {
        const shrineBtn = document.createElement("button");
        shrineBtn.type = "button";
        shrineBtn.className = "clash-btn clash-btn-arcane px-3.5 text-xs";
        shrineBtn.textContent = "TRANSCENDENTS";
        shrineBtn.addEventListener("click", () => {
          sfx.play("panel_open", 0.03);
          openModal("shrine");
        });
        buttons.push(shrineBtn);
      } else if (ok === "TotemForge") {
        const forgeBtn = document.createElement("button");
        forgeBtn.type = "button";
        forgeBtn.className = "clash-btn clash-btn-arcane px-3.5 text-xs";
        forgeBtn.textContent = "TOTEMS";
        forgeBtn.addEventListener("click", () => {
          sfx.play("panel_open", 0.03);
          openModal("forge");
        });
        buttons.push(forgeBtn);
      }
    } else if (typeof b.kind === "object" && "Defense" in b.kind && b.kind.Defense.kind === "WrathfulOrb") {
      const orbBtn = document.createElement("button");
      orbBtn.type = "button";
      orbBtn.className = "clash-btn clash-btn-arcane px-3 text-xs";
      orbBtn.textContent = b.orb_mode === "SingleRamping" ? "MODE: SINGLE" : "MODE: MULTI";
      orbBtn.addEventListener("click", () => {
        try {
          village = core.toggleOrbMode(village, b.id);
          saveVillageLocal(village);
          sfx.play("ui_confirm", 0.05);
          showToast("Switched Wrathful Orb mode");
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Toggle failed", true);
        }
      });
      buttons.push(orbBtn);
    }

    ctxActions.replaceChildren(...buttons);
    contextDock.classList.remove("hidden");
  }

  function closeModal(playAudio = true): void {
    if (activeModal === null) {
      return;
    }
    activeModal = null;
    modalBackdrop?.classList.add("hidden");
    if (playAudio) {
      sfx.play("panel_close", 0.03);
    }
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  function setModalHeader(title: string, subtitle: string, spriteKey: string | null): void {
    if (modalTitle) {
      modalTitle.textContent = title;
    }
    if (modalSubtitle) {
      modalSubtitle.textContent = subtitle;
    }
    if (modalIcon) {
      const sp = spriteKey ? bundle.sprites.get(spriteKey) : null;
      if (sp) {
        modalIcon.src = `./${sp.entry.path}`;
        modalIcon.alt = title;
        modalIcon.classList.remove("hidden");
      } else {
        modalIcon.classList.add("hidden");
      }
    }
  }

  function openModal(kind: Exclude<ActiveModal, null>): void {
    lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeModal = kind;
    renderActiveModal();
    modalBackdrop?.classList.remove("hidden");
    const closeBtn = document.getElementById("btn-close-modal");
    if (closeBtn instanceof HTMLElement) {
      closeBtn.focus();
    }
  }

  function renderActiveModal(): void {
    if (!modalBody || activeModal === null) {
      return;
    }
    unitStatsReport = core.unitStats(village);
    const nodes: HTMLElement[] = [];

    if (activeModal === "shop") {
      setModalHeader("VILLAGE SHOP", "Select any structure to place on open grass tiles", "building.core");
      const groups: BuildPaletteItem["category"][] = ["Defenses", "Offense", "Walls"];
      for (const grp of groups) {
        const heading = document.createElement("div");
        heading.className = "font-crest text-xs font-bold text-[#f7d66b] pt-1";
        heading.textContent = grp.toUpperCase();
        nodes.push(heading);

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-1 sm:grid-cols-2 gap-2";
        for (const item of BUILD_PALETTE.filter((x) => x.category === grp)) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "clash-pill p-2.5 flex items-center gap-3 text-left hover:border-[#f7d66b] transition-colors cursor-pointer";
          const sp = bundle.sprites.get(item.spriteKey);
          if (sp) {
            const img = document.createElement("img");
            img.src = `./${sp.entry.path}`;
            img.alt = item.label;
            img.className = "pixelated w-11 h-11 object-contain shrink-0";
            btn.append(img);
          }
          const info = document.createElement("div");
          const nm = document.createElement("div");
          nm.className = "text-sm font-bold text-[#f6efe4]";
          nm.textContent = item.label;
          const meta = document.createElement("div");
          meta.className = "text-xs text-[#bfb4a3]";
          meta.textContent = `Footprint ${item.footprint.w}x${item.footprint.h} | Free Build`;
          info.append(nm, meta);
          btn.append(info);
          btn.addEventListener("click", () => {
            sfx.play("ui_click", 0.04);
            movingBuildingId = null;
            selectedBuildingId = null;
            selectedPalette = item;
            closeModal(false);
            renderVillageHud();
          });
          grid.append(btn);
        }
        nodes.push(grid);
      }
    } else if (activeModal === "attack") {
      setModalHeader("CAMPAIGNS & PRACTICE", "Earn 3 Milestones per fortress: 50% Damage, Core Down, and Full Clear", "defense.ballista");

      const practiceCard = document.createElement("div");
      practiceCard.className = "clash-pill p-3.5 flex flex-wrap items-center justify-between gap-3 border-[#7be6ed]/50";
      const pText = document.createElement("div");
      const pTitle = document.createElement("div");
      pTitle.className = "font-crest text-sm font-bold text-[#7be6ed]";
      pTitle.textContent = "Practice Raid on Your Own Village";
      const pSub = document.createElement("div");
      pSub.className = "text-xs text-[#bfb4a3]";
      pSub.textContent = "Test your current layout and defense coverage with zero risk.";
      pText.append(pTitle, pSub);
      const pBtn = document.createElement("button");
      pBtn.type = "button";
      pBtn.className = "clash-btn clash-btn-gold px-4 text-xs";
      pBtn.textContent = "ATTACK OWN BASE";
      pBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.04);
        enterRaidMode(null);
      });
      practiceCard.append(pText, pBtn);
      nodes.push(practiceCard);

      for (const st of campaigns) {
        const earned = village.campaign_stars[st.id - 1] ?? 0;
        const card = document.createElement("div");
        card.className = "clash-pill p-3.5 space-y-2";

        const top = document.createElement("div");
        top.className = "flex flex-wrap items-center justify-between gap-2";
        const title = document.createElement("div");
        title.className = "font-crest text-sm font-bold text-[#f7d66b]";
        title.textContent = `${st.id}. ${st.name} (Core ${st.recommended_core})`;

        const msRow = document.createElement("div");
        msRow.className = "flex items-center gap-1";
        if (earned >= 3) {
          const fullPill = document.createElement("span");
          fullPill.className = "milestone-badge achieved";
          fullPill.textContent = "FULL CLEAR (3/3)";
          msRow.append(fullPill);
        } else {
          for (let i = 0; i < 3; i += 1) {
            const pill = document.createElement("span");
            pill.className = earned > i ? "milestone-badge achieved" : "milestone-badge";
            pill.textContent = `M${i + 1}`;
            msRow.append(pill);
          }
          const cntPill = document.createElement("span");
          cntPill.className = "text-[11px] font-bold text-[#bfb4a3] ml-1";
          cntPill.textContent = `${earned}/3`;
          msRow.append(cntPill);
        }
        top.append(title, msRow);

        const hint = document.createElement("p");
        hint.className = "text-xs text-[#d6ccb9]";
        hint.textContent = st.strategy_hint;

        const bot = document.createElement("div");
        bot.className = "flex flex-wrap items-center justify-between gap-2 pt-1";
        const loot = document.createElement("span");
        loot.className = "text-xs font-bold text-[#fff2c2]";
        loot.textContent = `Loot: ${st.reward_gold} Gold / ${st.reward_elixir} Elixir`;

        const attackBtn = document.createElement("button");
        attackBtn.type = "button";
        attackBtn.className = "clash-btn clash-btn-crimson px-4 text-xs";
        attackBtn.textContent = "ATTACK STAGE";
        attackBtn.addEventListener("click", () => {
          sfx.play("ui_confirm", 0.04);
          enterRaidMode(st.id);
        });
        bot.append(loot, attackBtn);

        card.append(top, hint, bot);
        nodes.push(card);
      }
    } else if (activeModal === "awakening") {
      const maxLv = Math.min(unitStatsReport.chamber_level, village.core_level);
      setModalHeader(
        `AWAKENING CHAMBER (LV ${unitStatsReport.chamber_level})`,
        `Research higher Unit levels up to Lv ${maxLv} (single active queue)`,
        "offense.awakening_chamber"
      );

      awakeningTimerBannerEl = null;
      if (village.active_research) {
        const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
        const banner = document.createElement("div");
        banner.className = "clash-pill p-3 border-[#c084fc] text-sm font-bold text-[#f3e8ff]";
        banner.textContent = `Currently Awakening ${labelFor(village.active_research.unit)} to Lv ${village.active_research.target_level} (${formatDuration(rem)} remaining)`;
        awakeningTimerBannerEl = banner;
        nodes.push(banner);
      }

      for (const u of unitStatsReport.units) {
        const row = document.createElement("div");
        row.className = "clash-pill p-3 flex items-center justify-between gap-3";

        const left = document.createElement("div");
        left.className = "flex items-center gap-3 min-w-0";
        const sp = bundle.sprites.get(spriteKeyForUnit(u.kind));
        if (sp) {
          const img = document.createElement("img");
          img.src = `./${sp.entry.path}`;
          img.alt = labelFor(u.kind);
          img.className = "pixelated w-10 h-10 object-contain shrink-0";
          left.append(img);
        }
        const info = document.createElement("div");
        const nm = document.createElement("div");
        nm.className = "text-sm font-bold text-[#f6efe4]";
        nm.textContent = `${labelFor(u.kind)} Lv ${u.level} | Capacity ${u.housing_space}`;
        const stats = document.createElement("div");
        stats.className = "text-xs text-[#7be6ed]";
        const hpStr = u.buffed_hp > u.base_hp ? `${u.base_hp}->${u.buffed_hp}` : `${u.base_hp}`;
        const dpsStr = u.buffed_dps > u.base_dps ? `${u.base_dps}->${u.buffed_dps}` : `${u.base_dps}`;
        stats.textContent = `HP ${hpStr} | DPS ${dpsStr} | AI: ${UNIT_AI_LABEL[u.kind] ?? "Any"}`;
        info.append(nm, stats);
        left.append(info);

        const btn = document.createElement("button");
        btn.type = "button";
        const canAfford = village.elixir >= u.awakening_elixir_cost;
        const enabled = u.can_awaken_next && canAfford;
        btn.disabled = !enabled;
        btn.className = "clash-btn clash-btn-arcane px-3 text-xs shrink-0";
        btn.textContent =
          u.level >= catalog.max_core_level
            ? "MAX LV 7"
            : !u.can_awaken_next
              ? village.active_research
                ? "BUSY"
                : "UPGRADE LAB"
              : `${u.awakening_elixir_cost}E / ${formatDuration(u.awakening_secs)}`;
        btn.addEventListener("click", () => {
          try {
            village = core.startAwakening(nowSecs, village, u.kind);
            saveVillageLocal(village);
            sfx.play("upgrade_start", 0.04);
            showToast(`Awakening ${labelFor(u.kind)} to Lv ${u.level + 1}`);
            renderVillageHud();
            renderActiveModal();
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Awakening failed", true);
          }
        });

        row.append(left, btn);
        nodes.push(row);
      }
    } else if (activeModal === "bench") {
      const buffs = unitStatsReport.bench_buffs;
      setModalHeader(
        "ARMY CAPACITY & THE BENCH",
        `Total Army Capacity: ${totalArmyCapacity(village)} | Benched Units grant capped passive buffs`,
        "offense.hub"
      );

      const summary = document.createElement("div");
      summary.className = "clash-pill p-3 text-sm font-bold text-[#7be6ed] flex flex-wrap justify-between gap-2";
      summary.textContent = `Bench Slots ${buffs.used_slots}/${buffs.max_slots} | +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP | +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK (Cap 12.0%)`;
      nodes.push(summary);

      const assignedWrap = document.createElement("div");
      assignedWrap.className = "flex flex-wrap gap-2";
      if (village.bench.length === 0) {
        const empty = document.createElement("div");
        empty.className = "text-xs text-[#bfb4a3]";
        empty.textContent = "No Units assigned to the Bench yet. Add Units below for passive raid buffs.";
        assignedWrap.append(empty);
      } else {
        for (let i = 0; i < village.bench.length; i += 1) {
          const slot = village.bench[i];
          if (!slot) {
            continue;
          }
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "clash-btn clash-btn-gold px-3 text-xs";
          chip.textContent = `${labelFor(slot.unit)} Lv ${slot.level} x${slot.count} (Remove)`;
          chip.addEventListener("click", () => {
            village.bench.splice(i, 1);
            saveVillageLocal(village);
            sfx.play("ui_back", 0.04);
            renderVillageHud();
            renderActiveModal();
          });
          assignedWrap.append(chip);
        }
      }
      nodes.push(assignedWrap);

      const addRow = document.createElement("div");
      addRow.className = "flex flex-wrap gap-2 pt-1";
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Choose unit to bench");
      select.className = "flex-1 min-h-[44px] bg-[#14110e] border-2 border-[#594b3b] rounded-lg px-3 text-sm text-[#f6efe4]";
      for (const u of UNIT_LIST) {
        const opt = document.createElement("option");
        opt.value = u;
        opt.textContent = `${labelFor(u)} (Lv ${unitLevelFromVillage(village.unit_levels, u)})`;
        select.append(opt);
      }
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "clash-btn clash-btn-emerald px-4 text-xs";
      addBtn.textContent = "ASSIGN TO BENCH";
      addBtn.addEventListener("click", () => {
        if (village.bench.length >= buffs.max_slots) {
          sfx.play("ui_error", 0.02);
          showToast(`Bench full (${buffs.max_slots} max slots at Core Lv ${village.core_level})`, true);
          return;
        }
        const chosen = select.value;
        village.bench.push({ unit: chosen, level: unitLevelFromVillage(village.unit_levels, chosen), count: 6 });
        saveVillageLocal(village);
        sfx.play("ui_confirm", 0.04);
        renderVillageHud();
        renderActiveModal();
      });
      addRow.append(select, addBtn);
      nodes.push(addRow);

      const rosterTitle = document.createElement("div");
      rosterTitle.className = "font-crest text-xs font-bold text-[#f7d66b] pt-2";
      rosterTitle.textContent = "UNIT ROSTER & TARGETING AI";
      nodes.push(rosterTitle);

      const rosterGrid = document.createElement("div");
      rosterGrid.className = "grid grid-cols-1 sm:grid-cols-2 gap-2";
      for (const u of unitStatsReport.units) {
        const c = document.createElement("div");
        c.className = "clash-pill p-2.5 flex items-center gap-2.5";
        const sp = bundle.sprites.get(spriteKeyForUnit(u.kind));
        if (sp) {
          const img = document.createElement("img");
          img.src = `./${sp.entry.path}`;
          img.alt = labelFor(u.kind);
          img.className = "pixelated w-9 h-9 object-contain shrink-0";
          c.append(img);
        }
        const box = document.createElement("div");
        const l1 = document.createElement("div");
        l1.className = "text-xs font-bold text-[#f6efe4]";
        l1.textContent = `${labelFor(u.kind)} Lv ${u.level} | Capacity ${u.housing_space}`;
        const l2 = document.createElement("div");
        l2.className = "text-[11px] text-[#7be6ed]";
        l2.textContent = `HP ${u.buffed_hp} | DPS ${u.buffed_dps} | ${UNIT_AI_LABEL[u.kind] ?? "Any"}`;
        box.append(l1, l2);
        c.append(box);
        rosterGrid.append(c);
      }
      nodes.push(rosterGrid);
    } else if (activeModal === "shrine") {
      setModalHeader("TRANSCENDENT SHRINE", "Strictly 1 Transcendent can be deployed per raid", "offense.transcendent_shrine");
      for (const tk of TRANSCENDENT_LIST) {
        const spec = catalog.transcendents.find((t) => t.kind === tk);
        const card = document.createElement("div");
        card.className = "clash-pill p-3 flex items-center gap-3";
        const sp = bundle.sprites.get(spriteKeyForTranscendent(tk));
        if (sp) {
          const img = document.createElement("img");
          img.src = `./${sp.entry.path}`;
          img.alt = labelFor(tk);
          img.className = "pixelated w-12 h-12 object-contain shrink-0";
          card.append(img);
        }
        const info = document.createElement("div");
        const nm = document.createElement("div");
        nm.className = "font-crest text-sm font-bold text-[#f7d66b]";
        nm.textContent = `${labelFor(tk)} (${spec?.is_airborne ? "Airborne" : "Ground"})`;
        const desc = document.createElement("div");
        desc.className = "text-xs text-[#d6ccb9] mt-0.5";
        desc.textContent = TRANSCENDENT_DESC[tk] ?? "";
        const stats = document.createElement("div");
        stats.className = "text-xs font-bold text-[#7be6ed] mt-1";
        stats.textContent = spec ? `Base HP ${spec.hp} | Base DPS ${spec.dps} | Scales with Core Lv ${village.core_level}` : "";
        info.append(nm, desc, stats);
        card.append(info);
        nodes.push(card);
      }
    } else if (activeModal === "forge") {
      const tier = catalog.core_tiers.find((t) => t.level === village.core_level);
      setModalHeader(
        "TOTEM FORGE",
        `Totem Capacity at Core Lv ${village.core_level}: ${tier?.max_totem_capacity ?? 1} | Deploy Totems live during raids`,
        "offense.totem_forge"
      );
      for (const tm of TOTEM_LIST) {
        const card = document.createElement("div");
        card.className = "clash-pill p-3 flex items-center gap-3";
        const sp = bundle.sprites.get(spriteKeyForTotem(tm));
        if (sp) {
          const img = document.createElement("img");
          img.src = `./${sp.entry.path}`;
          img.alt = labelFor(tm);
          img.className = "pixelated w-10 h-10 object-contain shrink-0";
          card.append(img);
        }
        const info = document.createElement("div");
        const nm = document.createElement("div");
        nm.className = "font-crest text-sm font-bold text-[#f7d66b]";
        nm.textContent = labelFor(tm);
        const desc = document.createElement("div");
        desc.className = "text-xs text-[#d6ccb9] mt-0.5";
        desc.textContent = TOTEM_DESC[tm] ?? "";
        info.append(nm, desc);
        card.append(info);
        nodes.push(card);
      }
    } else if (activeModal === "core_tiers") {
      setModalHeader("CITADEL CORE PROGRESSION", "Core Levels 1 through 7 unlock Builders, Capacity, Bench Slots, and Totem Capacity", "building.core");
      for (const t of catalog.core_tiers) {
        const row = document.createElement("div");
        row.className =
          t.level === village.core_level
            ? "clash-pill p-3 border-[#f7d66b] flex flex-wrap justify-between gap-2 text-xs font-bold text-[#fff2c2]"
            : "clash-pill p-2.5 flex flex-wrap justify-between gap-2 text-xs text-[#d6ccb9]";
        const left = document.createElement("span");
        left.textContent = `Core Lv ${t.level}${t.level === village.core_level ? " (CURRENT)" : ""} | HP ${t.core_hp}`;
        const right = document.createElement("span");
        right.textContent = `Builders ${t.max_builders} | Capacity ${t.max_housing} | Bench ${t.max_bench_slots} | Totems ${t.max_totem_capacity}`;
        row.append(left, right);
        nodes.push(row);
      }
    } else if (activeModal === "building_info") {
      const b = village.buildings.find((x) => x.id === selectedBuildingId);
      if (b) {
        const kindName = buildingKindName(b.kind);
        setModalHeader(`${labelFor(kindName)} (Lv ${b.level})`, `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`, spriteKeyForBuilding(b.kind));
        const preview = core.buildingUpgradeCost(b.kind, b.level);
        const card = document.createElement("div");
        card.className = "clash-pill p-4 space-y-2 text-sm text-[#e6dccb]";
        const maxLvForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
        const lines: string[] = [
          `Level: ${b.level} / ${maxLvForB}`,
        ];
        if (b.level >= catalog.max_core_level) {
          lines.push("Max Level Reached");
        } else {
          lines.push(`Next Upgrade Cost: ${preview.gold > 0 ? `${preview.gold} Gold` : `${preview.elixir} Elixir`}`);
          lines.push(`Upgrade Duration: ${formatDuration(preview.duration_secs)}`);
        }
        if (typeof b.kind === "object" && "Defense" in b.kind) {
          const dSpec = catalog.defenses.find((d) => d.kind === (b.kind as { Defense: { kind: string } }).Defense.kind);
          if (dSpec) {
            lines.push(`Target Domain: ${dSpec.target_domain}`);
            lines.push(`Range: ${dSpec.min_range_tiles > 0 ? `${dSpec.min_range_tiles} to ${dSpec.max_range_tiles}` : `${dSpec.max_range_tiles}`} tiles`);
            if (dSpec.is_mythical) {
              lines.push("Mythical Defense: Deals 1.75x damage to Brutes.");
            }
          }
        }
        for (const line of lines) {
          const div = document.createElement("div");
          div.textContent = line;
          card.append(div);
        }
        nodes.push(card);
      }
    } else if (activeModal === "settings") {
      setModalHeader("SAVE & AUDIO SETTINGS", "Local progression stored in browser with portable Base64 export/import", null);

      const volRow = document.createElement("div");
      volRow.className = "clash-pill p-3.5 flex flex-wrap items-center justify-between gap-3";
      const volLabel = document.createElement("label");
      volLabel.htmlFor = "sfx-volume-slider";
      volLabel.className = "text-sm font-bold text-[#f6efe4]";
      volLabel.textContent = `Sound Volume (${Math.round(sfx.getVolume() * 100)}%)`;
      const volSlider = document.createElement("input");
      volSlider.id = "sfx-volume-slider";
      volSlider.type = "range";
      volSlider.min = "0";
      volSlider.max = "100";
      volSlider.setAttribute("aria-label", "Sound effects volume");
      volSlider.value = String(Math.round(sfx.getVolume() * 100));
      volSlider.className = "w-44 accent-[#f7d66b]";
      volSlider.addEventListener("input", () => {
        const pct = Number(volSlider.value);
        sfx.setVolume(pct / 100);
        volLabel.textContent = `Sound Volume (${pct}%)`;
      });
      volSlider.addEventListener("change", () => {
        sfx.play("ui_click", 0.03);
      });
      volRow.append(volLabel, volSlider);
      nodes.push(volRow);

      const ta = document.createElement("textarea");
      ta.rows = 5;
      ta.setAttribute("aria-label", "Base64 village save data");
      ta.className = "w-full bg-[#14110e] border-2 border-[#594b3b] rounded-lg p-2.5 font-mono text-xs text-[#f6efe4]";
      ta.value = exportVillageBase64(village);
      nodes.push(ta);

      const actions = document.createElement("div");
      actions.className = "flex flex-wrap gap-2";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "clash-btn clash-btn-gold px-4 text-xs";
      copyBtn.textContent = "COPY SAVE";
      copyBtn.addEventListener("click", async () => {
        sfx.play("ui_confirm", 0.03);
        try {
          await navigator.clipboard.writeText(ta.value);
          showToast("Copied base64 save string");
        } catch {
          ta.select();
          showToast("Select and copy the base64 text");
        }
      });

      const importBtn = document.createElement("button");
      importBtn.type = "button";
      importBtn.className = "clash-btn clash-btn-emerald px-4 text-xs";
      importBtn.textContent = "IMPORT SAVE";
      importBtn.addEventListener("click", () => {
        try {
          const imported = importVillageBase64(ta.value);
          village = core.advanceVillage(nowSecs, imported).village;
          saveVillageLocal(village);
          sfx.play("ui_confirm", 0.04);
          closeModal(false);
          showToast("Imported village save successfully");
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Invalid base64 save", true);
        }
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "clash-btn clash-btn-crimson px-4 text-xs";
      resetBtn.textContent = "RESET VILLAGE";
      resetBtn.addEventListener("click", () => {
        village = core.starterVillage(nowSecs);
        saveVillageLocal(village);
        selectedBuildingId = null;
        movingBuildingId = null;
        selectedPalette = null;
        sfx.play("ui_back", 0.02);
        closeModal(false);
        showToast("Reset to starter village");
        renderVillageHud();
      });

      actions.append(copyBtn, importBtn, resetBtn);
      nodes.push(actions);
    }

    modalBody.replaceChildren(...nodes);
  }

  function renderRaidTray(): void {
    if (!raidTrayCards) {
      return;
    }
    if (raidBenchPill) {
      const buffs = unitStatsReport.bench_buffs;
      raidBenchPill.textContent = `Bench +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP / +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK`;
    }
    const activeTabCls = "clash-btn clash-btn-gold px-3 text-xs";
    const idleTabCls = "clash-btn clash-btn-stone px-3 text-xs";
    if (trayTabUnits) {
      trayTabUnits.className = raidTrayCategory === "unit" ? activeTabCls : idleTabCls;
    }
    if (trayTabTranscendents) {
      trayTabTranscendents.className = raidTrayCategory === "transcendent" ? activeTabCls : idleTabCls;
    }
    if (trayTabTotems) {
      trayTabTotems.className = raidTrayCategory === "totem" ? activeTabCls : idleTabCls;
    }

    const cards: HTMLElement[] = [];
    const items =
      raidTrayCategory === "unit"
        ? UNIT_LIST
        : raidTrayCategory === "transcendent"
          ? TRANSCENDENT_LIST
          : TOTEM_LIST;

    for (const kind of items) {
      const selected = raidBrush.category === raidTrayCategory && raidBrush.kind === kind;
      const card = document.createElement("button");
      card.type = "button";
      card.className = selected ? "raid-card selected" : "raid-card";

      const spriteKey =
        raidTrayCategory === "unit"
          ? spriteKeyForUnit(kind)
          : raidTrayCategory === "transcendent"
            ? spriteKeyForTranscendent(kind)
            : spriteKeyForTotem(kind);
      const sp = bundle.sprites.get(spriteKey);
      if (sp) {
        const img = document.createElement("img");
        img.src = `./${sp.entry.path}`;
        img.alt = labelFor(kind);
        img.className = "pixelated w-9 h-9 object-contain";
        card.append(img);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "text-[11px] font-bold text-[#f6efe4] leading-tight text-center";
      nameEl.textContent = labelFor(kind);
      card.append(nameEl);

      const subEl = document.createElement("div");
      subEl.className = "text-[10px] font-semibold text-[#7be6ed] leading-tight text-center";
      if (raidTrayCategory === "unit") {
        const uStat = unitStatsReport.units.find((u) => u.kind === kind);
        const cap = uStat ? `Cap ${uStat.housing_space}` : "";
        const tag = kind === "Crusader" || kind === "Brutes" || kind === "Gryphon" ? "Def" : "";
        subEl.textContent = uStat ? `L${uStat.level} ${cap}${tag ? " | " + tag : ""}` : "";
      } else if (raidTrayCategory === "transcendent") {
        subEl.textContent = `Core L${village.core_level}`;
      } else {
        subEl.textContent = `Totem L${village.core_level}`;
      }
      card.append(subEl);

      card.addEventListener("click", () => {
        sfx.play("ui_click", 0.05);
        raidBrush = { category: raidTrayCategory, kind };
        renderRaidTray();
      });
      cards.push(card);
    }

    raidTrayCards.replaceChildren(...cards);
  }

  function updateBattleHudLive(): void {
    const targetMap = activeMapVillage();
    const curFrame = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx] ?? null : null;
    const pct = curFrame ? curFrame.destruction_pct : 0;
    const coreDown = frameCoreDestroyed(targetMap, curFrame);
    const fullClear = pct >= 100;

    if (raidDestructionPct) {
      raidDestructionPct.textContent = `${pct}%`;
    }
    msBadge50?.classList.toggle("achieved", pct >= 50);
    msBadgeCore?.classList.toggle("achieved", coreDown);
    msBadgeFull?.classList.toggle("achieved", fullClear);

    if (btnPlayPause) {
      btnPlayPause.textContent = playing ? "PAUSE" : "PLAY";
    }
    if (btnSpeed) {
      btnSpeed.textContent = `${playbackSpeed}x`;
    }

    if (raidScrubberBar && replayScrubber && replayReadout) {
      if (replay && replay.frames.length > 0) {
        raidScrubberBar.classList.remove("hidden");
        replayScrubber.max = String(replay.frames.length - 1);
        replayScrubber.value = String(replayFrameIdx);
        replayReadout.textContent = `Tick ${curFrame?.tick ?? 0}/${replay.total_ticks}`;
      } else {
        raidScrubberBar.classList.add("hidden");
      }
    }
  }

  function triggerFrameCombatAudio(frame: RaidFramePayload): void {
    const targetMap = activeMapVillage();
    const destroyedCount = frame.buildings.reduce((acc, b) => acc + (b.destroyed ? 1 : 0), 0);
    if (destroyedCount > prevDestroyedCount) {
      sfx.play("building_destroy", 0.08);
    }
    prevDestroyedCount = destroyedCount;

    const ms50 = frame.destruction_pct >= 50;
    const msCore = frameCoreDestroyed(targetMap, frame);
    const msFull = frame.destruction_pct >= 100;
    if ((ms50 && !prevMs50) || (msCore && !prevMsCore) || (msFull && !prevMsFull)) {
      sfx.play("milestone", 0.02);
    }
    prevMs50 = ms50;
    prevMsCore = msCore;
    prevMsFull = msFull;

    let playedMelee = false;
    let playedRanged = false;
    let playedSplash = false;
    let playedBeam = false;
    for (const shot of frame.shots) {
      if (shot.style === 4 && !playedMelee) {
        sfx.play("hit_melee", 0.1);
        playedMelee = true;
      } else if ((shot.style === 0 || shot.style === 1) && !playedRanged) {
        sfx.play("hit_ranged", 0.1);
        playedRanged = true;
      } else if (shot.style === 2 && !playedSplash) {
        sfx.play("hit_splash", 0.08);
        playedSplash = true;
      } else if (shot.style === 3 && !playedBeam) {
        sfx.play("hit_beam", 0.06);
        playedBeam = true;
      }
    }
  }

  function claimCampaignIfEligible(milestonesEarned: number): void {
    if (raidClaimed || raidTargetCampaignId === null || milestonesEarned <= 0) {
      return;
    }
    try {
      const claimed = core.claimCampaign(village, raidTargetCampaignId, milestonesEarned);
      village = claimed.village;
      lastClaimResult = claimed;
      raidClaimed = true;
      saveVillageLocal(village);
      if (claimed.gold_awarded > 0 || claimed.elixir_awarded > 0) {
        sfx.play("coins", 0.03);
      }
    } catch {
    }
  }

  function showBattleResultModal(forcedByEndButton = false): void {
    if (!resultModal || !resultTitle || !resultKicker || !resultStageName || !resultStats || !resultLoot || !resultActions) {
      return;
    }
    if (resultShown) {
      return;
    }
    const targetMap = activeMapVillage();
    const curFrame = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx] ?? null : null;

    if (!endedSnapshot) {
      if (forcedByEndButton && replay && curFrame) {
        replay = {
          ...replay,
          total_ticks: curFrame.tick,
          frames: replay.frames.slice(0, replayFrameIdx + 1),
        };
      }
      const pct = forcedByEndButton && curFrame ? curFrame.destruction_pct : replay?.destruction_pct ?? 0;
      const coreDown = forcedByEndButton && curFrame ? frameCoreDestroyed(targetMap, curFrame) : replay?.core_destroyed ?? false;
      const fullClear = pct >= 100;
      const milestonesEarned = computeMilestonesLocal(pct, coreDown);
      const deployedSoFar = forcedByEndButton && curFrame
        ? curFrame.actors.filter((a) => !a.is_transcendent).length
        : replay?.units_deployed ?? raidMarkers.units.length;
      const survivedNow = forcedByEndButton && curFrame
        ? curFrame.actors.filter((a) => !a.is_transcendent && a.alive).length
        : replay?.units_survived ?? 0;
      endedSnapshot = {
        pct,
        coreDown,
        fullClear,
        milestonesEarned,
        unitsDeployed: deployedSoFar,
        unitsSurvived: survivedNow,
        seed: replay?.seed ?? 0,
      };
      claimCampaignIfEligible(milestonesEarned);
    }

    const snap = endedSnapshot;
    const isVictory = snap.milestonesEarned >= 1;
    battleLocked = true;
    resultShown = true;
    playing = false;
    updateBattleHudLive();

    sfx.play(isVictory ? "victory" : "defeat", 0);

    resultKicker.textContent = snap.fullClear ? "PERFECT RAID" : isVictory ? "RAID COMPLETE" : "RAID FAILED";
    resultTitle.textContent = snap.fullClear ? "FULL CLEAR!" : isVictory ? "VICTORY!" : "DEFEAT";
    resultTitle.className = isVictory
      ? "font-crest text-3xl sm:text-4xl font-extrabold text-[#f7d66b] mt-1"
      : "font-crest text-3xl sm:text-4xl font-extrabold text-[#f87171] mt-1";

    const st = campaigns.find((c) => c.id === raidTargetCampaignId);
    resultStageName.textContent = st ? `Campaign Stage ${st.id}: ${st.name}` : "Practice Raid on Your Village";

    const setCard = (box: HTMLElement | null, label: HTMLElement | null, ok: boolean): void => {
      if (!box || !label) {
        return;
      }
      box.className = ok
        ? "clash-pill p-3 flex flex-col items-center gap-1 border-[#f7d66b] bg-[#362910] text-[#fff2c2]"
        : "clash-pill p-3 flex flex-col items-center gap-1 border-[#433a30] text-[#8c8070]";
      label.textContent = ok ? "ACHIEVED" : "MISSED";
      label.className = ok ? "text-[11px] font-extrabold text-[#86efac]" : "text-[11px] font-bold text-[#7d7463]";
    };

    setCard(resMs50, resMs50State, snap.pct >= 50);
    setCard(resMsCore, resMsCoreState, snap.coreDown);
    setCard(resMsFull, resMsFullState, snap.fullClear);

    const statPairs: [string, string][] = [
      ["Destruction", `${snap.pct}%`],
      ["Milestones", `${snap.milestonesEarned} / 3`],
      ["Units Survived", `${snap.unitsSurvived} / ${snap.unitsDeployed}`],
      ["Replay Seed", `${snap.seed}`],
    ];
    resultStats.replaceChildren(
      ...statPairs.map(([k, v]) => {
        const div = document.createElement("div");
        const kEl = document.createElement("div");
        kEl.className = "text-[11px] font-bold uppercase text-[#bfb4a3]";
        kEl.textContent = k;
        const vEl = document.createElement("div");
        vEl.className = "text-base font-extrabold text-[#f6efe4]";
        vEl.textContent = v;
        div.append(kEl, vEl);
        return div;
      })
    );

    if (isVictory && lastClaimResult && (lastClaimResult.gold_awarded > 0 || lastClaimResult.elixir_awarded > 0)) {
      resultLoot.textContent = `Campaign Reward Claimed: +${lastClaimResult.gold_awarded} Gold | +${lastClaimResult.elixir_awarded} Elixir`;
      resultLoot.classList.remove("hidden");
    } else if (st && !isVictory) {
      resultLoot.textContent = "Reach 50% Destruction or destroy the Core for a Victory Milestone and loot.";
      resultLoot.classList.remove("hidden");
    } else {
      resultLoot.classList.add("hidden");
    }

    const actionBtns: HTMLElement[] = [];

    const returnBtn = document.createElement("button");
    returnBtn.type = "button";
    returnBtn.className = "clash-btn clash-btn-gold px-4 text-xs";
    returnBtn.textContent = "RETURN TO VILLAGE";
    returnBtn.addEventListener("click", () => {
      sfx.play("ui_back", 0.03);
      returnToVillage();
    });
    actionBtns.push(returnBtn);

    const replayBtn = document.createElement("button");
    replayBtn.type = "button";
    replayBtn.className = "clash-btn clash-btn-stone px-4 text-xs";
    replayBtn.textContent = "WATCH REPLAY";
    replayBtn.addEventListener("click", () => {
      sfx.play("ui_click", 0.03);
      resultModal.classList.add("hidden");
      resultShown = false;
      replayFrameIdx = 0;
      frameAccumMs = 0;
      resetMilestoneTrackers();
      playing = true;
      lastAnimTs = performance.now();
      updateBattleHudLive();
    });
    actionBtns.push(replayBtn);

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "clash-btn clash-btn-crimson px-4 text-xs";
    retryBtn.textContent = "RETRY";
    retryBtn.addEventListener("click", () => {
      sfx.play("ui_click", 0.04);
      enterRaidMode(raidTargetCampaignId);
    });
    actionBtns.push(retryBtn);

    if (isVictory && st && st.id < campaigns.length) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "clash-btn clash-btn-emerald px-4 text-xs";
      nextBtn.textContent = `NEXT STAGE (${st.id + 1})`;
      nextBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.04);
        enterRaidMode(st.id + 1);
      });
      actionBtns.push(nextBtn);
    }

    resultActions.replaceChildren(...actionBtns);
    resultModal.classList.remove("hidden");
    returnBtn.focus();
  }

  function enterRaidMode(campaignId: number | null): void {
    closeModal(false);
    resultModal?.classList.add("hidden");
    mode = "raid";
    raidTargetCampaignId = campaignId;
    selectedBuildingId = null;
    movingBuildingId = null;
    selectedPalette = null;
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    replayFrameIdx = 0;
    frameAccumMs = 0;
    playing = false;
    battleLocked = false;
    raidClaimed = false;
    lastClaimResult = null;
    endedSnapshot = null;
    resultShown = false;
    resetMilestoneTrackers();

    villageHud?.classList.add("hidden");
    raidHud?.classList.remove("hidden");

    const st = campaigns.find((c) => c.id === campaignId);
    if (raidStageTitle) {
      raidStageTitle.textContent = st ? `STAGE ${st.id}: ${st.name.toUpperCase()}` : "PRACTICE RAID ON YOUR VILLAGE";
    }
    if (raidStageHint) {
      raidStageHint.textContent = st
        ? st.strategy_hint
        : "Click anywhere outside buildings to deploy Units, 1 Transcendent, or Totems live.";
    }
    camera = centerCameraOnGrid(canvas!, catalog.grid_width, catalog.grid_height, 1.18);
    unitStatsReport = core.unitStats(village);
    renderRaidTray();
    updateBattleHudLive();
  }

  function returnToVillage(): void {
    resultModal?.classList.add("hidden");
    mode = "base";
    playing = false;
    replay = null;
    resultShown = false;
    raidHud?.classList.add("hidden");
    villageHud?.classList.remove("hidden");
    camera = centerCameraOnGrid(canvas!, catalog.grid_width, catalog.grid_height, 1.2);
    renderVillageHud();
  }

  function runRaidSimulation(preserveFrameTick = false): void {
    if (raidMarkers.units.length === 0 && raidMarkers.transcendents.length === 0) {
      sfx.play("ui_error", 0.02);
      showToast("Drop at least one Unit or Transcendent on the battlefield first", true);
      return;
    }
    const parsedSeed = Number(seedInput?.value ?? "4242");
    const seed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? Math.floor(parsedSeed) : 4242;
    const targetMap = activeMapVillage();
    const prevTick = preserveFrameTick && replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx]?.tick ?? 0 : 0;
    const prevAccum = preserveFrameTick ? frameAccumMs : 0;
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
      if (preserveFrameTick && replay.frames.length > 0) {
        let matchedIdx = replay.frames.length - 1;
        for (let i = 0; i < replay.frames.length; i += 1) {
          if ((replay.frames[i]?.tick ?? 0) >= prevTick) {
            matchedIdx = i;
            break;
          }
        }
        replayFrameIdx = matchedIdx;
      } else {
        replayFrameIdx = 0;
      }
      frameAccumMs = prevAccum;
      playing = true;
      resultShown = false;
      if (!preserveFrameTick) {
        resetMilestoneTrackers();
      } else {
        syncTrackersToFrame(replay.frames[replayFrameIdx] ?? null);
      }
      lastAnimTs = performance.now();
      updateBattleHudLive();
    } catch (err) {
      sfx.play("ui_error", 0.02);
      showToast(err instanceof Error ? err.message : "Raid simulation failed", true);
    }
  }

  function populateQuickSwarm(): void {
    sfx.play("transcendent_deploy", 0.03);
    replay = null;
    playing = false;
    battleLocked = false;
    raidClaimed = false;
    lastClaimResult = null;
    endedSnapshot = null;
    resultShown = false;
    const lvOf = (k: string): number => unitLevelFromVillage(village.unit_levels, k);
    raidMarkers = {
      units: [
        { tick: 0, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 11, y: 17 } },
        { tick: 0, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 11, y: 19 } },
        { tick: 2, kind: "Heretics", level: lvOf("Heretics"), pos: { x: 11, y: 21 } },
        { tick: 4, kind: "Sharpshooter", level: lvOf("Sharpshooter"), pos: { x: 10, y: 18 } },
        { tick: 4, kind: "Sharpshooter", level: lvOf("Sharpshooter"), pos: { x: 10, y: 20 } },
        { tick: 6, kind: "Crusader", level: lvOf("Crusader"), pos: { x: 15, y: 11 } },
        { tick: 6, kind: "CavalryKnights", level: lvOf("CavalryKnights"), pos: { x: 18, y: 10 } },
        { tick: 8, kind: "Brutes", level: lvOf("Brutes"), pos: { x: 19, y: 28 } },
        { tick: 10, kind: "Gryphon", level: lvOf("Gryphon"), pos: { x: 28, y: 18 } },
        { tick: 12, kind: "Wyrm", level: lvOf("Wyrm"), pos: { x: 28, y: 20 } },
      ],
      transcendents: [
        { tick: 2, kind: "Euphenia", level: village.core_level, pos: { x: 11, y: 18 } },
      ],
      totems: [
        { tick: 14, kind: "Power", level: village.core_level, pos: { x: 17, y: 19 } },
        { tick: 24, kind: "Immortality", level: village.core_level, pos: { x: 19, y: 19 } },
      ],
    };
    runRaidSimulation(false);
  }

  document.getElementById("btn-open-attack")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("attack");
  });
  document.getElementById("btn-open-shop")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("shop");
  });
  document.getElementById("btn-open-settings")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("settings");
  });
  document.getElementById("btn-close-modal")?.addEventListener("click", () => closeModal(true));
  modalBackdrop?.addEventListener("click", (ev) => {
    if (ev.target === modalBackdrop) {
      closeModal(true);
    }
  });

  const handleToggleSfx = (): void => {
    sfx.unlock();
    const muted = sfx.toggleMute();
    syncSfxButtons();
    if (!muted) {
      sfx.play("ui_confirm", 0.03);
    }
  };
  btnToggleSfx?.addEventListener("click", handleToggleSfx);
  btnRaidSfx?.addEventListener("click", handleToggleSfx);

  document.getElementById("btn-cancel-placement")?.addEventListener("click", () => {
    sfx.play("ui_back", 0.03);
    selectedPalette = null;
    movingBuildingId = null;
    renderVillageHud();
  });

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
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
    sfx.play("ui_click", 0.04);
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
    sfx.play("ui_click", 0.04);
    camera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.2);
  });

  document.getElementById("btn-end-battle")?.addEventListener("click", () => {
    if (raidMarkers.units.length === 0 && raidMarkers.transcendents.length === 0) {
      sfx.play("ui_back", 0.03);
      returnToVillage();
      return;
    }
    showBattleResultModal(true);
  });
  document.getElementById("btn-quick-swarm")?.addEventListener("click", populateQuickSwarm);
  document.getElementById("btn-clear-raid")?.addEventListener("click", () => {
    sfx.play("ui_back", 0.03);
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    replayFrameIdx = 0;
    frameAccumMs = 0;
    playing = false;
    battleLocked = false;
    raidClaimed = false;
    lastClaimResult = null;
    endedSnapshot = null;
    resultShown = false;
    resetMilestoneTrackers();
    updateBattleHudLive();
  });
  document.getElementById("btn-random-seed")?.addEventListener("click", () => {
    sfx.play("ui_click", 0.06);
    if (seedInput) {
      seedInput.value = String(Math.floor(Math.random() * 900000) + 100000);
    }
  });

  trayTabUnits?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    raidTrayCategory = "unit";
    raidBrush = { category: "unit", kind: UNIT_LIST[0] ?? "Heretics" };
    renderRaidTray();
  });
  trayTabTranscendents?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    raidTrayCategory = "transcendent";
    raidBrush = { category: "transcendent", kind: TRANSCENDENT_LIST[0] ?? "Krypton" };
    renderRaidTray();
  });
  trayTabTotems?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    raidTrayCategory = "totem";
    raidBrush = { category: "totem", kind: TOTEM_LIST[0] ?? "Power" };
    renderRaidTray();
  });

  btnPlayPause?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    if (!replay) {
      return;
    }
    if (replayFrameIdx >= replay.frames.length - 1) {
      replayFrameIdx = 0;
      frameAccumMs = 0;
      resetMilestoneTrackers();
    }
    playing = !playing;
    lastAnimTs = performance.now();
    updateBattleHudLive();
  });
  btnSpeed?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    const speeds = [0.5, 1, 2, 4];
    const idx = speeds.indexOf(playbackSpeed);
    playbackSpeed = speeds[(idx + 1) % speeds.length] ?? 1;
    updateBattleHudLive();
  });
  replayScrubber?.addEventListener("input", () => {
    if (!replay) {
      return;
    }
    playing = false;
    replayFrameIdx = Math.max(0, Math.min(replay.frames.length - 1, Number(replayScrubber.value)));
    frameAccumMs = 0;
    syncTrackersToFrame(replay.frames[replayFrameIdx] ?? null);
    updateBattleHudLive();
  });

  window.addEventListener("pointerdown", () => sfx.unlock(), { once: true });
  window.addEventListener("resize", () => resizeCanvas(true));

  canvas.addEventListener("pointerdown", (ev) => {
    sfx.unlock();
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
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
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
      if (mode === "base" && movingBuildingId === null && selectedPalette === null) {
        selectedBuildingId = null;
        renderContextDock();
      }
      return;
    }

    if (mode === "base") {
      if (movingBuildingId !== null) {
        const targetB = village.buildings.find((b) => b.id === movingBuildingId);
        if (!targetB) {
          movingBuildingId = null;
          renderVillageHud();
          return;
        }
        try {
          village = core.moveBuilding(village, targetB.id, tile);
          saveVillageLocal(village);
          sfx.play("building_move", 0.05);
          selectedBuildingId = targetB.id;
          movingBuildingId = null;
          showToast(`Moved ${labelFor(buildingKindName(targetB.kind))} to (${tile.x}, ${tile.y})`);
          renderVillageHud();
        } catch {
          sfx.play("ui_error", 0.02);
          showToast("Cannot move here (collision or out of bounds)", true);
        }
      } else if (selectedPalette) {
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
          sfx.play("building_place", 0.05);
          selectedBuildingId = candidate.id;
          if (selectedPalette.kind !== "Wall") {
            selectedPalette = null;
          }
          showToast(`Built ${labelFor(buildingKindName(candidate.kind))} at (${tile.x}, ${tile.y})`);
          renderVillageHud();
        } catch {
          sfx.play("ui_error", 0.02);
          showToast("Cannot place here (collision or out of bounds)", true);
        }
      } else {
        const hit = findBuildingAtTile(village, tile);
        if (hit) {
          selectedBuildingId = hit.id;
          sfx.play("building_select", 0.06);
        } else {
          selectedBuildingId = null;
        }
        renderContextDock();
      }
    } else if (mode === "raid") {
      if (resultShown || battleLocked) {
        if (battleLocked) {
          showToast("Watching locked replay. Click Reset or Retry to start a new raid.", true);
        }
        return;
      }
      const targetMap = activeMapVillage();
      const curFrame = replay && replay.frames[replayFrameIdx] ? replay.frames[replayFrameIdx] ?? null : null;
      const currentTick = curFrame ? curFrame.tick : 0;
      const hadReplay = replay !== null;
      if (hadReplay && currentTick >= 598) {
        sfx.play("ui_error", 0.02);
        showToast("Battle timer expired. End battle or Retry to deploy again.", true);
        return;
      }
      const nextDropTick = hadReplay ? currentTick + (currentTick % 2 === 0 ? 2 : 1) : 0;

      if (raidBrush.category !== "totem" && findBuildingAtTile(targetMap, tile) !== null) {
        sfx.play("ui_error", 0.02);
        showToast("Deploy units on open grass outside building footprints", true);
        return;
      }
      if (raidBrush.category === "unit") {
        if (raidMarkers.units.length >= 200) {
          sfx.play("ui_error", 0.02);
          showToast("Unit deployment cap reached (200 max)", true);
          return;
        }
        raidMarkers.units.push({
          tick: nextDropTick,
          kind: raidBrush.kind,
          level: unitLevelFromVillage(village.unit_levels, raidBrush.kind),
          pos: tile,
        });
        sfx.play("unit_deploy", 0.08);
        runRaidSimulation(hadReplay);
      } else if (raidBrush.category === "transcendent") {
        if (raidMarkers.transcendents.length >= 1) {
          sfx.play("ui_error", 0.02);
          showToast("Strictly 1 Transcendent can be deployed per raid", true);
          return;
        }
        raidMarkers.transcendents = [
          { tick: nextDropTick, kind: raidBrush.kind, level: village.core_level, pos: tile },
        ];
        sfx.play("transcendent_deploy", 0.03);
        runRaidSimulation(hadReplay);
      } else {
        if (raidMarkers.totems.length >= 32) {
          sfx.play("ui_error", 0.02);
          showToast("Totem deployment cap reached (32 max)", true);
          return;
        }
        const anyAliveNow = curFrame ? curFrame.actors.some((a) => a.alive) : false;
        if (hadReplay && !anyAliveNow && raidBrush.kind !== "Redemption") {
          sfx.play("ui_error", 0.02);
          showToast("Deploy a Unit or Totem of Redemption first", true);
          return;
        }
        raidMarkers.totems.push({
          tick: hadReplay ? nextDropTick : 4,
          kind: raidBrush.kind,
          level: village.core_level,
          pos: tile,
        });
        sfx.play("totem_cast", 0.05);
        if (raidMarkers.units.length > 0 || raidMarkers.transcendents.length > 0) {
          runRaidSimulation(hadReplay);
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
    if (ev.key === "Escape") {
      if (resultShown) {
        sfx.play("ui_back", 0.03);
        returnToVillage();
        return;
      }
      if (activeModal !== null) {
        closeModal(true);
        return;
      }
      if (movingBuildingId !== null || selectedPalette !== null) {
        sfx.play("ui_back", 0.03);
        movingBuildingId = null;
        selectedPalette = null;
        renderVillageHud();
        return;
      }
      if (selectedBuildingId !== null && mode === "base") {
        selectedBuildingId = null;
        renderContextDock();
        return;
      }
    }
    if (activeModal !== null || resultShown) {
      return;
    }
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }
    if ((ev.key === "m" || ev.key === "M") && mode === "base" && selectedBuildingId !== null) {
      sfx.play("ui_click", 0.04);
      selectedPalette = null;
      movingBuildingId = selectedBuildingId;
      renderVillageHud();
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
        if (anyUpgradeDone || researchDone) {
          sfx.play("upgrade_done", 0.02);
          showToast(researchDone ? "Unit Awakening complete!" : "Building upgrade complete!");
        }
        renderVillageHud();
        if (activeModal === "awakening" || activeModal === "bench" || activeModal === "core_tiers") {
          renderActiveModal();
        }
      } catch {
      }
      return;
    }

    if (mode === "base" && (village.upgrades.length > 0 || village.active_research !== null)) {
      if (hudActiveTimers) {
        const parts: string[] = [];
        for (const up of village.upgrades) {
          const b = village.buildings.find((x) => x.id === up.building_id);
          const rem = Math.max(0, up.started_at_secs + up.duration_secs - nowSecs);
          if (b) {
            parts.push(`${labelFor(buildingKindName(b.kind))} Lv${up.target_level}: ${formatDuration(rem)}`);
          }
        }
        if (village.active_research) {
          const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
          parts.push(`Awakening ${labelFor(village.active_research.unit)} Lv${village.active_research.target_level}: ${formatDuration(rem)}`);
        }
        hudActiveTimers.textContent = parts.join(" | ");
      }
      if (ctxSubtitle && selectedBuildingId !== null) {
        const activeUp = village.upgrades.find((u) => u.building_id === selectedBuildingId);
        if (activeUp) {
          const rem = Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs);
          ctxSubtitle.textContent = `Upgrading to Lv ${activeUp.target_level} (${formatDuration(rem)} left)`;
        }
      }
      if (activeModal === "awakening" && awakeningTimerBannerEl && village.active_research) {
        const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
        awakeningTimerBannerEl.textContent = `Currently Awakening ${labelFor(village.active_research.unit)} to Lv ${village.active_research.target_level} (${formatDuration(rem)} remaining)`;
      }
    }
  }, 1000);

  function tickAnimation(ts: number): void {
    if (lastAnimTs === 0) {
      lastAnimTs = ts;
    }
    const dt = Math.min(60, Math.max(0, ts - lastAnimTs));
    lastAnimTs = ts;

    if (playing && replay && replay.frames.length > 0) {
      frameAccumMs += dt * playbackSpeed;
      const frameIntervalMs = 200;
      if (frameAccumMs >= frameIntervalMs) {
        const advance = Math.floor(frameAccumMs / frameIntervalMs);
        frameAccumMs %= frameIntervalMs;
        const nextIdx = Math.min(replay.frames.length - 1, replayFrameIdx + advance);
        if (nextIdx !== replayFrameIdx) {
          replayFrameIdx = nextIdx;
          const fr = replay.frames[replayFrameIdx];
          if (fr) {
            triggerFrameCombatAudio(fr);
          }
          updateBattleHudLive();
        }
        if (replayFrameIdx >= replay.frames.length - 1) {
          playing = false;
          showBattleResultModal(false);
        }
      }
    }

    if (!reducedMotion || ts - lastDrawTs >= 100) {
      lastDrawTs = ts;
      redraw(ts);
    }
    window.requestAnimationFrame(tickAnimation);
  }

  syncSfxButtons();
  renderVillageHud();
  window.requestAnimationFrame(tickAnimation);
}

void boot();
