export interface WasmExports {
  memory: WebAssembly.Memory;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (ptr: number, size: number) => void;
  __wasm_call_ctors?: () => void;
  liege_core_version: () => number;
  liege_max_core_level: () => number;
  liege_defense_effective_dps: (defenseCode: number, level: number, unitCode: number) => number;
  liege_catalog_json: (outPtr: number, outLen: number) => number;
  liege_starter_village_json: (createdAtSecs: bigint, outPtr: number, outLen: number) => number;
  liege_bench_buffs_json: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  liege_advance_village_json: (nowSecs: bigint, inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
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

export interface CoreCatalogPayload {
  version: number;
  max_core_level: number;
  grid_width: number;
  grid_height: number;
  core_tiers: Array<Record<string, unknown>>;
  defenses: Array<Record<string, unknown>>;
  traps: Array<Record<string, unknown>>;
  offense_buildings: Array<Record<string, unknown>>;
  units: Array<Record<string, unknown>>;
  totems: Array<Record<string, unknown>>;
  transcendents: Array<Record<string, unknown>>;
}

export interface VillageStatePayload {
  core_level: number;
  builder_count: number;
  gold: number;
  elixir: number;
  last_saved_timestamp: number;
  buildings: Array<Record<string, unknown>>;
  upgrades: Array<Record<string, unknown>>;
  bench: BenchSlotInput[];
}

export interface AdvanceVillagePayload {
  elapsed_secs: number;
  village: VillageStatePayload;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class LiegeCoreWasm {
  private readonly exports: WasmExports;

  private constructor(exports: WasmExports) {
    this.exports = exports;
  }

  static async load(wasmUrl: string): Promise<LiegeCoreWasm> {
    const response = await fetch(wasmUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch WASM module: ${response.status}`);
    }
    const bytes = await response.arrayBuffer();
    return LiegeCoreWasm.fromBytes(bytes);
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
    const maxCap = 1024 * 1024;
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

  advanceVillage(nowSecs: number, village: VillageStatePayload): AdvanceVillagePayload {
    const raw = this.callJsonInOut(village, 65536, (inPtr, inLen, outPtr, cap) =>
      this.exports.liege_advance_village_json(LiegeCoreWasm.toU64BigInt(nowSecs), inPtr, inLen, outPtr, cap)
    );
    return JSON.parse(raw) as AdvanceVillagePayload;
  }
}
