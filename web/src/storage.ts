import type { VillageStatePayload } from "./wasm.js";

const STORAGE_KEY = "liege_of_swarms_save_v1";

function isVillageStateShape(value: unknown): value is VillageStatePayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.core_level === "number" &&
    typeof v.builder_count === "number" &&
    typeof v.gold === "number" &&
    typeof v.elixir === "number" &&
    typeof v.last_saved_timestamp === "number" &&
    Array.isArray(v.buildings) &&
    Array.isArray(v.upgrades) &&
    Array.isArray(v.bench)
  );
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
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isVillageStateShape(parsed) ? parsed : null;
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
  if (!isVillageStateShape(parsed)) {
    throw new Error("Invalid village save payload");
  }
  return parsed;
}
