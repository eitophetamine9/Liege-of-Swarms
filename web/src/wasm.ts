export interface WasmExports {
  memory: WebAssembly.Memory;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (ptr: number, size: number) => void;
  __wasm_call_ctors?: () => void;
  liege_core_version: () => number;
  liege_max_core_level: () => number;
  liege_defense_effective_dps: (defenseCode: number, level: number, unitCode: number) => number;
  liege_catalog_json: (outPtr: number, outLen: number) => number;
  liege_campaigns_json: (outPtr: number, outLen: number) => number;
  liege_starter_village_json: (createdAtSecs: bigint, outPtr: number, outLen: number) => number;
  liege_bench_buffs_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_unit_stats_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_advance_village_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_place_building_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_build_building_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_village_limits_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_move_building_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_apply_layout_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_save_layout_slot_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_activate_layout_slot_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_copy_layout_slot_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_start_upgrade_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_start_upgrade_auto_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_start_awakening_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_toggle_orb_mode_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_claim_campaign_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_building_upgrade_cost_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_queue_upgrade_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_cancel_queued_upgrade_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_simulate_raid_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_set_army_comp_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_save_recipe_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_delete_recipe_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_generate_skirmish_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_pay_scout_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_claim_skirmish_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
}

export interface GridPos {
  x: number;
  y: number;
}

export interface Footprint {
  w: number;
  h: number;
}

export type BuildingKindJson =
  | "Core"
  | "Wall"
  | { Defense: { kind: string } }
  | { Offense: { kind: string } }
  | { Storage: { kind: string } };

export interface PlacedBuildingPayload {
  id: number;
  kind: BuildingKindJson;
  level: number;
  pos: GridPos;
  footprint: Footprint;
  orb_mode: string;
}

export interface PlacedTrapPayload {
  id: number;
  kind: string;
  level: number;
  pos: GridPos;
}

export interface BuildingPlacementPayload {
  id: number;
  pos: GridPos;
}

export interface TrapPlacementPayload {
  id: number;
  pos: GridPos;
}

export interface SavedLayoutSlotPayload {
  name: string;
  buildings: BuildingPlacementPayload[];
  traps: TrapPlacementPayload[];
}

export interface UpgradeOrderPayload {
  builder_id: number;
  building_id: number;
  target_level: number;
  started_at_secs: number;
  duration_secs: number;
}

export interface QueuedUpgradeOrderPayload {
  building_id: number;
  target_level: number;
  duration_secs: number;
  gold_cost: number;
  elixir_cost: number;
}

export interface UnitLevelsPayload {
  heretics: number;
  sharpshooter: number;
  crusader: number;
  cavalry_knights: number;
  brutes: number;
  gryphon: number;
  wyrm: number;
}

export interface ResearchOrderPayload {
  unit: string;
  target_level: number;
  started_at_secs: number;
  duration_secs: number;
}

export interface BenchSlotInput {
  unit: string;
  level: number;
  count: number;
}

export interface BenchBuffsResult {
  hp_bonus_bps: number;
  atk_bonus_bps: number;
  used_slots: number;
  max_slots: number;
}

export interface DefenseDefPayload {
  kind: string;
  level: number;
  hp: number;
  dps: number;
  min_range_tiles: number;
  max_range_tiles: number;
  splash_radius_tenths: number;
  target_domain: string;
  footprint: Footprint;
  is_hidden_popup: boolean;
  is_mythical: boolean;
  orb_mode: string;
  upgrade_secs: number;
}

export interface OffenseBuildingDefPayload {
  kind: string;
  level: number;
  hp: number;
  footprint: Footprint;
  capacity_bonus: number;
  upgrade_secs: number;
}

export interface StorageBuildingDefPayload {
  kind: string;
  level: number;
  hp: number;
  footprint: Footprint;
  storage_capacity: number;
  upgrade_secs: number;
}

export interface CoreTierPayload {
  level: number;
  core_hp: number;
  max_builders: number;
  max_housing: number;
  max_bench_slots: number;
  max_totem_capacity: number;
  upgrade_secs: number;
  gold_per_hour: number;
  elixir_per_hour: number;
  base_storage: number;
}

export interface BuildingRuleSpecPayload {
  kind: BuildingKindJson;
  unlock_core: number;
  max_count_by_core: number[];
  build_gold: number;
  build_elixir: number;
  build_secs: number;
  footprint: Footprint;
}

export interface ArmyUnitSlotPayload {
  unit: string;
  count: number;
}

export interface ArmyTotemSlotPayload {
  totem: string;
  count: number;
}

export interface ArmyCompositionPayload {
  units: ArmyUnitSlotPayload[];
  totems: ArmyTotemSlotPayload[];
  transcendent: string | null;
}

export interface ArmyRecipePayload {
  name: string;
  comp: ArmyCompositionPayload;
}

export type SkirmishArchetype =
  | "Auto"
  | "CitadelRing"
  | "VaultLabyrinth"
  | "SkyguardBastion"
  | "MythicalKillbox"
  | "TwinCourtyard"
  | "TrappedGauntlet";

export interface UnlockSpecPayload {
  kind: string;
  unlock_core: number;
  unlock_building_level?: number;
}

export interface VillageLimitsReportPayload {
  army_capacity: number;
  totem_capacity: number;
  max_gold: number;
  max_elixir: number;
  unlocked_units: string[];
  unlocked_totems: string[];
  unlocked_transcendents: string[];
  max_builders: number;
  core_builders: number;
  workshop_builders: number;
  rune_builders: number;
  total_runes: number;
  next_rune_builder_at: number;
  training_center_level: number;
  totem_forge_level: number;
  shrine_level: number;
}

export interface CoreCatalogPayload {
  version: number;
  max_core_level: number;
  grid_width: number;
  grid_height: number;
  core_tiers: CoreTierPayload[];
  defenses: DefenseDefPayload[];
  traps: Array<Record<string, unknown>>;
  offense_buildings: OffenseBuildingDefPayload[];
  storage_buildings: StorageBuildingDefPayload[];
  units: Array<Record<string, unknown>>;
  totems: Array<Record<string, unknown>>;
  transcendents: Array<Record<string, unknown>>;
  building_rules: BuildingRuleSpecPayload[];
  unit_unlocks: UnlockSpecPayload[];
  totem_unlocks: UnlockSpecPayload[];
  transcendent_unlocks: UnlockSpecPayload[];
}

export interface VillageStatePayload {
  core_level: number;
  builder_count: number;
  gold: number;
  elixir: number;
  last_saved_timestamp: number;
  buildings: PlacedBuildingPayload[];
  traps: PlacedTrapPayload[];
  upgrades: UpgradeOrderPayload[];
  queued_upgrades: QueuedUpgradeOrderPayload[];
  bench: BenchSlotInput[];
  unit_levels: UnitLevelsPayload;
  active_research: ResearchOrderPayload | null;
  campaign_stars: number[];
  army_comp: ArmyCompositionPayload;
  saved_recipes: ArmyRecipePayload[];
  active_layout_slot: number;
  layout_slots: SavedLayoutSlotPayload[];
}

export interface SkirmishStagePayload {
  seed: number;
  core_level: number;
  archetype: string;
  name: string;
  strategy_hint: string;
  scout_cost_gold: number;
  reward_gold: number;
  reward_elixir: number;
  village: VillageStatePayload;
}

export interface SkirmishClaimResultPayload {
  gold_awarded: number;
  elixir_awarded: number;
  village: VillageStatePayload;
}

export interface AdvanceVillagePayload {
  elapsed_secs: number;
  village: VillageStatePayload;
}

export interface CampaignStagePayload {
  id: number;
  name: string;
  subtitle: string;
  strategy_hint: string;
  recommended_core: number;
  reward_gold: number;
  reward_elixir: number;
  village: VillageStatePayload;
}

export interface CampaignClaimResultPayload {
  gold_awarded: number;
  elixir_awarded: number;
  best_stars: number;
  village: VillageStatePayload;
}

export interface EffectiveUnitStatPayload {
  kind: string;
  level: number;
  is_airborne: boolean;
  housing_space: number;
  base_hp: number;
  buffed_hp: number;
  base_dps: number;
  buffed_dps: number;
  awakening_elixir_cost: number;
  awakening_secs: number;
  can_awaken_next: boolean;
}

export interface UnitStatsReportPayload {
  chamber_level: number;
  bench_buffs: BenchBuffsResult;
  units: EffectiveUnitStatPayload[];
}

export interface UnitDeployPayload {
  tick: number;
  kind: string;
  level: number;
  pos: GridPos;
}

export interface TranscendentDeployPayload {
  tick: number;
  kind: string;
  level: number;
  pos: GridPos;
}

export interface TotemDeployPayload {
  tick: number;
  kind: string;
  level: number;
  pos: GridPos;
}

export interface UpgradeCostPayload {
  gold: number;
  elixir: number;
  duration_secs: number;
}

export interface RaidPlanPayload {
  seed: number;
  village: VillageStatePayload;
  attacker_core_level: number;
  attacker_army_capacity: number;
  attacker_bench: BenchSlotInput[];
  attacker_army_comp?: ArmyCompositionPayload | null;
  units: UnitDeployPayload[];
  transcendents: TranscendentDeployPayload[];
  totems: TotemDeployPayload[];
  max_ticks: number;
}

export interface BuildingSnapshotPayload {
  id: number;
  hp: number;
  max_hp: number;
  destroyed: boolean;
  revealed: boolean;
  stunned: boolean;
}

export interface ActorSnapshotPayload {
  id: number;
  is_transcendent: boolean;
  unit_kind: string | null;
  transcendent_kind: string | null;
  is_airborne: boolean;
  x10: number;
  y10: number;
  hp: number;
  max_hp: number;
  alive: boolean;
  cloaked: boolean;
  invulnerable: boolean;
  enraged: boolean;
  attacking: boolean;
  target_x10: number;
  target_y10: number;
}

export interface ShotEventPayload {
  from_x10: number;
  from_y10: number;
  to_x10: number;
  to_y10: number;
  style: number;
}

export interface TotemSnapshotPayload {
  kind: string;
  x10: number;
  y10: number;
  radius_tenths: number;
  remaining_ticks: number;
}

export interface TrapSnapshotPayload {
  id: number;
  kind: string;
  x10: number;
  y10: number;
  triggered: boolean;
  puddle_ticks: number;
}

export interface RaidFramePayload {
  tick: number;
  destruction_pct: number;
  buildings: BuildingSnapshotPayload[];
  actors: ActorSnapshotPayload[];
  shots: ShotEventPayload[];
  active_totems: TotemSnapshotPayload[];
  traps: TrapSnapshotPayload[];
}

export interface RaidReplayPayload {
  seed: number;
  total_ticks: number;
  destruction_pct: number;
  core_destroyed: boolean;
  stars: number;
  milestones: number;
  full_clear: boolean;
  bench_buffs: BenchBuffsResult;
  active_transcendent: string | null;
  units_deployed: number;
  units_survived: number;
  frames: RaidFramePayload[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const EXPECTED_WASM_ABI = 11;

export class LiegeCoreWasm {
  private readonly exports: WasmExports;

  private constructor(exports: WasmExports) {
    this.exports = exports;
  }

  static async load(wasmUrl: string): Promise<LiegeCoreWasm> {
    const response = await fetch(wasmUrl, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Failed to fetch WASM module: ${response.status}`);
    }
    const core = await LiegeCoreWasm.fromBytes(await response.arrayBuffer());
    if (
      core.hasLayoutExport() &&
      core.hasLayoutSlotExports() &&
      core.hasQueueExports() &&
      core.hasArmyAndSkirmishExports() &&
      core.version() >= EXPECTED_WASM_ABI
    ) {
      return core;
    }
    const sep = wasmUrl.includes("?") ? "&" : "?";
    const freshResponse = await fetch(`${wasmUrl}${sep}t=${Date.now()}`, { cache: "reload" });
    if (!freshResponse.ok) {
      throw new Error(`Failed to fetch fresh WASM module: ${freshResponse.status}`);
    }
    return LiegeCoreWasm.fromBytes(await freshResponse.arrayBuffer());
  }

  static async fromBytes(bytes: BufferSource): Promise<LiegeCoreWasm> {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exports = instance.exports as unknown as WasmExports;
    if (typeof exports.__wasm_call_ctors === "function") {
      exports.__wasm_call_ctors();
    }
    return new LiegeCoreWasm(exports);
  }

  version(): number {
    return this.exports.liege_core_version() >>> 0;
  }

  hasLayoutExport(): boolean {
    return typeof this.exports.liege_apply_layout_json === "function";
  }

  hasLayoutSlotExports(): boolean {
    return (
      typeof this.exports.liege_save_layout_slot_json === "function" &&
      typeof this.exports.liege_activate_layout_slot_json === "function" &&
      typeof this.exports.liege_copy_layout_slot_json === "function"
    );
  }

  hasQueueExports(): boolean {
    return (
      typeof this.exports.liege_queue_upgrade_json === "function" &&
      typeof this.exports.liege_cancel_queued_upgrade_json === "function"
    );
  }

  hasArmyAndSkirmishExports(): boolean {
    return (
      typeof this.exports.liege_set_army_comp_json === "function" &&
      typeof this.exports.liege_save_recipe_json === "function" &&
      typeof this.exports.liege_delete_recipe_json === "function" &&
      typeof this.exports.liege_generate_skirmish_json === "function" &&
      typeof this.exports.liege_pay_scout_json === "function" &&
      typeof this.exports.liege_claim_skirmish_json === "function"
    );
  }

  maxCoreLevel(): number {
    return this.exports.liege_max_core_level() >>> 0;
  }

  defenseEffectiveDps(defenseCode: number, level: number, unitCode: number): number {
    return this.exports.liege_defense_effective_dps(defenseCode, level, unitCode) >>> 0;
  }

  private static toU64BigInt(value: number): bigint {
    if (!Number.isFinite(value) || value <= 0) {
      return 0n;
    }
    return BigInt(Math.floor(value));
  }

  private readJsonOut(initialCap: number, writer: (outPtr: number, cap: number) => number): string {
    const maxCap = 8 * 1024 * 1024;
    let outCap = Math.max(1024, initialCap);
    while (outCap <= maxCap) {
      const outPtr = this.exports.blood_alloc(outCap, 16) >>> 0;
      if (outPtr === 0) {
        throw new Error("WASM output buffer allocation failed");
      }
      try {
        const written = writer(outPtr, outCap);
        if (written === -2) {
          outCap *= 2;
          continue;
        }
        if (written < 0) {
          throw new Error(`WASM JSON call failed with code ${written}`);
        }
        const view = new Uint8Array(this.exports.memory.buffer, outPtr, written);
        return decoder.decode(view);
      } finally {
        this.exports.blood_free(outPtr, outCap);
      }
    }
    throw new Error("WASM JSON output exceeded maximum buffer size");
  }

  private callJsonInOut(payload: unknown, outCap: number, invoke: (inPtr: number, inLen: number, outPtr: number, cap: number) => number): string {
    const encoded = encoder.encode(JSON.stringify(payload));
    const inLen = Math.max(1, encoded.length);
    const inPtr = this.exports.blood_alloc(inLen, 16) >>> 0;
    if (inPtr === 0) {
      throw new Error("WASM input buffer allocation failed");
    }
    try {
      new Uint8Array(this.exports.memory.buffer, inPtr, encoded.length).set(encoded);
      return this.readJsonOut(outCap, (outPtr, cap) => invoke(inPtr, encoded.length, outPtr, cap));
    } finally {
      this.exports.blood_free(inPtr, inLen);
    }
  }

  catalog(): CoreCatalogPayload {
    const raw = this.readJsonOut(65536, (outPtr, cap) => this.exports.liege_catalog_json(outPtr, cap));
    return JSON.parse(raw) as CoreCatalogPayload;
  }

  campaigns(): CampaignStagePayload[] {
    const raw = this.readJsonOut(131072, (outPtr, cap) => this.exports.liege_campaigns_json(outPtr, cap));
    return JSON.parse(raw) as CampaignStagePayload[];
  }

  starterVillage(createdAtSecs: number): VillageStatePayload {
    const raw = this.readJsonOut(32768, (outPtr, cap) =>
      this.exports.liege_starter_village_json(LiegeCoreWasm.toU64BigInt(createdAtSecs), outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  computeBenchBuffs(coreLevel: number, slots: BenchSlotInput[]): BenchBuffsResult {
    const raw = this.callJsonInOut({ core_level: coreLevel, slots }, 4096, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_bench_buffs_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as BenchBuffsResult;
  }

  unitStats(village: VillageStatePayload): UnitStatsReportPayload {
    const raw = this.callJsonInOut(village, 16384, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_unit_stats_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as UnitStatsReportPayload;
  }

  advanceVillage(nowSecs: number, village: VillageStatePayload): AdvanceVillagePayload {
    const raw = this.callJsonInOut(village, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_advance_village_json(LiegeCoreWasm.toU64BigInt(nowSecs), inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as AdvanceVillagePayload;
  }

  placeBuilding(village: VillageStatePayload, building: PlacedBuildingPayload): VillageStatePayload {
    const raw = this.callJsonInOut({ village, building }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_place_building_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  buildBuilding(
    nowSecs: number,
    village: VillageStatePayload,
    builderId: number,
    building: PlacedBuildingPayload
  ): VillageStatePayload {
    const raw = this.callJsonInOut(
      { village, builder_id: builderId, building },
      65536,
      (inPtr, inLen, outPtr, cap) =>
        this.exports.liege_build_building_json(LiegeCoreWasm.toU64BigInt(nowSecs), inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  villageLimits(village: VillageStatePayload): VillageLimitsReportPayload {
    const raw = this.callJsonInOut(village, 8192, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_village_limits_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageLimitsReportPayload;
  }

  moveBuilding(village: VillageStatePayload, buildingId: number, newPos: GridPos): VillageStatePayload {
    const raw = this.callJsonInOut({ village, building_id: buildingId, new_pos: newPos }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_move_building_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  applyLayout(
    village: VillageStatePayload,
    buildings: BuildingPlacementPayload[],
    traps: TrapPlacementPayload[]
  ): VillageStatePayload {
    if (!this.hasLayoutExport()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, buildings, traps }, 131072, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_apply_layout_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  saveLayoutSlot(
    village: VillageStatePayload,
    slotIndex: number,
    name: string,
    buildings: BuildingPlacementPayload[],
    traps: TrapPlacementPayload[],
    activate: boolean
  ): VillageStatePayload {
    if (!this.hasLayoutSlotExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut(
      { village, slot_index: slotIndex, name, buildings, traps, activate },
      131072,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_save_layout_slot_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  activateLayoutSlot(village: VillageStatePayload, slotIndex: number): VillageStatePayload {
    if (!this.hasLayoutSlotExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut(
      { village, slot_index: slotIndex },
      131072,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_activate_layout_slot_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  copyLayoutSlot(village: VillageStatePayload, fromSlot: number, toSlot: number): VillageStatePayload {
    if (!this.hasLayoutSlotExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut(
      { village, from_slot: fromSlot, to_slot: toSlot },
      131072,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_copy_layout_slot_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  startUpgradeAuto(nowSecs: number, village: VillageStatePayload, builderId: number, buildingId: number): VillageStatePayload {
    const raw = this.callJsonInOut(
      { village, builder_id: builderId, building_id: buildingId },
      65536,
      (inPtr, inLen, outPtr, cap) =>
        this.exports.liege_start_upgrade_auto_json(LiegeCoreWasm.toU64BigInt(nowSecs), inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  startAwakening(nowSecs: number, village: VillageStatePayload, unit: string): VillageStatePayload {
    const raw = this.callJsonInOut({ village, unit }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_start_awakening_json(LiegeCoreWasm.toU64BigInt(nowSecs), inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  toggleOrbMode(village: VillageStatePayload, buildingId: number): VillageStatePayload {
    const raw = this.callJsonInOut({ village, building_id: buildingId }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_toggle_orb_mode_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  claimCampaign(village: VillageStatePayload, stageId: number, stars: number): CampaignClaimResultPayload {
    const raw = this.callJsonInOut({ village, stage_id: stageId, stars }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_claim_campaign_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as CampaignClaimResultPayload;
  }

  buildingUpgradeCost(kind: BuildingKindJson, level: number): UpgradeCostPayload {
    const raw = this.callJsonInOut({ kind, level }, 4096, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_building_upgrade_cost_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as UpgradeCostPayload;
  }

  queueUpgrade(village: VillageStatePayload, buildingId: number): VillageStatePayload {
    if (!this.hasQueueExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, building_id: buildingId }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_queue_upgrade_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  cancelQueuedUpgrade(village: VillageStatePayload, buildingId: number): VillageStatePayload {
    if (!this.hasQueueExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, building_id: buildingId }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_cancel_queued_upgrade_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  simulateRaid(plan: RaidPlanPayload): RaidReplayPayload {
    const raw = this.callJsonInOut(plan, 262144, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_simulate_raid_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as RaidReplayPayload;
  }

  setArmyComp(village: VillageStatePayload, comp: ArmyCompositionPayload): VillageStatePayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, comp }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_set_army_comp_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  saveArmyRecipe(
    village: VillageStatePayload,
    slotIndex: number,
    name: string,
    comp: ArmyCompositionPayload
  ): VillageStatePayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut(
      { village, slot_index: slotIndex, name, comp },
      65536,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_save_recipe_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  deleteArmyRecipe(village: VillageStatePayload, slotIndex: number): VillageStatePayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, slot_index: slotIndex }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_delete_recipe_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  generateSkirmish(seed: number, coreLevel: number, archetype: SkirmishArchetype): SkirmishStagePayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const safeSeed = Number.isFinite(seed) && seed >= 0 ? Math.floor(seed) : 0;
    const raw = this.callJsonInOut(
      { seed: safeSeed, core_level: coreLevel, archetype },
      131072,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_generate_skirmish_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as SkirmishStagePayload;
  }

  payScout(village: VillageStatePayload, targetCore: number): VillageStatePayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut({ village, target_core: targetCore }, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_pay_scout_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as VillageStatePayload;
  }

  claimSkirmish(
    village: VillageStatePayload,
    targetCore: number,
    milestones: number,
    destructionPct: number
  ): SkirmishClaimResultPayload {
    if (!this.hasArmyAndSkirmishExports()) {
      throw new Error("Cached simulation binary is outdated. Please hard-refresh the page.");
    }
    const raw = this.callJsonInOut(
      {
        village,
        target_core: targetCore,
        milestones,
        destruction_pct: destructionPct,
      },
      65536,
      (inPtr, inLen, outPtr, cap) => this.exports.liege_claim_skirmish_json(inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as SkirmishClaimResultPayload;
  }
}
