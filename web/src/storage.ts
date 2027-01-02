import type {
  ArmyCompositionPayload,
  ArmyRecipePayload,
  ArmyTotemSlotPayload,
  ArmyUnitSlotPayload,
  BuildingPlacementPayload,
  QueuedUpgradeOrderPayload,
  SavedLayoutSlotPayload,
  TrapPlacementPayload,
  UnitLevelsPayload,
  VillageStatePayload,
} from "./wasm.js";

const STORAGE_KEY = "liege_of_swarms_save_v3";
const CAMPAIGN_STAGE_COUNT = 12;
const MAX_ARMY_RECIPES = 4;
const MAX_LAYOUT_SLOTS = 3;
const DEFAULT_LAYOUT_SLOT_NAMES = ["Home", "Fortress", "Progress"] as const;

const VALID_UNITS = new Set([
  "Heretics",
  "Sharpshooter",
  "Crusader",
  "CavalryKnights",
  "Brutes",
  "Gryphon",
  "Wyrm",
]);

const VALID_TOTEMS = new Set([
  "Power",
  "Endurance",
  "Immortality",
  "Focus",
  "Redemption",
  "Mist",
]);

const VALID_TRANSCENDENTS = new Set([
  "Krypton",
  "Euphenia",
  "Midas",
  "CountRaatid",
]);

export interface VillageSaveEnvelope {
  format: "liege-of-swarms-save";
  schema_version: 1;
  exported_at: string;
  village: VillageStatePayload;
}

const DEFAULT_UNIT_LEVELS: UnitLevelsPayload = {
  heretics: 1,
  sharpshooter: 1,
  crusader: 1,
  cavalry_knights: 1,
  brutes: 1,
  gryphon: 1,
  wyrm: 1,
};

function normalizeUnitLevels(raw: unknown): UnitLevelsPayload {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_UNIT_LEVELS };
  }
  const u = raw as Record<string, unknown>;
  const pick = (k: keyof UnitLevelsPayload): number =>
    typeof u[k] === "number" && Number.isFinite(u[k]) ? Math.max(1, Math.min(7, Math.floor(u[k] as number))) : 1;
  return {
    heretics: pick("heretics"),
    sharpshooter: pick("sharpshooter"),
    crusader: pick("crusader"),
    cavalry_knights: pick("cavalry_knights"),
    brutes: pick("brutes"),
    gryphon: pick("gryphon"),
    wyrm: pick("wyrm"),
  };
}

function normalizeQueuedUpgrades(raw: unknown): QueuedUpgradeOrderPayload[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: QueuedUpgradeOrderPayload[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const q = item as Record<string, unknown>;
    const buildingId = typeof q.building_id === "number" && Number.isFinite(q.building_id) ? Math.floor(q.building_id) : -1;
    const targetLevel = typeof q.target_level === "number" && Number.isFinite(q.target_level) ? Math.floor(q.target_level) : 0;
    const durationSecs = typeof q.duration_secs === "number" && Number.isFinite(q.duration_secs) ? Math.max(0, Math.floor(q.duration_secs)) : 0;
    const goldCost = typeof q.gold_cost === "number" && Number.isFinite(q.gold_cost) ? Math.max(0, Math.floor(q.gold_cost)) : 0;
    const elixirCost = typeof q.elixir_cost === "number" && Number.isFinite(q.elixir_cost) ? Math.max(0, Math.floor(q.elixir_cost)) : 0;
    if (buildingId <= 0 || targetLevel < 2 || targetLevel > 7 || durationSecs < 1 || durationSecs > 172800) {
      continue;
    }
    result.push({
      building_id: buildingId,
      target_level: targetLevel,
      duration_secs: durationSecs,
      gold_cost: goldCost,
      elixir_cost: elixirCost,
    });
  }
  return result;
}

function hasTrainingCenterBuilding(buildings: Array<Record<string, unknown>>): boolean {
  for (const b of buildings) {
    const kind = b.kind;
    if (typeof kind === "object" && kind !== null && "Offense" in kind) {
      const offense = (kind as Record<string, unknown>).Offense;
      if (typeof offense === "object" && offense !== null && (offense as Record<string, unknown>).kind === "TrainingCenter") {
        const lv = typeof b.level === "number" && Number.isFinite(b.level) ? Math.floor(b.level) : 1;
        if (lv >= 1) {
          return true;
        }
      }
    }
  }
  return false;
}

function defaultArmyComp(hasTrainingCenter: boolean): ArmyCompositionPayload {
  if (!hasTrainingCenter) {
    return { units: [], totems: [], transcendent: null };
  }
  return {
    units: [
      { unit: "Heretics", count: 18 },
      { unit: "Sharpshooter", count: 12 },
    ],
    totems: [],
    transcendent: null,
  };
}

function normalizeArmyComp(raw: unknown, fallbackToStarter: boolean): ArmyCompositionPayload {
  if (typeof raw !== "object" || raw === null) {
    return defaultArmyComp(fallbackToStarter);
  }
  const obj = raw as Record<string, unknown>;
  const unitCounts = new Map<string, number>();
  if (Array.isArray(obj.units)) {
    for (const item of obj.units) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const slot = item as Record<string, unknown>;
      const unit = typeof slot.unit === "string" ? slot.unit : "";
      const count = typeof slot.count === "number" && Number.isFinite(slot.count) ? Math.floor(slot.count) : 0;
      if (!VALID_UNITS.has(unit) || count <= 0) {
        continue;
      }
      const prev = unitCounts.get(unit) ?? 0;
      unitCounts.set(unit, Math.min(65535, prev + count));
    }
  }
  const units: ArmyUnitSlotPayload[] = [];
  for (const [unit, count] of unitCounts.entries()) {
    if (units.length >= 16) {
      break;
    }
    if (count > 0) {
      units.push({ unit, count });
    }
  }

  const totemCounts = new Map<string, number>();
  if (Array.isArray(obj.totems)) {
    for (const item of obj.totems) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const slot = item as Record<string, unknown>;
      const totem = typeof slot.totem === "string" ? slot.totem : "";
      const count = typeof slot.count === "number" && Number.isFinite(slot.count) ? Math.floor(slot.count) : 0;
      if (!VALID_TOTEMS.has(totem) || count <= 0) {
        continue;
      }
      const prev = totemCounts.get(totem) ?? 0;
      totemCounts.set(totem, Math.min(255, prev + count));
    }
  }
  const totems: ArmyTotemSlotPayload[] = [];
  for (const [totem, count] of totemCounts.entries()) {
    if (totems.length >= 16) {
      break;
    }
    if (count > 0) {
      totems.push({ totem, count });
    }
  }

  const transcendent =
    typeof obj.transcendent === "string" && VALID_TRANSCENDENTS.has(obj.transcendent)
      ? obj.transcendent
      : null;

  return { units, totems, transcendent };
}

function normalizeSavedRecipes(raw: unknown): ArmyRecipePayload[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: ArmyRecipePayload[] = [];
  for (let idx = 0; idx < raw.length && result.length < MAX_ARMY_RECIPES; idx += 1) {
    const item = raw[idx];
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const r = item as Record<string, unknown>;
    const rawName = typeof r.name === "string" ? r.name.trim() : "";
    const name = rawName.length > 0 ? rawName.slice(0, 40) : `Recipe ${result.length + 1}`;
    const comp = normalizeArmyComp(r.comp, false);
    result.push({ name, comp });
  }
  return result;
}

function normalizePlacementEntries(raw: unknown, maxLen: number): BuildingPlacementPayload[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<number>();
  const result: BuildingPlacementPayload[] = [];
  for (const item of raw) {
    if (result.length >= maxLen) {
      break;
    }
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const entry = item as Record<string, unknown>;
    const id = typeof entry.id === "number" && Number.isFinite(entry.id) ? Math.floor(entry.id) : 0;
    const posRaw = entry.pos;
    if (id <= 0 || seen.has(id) || typeof posRaw !== "object" || posRaw === null) {
      continue;
    }
    const posObj = posRaw as Record<string, unknown>;
    const x = typeof posObj.x === "number" && Number.isFinite(posObj.x) ? Math.floor(posObj.x) : -1;
    const y = typeof posObj.y === "number" && Number.isFinite(posObj.y) ? Math.floor(posObj.y) : -1;
    if (x < 0 || x > 255 || y < 0 || y > 255) {
      continue;
    }
    seen.add(id);
    result.push({ id, pos: { x, y } });
  }
  return result;
}

function normalizeLayoutSlots(raw: unknown): SavedLayoutSlotPayload[] {
  const source = Array.isArray(raw) ? raw : [];
  const slots: SavedLayoutSlotPayload[] = [];
  for (let idx = 0; idx < MAX_LAYOUT_SLOTS; idx += 1) {
    const defaultName = DEFAULT_LAYOUT_SLOT_NAMES[idx] ?? `Slot ${idx + 1}`;
    const item = source[idx];
    if (typeof item !== "object" || item === null) {
      slots.push({ name: defaultName, buildings: [], traps: [] });
      continue;
    }
    const obj = item as Record<string, unknown>;
    const rawName = typeof obj.name === "string" ? obj.name.trim() : "";
    const name = rawName.length > 0 ? rawName.slice(0, 32) : defaultName;
    const buildings = normalizePlacementEntries(obj.buildings, 256);
    const traps: TrapPlacementPayload[] = normalizePlacementEntries(obj.traps, 64);
    slots.push({ name, buildings, traps });
  }
  return slots;
}

function normalizeVillage(value: unknown): VillageStatePayload | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const v = value as Record<string, unknown>;
  if (
    typeof v.core_level !== "number" ||
    typeof v.builder_count !== "number" ||
    typeof v.gold !== "number" ||
    typeof v.elixir !== "number" ||
    typeof v.last_saved_timestamp !== "number" ||
    !Array.isArray(v.buildings) ||
    !Array.isArray(v.upgrades) ||
    !Array.isArray(v.bench)
  ) {
    return null;
  }
  const normalizedBuildings: Array<Record<string, unknown>> = [];
  for (const item of v.buildings as unknown[]) {
    if (typeof item !== "object" || item === null) {
      return null;
    }
    const b = item as Record<string, unknown>;
    normalizedBuildings.push({
      ...b,
      orb_mode: typeof b.orb_mode === "string" ? b.orb_mode : "SingleRamping",
    });
  }
  const traps = Array.isArray(v.traps) ? v.traps : [];
  const rawStars = Array.isArray(v.campaign_stars) ? (v.campaign_stars as unknown[]) : [];
  const campaignStars: number[] = [];
  for (let idx = 0; idx < CAMPAIGN_STAGE_COUNT; idx += 1) {
    const val = rawStars[idx];
    campaignStars.push(
      typeof val === "number" && Number.isFinite(val) ? Math.max(0, Math.min(3, Math.floor(val))) : 0
    );
  }
  const hasTrainingCenter = hasTrainingCenterBuilding(normalizedBuildings);
  const armyComp =
    v.army_comp !== undefined && v.army_comp !== null
      ? normalizeArmyComp(v.army_comp, false)
      : defaultArmyComp(hasTrainingCenter);

  const activeLayoutSlot =
    typeof v.active_layout_slot === "number" && Number.isFinite(v.active_layout_slot)
      ? Math.max(0, Math.min(MAX_LAYOUT_SLOTS - 1, Math.floor(v.active_layout_slot)))
      : 0;
  const layoutSlots = normalizeLayoutSlots(v.layout_slots);
  const activeSlotObj = layoutSlots[activeLayoutSlot];
  if (activeSlotObj && activeSlotObj.buildings.length === 0 && normalizedBuildings.length > 0) {
    activeSlotObj.buildings = normalizePlacementEntries(normalizedBuildings, 256);
    activeSlotObj.traps = normalizePlacementEntries(traps, 64);
  }

  return {
    core_level: v.core_level,
    builder_count: v.builder_count,
    gold: v.gold,
    elixir: v.elixir,
    last_saved_timestamp: v.last_saved_timestamp,
    buildings: normalizedBuildings as unknown as VillageStatePayload["buildings"],
    traps: traps as VillageStatePayload["traps"],
    upgrades: v.upgrades as VillageStatePayload["upgrades"],
    queued_upgrades: normalizeQueuedUpgrades(v.queued_upgrades),
    bench: v.bench as VillageStatePayload["bench"],
    unit_levels: normalizeUnitLevels(v.unit_levels),
    active_research:
      typeof v.active_research === "object" && v.active_research !== null
        ? (v.active_research as VillageStatePayload["active_research"])
        : null,
    campaign_stars: campaignStars,
    army_comp: armyComp,
    saved_recipes: normalizeSavedRecipes(v.saved_recipes),
    active_layout_slot: activeLayoutSlot,
    layout_slots: layoutSlots,
  };
}

export function saveVillageLocal(village: VillageStatePayload): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(village));
    return true;
  } catch {
    return false;
  }
}

export function loadVillageLocal(): VillageStatePayload | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem("liege_of_swarms_save_v2");
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return normalizeVillage(parsed);
  } catch {
    return null;
  }
}

export function exportVillageBase64(village: VillageStatePayload): string {
  const json = JSON.stringify(village);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export function importVillageBase64(encoded: string): VillageStatePayload {
  const binary = atob(encoded.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const parsed: unknown = JSON.parse(json);
  const normalized = normalizeVillage(parsed);
  if (!normalized) {
    throw new Error("Invalid village save payload");
  }
  return normalized;
}

export function exportVillageJsonString(village: VillageStatePayload): string {
  const envelope: VillageSaveEnvelope = {
    format: "liege-of-swarms-save",
    schema_version: 1,
    exported_at: new Date().toISOString(),
    village,
  };
  return JSON.stringify(envelope, null, 2);
}

export function buildSaveFilename(village: VillageStatePayload, now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const coreLv = Math.max(1, Math.floor(village.core_level));
  return `liege-of-swarms-save-core${coreLv}-${year}${month}${day}.json`;
}

export function importVillageJsonOrBase64(text: string): VillageStatePayload {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new Error("Save input is empty");
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.startsWith('"')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Invalid JSON save file");
    }
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (record.format === "liege-of-swarms-save" && record.village !== undefined) {
        const fromEnvelope = normalizeVillage(record.village);
        if (fromEnvelope) {
          return fromEnvelope;
        }
        throw new Error("Invalid village payload inside JSON save envelope");
      }
      const fromRaw = normalizeVillage(record);
      if (fromRaw) {
        return fromRaw;
      }
    }
    throw new Error("JSON does not contain a valid Liege of Swarms village");
  }
  return importVillageBase64(trimmed);
}
