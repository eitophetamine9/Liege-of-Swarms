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
  | "battle_start"
  | "milestone"
  | "victory"
  | "defeat"
  | "dialogue_blip";

export type BgmTrackKey = "village" | "battle";

interface SfxManifest {
  version: number;
  license: string;
  sounds: Record<string, { path: string; source: string }>;
}

interface BgmTrackInfo {
  path: string;
  mp3_path?: string;
  title?: string;
  author?: string;
  source?: string;
  volume?: number;
}

interface BgmManifest {
  version: number;
  license: string;
  tracks: Record<BgmTrackKey, BgmTrackInfo>;
}

const STORAGE_MUTE_KEY = "liege_sfx_muted_v1";
const STORAGE_VOL_KEY = "liege_sfx_volume_v1";
const STORAGE_BGM_MUTE_KEY = "liege_bgm_muted_v1";
const STORAGE_BGM_VOL_KEY = "liege_bgm_volume_v1";

const COOLDOWNS_MS: Partial<Record<SfxKey, number>> = {
  hit_melee: 95,
  hit_ranged: 100,
  hit_splash: 150,
  hit_beam: 165,
  building_destroy: 155,
  unit_deploy: 45,
  battle_start: 400,
  milestone: 220,
  dialogue_blip: 42,
};

const BASE_GAINS: Partial<Record<SfxKey, number>> = {
  ui_click: 0.42,
  ui_confirm: 0.52,
  ui_back: 0.42,
  ui_error: 0.52,
  panel_open: 0.48,
  panel_close: 0.42,
  building_select: 0.48,
  building_place: 0.68,
  building_move: 0.62,
  coins: 0.64,
  upgrade_start: 0.68,
  upgrade_done: 0.78,
  unit_deploy: 0.46,
  transcendent_deploy: 0.84,
  totem_cast: 0.66,
  hit_melee: 0.28,
  hit_ranged: 0.24,
  hit_splash: 0.44,
  hit_beam: 0.24,
  building_destroy: 0.62,
  battle_start: 0.8,
  milestone: 0.82,
  victory: 0.86,
  defeat: 0.8,
  dialogue_blip: 0.24,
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

  playDialogueBlip(): void {
    this.play("dialogue_blip", 0.08);
  }
}

export class BgmManager {
  private tracks = new Map<BgmTrackKey, { audio: HTMLAudioElement; baseWeight: number; title: string }>();
  private currentTrack: BgmTrackKey = "village";
  private activePlaying: BgmTrackKey | null = null;
  private muted: boolean;
  private volume: number;
  private unlocked = false;
  private fadeRafId: number | null = null;
  private fadeSeq = 0;

  private constructor() {
    this.muted = safeStorageGet(STORAGE_BGM_MUTE_KEY) === "1";
    const rawVol = safeStorageGet(STORAGE_BGM_VOL_KEY);
    if (rawVol !== null && rawVol.trim() !== "") {
      const parsed = Number(rawVol);
      this.volume = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0.45;
    } else {
      this.volume = 0.45;
    }
  }

  static async load(manifestUrl: string): Promise<BgmManager> {
    const mgr = new BgmManager();
    try {
      const resp = await fetch(manifestUrl);
      if (!resp.ok) {
        return mgr;
      }
      const manifest = (await resp.json()) as BgmManifest;
      const probe = new Audio();
      const canPlayOgg =
        probe.canPlayType('audio/ogg; codecs="vorbis"') !== "" ||
        probe.canPlayType("audio/ogg") !== "";
      const keys: BgmTrackKey[] = ["village", "battle"];
      for (const key of keys) {
        const info = manifest.tracks?.[key];
        if (!info || typeof info.path !== "string") {
          continue;
        }
        const resolvedPath =
          info.path.endsWith(".ogg") && !canPlayOgg && typeof info.mp3_path === "string"
            ? info.mp3_path
            : info.path;
        const audio = new Audio(`./${resolvedPath}`);
        audio.loop = true;
        audio.preload = "auto";
        audio.volume = 0;
        const baseWeight =
          typeof info.volume === "number" && Number.isFinite(info.volume) && info.volume > 0
            ? Math.max(0.2, Math.min(1.5, info.volume / 0.45))
            : 1;
        mgr.tracks.set(key, {
          audio,
          baseWeight,
          title: info.title ?? key,
        });
      }
    } catch {
    }
    return mgr;
  }

  private targetGainFor(key: BgmTrackKey): number {
    if (this.muted || this.volume <= 0) {
      return 0;
    }
    const entry = this.tracks.get(key);
    if (!entry) {
      return 0;
    }
    return Math.max(0, Math.min(1, this.volume * entry.baseWeight));
  }

  private stopFade(): void {
    this.fadeSeq += 1;
    if (this.fadeRafId !== null) {
      window.cancelAnimationFrame(this.fadeRafId);
      this.fadeRafId = null;
    }
  }

  private fadeToCurrent(durationMs = 450): void {
    this.stopFade();
    const seq = this.fadeSeq;
    const targetKey = this.currentTrack;
    const targetEntry = this.tracks.get(targetKey);

    if (this.muted || this.volume <= 0) {
      for (const entry of this.tracks.values()) {
        entry.audio.volume = 0;
        if (!entry.audio.paused) {
          entry.audio.pause();
        }
      }
      this.activePlaying = null;
      return;
    }

    if (!this.unlocked) {
      return;
    }

    if (targetEntry && targetEntry.audio.paused) {
      targetEntry.audio.volume = 0;
      targetEntry.audio
        .play()
        .then(() => {
          if (this.muted || this.volume <= 0 || this.currentTrack !== targetKey) {
            targetEntry.audio.volume = 0;
            if (!targetEntry.audio.paused) {
              targetEntry.audio.pause();
            }
            return;
          }
          this.activePlaying = targetKey;
        })
        .catch(() => {});
    }

    const startTime = performance.now();
    const startVolumes = new Map<BgmTrackKey, number>();
    for (const [key, entry] of this.tracks.entries()) {
      startVolumes.set(key, entry.audio.volume);
    }

    const step = (now: number): void => {
      if (seq !== this.fadeSeq) {
        return;
      }
      const t = durationMs <= 0 ? 1 : Math.min(1, (now - startTime) / durationMs);
      for (const [key, entry] of this.tracks.entries()) {
        const from = startVolumes.get(key) ?? 0;
        const to = key === targetKey ? this.targetGainFor(key) : 0;
        entry.audio.volume = Math.max(0, Math.min(1, from + (to - from) * t));
        if (t >= 1 && key !== targetKey && !entry.audio.paused) {
          entry.audio.pause();
        }
      }
      if (t < 1) {
        this.fadeRafId = window.requestAnimationFrame(step);
      } else {
        this.fadeRafId = null;
        this.activePlaying = targetEntry && !targetEntry.audio.paused ? targetKey : null;
      }
    };
    this.fadeRafId = window.requestAnimationFrame(step);
  }

  isPlayingCurrent(): boolean {
    const entry = this.tracks.get(this.currentTrack);
    return Boolean(entry && !entry.audio.paused && this.activePlaying === this.currentTrack);
  }

  unlock(): void {
    this.unlocked = true;
    if (this.muted || this.volume <= 0) {
      return;
    }
    const entry = this.tracks.get(this.currentTrack);
    if (entry && (entry.audio.paused || this.activePlaying !== this.currentTrack)) {
      this.fadeToCurrent(500);
    }
  }

  setTrack(track: BgmTrackKey): void {
    if (this.currentTrack === track && this.activePlaying === track) {
      return;
    }
    this.currentTrack = track;
    if (this.unlocked && !this.muted && this.volume > 0) {
      this.fadeToCurrent(480);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    safeStorageSet(STORAGE_BGM_MUTE_KEY, next ? "1" : "0");
    if (next) {
      this.fadeToCurrent(0);
    } else if (this.unlocked) {
      this.fadeToCurrent(320);
    }
  }

  toggleMute(): boolean {
    this.unlocked = true;
    this.setMuted(!this.muted);
    return this.muted;
  }

  setVolume(next: number): void {
    const clamped = Math.max(0, Math.min(1, next));
    this.volume = clamped;
    safeStorageSet(STORAGE_BGM_VOL_KEY, clamped.toFixed(2));
    if (this.muted) {
      return;
    }
    if (clamped <= 0) {
      this.fadeToCurrent(0);
      return;
    }
    if (!this.unlocked) {
      return;
    }
    const entry = this.tracks.get(this.currentTrack);
    if (entry) {
      if (entry.audio.paused) {
        this.fadeToCurrent(260);
      } else {
        this.stopFade();
        for (const [key, other] of this.tracks.entries()) {
          if (key !== this.currentTrack) {
            other.audio.volume = 0;
            if (!other.audio.paused) {
              other.audio.pause();
            }
          }
        }
        entry.audio.volume = this.targetGainFor(this.currentTrack);
        this.activePlaying = this.currentTrack;
      }
    }
  }
}
