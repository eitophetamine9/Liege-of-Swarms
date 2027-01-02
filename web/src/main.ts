import {
  renderArmyCampModal,
  type ArmyModalRenderContext,
  type ArmyModalTab,
} from "./army_modal.js";
import { loadAssetBundle, type AssetBundle, type LoadedSprite } from "./assets.js";
import { BgmManager, SoundManager } from "./audio.js";
import {
  centerCameraOnGrid,
  centerCameraOnTile,
  clampCamera,
  getEffectiveMinZoom,
  MAX_CAMERA_ZOOM,
  pickBuildingAtScreen,
  pickTrapAtScreen,
  pickWallArrowAtScreen,
  renderGameCanvas,
  screenToTileFloat,
  zoomCameraAt,
  type GridCamera,
  type PlacementGhost,
  type RaidMarkers,
  type WallChainGhost,
  type WallExtendDir,
  type WallExtendHandles,
} from "./renderer.js";
import {
  createCampaignRuneTablet,
  createMiniRuneIcon,
  createRunicTablet,
} from "./runes.js";
import {
  buildingKindName,
  labelFor,
  spriteKeyForBuilding,
  spriteKeyForTotem,
  spriteKeyForTranscendent,
  spriteKeyForTrap,
  spriteKeyForUnit,
} from "./sprites_map.js";
import {
  buildSaveFilename,
  exportVillageBase64,
  exportVillageJsonString,
  importVillageJsonOrBase64,
  loadVillageLocal,
  saveVillageLocal,
} from "./storage.js";
import { TutorialController } from "./tutorial.js";
import {
  EXPECTED_WASM_ABI,
  LiegeCoreWasm,
  type ArmyCompositionPayload,
  type BuildingKindJson,
  type BuildingRuleSpecPayload,
  type CampaignClaimResultPayload,
  type CampaignStagePayload,
  type CoreCatalogPayload,
  type Footprint,
  type GridPos,
  type PlacedBuildingPayload,
  type PlacedTrapPayload,
  type RaidFramePayload,
  type RaidReplayPayload,
  type SkirmishArchetype,
  type SkirmishClaimResultPayload,
  type SkirmishStagePayload,
  type UnitLevelsPayload,
  type UnitStatsReportPayload,
  type VillageLimitsReportPayload,
  type VillageStatePayload,
} from "./wasm.js";

type ShopCategory = "Storage" | "Defenses" | "Offense" | "Walls";

type RaidBrush =
  | { category: "unit"; kind: string }
  | { category: "transcendent"; kind: string }
  | { category: "totem"; kind: string };

type ActiveModal =
  | null
  | "shop"
  | "attack"
  | "army"
  | "awakening"
  | "core_tiers"
  | "building_info"
  | "settings";

type LayoutTarget =
  | { type: "building"; id: number }
  | { type: "trap"; id: number };

type LayoutStashBrush =
  | { type: "building"; kindName: string; level: number }
  | { type: "trap"; kind: string; level: number };

interface WallBuildInfo {
  rule: BuildingRuleSpecPayload;
  ownedWalls: number;
  maxWalls: number;
  remainingCap: number;
  unitCostGold: number;
  unitCostElixir: number;
  maxAffordable: number;
  maxBuildable: number;
}

interface WallChainDragState {
  source: "arrow" | "shop";
  anchorPos: GridPos;
  dirDx: number;
  dirDy: number;
  ghost: WallChainGhost;
  lastValidCount: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DEFAULT_LAYOUT_SLOT_NAMES = ["Home", "Fortress", "Progress"] as const;

const WALL_CARDINAL_DIRS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

const SKIRMISH_ARCHETYPE_OPTIONS: ReadonlyArray<{ value: SkirmishArchetype; label: string }> = [
  { value: "Auto", label: "Auto (Random from Seed)" },
  { value: "CitadelRing", label: "Citadel Ring" },
  { value: "VaultLabyrinth", label: "Vault Labyrinth" },
  { value: "SkyguardBastion", label: "Skyguard Bastion" },
  { value: "MythicalKillbox", label: "Mythical Killbox" },
  { value: "TwinCourtyard", label: "Twin Courtyard" },
  { value: "TrappedGauntlet", label: "Trapped Gauntlet" },
];

function labelForArchetype(arch: string): string {
  return SKIRMISH_ARCHETYPE_OPTIONS.find((item) => item.value === arch)?.label ?? arch;
}

function getDailySkirmishSeed(): number {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  return year * 10000 + month * 100 + day;
}

function parseSkirmishCode(raw: string): { coreLevel: number | null; seed: number } | null {
  const trimmed = raw.trim().toUpperCase();
  if (trimmed.length === 0) {
    return null;
  }
  const codeMatch = /^(?:DAILY\s+)?CORE\s*([1-7])\s*[-:\s]\s*(\d{1,12})$/.exec(trimmed);
  if (codeMatch) {
    const coreLv = Number(codeMatch[1]);
    const parsedSeed = Number(codeMatch[2]);
    if (
      Number.isSafeInteger(coreLv) &&
      coreLv >= 1 &&
      coreLv <= 7 &&
      Number.isSafeInteger(parsedSeed) &&
      parsedSeed >= 0
    ) {
      return { coreLevel: coreLv, seed: parsedSeed };
    }
  }
  const numMatch = /^(\d{1,12})$/.exec(trimmed);
  if (numMatch) {
    const parsedSeed = Number(numMatch[1]);
    if (Number.isSafeInteger(parsedSeed) && parsedSeed >= 0) {
      return { coreLevel: null, seed: parsedSeed };
    }
  }
  return null;
}

const UNIT_AI_LABEL: Record<string, string> = {
  Heretics: "Any Building",
  Sharpshooter: "Ranged Any",
  Crusader: "Defenses First",
  CavalryKnights: "Wall Breaker",
  Brutes: "Defenses First",
  Gryphon: "Air Defenses First",
  Wyrm: "Air Ranged",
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

function categoryForBuildingKind(kind: BuildingKindJson): ShopCategory | "Core" {
  if (kind === "Core") {
    return "Core";
  }
  if (kind === "Wall") {
    return "Walls";
  }
  if ("Storage" in kind) {
    return "Storage";
  }
  if ("Defense" in kind) {
    return "Defenses";
  }
  return "Offense";
}

const STORAGE_CAP_BY_LEVEL = [2000, 4000, 7500, 12000, 18000, 26000, 36000];

function storageCapacityForLevel(
  level: number,
  catalog?: CoreCatalogPayload,
  storageKind?: string
): number {
  const clamped = Math.max(1, Math.min(7, Math.floor(level)));
  if (clamped === 1 && catalog && storageKind) {
    const spec = catalog.storage_buildings?.find((s) => s.kind === storageKind);
    if (spec && spec.storage_capacity > 0) {
      return spec.storage_capacity;
    }
  }
  return STORAGE_CAP_BY_LEVEL[clamped - 1] ?? 2000;
}

function countOwnedBuildings(village: VillageStatePayload, kind: BuildingKindJson): number {
  const target = buildingKindName(kind);
  let count = 0;
  for (const b of village.buildings) {
    if (buildingKindName(b.kind) === target) {
      count += 1;
    }
  }
  return count;
}

function maxCountAtCore(rule: BuildingRuleSpecPayload, coreLevel: number): number {
  if (rule.max_count_by_core.length === 0) {
    return 0;
  }
  const idx = Math.max(0, Math.min(rule.max_count_by_core.length - 1, coreLevel - 1));
  return rule.max_count_by_core[idx] ?? 0;
}

function formatBuildCost(gold: number, elixir: number): string {
  if (gold > 0 && elixir > 0) {
    return `${gold} Swarm Tokens + ${elixir} Swarm Essence`;
  }
  if (gold > 0) {
    return `${gold} Swarm Tokens`;
  }
  if (elixir > 0) {
    return `${elixir} Swarm Essence`;
  }
  return "Free";
}

function resolveBuildingSprite(
  bundle: AssetBundle,
  kind: BuildingKindJson,
  level?: number
): LoadedSprite | undefined {
  return (
    bundle.sprites.get(spriteKeyForBuilding(kind, level)) ??
    bundle.sprites.get(spriteKeyForBuilding(kind))
  );
}

function centeredTileForFootprint(
  tileFloat: { x: number; y: number },
  fp: Footprint,
  gridW: number,
  gridH: number
): GridPos {
  const rawX = Math.round(tileFloat.x - fp.w / 2);
  const rawY = Math.round(tileFloat.y - fp.h / 2);
  return {
    x: Math.max(0, Math.min(gridW - fp.w, rawX)),
    y: Math.max(0, Math.min(gridH - fp.h, rawY)),
  };
}

function cloneBuilding(b: PlacedBuildingPayload): PlacedBuildingPayload {
  return {
    ...b,
    pos: { x: b.pos.x, y: b.pos.y },
    footprint: { w: b.footprint.w, h: b.footprint.h },
  };
}

function cloneTrap(t: PlacedTrapPayload): PlacedTrapPayload {
  return {
    ...t,
    pos: { x: t.pos.x, y: t.pos.y },
  };
}

function canPlaceInLists(
  buildings: PlacedBuildingPayload[],
  traps: PlacedTrapPayload[],
  pos: GridPos,
  fp: Footprint,
  gridW: number,
  gridH: number,
  ignoreBuildingId: number | null = null,
  ignoreTrapId: number | null = null
): boolean {
  if (pos.x < 0 || pos.y < 0 || pos.x + fp.w > gridW || pos.y + fp.h > gridH) {
    return false;
  }
  for (const b of buildings) {
    if (ignoreBuildingId !== null && b.id === ignoreBuildingId) {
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
  for (const tr of traps) {
    if (ignoreTrapId !== null && tr.id === ignoreTrapId) {
      continue;
    }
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
  return canPlaceInLists(village.buildings, village.traps, pos, fp, gridW, gridH, ignoreId, null);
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
  const total = Math.max(0, Math.floor(secs));
  if (total < 60) {
    return `${total}s`;
  }
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const remSecs = total % 60;
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
}

function loadAndAdvanceVillage(
  core: LiegeCoreWasm,
  nowSecs: number,
  saved: VillageStatePayload | null
): { village: VillageStatePayload; loadedFromSaved: boolean } {
  if (saved) {
    try {
      return { village: core.advanceVillage(nowSecs, saved).village, loadedFromSaved: true };
    } catch {
      return { village: core.starterVillage(nowSecs), loadedFromSaved: false };
    }
  }
  return { village: core.starterVillage(nowSecs), loadedFromSaved: false };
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
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const villageHud = document.getElementById("village-hud");
  const layoutHud = document.getElementById("layout-hud");
  const raidHud = document.getElementById("raid-hud");
  const hudCoreMeta = document.getElementById("hud-core-meta");
  const hudActiveTimers = document.getElementById("hud-active-timers");
  const btnOpenBuilders = document.getElementById("btn-open-builders") as HTMLButtonElement | null;
  const hudBuildersLabel = document.getElementById("hud-builders-label");
  const hudBuildersQueueBadge = document.getElementById("hud-builders-queue-badge");
  const buildersPopover = document.getElementById("builders-popover");
  const btnCloseBuildersPopover = document.getElementById("btn-close-builders-popover") as HTMLButtonElement | null;
  const buildersCapacitySummary = document.getElementById("builders-capacity-summary");
  const buildersActiveCount = document.getElementById("builders-active-count");
  const buildersActiveList = document.getElementById("builders-active-list");
  const buildersQueueCount = document.getElementById("builders-queue-count");
  const buildersQueueList = document.getElementById("builders-queue-list");
  const hudGoldPill = document.getElementById("hud-gold-pill");
  const hudGold = document.getElementById("hud-gold");
  const hudGoldFill = document.getElementById("hud-gold-fill");
  const hudElixirPill = document.getElementById("hud-elixir-pill");
  const hudElixir = document.getElementById("hud-elixir");
  const hudElixirFill = document.getElementById("hud-elixir-fill");
  const hudMilestonesTotal = document.getElementById("hud-milestones-total");
  const btnToggleBgm = document.getElementById("btn-toggle-bgm") as HTMLButtonElement | null;
  const btnToggleSfx = document.getElementById("btn-toggle-sfx") as HTMLButtonElement | null;
  const btnRaidBgm = document.getElementById("btn-raid-bgm") as HTMLButtonElement | null;
  const btnRaidSfx = document.getElementById("btn-raid-sfx") as HTMLButtonElement | null;
  const btnOpenAudio = document.getElementById("btn-open-audio") as HTMLButtonElement | null;
  const btnRaidAudio = document.getElementById("btn-raid-audio") as HTMLButtonElement | null;
  const audioMixerPopover = document.getElementById("audio-mixer-popover");
  const btnCloseAudioMixer = document.getElementById("btn-close-audio-mixer") as HTMLButtonElement | null;
  const mixerBgmToggle = document.getElementById("mixer-bgm-toggle") as HTMLButtonElement | null;
  const mixerBgmSlider = document.getElementById("mixer-bgm-slider") as HTMLInputElement | null;
  const mixerBgmPct = document.getElementById("mixer-bgm-pct");
  const mixerSfxToggle = document.getElementById("mixer-sfx-toggle") as HTMLButtonElement | null;
  const mixerSfxSlider = document.getElementById("mixer-sfx-slider") as HTMLInputElement | null;
  const mixerSfxPct = document.getElementById("mixer-sfx-pct");
  const tutorialLayer = document.getElementById("tutorial-layer");
  const toastEl = document.getElementById("toast-banner");

  const placementBanner = document.getElementById("placement-banner");
  const placementBannerText = document.getElementById("placement-banner-text");
  const btnCancelPlacement = document.getElementById("btn-cancel-placement") as HTMLButtonElement | null;
  const contextDock = document.getElementById("context-dock");
  const ctxSprite = document.getElementById("ctx-sprite") as HTMLImageElement | null;
  const ctxTitle = document.getElementById("ctx-title");
  const ctxSubtitle = document.getElementById("ctx-subtitle");
  const ctxActions = document.getElementById("ctx-actions");

  const layoutStatusText = document.getElementById("layout-status-text");
  const btnLayoutSlots: Array<HTMLButtonElement | null> = [
    document.getElementById("btn-layout-slot-0") as HTMLButtonElement | null,
    document.getElementById("btn-layout-slot-1") as HTMLButtonElement | null,
    document.getElementById("btn-layout-slot-2") as HTMLButtonElement | null,
  ];
  const btnLayoutCopyActive = document.getElementById("btn-layout-copy-active") as HTMLButtonElement | null;
  const btnLayoutSaveOnly = document.getElementById("btn-layout-save-only") as HTMLButtonElement | null;
  const btnLayoutSave = document.getElementById("btn-layout-save") as HTMLButtonElement | null;
  const btnEnterFullscreenLandscape = document.getElementById("btn-enter-fullscreen-landscape") as HTMLButtonElement | null;
  const btnDismissPortraitOverlay = document.getElementById("btn-dismiss-portrait-overlay") as HTMLButtonElement | null;
  const layoutActionBanner = document.getElementById("layout-action-banner");
  const layoutActionBannerText = document.getElementById("layout-action-banner-text");
  const btnLayoutCancelAction = document.getElementById("btn-layout-cancel-action");
  const layoutSelectionDock = document.getElementById("layout-selection-dock");
  const layoutSelSprite = document.getElementById("layout-sel-sprite") as HTMLImageElement | null;
  const layoutSelTitle = document.getElementById("layout-sel-title");
  const layoutSelSubtitle = document.getElementById("layout-sel-subtitle");
  const layoutSelActions = document.getElementById("layout-sel-actions");
  const layoutStashHint = document.getElementById("layout-stash-hint");
  const layoutStashCards = document.getElementById("layout-stash-cards");

  const raidStageTitle = document.getElementById("raid-stage-title");
  const raidStageHint = document.getElementById("raid-stage-hint");
  const raidDestructionPct = document.getElementById("raid-destruction-pct");
  const raidRuneTabletHost = document.getElementById("raid-rune-tablet");
  const btnPlayPause = document.getElementById("btn-play-pause") as HTMLButtonElement | null;
  const btnSpeed = document.getElementById("btn-speed") as HTMLButtonElement | null;
  const btnToggleTimeline = document.getElementById("btn-toggle-timeline") as HTMLButtonElement | null;
  const raidScrubberBar = document.getElementById("raid-scrubber-bar");
  const replayScrubber = document.getElementById("replay-scrubber") as HTMLInputElement | null;
  const replayReadout = document.getElementById("replay-readout");
  const raidTrayCards = document.getElementById("raid-tray-cards");
  const raidTrayBanner = document.getElementById("raid-tray-banner");
  const raidCapacityText = document.getElementById("raid-capacity-text");
  const raidCapacityFill = document.getElementById("raid-capacity-fill");
  const raidTotemCapPill = document.getElementById("raid-totem-cap-pill");
  const raidBenchPill = document.getElementById("raid-bench-pill");
  const trayTabUnits = document.getElementById("tray-tab-units") as HTMLButtonElement | null;
  const trayTabTranscendents = document.getElementById("tray-tab-transcendents") as HTMLButtonElement | null;
  const trayTabTotems = document.getElementById("tray-tab-totems") as HTMLButtonElement | null;
  const seedInput = document.getElementById("raid-seed") as HTMLInputElement | null;
  const btnOpenArmy = document.getElementById("btn-open-army") as HTMLButtonElement | null;
  const btnNextSkirmish = document.getElementById("btn-next-skirmish") as HTMLButtonElement | null;
  const btnCopySkirmishSeed = document.getElementById("btn-copy-skirmish-seed") as HTMLButtonElement | null;

  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalPanel = document.getElementById("modal-panel");
  const modalIcon = document.getElementById("modal-icon") as HTMLImageElement | null;
  const modalTitle = document.getElementById("modal-title");
  const modalSubtitle = document.getElementById("modal-subtitle");
  const modalBody = document.getElementById("modal-body");

  const resultModal = document.getElementById("result-modal");
  const resultKicker = document.getElementById("result-kicker");
  const resultTitle = document.getElementById("result-title");
  const resultStageName = document.getElementById("result-stage-name");
  const resultRuneTabletHost = document.getElementById("result-rune-tablet");
  const resultStats = document.getElementById("result-stats");
  const resultLoot = document.getElementById("result-loot");
  const resultActions = document.getElementById("result-actions");

  if (!canvas) {
    return;
  }

  const raidRuneTablet = createRunicTablet("hud");
  raidRuneTabletHost?.replaceChildren(raidRuneTablet.root);

  const resultRuneTablet = createRunicTablet("result");
  resultRuneTabletHost?.replaceChildren(resultRuneTablet.root);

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
      ? "clash-pill px-4 py-2 font-num text-xs sm:text-sm font-bold border-[#ef4444] text-[#fecaca]"
      : "clash-pill px-4 py-2 font-num text-xs sm:text-sm font-bold border-[#f7d66b] text-[#fff2c2]";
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
  let bgm: BgmManager;
  let catalog: CoreCatalogPayload;
  let campaigns: CampaignStagePayload[];
  try {
    [core, bundle, sfx, bgm] = await Promise.all([
      LiegeCoreWasm.load(`./wasm/liege_core.wasm?v=${EXPECTED_WASM_ABI}`),
      loadAssetBundle("./assets/manifest.json?v=7"),
      SoundManager.load("./assets/sfx/manifest.json?v=3"),
      BgmManager.load("./assets/bgm/manifest.json?v=2"),
    ]);
    catalog = core.catalog();
    campaigns = core.campaigns();
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to initialize simulation", true);
    return;
  }

  function unlockCoreForUnit(kind: string): number {
    return catalog.unit_unlocks?.find((u) => u.kind === kind)?.unlock_core ?? 1;
  }

  function unlockTcLevelForUnit(kind: string): number {
    const entry = catalog.unit_unlocks?.find((u) => u.kind === kind);
    return entry?.unlock_building_level ?? entry?.unlock_core ?? 1;
  }

  function unlockCoreForTotem(kind: string): number {
    return catalog.totem_unlocks?.find((t) => t.kind === kind)?.unlock_core ?? 1;
  }

  function unlockCoreForTranscendent(kind: string): number {
    return catalog.transcendent_unlocks?.find((t) => t.kind === kind)?.unlock_core ?? 4;
  }

  function resizeCanvas(preserveView = true): void {
    if (!canvas) {
      return;
    }
    const oldW = canvas.width;
    const oldH = canvas.height;
    const nextW = Math.max(320, Math.floor(window.innerWidth));
    const nextH = Math.max(240, Math.floor(window.innerHeight));
    if (oldW === nextW && oldH === nextH) {
      return;
    }
    canvas.width = nextW;
    canvas.height = nextH;
    if (preserveView && camera) {
      const shifted: GridCamera = {
        ...camera,
        offsetX: Math.round(camera.offsetX + (nextW - oldW) / 2),
        offsetY: Math.round(camera.offsetY + (nextH - oldH) / 2),
      };
      const minZoom = getEffectiveMinZoom(canvas, catalog.grid_width, catalog.grid_height);
      if (shifted.zoom < minZoom) {
        camera = zoomCameraAt(
          canvas,
          shifted,
          minZoom,
          nextW / 2,
          nextH / 2,
          catalog.grid_width,
          catalog.grid_height
        );
      } else {
        camera = clampCamera(canvas, shifted, catalog.grid_width, catalog.grid_height);
      }
    }
  }

  canvas.width = Math.max(320, Math.floor(window.innerWidth));
  canvas.height = Math.max(240, Math.floor(window.innerHeight));

  let nowSecs = Math.floor(Date.now() / 1000);
  const bootSaved = loadVillageLocal();
  const bootLoaded = loadAndAdvanceVillage(core, nowSecs, bootSaved);
  let village = bootLoaded.village;
  saveVillageLocal(village);
  let bootCompletedUpgrades = 0;
  let bootResearchDone = false;
  if (bootSaved && bootLoaded.loadedFromSaved) {
    const prevLevels = new Map(bootSaved.buildings.map((b) => [b.id, b.level]));
    for (const b of village.buildings) {
      const before = prevLevels.get(b.id) ?? b.level;
      if (b.level > before) {
        bootCompletedUpgrades += b.level - before;
      }
    }
    bootResearchDone = bootSaved.active_research !== null && village.active_research === null;
  }
  let unitStatsReport: UnitStatsReportPayload = core.unitStats(village);
  let villageLimits: VillageLimitsReportPayload = core.villageLimits(village);

  let mode: "base" | "layout" | "raid" = "base";
  let camera: GridCamera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.2);
  let selectedBuildRule: BuildingRuleSpecPayload | null = null;
  let selectedBuildingId: number | null = null;
  let movingBuildingId: number | null = null;
  let hoverTile: GridPos | null = null;
  let hoverTileFloat: { x: number; y: number } | null = null;
  let hoveredBuildingId: number | null = null;
  let hoveredTrapId: number | null = null;
  let hoveredWallArrowIdx: number | null = null;
  let wallChainDrag: WallChainDragState | null = null;
  let audioMixerOpen = false;
  let buildersPopoverOpen = false;
  let activeModal: ActiveModal = null;
  let armyModalTab: ArmyModalTab = "army";
  let attackModalTab: "campaigns" | "skirmish" = "campaigns";

  let layoutEditingSlot = 0;
  let draftBuildings: PlacedBuildingPayload[] = [];
  let draftTraps: PlacedTrapPayload[] = [];
  let stashedBuildings: PlacedBuildingPayload[] = [];
  let stashedTraps: PlacedTrapPayload[] = [];
  let layoutSelected: LayoutTarget | null = null;
  let layoutMoving: LayoutTarget | null = null;
  let layoutStashBrush: LayoutStashBrush | null = null;
  let layoutDragCandidate: LayoutTarget | null = null;
  let layoutDraggingTarget: LayoutTarget | null = null;
  let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

  let raidModeKind: "practice" | "campaign" | "skirmish" = "practice";
  let raidTargetCampaignId: number | null = null;
  let activeSkirmishStage: SkirmishStagePayload | null = null;
  let skirmishClaimResult: SkirmishClaimResultPayload | null = null;
  let selectedSkirmishCore = 0;
  let selectedSkirmishArchetype: SkirmishArchetype = "Auto";
  let skirmishSeedValue = Math.floor(Math.random() * 900000) + 100000;
  let cachedDailySkirmishKey = "";
  let cachedDailySkirmishStage: SkirmishStagePayload | null = null;
  let raidTrayCategory: RaidBrush["category"] = "unit";
  let raidBrush: RaidBrush = { category: "unit", kind: villageLimits.unlocked_units[0] ?? "Heretics" };
  let raidMarkers: RaidMarkers = { units: [], transcendents: [], totems: [] };
  let replay: RaidReplayPayload | null = null;
  let replayFrameIdx = 0;
  let playing = false;
  let timelineVisible = false;
  let battleLocked = false;
  let raidClaimed = false;
  let lastClaimResult: CampaignClaimResultPayload | null = null;
  let lastClaimCapped = false;
  let tutorial: TutorialController | null = null;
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
  let activePointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  const activeTouches = new Map<number, { x: number; y: number }>();
  let isPinching = false;
  let pinchEndedGuard = false;
  let pinchStartDist = 1;
  let pinchStartZoom = 1;
  let pinchStartOffsetX = 0;
  let pinchStartOffsetY = 0;
  let pinchStartMidX = 0;
  let pinchStartMidY = 0;

  function beginPinchBaseline(): void {
    const pts = [...activeTouches.values()];
    const p0 = pts[0];
    const p1 = pts[1];
    if (!p0 || !p1) {
      return;
    }
    isPinching = true;
    pinchEndedGuard = true;
    pinchStartDist = Math.max(10, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    pinchStartZoom = camera.zoom;
    pinchStartOffsetX = camera.offsetX;
    pinchStartOffsetY = camera.offsetY;
    pinchStartMidX = (p0.x + p1.x) / 2;
    pinchStartMidY = (p0.y + p1.y) / 2;
  }

  function resetTouchGestureState(): void {
    activeTouches.clear();
    isPinching = false;
    pinchEndedGuard = false;
  }

  function getLayoutSlotName(slotIndex: number): string {
    const slot = village.layout_slots?.[slotIndex];
    const trimmed = slot?.name?.trim() ?? "";
    if (trimmed.length > 0) {
      return trimmed;
    }
    return DEFAULT_LAYOUT_SLOT_NAMES[slotIndex] ?? `Slot ${slotIndex + 1}`;
  }

  async function enterFullscreenLandscape(): Promise<void> {
    unlockAudio();
    let entered = false;
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement) {
        if (typeof docEl.requestFullscreen === "function") {
          await docEl.requestFullscreen();
          entered = true;
        } else if (typeof docEl.webkitRequestFullscreen === "function") {
          await docEl.webkitRequestFullscreen();
          entered = true;
        }
      } else {
        entered = true;
      }
    } catch {
    }
    try {
      const orientation = screen.orientation as unknown as {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === "function") {
        await orientation.lock("landscape");
        entered = true;
      }
    } catch {
    }
    resizeCanvas(true);
    syncZoomButtons();
    if (!entered) {
      showToast("Rotate your device horizontally for landscape view.");
    }
  }

  function isNearGrid(pt: { x: number; y: number }): boolean {
    return pt.x >= -1 && pt.y >= -1 && pt.x <= catalog.grid_width + 1 && pt.y <= catalog.grid_height + 1;
  }

  function refreshCoreReports(): void {
    unitStatsReport = core.unitStats(village);
    villageLimits = core.villageLimits(village);
  }

  function unitHousingSpace(kind: string): number {
    const stat = unitStatsReport.units.find((u) => u.kind === kind);
    if (stat) {
      return stat.housing_space;
    }
    const catUnit = catalog.units.find((u) => u.kind === kind);
    if (catUnit && typeof catUnit.housing_space === "number") {
      return catUnit.housing_space;
    }
    return 1;
  }

  function usedArmyCapacity(): number {
    let total = 0;
    for (const u of raidMarkers.units) {
      total += unitHousingSpace(u.kind);
    }
    return total;
  }

  function trainedUnitCount(kind: string): number {
    const slot = village.army_comp?.units.find((s) => s.unit === kind);
    return slot ? slot.count : 0;
  }

  function deployedUnitCount(kind: string): number {
    let count = 0;
    for (const u of raidMarkers.units) {
      if (u.kind === kind) {
        count += 1;
      }
    }
    return count;
  }

  function remainingTrainedUnitCount(kind: string): number {
    return Math.max(0, trainedUnitCount(kind) - deployedUnitCount(kind));
  }

  function trainedTotemCount(kind: string): number {
    const slot = village.army_comp?.totems.find((s) => s.totem === kind);
    return slot ? slot.count : 0;
  }

  function deployedTotemCount(kind: string): number {
    let count = 0;
    for (const t of raidMarkers.totems) {
      if (t.kind === kind) {
        count += 1;
      }
    }
    return count;
  }

  function remainingTrainedTotemCount(kind: string): number {
    return Math.max(0, trainedTotemCount(kind) - deployedTotemCount(kind));
  }

  function hasTrainedTranscendent(kind: string): boolean {
    if (village.army_comp?.transcendent !== kind) {
      return false;
    }
    return raidMarkers.transcendents.length === 0;
  }

  function trainedArmyHousingTotal(): number {
    let total = 0;
    for (const slot of village.army_comp?.units ?? []) {
      total += unitHousingSpace(slot.unit) * slot.count;
    }
    return total;
  }

  function trainedTotemTotal(): number {
    let total = 0;
    for (const slot of village.army_comp?.totems ?? []) {
      total += slot.count;
    }
    return total;
  }

  function pickInitialRaidBrushForCategory(cat: RaidBrush["category"]): RaidBrush {
    if (cat === "unit") {
      const firstAvail = (village.army_comp?.units ?? []).find(
        (s) => s.count > 0 && remainingTrainedUnitCount(s.unit) > 0
      );
      const fallback = village.army_comp?.units[0]?.unit ?? villageLimits.unlocked_units[0] ?? "Heretics";
      return { category: "unit", kind: firstAvail?.unit ?? fallback };
    }
    if (cat === "transcendent") {
      const tKind = village.army_comp?.transcendent ?? villageLimits.unlocked_transcendents[0] ?? "Krypton";
      return { category: "transcendent", kind: tKind };
    }
    const firstTotem = (village.army_comp?.totems ?? []).find(
      (s) => s.count > 0 && remainingTrainedTotemCount(s.totem) > 0
    );
    const fallbackTotem = village.army_comp?.totems[0]?.totem ?? villageLimits.unlocked_totems[0] ?? "Power";
    return { category: "totem", kind: firstTotem?.totem ?? fallbackTotem };
  }

  function getDailySkirmishPreview(dailySeed: number, coreLevel: number): SkirmishStagePayload | null {
    const key = `${dailySeed}:${coreLevel}`;
    if (cachedDailySkirmishKey === key && cachedDailySkirmishStage) {
      return cachedDailySkirmishStage;
    }
    try {
      cachedDailySkirmishStage = core.generateSkirmish(dailySeed, coreLevel, "Auto");
      cachedDailySkirmishKey = key;
      return cachedDailySkirmishStage;
    } catch {
      return null;
    }
  }

  function updateSkirmishHudButtons(): void {
    const isSkirmish = mode === "raid" && raidModeKind === "skirmish" && activeSkirmishStage !== null;
    const hasDeployedAnything =
      raidMarkers.units.length > 0 || raidMarkers.transcendents.length > 0 || raidMarkers.totems.length > 0;
    if (btnNextSkirmish) {
      if (isSkirmish && activeSkirmishStage && !hasDeployedAnything && !battleLocked) {
        btnNextSkirmish.textContent = `NEXT BASE (${activeSkirmishStage.scout_cost_gold} Swarm Tokens)`;
        btnNextSkirmish.disabled = village.gold < activeSkirmishStage.scout_cost_gold;
        btnNextSkirmish.classList.remove("hidden");
      } else {
        btnNextSkirmish.classList.add("hidden");
      }
    }
    if (btnCopySkirmishSeed) {
      if (isSkirmish && activeSkirmishStage) {
        btnCopySkirmishSeed.textContent = "COPY SEED";
        btnCopySkirmishSeed.setAttribute(
          "aria-label",
          `Copy skirmish seed CORE${activeSkirmishStage.core_level}-${activeSkirmishStage.seed}`
        );
        btnCopySkirmishSeed.classList.remove("hidden");
      } else {
        btnCopySkirmishSeed.classList.add("hidden");
      }
    }
  }

  function syncAudioButtons(): void {
    const sfxMuted = sfx.isMuted();
    const bgmMuted = bgm.isMuted();
    const sfxPct = Math.round(sfx.getVolume() * 100);
    const bgmPct = Math.round(bgm.getVolume() * 100);
    const sfxLabel = sfxMuted ? "SFX OFF" : "SFX ON";
    if (btnToggleSfx) {
      btnToggleSfx.textContent = sfxLabel;
    }
    if (btnRaidSfx) {
      btnRaidSfx.textContent = sfxLabel;
    }
    const bgmLabel = bgmMuted ? "BGM OFF" : "BGM ON";
    if (btnToggleBgm) {
      btnToggleBgm.textContent = bgmLabel;
    }
    if (btnRaidBgm) {
      btnRaidBgm.textContent = bgmLabel;
    }
    if (mixerBgmToggle) {
      mixerBgmToggle.textContent = bgmMuted ? "OFF" : "ON";
      mixerBgmToggle.setAttribute("aria-pressed", bgmMuted ? "false" : "true");
      mixerBgmToggle.classList.toggle("is-muted", bgmMuted);
    }
    if (mixerBgmSlider) {
      mixerBgmSlider.value = String(bgmMuted ? 0 : bgmPct);
    }
    if (mixerBgmPct) {
      mixerBgmPct.textContent = `${bgmMuted ? 0 : bgmPct}%`;
    }
    if (mixerSfxToggle) {
      mixerSfxToggle.textContent = sfxMuted ? "OFF" : "ON";
      mixerSfxToggle.setAttribute("aria-pressed", sfxMuted ? "false" : "true");
      mixerSfxToggle.classList.toggle("is-muted", sfxMuted);
    }
    if (mixerSfxSlider) {
      mixerSfxSlider.value = String(sfxMuted ? 0 : sfxPct);
    }
    if (mixerSfxPct) {
      mixerSfxPct.textContent = `${sfxMuted ? 0 : sfxPct}%`;
    }
    const bothMuted = bgmMuted && sfxMuted;
    btnOpenAudio?.classList.toggle("is-muted", bothMuted);
    btnRaidAudio?.classList.toggle("is-muted", bothMuted);

    const settingsBgmSlider = document.getElementById("bgm-volume-slider") as HTMLInputElement | null;
    const settingsBgmLabel = document.getElementById("settings-bgm-label");
    if (settingsBgmSlider) {
      settingsBgmSlider.value = String(bgmMuted ? 0 : bgmPct);
    }
    if (settingsBgmLabel) {
      settingsBgmLabel.textContent = `Music Volume (BGM) (${bgmMuted ? 0 : bgmPct}%)`;
    }
    const settingsSfxSlider = document.getElementById("sfx-volume-slider") as HTMLInputElement | null;
    const settingsSfxLabel = document.getElementById("settings-sfx-label");
    if (settingsSfxSlider) {
      settingsSfxSlider.value = String(sfxMuted ? 0 : sfxPct);
    }
    if (settingsSfxLabel) {
      settingsSfxLabel.textContent = `Sound Effects Volume (SFX) (${sfxMuted ? 0 : sfxPct}%)`;
    }
  }

  function positionAudioMixer(): void {
    if (!audioMixerPopover || !audioMixerOpen) {
      return;
    }
    const trigger = mode === "raid" ? btnRaidAudio : btnOpenAudio;
    let topPx = 128;
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      if (rect.height > 0) {
        topPx = Math.round(rect.bottom + 8);
      }
    }
    const popH = audioMixerPopover.offsetHeight || 190;
    const maxTop = Math.max(12, window.innerHeight - popH - 12);
    audioMixerPopover.style.top = `${Math.max(12, Math.min(maxTop, topPx))}px`;
  }

  function setAudioMixerOpen(open: boolean, playAudio = false): void {
    if (audioMixerOpen === open) {
      return;
    }
    if (open) {
      setBuildersPopoverOpen(false, false);
    }
    audioMixerOpen = open;
    audioMixerPopover?.classList.toggle("hidden", !open);
    btnOpenAudio?.setAttribute("aria-expanded", open ? "true" : "false");
    btnRaidAudio?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      syncAudioButtons();
      positionAudioMixer();
    }
    if (playAudio) {
      sfx.play(open ? "panel_open" : "panel_close", 0.03);
    }
  }

  function positionBuildersPopover(): void {
    if (!buildersPopover || !buildersPopoverOpen) {
      return;
    }
    let topPx = 88;
    let leftPx = 16;
    if (btnOpenBuilders) {
      const rect = btnOpenBuilders.getBoundingClientRect();
      if (rect.height > 0) {
        topPx = Math.round(rect.bottom + 8);
        leftPx = Math.round(rect.left);
      }
    }
    const popW = buildersPopover.offsetWidth || 360;
    const popH = buildersPopover.offsetHeight || 280;
    const maxLeft = Math.max(12, window.innerWidth - popW - 12);
    const maxTop = Math.max(12, window.innerHeight - popH - 12);
    buildersPopover.style.left = `${Math.max(12, Math.min(maxLeft, leftPx))}px`;
    buildersPopover.style.top = `${Math.max(12, Math.min(maxTop, topPx))}px`;
  }

  function updateBuildersPopoverTimers(): void {
    if (!buildersPopoverOpen || !buildersActiveList) {
      return;
    }
    const timerEls = buildersActiveList.querySelectorAll<HTMLElement>("[data-builder-end-secs]");
    for (const el of timerEls) {
      const endSecs = Number(el.dataset.builderEndSecs ?? "0");
      const rem = Math.max(0, endSecs - nowSecs);
      el.textContent = `${formatDuration(rem)} left`;
    }
  }

  function renderBuildersPopover(): void {
    if (!buildersCapacitySummary || !buildersActiveList || !buildersQueueList) {
      return;
    }
    refreshCoreReports();
    const maxBuilders = Math.max(village.builder_count, villageLimits.max_builders ?? village.builder_count);
    const freeBuilders = Math.max(0, maxBuilders - village.upgrades.length);
    const coreBuilders = villageLimits.core_builders ?? maxBuilders;
    const workshopBuilders = villageLimits.workshop_builders ?? 0;
    const runeBuilders = villageLimits.rune_builders ?? 0;
    const totalRunes = villageLimits.total_runes ?? village.campaign_stars.reduce((acc, s) => acc + s, 0);
    const nextRuneAt = villageLimits.next_rune_builder_at ?? 0;

    const topRow = document.createElement("div");
    topRow.className = "flex items-center justify-between gap-2";
    const totalLabel = document.createElement("span");
    totalLabel.className = "font-crest text-xs font-bold text-[#f6efe4]";
    totalLabel.textContent = "Available Builders";
    const totalVal = document.createElement("span");
    totalVal.className =
      freeBuilders > 0
        ? "font-num text-sm font-extrabold text-[#7be6ed]"
        : "font-num text-sm font-extrabold text-[#f7d66b]";
    totalVal.textContent = `${freeBuilders} / ${maxBuilders} Free`;
    topRow.append(totalLabel, totalVal);

    const breakdown = document.createElement("div");
    breakdown.className = "font-num text-xs font-semibold text-[#e6dccb]";
    breakdown.textContent = `Core: ${coreBuilders} | Workshops: ${workshopBuilders} | Runes: ${runeBuilders}`;

    const milestone = document.createElement("div");
    milestone.className =
      nextRuneAt > 0
        ? "font-num text-[11px] font-bold text-[#f7d66b]"
        : "font-num text-[11px] font-bold text-[#7be6ed]";
    milestone.textContent =
      nextRuneAt > 0
        ? `Next Rune Builder at ${nextRuneAt} Runes (${totalRunes}/${nextRuneAt})`
        : `Max Rune Builders Unlocked! (${totalRunes} Runes)`;

    buildersCapacitySummary.replaceChildren(topRow, breakdown, milestone);

    if (buildersActiveCount) {
      buildersActiveCount.textContent = `${village.upgrades.length} / ${maxBuilders}`;
    }
    if (village.upgrades.length === 0) {
      const empty = document.createElement("div");
      empty.className = "clash-pill px-3 py-2 font-num text-xs text-[#bfb4a3]";
      empty.textContent = "All Builders are currently idle.";
      buildersActiveList.replaceChildren(empty);
    } else {
      const activeRows: HTMLElement[] = [];
      for (const up of village.upgrades) {
        const b = village.buildings.find((item) => item.id === up.building_id);
        const kindName = b ? buildingKindName(b.kind) : "Building";
        const row = document.createElement("div");
        row.className = "builder-item-row";

        const left = document.createElement("div");
        left.className = "flex items-center gap-2.5 min-w-0 flex-1";
        if (b) {
          const sp = resolveBuildingSprite(bundle, b.kind, Math.max(1, b.level));
          if (sp) {
            const img = document.createElement("img");
            img.src = `./${sp.entry.path}`;
            img.alt = labelFor(kindName);
            img.className = "pixelated w-8 h-8 object-contain shrink-0";
            left.append(img);
          }
        }
        const meta = document.createElement("div");
        meta.className = "min-w-0 flex-1";
        const nameEl = document.createElement("div");
        nameEl.className = "text-xs font-bold text-[#f6efe4] truncate";
        nameEl.textContent =
          b && b.level === 0
            ? `${labelFor(kindName)} (Constructing Lv 1)`
            : `${labelFor(kindName)} -> Lv ${up.target_level}`;
        const timerEl = document.createElement("div");
        timerEl.className = "font-num text-[11px] font-bold text-[#7be6ed]";
        const endSecs = up.started_at_secs + up.duration_secs;
        timerEl.dataset.builderEndSecs = String(endSecs);
        timerEl.textContent = `${formatDuration(Math.max(0, endSecs - nowSecs))} left`;
        meta.append(nameEl, timerEl);
        left.append(meta);

        const focusBtn = document.createElement("button");
        focusBtn.type = "button";
        focusBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs shrink-0";
        focusBtn.textContent = "FOCUS";
        focusBtn.addEventListener("click", () => {
          if (!b || !canvas) {
            return;
          }
          sfx.play("building_select", 0.05);
          selectedBuildRule = null;
          movingBuildingId = null;
          selectedBuildingId = b.id;
          camera = centerCameraOnTile(
            canvas,
            b.pos.x + b.footprint.w / 2,
            b.pos.y + b.footprint.h / 2,
            catalog.grid_width,
            catalog.grid_height,
            Math.max(camera.zoom, 1.35)
          );
          setBuildersPopoverOpen(false, false);
          renderVillageHud();
          updateCanvasCursor();
        });

        row.append(left, focusBtn);
        activeRows.push(row);
      }
      buildersActiveList.replaceChildren(...activeRows);
    }

    if (buildersQueueCount) {
      buildersQueueCount.textContent = `${village.queued_upgrades.length} / ${maxBuilders}`;
    }
    if (village.queued_upgrades.length === 0) {
      const empty = document.createElement("div");
      empty.className = "clash-pill px-3 py-2 font-num text-xs text-[#bfb4a3]";
      empty.textContent = "No upgrades queued. Select a building while all Builders are busy to queue it for free.";
      buildersQueueList.replaceChildren(empty);
    } else {
      const queueRows: HTMLElement[] = [];
      for (const q of village.queued_upgrades) {
        const b = village.buildings.find((item) => item.id === q.building_id);
        const kindName = b ? buildingKindName(b.kind) : "Building";
        const row = document.createElement("div");
        row.className = "builder-item-row is-queued";

        const left = document.createElement("div");
        left.className = "flex items-center gap-2.5 min-w-0 flex-1";
        if (b) {
          const sp = resolveBuildingSprite(bundle, b.kind, Math.max(1, b.level));
          if (sp) {
            const img = document.createElement("img");
            img.src = `./${sp.entry.path}`;
            img.alt = labelFor(kindName);
            img.className = "pixelated w-8 h-8 object-contain shrink-0";
            left.append(img);
          }
        }
        const meta = document.createElement("div");
        meta.className = "min-w-0 flex-1";
        const nameEl = document.createElement("div");
        nameEl.className = "text-xs font-bold text-[#f6efe4] truncate";
        nameEl.textContent = `${labelFor(kindName)} -> Lv ${q.target_level}`;
        const subEl = document.createElement("div");
        subEl.className = "font-num text-[11px] font-semibold text-[#d9b4fa]";
        subEl.textContent = `Duration ${formatDuration(q.duration_secs)} | 100% Refund on Cancel`;
        meta.append(nameEl, subEl);
        left.append(meta);

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "clash-btn clash-btn-crimson px-3 font-num text-xs shrink-0";
        cancelBtn.textContent = "CANCEL";
        cancelBtn.addEventListener("click", () => {
          try {
            village = core.cancelQueuedUpgrade(village, q.building_id);
            saveVillageLocal(village);
            sfx.play("ui_back", 0.04);
            showToast(`Cancelled queued ${labelFor(kindName)} Lv ${q.target_level} (100% refunded)`);
            renderVillageHud();
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Cancel queue failed", true);
          }
        });

        row.append(left, cancelBtn);
        queueRows.push(row);
      }
      buildersQueueList.replaceChildren(...queueRows);
    }

    positionBuildersPopover();
  }

  function setBuildersPopoverOpen(open: boolean, playAudio = false): void {
    if (buildersPopoverOpen === open) {
      return;
    }
    if (open) {
      setAudioMixerOpen(false, false);
      cancelWallChainDrag(true);
    }
    buildersPopoverOpen = open;
    buildersPopover?.classList.toggle("hidden", !open);
    btnOpenBuilders?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      renderBuildersPopover();
      positionBuildersPopover();
    }
    if (playAudio) {
      sfx.play(open ? "panel_open" : "panel_close", 0.03);
    }
  }

  function getWallBuildInfo(): WallBuildInfo | null {
    const rule = (catalog.building_rules ?? []).find((r) => r.kind === "Wall");
    if (!rule) {
      return null;
    }
    const ownedWalls = countOwnedBuildings(village, "Wall");
    const maxWalls = maxCountAtCore(rule, village.core_level);
    const remainingCap = Math.max(0, maxWalls - ownedWalls);
    const unitCostGold = rule.build_gold;
    const unitCostElixir = rule.build_elixir;
    const maxByGold = unitCostGold > 0 ? Math.floor(village.gold / unitCostGold) : remainingCap;
    const maxByElixir = unitCostElixir > 0 ? Math.floor(village.elixir / unitCostElixir) : remainingCap;
    const maxAffordable = Math.min(maxByGold, maxByElixir);
    const maxBySlots = Math.max(0, 256 - village.buildings.length);
    const maxBuildable =
      village.core_level < rule.unlock_core ? 0 : Math.min(remainingCap, maxAffordable, maxBySlots);
    return {
      rule,
      ownedWalls,
      maxWalls,
      remainingCap,
      unitCostGold,
      unitCostElixir,
      maxAffordable,
      maxBuildable,
    };
  }

  function computeWallExtendHandles(): WallExtendHandles | null {
    if (
      mode !== "base" ||
      activeModal !== null ||
      movingBuildingId !== null ||
      selectedBuildRule !== null ||
      selectedBuildingId === null ||
      wallChainDrag !== null
    ) {
      return null;
    }
    const b = village.buildings.find((item) => item.id === selectedBuildingId);
    if (!b || b.kind !== "Wall") {
      return null;
    }
    const info = getWallBuildInfo();
    if (!info || info.maxBuildable <= 0) {
      return null;
    }
    const dirs: WallExtendDir[] = [];
    for (const d of WALL_CARDINAL_DIRS) {
      const pos: GridPos = { x: b.pos.x + d.dx, y: b.pos.y + d.dy };
      if (canPlaceLocally(village, pos, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height, null)) {
        dirs.push({ dx: d.dx, dy: d.dy, tile: pos });
      }
    }
    if (dirs.length === 0) {
      return null;
    }
    const clampedHover =
      hoveredWallArrowIdx !== null && hoveredWallArrowIdx >= 0 && hoveredWallArrowIdx < dirs.length
        ? hoveredWallArrowIdx
        : null;
    return {
      anchorPos: { x: b.pos.x, y: b.pos.y },
      dirs,
      hoveredDirIdx: clampedHover,
    };
  }

  function computeWallChainFromAnchor(
    anchorPos: GridPos,
    dirDx: number,
    dirDy: number,
    targetTileFloat: { x: number; y: number },
    maxBuildable: number,
    unitCost: number
  ): WallChainGhost {
    const relX = targetTileFloat.x - (anchorPos.x + 0.5);
    const relY = targetTileFloat.y - (anchorPos.y + 0.5);
    const proj = relX * dirDx + relY * dirDy;
    const desiredLen = Math.max(1, Math.round(proj));
    const tiles: Array<{ pos: GridPos; valid: boolean }> = [];
    let validCount = 0;
    let blocked = false;
    for (let step = 1; step <= desiredLen; step += 1) {
      const pos: GridPos = { x: anchorPos.x + dirDx * step, y: anchorPos.y + dirDy * step };
      if (pos.x < 0 || pos.y < 0 || pos.x >= catalog.grid_width || pos.y >= catalog.grid_height) {
        break;
      }
      const canBuildTile =
        !blocked &&
        validCount < maxBuildable &&
        canPlaceLocally(village, pos, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height, null);
      if (canBuildTile) {
        tiles.push({ pos, valid: true });
        validCount += 1;
      } else {
        tiles.push({ pos, valid: false });
        blocked = true;
      }
    }
    return {
      tiles,
      totalCost: validCount * unitCost,
    };
  }

  function computeShopWallChain(
    startPos: GridPos,
    targetTileFloat: { x: number; y: number },
    maxBuildable: number,
    unitCost: number
  ): { dirDx: number; dirDy: number; ghost: WallChainGhost } {
    const relX = targetTileFloat.x - (startPos.x + 0.5);
    const relY = targetTileFloat.y - (startPos.y + 0.5);
    let dirDx = 0;
    let dirDy = 0;
    let steps = 0;
    if (Math.abs(relX) >= 0.5 || Math.abs(relY) >= 0.5) {
      if (Math.abs(relX) >= Math.abs(relY)) {
        dirDx = relX >= 0 ? 1 : -1;
        steps = Math.max(1, Math.round(Math.abs(relX)));
      } else {
        dirDy = relY >= 0 ? 1 : -1;
        steps = Math.max(1, Math.round(Math.abs(relY)));
      }
    }
    const tiles: Array<{ pos: GridPos; valid: boolean }> = [];
    let validCount = 0;
    let blocked = false;
    for (let step = 0; step <= steps; step += 1) {
      const pos: GridPos = { x: startPos.x + dirDx * step, y: startPos.y + dirDy * step };
      if (pos.x < 0 || pos.y < 0 || pos.x >= catalog.grid_width || pos.y >= catalog.grid_height) {
        break;
      }
      const canBuildTile =
        !blocked &&
        validCount < maxBuildable &&
        canPlaceLocally(village, pos, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height, null);
      if (canBuildTile) {
        tiles.push({ pos, valid: true });
        validCount += 1;
      } else {
        tiles.push({ pos, valid: false });
        blocked = true;
      }
    }
    return {
      dirDx,
      dirDy,
      ghost: {
        tiles,
        totalCost: validCount * unitCost,
      },
    };
  }

  function cancelWallChainDrag(releasePointer = false): void {
    if (wallChainDrag === null) {
      return;
    }
    wallChainDrag = null;
    hoveredWallArrowIdx = null;
    if (releasePointer) {
      if (activePointerId !== null && canvas && canvas.hasPointerCapture(activePointerId)) {
        canvas.releasePointerCapture(activePointerId);
      }
      activePointerId = null;
      isDragging = false;
      dragMoved = false;
    }
  }

  function commitWallChainDrag(drag: WallChainDragState): void {
    const info = getWallBuildInfo();
    if (!info) {
      renderVillageHud();
      updateCanvasCursor();
      return;
    }
    const validTiles = drag.ghost.tiles.filter((t) => t.valid);
    let builtCount = 0;
    let lastBuiltId: number | null = null;
    for (const entry of validTiles) {
      const candidate: PlacedBuildingPayload = {
        id: nextBuildingId(village),
        kind: "Wall",
        level: 1,
        pos: { x: entry.pos.x, y: entry.pos.y },
        footprint: { w: 1, h: 1 },
        orb_mode: "SingleRamping",
      };
      try {
        village = core.buildBuilding(nowSecs, village, 0, candidate);
        builtCount += 1;
        lastBuiltId = candidate.id;
      } catch {
        break;
      }
    }
    if (builtCount > 0) {
      saveVillageLocal(village);
      selectedBuildingId = lastBuiltId;
      if (drag.source === "shop") {
        const afterInfo = getWallBuildInfo();
        if (!afterInfo || afterInfo.maxBuildable <= 0) {
          selectedBuildRule = null;
        }
      }
      sfx.play("building_place", 0.04);
      const costStr = formatBuildCost(builtCount * info.unitCostGold, builtCount * info.unitCostElixir);
      showToast(`Built ${builtCount} Stone Wall${builtCount === 1 ? "" : "s"} (${costStr})`);
      renderVillageHud();
      updateCanvasCursor();
      tutorial?.onBuildingPlaced();
    } else {
      sfx.play("ui_error", 0.02);
      showToast("Cannot build Stone Wall here", true);
      renderVillageHud();
      updateCanvasCursor();
    }
  }

  function unlockAudio(): void {
    sfx.unlock();
    bgm.unlock();
  }

  function canSelectBuildingRule(rule: BuildingRuleSpecPayload): boolean {
    const owned = countOwnedBuildings(village, rule.kind);
    const maxAtCore = maxCountAtCore(rule, village.core_level);
    if (village.core_level < rule.unlock_core || maxAtCore <= 0 || owned >= maxAtCore) {
      return false;
    }
    const isWall = rule.build_secs === 0;
    const hasBuilder = isWall || freeBuilderId(village) !== null;
    const canAfford = village.gold >= rule.build_gold && village.elixir >= rule.build_elixir;
    return hasBuilder && canAfford;
  }

  function canUpgradeAnyBuilding(): boolean {
    const busyIds = new Set([
      ...village.upgrades.map((u) => u.building_id),
      ...village.queued_upgrades.map((q) => q.building_id),
    ]);
    const hasFreeBuilder = freeBuilderId(village) !== null;
    for (const b of village.buildings) {
      if (b.level === 0 || busyIds.has(b.id)) {
        continue;
      }
      const maxForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
      if (b.level >= maxForB) {
        continue;
      }
      const preview = core.buildingUpgradeCost(b.kind, b.level);
      const hasBuilder = preview.duration_secs === 0 || hasFreeBuilder;
      if (hasBuilder && village.gold >= preview.gold && village.elixir >= preview.elixir) {
        return true;
      }
    }
    return false;
  }

  function updateCanvasCursor(): void {
    if (!canvas) {
      return;
    }
    if (mode === "base" && wallChainDrag !== null) {
      canvas.style.cursor = "crosshair";
      return;
    }
    if ((mode === "layout" && layoutDraggingTarget !== null) || (isDragging && dragMoved)) {
      canvas.style.cursor = "grabbing";
      return;
    }
    const isAimingPlacement =
      (mode === "base" && (movingBuildingId !== null || selectedBuildRule !== null)) ||
      (mode === "layout" && (layoutMoving !== null || layoutStashBrush !== null)) ||
      mode === "raid";
    if (isAimingPlacement) {
      canvas.style.cursor = "crosshair";
      return;
    }
    const isHoveringTarget =
      mode === "base" && (hoveredWallArrowIdx !== null || hoveredBuildingId !== null);
    canvas.style.cursor = isHoveringTarget ? "pointer" : "grab";
  }

  function activeMapVillage(): VillageStatePayload {
    if (mode === "layout") {
      return {
        ...village,
        buildings: draftBuildings,
        traps: draftTraps,
      };
    }
    if (mode === "raid" && raidModeKind === "skirmish" && activeSkirmishStage) {
      return activeSkirmishStage.village;
    }
    if (mode === "raid" && raidTargetCampaignId !== null) {
      const stage = campaigns.find((c) => c.id === raidTargetCampaignId);
      if (stage) {
        return stage.village;
      }
    }
    return village;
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
    if (mode === "base" && wallChainDrag === null && hoverTileFloat) {
      const hoverNearGrid = isNearGrid(hoverTileFloat);
      if (movingBuildingId !== null) {
        const moving = village.buildings.find((b) => b.id === movingBuildingId);
        if (moving) {
          const snappedPos = centeredTileForFootprint(
            hoverTileFloat,
            moving.footprint,
            catalog.grid_width,
            catalog.grid_height
          );
          ghost = {
            entityType: "building",
            kind: moving.kind,
            level: moving.level,
            footprint: moving.footprint,
            pos: snappedPos,
            valid:
              hoverNearGrid &&
              canPlaceLocally(village, snappedPos, moving.footprint, catalog.grid_width, catalog.grid_height, moving.id),
          };
        }
      } else if (selectedBuildRule) {
        const snappedPos = centeredTileForFootprint(
          hoverTileFloat,
          selectedBuildRule.footprint,
          catalog.grid_width,
          catalog.grid_height
        );
        ghost = {
          entityType: "building",
          kind: selectedBuildRule.kind,
          level: 1,
          footprint: selectedBuildRule.footprint,
          pos: snappedPos,
          valid:
            hoverNearGrid &&
            canPlaceLocally(
              village,
              snappedPos,
              selectedBuildRule.footprint,
              catalog.grid_width,
              catalog.grid_height,
              null
            ),
        };
      }
    } else if (mode === "layout" && hoverTileFloat) {
      const hoverNearGrid = isNearGrid(hoverTileFloat);
      if (layoutMoving !== null) {
        if (layoutMoving.type === "building") {
          const moving = draftBuildings.find((b) => b.id === layoutMoving?.id);
          if (moving) {
            const snappedPos = centeredTileForFootprint(
              hoverTileFloat,
              moving.footprint,
              catalog.grid_width,
              catalog.grid_height
            );
            ghost = {
              entityType: "building",
              kind: moving.kind,
              level: moving.level,
              footprint: moving.footprint,
              pos: snappedPos,
              valid:
                hoverNearGrid &&
                canPlaceInLists(
                  draftBuildings,
                  draftTraps,
                  snappedPos,
                  moving.footprint,
                  catalog.grid_width,
                  catalog.grid_height,
                  moving.id,
                  null
                ),
            };
          }
        } else {
          const movingT = draftTraps.find((t) => t.id === layoutMoving?.id);
          if (movingT) {
            const fp: Footprint = { w: 1, h: 1 };
            const snappedPos = centeredTileForFootprint(
              hoverTileFloat,
              fp,
              catalog.grid_width,
              catalog.grid_height
            );
            ghost = {
              entityType: "trap",
              trapKind: movingT.kind,
              level: movingT.level,
              footprint: fp,
              pos: snappedPos,
              valid:
                hoverNearGrid &&
                canPlaceInLists(
                  draftBuildings,
                  draftTraps,
                  snappedPos,
                  fp,
                  catalog.grid_width,
                  catalog.grid_height,
                  null,
                  movingT.id
                ),
            };
          }
        }
      } else if (layoutStashBrush !== null) {
        const activeBrush = layoutStashBrush;
        if (activeBrush.type === "building") {
          const sample = stashedBuildings.find(
            (b) => buildingKindName(b.kind) === activeBrush.kindName && b.level === activeBrush.level
          );
          if (sample) {
            const snappedPos = centeredTileForFootprint(
              hoverTileFloat,
              sample.footprint,
              catalog.grid_width,
              catalog.grid_height
            );
            ghost = {
              entityType: "building",
              kind: sample.kind,
              level: sample.level,
              footprint: sample.footprint,
              pos: snappedPos,
              valid:
                hoverNearGrid &&
                canPlaceInLists(
                  draftBuildings,
                  draftTraps,
                  snappedPos,
                  sample.footprint,
                  catalog.grid_width,
                  catalog.grid_height,
                  null,
                  null
                ),
            };
          }
        } else {
          const sample = stashedTraps.find(
            (t) => t.kind === activeBrush.kind && t.level === activeBrush.level
          );
          if (sample) {
            const fp: Footprint = { w: 1, h: 1 };
            const snappedPos = centeredTileForFootprint(
              hoverTileFloat,
              fp,
              catalog.grid_width,
              catalog.grid_height
            );
            ghost = {
              entityType: "trap",
              trapKind: sample.kind,
              level: sample.level,
              footprint: fp,
              pos: snappedPos,
              valid:
                hoverNearGrid &&
                canPlaceInLists(
                  draftBuildings,
                  draftTraps,
                  snappedPos,
                  fp,
                  catalog.grid_width,
                  catalog.grid_height,
                  null,
                  null
                ),
            };
          }
        }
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
      selectedBuildingId:
        mode === "layout"
          ? layoutSelected?.type === "building"
            ? layoutSelected.id
            : null
          : selectedBuildingId,
      movingBuildingId:
        mode === "layout"
          ? layoutMoving?.type === "building"
            ? layoutMoving.id
            : null
          : movingBuildingId,
      hoveredBuildingId,
      selectedTrapId: mode === "layout" && layoutSelected?.type === "trap" ? layoutSelected.id : null,
      movingTrapId: mode === "layout" && layoutMoving?.type === "trap" ? layoutMoving.id : null,
      hoveredTrapId: mode === "layout" ? hoveredTrapId : null,
      hoverTile,
      placementGhost: ghost,
      wallExtendHandles: mode === "base" && wallChainDrag === null ? computeWallExtendHandles() : null,
      wallChainGhost: mode === "base" && wallChainDrag !== null ? wallChainDrag.ghost : null,
      raidMarkers,
      replayFrame: curFrame,
      nextReplayFrame: nextFrame,
      frameAlpha,
    });
  }

  function formatActiveTimersLine(): string {
    const parts: string[] = [];
    for (const up of village.upgrades) {
      const b = village.buildings.find((x) => x.id === up.building_id);
      const rem = Math.max(0, up.started_at_secs + up.duration_secs - nowSecs);
      if (b) {
        const name = labelFor(buildingKindName(b.kind));
        if (b.level === 0) {
          parts.push(`Building ${name}: ${formatDuration(rem)}`);
        } else {
          parts.push(`${name} Lv${up.target_level}: ${formatDuration(rem)}`);
        }
      }
    }
    if (village.active_research) {
      const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
      parts.push(`Awakening ${labelFor(village.active_research.unit)} Lv${village.active_research.target_level}: ${formatDuration(rem)}`);
    }
    return parts.join(" | ");
  }

  function updateResourceBar(
    pillEl: HTMLElement | null,
    textEl: HTMLElement | null,
    fillEl: HTMLElement | null,
    current: number,
    maxCap: number
  ): void {
    const safeMax = Math.max(1, maxCap);
    const ratio = current / safeMax;
    const isFull = current >= maxCap;
    const isNearFull = !isFull && ratio >= 0.9;
    if (textEl) {
      textEl.textContent = isFull ? `${current} / ${maxCap} FULL` : `${current} / ${maxCap}`;
    }
    if (pillEl) {
      pillEl.classList.toggle("full", isFull);
      pillEl.classList.toggle("near-full", isNearFull);
    }
    if (fillEl) {
      fillEl.style.width = `${Math.min(100, Math.max(0, Math.round(ratio * 100)))}%`;
      fillEl.classList.toggle("full", isFull);
      fillEl.classList.toggle("near-full", isNearFull);
    }
  }

  function renderVillageHud(): void {
    refreshCoreReports();
    const freeBuilders = Math.max(0, village.builder_count - village.upgrades.length);
    const totalMilestones = village.campaign_stars.reduce((acc, s) => acc + s, 0);
    const maxRunes = Math.max(1, campaigns.length) * 3;
    const queuedCount = village.queued_upgrades.length;

    if (hudCoreMeta) {
      hudCoreMeta.textContent = `Core Lv ${village.core_level}/${catalog.max_core_level} | Army ${trainedArmyHousingTotal()}/${villageLimits.army_capacity}`;
    }
    if (hudBuildersLabel) {
      hudBuildersLabel.textContent = `BUILDERS ${freeBuilders}/${village.builder_count}`;
    }
    if (hudBuildersQueueBadge) {
      if (queuedCount > 0) {
        hudBuildersQueueBadge.textContent = `+${queuedCount}Q`;
        hudBuildersQueueBadge.classList.remove("hidden");
      } else {
        hudBuildersQueueBadge.classList.add("hidden");
      }
    }
    updateResourceBar(hudGoldPill, hudGold, hudGoldFill, village.gold, villageLimits.max_gold);
    updateResourceBar(hudElixirPill, hudElixir, hudElixirFill, village.elixir, villageLimits.max_elixir);
    if (hudMilestonesTotal) {
      const span = document.createElement("span");
      span.textContent = `Runes ${totalMilestones}/${maxRunes}`;
      hudMilestonesTotal.replaceChildren(createMiniRuneIcon(totalMilestones > 0), span);
    }

    if (hudActiveTimers) {
      const line = formatActiveTimersLine();
      if (line.length > 0) {
        hudActiveTimers.textContent = line;
        hudActiveTimers.classList.remove("hidden");
      } else {
        hudActiveTimers.classList.add("hidden");
      }
    }

    renderPlacementBanner();
    renderContextDock();
    if (buildersPopoverOpen) {
      renderBuildersPopover();
    }
  }

  function renderPlacementBanner(): void {
    if (!placementBanner || !placementBannerText) {
      return;
    }
    if (mode !== "base") {
      placementBanner.classList.add("hidden");
      tutorial?.onStateChanged();
      return;
    }
    if (wallChainDrag !== null) {
      const validCount = wallChainDrag.ghost.tiles.filter((t) => t.valid).length;
      const wallInfo = getWallBuildInfo();
      const costText = wallInfo
        ? formatBuildCost(validCount * wallInfo.unitCostGold, validCount * wallInfo.unitCostElixir)
        : `${wallChainDrag.ghost.totalCost} Swarm Tokens`;
      placementBannerText.textContent =
        validCount > 0
          ? `Building ${validCount} Stone Wall${validCount === 1 ? "" : "s"} (${costText}) | Release to build`
          : "Blocked or cap reached | Drag to an open tile";
      btnCancelPlacement?.classList.add("hidden");
      placementBanner.classList.remove("hidden");
      return;
    }
    btnCancelPlacement?.classList.remove("hidden");
    if (movingBuildingId !== null) {
      const b = village.buildings.find((x) => x.id === movingBuildingId);
      if (b) {
        placementBannerText.textContent = `Moving ${labelFor(buildingKindName(b.kind))}: Click any valid grass tile to place`;
        placementBanner.classList.remove("hidden");
        tutorial?.onStateChanged();
        return;
      }
    }
    if (selectedBuildRule) {
      const name = labelFor(buildingKindName(selectedBuildRule.kind));
      const costText = formatBuildCost(selectedBuildRule.build_gold, selectedBuildRule.build_elixir);
      if (selectedBuildRule.kind === "Wall") {
        placementBannerText.textContent = `Placing ${name} (1x1) | ${costText} | Click or drag straight to build a wall row`;
      } else {
        const timeText = selectedBuildRule.build_secs === 0 ? "Instant" : formatDuration(selectedBuildRule.build_secs);
        placementBannerText.textContent = `Placing ${name} (${selectedBuildRule.footprint.w}x${selectedBuildRule.footprint.h}) | ${costText} | ${timeText}`;
      }
      placementBanner.classList.remove("hidden");
      tutorial?.onStateChanged();
      return;
    }
    placementBanner.classList.add("hidden");
    tutorial?.onStateChanged();
  }

  function renderContextDock(): void {
    if (!contextDock || !ctxTitle || !ctxSubtitle || !ctxActions || !ctxSprite) {
      return;
    }
    if (
      mode !== "base" ||
      movingBuildingId !== null ||
      selectedBuildRule !== null ||
      wallChainDrag !== null ||
      selectedBuildingId === null
    ) {
      contextDock.classList.add("hidden");
      tutorial?.onStateChanged();
      return;
    }
    const b = village.buildings.find((item) => item.id === selectedBuildingId);
    if (!b) {
      contextDock.classList.add("hidden");
      tutorial?.onStateChanged();
      return;
    }
    const kindName = buildingKindName(b.kind);
    const sp = resolveBuildingSprite(bundle, b.kind, b.level);
    if (sp) {
      ctxSprite.src = `./${sp.entry.path}`;
      ctxSprite.alt = labelFor(kindName);
    }
    const isConstructing = b.level === 0;
    ctxTitle.textContent = isConstructing ? `${labelFor(kindName)} (Constructing)` : `${labelFor(kindName)} (Lv ${b.level})`;

    const activeUp = village.upgrades.find((u) => u.building_id === b.id);
    const queuedOrder = village.queued_upgrades.find((q) => q.building_id === b.id);
    if (activeUp) {
      const rem = Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs);
      ctxSubtitle.textContent = isConstructing
        ? `Constructing Lv 1 (${formatDuration(rem)} left)`
        : `Upgrading to Lv ${activeUp.target_level} (${formatDuration(rem)} left)`;
    } else if (queuedOrder) {
      ctxSubtitle.textContent = `Queued for Lv ${queuedOrder.target_level} (Waiting for free Builder)`;
    } else if (b.kind === "Wall") {
      const wallInfo = getWallBuildInfo();
      if (wallInfo && wallInfo.maxBuildable > 0) {
        ctxSubtitle.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Drag golden arrows to extend (${wallInfo.remainingCap} left)`;
      } else {
        ctxSubtitle.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`;
      }
    } else {
      ctxSubtitle.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`;
    }

    const buttons: HTMLElement[] = [];

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "clash-btn clash-btn-stone px-3 font-num text-xs";
    infoBtn.textContent = "INFO";
    infoBtn.addEventListener("click", () => {
      sfx.play("panel_open", 0.03);
      openModal("building_info");
    });
    buttons.push(infoBtn);

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs";
    moveBtn.textContent = "MOVE";
    moveBtn.addEventListener("click", () => {
      sfx.play("ui_click", 0.04);
      movingBuildingId = b.id;
      hoveredBuildingId = null;
      hoveredWallArrowIdx = null;
      renderPlacementBanner();
      renderContextDock();
      updateCanvasCursor();
    });
    buttons.push(moveBtn);

    if (queuedOrder) {
      const cancelQueueBtn = document.createElement("button");
      cancelQueueBtn.type = "button";
      cancelQueueBtn.className = "clash-btn clash-btn-crimson px-3 font-num text-xs";
      cancelQueueBtn.textContent = "CANCEL QUEUE (100% REFUND)";
      cancelQueueBtn.addEventListener("click", () => {
        try {
          village = core.cancelQueuedUpgrade(village, b.id);
          saveVillageLocal(village);
          sfx.play("ui_back", 0.04);
          showToast(`Cancelled queued ${labelFor(kindName)} Lv ${queuedOrder.target_level} (100% refunded)`);
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Cancel queue failed", true);
        }
      });
      buttons.push(cancelQueueBtn);
    } else if (!activeUp && !isConstructing) {
      const maxForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
      const preview = core.buildingUpgradeCost(b.kind, b.level);
      const isInstant = preview.duration_secs === 0;
      const hasBuilder = isInstant || freeBuilderId(village) !== null;
      const canAfford = village.gold >= preview.gold && village.elixir >= preview.elixir;
      const costStr = formatBuildCost(preview.gold, preview.elixir);

      if (!isInstant && b.level < maxForB && !hasBuilder) {
        if (village.queued_upgrades.length < village.builder_count) {
          const queueBtn = document.createElement("button");
          queueBtn.type = "button";
          queueBtn.disabled = !canAfford;
          queueBtn.className = "clash-btn clash-btn-arcane px-3 font-num text-xs";
          queueBtn.textContent = `QUEUE LV ${b.level + 1} (${costStr}, ${formatDuration(preview.duration_secs)})`;
          queueBtn.addEventListener("click", () => {
            try {
              village = core.queueUpgrade(village, b.id);
              saveVillageLocal(village);
              sfx.play("ui_confirm", 0.04);
              showToast(`Queued ${labelFor(kindName)} Lv ${b.level + 1} (starts when a Builder finishes)`);
              renderVillageHud();
            } catch (err) {
              sfx.play("ui_error", 0.02);
              showToast(err instanceof Error ? err.message : "Queue upgrade rejected", true);
            }
          });
          buttons.push(queueBtn);
        } else {
          const fullBtn = document.createElement("button");
          fullBtn.type = "button";
          fullBtn.disabled = true;
          fullBtn.className = "clash-btn clash-btn-stone px-3 font-num text-xs";
          fullBtn.textContent = "QUEUE FULL";
          buttons.push(fullBtn);
        }
      } else {
        const canUp = b.level < maxForB && hasBuilder && canAfford;
        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.disabled = !canUp;
        if (canUp) {
          upBtn.dataset.tutorialUpgradeBtn = "true";
        }
        upBtn.className = "clash-btn clash-btn-emerald px-3 font-num text-xs";
        upBtn.textContent =
          b.level >= maxForB
            ? b.level >= catalog.max_core_level
              ? "MAX LV 7"
              : "UPG CORE FIRST"
            : isInstant
              ? `UPGRADE LV ${b.level + 1} (${costStr}, Instant)`
              : `UPGRADE (${costStr}, ${formatDuration(preview.duration_secs)})`;
        upBtn.addEventListener("click", () => {
          const bId = isInstant ? 0 : freeBuilderId(village);
          if (bId === null) {
            sfx.play("ui_error", 0.02);
            showToast("No free builders available", true);
            return;
          }
          const targetLv = b.level + 1;
          try {
            village = core.startUpgradeAuto(nowSecs, village, bId, b.id);
            saveVillageLocal(village);
            if (isInstant) {
              sfx.play("upgrade_done", 0.03);
              showToast(`Upgraded ${labelFor(kindName)} to Lv ${targetLv}!`);
            } else {
              sfx.play("upgrade_start", 0.04);
              showToast(`Upgrading ${labelFor(kindName)} to Lv ${targetLv}`);
            }
            renderVillageHud();
            tutorial?.onUpgradeAction();
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Upgrade rejected", true);
          }
        });
        buttons.push(upBtn);
      }
    }

    if (!isConstructing) {
      if (b.kind === "Core") {
        const tiersBtn = document.createElement("button");
        tiersBtn.type = "button";
        tiersBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs";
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
          labBtn.className = "clash-btn clash-btn-arcane px-3.5 font-num text-xs";
          labBtn.textContent = "AWAKEN UNITS";
          labBtn.addEventListener("click", () => {
            sfx.play("panel_open", 0.03);
            openModal("awakening");
          });
          buttons.push(labBtn);
        } else if (ok === "Hub" || ok === "TrainingCenter") {
          const armyBtn = document.createElement("button");
          armyBtn.type = "button";
          armyBtn.className = "clash-btn clash-btn-gold px-3.5 font-num text-xs";
          armyBtn.textContent = "MY ARMY";
          armyBtn.addEventListener("click", () => {
            sfx.play("panel_open", 0.03);
            armyModalTab = "army";
            openModal("army");
          });
          buttons.push(armyBtn);
        } else if (ok === "TranscendentShrine") {
          const shrineBtn = document.createElement("button");
          shrineBtn.type = "button";
          shrineBtn.className = "clash-btn clash-btn-arcane px-3.5 font-num text-xs";
          shrineBtn.textContent = "MY ARMY (SHRINE)";
          shrineBtn.addEventListener("click", () => {
            sfx.play("panel_open", 0.03);
            armyModalTab = "army";
            openModal("army");
          });
          buttons.push(shrineBtn);
        } else if (ok === "TotemForge") {
          const forgeBtn = document.createElement("button");
          forgeBtn.type = "button";
          forgeBtn.className = "clash-btn clash-btn-arcane px-3.5 font-num text-xs";
          forgeBtn.textContent = "MY ARMY (TOTEMS)";
          forgeBtn.addEventListener("click", () => {
            sfx.play("panel_open", 0.03);
            armyModalTab = "army";
            openModal("army");
          });
          buttons.push(forgeBtn);
        } else if (ok === "BuildersWorkshop") {
          const buildersBtn = document.createElement("button");
          buildersBtn.type = "button";
          buildersBtn.dataset.buildersTrigger = "true";
          buildersBtn.className = "clash-btn clash-btn-gold px-3.5 font-num text-xs";
          buildersBtn.textContent = "BUILDERS";
          buildersBtn.addEventListener("click", () => {
            setBuildersPopoverOpen(!buildersPopoverOpen, true);
          });
          buttons.push(buildersBtn);
        }
      } else if (typeof b.kind === "object" && "Defense" in b.kind && b.kind.Defense.kind === "WrathfulOrb") {
        const orbBtn = document.createElement("button");
        orbBtn.type = "button";
        orbBtn.className = "clash-btn clash-btn-arcane px-3 font-num text-xs";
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
    }

    ctxActions.replaceChildren(...buttons);
    contextDock.classList.remove("hidden");
    tutorial?.onStateChanged();
  }

  function closeModal(playAudio = true): void {
    if (activeModal === null) {
      return;
    }
    activeModal = null;
    modalPanel?.classList.remove("modal-wide");
    modalBackdrop?.classList.add("hidden");
    if (playAudio) {
      sfx.play("panel_close", 0.03);
    }
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
    tutorial?.onStateChanged();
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
    setAudioMixerOpen(false, false);
    setBuildersPopoverOpen(false, false);
    cancelWallChainDrag(true);
    lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeModal = kind;
    modalPanel?.classList.toggle("modal-wide", kind === "army");
    renderActiveModal();
    modalBackdrop?.classList.remove("hidden");
    const closeBtn = document.getElementById("btn-close-modal");
    if (closeBtn instanceof HTMLElement) {
      closeBtn.focus();
    }
    tutorial?.onStateChanged();
  }

  function renderActiveModal(): void {
    if (!modalBody || activeModal === null) {
      return;
    }
    modalPanel?.classList.toggle("modal-wide", activeModal === "army");
    refreshCoreReports();
    const nodes: HTMLElement[] = [];

    if (activeModal === "shop") {
      const freeBuilders = Math.max(0, village.builder_count - village.upgrades.length);
      setModalHeader(
        "Village Shop",
        `Core Lv ${village.core_level} | Free Builders ${freeBuilders}/${village.builder_count} | Walls build instantly`,
        resolveBuildingSprite(bundle, "Core", village.core_level)?.key ?? "building.core"
      );

      const groups: ShopCategory[] = ["Storage", "Defenses", "Offense", "Walls"];
      const rules = catalog.building_rules ?? [];
      let taggedFallbackShopCard = false;

      for (const grp of groups) {
        const grpRules = rules.filter((r) => categoryForBuildingKind(r.kind) === grp);
        if (grpRules.length === 0) {
          continue;
        }
        const heading = document.createElement("div");
        heading.className = "font-crest text-xs font-bold text-[#f7d66b] pt-1 tracking-wider";
        heading.textContent = grp;
        nodes.push(heading);

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-1 sm:grid-cols-2 gap-2.5";

        for (const rule of grpRules) {
          const kindName = buildingKindName(rule.kind);
          const owned = countOwnedBuildings(village, rule.kind);
          const maxAtCore = maxCountAtCore(rule, village.core_level);
          const isLocked = village.core_level < rule.unlock_core || maxAtCore <= 0;
          const isMaxed = !isLocked && owned >= maxAtCore;
          const isWall = rule.build_secs === 0;
          const hasBuilder = isWall || freeBuilderId(village) !== null;
          const canAfford = village.gold >= rule.build_gold && village.elixir >= rule.build_elixir;
          const selectable = !isLocked && !isMaxed && hasBuilder && canAfford;

          const btn = document.createElement("button");
          btn.type = "button";
          btn.disabled = !selectable;
          if (selectable) {
            if (kindName === "TokenVault") {
              btn.dataset.tutorialShopTarget = "TokenVault";
            } else if (!taggedFallbackShopCard) {
              btn.dataset.tutorialShopTarget = "any";
              taggedFallbackShopCard = true;
            }
          }
          btn.className = selectable
            ? "shop-card clash-pill p-2.5 flex items-center gap-3 text-left hover:border-[#f7d66b] cursor-pointer"
            : "shop-card clash-pill p-2.5 flex items-center gap-3 text-left";

          const sp = resolveBuildingSprite(bundle, rule.kind, 1);
          if (sp) {
            const img = document.createElement("img");
            img.src = `./${sp.entry.path}`;
            img.alt = labelFor(kindName);
            img.className = "pixelated w-11 h-11 object-contain shrink-0";
            btn.append(img);
          }

          const info = document.createElement("div");
          info.className = "min-w-0 flex-1 space-y-0.5";

          const topLine = document.createElement("div");
          topLine.className = "flex items-center justify-between gap-1.5";
          const nm = document.createElement("div");
          nm.className = "text-sm font-bold text-[#f6efe4] truncate";
          nm.textContent = labelFor(kindName);

          const countBadge = document.createElement("span");
          countBadge.className = isLocked
            ? "font-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#2a221b] border border-[#8a6c3a] text-[#f7d66b] shrink-0"
            : isMaxed
              ? "font-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#24201c] border border-[#594b3b] text-[#bfb4a3] shrink-0"
              : "font-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#142529] border border-[#3e7d87] text-[#7be6ed] shrink-0";
          countBadge.textContent = isLocked
            ? `Core ${rule.unlock_core}`
            : isMaxed
              ? `Max ${owned}/${maxAtCore}`
              : `${owned}/${maxAtCore}`;
          topLine.append(nm, countBadge);

          const costLine = document.createElement("div");
          costLine.className = "font-num text-xs font-bold flex flex-wrap items-center gap-2";
          const costSpan = document.createElement("span");
          costSpan.className =
            rule.build_gold > 0 && rule.build_elixir === 0
              ? "text-[#f7d66b]"
              : rule.build_elixir > 0 && rule.build_gold === 0
                ? "text-[#d97bf7]"
                : "text-[#fff2c2]";
          costSpan.textContent = formatBuildCost(rule.build_gold, rule.build_elixir);

          const timeSpan = document.createElement("span");
          timeSpan.className = "text-[#7be6ed]";
          timeSpan.textContent = isWall ? "Instant" : formatDuration(rule.build_secs);

          const fpSpan = document.createElement("span");
          fpSpan.className = "text-[#bfb4a3] font-semibold";
          fpSpan.textContent = `${rule.footprint.w}x${rule.footprint.h}`;
          costLine.append(costSpan, timeSpan, fpSpan);

          info.append(topLine, costLine);

          if (typeof rule.kind === "object" && "Storage" in rule.kind) {
            const storageKind = rule.kind.Storage.kind;
            const capBonus = storageCapacityForLevel(1, catalog, storageKind);
            const bonusLine = document.createElement("div");
            bonusLine.className =
              storageKind === "TokenVault"
                ? "font-num text-[11px] font-bold text-[#f7d66b]"
                : "font-num text-[11px] font-bold text-[#d97bf7]";
            bonusLine.textContent =
              storageKind === "TokenVault"
                ? `+${capBonus.toLocaleString()} Swarm Tokens Storage`
                : `+${capBonus.toLocaleString()} Swarm Essence Storage`;
            info.append(bonusLine);
          } else if (
            typeof rule.kind === "object" &&
            "Offense" in rule.kind &&
            rule.kind.Offense.kind === "BuildersWorkshop"
          ) {
            const bonusLine = document.createElement("div");
            bonusLine.className = "font-num text-[11px] font-bold text-[#7be6ed]";
            bonusLine.textContent = "+1 Active Builder (+1 Free Upgrade Queue Slot)";
            info.append(bonusLine);
          }

          if (isLocked || isMaxed || !canAfford || !hasBuilder) {
            const statusLine = document.createElement("div");
            statusLine.className = "font-num text-[11px] font-bold text-[#fca5a5]";
            if (isLocked) {
              statusLine.className = "font-num text-[11px] font-bold text-[#f7d66b]";
              statusLine.textContent = `Unlocks at Core ${rule.unlock_core}`;
            } else if (isMaxed) {
              statusLine.className = "font-num text-[11px] font-bold text-[#bfb4a3]";
              statusLine.textContent = "Max Built at current Core";
            } else if (!canAfford) {
              statusLine.textContent =
                village.gold < rule.build_gold ? "Not enough Swarm Tokens" : "Not enough Swarm Essence";
            } else {
              statusLine.textContent = "No free Builder";
            }
            info.append(statusLine);
          }

          btn.append(info);
          if (selectable) {
            btn.addEventListener("click", () => {
              sfx.play("ui_click", 0.04);
              movingBuildingId = null;
              selectedBuildingId = null;
              selectedBuildRule = rule;
              hoveredBuildingId = null;
              closeModal(false);
              renderVillageHud();
              updateCanvasCursor();
            });
          }
          grid.append(btn);
        }
        nodes.push(grid);
      }
    } else if (activeModal === "army") {
      const trainedCap = trainedArmyHousingTotal();
      setModalHeader(
        "My Army Camp",
        `Trained ${trainedCap}/${villageLimits.army_capacity} Cap | Totems ${trainedTotemTotal()}/${villageLimits.totem_capacity} | TC Lv ${villageLimits.training_center_level}`,
        "offense.training_center"
      );
      const armyCtx: ArmyModalRenderContext = {
        village,
        catalog,
        limits: villageLimits,
        unitStats: unitStatsReport,
        bundle,
        sfx,
        activeTab: armyModalTab,
        onTabChange: (tab) => {
          armyModalTab = tab;
          renderActiveModal();
        },
        onSaveComp: (comp: ArmyCompositionPayload, switchToArmyTab = false): boolean => {
          try {
            village = core.setArmyComp(village, comp);
            saveVillageLocal(village);
            if (switchToArmyTab) {
              armyModalTab = "army";
              sfx.play("ui_confirm", 0.04);
              showToast("Loaded army recipe");
            }
            renderVillageHud();
            renderActiveModal();
            return true;
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Failed to update army composition", true);
            return false;
          }
        },
        onSaveRecipe: (slotIndex, name, comp) => {
          try {
            const actualSlot = Math.min(slotIndex, village.saved_recipes.length);
            const cleanName = name.trim().length > 0 ? name.trim() : `Recipe ${actualSlot + 1}`;
            village = core.saveArmyRecipe(village, actualSlot, cleanName, comp);
            saveVillageLocal(village);
            sfx.play("ui_confirm", 0.04);
            showToast(`Saved recipe "${cleanName}" to Slot ${actualSlot + 1}`);
            renderVillageHud();
            renderActiveModal();
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Failed to save army recipe", true);
          }
        },
        onDeleteRecipe: (slotIndex) => {
          try {
            village = core.deleteArmyRecipe(village, slotIndex);
            saveVillageLocal(village);
            sfx.play("ui_back", 0.04);
            showToast(`Deleted recipe in Slot ${slotIndex + 1}`);
            renderVillageHud();
            renderActiveModal();
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Failed to delete army recipe", true);
          }
        },
        onBenchAdd: (unitKind) => {
          const buffs = unitStatsReport.bench_buffs;
          if (village.bench.length >= buffs.max_slots) {
            sfx.play("ui_error", 0.02);
            showToast(`Bench full (${buffs.max_slots} max slots at Core Lv ${village.core_level})`, true);
            return;
          }
          if (!villageLimits.unlocked_units.includes(unitKind)) {
            sfx.play("ui_error", 0.02);
            showToast(`${labelFor(unitKind)} is not unlocked yet`, true);
            return;
          }
          village.bench.push({
            unit: unitKind,
            level: unitLevelFromVillage(village.unit_levels, unitKind),
            count: 6,
          });
          saveVillageLocal(village);
          sfx.play("ui_confirm", 0.04);
          renderVillageHud();
          renderActiveModal();
        },
        onBenchRemove: (index) => {
          if (index < 0 || index >= village.bench.length) {
            return;
          }
          village.bench.splice(index, 1);
          saveVillageLocal(village);
          sfx.play("ui_back", 0.04);
          renderVillageHud();
          renderActiveModal();
        },
        onOpenBattle: () => {
          sfx.play("ui_confirm", 0.04);
          openModal("attack");
        },
        showToast,
      };
      nodes.push(...renderArmyCampModal(armyCtx));
    } else if (activeModal === "attack") {
      setModalHeader(
        attackModalTab === "skirmish" ? "Endless Skirmish" : "Campaigns & Practice",
        attackModalTab === "skirmish"
          ? "Scout infinite procedural fortresses by seed, archetype, and Core level"
          : "Ignite all 3 Ancient Runes per fortress: Valor (50%), Core Shatter, Ascension (100%)",
        "defense.ballista"
      );

      const tabBar = document.createElement("div");
      tabBar.className = "skirmish-tab-bar flex flex-wrap items-center gap-2";

      const campaignsTabBtn = document.createElement("button");
      campaignsTabBtn.type = "button";
      campaignsTabBtn.className =
        attackModalTab === "campaigns"
          ? "clash-btn clash-btn-gold px-4 font-num text-xs flex-1"
          : "clash-btn clash-btn-stone px-4 font-num text-xs flex-1";
      campaignsTabBtn.textContent = `CAMPAIGNS (${campaigns.length})`;
      campaignsTabBtn.addEventListener("click", () => {
        if (attackModalTab === "campaigns") {
          return;
        }
        sfx.play("ui_click", 0.04);
        attackModalTab = "campaigns";
        renderActiveModal();
      });

      const skirmishTabBtn = document.createElement("button");
      skirmishTabBtn.type = "button";
      skirmishTabBtn.className =
        attackModalTab === "skirmish"
          ? "clash-btn clash-btn-gold px-4 font-num text-xs flex-1"
          : "clash-btn clash-btn-stone px-4 font-num text-xs flex-1";
      skirmishTabBtn.textContent = "ENDLESS SKIRMISH";
      skirmishTabBtn.addEventListener("click", () => {
        if (attackModalTab === "skirmish") {
          return;
        }
        sfx.play("ui_click", 0.04);
        attackModalTab = "skirmish";
        renderActiveModal();
      });

      tabBar.append(campaignsTabBtn, skirmishTabBtn);
      nodes.push(tabBar);

      if (attackModalTab === "campaigns") {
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
        pBtn.className = "clash-btn clash-btn-gold px-4 font-num text-xs";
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

          const runeGroup = document.createElement("div");
          runeGroup.className = "flex items-center gap-2";
          runeGroup.append(createCampaignRuneTablet(earned));
          const cntPill = document.createElement("span");
          cntPill.className =
            earned >= 3
              ? "font-num text-xs font-extrabold text-[#7be6ed]"
              : "font-num text-xs font-bold text-[#bfb4a3]";
          cntPill.textContent = earned >= 3 ? "Ascended" : `${earned}/3`;
          runeGroup.append(cntPill);
          top.append(title, runeGroup);

          const hint = document.createElement("p");
          hint.className = "text-xs text-[#d6ccb9]";
          hint.textContent = st.strategy_hint;

          const bot = document.createElement("div");
          bot.className = "flex flex-wrap items-center justify-between gap-2 pt-1";
          const loot = document.createElement("span");
          loot.className = "font-num text-xs font-bold text-[#fff2c2]";
          loot.textContent = `Loot: ${st.reward_gold} Swarm Tokens / ${st.reward_elixir} Swarm Essence`;

          const attackBtn = document.createElement("button");
          attackBtn.type = "button";
          if (st.id === 1) {
            attackBtn.dataset.tutorialStage = "1";
          }
          attackBtn.className = "clash-btn clash-btn-crimson px-4 font-num text-xs";
          attackBtn.textContent = "ATTACK STAGE";
          attackBtn.addEventListener("click", () => {
            sfx.play("ui_confirm", 0.04);
            enterRaidMode(st.id);
          });
          bot.append(loot, attackBtn);

          card.append(top, hint, bot);
          nodes.push(card);
        }
      } else {
        const dailySeed = getDailySkirmishSeed();
        const dailyCore = village.core_level;
        const dailyStage = getDailySkirmishPreview(dailySeed, dailyCore);

        const dailyCard = document.createElement("div");
        dailyCard.className = "clash-pill p-4 space-y-2.5 border-[#f7d66b]/70";

        const dailyTop = document.createElement("div");
        dailyTop.className = "flex flex-wrap items-center justify-between gap-2";
        const dailyHeading = document.createElement("div");
        dailyHeading.className = "font-crest text-sm font-bold text-[#f7d66b]";
        dailyHeading.textContent = "Daily Seeded Fortress";
        const dailyBadge = document.createElement("span");
        dailyBadge.className =
          "font-num text-xs font-extrabold px-2.5 py-1 rounded bg-[#2a221b] border border-[#b88933] text-[#fff2c2]";
        dailyBadge.textContent = `DAILY CORE ${dailyCore}-${dailySeed}`;
        dailyTop.append(dailyHeading, dailyBadge);

        const dailyNameEl = document.createElement("div");
        dailyNameEl.className = "font-crest text-xs font-bold text-[#7be6ed]";
        dailyNameEl.textContent = dailyStage
          ? `${dailyStage.name} | Archetype: ${labelForArchetype(dailyStage.archetype)}`
          : `Deterministic UTC Fortress (Core ${dailyCore})`;

        const dailyHintEl = document.createElement("div");
        dailyHintEl.className = "text-xs text-[#d6ccb9]";
        dailyHintEl.textContent = dailyStage
          ? dailyStage.strategy_hint
          : "Every player receives the exact same UTC daily stronghold layout.";

        const dailyBot = document.createElement("div");
        dailyBot.className = "flex flex-wrap items-center justify-between gap-2 pt-1";
        const dailyLoot = document.createElement("div");
        dailyLoot.className = "font-num text-xs font-bold text-[#fff2c2]";
        dailyLoot.textContent = dailyStage
          ? `Max Loot: ${dailyStage.reward_gold.toLocaleString()} Swarm Tokens / ${dailyStage.reward_elixir.toLocaleString()} Swarm Essence`
          : `Core ${dailyCore} Skirmish Rewards`;

        const dailyBtn = document.createElement("button");
        dailyBtn.type = "button";
        dailyBtn.className = "clash-btn clash-btn-gold px-4 font-num text-xs";
        dailyBtn.textContent = "SCOUT DAILY FORTRESS";
        dailyBtn.addEventListener("click", () => {
          try {
            const stage = dailyStage ?? core.generateSkirmish(dailySeed, dailyCore, "Auto");
            sfx.play("ui_confirm", 0.04);
            enterSkirmishMode(stage);
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Failed to generate daily fortress", true);
          }
        });
        dailyBot.append(dailyLoot, dailyBtn);
        dailyCard.append(dailyTop, dailyNameEl, dailyHintEl, dailyBot);
        nodes.push(dailyCard);

        const customCard = document.createElement("div");
        customCard.className = "clash-pill p-4 space-y-3 border-[#7be6ed]/50";

        const customTitle = document.createElement("div");
        customTitle.className = "font-crest text-sm font-bold text-[#7be6ed]";
        customTitle.textContent = "Custom Random-Seed Skirmish";
        const customSub = document.createElement("div");
        customSub.className = "text-xs text-[#bfb4a3]";
        customSub.textContent =
          "Pick a target Core tier, defense archetype, and numeric seed, or paste a shareable code like CORE5-849201.";

        const formGrid = document.createElement("div");
        formGrid.className = "grid grid-cols-1 sm:grid-cols-2 gap-3";

        const coreField = document.createElement("div");
        coreField.className = "space-y-1";
        const coreLabel = document.createElement("label");
        coreLabel.htmlFor = "skirmish-core-select";
        coreLabel.className = "block font-num text-xs font-bold text-[#e6dccb]";
        coreLabel.textContent = "Target Core Level";
        const coreSelect = document.createElement("select");
        coreSelect.id = "skirmish-core-select";
        coreSelect.className =
          "w-full min-h-[44px] bg-[#14110e] border-2 border-[#594b3b] rounded-lg px-3 font-num text-sm text-[#f6efe4]";
        const matchOpt = document.createElement("option");
        matchOpt.value = "0";
        matchOpt.textContent = `Match My Core (Core ${village.core_level})`;
        coreSelect.append(matchOpt);
        for (let lv = 1; lv <= 7; lv += 1) {
          const opt = document.createElement("option");
          opt.value = String(lv);
          opt.textContent = `Core ${lv}`;
          coreSelect.append(opt);
        }
        coreSelect.value = String(selectedSkirmishCore);
        coreField.append(coreLabel, coreSelect);

        const archField = document.createElement("div");
        archField.className = "space-y-1";
        const archLabel = document.createElement("label");
        archLabel.htmlFor = "skirmish-archetype-select";
        archLabel.className = "block font-num text-xs font-bold text-[#e6dccb]";
        archLabel.textContent = "Fortress Archetype";
        const archSelect = document.createElement("select");
        archSelect.id = "skirmish-archetype-select";
        archSelect.className =
          "w-full min-h-[44px] bg-[#14110e] border-2 border-[#594b3b] rounded-lg px-3 font-num text-sm text-[#f6efe4]";
        for (const optDef of SKIRMISH_ARCHETYPE_OPTIONS) {
          const opt = document.createElement("option");
          opt.value = optDef.value;
          opt.textContent = optDef.label;
          archSelect.append(opt);
        }
        archSelect.value = selectedSkirmishArchetype;
        archField.append(archLabel, archSelect);

        formGrid.append(coreField, archField);

        const seedField = document.createElement("div");
        seedField.className = "space-y-1";
        const seedLabel = document.createElement("label");
        seedLabel.htmlFor = "skirmish-seed-input";
        seedLabel.className = "block font-num text-xs font-bold text-[#e6dccb]";
        seedLabel.textContent = "Fortress Seed";
        const seedRow = document.createElement("div");
        seedRow.className = "flex flex-wrap items-center gap-2";
        const customSeedInput = document.createElement("input");
        customSeedInput.id = "skirmish-seed-input";
        customSeedInput.type = "number";
        customSeedInput.min = "0";
        customSeedInput.value = String(skirmishSeedValue);
        customSeedInput.className =
          "flex-1 min-w-[140px] min-h-[44px] bg-[#14110e] border-2 border-[#594b3b] rounded-lg px-3 font-num text-sm text-[#f6efe4]";

        const rollSeedBtn = document.createElement("button");
        rollSeedBtn.type = "button";
        rollSeedBtn.className = "clash-btn clash-btn-stone px-4 font-num text-xs";
        rollSeedBtn.textContent = "ROLL SEED";
        seedRow.append(customSeedInput, rollSeedBtn);
        seedField.append(seedLabel, seedRow);

        const codeField = document.createElement("div");
        codeField.className = "space-y-1";
        const codeLabel = document.createElement("label");
        codeLabel.htmlFor = "skirmish-code-input";
        codeLabel.className = "block font-num text-xs font-bold text-[#e6dccb]";
        codeLabel.textContent = "Shareable Seed Code (Optional)";
        const codeRow = document.createElement("div");
        codeRow.className = "flex flex-wrap items-center gap-2";
        const codeInput = document.createElement("input");
        codeInput.id = "skirmish-code-input";
        codeInput.type = "text";
        codeInput.placeholder = `CORE${selectedSkirmishCore === 0 ? village.core_level : selectedSkirmishCore}-${skirmishSeedValue}`;
        codeInput.className =
          "flex-1 min-w-[160px] min-h-[44px] bg-[#14110e] border-2 border-[#594b3b] rounded-lg px-3 font-num text-sm text-[#f6efe4]";

        const applyCodeBtn = document.createElement("button");
        applyCodeBtn.type = "button";
        applyCodeBtn.className = "clash-btn clash-btn-stone px-3.5 font-num text-xs";
        applyCodeBtn.textContent = "APPLY CODE";
        codeRow.append(codeInput, applyCodeBtn);
        codeField.append(codeLabel, codeRow);

        const metaRow = document.createElement("div");
        metaRow.className = "flex flex-wrap items-center justify-between gap-2 pt-1";
        const effectiveCore = selectedSkirmishCore === 0 ? village.core_level : selectedSkirmishCore;
        const costInfo = document.createElement("div");
        costInfo.className = "font-num text-xs font-bold text-[#fff2c2]";
        costInfo.textContent = `Active Code: CORE${effectiveCore}-${skirmishSeedValue} | Next Base Reroll: ${40 * effectiveCore} Swarm Tokens`;

        const updateMetaInfo = (): void => {
          const eff = selectedSkirmishCore === 0 ? village.core_level : selectedSkirmishCore;
          costInfo.textContent = `Active Code: CORE${eff}-${skirmishSeedValue} | Next Base Reroll: ${40 * eff} Swarm Tokens`;
          codeInput.placeholder = `CORE${eff}-${skirmishSeedValue}`;
        };

        coreSelect.addEventListener("change", () => {
          selectedSkirmishCore = Math.max(0, Math.min(7, Number(coreSelect.value) || 0));
          updateMetaInfo();
        });
        archSelect.addEventListener("change", () => {
          selectedSkirmishArchetype = (archSelect.value as SkirmishArchetype) || "Auto";
        });
        customSeedInput.addEventListener("input", () => {
          const rawSeed = customSeedInput.value.trim();
          if (rawSeed.length === 0) {
            return;
          }
          const val = Number(rawSeed);
          if (Number.isFinite(val) && val >= 0) {
            skirmishSeedValue = Math.floor(val);
            updateMetaInfo();
          }
        });
        rollSeedBtn.addEventListener("click", () => {
          sfx.play("ui_click", 0.05);
          skirmishSeedValue = Math.floor(Math.random() * 900000) + 100000;
          customSeedInput.value = String(skirmishSeedValue);
          updateMetaInfo();
        });

        const applyCodeInput = (notify: boolean): boolean => {
          const raw = codeInput.value.trim();
          if (raw.length === 0) {
            return true;
          }
          const parsed = parseSkirmishCode(raw);
          if (!parsed) {
            if (notify) {
              sfx.play("ui_error", 0.02);
              showToast("Invalid code. Use format CORE5-849201 or a numeric seed.", true);
            }
            return false;
          }
          skirmishSeedValue = parsed.seed;
          customSeedInput.value = String(skirmishSeedValue);
          if (parsed.coreLevel !== null) {
            selectedSkirmishCore = parsed.coreLevel;
            coreSelect.value = String(parsed.coreLevel);
          }
          updateMetaInfo();
          if (notify) {
            sfx.play("ui_confirm", 0.04);
            const eff = selectedSkirmishCore === 0 ? village.core_level : selectedSkirmishCore;
            showToast(`Loaded skirmish code CORE${eff}-${skirmishSeedValue}`);
          }
          return true;
        };

        applyCodeBtn.addEventListener("click", () => {
          applyCodeInput(true);
        });

        const scoutBtn = document.createElement("button");
        scoutBtn.type = "button";
        scoutBtn.className = "clash-btn clash-btn-crimson px-5 font-num text-xs";
        scoutBtn.textContent = "SCOUT FORTRESS";
        scoutBtn.addEventListener("click", () => {
          if (codeInput.value.trim().length > 0 && !applyCodeInput(false)) {
            sfx.play("ui_error", 0.02);
            showToast("Invalid code. Use format CORE5-849201 or a numeric seed.", true);
            return;
          }
          const rawSeed = customSeedInput.value.trim();
          const parsedSeed = rawSeed.length > 0 ? Number(rawSeed) : NaN;
          const seedToUse =
            Number.isFinite(parsedSeed) && parsedSeed >= 0 ? Math.floor(parsedSeed) : skirmishSeedValue;
          skirmishSeedValue = seedToUse;
          const targetCore = selectedSkirmishCore === 0 ? village.core_level : selectedSkirmishCore;
          try {
            const stage = core.generateSkirmish(seedToUse, targetCore, selectedSkirmishArchetype);
            sfx.play("ui_confirm", 0.04);
            enterSkirmishMode(stage);
          } catch (err) {
            sfx.play("ui_error", 0.02);
            showToast(err instanceof Error ? err.message : "Failed to scout skirmish fortress", true);
          }
        });

        metaRow.append(costInfo, scoutBtn);
        customCard.append(customTitle, customSub, formGrid, seedField, codeField, metaRow);
        nodes.push(customCard);
      }
    } else if (activeModal === "awakening") {
      const maxLv = Math.min(unitStatsReport.chamber_level, village.core_level);
      setModalHeader(
        `Awakening Chamber (Lv ${unitStatsReport.chamber_level})`,
        `Research higher Unit levels up to Lv ${maxLv} (single active queue | Training Center Lv ${villageLimits.training_center_level})`,
        "offense.awakening_chamber"
      );

      awakeningTimerBannerEl = null;
      if (village.active_research) {
        const rem = Math.max(0, village.active_research.started_at_secs + village.active_research.duration_secs - nowSecs);
        const banner = document.createElement("div");
        banner.className = "clash-pill p-3 border-[#c084fc] font-num text-sm font-bold text-[#f3e8ff]";
        banner.textContent = `Currently Awakening ${labelFor(village.active_research.unit)} to Lv ${village.active_research.target_level} (${formatDuration(rem)} remaining)`;
        awakeningTimerBannerEl = banner;
        nodes.push(banner);
      }

      for (const u of unitStatsReport.units) {
        const reqTc = unlockTcLevelForUnit(u.kind);
        const reqCore = unlockCoreForUnit(u.kind);
        const tcLocked = villageLimits.training_center_level < reqTc;
        const unlocked = !tcLocked && villageLimits.unlocked_units.includes(u.kind);
        const row = document.createElement("div");
        row.className = unlocked
          ? "clash-pill p-3 flex items-center justify-between gap-3"
          : "clash-pill p-3 flex items-center justify-between gap-3 opacity-60";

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
        stats.className = tcLocked ? "font-num text-xs text-[#f7d66b]" : "font-num text-xs text-[#7be6ed]";
        const hpStr = u.buffed_hp > u.base_hp ? `${u.base_hp}->${u.buffed_hp}` : `${u.base_hp}`;
        const dpsStr = u.buffed_dps > u.base_dps ? `${u.base_dps}->${u.buffed_dps}` : `${u.base_dps}`;
        stats.textContent = tcLocked
          ? `Requires Training Center Lv ${reqTc} | HP ${hpStr} | DPS ${dpsStr}`
          : `HP ${hpStr} | DPS ${dpsStr} | AI: ${UNIT_AI_LABEL[u.kind] ?? "Any"}`;
        info.append(nm, stats);
        left.append(info);

        const btn = document.createElement("button");
        btn.type = "button";
        const canAfford = village.elixir >= u.awakening_elixir_cost;
        const enabled = unlocked && u.can_awaken_next && canAfford;
        btn.disabled = !enabled;
        btn.className = "clash-btn clash-btn-arcane px-3 font-num text-xs shrink-0";
        btn.textContent = tcLocked
          ? `TC LV ${reqTc}`
          : !unlocked
            ? `CORE ${reqCore}`
            : u.level >= catalog.max_core_level
              ? "MAX LV 7"
              : !u.can_awaken_next
                ? village.active_research
                  ? "BUSY"
                  : "UPGRADE LAB"
                : `${u.awakening_elixir_cost} Swarm Essence / ${formatDuration(u.awakening_secs)}`;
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
    } else if (activeModal === "core_tiers") {
      setModalHeader(
        "Core Progression",
        "Core Levels 1 through 7 unlock Builders, Army Capacity, Bench Slots, Totems, and Transcendents",
        resolveBuildingSprite(bundle, "Core", village.core_level)?.key ?? "building.core"
      );
      for (const t of catalog.core_tiers) {
        const row = document.createElement("div");
        row.className =
          t.level === village.core_level
            ? "clash-pill p-3 border-[#f7d66b] flex flex-wrap justify-between gap-2 font-num text-xs font-bold text-[#fff2c2]"
            : "clash-pill p-2.5 flex flex-wrap justify-between gap-2 font-num text-xs text-[#d6ccb9]";
        const left = document.createElement("span");
        left.textContent = `Core Lv ${t.level}${t.level === village.core_level ? " (CURRENT)" : ""} | HP ${t.core_hp} | Base Storage ${t.base_storage.toLocaleString()}`;
        const right = document.createElement("span");
        right.textContent = `Builders ${t.max_builders} | Base Cap ${t.max_housing} | Bench ${t.max_bench_slots} | Totems ${t.max_totem_capacity}`;
        row.append(left, right);
        nodes.push(row);
      }
    } else if (activeModal === "building_info") {
      const b = village.buildings.find((x) => x.id === selectedBuildingId);
      if (b) {
        const kindName = buildingKindName(b.kind);
        const isConstructing = b.level === 0;
        setModalHeader(
          isConstructing ? `${labelFor(kindName)} (Constructing)` : `${labelFor(kindName)} (Lv ${b.level})`,
          `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`,
          resolveBuildingSprite(bundle, b.kind, b.level)?.key ?? spriteKeyForBuilding(b.kind)
        );
        const card = document.createElement("div");
        card.className = "clash-pill p-4 space-y-2 font-num text-sm text-[#e6dccb]";
        const maxLvForB = b.kind === "Core" ? catalog.max_core_level : village.core_level;
        const lines: string[] = [];
        const queuedInfo = village.queued_upgrades.find((q) => q.building_id === b.id);

        if (isConstructing) {
          const activeUp = village.upgrades.find((u) => u.building_id === b.id);
          const rem = activeUp ? Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs) : 0;
          lines.push("Status: Under Initial Construction (Target Lv 1)");
          lines.push(`Time Remaining: ${formatDuration(rem)}`);
        } else {
          lines.push(`Level: ${b.level} / ${maxLvForB}`);
          if (queuedInfo) {
            lines.push(
              `Status: Queued for Lv ${queuedInfo.target_level} (Waiting for free Builder | Duration: ${formatDuration(queuedInfo.duration_secs)})`
            );
          }
          if (b.level >= catalog.max_core_level) {
            lines.push("Max Level Reached");
          } else {
            const preview = core.buildingUpgradeCost(b.kind, b.level);
            lines.push(
              `Next Upgrade Cost: ${formatBuildCost(preview.gold, preview.elixir)}`
            );
            lines.push(`Upgrade Duration: ${preview.duration_secs === 0 ? "Instant" : formatDuration(preview.duration_secs)}`);
          }
        }

        if (typeof b.kind === "object" && "Offense" in b.kind && b.kind.Offense.kind === "BuildersWorkshop") {
          lines.push("Workshop Bonus: +1 Active Builder while completed");
        } else if (typeof b.kind === "object" && "Defense" in b.kind) {
          const dKind = (b.kind as { Defense: { kind: string } }).Defense.kind;
          const dSpec = catalog.defenses.find((d) => d.kind === dKind);
          if (dSpec) {
            lines.push(`Target Domain: ${dSpec.target_domain}`);
            lines.push(`Range: ${dSpec.min_range_tiles > 0 ? `${dSpec.min_range_tiles} to ${dSpec.max_range_tiles}` : `${dSpec.max_range_tiles}`} tiles`);
            if (dSpec.splash_radius_tenths > 0) {
              lines.push(`Splash Radius: ${(dSpec.splash_radius_tenths / 10).toFixed(1)} tiles`);
            }
            if (dSpec.is_mythical) {
              lines.push("Mythical Defense: Deals 1.75x damage to Brutes.");
            }
          }
        } else if (typeof b.kind === "object" && "Storage" in b.kind) {
          const sKind = b.kind.Storage.kind;
          const resLabel = sKind === "TokenVault" ? "Swarm Tokens" : "Swarm Essence";
          if (isConstructing) {
            const lv1Cap = storageCapacityForLevel(1, catalog, sKind);
            lines.push(`Storage Capacity at Lv 1: +${lv1Cap.toLocaleString()} ${resLabel}`);
          } else {
            const curCap = storageCapacityForLevel(b.level, catalog, sKind);
            lines.push(`Storage Capacity: +${curCap.toLocaleString()} ${resLabel}`);
            if (b.level < catalog.max_core_level) {
              const nextCap = storageCapacityForLevel(b.level + 1, catalog, sKind);
              lines.push(`Next Level (Lv ${b.level + 1}): +${nextCap.toLocaleString()} ${resLabel}`);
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
      setModalHeader("Save & Audio Settings", "Portable .json save files, Base64 backup, BGM & SFX volumes, and Tutorial replay", null);

      const bgmRow = document.createElement("div");
      bgmRow.className = "clash-pill p-3.5 flex flex-wrap items-center justify-between gap-3";
      const bgmLabel = document.createElement("label");
      bgmLabel.id = "settings-bgm-label";
      bgmLabel.htmlFor = "bgm-volume-slider";
      bgmLabel.className = "font-num text-sm font-bold text-[#f6efe4]";
      const initBgmPct = bgm.isMuted() ? 0 : Math.round(bgm.getVolume() * 100);
      bgmLabel.textContent = `Music Volume (BGM) (${initBgmPct}%)`;
      const bgmSlider = document.createElement("input");
      bgmSlider.id = "bgm-volume-slider";
      bgmSlider.type = "range";
      bgmSlider.min = "0";
      bgmSlider.max = "100";
      bgmSlider.setAttribute("aria-label", "Background music volume");
      bgmSlider.value = String(initBgmPct);
      bgmSlider.className = "w-44 accent-[#7be6ed]";
      bgmSlider.addEventListener("input", () => {
        const pct = Number(bgmSlider.value);
        unlockAudio();
        bgm.setVolume(pct / 100);
        if (pct > 0 && bgm.isMuted()) {
          bgm.setMuted(false);
        }
        syncAudioButtons();
      });
      bgmRow.append(bgmLabel, bgmSlider);
      nodes.push(bgmRow);

      const volRow = document.createElement("div");
      volRow.className = "clash-pill p-3.5 flex flex-wrap items-center justify-between gap-3";
      const volLabel = document.createElement("label");
      volLabel.id = "settings-sfx-label";
      volLabel.htmlFor = "sfx-volume-slider";
      volLabel.className = "font-num text-sm font-bold text-[#f6efe4]";
      const initSfxPct = sfx.isMuted() ? 0 : Math.round(sfx.getVolume() * 100);
      volLabel.textContent = `Sound Effects Volume (SFX) (${initSfxPct}%)`;
      const volSlider = document.createElement("input");
      volSlider.id = "sfx-volume-slider";
      volSlider.type = "range";
      volSlider.min = "0";
      volSlider.max = "100";
      volSlider.setAttribute("aria-label", "Sound effects volume");
      volSlider.value = String(initSfxPct);
      volSlider.className = "w-44 accent-[#f7d66b]";
      volSlider.addEventListener("input", () => {
        const pct = Number(volSlider.value);
        unlockAudio();
        if (pct > 0 && sfx.isMuted()) {
          sfx.setMuted(false);
        }
        sfx.setVolume(pct / 100);
        syncAudioButtons();
      });
      volSlider.addEventListener("change", () => {
        unlockAudio();
        if (!sfx.isMuted() && sfx.getVolume() > 0) {
          sfx.play("ui_click", 0.03);
        }
      });
      volRow.append(volLabel, volSlider);
      nodes.push(volRow);

      const fileCard = document.createElement("div");
      fileCard.className = "clash-pill p-3.5 space-y-2.5 border-[#f7d66b]/50";
      const fileTitle = document.createElement("div");
      fileTitle.className = "font-crest text-xs font-bold text-[#f7d66b] tracking-wider";
      fileTitle.textContent = "PORTABLE .JSON SAVE FILE";
      const fileDesc = document.createElement("div");
      fileDesc.className = "text-xs text-[#bfb4a3]";
      fileDesc.textContent = "Back up or transfer your stronghold across browsers with zero account required.";
      const fileBtns = document.createElement("div");
      fileBtns.className = "flex flex-wrap gap-2";

      const downloadJsonBtn = document.createElement("button");
      downloadJsonBtn.type = "button";
      downloadJsonBtn.className = "clash-btn clash-btn-gold px-4 font-num text-xs";
      downloadJsonBtn.textContent = "DOWNLOAD .JSON SAVE";
      downloadJsonBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.03);
        const content = exportVillageJsonString(village);
        const blob = new Blob([content], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = buildSaveFilename(village);
        document.body.append(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(`Downloaded ${a.download}`);
      });

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = ".json,application/json";
      fileInput.className = "hidden";
      fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        fileInput.value = "";
        if (!file) {
          return;
        }
        try {
          const text = await file.text();
          const imported = importVillageJsonOrBase64(text);
          village = core.advanceVillage(nowSecs, imported).village;
          saveVillageLocal(village);
          selectedBuildingId = null;
          movingBuildingId = null;
          selectedBuildRule = null;
          sfx.play("ui_confirm", 0.04);
          closeModal(false);
          showToast(`Imported save file: ${file.name}`);
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Invalid .json save file", true);
        }
      });

      const importJsonBtn = document.createElement("button");
      importJsonBtn.type = "button";
      importJsonBtn.className = "clash-btn clash-btn-emerald px-4 font-num text-xs";
      importJsonBtn.textContent = "IMPORT .JSON FILE";
      importJsonBtn.addEventListener("click", () => {
        sfx.play("ui_click", 0.03);
        fileInput.click();
      });

      const replayTutBtn = document.createElement("button");
      replayTutBtn.type = "button";
      replayTutBtn.className = "clash-btn clash-btn-arcane px-4 font-num text-xs";
      replayTutBtn.textContent = "REPLAY TUTORIAL";
      replayTutBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.03);
        closeModal(false);
        if (mode !== "base") {
          returnToVillage();
        }
        tutorial?.replay();
      });

      fileBtns.append(downloadJsonBtn, importJsonBtn, replayTutBtn, fileInput);
      fileCard.append(fileTitle, fileDesc, fileBtns);
      nodes.push(fileCard);

      const mobileCard = document.createElement("div");
      mobileCard.className = "clash-pill p-3.5 space-y-2.5 border-[#7be6ed]/45";
      const mobileTitle = document.createElement("div");
      mobileTitle.className = "font-crest text-xs font-bold text-[#7be6ed] tracking-wider";
      mobileTitle.textContent = "DISPLAY & APP INSTALL";
      const mobileDesc = document.createElement("div");
      mobileDesc.className = "text-xs text-[#bfb4a3]";
      mobileDesc.textContent = "Enter fullscreen landscape on mobile or install Liege of Swarms for offline play.";
      const mobileBtns = document.createElement("div");
      mobileBtns.className = "flex flex-wrap gap-2";

      const fsBtn = document.createElement("button");
      fsBtn.id = "btn-settings-fullscreen-landscape";
      fsBtn.type = "button";
      fsBtn.className = "clash-btn clash-btn-gold px-4 font-num text-xs";
      fsBtn.textContent = "FULLSCREEN LANDSCAPE";
      fsBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.04);
        void enterFullscreenLandscape();
      });
      mobileBtns.append(fsBtn);

      if (deferredInstallPrompt !== null) {
        const installBtn = document.createElement("button");
        installBtn.id = "btn-settings-install-app";
        installBtn.type = "button";
        installBtn.className = "clash-btn clash-btn-emerald px-4 font-num text-xs";
        installBtn.textContent = "INSTALL APP";
        installBtn.addEventListener("click", async () => {
          const promptEv = deferredInstallPrompt;
          if (!promptEv) {
            return;
          }
          sfx.play("ui_confirm", 0.04);
          try {
            await promptEv.prompt();
            await promptEv.userChoice;
          } catch {
          } finally {
            deferredInstallPrompt = null;
            if (activeModal === "settings") {
              renderActiveModal();
            }
          }
        });
        mobileBtns.append(installBtn);
      }

      mobileCard.append(mobileTitle, mobileDesc, mobileBtns);
      nodes.push(mobileCard);

      const ta = document.createElement("textarea");
      ta.rows = 4;
      ta.setAttribute("aria-label", "Base64 or JSON village save data");
      ta.className = "w-full bg-[#14110e] border-2 border-[#594b3b] rounded-lg p-2.5 text-xs text-[#f6efe4] break-all";
      ta.value = exportVillageBase64(village);
      nodes.push(ta);

      const actions = document.createElement("div");
      actions.className = "flex flex-wrap gap-2";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "clash-btn clash-btn-stone px-4 font-num text-xs";
      copyBtn.textContent = "COPY BASE64";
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
      importBtn.className = "clash-btn clash-btn-emerald px-4 font-num text-xs";
      importBtn.textContent = "IMPORT TEXT";
      importBtn.addEventListener("click", () => {
        try {
          const imported = importVillageJsonOrBase64(ta.value);
          village = core.advanceVillage(nowSecs, imported).village;
          saveVillageLocal(village);
          selectedBuildingId = null;
          movingBuildingId = null;
          selectedBuildRule = null;
          sfx.play("ui_confirm", 0.04);
          closeModal(false);
          showToast("Imported village save successfully");
          renderVillageHud();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Invalid save data", true);
        }
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "clash-btn clash-btn-crimson px-4 font-num text-xs";
      resetBtn.textContent = "RESET VILLAGE";
      resetBtn.addEventListener("click", () => {
        village = core.starterVillage(nowSecs);
        saveVillageLocal(village);
        selectedBuildingId = null;
        movingBuildingId = null;
        selectedBuildRule = null;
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

  function updateRaidCapacityDisplay(): void {
    const used = usedArmyCapacity();
    const trainedTotal = trainedArmyHousingTotal();
    const denom = Math.max(1, trainedTotal);
    const ratio = trainedTotal > 0 ? used / denom : 0;
    if (raidCapacityText) {
      raidCapacityText.textContent = `Army Deployed: ${used} / ${trainedTotal}`;
    }
    if (raidCapacityFill) {
      raidCapacityFill.style.width = `${Math.min(100, Math.round(ratio * 100))}%`;
      raidCapacityFill.classList.toggle("full", trainedTotal > 0 && used >= trainedTotal);
      raidCapacityFill.classList.toggle("near-full", trainedTotal > 0 && ratio >= 0.8 && used < trainedTotal);
    }
    if (raidTotemCapPill) {
      raidTotemCapPill.textContent = `Totems ${raidMarkers.totems.length} / ${trainedTotemTotal()}`;
    }
  }

  function renderRaidTray(): void {
    if (!raidTrayCards) {
      return;
    }
    updateRaidCapacityDisplay();
    updateSkirmishHudButtons();

    if (raidBenchPill) {
      const buffs = unitStatsReport.bench_buffs;
      raidBenchPill.textContent = `Bench +${(buffs.hp_bonus_bps / 100).toFixed(1)}% HP / +${(buffs.atk_bonus_bps / 100).toFixed(1)}% ATK`;
    }
    const trainedUnits = (village.army_comp?.units ?? []).filter((s) => s.count > 0);
    const trainedTotems = (village.army_comp?.totems ?? []).filter((s) => s.count > 0);
    const trainedTrans = village.army_comp?.transcendent ?? null;
    const totalRemUnits = trainedUnits.reduce((acc, s) => acc + remainingTrainedUnitCount(s.unit), 0);
    const totalRemTotems = trainedTotems.reduce((acc, s) => acc + remainingTrainedTotemCount(s.totem), 0);
    const remTransCount = trainedTrans !== null && hasTrainedTranscendent(trainedTrans) ? 1 : 0;

    const activeTabCls = "clash-btn clash-btn-gold px-3 font-num text-xs";
    const idleTabCls = "clash-btn clash-btn-stone px-3 font-num text-xs";
    if (trayTabUnits) {
      trayTabUnits.className = raidTrayCategory === "unit" ? activeTabCls : idleTabCls;
      trayTabUnits.textContent = `UNITS (${totalRemUnits})`;
    }
    if (trayTabTranscendents) {
      trayTabTranscendents.className = raidTrayCategory === "transcendent" ? activeTabCls : idleTabCls;
      trayTabTranscendents.textContent = `TRANSCENDENT (${remTransCount}/${trainedTrans ? 1 : 0})`;
    }
    if (trayTabTotems) {
      trayTabTotems.className = raidTrayCategory === "totem" ? activeTabCls : idleTabCls;
      trayTabTotems.textContent = `TOTEMS (${totalRemTotems})`;
    }

    const armyEmpty = trainedUnits.length === 0 && trainedTrans === null;
    if (raidTrayBanner) {
      if (armyEmpty) {
        const wrap = document.createElement("div");
        wrap.className = "flex flex-wrap items-center justify-center gap-2";
        const msg = document.createElement("span");
        msg.textContent = "Your trained army is empty. Add units in My Army before deploying.";
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs";
        editBtn.textContent = "EDIT MY ARMY";
        editBtn.addEventListener("click", () => {
          sfx.play("panel_open", 0.03);
          returnToVillage();
          armyModalTab = "army";
          openModal("army");
        });
        wrap.append(msg, editBtn);
        raidTrayBanner.replaceChildren(wrap);
        raidTrayBanner.classList.remove("hidden");
      } else if (raidTrayCategory === "transcendent" && trainedTrans === null) {
        raidTrayBanner.textContent =
          villageLimits.unlocked_transcendents.length === 0
            ? "Transcendents unlock at Core 4 + Shrine Lv 1. Equip one in My Army once unlocked."
            : "No Transcendent equipped in My Army.";
        raidTrayBanner.classList.remove("hidden");
      } else if (raidTrayCategory === "transcendent" && raidMarkers.transcendents.length >= 1) {
        raidTrayBanner.textContent = "Transcendent Deployed (1 / 1 max per battle)";
        raidTrayBanner.classList.remove("hidden");
      } else if (raidTrayCategory === "totem" && trainedTotems.length === 0) {
        raidTrayBanner.textContent = "No Totems prepared in My Army.";
        raidTrayBanner.classList.remove("hidden");
      } else {
        raidTrayBanner.classList.add("hidden");
      }
    }

    const cards: HTMLElement[] = [];

    if (raidTrayCategory === "unit") {
      for (const slot of trainedUnits) {
        const kind = slot.unit;
        const rem = remainingTrainedUnitCount(kind);
        const depleted = rem <= 0;
        const selected = !depleted && raidBrush.category === "unit" && raidBrush.kind === kind;

        const card = document.createElement("button");
        card.type = "button";
        card.disabled = depleted;
        card.className = [
          "raid-card",
          selected ? "selected" : "",
          depleted ? "over-cap" : "",
        ]
          .filter((x) => x.length > 0)
          .join(" ");

        const pill = document.createElement("span");
        pill.className = depleted ? "lock-pill lock-pill-cap" : "stash-count-pill";
        pill.textContent = `x${rem}`;
        card.append(pill);

        const sp = bundle.sprites.get(spriteKeyForUnit(kind));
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
        subEl.className = "font-num text-[10px] font-semibold text-[#7be6ed] leading-tight text-center";
        const uStat = unitStatsReport.units.find((u) => u.kind === kind);
        const cap = uStat ? `Cap ${uStat.housing_space}` : "";
        const tag = kind === "Crusader" || kind === "Brutes" || kind === "Gryphon" ? "Def" : "";
        subEl.textContent = uStat ? `L${uStat.level} ${cap}${tag ? " | " + tag : ""}` : "";
        card.append(subEl);

        if (!depleted) {
          card.addEventListener("click", () => {
            sfx.play("ui_click", 0.05);
            raidBrush = { category: "unit", kind };
            renderRaidTray();
          });
        }
        cards.push(card);
      }
    } else if (raidTrayCategory === "transcendent") {
      if (trainedTrans !== null) {
        const kind = trainedTrans;
        const rem = hasTrainedTranscendent(kind) ? 1 : 0;
        const depleted = rem <= 0;
        const selected = !depleted && raidBrush.category === "transcendent" && raidBrush.kind === kind;

        const card = document.createElement("button");
        card.type = "button";
        card.disabled = depleted;
        card.className = [
          "raid-card",
          selected ? "selected" : "",
          depleted ? "over-cap" : "",
        ]
          .filter((x) => x.length > 0)
          .join(" ");

        const pill = document.createElement("span");
        pill.className = depleted ? "lock-pill lock-pill-cap" : "stash-count-pill";
        pill.textContent = `x${rem}`;
        card.append(pill);

        const sp = bundle.sprites.get(spriteKeyForTranscendent(kind));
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
        subEl.className = "font-num text-[10px] font-semibold text-[#7be6ed] leading-tight text-center";
        subEl.textContent = `Core L${village.core_level}`;
        card.append(subEl);

        if (!depleted) {
          card.addEventListener("click", () => {
            sfx.play("ui_click", 0.05);
            raidBrush = { category: "transcendent", kind };
            renderRaidTray();
          });
        }
        cards.push(card);
      }
    } else {
      for (const slot of trainedTotems) {
        const kind = slot.totem;
        const rem = remainingTrainedTotemCount(kind);
        const depleted = rem <= 0;
        const selected = !depleted && raidBrush.category === "totem" && raidBrush.kind === kind;

        const card = document.createElement("button");
        card.type = "button";
        card.disabled = depleted;
        card.className = [
          "raid-card",
          selected ? "selected" : "",
          depleted ? "over-cap" : "",
        ]
          .filter((x) => x.length > 0)
          .join(" ");

        const pill = document.createElement("span");
        pill.className = depleted ? "lock-pill lock-pill-cap" : "stash-count-pill";
        pill.textContent = `x${rem}`;
        card.append(pill);

        const sp = bundle.sprites.get(spriteKeyForTotem(kind));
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
        subEl.className = "font-num text-[10px] font-semibold text-[#d9b4fa] leading-tight text-center";
        subEl.textContent = `Totem L${Math.max(1, villageLimits.totem_forge_level)}`;
        card.append(subEl);

        if (!depleted) {
          card.addEventListener("click", () => {
            sfx.play("ui_click", 0.05);
            raidBrush = { category: "totem", kind };
            renderRaidTray();
          });
        }
        cards.push(card);
      }
    }

    if (cards.length === 0) {
      const emptyHint = document.createElement("div");
      emptyHint.className = "font-num text-xs text-[#bfb4a3] px-3 py-3";
      emptyHint.textContent =
        raidTrayCategory === "unit"
          ? "No units trained in My Army."
          : raidTrayCategory === "transcendent"
            ? "No Transcendent equipped in My Army."
            : "No Totems prepared in My Army.";
      cards.push(emptyHint);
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
    raidRuneTablet.update(pct >= 50, coreDown, fullClear);

    if (btnPlayPause) {
      btnPlayPause.textContent = playing ? "PAUSE" : "PLAY";
    }
    if (btnSpeed) {
      btnSpeed.textContent = `SPEED ${playbackSpeed}x`;
      btnSpeed.className =
        playbackSpeed > 1
          ? "clash-btn clash-btn-gold px-3.5 font-num text-xs"
          : "clash-btn clash-btn-stone px-3.5 font-num text-xs";
    }
    if (btnToggleTimeline) {
      btnToggleTimeline.textContent = timelineVisible ? "TIMELINE: ON" : "TIMELINE: OFF";
      btnToggleTimeline.setAttribute("aria-pressed", timelineVisible ? "true" : "false");
      btnToggleTimeline.className = timelineVisible
        ? "clash-btn clash-btn-arcane raid-timeline-toggle px-3 font-num text-xs"
        : "clash-btn clash-btn-stone raid-timeline-toggle px-3 font-num text-xs";
    }

    if (raidScrubberBar && replayScrubber && replayReadout) {
      if (timelineVisible) {
        raidScrubberBar.classList.remove("hidden");
        if (replay && replay.frames.length > 0) {
          replayScrubber.max = String(replay.frames.length - 1);
          replayScrubber.value = String(replayFrameIdx);
          replayReadout.textContent = `Tick ${curFrame?.tick ?? 0}/${replay.total_ticks}`;
        } else {
          replayScrubber.max = "0";
          replayScrubber.value = "0";
          replayReadout.textContent = "Tick 0/0";
        }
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
    const stage = campaigns.find((c) => c.id === raidTargetCampaignId);
    const prevStars = village.campaign_stars[raidTargetCampaignId - 1] ?? 0;
    const clamped = Math.min(3, Math.max(0, Math.floor(milestonesEarned)));
    let expectedGold = 0;
    let expectedElixir = 0;
    if (stage) {
      if (clamped > prevStars) {
        expectedGold =
          Math.floor((stage.reward_gold * clamped) / 3) - Math.floor((stage.reward_gold * prevStars) / 3);
        expectedElixir =
          Math.floor((stage.reward_elixir * clamped) / 3) - Math.floor((stage.reward_elixir * prevStars) / 3);
      } else if (clamped > 0) {
        expectedGold = Math.floor((stage.reward_gold * clamped) / 15);
        expectedElixir = Math.floor((stage.reward_elixir * clamped) / 15);
      }
    }
    try {
      const claimed = core.claimCampaign(village, raidTargetCampaignId, milestonesEarned);
      nowSecs = Math.floor(Date.now() / 1000);
      village = claimed.village;
      try {
        village = core.advanceVillage(nowSecs, village).village;
      } catch {
      }
      lastClaimResult = claimed;
      lastClaimCapped =
        (expectedGold > 0 && claimed.gold_awarded < expectedGold) ||
        (expectedElixir > 0 && claimed.elixir_awarded < expectedElixir);
      raidClaimed = true;
      saveVillageLocal(village);
      if (claimed.gold_awarded > 0 || claimed.elixir_awarded > 0) {
        sfx.play("coins", 0.03);
      }
      if (lastClaimCapped) {
        showToast("Storage cap reached! Some raid loot could not fit. Build or upgrade Token Vaults & Essence Vessels.", true);
      }
    } catch {
    }
  }

  function claimSkirmishIfEligible(milestonesEarned: number, destructionPct: number): void {
    if (raidClaimed || raidModeKind !== "skirmish" || !activeSkirmishStage) {
      return;
    }
    const stage = activeSkirmishStage;
    const clampedM = Math.min(3, Math.max(0, Math.floor(milestonesEarned)));
    const clampedPct = Math.min(100, Math.max(0, Math.floor(destructionPct)));
    const eligibleForReward = clampedM > 0 || clampedPct >= 25;
    const shareBps = eligibleForReward ? Math.min(10000, clampedPct * 70 + clampedM * 1000) : 0;
    const expectedGold = Math.floor((stage.reward_gold * shareBps) / 10000);
    const expectedElixir = Math.floor((stage.reward_elixir * shareBps) / 10000);
    try {
      const claimed = core.claimSkirmish(village, stage.core_level, clampedM, clampedPct);
      nowSecs = Math.floor(Date.now() / 1000);
      village = claimed.village;
      try {
        village = core.advanceVillage(nowSecs, village).village;
      } catch {
      }
      refreshCoreReports();
      skirmishClaimResult = claimed;
      lastClaimCapped =
        (expectedGold > 0 && claimed.gold_awarded < expectedGold) ||
        (expectedElixir > 0 && claimed.elixir_awarded < expectedElixir);
      raidClaimed = true;
      saveVillageLocal(village);
      if (claimed.gold_awarded > 0 || claimed.elixir_awarded > 0) {
        sfx.play("coins", 0.03);
      }
      if (lastClaimCapped) {
        showToast(
          "Storage cap reached! Some skirmish loot could not fit. Build or upgrade Token Vaults & Essence Vessels.",
          true
        );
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
    setAudioMixerOpen(false, false);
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
      if (raidModeKind === "skirmish") {
        claimSkirmishIfEligible(milestonesEarned, pct);
      } else {
        claimCampaignIfEligible(milestonesEarned);
      }
    }

    const snap = endedSnapshot;
    const isVictory = snap.milestonesEarned >= 1;
    battleLocked = true;
    resultShown = true;
    playing = false;
    updateSkirmishHudButtons();
    updateBattleHudLive();

    sfx.play(isVictory ? "victory" : "defeat", 0);

    resultKicker.textContent = snap.fullClear ? "Ascension Achieved" : isVictory ? "Conquest Complete" : "Raid Repelled";
    resultTitle.textContent = snap.fullClear ? "Full Clear" : isVictory ? "Victory" : "Defeat";
    resultTitle.className = snap.fullClear
      ? "font-crest-ornate text-3xl sm:text-4xl font-black text-[#7be6ed] mt-1"
      : isVictory
        ? "font-crest-ornate text-3xl sm:text-4xl font-black text-[#f7d66b] mt-1"
        : "font-crest-ornate text-3xl sm:text-4xl font-black text-[#f87171] mt-1";

    const st = campaigns.find((c) => c.id === raidTargetCampaignId);
    const skStage = raidModeKind === "skirmish" ? activeSkirmishStage : null;
    resultStageName.textContent = skStage
      ? `Skirmish: ${skStage.name} (CORE${skStage.core_level}-${skStage.seed})`
      : st
        ? `Campaign Stage ${st.id}: ${st.name}`
        : "Practice Raid on Your Village";

    resultRuneTablet.update(false, false, false);
    resultRuneTablet.update(snap.pct >= 50, snap.coreDown, snap.fullClear);

    const statPairs: [string, string][] = [
      ["Destruction", `${snap.pct}%`],
      ["Runes Ignited", `${snap.milestonesEarned} / 3`],
      ["Units Survived", `${snap.unitsSurvived} / ${snap.unitsDeployed}`],
      ["Replay Seed", `${snap.seed}`],
    ];
    resultStats.replaceChildren(
      ...statPairs.map(([k, v]) => {
        const div = document.createElement("div");
        const kEl = document.createElement("div");
        kEl.className = "font-num text-[11px] font-bold uppercase text-[#bfb4a3]";
        kEl.textContent = k;
        const vEl = document.createElement("div");
        vEl.className = "font-num text-base font-extrabold text-[#f6efe4]";
        vEl.textContent = v;
        div.append(kEl, vEl);
        return div;
      })
    );

    if (skStage) {
      if (skirmishClaimResult && (skirmishClaimResult.gold_awarded > 0 || skirmishClaimResult.elixir_awarded > 0)) {
        const capNote = lastClaimCapped ? " (Storage cap reached!)" : "";
        resultLoot.textContent = `Skirmish Reward Claimed: +${skirmishClaimResult.gold_awarded} Swarm Tokens | +${skirmishClaimResult.elixir_awarded} Swarm Essence${capNote}`;
        resultLoot.classList.remove("hidden");
      } else if (lastClaimCapped) {
        resultLoot.textContent = "Storage Full! Build or upgrade Token Vaults & Essence Vessels to store skirmish loot.";
        resultLoot.classList.remove("hidden");
      } else {
        resultLoot.textContent = "Reach 25% Destruction or shatter the Core to claim Skirmish loot.";
        resultLoot.classList.remove("hidden");
      }
    } else if (isVictory && lastClaimResult && (lastClaimResult.gold_awarded > 0 || lastClaimResult.elixir_awarded > 0)) {
      const capNote = lastClaimCapped ? " (Partially capped by storage!)" : "";
      resultLoot.textContent = `Campaign Reward Claimed: +${lastClaimResult.gold_awarded} Swarm Tokens | +${lastClaimResult.elixir_awarded} Swarm Essence${capNote}`;
      resultLoot.classList.remove("hidden");
    } else if (isVictory && st && lastClaimCapped) {
      resultLoot.textContent = "Storage Full! Build or upgrade Token Vaults & Essence Vessels to store raid loot.";
      resultLoot.classList.remove("hidden");
    } else if (st && !isVictory) {
      resultLoot.textContent = "Reach 50% Destruction or shatter the Core to ignite a Rune and claim loot.";
      resultLoot.classList.remove("hidden");
    } else {
      resultLoot.classList.add("hidden");
    }

    const actionBtns: HTMLElement[] = [];

    const returnBtn = document.createElement("button");
    returnBtn.type = "button";
    returnBtn.className = "clash-btn clash-btn-gold px-4 font-num text-xs";
    returnBtn.textContent = "RETURN TO VILLAGE";
    returnBtn.addEventListener("click", () => {
      sfx.play("ui_back", 0.03);
      returnToVillage();
    });
    actionBtns.push(returnBtn);

    const replayBtn = document.createElement("button");
    replayBtn.type = "button";
    replayBtn.className = "clash-btn clash-btn-stone px-4 font-num text-xs";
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
      tutorial?.onStateChanged();
    });
    actionBtns.push(replayBtn);

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "clash-btn clash-btn-crimson px-4 font-num text-xs";
    retryBtn.textContent = "RETRY";
    retryBtn.addEventListener("click", () => {
      sfx.play("ui_click", 0.04);
      if (skStage) {
        enterSkirmishMode(skStage);
      } else {
        enterRaidMode(raidTargetCampaignId);
      }
    });
    actionBtns.push(retryBtn);

    if (skStage) {
      const nextSkirmishBtn = document.createElement("button");
      nextSkirmishBtn.type = "button";
      nextSkirmishBtn.className = "clash-btn clash-btn-emerald px-4 font-num text-xs";
      nextSkirmishBtn.textContent = "NEXT SKIRMISH";
      nextSkirmishBtn.addEventListener("click", () => {
        try {
          const nextSeed = Math.floor(Math.random() * 900000) + 100000;
          skirmishSeedValue = nextSeed;
          const nextStage = core.generateSkirmish(nextSeed, skStage.core_level, selectedSkirmishArchetype);
          sfx.play("ui_confirm", 0.04);
          enterSkirmishMode(nextStage);
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Failed to generate next skirmish", true);
        }
      });
      actionBtns.push(nextSkirmishBtn);
    } else if (isVictory && st && st.id < campaigns.length) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "clash-btn clash-btn-emerald px-4 font-num text-xs";
      nextBtn.textContent = `NEXT STAGE (${st.id + 1})`;
      nextBtn.addEventListener("click", () => {
        sfx.play("ui_confirm", 0.04);
        enterRaidMode(st.id + 1);
      });
      actionBtns.push(nextBtn);
    }

    resultActions.replaceChildren(...actionBtns);
    resultModal.classList.remove("hidden");
    tutorial?.onStateChanged();
    returnBtn.focus();
  }

  function loadLayoutDraftForSlot(slotIndex: number, announceEmpty = true): void {
    const safeSlot = Math.max(0, Math.min(2, Math.floor(slotIndex)));
    layoutEditingSlot = safeSlot;
    layoutSelected = null;
    layoutMoving = null;
    layoutStashBrush = null;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;

    const activeSlot = Math.max(0, Math.min(2, village.active_layout_slot ?? 0));
    if (safeSlot === activeSlot) {
      draftBuildings = village.buildings.map(cloneBuilding);
      draftTraps = village.traps.map(cloneTrap);
      stashedBuildings = [];
      stashedTraps = [];
      return;
    }

    const slot = village.layout_slots?.[safeSlot];
    if (slot && slot.buildings.length > 0) {
      const savedBPos = new Map(slot.buildings.map((bp) => [bp.id, bp.pos]));
      const savedTPos = new Map(slot.traps.map((tp) => [tp.id, tp.pos]));
      const nextDraftB: PlacedBuildingPayload[] = [];
      const nextStashedB: PlacedBuildingPayload[] = [];
      const nextDraftT: PlacedTrapPayload[] = [];
      const nextStashedT: PlacedTrapPayload[] = [];

      for (const b of village.buildings) {
        const cloned = cloneBuilding(b);
        const savedPos = savedBPos.get(b.id);
        if (
          savedPos &&
          canPlaceInLists(
            nextDraftB,
            nextDraftT,
            savedPos,
            cloned.footprint,
            catalog.grid_width,
            catalog.grid_height,
            null,
            null
          )
        ) {
          cloned.pos = { x: savedPos.x, y: savedPos.y };
          nextDraftB.push(cloned);
        } else {
          nextStashedB.push(cloned);
        }
      }

      for (const t of village.traps) {
        const cloned = cloneTrap(t);
        const savedPos = savedTPos.get(t.id);
        if (
          savedPos &&
          canPlaceInLists(
            nextDraftB,
            nextDraftT,
            savedPos,
            { w: 1, h: 1 },
            catalog.grid_width,
            catalog.grid_height,
            null,
            null
          )
        ) {
          cloned.pos = { x: savedPos.x, y: savedPos.y };
          nextDraftT.push(cloned);
        } else {
          nextStashedT.push(cloned);
        }
      }

      draftBuildings = nextDraftB;
      stashedBuildings = nextStashedB;
      draftTraps = nextDraftT;
      stashedTraps = nextStashedT;

      if (announceEmpty && (nextStashedB.length > 0 || nextStashedT.length > 0)) {
        const missing = nextStashedB.length + nextStashedT.length;
        showToast(
          `Loaded Slot ${safeSlot + 1} (${getLayoutSlotName(safeSlot)}): ${missing} unplaced item${missing === 1 ? "" : "s"} in stash.`
        );
      }
      return;
    }

    draftBuildings = [];
    draftTraps = [];
    stashedBuildings = village.buildings.map(cloneBuilding);
    stashedTraps = village.traps.map(cloneTrap);
    if (announceEmpty) {
      showToast(`Slot ${safeSlot + 1} is empty. Place from stash or click COPY ACTIVE to clone your current layout.`);
    }
  }

  function renderLayoutHud(): void {
    if (!layoutStatusText || !btnLayoutSave || !layoutStashCards || !layoutStashHint) {
      return;
    }
    const activeSlot = Math.max(0, Math.min(2, village.active_layout_slot ?? 0));
    const isEditingActive = layoutEditingSlot === activeSlot;
    const editingName = getLayoutSlotName(layoutEditingSlot);
    const totalB = draftBuildings.length + stashedBuildings.length;
    const totalT = draftTraps.length + stashedTraps.length;
    const hasStashed = stashedBuildings.length > 0 || stashedTraps.length > 0;

    layoutStatusText.textContent = `Slot ${layoutEditingSlot + 1}: ${editingName}${isEditingActive ? " (Active)" : ""} | Placed ${draftBuildings.length}/${totalB} Buildings | ${draftTraps.length}/${totalT} Traps`;

    for (let idx = 0; idx < btnLayoutSlots.length; idx += 1) {
      const slotBtn = btnLayoutSlots[idx];
      if (!slotBtn) {
        continue;
      }
      const isEditing = idx === layoutEditingSlot;
      const isActive = idx === activeSlot;
      const slotName = getLayoutSlotName(idx);
      slotBtn.className = [
        "clash-btn",
        isEditing ? "clash-btn-gold" : "clash-btn-stone",
        "layout-slot-btn",
        "px-2.5",
        "font-num",
        "text-xs",
        isEditing ? "is-editing" : "",
        isActive ? "is-active" : "",
      ]
        .filter((x) => x.length > 0)
        .join(" ");
      slotBtn.setAttribute("aria-pressed", isEditing ? "true" : "false");
      const nameSpan = document.createElement("span");
      nameSpan.textContent = `${idx + 1}: ${slotName}`;
      if (isActive) {
        const badge = document.createElement("span");
        badge.className = "layout-slot-active-badge";
        badge.textContent = "ACTIVE";
        slotBtn.replaceChildren(nameSpan, badge);
      } else {
        slotBtn.replaceChildren(nameSpan);
      }
    }

    btnLayoutSave.disabled = hasStashed;
    btnLayoutSave.textContent = isEditingActive ? "SAVE LAYOUT" : "SAVE & ACTIVATE";
    if (btnLayoutCopyActive) {
      btnLayoutCopyActive.disabled = isEditingActive;
    }
    if (btnLayoutSaveOnly) {
      btnLayoutSaveOnly.classList.toggle("hidden", isEditingActive);
      btnLayoutSaveOnly.disabled = hasStashed;
      btnLayoutSaveOnly.textContent = "SAVE SLOT";
    }

    if (layoutActionBanner && layoutActionBannerText) {
      if (layoutMoving !== null) {
        const isLiveDrag = layoutDraggingTarget !== null;
        btnLayoutCancelAction?.classList.toggle("hidden", isLiveDrag);
        if (layoutMoving.type === "building") {
          const b = draftBuildings.find((item) => item.id === layoutMoving?.id);
          if (b) {
            const lvText = b.level === 0 ? "(Constructing)" : `Lv ${b.level}`;
            layoutActionBannerText.textContent = isLiveDrag
              ? `Dragging ${labelFor(buildingKindName(b.kind))} ${lvText}: Release on an open tile to drop`
              : `Moving ${labelFor(buildingKindName(b.kind))} ${lvText}: Click an open tile to place`;
            layoutActionBanner.classList.remove("hidden");
          } else {
            layoutActionBanner.classList.add("hidden");
          }
        } else {
          const tr = draftTraps.find((item) => item.id === layoutMoving?.id);
          if (tr) {
            layoutActionBannerText.textContent = isLiveDrag
              ? `Dragging ${labelFor(tr.kind)} Lv ${tr.level}: Release on an open tile to drop`
              : `Moving ${labelFor(tr.kind)} Lv ${tr.level}: Click an open tile to place`;
            layoutActionBanner.classList.remove("hidden");
          } else {
            layoutActionBanner.classList.add("hidden");
          }
        }
      } else if (layoutStashBrush !== null) {
        btnLayoutCancelAction?.classList.remove("hidden");
        const activeBrush = layoutStashBrush;
        if (activeBrush.type === "building") {
          const remCount = stashedBuildings.filter(
            (b) => buildingKindName(b.kind) === activeBrush.kindName && b.level === activeBrush.level
          ).length;
          const lvLabel = activeBrush.level === 0 ? "Constructing" : `Lv ${activeBrush.level}`;
          layoutActionBannerText.textContent = `Placing ${labelFor(activeBrush.kindName)} ${lvLabel} (${remCount} left): Click open grass tiles`;
          layoutActionBanner.classList.remove("hidden");
        } else {
          const remCount = stashedTraps.filter(
            (t) => t.kind === activeBrush.kind && t.level === activeBrush.level
          ).length;
          layoutActionBannerText.textContent = `Placing ${labelFor(activeBrush.kind)} Lv ${activeBrush.level} (${remCount} left): Click open grass tiles`;
          layoutActionBanner.classList.remove("hidden");
        }
      } else {
        layoutActionBanner.classList.add("hidden");
      }
    }

    if (layoutSelectionDock && layoutSelSprite && layoutSelTitle && layoutSelSubtitle && layoutSelActions) {
      if (layoutSelected !== null && layoutMoving === null && layoutStashBrush === null) {
        let validSelection = false;
        if (layoutSelected.type === "building") {
          const b = draftBuildings.find((item) => item.id === layoutSelected?.id);
          if (b) {
            validSelection = true;
            const kindName = buildingKindName(b.kind);
            const sp = resolveBuildingSprite(bundle, b.kind, b.level);
            if (sp) {
              layoutSelSprite.src = `./${sp.entry.path}`;
              layoutSelSprite.alt = labelFor(kindName);
            }
            layoutSelTitle.textContent = b.level === 0 ? `${labelFor(kindName)} (Constructing)` : `${labelFor(kindName)} (Lv ${b.level})`;
            layoutSelSubtitle.textContent = `Tile (${b.pos.x}, ${b.pos.y}) | Footprint ${b.footprint.w}x${b.footprint.h}`;
          }
        } else {
          const tr = draftTraps.find((item) => item.id === layoutSelected?.id);
          if (tr) {
            validSelection = true;
            const sp = bundle.sprites.get(spriteKeyForTrap(tr.kind));
            if (sp) {
              layoutSelSprite.src = `./${sp.entry.path}`;
              layoutSelSprite.alt = labelFor(tr.kind);
            }
            layoutSelTitle.textContent = `${labelFor(tr.kind)} (Lv ${tr.level})`;
            layoutSelSubtitle.textContent = `Tile (${tr.pos.x}, ${tr.pos.y}) | Trap 1x1`;
          }
        }

        if (validSelection) {
          const target = layoutSelected;
          const stashBtn = document.createElement("button");
          stashBtn.type = "button";
          stashBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs";
          stashBtn.textContent = "STASH";
          stashBtn.addEventListener("click", () => {
            stashLayoutTarget(target);
          });

          const deselectBtn = document.createElement("button");
          deselectBtn.type = "button";
          deselectBtn.className = "clash-btn clash-btn-stone px-3 font-num text-xs";
          deselectBtn.textContent = "DESELECT";
          deselectBtn.addEventListener("click", () => {
            sfx.play("ui_back", 0.04);
            layoutSelected = null;
            renderLayoutHud();
          });

          layoutSelActions.replaceChildren(stashBtn, deselectBtn);
          layoutSelectionDock.classList.remove("hidden");
        } else {
          layoutSelected = null;
          layoutSelectionDock.classList.add("hidden");
        }
      } else {
        layoutSelectionDock.classList.add("hidden");
      }
    }

    const totalStashed = stashedBuildings.length + stashedTraps.length;
    if (totalStashed === 0) {
      layoutStashHint.textContent = "All buildings and traps placed. Ready to save!";
      const emptyNote = document.createElement("div");
      emptyNote.className = "font-num text-xs text-[#7be6ed] px-2 py-2";
      emptyNote.textContent = "Stash empty. Drag any placed building or trap to move it, click one to stash it, or click Save Layout.";
      layoutStashCards.replaceChildren(emptyNote);
      return;
    }

    layoutStashHint.textContent = `${totalStashed} item${totalStashed === 1 ? "" : "s"} in stash | Click a group to place`;

    interface StashBuildingGroup {
      kindName: string;
      kind: BuildingKindJson;
      level: number;
      count: number;
    }
    const bGroupMap = new Map<string, StashBuildingGroup>();
    for (const b of stashedBuildings) {
      const kn = buildingKindName(b.kind);
      const key = `${kn}::${b.level}`;
      const existing = bGroupMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        bGroupMap.set(key, { kindName: kn, kind: b.kind, level: b.level, count: 1 });
      }
    }
    const catRank = (k: BuildingKindJson): number => {
      if (k === "Core") {
        return 0;
      }
      if (typeof k === "object" && "Storage" in k) {
        return 1;
      }
      if (typeof k === "object" && "Defense" in k) {
        return 2;
      }
      if (typeof k === "object" && "Offense" in k) {
        return 3;
      }
      return 4;
    };
    const bGroups = [...bGroupMap.values()].sort((a, b) => {
      const ra = catRank(a.kind);
      const rb = catRank(b.kind);
      if (ra !== rb) {
        return ra - rb;
      }
      const nameCmp = labelFor(a.kindName).localeCompare(labelFor(b.kindName));
      if (nameCmp !== 0) {
        return nameCmp;
      }
      return a.level - b.level;
    });

    interface StashTrapGroup {
      kind: string;
      level: number;
      count: number;
    }
    const tGroupMap = new Map<string, StashTrapGroup>();
    for (const tr of stashedTraps) {
      const key = `${tr.kind}::${tr.level}`;
      const existing = tGroupMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        tGroupMap.set(key, { kind: tr.kind, level: tr.level, count: 1 });
      }
    }
    const tGroups = [...tGroupMap.values()].sort((a, b) => {
      const nameCmp = labelFor(a.kind).localeCompare(labelFor(b.kind));
      if (nameCmp !== 0) {
        return nameCmp;
      }
      return a.level - b.level;
    });

    const cards: HTMLElement[] = [];

    for (const grp of bGroups) {
      const isActive =
        layoutStashBrush !== null &&
        layoutStashBrush.type === "building" &&
        layoutStashBrush.kindName === grp.kindName &&
        layoutStashBrush.level === grp.level;
      const card = document.createElement("button");
      card.type = "button";
      card.className = isActive ? "layout-stash-card selected" : "layout-stash-card";

      const badge = document.createElement("span");
      badge.className = "stash-count-pill";
      badge.textContent = `x${grp.count}`;
      card.append(badge);

      const sp = resolveBuildingSprite(bundle, grp.kind, grp.level);
      if (sp) {
        const img = document.createElement("img");
        img.src = `./${sp.entry.path}`;
        img.alt = labelFor(grp.kindName);
        img.className = "pixelated w-9 h-9 object-contain";
        card.append(img);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "text-[11px] font-bold text-[#f6efe4] leading-tight text-center";
      nameEl.textContent = labelFor(grp.kindName);
      card.append(nameEl);

      const subEl = document.createElement("div");
      subEl.className = "font-num text-[10px] font-semibold text-[#7be6ed] leading-tight text-center";
      subEl.textContent = grp.level === 0 ? "Building" : `Lv ${grp.level}`;
      card.append(subEl);

      card.addEventListener("click", () => {
        sfx.play("ui_click", 0.04);
        layoutSelected = null;
        layoutMoving = null;
        hoveredBuildingId = null;
        hoveredTrapId = null;
        if (isActive) {
          layoutStashBrush = null;
        } else {
          layoutStashBrush = { type: "building", kindName: grp.kindName, level: grp.level };
        }
        renderLayoutHud();
        updateCanvasCursor();
      });
      cards.push(card);
    }

    for (const grp of tGroups) {
      const isActive =
        layoutStashBrush !== null &&
        layoutStashBrush.type === "trap" &&
        layoutStashBrush.kind === grp.kind &&
        layoutStashBrush.level === grp.level;
      const card = document.createElement("button");
      card.type = "button";
      card.className = isActive ? "layout-stash-card selected" : "layout-stash-card";

      const badge = document.createElement("span");
      badge.className = "stash-count-pill";
      badge.textContent = `x${grp.count}`;
      card.append(badge);

      const sp = bundle.sprites.get(spriteKeyForTrap(grp.kind));
      if (sp) {
        const img = document.createElement("img");
        img.src = `./${sp.entry.path}`;
        img.alt = labelFor(grp.kind);
        img.className = "pixelated w-9 h-9 object-contain";
        card.append(img);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "text-[11px] font-bold text-[#f6efe4] leading-tight text-center";
      nameEl.textContent = labelFor(grp.kind);
      card.append(nameEl);

      const subEl = document.createElement("div");
      subEl.className = "font-num text-[10px] font-semibold text-[#f7d66b] leading-tight text-center";
      subEl.textContent = `Trap Lv ${grp.level}`;
      card.append(subEl);

      card.addEventListener("click", () => {
        sfx.play("ui_click", 0.04);
        layoutSelected = null;
        layoutMoving = null;
        hoveredBuildingId = null;
        hoveredTrapId = null;
        if (isActive) {
          layoutStashBrush = null;
        } else {
          layoutStashBrush = { type: "trap", kind: grp.kind, level: grp.level };
        }
        renderLayoutHud();
        updateCanvasCursor();
      });
      cards.push(card);
    }

    layoutStashCards.replaceChildren(...cards);
  }

  function stashLayoutTarget(target: LayoutTarget): void {
    if (target.type === "building") {
      const idx = draftBuildings.findIndex((b) => b.id === target.id);
      if (idx >= 0) {
        const removed = draftBuildings.splice(idx, 1)[0];
        if (removed) {
          stashedBuildings.push(removed);
        }
      }
    } else {
      const idx = draftTraps.findIndex((t) => t.id === target.id);
      if (idx >= 0) {
        const removed = draftTraps.splice(idx, 1)[0];
        if (removed) {
          stashedTraps.push(removed);
        }
      }
    }
    sfx.play("ui_back", 0.04);
    layoutSelected = null;
    layoutMoving = null;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    renderLayoutHud();
    updateCanvasCursor();
  }

  function enterLayoutMode(): void {
    setAudioMixerOpen(false, false);
    setBuildersPopoverOpen(false, false);
    cancelWallChainDrag(true);
    closeModal(false);
    selectedBuildingId = null;
    movingBuildingId = null;
    selectedBuildRule = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    hoveredWallArrowIdx = null;

    layoutEditingSlot = Math.max(0, Math.min(2, village.active_layout_slot ?? 0));
    loadLayoutDraftForSlot(layoutEditingSlot, false);

    mode = "layout";
    villageHud?.classList.add("hidden");
    raidHud?.classList.add("hidden");
    layoutHud?.classList.remove("hidden");

    sfx.play("panel_open", 0.03);
    renderLayoutHud();
    updateCanvasCursor();
    tutorial?.onStateChanged();
  }

  function exitLayoutMode(playAudio = true): void {
    mode = "base";
    layoutSelected = null;
    layoutMoving = null;
    layoutStashBrush = null;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    layoutHud?.classList.add("hidden");
    villageHud?.classList.remove("hidden");
    if (playAudio) {
      sfx.play("ui_back", 0.03);
    }
    renderVillageHud();
    updateCanvasCursor();
    tutorial?.onStateChanged();
  }

  function saveLayoutDraft(activate = true): void {
    if (stashedBuildings.length > 0 || stashedTraps.length > 0) {
      sfx.play("ui_error", 0.02);
      showToast("Place all stashed buildings and traps before saving", true);
      return;
    }
    try {
      const buildingPlacements = draftBuildings.map((b) => ({ id: b.id, pos: b.pos }));
      const trapPlacements = draftTraps.map((t) => ({ id: t.id, pos: t.pos }));
      const slotName = getLayoutSlotName(layoutEditingSlot);
      village = core.saveLayoutSlot(
        village,
        layoutEditingSlot,
        slotName,
        buildingPlacements,
        trapPlacements,
        activate
      );
      saveVillageLocal(village);
      sfx.play("ui_confirm", 0.04);
      if (activate) {
        showToast(`Saved & activated Slot ${layoutEditingSlot + 1}: ${slotName}!`);
        exitLayoutMode(false);
      } else {
        const activeName = getLayoutSlotName(village.active_layout_slot);
        showToast(`Saved Slot ${layoutEditingSlot + 1}: ${slotName} (kept active ${activeName} layout)`);
        renderLayoutHud();
      }
    } catch (err) {
      sfx.play("ui_error", 0.02);
      showToast(err instanceof Error ? err.message : "Failed to save village layout", true);
    }
  }

  function enterRaidMode(campaignId: number | null): void {
    setAudioMixerOpen(false, false);
    setBuildersPopoverOpen(false, false);
    cancelWallChainDrag(true);
    closeModal(false);
    resultModal?.classList.add("hidden");
    mode = "raid";
    raidModeKind = campaignId === null ? "practice" : "campaign";
    raidTargetCampaignId = campaignId;
    activeSkirmishStage = null;
    skirmishClaimResult = null;
    selectedBuildingId = null;
    movingBuildingId = null;
    selectedBuildRule = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    hoveredWallArrowIdx = null;
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    replayFrameIdx = 0;
    frameAccumMs = 0;
    playing = false;
    timelineVisible = false;
    battleLocked = false;
    raidClaimed = false;
    lastClaimResult = null;
    lastClaimCapped = false;
    endedSnapshot = null;
    resultShown = false;
    resetMilestoneTrackers();

    refreshCoreReports();
    raidTrayCategory = "unit";
    raidBrush = pickInitialRaidBrushForCategory("unit");

    villageHud?.classList.add("hidden");
    layoutHud?.classList.add("hidden");
    raidHud?.classList.remove("hidden");

    const st = campaigns.find((c) => c.id === campaignId);
    if (raidStageTitle) {
      raidStageTitle.textContent = st ? `Stage ${st.id}: ${st.name}` : "Practice Raid on Your Village";
    }
    if (raidStageHint) {
      raidStageHint.textContent = st
        ? st.strategy_hint
        : "Select a trained Unit, Totem, or Transcendent below, then click open grass to deploy your assault strategically.";
    }
    camera = centerCameraOnGrid(canvas!, catalog.grid_width, catalog.grid_height, 1.18);
    bgm.setTrack("battle");
    sfx.play("battle_start", 0.02);
    renderRaidTray();
    updateBattleHudLive();
    updateCanvasCursor();
    tutorial?.onRaidEntered();
  }

  function enterSkirmishMode(stage: SkirmishStagePayload, playBattleStartSfx = true): void {
    setAudioMixerOpen(false, false);
    setBuildersPopoverOpen(false, false);
    cancelWallChainDrag(true);
    closeModal(false);
    resultModal?.classList.add("hidden");
    mode = "raid";
    raidModeKind = "skirmish";
    raidTargetCampaignId = null;
    activeSkirmishStage = stage;
    skirmishClaimResult = null;
    selectedBuildingId = null;
    movingBuildingId = null;
    selectedBuildRule = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    hoveredWallArrowIdx = null;
    raidMarkers = { units: [], transcendents: [], totems: [] };
    replay = null;
    replayFrameIdx = 0;
    frameAccumMs = 0;
    playing = false;
    timelineVisible = false;
    battleLocked = false;
    raidClaimed = false;
    lastClaimResult = null;
    lastClaimCapped = false;
    endedSnapshot = null;
    resultShown = false;
    resetMilestoneTrackers();

    refreshCoreReports();
    raidTrayCategory = "unit";
    raidBrush = pickInitialRaidBrushForCategory("unit");
    if (seedInput) {
      seedInput.value = String(stage.seed);
    }

    villageHud?.classList.add("hidden");
    layoutHud?.classList.add("hidden");
    raidHud?.classList.remove("hidden");

    if (raidStageTitle) {
      raidStageTitle.textContent = `Skirmish: ${stage.name} (Core ${stage.core_level} | ${labelForArchetype(stage.archetype)})`;
    }
    if (raidStageHint) {
      raidStageHint.textContent = `${stage.strategy_hint} | Seed CORE${stage.core_level}-${stage.seed}`;
    }
    camera = centerCameraOnGrid(canvas!, catalog.grid_width, catalog.grid_height, 1.18);
    bgm.setTrack("battle");
    if (playBattleStartSfx) {
      sfx.play("battle_start", 0.02);
    }
    renderRaidTray();
    updateBattleHudLive();
    updateCanvasCursor();
    tutorial?.onRaidEntered();
  }

  function returnToVillage(): void {
    setAudioMixerOpen(false, false);
    setBuildersPopoverOpen(false, false);
    cancelWallChainDrag(true);
    resultModal?.classList.add("hidden");
    mode = "base";
    raidModeKind = "practice";
    activeSkirmishStage = null;
    skirmishClaimResult = null;
    playing = false;
    replay = null;
    resultShown = false;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    raidHud?.classList.add("hidden");
    layoutHud?.classList.add("hidden");
    villageHud?.classList.remove("hidden");
    updateSkirmishHudButtons();
    camera = centerCameraOnGrid(canvas!, catalog.grid_width, catalog.grid_height, 1.2);
    bgm.setTrack("village");
    renderVillageHud();
    updateCanvasCursor();
    tutorial?.onReturnedToVillage();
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
        attacker_army_capacity: villageLimits.army_capacity,
        attacker_bench: village.bench,
        attacker_army_comp: village.army_comp,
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

  document.getElementById("btn-open-attack")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("attack");
    tutorial?.onAttackModalOpened();
  });
  btnOpenArmy?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    armyModalTab = "army";
    openModal("army");
  });
  document.getElementById("btn-open-shop")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("shop");
    tutorial?.onShopOpened();
  });
  document.getElementById("btn-open-layout")?.addEventListener("click", () => {
    enterLayoutMode();
  });
  document.getElementById("btn-open-settings")?.addEventListener("click", () => {
    sfx.play("panel_open", 0.03);
    openModal("settings");
  });

  document.getElementById("btn-layout-remove-all")?.addEventListener("click", () => {
    if (draftBuildings.length === 0 && draftTraps.length === 0) {
      return;
    }
    sfx.play("ui_back", 0.03);
    stashedBuildings.push(...draftBuildings);
    stashedTraps.push(...draftTraps);
    draftBuildings = [];
    draftTraps = [];
    layoutSelected = null;
    layoutMoving = null;
    layoutStashBrush = null;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    showToast("Moved all buildings and traps to stash");
    renderLayoutHud();
    updateCanvasCursor();
  });
  for (let idx = 0; idx < btnLayoutSlots.length; idx += 1) {
    btnLayoutSlots[idx]?.addEventListener("click", () => {
      if (mode !== "layout" || idx === layoutEditingSlot) {
        return;
      }
      sfx.play("ui_click", 0.04);
      loadLayoutDraftForSlot(idx, true);
      renderLayoutHud();
      updateCanvasCursor();
    });
  }
  btnLayoutCopyActive?.addEventListener("click", () => {
    if (mode !== "layout") {
      return;
    }
    sfx.play("ui_confirm", 0.04);
    draftBuildings = village.buildings.map(cloneBuilding);
    draftTraps = village.traps.map(cloneTrap);
    stashedBuildings = [];
    stashedTraps = [];
    layoutSelected = null;
    layoutMoving = null;
    layoutStashBrush = null;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    hoveredBuildingId = null;
    hoveredTrapId = null;
    showToast(`Copied active layout into Slot ${layoutEditingSlot + 1} (${getLayoutSlotName(layoutEditingSlot)}) draft`);
    renderLayoutHud();
    updateCanvasCursor();
  });
  document.getElementById("btn-layout-reset")?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    loadLayoutDraftForSlot(layoutEditingSlot, false);
    showToast(`Reset draft to Slot ${layoutEditingSlot + 1} (${getLayoutSlotName(layoutEditingSlot)})`);
    renderLayoutHud();
    updateCanvasCursor();
  });
  document.getElementById("btn-layout-cancel")?.addEventListener("click", () => {
    exitLayoutMode(true);
  });
  btnLayoutSaveOnly?.addEventListener("click", () => {
    saveLayoutDraft(false);
  });
  btnLayoutSave?.addEventListener("click", () => {
    saveLayoutDraft(true);
  });
  btnEnterFullscreenLandscape?.addEventListener("click", () => {
    sfx.play("ui_confirm", 0.04);
    void enterFullscreenLandscape();
  });
  btnDismissPortraitOverlay?.addEventListener("click", () => {
    unlockAudio();
    sfx.play("ui_click", 0.04);
    document.body.classList.add("portrait-bypass");
  });
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    deferredInstallPrompt = ev as BeforeInstallPromptEvent;
    if (activeModal === "settings") {
      renderActiveModal();
    }
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (activeModal === "settings") {
      renderActiveModal();
    }
    showToast("Liege of Swarms installed!");
  });
  btnLayoutCancelAction?.addEventListener("click", () => {
    sfx.play("ui_back", 0.03);
    layoutMoving = null;
    layoutStashBrush = null;
    renderLayoutHud();
    updateCanvasCursor();
  });
  document.getElementById("btn-close-modal")?.addEventListener("click", () => closeModal(true));
  modalBackdrop?.addEventListener("click", (ev) => {
    if (ev.target === modalBackdrop) {
      closeModal(true);
    }
  });

  const handleToggleSfx = (): void => {
    unlockAudio();
    if (sfx.isMuted() && sfx.getVolume() <= 0) {
      sfx.setVolume(0.75);
    }
    const muted = sfx.toggleMute();
    syncAudioButtons();
    if (!muted) {
      sfx.play("ui_confirm", 0.03);
    }
  };
  btnToggleSfx?.addEventListener("click", handleToggleSfx);
  btnRaidSfx?.addEventListener("click", handleToggleSfx);
  mixerSfxToggle?.addEventListener("click", handleToggleSfx);

  const handleToggleBgm = (): void => {
    unlockAudio();
    if (bgm.isMuted() && bgm.getVolume() <= 0) {
      bgm.setVolume(0.45);
    }
    const muted = bgm.toggleMute();
    syncAudioButtons();
    sfx.play(muted ? "ui_back" : "ui_confirm", 0.03);
  };
  btnToggleBgm?.addEventListener("click", handleToggleBgm);
  btnRaidBgm?.addEventListener("click", handleToggleBgm);
  mixerBgmToggle?.addEventListener("click", handleToggleBgm);

  const handleToggleAudioMixer = (): void => {
    unlockAudio();
    setAudioMixerOpen(!audioMixerOpen, true);
  };
  btnOpenAudio?.addEventListener("click", handleToggleAudioMixer);
  btnRaidAudio?.addEventListener("click", handleToggleAudioMixer);
  btnCloseAudioMixer?.addEventListener("click", () => {
    setAudioMixerOpen(false, true);
  });

  btnOpenBuilders?.addEventListener("click", () => {
    unlockAudio();
    setBuildersPopoverOpen(!buildersPopoverOpen, true);
  });
  btnCloseBuildersPopover?.addEventListener("click", () => {
    setBuildersPopoverOpen(false, true);
  });

  mixerBgmSlider?.addEventListener("input", () => {
    const pct = Number(mixerBgmSlider.value);
    unlockAudio();
    bgm.setVolume(pct / 100);
    if (pct > 0 && bgm.isMuted()) {
      bgm.setMuted(false);
    }
    syncAudioButtons();
  });

  mixerSfxSlider?.addEventListener("input", () => {
    const pct = Number(mixerSfxSlider.value);
    unlockAudio();
    if (pct > 0 && sfx.isMuted()) {
      sfx.setMuted(false);
    }
    sfx.setVolume(pct / 100);
    syncAudioButtons();
  });
  mixerSfxSlider?.addEventListener("change", () => {
    unlockAudio();
    if (!sfx.isMuted() && sfx.getVolume() > 0) {
      sfx.play("ui_click", 0.03);
    }
  });

  document.addEventListener("pointerdown", (ev) => {
    const target = ev.target as Node | null;
    if (!target) {
      return;
    }
    if (audioMixerOpen) {
      if (
        !audioMixerPopover?.contains(target) &&
        !btnOpenAudio?.contains(target) &&
        !btnRaidAudio?.contains(target)
      ) {
        setAudioMixerOpen(false, false);
      }
    }
    if (buildersPopoverOpen) {
      const isTriggerEl = target instanceof Element && target.closest('[data-builders-trigger="true"]') !== null;
      if (!buildersPopover?.contains(target) && !btnOpenBuilders?.contains(target) && !isTriggerEl) {
        setBuildersPopoverOpen(false, false);
      }
    }
  });

  const btnZoomIn = document.getElementById("btn-zoom-in") as HTMLButtonElement | null;
  const btnZoomOut = document.getElementById("btn-zoom-out") as HTMLButtonElement | null;
  const btnLayoutZoomIn = document.getElementById("btn-layout-zoom-in") as HTMLButtonElement | null;
  const btnLayoutZoomOut = document.getElementById("btn-layout-zoom-out") as HTMLButtonElement | null;

  function syncZoomButtons(): void {
    const minZoom = getEffectiveMinZoom(canvas!, catalog.grid_width, catalog.grid_height);
    const atMin = camera.zoom <= minZoom + 0.005;
    const atMax = camera.zoom >= MAX_CAMERA_ZOOM - 0.005;
    if (btnZoomOut) {
      btnZoomOut.disabled = atMin;
    }
    if (btnLayoutZoomOut) {
      btnLayoutZoomOut.disabled = atMin;
    }
    if (btnZoomIn) {
      btnZoomIn.disabled = atMax;
    }
    if (btnLayoutZoomIn) {
      btnLayoutZoomIn.disabled = atMax;
    }
  }

  btnCancelPlacement?.addEventListener("click", () => {
    sfx.play("ui_back", 0.03);
    cancelWallChainDrag(true);
    selectedBuildRule = null;
    movingBuildingId = null;
    renderVillageHud();
    updateCanvasCursor();
  });

  const handleZoomIn = (): void => {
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
    syncZoomButtons();
  };
  const handleZoomOut = (): void => {
    sfx.play("ui_click", 0.04);
    const minZoom = getEffectiveMinZoom(canvas, catalog.grid_width, catalog.grid_height);
    camera = zoomCameraAt(
      canvas,
      camera,
      Math.max(minZoom, Number((camera.zoom - 0.25).toFixed(2))),
      canvas.width / 2,
      canvas.height / 2,
      catalog.grid_width,
      catalog.grid_height
    );
    syncZoomButtons();
  };
  const handleResetCam = (): void => {
    sfx.play("ui_click", 0.04);
    camera = centerCameraOnGrid(canvas, catalog.grid_width, catalog.grid_height, 1.2);
    syncZoomButtons();
  };

  btnZoomIn?.addEventListener("click", handleZoomIn);
  btnZoomOut?.addEventListener("click", handleZoomOut);
  document.getElementById("btn-reset-cam")?.addEventListener("click", handleResetCam);
  btnLayoutZoomIn?.addEventListener("click", handleZoomIn);
  btnLayoutZoomOut?.addEventListener("click", handleZoomOut);
  document.getElementById("btn-layout-reset-cam")?.addEventListener("click", handleResetCam);
  syncZoomButtons();

  document.getElementById("btn-end-battle")?.addEventListener("click", () => {
    if (raidMarkers.units.length === 0 && raidMarkers.transcendents.length === 0) {
      sfx.play("ui_back", 0.03);
      returnToVillage();
      return;
    }
    showBattleResultModal(true);
  });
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
    skirmishClaimResult = null;
    lastClaimCapped = false;
    endedSnapshot = null;
    resultShown = false;
    resetMilestoneTrackers();
    raidBrush = pickInitialRaidBrushForCategory(raidTrayCategory);
    renderRaidTray();
    updateBattleHudLive();
  });
  btnNextSkirmish?.addEventListener("click", () => {
    if (
      mode !== "raid" ||
      raidModeKind !== "skirmish" ||
      !activeSkirmishStage ||
      battleLocked ||
      raidMarkers.units.length > 0 ||
      raidMarkers.transcendents.length > 0 ||
      raidMarkers.totems.length > 0
    ) {
      return;
    }
    const curStage = activeSkirmishStage;
    try {
      village = core.payScout(village, curStage.core_level);
      saveVillageLocal(village);
      const nextSeed = Math.floor(Math.random() * 900000) + 100000;
      skirmishSeedValue = nextSeed;
      const nextStage = core.generateSkirmish(nextSeed, curStage.core_level, selectedSkirmishArchetype);
      enterSkirmishMode(nextStage, false);
      sfx.play("ui_confirm", 0.04);
      showToast(`Scouted ${nextStage.name} (-${curStage.scout_cost_gold} Swarm Tokens)`);
    } catch (err) {
      sfx.play("ui_error", 0.02);
      showToast(err instanceof Error ? err.message : "Not enough Swarm Tokens to scout next base", true);
    }
  });
  btnCopySkirmishSeed?.addEventListener("click", async () => {
    if (!activeSkirmishStage) {
      return;
    }
    const code = `CORE${activeSkirmishStage.core_level}-${activeSkirmishStage.seed}`;
    sfx.play("ui_confirm", 0.03);
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied Skirmish seed ${code}`);
    } catch {
      showToast(`Skirmish seed: ${code}`);
    }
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
    raidBrush = pickInitialRaidBrushForCategory("unit");
    renderRaidTray();
  });
  trayTabTranscendents?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    raidTrayCategory = "transcendent";
    raidBrush = pickInitialRaidBrushForCategory("transcendent");
    renderRaidTray();
  });
  trayTabTotems?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    raidTrayCategory = "totem";
    raidBrush = pickInitialRaidBrushForCategory("totem");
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
    const speeds = [1, 2, 4, 8];
    const idx = speeds.indexOf(playbackSpeed);
    playbackSpeed = speeds[(idx + 1) % speeds.length] ?? 1;
    updateBattleHudLive();
  });
  btnToggleTimeline?.addEventListener("click", () => {
    sfx.play("ui_click", 0.04);
    timelineVisible = !timelineVisible;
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

  const handleGestureUnlock = (): void => {
    unlockAudio();
    if (bgm.isMuted() || bgm.isPlayingCurrent()) {
      window.removeEventListener("pointerdown", handleGestureUnlock);
      window.removeEventListener("keydown", handleGestureUnlock);
    }
  };
  window.addEventListener("pointerdown", handleGestureUnlock);
  window.addEventListener("keydown", handleGestureUnlock);
  window.addEventListener("resize", () => {
    resizeCanvas(true);
    positionAudioMixer();
    positionBuildersPopover();
    syncZoomButtons();
  });
  window.addEventListener("orientationchange", () => {
    window.setTimeout(() => {
      resizeCanvas(true);
      positionAudioMixer();
      positionBuildersPopover();
      syncZoomButtons();
    }, 150);
  });

  canvas.addEventListener("pointerdown", (ev) => {
    unlockAudio();
    if (ev.pointerType === "touch") {
      activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (!canvas.hasPointerCapture(ev.pointerId)) {
        try {
          canvas.setPointerCapture(ev.pointerId);
        } catch {
        }
      }
      if (activeTouches.size >= 2) {
        isDragging = false;
        dragMoved = false;
        activePointerId = null;
        if (wallChainDrag !== null) {
          wallChainDrag = null;
          hoveredWallArrowIdx = null;
          renderPlacementBanner();
          renderContextDock();
        }
        if (layoutDraggingTarget !== null || layoutDragCandidate !== null) {
          layoutMoving = null;
          layoutDraggingTarget = null;
          layoutDragCandidate = null;
          renderLayoutHud();
        }
        beginPinchBaseline();
        updateCanvasCursor();
        return;
      }
      if (isPinching || pinchEndedGuard) {
        return;
      }
    }
    if (ev.button !== 0 || activePointerId !== null) {
      return;
    }
    if (mode === "base") {
      const handles = computeWallExtendHandles();
      if (handles) {
        const hitArrowIdx = pickWallArrowAtScreen(canvas, camera, handles, ev.clientX, ev.clientY);
        if (hitArrowIdx !== null) {
          const chosenDir = handles.dirs[hitArrowIdx];
          const wallInfo = getWallBuildInfo();
          if (chosenDir && wallInfo && wallInfo.maxBuildable > 0) {
            const tileFloat = screenToTileFloat(canvas, camera, ev.clientX, ev.clientY);
            const ghost = computeWallChainFromAnchor(
              handles.anchorPos,
              chosenDir.dx,
              chosenDir.dy,
              tileFloat,
              wallInfo.maxBuildable,
              wallInfo.unitCostGold + wallInfo.unitCostElixir
            );
            const validCount = ghost.tiles.filter((t) => t.valid).length;
            wallChainDrag = {
              source: "arrow",
              anchorPos: handles.anchorPos,
              dirDx: chosenDir.dx,
              dirDy: chosenDir.dy,
              ghost,
              lastValidCount: validCount,
            };
            activePointerId = ev.pointerId;
            isDragging = true;
            dragMoved = false;
            dragStartX = ev.clientX;
            dragStartY = ev.clientY;
            hoveredWallArrowIdx = hitArrowIdx;
            hoveredBuildingId = null;
            canvas.setPointerCapture(ev.pointerId);
            sfx.play("ui_click", 0.05);
            renderContextDock();
            renderPlacementBanner();
            updateCanvasCursor();
            return;
          }
        }
      } else if (selectedBuildRule?.kind === "Wall") {
        const tileFloat = screenToTileFloat(canvas, camera, ev.clientX, ev.clientY);
        const startPos = centeredTileForFootprint(tileFloat, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height);
        const wallInfo = getWallBuildInfo();
        if (
          isNearGrid(tileFloat) &&
          wallInfo &&
          wallInfo.maxBuildable > 0 &&
          canPlaceLocally(village, startPos, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height, null)
        ) {
          const computed = computeShopWallChain(
            startPos,
            tileFloat,
            wallInfo.maxBuildable,
            wallInfo.unitCostGold + wallInfo.unitCostElixir
          );
          const validCount = computed.ghost.tiles.filter((t) => t.valid).length;
          wallChainDrag = {
            source: "shop",
            anchorPos: startPos,
            dirDx: computed.dirDx,
            dirDy: computed.dirDy,
            ghost: computed.ghost,
            lastValidCount: validCount,
          };
          activePointerId = ev.pointerId;
          isDragging = true;
          dragMoved = false;
          dragStartX = ev.clientX;
          dragStartY = ev.clientY;
          hoveredBuildingId = null;
          canvas.setPointerCapture(ev.pointerId);
          sfx.play("ui_click", 0.05);
          renderPlacementBanner();
          updateCanvasCursor();
          return;
        }
      }
    }
    activePointerId = ev.pointerId;
    isDragging = true;
    dragMoved = false;
    dragStartX = ev.clientX;
    dragStartY = ev.clientY;
    camStartX = camera.offsetX;
    camStartY = camera.offsetY;
    layoutDragCandidate = null;
    layoutDraggingTarget = null;
    if (mode === "layout" && layoutMoving === null && layoutStashBrush === null) {
      const draftMap = activeMapVillage();
      const hitB = pickBuildingAtScreen(canvas, camera, bundle, draftMap, ev.clientX, ev.clientY);
      if (hitB) {
        layoutDragCandidate = { type: "building", id: hitB.id };
      } else {
        const hitT = pickTrapAtScreen(canvas, camera, draftMap, ev.clientX, ev.clientY);
        if (hitT) {
          layoutDragCandidate = { type: "trap", id: hitT.id };
        }
      }
    }
    canvas.setPointerCapture(ev.pointerId);
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "touch" && activeTouches.has(ev.pointerId)) {
      activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (activeTouches.size >= 2) {
        const pts = [...activeTouches.values()];
        const p0 = pts[0];
        const p1 = pts[1];
        if (p0 && p1) {
          const curMidX = (p0.x + p1.x) / 2;
          const curMidY = (p0.y + p1.y) / 2;
          const curDist = Math.max(10, Math.hypot(p1.x - p0.x, p1.y - p0.y));
          const rect = canvas.getBoundingClientRect();
          const scaleX = canvas.width / Math.max(1, rect.width);
          const scaleY = canvas.height / Math.max(1, rect.height);
          const totalPanDx = (curMidX - pinchStartMidX) * scaleX;
          const totalPanDy = (curMidY - pinchStartMidY) * scaleY;
          const baseCam: GridCamera = clampCamera(
            canvas,
            {
              zoom: pinchStartZoom,
              offsetX: Math.round(pinchStartOffsetX + totalPanDx),
              offsetY: Math.round(pinchStartOffsetY + totalPanDy),
            },
            catalog.grid_width,
            catalog.grid_height
          );
          const anchorX = (curMidX - rect.left) * scaleX;
          const anchorY = (curMidY - rect.top) * scaleY;
          const minZoom = getEffectiveMinZoom(canvas, catalog.grid_width, catalog.grid_height);
          const rawZoom = pinchStartZoom * (curDist / Math.max(10, pinchStartDist));
          const targetZoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, rawZoom));
          camera = zoomCameraAt(
            canvas,
            baseCam,
            targetZoom,
            anchorX,
            anchorY,
            catalog.grid_width,
            catalog.grid_height
          );
          syncZoomButtons();
        }
        return;
      }
      if (isPinching || pinchEndedGuard) {
        return;
      }
    }
    if (isDragging && ev.pointerId !== activePointerId) {
      return;
    }
    hoverTileFloat = screenToTileFloat(canvas, camera, ev.clientX, ev.clientY);
    hoverTile = {
      x: Math.floor(hoverTileFloat.x),
      y: Math.floor(hoverTileFloat.y),
    };
    if (isDragging && mode === "base" && wallChainDrag !== null) {
      const wallInfo = getWallBuildInfo();
      if (wallInfo && wallInfo.maxBuildable > 0) {
        const unitCost = wallInfo.unitCostGold + wallInfo.unitCostElixir;
        if (wallChainDrag.source === "arrow") {
          const relX = hoverTileFloat.x - (wallChainDrag.anchorPos.x + 0.5);
          const relY = hoverTileFloat.y - (wallChainDrag.anchorPos.y + 0.5);
          const along = relX * wallChainDrag.dirDx + relY * wallChainDrag.dirDy;
          const perp = wallChainDrag.dirDx !== 0 ? relY : relX;
          if (Math.abs(perp) > Math.abs(along) + 0.35 || along < 0.25) {
            if (Math.abs(relX) >= 0.45 || Math.abs(relY) >= 0.45) {
              const candDx = Math.abs(relX) >= Math.abs(relY) ? (relX >= 0 ? 1 : -1) : 0;
              const candDy = Math.abs(relX) >= Math.abs(relY) ? 0 : relY >= 0 ? 1 : -1;
              if (candDx !== wallChainDrag.dirDx || candDy !== wallChainDrag.dirDy) {
                const candTile: GridPos = {
                  x: wallChainDrag.anchorPos.x + candDx,
                  y: wallChainDrag.anchorPos.y + candDy,
                };
                if (canPlaceLocally(village, candTile, { w: 1, h: 1 }, catalog.grid_width, catalog.grid_height, null)) {
                  wallChainDrag.dirDx = candDx;
                  wallChainDrag.dirDy = candDy;
                }
              }
            }
          }
          wallChainDrag.ghost = computeWallChainFromAnchor(
            wallChainDrag.anchorPos,
            wallChainDrag.dirDx,
            wallChainDrag.dirDy,
            hoverTileFloat,
            wallInfo.maxBuildable,
            unitCost
          );
        } else {
          const computed = computeShopWallChain(
            wallChainDrag.anchorPos,
            hoverTileFloat,
            wallInfo.maxBuildable,
            unitCost
          );
          wallChainDrag.dirDx = computed.dirDx;
          wallChainDrag.dirDy = computed.dirDy;
          wallChainDrag.ghost = computed.ghost;
        }
        const nextValidCount = wallChainDrag.ghost.tiles.filter((t) => t.valid).length;
        if (nextValidCount !== wallChainDrag.lastValidCount) {
          wallChainDrag.lastValidCount = nextValidCount;
          renderPlacementBanner();
        }
      }
      updateCanvasCursor();
      return;
    }
    if (isDragging) {
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragMoved = true;
      }
      if (mode === "layout" && layoutDragCandidate !== null) {
        if (dragMoved && layoutDraggingTarget === null) {
          layoutDraggingTarget = layoutDragCandidate;
          layoutSelected = layoutDragCandidate;
          layoutMoving = layoutDragCandidate;
          hoveredBuildingId = null;
          hoveredTrapId = null;
          sfx.play("building_select", 0.05);
          renderLayoutHud();
        }
      } else if (dragMoved) {
        hoveredBuildingId = null;
        hoveredTrapId = null;
        hoveredWallArrowIdx = null;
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
    if (!(isDragging && dragMoved)) {
      if (mode === "base" && movingBuildingId === null && selectedBuildRule === null) {
        const handles = computeWallExtendHandles();
        const hitArrow = handles ? pickWallArrowAtScreen(canvas, camera, handles, ev.clientX, ev.clientY) : null;
        hoveredWallArrowIdx = hitArrow;
        if (hitArrow !== null) {
          hoveredBuildingId = null;
          hoveredTrapId = null;
        } else {
          const hitB = pickBuildingAtScreen(canvas, camera, bundle, village, ev.clientX, ev.clientY);
          hoveredBuildingId = hitB ? hitB.id : null;
          hoveredTrapId = null;
        }
      } else if (mode === "layout" && layoutMoving === null && layoutStashBrush === null) {
        hoveredWallArrowIdx = null;
        const draftMap = activeMapVillage();
        const hitB = pickBuildingAtScreen(canvas, camera, bundle, draftMap, ev.clientX, ev.clientY);
        if (hitB) {
          hoveredBuildingId = hitB.id;
          hoveredTrapId = null;
        } else {
          hoveredBuildingId = null;
          const hitT = pickTrapAtScreen(canvas, camera, draftMap, ev.clientX, ev.clientY);
          hoveredTrapId = hitT ? hitT.id : null;
        }
      } else {
        hoveredWallArrowIdx = null;
        hoveredBuildingId = null;
        hoveredTrapId = null;
      }
    }
    updateCanvasCursor();
  });

  canvas.addEventListener("pointerleave", () => {
    if (!isDragging) {
      hoverTile = null;
      hoverTileFloat = null;
      hoveredBuildingId = null;
      hoveredTrapId = null;
      hoveredWallArrowIdx = null;
      updateCanvasCursor();
    }
  });

  canvas.addEventListener("lostpointercapture", (ev) => {
    if (ev.pointerType === "touch" && activeTouches.has(ev.pointerId)) {
      activeTouches.delete(ev.pointerId);
      if (activeTouches.size >= 2) {
        beginPinchBaseline();
      } else {
        isPinching = false;
        if (activeTouches.size === 0) {
          pinchEndedGuard = false;
        }
      }
      updateCanvasCursor();
    }
  });

  window.addEventListener("blur", () => {
    resetTouchGestureState();
    isDragging = false;
    dragMoved = false;
    activePointerId = null;
  });

  canvas.addEventListener("pointercancel", (ev) => {
    if (ev.pointerType === "touch") {
      activeTouches.delete(ev.pointerId);
      if (canvas.hasPointerCapture(ev.pointerId)) {
        canvas.releasePointerCapture(ev.pointerId);
      }
      if (isPinching || pinchEndedGuard) {
        if (activeTouches.size >= 2) {
          beginPinchBaseline();
        } else {
          isPinching = false;
          if (activeTouches.size === 0) {
            pinchEndedGuard = false;
          }
        }
        activePointerId = null;
        isDragging = false;
        dragMoved = false;
        updateCanvasCursor();
        return;
      }
    }
    if (!isDragging || ev.pointerId !== activePointerId) {
      return;
    }
    activePointerId = null;
    isDragging = false;
    dragMoved = false;
    if (wallChainDrag !== null) {
      wallChainDrag = null;
      hoveredWallArrowIdx = null;
      renderPlacementBanner();
      renderContextDock();
    }
    if (layoutDraggingTarget !== null) {
      layoutMoving = null;
      layoutDraggingTarget = null;
      layoutDragCandidate = null;
      renderLayoutHud();
    } else {
      layoutDragCandidate = null;
    }
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
    updateCanvasCursor();
  });

  canvas.addEventListener("pointerup", (ev) => {
    if (ev.pointerType === "touch") {
      activeTouches.delete(ev.pointerId);
      if (isPinching || pinchEndedGuard) {
        if (canvas.hasPointerCapture(ev.pointerId)) {
          canvas.releasePointerCapture(ev.pointerId);
        }
        if (activeTouches.size >= 2) {
          beginPinchBaseline();
        } else {
          isPinching = false;
          if (activeTouches.size === 0) {
            pinchEndedGuard = false;
          }
        }
        activePointerId = null;
        isDragging = false;
        dragMoved = false;
        updateCanvasCursor();
        return;
      }
    }
    if (!isDragging || ev.pointerId !== activePointerId) {
      return;
    }
    activePointerId = null;
    isDragging = false;
    const wasDragMoved = dragMoved;
    dragMoved = false;
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
    if (mode === "base" && wallChainDrag !== null) {
      const finishedDrag = wallChainDrag;
      wallChainDrag = null;
      hoveredWallArrowIdx = null;
      commitWallChainDrag(finishedDrag);
      return;
    }
    const tileFloat = screenToTileFloat(canvas, camera, ev.clientX, ev.clientY);
    const tile = {
      x: Math.floor(tileFloat.x),
      y: Math.floor(tileFloat.y),
    };
    const nearGrid = isNearGrid(tileFloat);

    if (mode === "layout" && layoutDraggingTarget !== null) {
      const dropped = layoutDraggingTarget;
      layoutDraggingTarget = null;
      layoutDragCandidate = null;
      layoutMoving = null;
      if (!nearGrid) {
        sfx.play("ui_error", 0.02);
        showToast("Cannot drop outside the village grid", true);
        renderLayoutHud();
        updateCanvasCursor();
        return;
      }
      if (dropped.type === "building") {
        const targetB = draftBuildings.find((b) => b.id === dropped.id);
        if (targetB) {
          const snappedPos = centeredTileForFootprint(
            tileFloat,
            targetB.footprint,
            catalog.grid_width,
            catalog.grid_height
          );
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            targetB.footprint,
            catalog.grid_width,
            catalog.grid_height,
            targetB.id,
            null
          );
          if (valid) {
            targetB.pos = snappedPos;
            layoutSelected = { type: "building", id: targetB.id };
            sfx.play("building_move", 0.05);
          } else {
            sfx.play("ui_error", 0.02);
            showToast("Cannot drop here (collision or out of bounds)", true);
          }
        }
      } else {
        const targetT = draftTraps.find((t) => t.id === dropped.id);
        if (targetT) {
          const fp: Footprint = { w: 1, h: 1 };
          const snappedPos = centeredTileForFootprint(tileFloat, fp, catalog.grid_width, catalog.grid_height);
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            fp,
            catalog.grid_width,
            catalog.grid_height,
            null,
            targetT.id
          );
          if (valid) {
            targetT.pos = snappedPos;
            layoutSelected = { type: "trap", id: targetT.id };
            sfx.play("building_move", 0.05);
          } else {
            sfx.play("ui_error", 0.02);
            showToast("Cannot drop trap here (collision or out of bounds)", true);
          }
        }
      }
      renderLayoutHud();
      updateCanvasCursor();
      return;
    }

    layoutDragCandidate = null;
    if (wasDragMoved) {
      updateCanvasCursor();
      return;
    }

    if (mode === "base") {
      if (movingBuildingId !== null) {
        if (!nearGrid) {
          sfx.play("ui_error", 0.02);
          showToast("Cannot move outside the village grid", true);
          return;
        }
        const targetB = village.buildings.find((b) => b.id === movingBuildingId);
        if (!targetB) {
          movingBuildingId = null;
          renderVillageHud();
          updateCanvasCursor();
          return;
        }
        const snappedPos = centeredTileForFootprint(
          tileFloat,
          targetB.footprint,
          catalog.grid_width,
          catalog.grid_height
        );
        try {
          village = core.moveBuilding(village, targetB.id, snappedPos);
          saveVillageLocal(village);
          sfx.play("building_move", 0.05);
          selectedBuildingId = targetB.id;
          movingBuildingId = null;
          showToast(`Moved ${labelFor(buildingKindName(targetB.kind))} to (${snappedPos.x}, ${snappedPos.y})`);
          renderVillageHud();
          updateCanvasCursor();
        } catch {
          sfx.play("ui_error", 0.02);
          showToast("Cannot move here (collision or out of bounds)", true);
        }
      } else if (selectedBuildRule) {
        if (!nearGrid) {
          sfx.play("ui_error", 0.02);
          showToast("Place buildings inside the village grid", true);
          return;
        }
        const rule = selectedBuildRule;
        const isWall = rule.build_secs === 0;
        const bId = isWall ? 0 : freeBuilderId(village);
        if (!isWall && bId === null) {
          sfx.play("ui_error", 0.02);
          showToast("No free builders available", true);
          selectedBuildRule = null;
          renderVillageHud();
          updateCanvasCursor();
          return;
        }
        const snappedPos = centeredTileForFootprint(
          tileFloat,
          rule.footprint,
          catalog.grid_width,
          catalog.grid_height
        );
        const candidate: PlacedBuildingPayload = {
          id: nextBuildingId(village),
          kind: rule.kind,
          level: isWall ? 1 : 0,
          pos: snappedPos,
          footprint: rule.footprint,
          orb_mode: "SingleRamping",
        };
        try {
          village = core.buildBuilding(nowSecs, village, bId ?? 0, candidate);
          saveVillageLocal(village);
          sfx.play(isWall ? "building_place" : "upgrade_start", 0.05);
          selectedBuildingId = candidate.id;
          if (isWall) {
            const nextOwned = countOwnedBuildings(village, rule.kind);
            const maxCap = maxCountAtCore(rule, village.core_level);
            const canBuildMore =
              nextOwned < maxCap && village.gold >= rule.build_gold && village.elixir >= rule.build_elixir;
            if (!canBuildMore) {
              selectedBuildRule = null;
            }
          } else {
            selectedBuildRule = null;
          }
          const name = labelFor(buildingKindName(candidate.kind));
          showToast(
            isWall
              ? `Built ${name} at (${snappedPos.x}, ${snappedPos.y})`
              : `Constructing ${name} (${formatDuration(rule.build_secs)})`
          );
          renderVillageHud();
          updateCanvasCursor();
          tutorial?.onBuildingPlaced();
        } catch (err) {
          sfx.play("ui_error", 0.02);
          showToast(err instanceof Error ? err.message : "Cannot build here (check tile, resources, or cap)", true);
        }
      } else {
        const hit = pickBuildingAtScreen(canvas, camera, bundle, village, ev.clientX, ev.clientY);
        if (hit) {
          selectedBuildingId = hit.id;
          sfx.play("building_select", 0.06);
        } else {
          selectedBuildingId = null;
        }
        renderContextDock();
        updateCanvasCursor();
      }
    } else if (mode === "layout") {
      if (layoutMoving !== null) {
        if (!nearGrid) {
          sfx.play("ui_error", 0.02);
          showToast("Cannot move outside the village grid", true);
          return;
        }
        if (layoutMoving.type === "building") {
          const targetB = draftBuildings.find((b) => b.id === layoutMoving?.id);
          if (!targetB) {
            layoutMoving = null;
            renderLayoutHud();
            updateCanvasCursor();
            return;
          }
          const snappedPos = centeredTileForFootprint(
            tileFloat,
            targetB.footprint,
            catalog.grid_width,
            catalog.grid_height
          );
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            targetB.footprint,
            catalog.grid_width,
            catalog.grid_height,
            targetB.id,
            null
          );
          if (!valid) {
            sfx.play("ui_error", 0.02);
            showToast("Cannot move here (collision or out of bounds)", true);
            return;
          }
          targetB.pos = snappedPos;
          layoutSelected = { type: "building", id: targetB.id };
          layoutMoving = null;
          sfx.play("building_move", 0.05);
          renderLayoutHud();
          updateCanvasCursor();
        } else {
          const targetT = draftTraps.find((t) => t.id === layoutMoving?.id);
          if (!targetT) {
            layoutMoving = null;
            renderLayoutHud();
            updateCanvasCursor();
            return;
          }
          const fp: Footprint = { w: 1, h: 1 };
          const snappedPos = centeredTileForFootprint(tileFloat, fp, catalog.grid_width, catalog.grid_height);
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            fp,
            catalog.grid_width,
            catalog.grid_height,
            null,
            targetT.id
          );
          if (!valid) {
            sfx.play("ui_error", 0.02);
            showToast("Cannot move trap here (collision or out of bounds)", true);
            return;
          }
          targetT.pos = snappedPos;
          layoutSelected = { type: "trap", id: targetT.id };
          layoutMoving = null;
          sfx.play("building_move", 0.05);
          renderLayoutHud();
          updateCanvasCursor();
        }
      } else if (layoutStashBrush !== null) {
        if (!nearGrid) {
          sfx.play("ui_error", 0.02);
          showToast("Place stashed items inside the village grid", true);
          return;
        }
        if (layoutStashBrush.type === "building") {
          const brush = layoutStashBrush;
          const idx = stashedBuildings.findIndex(
            (b) => buildingKindName(b.kind) === brush.kindName && b.level === brush.level
          );
          if (idx < 0) {
            layoutStashBrush = null;
            renderLayoutHud();
            updateCanvasCursor();
            return;
          }
          const candidate = stashedBuildings[idx];
          if (!candidate) {
            return;
          }
          const snappedPos = centeredTileForFootprint(
            tileFloat,
            candidate.footprint,
            catalog.grid_width,
            catalog.grid_height
          );
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            candidate.footprint,
            catalog.grid_width,
            catalog.grid_height,
            null,
            null
          );
          if (!valid) {
            sfx.play("ui_error", 0.02);
            showToast("Cannot place here (collision or out of bounds)", true);
            return;
          }
          stashedBuildings.splice(idx, 1);
          candidate.pos = snappedPos;
          draftBuildings.push(candidate);
          sfx.play("building_place", 0.05);
          const stillHasMore = stashedBuildings.some(
            (b) => buildingKindName(b.kind) === brush.kindName && b.level === brush.level
          );
          if (!stillHasMore) {
            layoutStashBrush = null;
          }
          renderLayoutHud();
          updateCanvasCursor();
        } else {
          const brush = layoutStashBrush;
          const idx = stashedTraps.findIndex((t) => t.kind === brush.kind && t.level === brush.level);
          if (idx < 0) {
            layoutStashBrush = null;
            renderLayoutHud();
            updateCanvasCursor();
            return;
          }
          const candidate = stashedTraps[idx];
          if (!candidate) {
            return;
          }
          const fp: Footprint = { w: 1, h: 1 };
          const snappedPos = centeredTileForFootprint(tileFloat, fp, catalog.grid_width, catalog.grid_height);
          const valid = canPlaceInLists(
            draftBuildings,
            draftTraps,
            snappedPos,
            fp,
            catalog.grid_width,
            catalog.grid_height,
            null,
            null
          );
          if (!valid) {
            sfx.play("ui_error", 0.02);
            showToast("Cannot place trap here (collision or out of bounds)", true);
            return;
          }
          stashedTraps.splice(idx, 1);
          candidate.pos = snappedPos;
          draftTraps.push(candidate);
          sfx.play("building_place", 0.05);
          const stillHasMore = stashedTraps.some((t) => t.kind === brush.kind && t.level === brush.level);
          if (!stillHasMore) {
            layoutStashBrush = null;
          }
          renderLayoutHud();
          updateCanvasCursor();
        }
      } else {
        const draftMap = activeMapVillage();
        const hitB = pickBuildingAtScreen(canvas, camera, bundle, draftMap, ev.clientX, ev.clientY);
        if (hitB) {
          layoutSelected = { type: "building", id: hitB.id };
          sfx.play("building_select", 0.06);
        } else {
          const hitT = pickTrapAtScreen(canvas, camera, draftMap, ev.clientX, ev.clientY);
          if (hitT) {
            layoutSelected = { type: "trap", id: hitT.id };
            sfx.play("building_select", 0.06);
          } else {
            layoutSelected = null;
          }
        }
        renderLayoutHud();
        updateCanvasCursor();
      }
    } else if (mode === "raid") {
      if (tile.x < 0 || tile.y < 0 || tile.x >= catalog.grid_width || tile.y >= catalog.grid_height) {
        return;
      }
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
        if (remainingTrainedUnitCount(raidBrush.kind) <= 0) {
          sfx.play("ui_error", 0.02);
          showToast(`No trained ${labelFor(raidBrush.kind)} remaining! Edit My Army to train more.`, true);
          return;
        }
        if (!villageLimits.unlocked_units.includes(raidBrush.kind)) {
          sfx.play("ui_error", 0.02);
          showToast(`${labelFor(raidBrush.kind)} requires Training Center Lv ${unlockTcLevelForUnit(raidBrush.kind)}`, true);
          return;
        }
        const space = unitHousingSpace(raidBrush.kind);
        const remaining = Math.max(0, villageLimits.army_capacity - usedArmyCapacity());
        if (space > remaining) {
          sfx.play("ui_error", 0.02);
          showToast(`Army Capacity full (${remaining} left, ${labelFor(raidBrush.kind)} needs ${space})`, true);
          return;
        }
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
        if (remainingTrainedUnitCount(raidBrush.kind) <= 0) {
          raidBrush = pickInitialRaidBrushForCategory("unit");
        }
        sfx.play("unit_deploy", 0.08);
        renderRaidTray();
        runRaidSimulation(hadReplay);
        tutorial?.onTroopsDeployed();
      } else if (raidBrush.category === "transcendent") {
        if (!hasTrainedTranscendent(raidBrush.kind)) {
          sfx.play("ui_error", 0.02);
          showToast(
            village.army_comp?.transcendent === raidBrush.kind
              ? "Transcendent already deployed (1/1 max)"
              : `${labelFor(raidBrush.kind)} is not equipped in My Army`,
            true
          );
          return;
        }
        if (!villageLimits.unlocked_transcendents.includes(raidBrush.kind)) {
          sfx.play("ui_error", 0.02);
          showToast(
            `${labelFor(raidBrush.kind)} unlocks at Core ${unlockCoreForTranscendent(raidBrush.kind)}`,
            true
          );
          return;
        }
        if (raidMarkers.transcendents.length >= 1) {
          sfx.play("ui_error", 0.02);
          showToast("Strictly 1 Transcendent can be deployed per raid", true);
          return;
        }
        raidMarkers.transcendents = [
          { tick: nextDropTick, kind: raidBrush.kind, level: village.core_level, pos: tile },
        ];
        sfx.play("transcendent_deploy", 0.03);
        renderRaidTray();
        runRaidSimulation(hadReplay);
        tutorial?.onTroopsDeployed();
      } else {
        if (remainingTrainedTotemCount(raidBrush.kind) <= 0) {
          sfx.play("ui_error", 0.02);
          showToast(`No prepared ${labelFor(raidBrush.kind)} remaining! Edit My Army to prepare totems.`, true);
          return;
        }
        if (!villageLimits.unlocked_totems.includes(raidBrush.kind)) {
          sfx.play("ui_error", 0.02);
          showToast(`${labelFor(raidBrush.kind)} unlocks at Core ${unlockCoreForTotem(raidBrush.kind)}`, true);
          return;
        }
        if (raidMarkers.totems.length >= villageLimits.totem_capacity) {
          sfx.play("ui_error", 0.02);
          showToast(`Totem capacity reached (${villageLimits.totem_capacity} max at Core Lv ${village.core_level})`, true);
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
          level: Math.max(1, villageLimits.totem_forge_level),
          pos: tile,
        });
        if (remainingTrainedTotemCount(raidBrush.kind) <= 0) {
          raidBrush = pickInitialRaidBrushForCategory("totem");
        }
        sfx.play("totem_cast", 0.05);
        renderRaidTray();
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
      const minZoom = getEffectiveMinZoom(canvas, catalog.grid_width, catalog.grid_height);
      const nextZoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, Number((camera.zoom + delta).toFixed(2))));
      camera = zoomCameraAt(canvas, camera, nextZoom, anchorX, anchorY, catalog.grid_width, catalog.grid_height);
      syncZoomButtons();
    },
    { passive: false }
  );

  window.addEventListener("keydown", (ev) => {
    if (tutorial?.handleKeydown(ev)) {
      return;
    }
    if (ev.key === "Escape") {
      if (buildersPopoverOpen) {
        setBuildersPopoverOpen(false, true);
        return;
      }
      if (audioMixerOpen) {
        setAudioMixerOpen(false, true);
        return;
      }
      if (resultShown) {
        sfx.play("ui_back", 0.03);
        returnToVillage();
        return;
      }
      if (activeModal !== null) {
        closeModal(true);
        return;
      }
      if (wallChainDrag !== null) {
        sfx.play("ui_back", 0.03);
        cancelWallChainDrag(true);
        renderVillageHud();
        updateCanvasCursor();
        return;
      }
      if (mode === "layout") {
        if (
          layoutMoving !== null ||
          layoutStashBrush !== null ||
          layoutDraggingTarget !== null ||
          layoutDragCandidate !== null
        ) {
          sfx.play("ui_back", 0.03);
          if (layoutDraggingTarget !== null || layoutDragCandidate !== null) {
            if (activePointerId !== null && canvas.hasPointerCapture(activePointerId)) {
              canvas.releasePointerCapture(activePointerId);
            }
            activePointerId = null;
            isDragging = false;
            dragMoved = false;
          }
          layoutMoving = null;
          layoutStashBrush = null;
          layoutDragCandidate = null;
          layoutDraggingTarget = null;
          renderLayoutHud();
          updateCanvasCursor();
          return;
        }
        if (layoutSelected !== null) {
          layoutSelected = null;
          renderLayoutHud();
          return;
        }
      }
      if (movingBuildingId !== null || selectedBuildRule !== null) {
        sfx.play("ui_back", 0.03);
        movingBuildingId = null;
        selectedBuildRule = null;
        renderVillageHud();
        updateCanvasCursor();
        return;
      }
      if (selectedBuildingId !== null && mode === "base") {
        selectedBuildingId = null;
        hoveredWallArrowIdx = null;
        hoveredBuildingId = null;
        renderContextDock();
        updateCanvasCursor();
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
      cancelWallChainDrag(true);
      selectedBuildRule = null;
      movingBuildingId = selectedBuildingId;
      hoveredBuildingId = null;
      hoveredWallArrowIdx = null;
      renderVillageHud();
      updateCanvasCursor();
      return;
    }
    if ((ev.key === "m" || ev.key === "M") && mode === "layout" && layoutSelected !== null) {
      sfx.play("ui_click", 0.04);
      layoutMoving = layoutSelected;
      layoutStashBrush = null;
      hoveredBuildingId = null;
      hoveredTrapId = null;
      renderLayoutHud();
      updateCanvasCursor();
      return;
    }
    if ((ev.key === "Delete" || ev.key === "Backspace") && mode === "layout" && layoutSelected !== null && layoutMoving === null) {
      ev.preventDefault();
      stashLayoutTarget(layoutSelected);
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

  function syncLayoutLevelsFromVillage(): void {
    const levelById = new Map(village.buildings.map((b) => [b.id, b.level]));
    for (const db of draftBuildings) {
      const nextLv = levelById.get(db.id);
      if (nextLv !== undefined) {
        db.level = nextLv;
      }
    }
    for (const sb of stashedBuildings) {
      const nextLv = levelById.get(sb.id);
      if (nextLv !== undefined) {
        sb.level = nextLv;
      }
    }
    if (layoutStashBrush !== null && layoutStashBrush.type === "building") {
      const brush = layoutStashBrush;
      const stillHas = stashedBuildings.some(
        (sb) => buildingKindName(sb.kind) === brush.kindName && sb.level === brush.level
      );
      if (!stillHas) {
        layoutStashBrush = null;
        updateCanvasCursor();
      }
    }
  }

  function refreshAllViewsAfterAdvance(): void {
    renderVillageHud();
    if (mode === "layout") {
      syncLayoutLevelsFromVillage();
      renderLayoutHud();
    }
    if (mode === "raid") {
      renderRaidTray();
    }
    const editingRecipeInput =
      activeModal === "army" &&
      armyModalTab === "recipes" &&
      document.activeElement instanceof HTMLInputElement &&
      Boolean(modalBody?.contains(document.activeElement));
    if (
      !editingRecipeInput &&
      (activeModal === "awakening" ||
        activeModal === "army" ||
        activeModal === "core_tiers" ||
        activeModal === "shop" ||
        activeModal === "building_info")
    ) {
      renderActiveModal();
    }
    tutorial?.onStateChanged();
  }

  function flushVillageSave(): void {
    nowSecs = Math.floor(Date.now() / 1000);
    const anyDue =
      nowSecs > village.last_saved_timestamp ||
      village.upgrades.some((u) => nowSecs >= u.started_at_secs + u.duration_secs) ||
      (village.active_research !== null &&
        nowSecs >= village.active_research.started_at_secs + village.active_research.duration_secs);
    if (anyDue) {
      try {
        village = core.advanceVillage(nowSecs, village).village;
      } catch {
        if (nowSecs > village.last_saved_timestamp) {
          village.last_saved_timestamp = nowSecs;
        }
      }
    }
    saveVillageLocal(village);
  }

  function syncOfflineProgression(announceIfCompleted: boolean): void {
    nowSecs = Math.floor(Date.now() / 1000);
    const anyUpgradeDone = village.upgrades.some((u) => nowSecs >= u.started_at_secs + u.duration_secs);
    const researchDone =
      village.active_research !== null &&
      nowSecs >= village.active_research.started_at_secs + village.active_research.duration_secs;
    const hasDispatchableQueue =
      village.queued_upgrades.length > 0 && village.upgrades.length < village.builder_count;
    if (nowSecs <= village.last_saved_timestamp && !anyUpgradeDone && !researchDone && !hasDispatchableQueue) {
      return;
    }
    const prevGold = village.gold;
    const prevElixir = village.elixir;
    const prevUpLen = village.upgrades.length;
    const prevQLen = village.queued_upgrades.length;
    const prevBuilders = village.builder_count;
    const prevLevels = new Map(village.buildings.map((b) => [b.id, b.level]));
    const hadResearch = village.active_research !== null;
    try {
      village = core.advanceVillage(nowSecs, village).village;
    } catch {
      return;
    }
    let completedUpgrades = 0;
    for (const b of village.buildings) {
      const before = prevLevels.get(b.id) ?? b.level;
      if (b.level > before) {
        completedUpgrades += b.level - before;
      }
    }
    const researchCompleted = hadResearch && village.active_research === null;
    const stateChanged =
      completedUpgrades > 0 ||
      researchCompleted ||
      village.gold !== prevGold ||
      village.elixir !== prevElixir ||
      village.upgrades.length !== prevUpLen ||
      village.queued_upgrades.length !== prevQLen ||
      village.builder_count !== prevBuilders;
    if (!stateChanged) {
      return;
    }
    saveVillageLocal(village);
    refreshAllViewsAfterAdvance();
    if (announceIfCompleted && (completedUpgrades > 0 || researchCompleted)) {
      sfx.play("upgrade_done", 0.02);
      if (completedUpgrades > 0 && researchCompleted) {
        showToast(
          `Welcome back! ${completedUpgrades} upgrade${completedUpgrades === 1 ? "" : "s"} and Unit Awakening completed while away.`
        );
      } else if (completedUpgrades > 0) {
        showToast(
          `Welcome back! ${completedUpgrades} upgrade${completedUpgrades === 1 ? "" : "s"} completed while away.`
        );
      } else {
        showToast("Welcome back! Unit Awakening completed while away.");
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      resetTouchGestureState();
      isDragging = false;
      dragMoved = false;
      activePointerId = null;
      flushVillageSave();
    } else {
      syncOfflineProgression(true);
    }
  });
  window.addEventListener("focus", () => {
    syncOfflineProgression(true);
  });
  window.addEventListener("pageshow", () => {
    syncOfflineProgression(true);
  });
  window.addEventListener("pagehide", () => {
    flushVillageSave();
  });

  window.setInterval(() => {
    nowSecs = Math.floor(Date.now() / 1000);
    const anyUpgradeDone = village.upgrades.some((u) => nowSecs >= u.started_at_secs + u.duration_secs);
    const researchDone =
      village.active_research !== null &&
      nowSecs >= village.active_research.started_at_secs + village.active_research.duration_secs;
    const hasDispatchableQueue =
      village.queued_upgrades.length > 0 && village.upgrades.length < village.builder_count;
    const dueForIncome = nowSecs - village.last_saved_timestamp >= 30;

    if (anyUpgradeDone || researchDone || hasDispatchableQueue || dueForIncome) {
      try {
        village = core.advanceVillage(nowSecs, village).village;
        saveVillageLocal(village);
        if (anyUpgradeDone || researchDone) {
          sfx.play("upgrade_done", 0.02);
          showToast(researchDone ? "Unit Awakening complete!" : "Construction or upgrade complete!");
        }
        refreshAllViewsAfterAdvance();
      } catch {
      }
      return;
    }

    if (mode === "base" && (village.upgrades.length > 0 || village.active_research !== null)) {
      if (hudActiveTimers) {
        hudActiveTimers.textContent = formatActiveTimersLine();
      }
      if (ctxSubtitle && selectedBuildingId !== null) {
        const activeUp = village.upgrades.find((u) => u.building_id === selectedBuildingId);
        const selB = village.buildings.find((x) => x.id === selectedBuildingId);
        if (activeUp && selB) {
          const rem = Math.max(0, activeUp.started_at_secs + activeUp.duration_secs - nowSecs);
          ctxSubtitle.textContent =
            selB.level === 0
              ? `Constructing Lv 1 (${formatDuration(rem)} left)`
              : `Upgrading to Lv ${activeUp.target_level} (${formatDuration(rem)} left)`;
        }
      }
      if (buildersPopoverOpen) {
        updateBuildersPopoverTimers();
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

  if (tutorialLayer) {
    tutorial = new TutorialController({
      host: tutorialLayer,
      bundle,
      sfx,
      getState: () => {
        const rules = catalog.building_rules ?? [];
        const vaultRule = rules.find((r) => buildingKindName(r.kind) === "TokenVault");
        return {
          mode,
          modalOpen: activeModal !== null,
          contextOpen:
            mode === "base" &&
            (selectedBuildingId !== null || selectedBuildRule !== null || movingBuildingId !== null),
          resultOpen: resultShown,
          canBuildTokenVault: vaultRule ? canSelectBuildingRule(vaultRule) : false,
          canBuildAny: rules.some((r) => canSelectBuildingRule(r)),
          canUpgradeAny: canUpgradeAnyBuilding(),
        };
      },
      getReducedMotion: () => reducedMotion,
    });
  }

  syncAudioButtons();
  bgm.setTrack("village");
  renderVillageHud();
  if (bootCompletedUpgrades > 0 || bootResearchDone) {
    if (bootCompletedUpgrades > 0 && bootResearchDone) {
      showToast(
        `Welcome back! ${bootCompletedUpgrades} upgrade${bootCompletedUpgrades === 1 ? "" : "s"} and Unit Awakening completed while away.`
      );
    } else if (bootCompletedUpgrades > 0) {
      showToast(
        `Welcome back! ${bootCompletedUpgrades} upgrade${bootCompletedUpgrades === 1 ? "" : "s"} completed while away.`
      );
    } else {
      showToast("Welcome back! Unit Awakening completed while away.");
    }
  }
  tutorial?.maybeAutoStart();
  window.requestAnimationFrame(tickAnimation);
}

void boot();
