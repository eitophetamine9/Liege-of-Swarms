import type { AssetBundle } from "./assets.js";
import type { SoundManager } from "./audio.js";
import {
  labelFor,
  spriteKeyForTotem,
  spriteKeyForTranscendent,
  spriteKeyForUnit,
} from "./sprites_map.js";
import type {
  ArmyCompositionPayload,
  CoreCatalogPayload,
  UnitLevelsPayload,
  UnitStatsReportPayload,
  UnlockSpecPayload,
  VillageLimitsReportPayload,
  VillageStatePayload,
} from "./wasm.js";

export type ArmyModalTab = "army" | "recipes";

export interface ArmyModalRenderContext {
  village: VillageStatePayload;
  catalog: CoreCatalogPayload;
  limits: VillageLimitsReportPayload;
  unitStats: UnitStatsReportPayload;
  bundle: AssetBundle;
  sfx: SoundManager;
  activeTab: ArmyModalTab;
  onTabChange: (tab: ArmyModalTab) => void;
  onSaveComp: (comp: ArmyCompositionPayload) => void;
  onSaveRecipe: (slotIndex: number, name: string, comp: ArmyCompositionPayload) => void;
  onDeleteRecipe: (slotIndex: number) => void;
  onBenchAdd: (unitKind: string) => void;
  onBenchRemove: (index: number) => void;
  onOpenBattle: () => void;
  showToast: (msg: string, isError?: boolean) => void;
}

const UNIT_ROSTER_ORDER = [
  "Heretics",
  "Sharpshooter",
  "Crusader",
  "CavalryKnights",
  "Gryphon",
  "Brutes",
  "Wyrm",
];

const TOTEM_ROSTER_ORDER = [
  "Power",
  "Endurance",
  "Focus",
  "Mist",
  "Immortality",
  "Redemption",
];

const TRANSCENDENT_ORDER = ["Krypton", "Euphenia", "Midas", "CountRaatid"];

const UNIT_SHORT_LABEL: Record<string, string> = {
  Heretics: "Heretics",
  Sharpshooter: "Sharpshooter",
  Crusader: "Crusader",
  CavalryKnights: "Cavalry",
  Gryphon: "Gryphon",
  Brutes: "Brutes",
  Wyrm: "Wyrm",
};

const TOTEM_SHORT_LABEL: Record<string, string> = {
  Power: "Power",
  Endurance: "Endurance",
  Focus: "Focus",
  Mist: "Mist",
  Immortality: "Immortality",
  Redemption: "Redemption",
};

const TRANSCENDENT_SHORT_LABEL: Record<string, string> = {
  Krypton: "Krypton",
  Euphenia: "Euphenia",
  Midas: "Midas",
  CountRaatid: "Count Raatid",
};

const TRANSCENDENT_META: Record<string, { airborne: boolean; summary: string }> = {
  Krypton: {
    airborne: false,
    summary: "Enrages below 60% HP with surging attack power and haste.",
  },
  Euphenia: {
    airborne: true,
    summary: "Airborne guardian buffing ally HP and ATK while drawing aggro.",
  },
  Midas: {
    airborne: false,
    summary: "Ground tactician that stuns enemy buildings on strike.",
  },
  CountRaatid: {
    airborne: true,
    summary: "Boosts airborne ally ATK and enrages as air troops fall.",
  },
};

const FALLBACK_UNIT_HOUSING: Record<string, number> = {
  Heretics: 1,
  Sharpshooter: 1,
  Crusader: 4,
  CavalryKnights: 6,
  Gryphon: 8,
  Brutes: 10,
  Wyrm: 14,
};

const FALLBACK_UNIT_TC_LV: Record<string, number> = {
  Heretics: 1,
  Sharpshooter: 1,
  Crusader: 2,
  CavalryKnights: 3,
  Gryphon: 4,
  Brutes: 5,
  Wyrm: 6,
};

const FALLBACK_TOTEM_FORGE_LV: Record<string, number> = {
  Power: 1,
  Endurance: 2,
  Focus: 3,
  Mist: 4,
  Immortality: 5,
  Redemption: 6,
};

const FALLBACK_TRANS_SHRINE_LV: Record<string, number> = {
  Krypton: 1,
  Euphenia: 2,
  Midas: 3,
  CountRaatid: 4,
};

const FALLBACK_TRANS_CORE: Record<string, number> = {
  Krypton: 4,
  Euphenia: 5,
  Midas: 6,
  CountRaatid: 7,
};

const SVG_NS = "http://www.w3.org/2000/svg";

function createTrashSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(SVG_NS, "path");
  p.setAttribute("d", "M3.5 5.5h13M8 3.5h4M5.5 5.5l.8 11h7.4l.8-11M8.5 9v4.5M11.5 9v4.5");
  svg.append(p);
  return svg;
}

function createSwordSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(SVG_NS, "path");
  p.setAttribute("d", "M15.5 4.5l-7 7M12.5 4.5h3v3M6 10l4 4M4.5 15.5l3-3");
  svg.append(p);
  return svg;
}

function cloneComp(comp: ArmyCompositionPayload): ArmyCompositionPayload {
  return {
    units: comp.units.map((u) => ({ unit: u.unit, count: u.count })),
    totems: comp.totems.map((t) => ({ totem: t.totem, count: t.count })),
    transcendent: comp.transcendent,
  };
}

function spriteUrl(bundle: AssetBundle, key: string, fallback: string): string {
  const sp = bundle.sprites.get(key);
  return sp ? `./${sp.entry.path}` : fallback;
}

function getUnitLevel(levels: UnitLevelsPayload, kind: string): number {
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

function getUnitHousing(
  kind: string,
  unitStats: UnitStatsReportPayload,
  catalog: CoreCatalogPayload
): number {
  const stat = unitStats.units.find((u) => u.kind === kind);
  if (stat && stat.housing_space > 0) {
    return stat.housing_space;
  }
  const cat = catalog.units.find((u) => u.kind === kind);
  if (cat && typeof cat.housing_space === "number" && cat.housing_space > 0) {
    return cat.housing_space;
  }
  return FALLBACK_UNIT_HOUSING[kind] ?? 1;
}

function computeUsedHousing(
  comp: ArmyCompositionPayload,
  unitStats: UnitStatsReportPayload,
  catalog: CoreCatalogPayload
): number {
  let total = 0;
  for (const slot of comp.units) {
    total += slot.count * getUnitHousing(slot.unit, unitStats, catalog);
  }
  return total;
}

function computeUsedTotems(comp: ArmyCompositionPayload): number {
  let total = 0;
  for (const slot of comp.totems) {
    total += slot.count;
  }
  return total;
}

function getUnlockBuildingLevel(
  specs: UnlockSpecPayload[] | undefined,
  kind: string,
  fallback: number
): number {
  const spec = specs?.find((s) => s.kind === kind);
  if (spec && typeof spec.unlock_building_level === "number" && spec.unlock_building_level > 0) {
    return spec.unlock_building_level;
  }
  return fallback;
}

function getUnlockCore(
  specs: UnlockSpecPayload[] | undefined,
  kind: string,
  fallback: number
): number {
  const spec = specs?.find((s) => s.kind === kind);
  if (spec && typeof spec.unlock_core === "number" && spec.unlock_core > 0) {
    return spec.unlock_core;
  }
  return fallback;
}

function isTranscendentAirborne(kind: string, catalog: CoreCatalogPayload): boolean {
  const rec = catalog.transcendents.find((t) => t.kind === kind);
  if (rec && typeof rec.is_airborne === "boolean") {
    return rec.is_airborne;
  }
  return TRANSCENDENT_META[kind]?.airborne ?? false;
}

function createTabRow(ctx: ArmyModalRenderContext): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "skirmish-tab-bar";
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", "Army Camp Sections");

  const armyBtn = document.createElement("button");
  armyBtn.type = "button";
  armyBtn.setAttribute("role", "tab");
  armyBtn.setAttribute("aria-selected", String(ctx.activeTab === "army"));
  armyBtn.setAttribute("aria-label", "My Army loadout");
  armyBtn.className =
    ctx.activeTab === "army"
      ? "clash-btn clash-btn-gold flex-1 px-4 font-crest text-xs sm:text-sm"
      : "clash-btn clash-btn-stone flex-1 px-4 font-crest text-xs sm:text-sm";
  armyBtn.textContent = "MY ARMY";
  armyBtn.addEventListener("click", () => {
    if (ctx.activeTab !== "army") {
      ctx.sfx.play("ui_click", 0.04);
      ctx.onTabChange("army");
    }
  });

  const recipesBtn = document.createElement("button");
  recipesBtn.type = "button";
  recipesBtn.setAttribute("role", "tab");
  recipesBtn.setAttribute("aria-selected", String(ctx.activeTab === "recipes"));
  recipesBtn.setAttribute("aria-label", "Saved Army Recipes");
  recipesBtn.className =
    ctx.activeTab === "recipes"
      ? "clash-btn clash-btn-gold flex-1 px-4 font-crest text-xs sm:text-sm"
      : "clash-btn clash-btn-stone flex-1 px-4 font-crest text-xs sm:text-sm";

  const recLabel = document.createElement("span");
  recLabel.textContent = "SAVED RECIPES";
  const recBadge = document.createElement("span");
  recBadge.className = "army-tab-count font-num";
  recBadge.textContent = `${ctx.village.saved_recipes.length}/4`;
  recipesBtn.append(recLabel, recBadge);
  recipesBtn.addEventListener("click", () => {
    if (ctx.activeTab !== "recipes") {
      ctx.sfx.play("ui_click", 0.04);
      ctx.onTabChange("recipes");
    }
  });

  bar.append(armyBtn, recipesBtn);
  return bar;
}

function buildTranscendentBanner(ctx: ArmyModalRenderContext): HTMLElement {
  const comp = ctx.village.army_comp;
  const activeKind = comp.transcendent;
  const unlockedSet = new Set(ctx.limits.unlocked_transcendents);

  const banner = document.createElement("section");
  banner.className = "army-hero-banner";
  banner.setAttribute("aria-label", "Transcendent Hero Slot");

  const header = document.createElement("div");
  header.className = "army-hero-header";
  const title = document.createElement("span");
  title.className = "font-crest text-xs font-extrabold tracking-wider text-[#f7d66b]";
  title.textContent = activeKind ? "TRANSCENDENT 1/1" : "TRANSCENDENT 0/1";
  const shrineTag = document.createElement("span");
  shrineTag.className = "font-num text-[11px] font-bold text-[#d9b4fa]";
  shrineTag.textContent = `Shrine Lv ${ctx.limits.shrine_level}`;
  header.append(title, shrineTag);
  banner.append(header);

  const portraitBox = document.createElement("div");
  portraitBox.className = "army-hero-portrait-card";

  if (ctx.limits.unlocked_transcendents.length === 0) {
    const img = document.createElement("img");
    img.src = spriteUrl(
      ctx.bundle,
      spriteKeyForTranscendent("Krypton"),
      "./assets/sprites/transcendent_krypton.png"
    );
    img.alt = "Locked Transcendent silhouette";
    img.className = "pixelated w-20 h-20 object-contain opacity-35 grayscale";

    const lockTitle = document.createElement("div");
    lockTitle.className = "font-crest text-xs font-bold text-[#f7d66b] text-center mt-2";
    lockTitle.textContent = "Unlocks at Core 4 + Shrine Lv 1";

    const lockMeta = document.createElement("div");
    lockMeta.className = "font-num text-[11px] font-semibold text-[#c9bee0] text-center";
    lockMeta.textContent = `Core Lv ${ctx.village.core_level} | Shrine Lv ${ctx.limits.shrine_level}`;

    portraitBox.append(img, lockTitle, lockMeta);
  } else if (activeKind) {
    const airborne = isTranscendentAirborne(activeKind, ctx.catalog);
    const meta = TRANSCENDENT_META[activeKind];

    const badgeRow = document.createElement("div");
    badgeRow.className = "flex items-center justify-between w-full gap-1.5";

    const coreBadge = document.createElement("span");
    coreBadge.className = "army-hero-badge font-num";
    coreBadge.textContent = `Core Lv ${ctx.village.core_level}`;

    const domainBadge = document.createElement("span");
    domainBadge.className = airborne ? "army-domain-badge is-air font-num" : "army-domain-badge font-num";
    domainBadge.textContent = airborne ? "AIRBORNE" : "GROUND";

    badgeRow.append(coreBadge, domainBadge);

    const img = document.createElement("img");
    img.src = spriteUrl(
      ctx.bundle,
      spriteKeyForTranscendent(activeKind),
      "./assets/sprites/transcendent_krypton.png"
    );
    img.alt = labelFor(activeKind);
    img.className = "pixelated w-24 h-24 object-contain my-1 drop-shadow";

    const nameEl = document.createElement("div");
    nameEl.className = "font-crest text-sm font-extrabold text-[#fff2c2] text-center leading-tight";
    nameEl.textContent = labelFor(activeKind);

    const descEl = document.createElement("p");
    descEl.className = "text-xs text-[#dfd5f2] text-center leading-snug m-0";
    descEl.textContent = meta?.summary ?? "Supreme battlefield champion.";

    portraitBox.append(badgeRow, img, nameEl, descEl);
  } else {
    const emptyTitle = document.createElement("div");
    emptyTitle.className = "font-crest text-xs font-bold text-[#d9b4fa] text-center";
    emptyTitle.textContent = "NO TRANSCENDENT";

    const emptyHint = document.createElement("p");
    emptyHint.className = "text-xs text-[#c9bee0] text-center m-0";
    emptyHint.textContent = "Choose an unlocked Transcendent below to lead your raid.";

    portraitBox.append(emptyTitle, emptyHint);
  }

  banner.append(portraitBox);

  const swapList = document.createElement("div");
  swapList.className = "flex flex-col gap-1.5";

  for (const kind of TRANSCENDENT_ORDER) {
    const unlocked = unlockedSet.has(kind);
    const selected = activeKind === kind;
    const reqCore = getUnlockCore(ctx.catalog.transcendent_unlocks, kind, FALLBACK_TRANS_CORE[kind] ?? 4);
    const reqShrine = getUnlockBuildingLevel(
      ctx.catalog.transcendent_unlocks,
      kind,
      FALLBACK_TRANS_SHRINE_LV[kind] ?? 1
    );

    const btn = document.createElement("button");
    btn.type = "button";
    btn.disabled = !unlocked;
    btn.className = selected
      ? "army-hero-swap-btn is-selected"
      : unlocked
        ? "army-hero-swap-btn"
        : "army-hero-swap-btn is-locked";
    btn.setAttribute(
      "aria-label",
      unlocked
        ? selected
          ? `${labelFor(kind)} equipped`
          : `Equip ${labelFor(kind)}`
        : `${labelFor(kind)} locked until Core ${reqCore} and Shrine Level ${reqShrine}`
    );

    const img = document.createElement("img");
    img.src = spriteUrl(
      ctx.bundle,
      spriteKeyForTranscendent(kind),
      "./assets/sprites/transcendent_krypton.png"
    );
    img.alt = "";
    img.className = "pixelated w-8 h-8 object-contain shrink-0";

    const textWrap = document.createElement("div");
    textWrap.className = "flex-1 min-w-0 text-left";
    const shortName = document.createElement("div");
    shortName.className = "font-crest text-xs font-bold text-[#f6efe4] truncate";
    shortName.textContent = TRANSCENDENT_SHORT_LABEL[kind] ?? kind;
    const sub = document.createElement("div");
    sub.className = "font-num text-[10px] font-bold";
    if (selected) {
      sub.className += " text-[#7be6ed]";
      sub.textContent = "EQUIPPED";
    } else if (unlocked) {
      sub.className += " text-[#d9b4fa]";
      sub.textContent = "EQUIP";
    } else {
      sub.className += " text-[#bfb4a3]";
      sub.textContent = `Core ${reqCore} | Shrine ${reqShrine}`;
    }
    textWrap.append(shortName, sub);
    btn.append(img, textWrap);

    if (unlocked) {
      btn.addEventListener("click", () => {
        if (selected) {
          return;
        }
        const next = cloneComp(ctx.village.army_comp);
        next.transcendent = kind;
        ctx.sfx.play("ui_confirm", 0.04);
        ctx.onSaveComp(next);
      });
    }

    swapList.append(btn);
  }

  banner.append(swapList);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.disabled = activeKind === null;
  clearBtn.className = "clash-btn clash-btn-stone w-full px-3 font-num text-xs mt-auto";
  clearBtn.setAttribute("aria-label", "Clear equipped Transcendent");
  clearBtn.textContent = "CLEAR";
  clearBtn.addEventListener("click", () => {
    const next = cloneComp(ctx.village.army_comp);
    next.transcendent = null;
    ctx.sfx.play("ui_back", 0.04);
    ctx.onSaveComp(next);
  });

  banner.append(clearBtn);
  return banner;
}

function buildUnitsTray(ctx: ArmyModalRenderContext): HTMLElement {
  const comp = ctx.village.army_comp;
  const usedHousing = computeUsedHousing(comp, ctx.unitStats, ctx.catalog);
  const maxHousing = ctx.limits.army_capacity;
  const unlockedUnits = new Set(ctx.limits.unlocked_units);

  const tray = document.createElement("section");
  tray.className = "army-tray";
  tray.setAttribute("aria-label", "Units Loadout Tray");

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";

  const titleGroup = document.createElement("div");
  titleGroup.className = "flex flex-wrap items-center gap-2";

  const title = document.createElement("h3");
  title.className = "font-crest text-sm font-extrabold text-[#f7d66b] tracking-wider m-0";
  title.textContent = "UNITS";

  const capPill = document.createElement("span");
  capPill.className = "clash-pill px-2.5 py-0.5 font-num text-xs font-extrabold text-[#fff2c2]";
  capPill.textContent = `${usedHousing} / ${maxHousing}`;

  const statusBadge = document.createElement("span");
  if (usedHousing === 0) {
    statusBadge.className = "army-status-badge is-empty font-num";
    statusBadge.textContent = "EMPTY ARMY";
  } else if (usedHousing < maxHousing) {
    statusBadge.className = "army-status-badge is-partial font-num";
    statusBadge.textContent = `PARTIAL (${maxHousing - usedHousing} FREE)`;
  } else {
    statusBadge.className = "army-status-badge is-full font-num";
    statusBadge.textContent = "FULL";
  }

  titleGroup.append(title, capPill, statusBadge);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.disabled = comp.units.length === 0;
  clearBtn.className = "clash-btn clash-btn-crimson px-3 font-num text-xs";
  clearBtn.setAttribute("aria-label", "Clear all trained units");
  const clearText = document.createElement("span");
  clearText.textContent = "CLEAR";
  clearBtn.append(createTrashSvg(), clearText);
  clearBtn.addEventListener("click", () => {
    const next = cloneComp(ctx.village.army_comp);
    next.units = [];
    ctx.sfx.play("ui_back", 0.04);
    ctx.onSaveComp(next);
  });

  header.append(titleGroup, clearBtn);
  tray.append(header);

  const stacksWrap = document.createElement("div");
  stacksWrap.className = "flex flex-wrap items-center gap-2 min-h-[78px]";

  if (comp.units.length === 0) {
    const emptyNote = document.createElement("div");
    emptyNote.className = "text-xs font-semibold text-[#bfb4a3] py-3 px-2";
    emptyNote.textContent = "No units prepared. Add troops from the Training Center roster below.";
    stacksWrap.append(emptyNote);
  } else {
    for (const slot of comp.units) {
      const unitLv = getUnitLevel(ctx.village.unit_levels, slot.unit);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "army-unit-chip";
      chip.title = `Click to remove 1 ${labelFor(slot.unit)}`;
      chip.setAttribute("aria-label", `Remove 1 ${labelFor(slot.unit)} (${slot.count} prepared, level ${unitLv})`);

      const stackBadge = document.createElement("span");
      stackBadge.className = "army-stack-badge font-num";
      stackBadge.textContent = `x${slot.count}`;

      const lvBadge = document.createElement("span");
      lvBadge.className = "army-lv-badge font-num";
      lvBadge.textContent = `Lv ${unitLv}`;

      const img = document.createElement("img");
      img.src = spriteUrl(ctx.bundle, spriteKeyForUnit(slot.unit), "./assets/sprites/unit_heretic.png");
      img.alt = "";
      img.className = "pixelated w-11 h-11 object-contain";

      const cap = document.createElement("span");
      cap.className = "font-crest text-[11px] font-bold text-[#f6efe4] truncate max-w-[70px]";
      cap.textContent = UNIT_SHORT_LABEL[slot.unit] ?? slot.unit;

      chip.append(stackBadge, lvBadge, img, cap);
      chip.addEventListener("click", () => {
        const next = cloneComp(ctx.village.army_comp);
        const idx = next.units.findIndex((u) => u.unit === slot.unit);
        if (idx >= 0) {
          const cur = next.units[idx];
          if (cur && cur.count > 1) {
            cur.count -= 1;
          } else {
            next.units.splice(idx, 1);
          }
          ctx.sfx.play("ui_back", 0.04);
          ctx.onSaveComp(next);
        }
      });

      stacksWrap.append(chip);
    }
  }

  tray.append(stacksWrap);

  const rosterHead = document.createElement("div");
  rosterHead.className = "flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#433a30]";
  const rosterTitle = document.createElement("span");
  rosterTitle.className = "font-crest text-xs font-bold text-[#e6dccb] tracking-wide";
  rosterTitle.textContent = `TRAINING CENTER ROSTER (Lv ${ctx.limits.training_center_level})`;
  const rosterHint = document.createElement("span");
  rosterHint.className = "font-num text-[11px] font-semibold text-[#bfb4a3]";
  rosterHint.textContent = "Tap stack card above to remove 1";
  rosterHead.append(rosterTitle, rosterHint);
  tray.append(rosterHead);

  const rosterGrid = document.createElement("div");
  rosterGrid.className = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2";

  const addUnit = (kind: string, delta: number): void => {
    const housing = getUnitHousing(kind, ctx.unitStats, ctx.catalog);
    const remaining = Math.max(0, maxHousing - usedHousing);
    const maxAdd = Math.floor(remaining / housing);
    if (maxAdd <= 0) {
      ctx.sfx.play("ui_error", 0.04);
      ctx.showToast(`Not enough army space! Need ${housing} free cap.`, true);
      return;
    }
    const qty = Math.min(delta, maxAdd);
    const next = cloneComp(ctx.village.army_comp);
    const existing = next.units.find((u) => u.unit === kind);
    if (existing) {
      existing.count += qty;
    } else {
      next.units.push({ unit: kind, count: qty });
    }
    ctx.sfx.play("ui_click", 0.04);
    ctx.onSaveComp(next);
  };

  for (const kind of UNIT_ROSTER_ORDER) {
    const unlocked = unlockedUnits.has(kind);
    const housing = getUnitHousing(kind, ctx.unitStats, ctx.catalog);
    const unitLv = getUnitLevel(ctx.village.unit_levels, kind);
    const reqTc = getUnlockBuildingLevel(ctx.catalog.unit_unlocks, kind, FALLBACK_UNIT_TC_LV[kind] ?? 1);
    const canFitOne = maxHousing - usedHousing >= housing;

    const card = document.createElement("div");
    card.className = unlocked ? "army-roster-card" : "army-roster-card is-locked";

    const info = document.createElement("div");
    info.className = "flex items-center gap-2 min-w-0";

    const img = document.createElement("img");
    img.src = spriteUrl(ctx.bundle, spriteKeyForUnit(kind), "./assets/sprites/unit_heretic.png");
    img.alt = labelFor(kind);
    img.className = "pixelated w-9 h-9 object-contain shrink-0";

    const meta = document.createElement("div");
    meta.className = "min-w-0";
    const name = document.createElement("div");
    name.className = "font-crest text-xs font-bold text-[#f6efe4] truncate";
    name.textContent = UNIT_SHORT_LABEL[kind] ?? kind;
    const sub = document.createElement("div");
    sub.className = "font-num text-[11px] font-semibold text-[#bfb4a3]";
    sub.textContent = `Lv ${unitLv} | ${housing} cap`;
    meta.append(name, sub);
    info.append(img, meta);

    const ctrl = document.createElement("div");
    ctrl.className = "flex items-center gap-1.5 shrink-0";

    if (unlocked) {
      const btn1 = document.createElement("button");
      btn1.type = "button";
      btn1.disabled = !canFitOne;
      btn1.className = "clash-btn clash-btn-emerald army-roster-btn font-num text-xs";
      btn1.setAttribute("aria-label", `Add 1 ${labelFor(kind)}`);
      btn1.textContent = "+1";
      btn1.addEventListener("click", () => addUnit(kind, 1));

      const btn5 = document.createElement("button");
      btn5.type = "button";
      btn5.disabled = !canFitOne;
      btn5.className = "clash-btn clash-btn-gold army-roster-btn font-num text-xs";
      btn5.setAttribute("aria-label", `Add 5 ${labelFor(kind)}`);
      btn5.textContent = "+5";
      btn5.addEventListener("click", () => addUnit(kind, 5));

      ctrl.append(btn1, btn5);
    } else {
      const lockBadge = document.createElement("span");
      lockBadge.className = "army-lock-badge font-num";
      lockBadge.textContent = `TC Lv ${reqTc}`;
      ctrl.append(lockBadge);
    }

    card.append(info, ctrl);
    rosterGrid.append(card);
  }

  tray.append(rosterGrid);
  return tray;
}

function buildTotemsTray(ctx: ArmyModalRenderContext): HTMLElement {
  const comp = ctx.village.army_comp;
  const usedTotems = computeUsedTotems(comp);
  const maxTotems = ctx.limits.totem_capacity;
  const forgeLv = ctx.limits.totem_forge_level;
  const unlockedTotems = new Set(ctx.limits.unlocked_totems);

  const tray = document.createElement("section");
  tray.className = "army-tray";
  tray.setAttribute("aria-label", "Totems Loadout Tray");

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";

  const titleGroup = document.createElement("div");
  titleGroup.className = "flex flex-wrap items-center gap-2";

  const title = document.createElement("h3");
  title.className = "font-crest text-sm font-extrabold text-[#d9b4fa] tracking-wider m-0";
  title.textContent = "TOTEMS";

  const capPill = document.createElement("span");
  capPill.className = "clash-pill px-2.5 py-0.5 font-num text-xs font-extrabold text-[#f5d6ff]";
  capPill.textContent = `${usedTotems} / ${maxTotems}`;

  titleGroup.append(title, capPill);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.disabled = comp.totems.length === 0;
  clearBtn.className = "clash-btn clash-btn-crimson px-3 font-num text-xs";
  clearBtn.setAttribute("aria-label", "Clear all prepared totems");
  const clearText = document.createElement("span");
  clearText.textContent = "CLEAR";
  clearBtn.append(createTrashSvg(), clearText);
  clearBtn.addEventListener("click", () => {
    const next = cloneComp(ctx.village.army_comp);
    next.totems = [];
    ctx.sfx.play("ui_back", 0.04);
    ctx.onSaveComp(next);
  });

  header.append(titleGroup, clearBtn);
  tray.append(header);

  if (forgeLv === 0) {
    const note = document.createElement("div");
    note.className = "army-info-callout font-num text-xs font-bold text-[#f7d66b]";
    note.textContent = "Build Totem Forge (Core 3+) to forge and bring Totems into battle.";
    tray.append(note);
  }

  const preparedWrap = document.createElement("div");
  preparedWrap.className = "flex flex-wrap items-center gap-2 min-h-[70px]";

  if (comp.totems.length === 0) {
    const empty = document.createElement("div");
    empty.className = "text-xs font-semibold text-[#bfb4a3] py-2 px-2";
    empty.textContent =
      forgeLv === 0
        ? "No Totems prepared."
        : "No Totems prepared. Add from the Totem Forge roster below.";
    preparedWrap.append(empty);
  } else {
    const displayLv = Math.max(1, forgeLv);
    for (const slot of comp.totems) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "army-unit-chip is-totem";
      chip.title = `Click to remove 1 ${labelFor(slot.totem)}`;
      chip.setAttribute("aria-label", `Remove 1 ${labelFor(slot.totem)} (${slot.count} prepared)`);

      const stackBadge = document.createElement("span");
      stackBadge.className = "army-stack-badge font-num";
      stackBadge.textContent = `x${slot.count}`;

      const lvBadge = document.createElement("span");
      lvBadge.className = "army-lv-badge font-num";
      lvBadge.textContent = `Lv ${displayLv}`;

      const img = document.createElement("img");
      img.src = spriteUrl(ctx.bundle, spriteKeyForTotem(slot.totem), "./assets/sprites/totem_power.png");
      img.alt = "";
      img.className = "pixelated w-10 h-10 object-contain";

      const cap = document.createElement("span");
      cap.className = "font-crest text-[11px] font-bold text-[#faf3ff] truncate max-w-[70px]";
      cap.textContent = TOTEM_SHORT_LABEL[slot.totem] ?? slot.totem;

      chip.append(stackBadge, lvBadge, img, cap);
      chip.addEventListener("click", () => {
        const next = cloneComp(ctx.village.army_comp);
        const idx = next.totems.findIndex((t) => t.totem === slot.totem);
        if (idx >= 0) {
          const cur = next.totems[idx];
          if (cur && cur.count > 1) {
            cur.count -= 1;
          } else {
            next.totems.splice(idx, 1);
          }
          ctx.sfx.play("ui_back", 0.04);
          ctx.onSaveComp(next);
        }
      });

      preparedWrap.append(chip);
    }
  }

  tray.append(preparedWrap);

  const rosterHead = document.createElement("div");
  rosterHead.className = "flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#433a30]";
  const rosterTitle = document.createElement("span");
  rosterTitle.className = "font-crest text-xs font-bold text-[#e6dccb] tracking-wide";
  rosterTitle.textContent = `TOTEM FORGE ROSTER (Lv ${forgeLv})`;
  rosterHead.append(rosterTitle);
  tray.append(rosterHead);

  const rosterGrid = document.createElement("div");
  rosterGrid.className = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2";

  for (const kind of TOTEM_ROSTER_ORDER) {
    const unlocked = forgeLv > 0 && unlockedTotems.has(kind);
    const reqForge = getUnlockBuildingLevel(
      ctx.catalog.totem_unlocks,
      kind,
      FALLBACK_TOTEM_FORGE_LV[kind] ?? 1
    );
    const canFit = unlocked && usedTotems < maxTotems;

    const card = document.createElement("div");
    card.className = unlocked ? "army-roster-card" : "army-roster-card is-locked";

    const info = document.createElement("div");
    info.className = "flex items-center gap-2 min-w-0";

    const img = document.createElement("img");
    img.src = spriteUrl(ctx.bundle, spriteKeyForTotem(kind), "./assets/sprites/totem_power.png");
    img.alt = labelFor(kind);
    img.className = "pixelated w-8 h-8 object-contain shrink-0";

    const name = document.createElement("span");
    name.className = "font-crest text-xs font-bold text-[#f6efe4] truncate";
    name.textContent = TOTEM_SHORT_LABEL[kind] ?? kind;

    info.append(img, name);

    const ctrl = document.createElement("div");
    ctrl.className = "flex items-center shrink-0";

    if (unlocked) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !canFit;
      btn.className = "clash-btn clash-btn-arcane army-roster-btn font-num text-xs";
      btn.setAttribute("aria-label", `Add 1 ${labelFor(kind)}`);
      btn.textContent = "+1";
      btn.addEventListener("click", () => {
        if (usedTotems >= maxTotems) {
          ctx.sfx.play("ui_error", 0.04);
          ctx.showToast("Totem capacity full!", true);
          return;
        }
        const next = cloneComp(ctx.village.army_comp);
        const existing = next.totems.find((t) => t.totem === kind);
        if (existing) {
          existing.count += 1;
        } else {
          next.totems.push({ totem: kind, count: 1 });
        }
        ctx.sfx.play("ui_click", 0.04);
        ctx.onSaveComp(next);
      });
      ctrl.append(btn);
    } else {
      const lockBadge = document.createElement("span");
      lockBadge.className = "army-lock-badge font-num";
      lockBadge.textContent = `Forge Lv ${reqForge}`;
      ctrl.append(lockBadge);
    }

    card.append(info, ctrl);
    rosterGrid.append(card);
  }

  tray.append(rosterGrid);
  return tray;
}

function buildBenchTray(ctx: ArmyModalRenderContext): HTMLElement {
  const buffs = ctx.unitStats.bench_buffs;
  const hpPct = (buffs.hp_bonus_bps / 100).toFixed(1);
  const atkPct = (buffs.atk_bonus_bps / 100).toFixed(1);
  const unlockedUnits = ctx.limits.unlocked_units;

  const tray = document.createElement("section");
  tray.className = "army-tray";
  tray.setAttribute("aria-label", "The Bench Passive Buffs");

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";

  const left = document.createElement("div");
  left.className = "flex flex-wrap items-center gap-2";

  const title = document.createElement("h3");
  title.className = "font-crest text-sm font-extrabold text-[#7be6ed] tracking-wider m-0";
  title.textContent = "THE BENCH";

  const slotsPill = document.createElement("span");
  slotsPill.className = "clash-pill px-2.5 py-0.5 font-num text-xs font-extrabold text-[#e6dccb]";
  slotsPill.textContent = `Bench Slots ${buffs.used_slots}/${buffs.max_slots}`;

  left.append(title, slotsPill);

  const buffBadge = document.createElement("span");
  buffBadge.className = "army-bench-buff-badge font-num";
  buffBadge.textContent = `+${hpPct}% HP / +${atkPct}% ATK`;

  header.append(left, buffBadge);
  tray.append(header);

  const chipsWrap = document.createElement("div");
  chipsWrap.className = "flex flex-wrap items-center gap-2";

  if (ctx.village.bench.length === 0) {
    const empty = document.createElement("span");
    empty.className = "text-xs font-semibold text-[#bfb4a3] py-1";
    empty.textContent =
      buffs.max_slots === 0
        ? "Upgrade your Core to Level 2 to unlock Bench slots."
        : "Assign unlocked units to passively amplify your entire army.";
    chipsWrap.append(empty);
  } else {
    ctx.village.bench.forEach((slot, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "army-bench-chip";
      chip.title = `Click to remove ${labelFor(slot.unit)} from Bench`;
      chip.setAttribute("aria-label", `Remove ${labelFor(slot.unit)} level ${slot.level} from The Bench`);

      const img = document.createElement("img");
      img.src = spriteUrl(ctx.bundle, spriteKeyForUnit(slot.unit), "./assets/sprites/unit_heretic.png");
      img.alt = "";
      img.className = "pixelated w-7 h-7 object-contain shrink-0";

      const txt = document.createElement("span");
      txt.className = "font-crest text-xs font-bold text-[#f6efe4]";
      txt.textContent = `${UNIT_SHORT_LABEL[slot.unit] ?? slot.unit} Lv ${slot.level}`;

      const rm = document.createElement("span");
      rm.className = "font-num text-xs font-extrabold text-[#fca5a5] ml-1";
      rm.textContent = "X";

      chip.append(img, txt, rm);
      chip.addEventListener("click", () => {
        ctx.sfx.play("ui_back", 0.04);
        ctx.onBenchRemove(idx);
      });

      chipsWrap.append(chip);
    });
  }

  tray.append(chipsWrap);

  const controls = document.createElement("div");
  controls.className = "flex flex-wrap items-center gap-2 pt-2 border-t border-[#433a30]";

  const select = document.createElement("select");
  select.className =
    "min-h-[44px] flex-1 min-w-[160px] rounded-lg border-2 border-[#594b3b] bg-[#14110e] px-3 text-xs font-bold text-[#f6efe4]";
  select.setAttribute("aria-label", "Choose unlocked unit to assign to The Bench");

  if (unlockedUnits.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "No unlocked units";
    select.append(opt);
    select.disabled = true;
  } else {
    for (const kind of unlockedUnits) {
      const lv = getUnitLevel(ctx.village.unit_levels, kind);
      const opt = document.createElement("option");
      opt.value = kind;
      opt.textContent = `${labelFor(kind)} (Lv ${lv})`;
      select.append(opt);
    }
  }

  const canAssign =
    buffs.max_slots > 0 && buffs.used_slots < buffs.max_slots && unlockedUnits.length > 0;

  const assignBtn = document.createElement("button");
  assignBtn.type = "button";
  assignBtn.disabled = !canAssign;
  assignBtn.className = "clash-btn clash-btn-arcane px-4 font-num text-xs";
  assignBtn.setAttribute("aria-label", "Assign selected unit to The Bench");
  assignBtn.textContent = buffs.max_slots === 0 ? "CORE 2+" : buffs.used_slots >= buffs.max_slots ? "BENCH FULL" : "ASSIGN";
  assignBtn.addEventListener("click", () => {
    const chosen = select.value;
    if (!chosen) {
      return;
    }
    ctx.sfx.play("ui_confirm", 0.04);
    ctx.onBenchAdd(chosen);
  });

  controls.append(select, assignBtn);
  tray.append(controls);

  return tray;
}

function buildBottomBattleBar(ctx: ArmyModalRenderContext): HTMLElement {
  const comp = ctx.village.army_comp;
  const usedHousing = computeUsedHousing(comp, ctx.unitStats, ctx.catalog);
  const usedTotems = computeUsedTotems(comp);

  const row = document.createElement("div");
  row.className = "flex flex-wrap items-center justify-between gap-2.5 pt-1";

  const summary = document.createElement("div");
  summary.className = "clash-pill px-3.5 py-2 font-num text-xs font-bold text-[#e6dccb] flex flex-wrap items-center gap-2";
  summary.textContent = `Ready: ${usedHousing}/${ctx.limits.army_capacity} Cap | ${usedTotems}/${ctx.limits.totem_capacity} Totems | Hero ${comp.transcendent ? "1/1" : "0/1"}`;

  const battleBtn = document.createElement("button");
  battleBtn.type = "button";
  battleBtn.className = "clash-btn clash-btn-crimson px-6 py-2.5 text-sm font-crest";
  battleBtn.setAttribute("aria-label", "Go to Battle screen");
  const label = document.createElement("span");
  label.textContent = "BATTLE";
  battleBtn.append(createSwordSvg(), label);
  battleBtn.addEventListener("click", () => {
    ctx.sfx.play("ui_confirm", 0.04);
    ctx.onOpenBattle();
  });

  row.append(summary, battleBtn);
  return row;
}

function buildRecipesView(ctx: ArmyModalRenderContext): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "space-y-3";

  const comp = ctx.village.army_comp;
  const usedHousing = computeUsedHousing(comp, ctx.unitStats, ctx.catalog);
  const usedTotems = computeUsedTotems(comp);

  const currentBar = document.createElement("div");
  currentBar.className = "clash-pill px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2";
  const curLabel = document.createElement("span");
  curLabel.className = "font-crest text-xs font-bold text-[#f7d66b]";
  curLabel.textContent = "CURRENT MY ARMY";
  const curStats = document.createElement("span");
  curStats.className = "font-num text-xs font-bold text-[#e6dccb]";
  curStats.textContent = `${usedHousing}/${ctx.limits.army_capacity} Cap | ${usedTotems}/${ctx.limits.totem_capacity} Totems | ${comp.transcendent ? TRANSCENDENT_SHORT_LABEL[comp.transcendent] ?? comp.transcendent : "No Hero"}`;
  currentBar.append(curLabel, curStats);
  wrap.append(currentBar);

  const grid = document.createElement("div");
  grid.className = "grid grid-cols-1 md:grid-cols-2 gap-3";

  for (let slotIndex = 0; slotIndex < 4; slotIndex += 1) {
    const recipe = ctx.village.saved_recipes[slotIndex];
    const card = document.createElement("section");
    card.className = "army-tray flex flex-col justify-between gap-2.5";
    card.setAttribute("aria-label", `Saved Recipe Slot ${slotIndex + 1}`);

    const top = document.createElement("div");
    top.className = "space-y-2";

    const headRow = document.createElement("div");
    headRow.className = "flex items-center justify-between gap-2";
    const slotTag = document.createElement("span");
    slotTag.className = "font-crest text-xs font-extrabold text-[#f7d66b] tracking-wider";
    slotTag.textContent = `SLOT ${slotIndex + 1}`;
    const stateTag = document.createElement("span");
    stateTag.className = recipe
      ? "font-num text-[11px] font-bold text-[#7be6ed]"
      : "font-num text-[11px] font-bold text-[#bfb4a3]";
    if (recipe) {
      const rHousing = computeUsedHousing(recipe.comp, ctx.unitStats, ctx.catalog);
      const rTotems = computeUsedTotems(recipe.comp);
      stateTag.textContent = `${rHousing} Cap | ${rTotems} Totems`;
    } else {
      stateTag.textContent = "EMPTY";
    }
    headRow.append(slotTag, stateTag);

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.maxLength = 32;
    nameInput.value = recipe ? recipe.name : "";
    nameInput.placeholder = `Recipe ${slotIndex + 1} Name`;
    nameInput.setAttribute("aria-label", `Recipe Slot ${slotIndex + 1} Name`);
    nameInput.className =
      "w-full min-h-[44px] rounded-lg border-2 border-[#594b3b] bg-[#14110e] px-3 text-sm font-bold text-[#f6efe4] placeholder-[#8a7f72]";

    top.append(headRow, nameInput);

    if (recipe) {
      const preview = document.createElement("div");
      preview.className = "flex flex-wrap items-center gap-1.5 min-h-[54px]";

      if (recipe.comp.transcendent) {
        const tChip = document.createElement("div");
        tChip.className = "army-recipe-mini is-hero";
        const tImg = document.createElement("img");
        tImg.src = spriteUrl(
          ctx.bundle,
          spriteKeyForTranscendent(recipe.comp.transcendent),
          "./assets/sprites/transcendent_krypton.png"
        );
        tImg.alt = labelFor(recipe.comp.transcendent);
        tImg.className = "pixelated w-8 h-8 object-contain";
        const tTag = document.createElement("span");
        tTag.className = "font-num text-[10px] font-extrabold text-[#f7d66b]";
        tTag.textContent = "HERO";
        tChip.append(tImg, tTag);
        preview.append(tChip);
      }

      for (const u of recipe.comp.units) {
        const uChip = document.createElement("div");
        uChip.className = "army-recipe-mini";
        const uImg = document.createElement("img");
        uImg.src = spriteUrl(ctx.bundle, spriteKeyForUnit(u.unit), "./assets/sprites/unit_heretic.png");
        uImg.alt = labelFor(u.unit);
        uImg.className = "pixelated w-8 h-8 object-contain";
        const uCnt = document.createElement("span");
        uCnt.className = "font-num text-[10px] font-extrabold text-[#fff2c2]";
        uCnt.textContent = `x${u.count}`;
        uChip.append(uImg, uCnt);
        preview.append(uChip);
      }

      for (const tm of recipe.comp.totems) {
        const tmChip = document.createElement("div");
        tmChip.className = "army-recipe-mini is-totem";
        const tmImg = document.createElement("img");
        tmImg.src = spriteUrl(ctx.bundle, spriteKeyForTotem(tm.totem), "./assets/sprites/totem_power.png");
        tmImg.alt = labelFor(tm.totem);
        tmImg.className = "pixelated w-7 h-7 object-contain";
        const tmCnt = document.createElement("span");
        tmCnt.className = "font-num text-[10px] font-extrabold text-[#f5d6ff]";
        tmCnt.textContent = `x${tm.count}`;
        tmChip.append(tmImg, tmCnt);
        preview.append(tmChip);
      }

      if (!recipe.comp.transcendent && recipe.comp.units.length === 0 && recipe.comp.totems.length === 0) {
        const emptyPrev = document.createElement("span");
        emptyPrev.className = "text-xs text-[#bfb4a3]";
        emptyPrev.textContent = "Empty army loadout.";
        preview.append(emptyPrev);
      }

      top.append(preview);
    } else {
      const emptyBox = document.createElement("div");
      emptyBox.className = "text-xs font-semibold text-[#bfb4a3] py-3 px-1";
      emptyBox.textContent = "Save your current My Army composition for quick one-click switching.";
      top.append(emptyBox);
    }

    const actions = document.createElement("div");
    actions.className = "flex flex-wrap items-center gap-2 pt-2 border-t border-[#433a30]";

    if (recipe) {
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "clash-btn clash-btn-emerald flex-1 px-3 font-num text-xs";
      loadBtn.setAttribute("aria-label", `Load recipe ${recipe.name}`);
      loadBtn.textContent = "LOAD RECIPE";
      loadBtn.addEventListener("click", () => {
        ctx.sfx.play("ui_confirm", 0.04);
        ctx.onSaveComp(cloneComp(recipe.comp));
        ctx.onTabChange("army");
      });

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "clash-btn clash-btn-gold px-3 font-num text-xs";
      saveBtn.setAttribute("aria-label", `Overwrite slot ${slotIndex + 1} with current army`);
      saveBtn.textContent = "SAVE CURRENT";
      saveBtn.addEventListener("click", () => {
        const finalName = nameInput.value.trim() || recipe.name || `Recipe ${slotIndex + 1}`;
        ctx.sfx.play("ui_confirm", 0.04);
        ctx.onSaveRecipe(slotIndex, finalName, cloneComp(ctx.village.army_comp));
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "clash-btn clash-btn-crimson px-3 font-num text-xs";
      delBtn.setAttribute("aria-label", `Delete recipe ${recipe.name}`);
      delBtn.textContent = "DELETE";
      delBtn.addEventListener("click", () => {
        ctx.sfx.play("ui_back", 0.04);
        ctx.onDeleteRecipe(slotIndex);
      });

      actions.append(loadBtn, saveBtn, delBtn);
    } else {
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "clash-btn clash-btn-gold w-full px-4 font-num text-xs";
      saveBtn.setAttribute("aria-label", `Save current army to slot ${slotIndex + 1}`);
      saveBtn.textContent = "SAVE CURRENT";
      saveBtn.addEventListener("click", () => {
        const finalName = nameInput.value.trim() || `Recipe ${slotIndex + 1}`;
        ctx.sfx.play("ui_confirm", 0.04);
        ctx.onSaveRecipe(slotIndex, finalName, cloneComp(ctx.village.army_comp));
      });
      actions.append(saveBtn);
    }

    card.append(top, actions);
    grid.append(card);
  }

  wrap.append(grid, buildBottomBattleBar(ctx));
  return wrap;
}

export function renderArmyCampModal(ctx: ArmyModalRenderContext): HTMLElement[] {
  const nodes: HTMLElement[] = [createTabRow(ctx)];

  if (ctx.activeTab === "recipes") {
    nodes.push(buildRecipesView(ctx));
    return nodes;
  }

  const grid = document.createElement("div");
  grid.className = "army-camp-grid grid grid-cols-1 md:grid-cols-[210px_1fr] gap-3";

  const leftCol = buildTranscendentBanner(ctx);

  const rightCol = document.createElement("div");
  rightCol.className = "flex flex-col gap-3 min-w-0";
  rightCol.append(
    buildUnitsTray(ctx),
    buildTotemsTray(ctx),
    buildBenchTray(ctx),
    buildBottomBattleBar(ctx)
  );

  grid.append(leftCol, rightCol);
  nodes.push(grid);
  return nodes;
}
