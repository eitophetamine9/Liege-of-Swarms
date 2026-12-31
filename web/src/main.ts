import { loadAssetBundle, type AssetBundle } from "./assets.js";
import { loadVillageLocal, saveVillageLocal } from "./storage.js";
import { LiegeCoreWasm, type AdvanceVillagePayload } from "./wasm.js";

function renderPreviewCanvas(canvas: HTMLCanvasElement, bundle: AssetBundle): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  ctx.imageSmoothingEnabled = false;
  const tilePx = 32;
  const cols = Math.floor(canvas.width / tilePx);
  const rows = Math.floor(canvas.height / tilePx);
  const grass = bundle.sprites.get("tile.grass")?.image;
  const stone = bundle.sprites.get("tile.stone")?.image;

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const isCourtyard = x >= 4 && x <= 11 && y >= 3 && y <= 8;
      const tile = isCourtyard ? stone : grass;
      if (tile) {
        ctx.drawImage(tile, x * tilePx, y * tilePx, tilePx, tilePx);
      }
    }
  }

  const placements: Array<{ key: string; gx: number; gy: number }> = [
    { key: "building.core", gx: 6, gy: 4 },
    { key: "defense.ballista", gx: 4, gy: 4 },
    { key: "defense.sharpshooter_tower", gx: 10, gy: 4 },
    { key: "unit.heretic", gx: 5, gy: 8 },
    { key: "unit.heretic", gx: 6, gy: 8 },
    { key: "unit.sharpshooter", gx: 9, gy: 8 },
  ];

  for (const item of placements) {
    const loaded = bundle.sprites.get(item.key);
    if (loaded) {
      ctx.drawImage(
        loaded.image,
        item.gx * tilePx,
        item.gy * tilePx,
        loaded.entry.tilesW * tilePx,
        loaded.entry.tilesH * tilePx
      );
    }
  }
}

function renderSpriteGallery(container: HTMLElement, bundle: AssetBundle): void {
  const cards: HTMLElement[] = [];
  for (const [key, loaded] of bundle.sprites) {
    const card = document.createElement("div");
    card.className = "bg-[#1b1917] border-2 border-[#3a3631] p-2 flex flex-col items-center gap-1";
    const img = document.createElement("img");
    img.src = `./${loaded.entry.path}`;
    img.alt = key;
    img.className = "pixelated w-12 h-12 object-contain";
    const label = document.createElement("span");
    label.className = "font-terminal text-sm text-[#b7ae9e] text-center break-all leading-tight";
    label.textContent = `${key} (${loaded.entry.width}x${loaded.entry.height})`;
    card.append(img, label);
    cards.push(card);
  }
  container.replaceChildren(...cards);
}

function renderDiagnostics(container: HTMLElement, lines: string[]): void {
  const nodes = lines.map((line) => {
    const row = document.createElement("div");
    row.textContent = line;
    return row;
  });
  container.replaceChildren(...nodes);
}

function loadAndAdvanceVillage(core: LiegeCoreWasm, nowSecs: number): AdvanceVillagePayload {
  const saved = loadVillageLocal();
  if (saved) {
    try {
      return core.advanceVillage(nowSecs, saved);
    } catch {
      const fresh = core.starterVillage(nowSecs);
      return core.advanceVillage(nowSecs, fresh);
    }
  }
  const fresh = core.starterVillage(nowSecs);
  return core.advanceVillage(nowSecs, fresh);
}

async function boot(): Promise<void> {
  const statusEl = document.getElementById("core-status");
  const diagEl = document.getElementById("wasm-diagnostics");
  const galleryEl = document.getElementById("sprite-gallery");
  const canvas = document.getElementById("preview-canvas") as HTMLCanvasElement | null;

  try {
    const [core, bundle] = await Promise.all([
      LiegeCoreWasm.load("./wasm/liege_core.wasm"),
      loadAssetBundle("./assets/manifest.json"),
    ]);

    const nowSecs = Math.floor(Date.now() / 1000);
    const advanced = loadAndAdvanceVillage(core, nowSecs);
    saveVillageLocal(advanced.village);

    const catalog = core.catalog();
    const bench = core.computeBenchBuffs(advanced.village.core_level, [
      { unit: "Brutes", level: 1, count: 5 },
    ]);

    if (statusEl) {
      statusEl.textContent = `WASM v${core.version()} Ready | Core Cap ${core.maxCoreLevel()}`;
    }
    if (diagEl) {
      renderDiagnostics(diagEl, [
        `Grid: ${catalog.grid_width}x${catalog.grid_height}`,
        `Defenses: ${catalog.defenses.length} | Traps: ${catalog.traps.length}`,
        `Units: ${catalog.units.length} | Totems: ${catalog.totems.length}`,
        `Transcendents: ${catalog.transcendents.length}`,
        `Core Lv ${advanced.village.core_level} | Gold ${advanced.village.gold} | Elixir ${advanced.village.elixir}`,
        `Sample Bench Buff: +${(bench.hp_bonus_bps / 100).toFixed(1)}% HP / +${(bench.atk_bonus_bps / 100).toFixed(1)}% ATK`,
      ]);
    }
    if (canvas) {
      renderPreviewCanvas(canvas, bundle);
    }
    if (galleryEl) {
      renderSpriteGallery(galleryEl, bundle);
    }
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = "Boot error";
    }
    if (diagEl) {
      diagEl.textContent = err instanceof Error ? err.message : String(err);
    }
  }
}

void boot();
