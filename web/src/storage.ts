import type { UnitLevelsPayload, VillageStatePayload } from "./wasm.js";

const STORAGE_KEY = "liege_of_swarms_save_v3";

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
  const normalizedBuildings = (v.buildings as Array<Record<string, unknown>>).map((b) => ({
    ...b,
    orb_mode: typeof b.orb_mode === "string" ? b.orb_mode : "SingleRamping",
  }));
  const traps = Array.isArray(v.traps) ? v.traps : [];
  const rawStars = Array.isArray(v.campaign_stars) ? (v.campaign_stars as unknown[]) : [];
  const campaignStars = [0, 1, 2, 3, 4, 5, 6].map((idx) => {
    const val = rawStars[idx];
    return typeof val === "number" && Number.isFinite(val) ? Math.max(0, Math.min(3, Math.floor(val))) : 0;
  });
  return {
    core_level: v.core_level,
    builder_count: v.builder_count,
    gold: v.gold,
    elixir: v.elixir,
    last_saved_timestamp: v.last_saved_timestamp,
    buildings: normalizedBuildings as unknown as VillageStatePayload["buildings"],
    traps: traps as VillageStatePayload["traps"],
    upgrades: v.upgrades as VillageStatePayload["upgrades"],
    bench: v.bench as VillageStatePayload["bench"],
    unit_levels: normalizeUnitLevels(v.unit_levels),
    active_research:
      typeof v.active_research === "object" && v.active_research !== null
        ? (v.active_research as VillageStatePayload["active_research"])
        : null,
    campaign_stars: campaignStars,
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
