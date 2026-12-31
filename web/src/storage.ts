import type { VillageStatePayload } from "./wasm.js";

const STORAGE_KEY = "liege_of_swarms_save_v1";

export function saveVillageLocal(village: VillageStatePayload): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(village));
}

export function loadVillageLocal(): VillageStatePayload | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as VillageStatePayload;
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
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json) as VillageStatePayload;
}
