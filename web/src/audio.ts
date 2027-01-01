export type SfxKey =
  | "ui_click"
  | "ui_confirm"
  | "ui_back"
  | "ui_error"
  | "panel_open"
  | "panel_close"
  | "building_select"
  | "building_place"
  | "building_move"
  | "coins"
  | "upgrade_start"
  | "upgrade_done"
  | "unit_deploy"
  | "transcendent_deploy"
  | "totem_cast"
  | "hit_melee"
  | "hit_ranged"
  | "hit_splash"
  | "hit_beam"
  | "building_destroy"
  | "milestone"
  | "victory"
  | "defeat";

interface SfxManifest {
  version: number;
  license: string;
  sounds: Record<string, { path: string; source: string }>;
}

const STORAGE_MUTE_KEY = "liege_sfx_muted_v1";
const STORAGE_VOL_KEY = "liege_sfx_volume_v1";

const COOLDOWNS_MS: Partial<Record<SfxKey, number>> = {
  hit_melee: 90,
  hit_ranged: 95,
  hit_splash: 140,
  hit_beam: 160,
  building_destroy: 150,
  unit_deploy: 45,
};

const BASE_GAINS: Partial<Record<SfxKey, number>> = {
  ui_click: 0.45,
  ui_confirm: 0.55,
  ui_back: 0.45,
  ui_error: 0.55,
  panel_open: 0.5,
  panel_close: 0.45,
  building_select: 0.5,
  building_place: 0.7,
  building_move: 0.65,
  coins: 0.65,
  upgrade_start: 0.7,
  upgrade_done: 0.8,
  unit_deploy: 0.45,
  transcendent_deploy: 0.85,
  totem_cast: 0.65,
  hit_melee: 0.24,
  hit_ranged: 0.22,
  hit_splash: 0.42,
  hit_beam: 0.22,
  building_destroy: 0.58,
  milestone: 0.78,
  victory: 0.82,
  defeat: 0.75,
};

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
  }
}

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private rawBuffers = new Map<SfxKey, ArrayBuffer>();
  private lastPlayed = new Map<SfxKey, number>();
  private muted: boolean;
  private volume: number;
  private decodingStarted = false;

  private constructor() {
    this.muted = safeStorageGet(STORAGE_MUTE_KEY) === "1";
    const rawVol = safeStorageGet(STORAGE_VOL_KEY);
    if (rawVol !== null && rawVol.trim() !== "") {
      const parsed = Number(rawVol);
      this.volume = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0.75;
    } else {
      this.volume = 0.75;
    }
  }

  static async load(manifestUrl: string): Promise<SoundManager> {
    const mgr = new SoundManager();
    try {
      const resp = await fetch(manifestUrl);
      if (!resp.ok) {
        return mgr;
      }
      const manifest = (await resp.json()) as SfxManifest;
      const entries = Object.entries(manifest.sounds) as [SfxKey, { path: string }][];
      await Promise.all(
        entries.map(async ([key, info]) => {
          try {
            const res = await fetch(`./${info.path}`);
            if (res.ok) {
              mgr.rawBuffers.set(key, await res.arrayBuffer());
            }
          } catch {
          }
        })
      );
    } catch {
    }
    return mgr;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) {
        return;
      }
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.decodingStarted) {
      this.decodingStarted = true;
      void this.decodeAll();
    }
  }

  private async decodeAll(): Promise<void> {
    if (!this.ctx) {
      return;
    }
    const ctx = this.ctx;
    const entries = [...this.rawBuffers.entries()];
    this.rawBuffers.clear();
    await Promise.all(
      entries.map(async ([key, raw]) => {
        try {
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          this.buffers.set(key, decoded);
        } catch {
        }
      })
    );
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    safeStorageSet(STORAGE_MUTE_KEY, next ? "1" : "0");
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setVolume(next: number): void {
    const clamped = Math.max(0, Math.min(1, next));
    this.volume = clamped;
    safeStorageSet(STORAGE_VOL_KEY, clamped.toFixed(2));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.value = clamped;
    }
  }

  play(key: SfxKey, pitchJitter = 0.06): void {
    if (this.muted || this.volume <= 0) {
      return;
    }
    this.unlock();
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const now = performance.now();
    const cooldown = COOLDOWNS_MS[key] ?? 0;
    const prev = this.lastPlayed.get(key) ?? 0;
    if (cooldown > 0 && now - prev < cooldown) {
      return;
    }
    const buf = this.buffers.get(key);
    if (!buf) {
      return;
    }
    this.lastPlayed.set(key, now);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (pitchJitter > 0) {
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
    }
    const gain = this.ctx.createGain();
    gain.gain.value = BASE_GAINS[key] ?? 0.5;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(0);
  }
}
