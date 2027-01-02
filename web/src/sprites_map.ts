import type { BuildingKindJson } from "./wasm.js";

const DEFENSE_KEYS: Record<string, string> = {
  Ballista: "defense.ballista",
  SharpshooterTower: "defense.sharpshooter_tower",
  RocketeersExperiment: "defense.rocketeers_experiment",
  AntiAirArtillery: "defense.anti_air_artillery",
  MythicalThorns: "defense.mythical_thorns",
  MysticalElvesWatchtower: "defense.mystical_elves_watchtower",
  WrathfulOrb: "defense.wrathful_orb",
  BrimstoneBrazier: "defense.brimstone_brazier",
  FrostObelisk: "defense.frost_obelisk",
};

const OFFENSE_KEYS: Record<string, string> = {
  TrainingCenter: "offense.training_center",
  Hub: "offense.hub",
  TranscendentShrine: "offense.transcendent_shrine",
  TotemForge: "offense.totem_forge",
  AwakeningChamber: "offense.awakening_chamber",
  BuildersWorkshop: "offense.builders_workshop",
};

const STORAGE_KEYS: Record<string, string> = {
  TokenVault: "storage.token_vault",
  EssenceVessel: "storage.essence_vessel",
};

export type HeraldMood = "idle" | "talk" | "excited";

export const HERALD_PORTRAIT_KEYS: Record<HeraldMood, string> = {
  idle: "portrait.herald.idle",
  talk: "portrait.herald.talk",
  excited: "portrait.herald.excited",
};

export type BuilderPose = "walk" | "hammer";

export const BUILDER_ACTOR_KEYS: Record<BuilderPose, string> = {
  walk: "actor.builder.walk",
  hammer: "actor.builder.hammer",
};

const TRAP_KEYS: Record<string, string> = {
  Landmines: "trap.landmines",
  PoisonousVines: "trap.poisonous_vines",
  Cloud: "trap.cloud",
  AngryCloud: "trap.angry_cloud",
};

const UNIT_KEYS: Record<string, string> = {
  Heretics: "unit.heretic",
  Sharpshooter: "unit.sharpshooter",
  Crusader: "unit.crusader",
  CavalryKnights: "unit.cavalry_knights",
  Brutes: "unit.brutes",
  Gryphon: "unit.gryphon",
  Wyrm: "unit.wyrm",
};

const TRANSCENDENT_KEYS: Record<string, string> = {
  Krypton: "transcendent.krypton",
  Euphenia: "transcendent.euphenia",
  Midas: "transcendent.midas",
  CountRaatid: "transcendent.count_raatid",
};

const TOTEM_KEYS: Record<string, string> = {
  Power: "totem.power",
  Endurance: "totem.endurance",
  Immortality: "totem.immortality",
  Focus: "totem.focus",
  Redemption: "totem.redemption",
  Mist: "totem.mist",
};

export const DISPLAY_LABELS: Record<string, string> = {
  Core: "Crystal Core",
  Wall: "Stone Wall",
  Ballista: "Ballista",
  SharpshooterTower: "Sharpshooter Tower",
  RocketeersExperiment: "Rocketeer's Experiment",
  AntiAirArtillery: "Anti-Air Artillery",
  MythicalThorns: "Mythical Thorns",
  MysticalElvesWatchtower: "Mystical Elve's Watchtower",
  WrathfulOrb: "Wrathful Orb",
  BrimstoneBrazier: "Brimstone Brazier",
  FrostObelisk: "Frost Obelisk",
  TokenVault: "Token Vault",
  EssenceVessel: "Essence Vessel",
  TrainingCenter: "Training Center",
  Hub: "Hub",
  TranscendentShrine: "Transcendent Shrine",
  TotemForge: "Totem Forge",
  AwakeningChamber: "Awakening Chamber",
  BuildersWorkshop: "Builder's Workshop",
  Landmines: "Landmines",
  PoisonousVines: "Poisonous Vines",
  Cloud: "Cloud",
  AngryCloud: "Angry Cloud",
  Heretics: "Heretics",
  Sharpshooter: "Sharpshooter",
  Crusader: "Crusader",
  CavalryKnights: "Cavalry Knights",
  Brutes: "Brutes",
  Gryphon: "Gryphon",
  Wyrm: "Wyrm",
  Krypton: "Krypton the Wrathful Soul",
  Euphenia: "Euphenia the Archangel",
  Midas: "Midas the Golden King",
  CountRaatid: "Count Raatid the Ancient Vampire",
  Power: "Totem of Power",
  Endurance: "Totem of Endurance",
  Immortality: "Totem of Immortality",
  Focus: "Totem of Focus",
  Redemption: "Totem of Redemption",
  Mist: "Totem of Mist",
};

export function spriteKeyForBuilding(kind: BuildingKindJson, level?: number): string {
  let base: string;
  if (kind === "Core") {
    base = "building.core";
  } else if (kind === "Wall") {
    base = "building.wall";
  } else if ("Defense" in kind) {
    base = DEFENSE_KEYS[kind.Defense.kind] ?? "defense.ballista";
  } else if ("Storage" in kind) {
    base = STORAGE_KEYS[kind.Storage.kind] ?? "storage.token_vault";
  } else {
    base = OFFENSE_KEYS[kind.Offense.kind] ?? "offense.training_center";
  }
  if (level !== undefined && level >= 1 && level <= 7) {
    return `${base}.lv${level}`;
  }
  return base;
}

export function buildingKindName(kind: BuildingKindJson): string {
  if (kind === "Core") {
    return "Core";
  }
  if (kind === "Wall") {
    return "Wall";
  }
  if ("Defense" in kind) {
    return kind.Defense.kind;
  }
  if ("Storage" in kind) {
    return kind.Storage.kind;
  }
  return kind.Offense.kind;
}

export function spriteKeyForHeraldPortrait(mood: HeraldMood): string {
  return HERALD_PORTRAIT_KEYS[mood];
}

export function spriteKeyForBuilder(pose: BuilderPose): string {
  return BUILDER_ACTOR_KEYS[pose];
}

export function spriteKeyForTrap(kind: string): string {
  return TRAP_KEYS[kind] ?? "trap.landmines";
}

export function spriteKeyForUnit(kind: string): string {
  return UNIT_KEYS[kind] ?? "unit.heretic";
}

export function spriteKeyForTranscendent(kind: string): string {
  return TRANSCENDENT_KEYS[kind] ?? "transcendent.krypton";
}

export function spriteKeyForTotem(kind: string): string {
  return TOTEM_KEYS[kind] ?? "totem.power";
}

export function labelFor(kindName: string): string {
  return DISPLAY_LABELS[kindName] ?? kindName;
}
