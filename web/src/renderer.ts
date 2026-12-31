import type { AssetBundle } from "./assets.js";
import {
  spriteKeyForBuilding,
  spriteKeyForTotem,
  spriteKeyForTranscendent,
  spriteKeyForTrap,
  spriteKeyForUnit,
} from "./sprites_map.js";
import type {
  ActorSnapshotPayload,
  BuildingKindJson,
  Footprint,
  GridPos,
  PlacedBuildingPayload,
  RaidFramePayload,
  TotemDeployPayload,
  TranscendentDeployPayload,
  UnitDeployPayload,
  VillageStatePayload,
} from "./wasm.js";

export interface GridCamera {
  offsetX: number;
  offsetY: number;
  zoom: number;
}

export interface PlacementGhost {
  kind: BuildingKindJson;
  footprint: Footprint;
  pos: GridPos;
  valid: boolean;
}

export interface RaidMarkers {
  units: UnitDeployPayload[];
  transcendents: TranscendentDeployPayload[];
  totems: TotemDeployPayload[];
}

export interface RenderState {
  mode: "base" | "campaign" | "raid";
  gridWidth: number;
  gridHeight: number;
  village: VillageStatePayload;
  nowSecs: number;
  animTimeMs: number;
  reducedMotion: boolean;
  selectedBuildingId: number | null;
  hoverTile: GridPos | null;
  placementGhost: PlacementGhost | null;
  raidMarkers: RaidMarkers;
  replayFrame: RaidFramePayload | null;
  nextReplayFrame: RaidFramePayload | null;
  frameAlpha: number;
}

const BASE_TILE_PX = 16;

export function screenToTile(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  clientX: number,
  clientY: number
): GridPos {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / Math.max(1, rect.width);
  const scaleY = canvas.height / Math.max(1, rect.height);
  const cx = (clientX - rect.left) * scaleX;
  const cy = (clientY - rect.top) * scaleY;
  const tilePx = BASE_TILE_PX * camera.zoom;
  return {
    x: Math.floor((cx - camera.offsetX) / tilePx),
    y: Math.floor((cy - camera.offsetY) / tilePx),
  };
}

export function centerCameraOnGrid(
  canvas: HTMLCanvasElement,
  gridWidth: number,
  gridHeight: number,
  zoom: number
): GridCamera {
  const tilePx = BASE_TILE_PX * zoom;
  const worldW = gridWidth * tilePx;
  const worldH = gridHeight * tilePx;
  return {
    offsetX: Math.round((canvas.width - worldW) / 2),
    offsetY: Math.round((canvas.height - worldH) / 2),
    zoom,
  };
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  hp: number,
  maxHp: number,
  color: string
): void {
  const pct = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  ctx.fillStyle = "#1b1917";
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), 5);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, Math.round((w - 2) * pct), 3);
}

function drawBuildingAnimation(
  ctx: CanvasRenderingContext2D,
  b: PlacedBuildingPayload,
  px: number,
  py: number,
  pw: number,
  ph: number,
  animTimeMs: number,
  reducedMotion: boolean,
  isResearching: boolean
): void {
  if (reducedMotion) {
    return;
  }
  const pulse = 0.5 + 0.5 * Math.sin(animTimeMs * 0.005 + b.id * 1.3);
  if (b.kind === "Core") {
    const cx = Math.round(px + pw * 0.5);
    const cy = Math.round(py + ph * 0.48);
    ctx.fillStyle = `rgba(123, 230, 237, ${(0.18 + pulse * 0.28).toFixed(2)})`;
    const r = Math.max(4, Math.round(pw * (0.12 + pulse * 0.05)));
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  } else if (typeof b.kind === "object" && "Offense" in b.kind && b.kind.Offense.kind === "AwakeningChamber") {
    const cx = Math.round(px + pw * 0.5);
    const cy = Math.round(py + ph * 0.48);
    const intensity = isResearching ? 0.35 + pulse * 0.45 : 0.14 + pulse * 0.22;
    ctx.fillStyle = `rgba(192, 132, 252, ${intensity.toFixed(2)})`;
    const r = Math.max(4, Math.round(pw * (isResearching ? 0.18 + pulse * 0.08 : 0.11)));
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  } else if (typeof b.kind === "object" && "Defense" in b.kind) {
    const dk = b.kind.Defense.kind;
    if (dk === "WrathfulOrb") {
      const cx = Math.round(px + pw * 0.5);
      const cy = Math.round(py + ph * 0.32);
      const rgb = b.orb_mode === "MultiTarget" ? "192, 132, 252" : "249, 115, 22";
      ctx.fillStyle = `rgba(${rgb}, ${(0.22 + pulse * 0.35).toFixed(2)})`;
      const r = Math.max(3, Math.round(pw * (0.15 + pulse * 0.06)));
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    } else if (dk === "MythicalThorns" || dk === "MysticalElvesWatchtower") {
      const cx = Math.round(px + pw * 0.5);
      const cy = Math.round(py + ph * 0.5);
      ctx.fillStyle = `rgba(123, 230, 237, ${(0.12 + pulse * 0.24).toFixed(2)})`;
      ctx.fillRect(cx - 3, cy - 3, 6, 6);
    }
  }
}

function drawBuildingSprite(
  ctx: CanvasRenderingContext2D,
  bundle: AssetBundle,
  b: PlacedBuildingPayload,
  camera: GridCamera,
  destroyed: boolean,
  stunned: boolean,
  animTimeMs: number,
  reducedMotion: boolean,
  isResearching: boolean
): void {
  const tilePx = BASE_TILE_PX * camera.zoom;
  const px = Math.round(camera.offsetX + b.pos.x * tilePx);
  const py = Math.round(camera.offsetY + b.pos.y * tilePx);
  const pw = Math.round(b.footprint.w * tilePx);
  const ph = Math.round(b.footprint.h * tilePx);

  if (destroyed) {
    const rubble = bundle.sprites.get("fx.rubble")?.image;
    if (rubble) {
      const step = Math.ceil(tilePx);
      for (let dy = 0; dy < b.footprint.h; dy += 1) {
        for (let dx = 0; dx < b.footprint.w; dx += 1) {
          ctx.drawImage(
            rubble,
            Math.round(px + dx * tilePx),
            Math.round(py + dy * tilePx),
            step,
            step
          );
        }
      }
    }
    return;
  }

  const key = spriteKeyForBuilding(b.kind);
  const sprite = bundle.sprites.get(key)?.image;
  if (sprite) {
    ctx.drawImage(sprite, px, py, pw, ph);
  }
  drawBuildingAnimation(ctx, b, px, py, pw, ph, animTimeMs, reducedMotion, isResearching);

  if (stunned) {
    ctx.strokeStyle = "#f7df86";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
  }
}

export function renderGameCanvas(
  canvas: HTMLCanvasElement,
  bundle: AssetBundle,
  camera: GridCamera,
  state: RenderState
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#141210";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tilePx = BASE_TILE_PX * camera.zoom;
  const grass = bundle.sprites.get("tile.grass")?.image;
  const stone = bundle.sprites.get("tile.stone")?.image;

  const minX = Math.max(0, Math.floor(-camera.offsetX / tilePx));
  const minY = Math.max(0, Math.floor(-camera.offsetY / tilePx));
  const maxX = Math.min(state.gridWidth - 1, Math.ceil((canvas.width - camera.offsetX) / tilePx));
  const maxY = Math.min(state.gridHeight - 1, Math.ceil((canvas.height - camera.offsetY) / tilePx));

  const tileDrawSize = Math.ceil(tilePx);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const isCourtyard = x >= 14 && x <= 25 && y >= 14 && y <= 25;
      const tile = isCourtyard ? stone : grass;
      if (tile) {
        ctx.drawImage(
          tile,
          Math.round(camera.offsetX + x * tilePx),
          Math.round(camera.offsetY + y * tilePx),
          tileDrawSize,
          tileDrawSize
        );
      }
    }
  }

  ctx.strokeStyle = "rgba(27, 25, 23, 0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.round(camera.offsetX),
    Math.round(camera.offsetY),
    Math.round(state.gridWidth * tilePx),
    Math.round(state.gridHeight * tilePx)
  );

  const buildingSnapMap = new Map<
    number,
    { hp: number; max_hp: number; destroyed: boolean; revealed: boolean; stunned: boolean }
  >();
  if (state.replayFrame) {
    for (const bs of state.replayFrame.buildings) {
      buildingSnapMap.set(bs.id, bs);
    }
  }

  const upgradeMap = new Map<number, { started: number; duration: number }>();
  for (const up of state.village.upgrades) {
    upgradeMap.set(up.building_id, { started: up.started_at_secs, duration: up.duration_secs });
  }

  if (state.mode !== "raid" || !state.replayFrame) {
    for (const trap of state.village.traps) {
      const img = bundle.sprites.get(spriteKeyForTrap(trap.kind))?.image;
      if (img) {
        ctx.globalAlpha = state.mode === "base" ? 0.8 : 0.45;
        ctx.drawImage(
          img,
          Math.round(camera.offsetX + trap.pos.x * tilePx),
          Math.round(camera.offsetY + trap.pos.y * tilePx),
          Math.round(tilePx),
          Math.round(tilePx)
        );
        ctx.globalAlpha = 1;
      }
    }
  } else {
    for (const trap of state.replayFrame.traps) {
      if (!trap.triggered) {
        continue;
      }
      const tx = Math.round(camera.offsetX + (trap.x10 / 10) * tilePx);
      const ty = Math.round(camera.offsetY + (trap.y10 / 10) * tilePx);
      if (trap.puddle_ticks > 0) {
        const bubble = state.reducedMotion ? 0 : Math.sin(state.animTimeMs * 0.008 + trap.id) * 2;
        ctx.fillStyle = "rgba(110, 196, 78, 0.34)";
        ctx.beginPath();
        ctx.arc(tx, ty, tilePx * 3.0 + bubble, 0, Math.PI * 2);
        ctx.fill();
      }
      const img = bundle.sprites.get(spriteKeyForTrap(trap.kind))?.image;
      if (img) {
        ctx.drawImage(img, Math.round(tx - tilePx / 2), Math.round(ty - tilePx / 2), Math.round(tilePx), Math.round(tilePx));
      }
    }
  }

  const hasResearch = state.village.active_research !== null;
  for (const b of state.village.buildings) {
    const snap = buildingSnapMap.get(b.id);
    if (snap && !snap.revealed && !snap.destroyed) {
      continue;
    }
    const isChamberResearching =
      state.mode === "base" &&
      hasResearch &&
      typeof b.kind === "object" &&
      "Offense" in b.kind &&
      b.kind.Offense.kind === "AwakeningChamber";
    drawBuildingSprite(
      ctx,
      bundle,
      b,
      camera,
      snap?.destroyed ?? false,
      snap?.stunned ?? false,
      state.animTimeMs,
      state.reducedMotion,
      isChamberResearching
    );

    const px = Math.round(camera.offsetX + b.pos.x * tilePx);
    const py = Math.round(camera.offsetY + b.pos.y * tilePx);
    const pw = Math.round(b.footprint.w * tilePx);
    const ph = Math.round(b.footprint.h * tilePx);

    if (state.mode === "base" && state.selectedBuildingId === b.id) {
      ctx.strokeStyle = "#e8bc4c";
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, pw, ph);
    }

    if (state.mode === "base") {
      const up = upgradeMap.get(b.id);
      if (up) {
        const elapsed = Math.max(0, state.nowSecs - up.started);
        const pct = up.duration > 0 ? Math.min(1, elapsed / up.duration) : 1;
        drawHealthBar(ctx, px + 2, py - 8, Math.max(18, pw - 4), Math.round(pct * 100), 100, "#7be6ed");
        if (!state.reducedMotion) {
          const hop = Math.round(Math.abs(Math.sin(state.animTimeMs * 0.01)) * 4);
          ctx.fillStyle = "#f7df86";
          ctx.fillRect(Math.round(px + pw / 2 - 2), py - 14 - hop, 4, 4);
        }
      } else if (isChamberResearching && state.village.active_research) {
        const res = state.village.active_research;
        const elapsed = Math.max(0, state.nowSecs - res.started_at_secs);
        const pct = res.duration_secs > 0 ? Math.min(1, elapsed / res.duration_secs) : 1;
        drawHealthBar(ctx, px + 2, py - 8, Math.max(18, pw - 4), Math.round(pct * 100), 100, "#c084fc");
      }
    } else if (snap && !snap.destroyed && snap.hp < snap.max_hp) {
      drawHealthBar(ctx, px + 2, py - 6, Math.max(16, pw - 4), snap.hp, snap.max_hp, "#e8bc4c");
    }
  }

  if (state.mode === "base" && state.placementGhost) {
    const ghost = state.placementGhost;
    const gx = Math.round(camera.offsetX + ghost.pos.x * tilePx);
    const gy = Math.round(camera.offsetY + ghost.pos.y * tilePx);
    const gw = Math.round(ghost.footprint.w * tilePx);
    const gh = Math.round(ghost.footprint.h * tilePx);
    const img = bundle.sprites.get(spriteKeyForBuilding(ghost.kind))?.image;
    ctx.globalAlpha = 0.65;
    if (img) {
      ctx.drawImage(img, gx, gy, gw, gh);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ghost.valid ? "#6ec44e" : "#dc2626";
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
  }

  if (state.mode === "raid" && !state.replayFrame) {
    const idleBob = state.reducedMotion ? 0 : Math.round(Math.sin(state.animTimeMs * 0.008) * 2);
    for (const u of state.raidMarkers.units) {
      const img = bundle.sprites.get(spriteKeyForUnit(u.kind))?.image;
      if (img) {
        ctx.drawImage(
          img,
          Math.round(camera.offsetX + u.pos.x * tilePx),
          Math.round(camera.offsetY + u.pos.y * tilePx) + idleBob,
          Math.round(tilePx),
          Math.round(tilePx)
        );
      }
    }
    for (const t of state.raidMarkers.transcendents) {
      const img = bundle.sprites.get(spriteKeyForTranscendent(t.kind))?.image;
      if (img) {
        const size = Math.round(tilePx * 1.5);
        ctx.drawImage(
          img,
          Math.round(camera.offsetX + t.pos.x * tilePx - (size - tilePx) / 2),
          Math.round(camera.offsetY + t.pos.y * tilePx - (size - tilePx) / 2) - idleBob,
          size,
          size
        );
      }
    }
    for (const tm of state.raidMarkers.totems) {
      const img = bundle.sprites.get(spriteKeyForTotem(tm.kind))?.image;
      if (img) {
        ctx.drawImage(
          img,
          Math.round(camera.offsetX + tm.pos.x * tilePx),
          Math.round(camera.offsetY + tm.pos.y * tilePx),
          Math.round(tilePx),
          Math.round(tilePx)
        );
      }
    }
    if (state.hoverTile) {
      const hx = Math.round(camera.offsetX + state.hoverTile.x * tilePx);
      const hy = Math.round(camera.offsetY + state.hoverTile.y * tilePx);
      ctx.strokeStyle = "#7be6ed";
      ctx.lineWidth = 2;
      ctx.strokeRect(hx, hy, Math.round(tilePx), Math.round(tilePx));
    }
  }

  if (state.mode === "raid" && state.replayFrame) {
    const nextActors = new Map<number, ActorSnapshotPayload>();
    if (state.nextReplayFrame) {
      for (const na of state.nextReplayFrame.actors) {
        nextActors.set(na.id, na);
      }
    }
    const alpha = state.reducedMotion ? 0 : Math.max(0, Math.min(1, state.frameAlpha));

    for (const tm of state.replayFrame.active_totems) {
      const cx = Math.round(camera.offsetX + (tm.x10 / 10) * tilePx);
      const cy = Math.round(camera.offsetY + (tm.y10 / 10) * tilePx);
      const pulse = state.reducedMotion ? 0 : Math.sin(state.animTimeMs * 0.008) * 3;
      const rad = (tm.radius_tenths / 10) * tilePx + pulse;
      ctx.strokeStyle = "#e8bc4c";
      ctx.fillStyle = "rgba(232, 188, 76, 0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, rad), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const img = bundle.sprites.get(spriteKeyForTotem(tm.kind))?.image;
      if (img) {
        ctx.drawImage(img, Math.round(cx - tilePx / 2), Math.round(cy - tilePx / 2), Math.round(tilePx), Math.round(tilePx));
      }
    }

    for (const actor of state.replayFrame.actors) {
      if (!actor.alive) {
        continue;
      }
      const nextA = nextActors.get(actor.id);
      const interpX10 = nextA && nextA.alive ? actor.x10 + (nextA.x10 - actor.x10) * alpha : actor.x10;
      const interpY10 = nextA && nextA.alive ? actor.y10 + (nextA.y10 - actor.y10) * alpha : actor.y10;
      const ax = Math.round(camera.offsetX + (interpX10 / 10) * tilePx);
      const ayBase = Math.round(camera.offsetY + (interpY10 / 10) * tilePx);

      const bob = state.reducedMotion
        ? 0
        : actor.is_airborne
          ? Math.round(Math.sin(state.animTimeMs * 0.01 + actor.id * 1.7) * 3) - 4
          : -Math.round(Math.abs(Math.sin(state.animTimeMs * 0.015 + actor.id * 1.1)) * 2.5);
      const ay = ayBase + bob;

      const spriteSize = actor.is_transcendent ? Math.round(tilePx * 1.6) : Math.round(tilePx * 1.15);
      const key = actor.is_transcendent
        ? spriteKeyForTranscendent(actor.transcendent_kind ?? "Krypton")
        : spriteKeyForUnit(actor.unit_kind ?? "Heretics");
      const img = bundle.sprites.get(key)?.image;

      if (actor.is_airborne) {
        ctx.fillStyle = "rgba(20, 18, 16, 0.45)";
        ctx.fillRect(Math.round(ax - spriteSize * 0.35), Math.round(ayBase + spriteSize * 0.25), Math.round(spriteSize * 0.7), 4);
      }

      if (actor.invulnerable) {
        ctx.strokeStyle = "#f7df86";
        ctx.lineWidth = 2;
        ctx.strokeRect(
          Math.round(ax - spriteSize / 2) - 2,
          Math.round(ay - spriteSize / 2) - 2,
          spriteSize + 4,
          spriteSize + 4
        );
      } else if (actor.enraged) {
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.strokeRect(
          Math.round(ax - spriteSize / 2) - 2,
          Math.round(ay - spriteSize / 2) - 2,
          spriteSize + 4,
          spriteSize + 4
        );
      }

      ctx.globalAlpha = actor.cloaked ? 0.45 : 1;
      if (img) {
        ctx.drawImage(
          img,
          Math.round(ax - spriteSize / 2),
          Math.round(ay - spriteSize / 2),
          spriteSize,
          spriteSize
        );
      }
      ctx.globalAlpha = 1;

      const hpColor = actor.is_transcendent ? "#7be6ed" : "#6ec44e";
      drawHealthBar(ctx, ax - spriteSize / 2, ay - spriteSize / 2 - 6, spriteSize, actor.hp, actor.max_hp, hpColor);
    }

    for (const shot of state.replayFrame.shots) {
      const fx = camera.offsetX + (shot.from_x10 / 10) * tilePx;
      const fy = camera.offsetY + (shot.from_y10 / 10) * tilePx;
      const tx = camera.offsetX + (shot.to_x10 / 10) * tilePx;
      const ty = camera.offsetY + (shot.to_y10 / 10) * tilePx;
      const color =
        shot.style === 3 ? "#c084fc" : shot.style === 2 ? "#f97316" : shot.style === 1 ? "#7be6ed" : "#f7df86";
      ctx.strokeStyle = color;
      ctx.lineWidth = shot.style === 3 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(Math.round(fx), Math.round(fy));
      ctx.lineTo(Math.round(tx), Math.round(ty));
      ctx.stroke();

      if (!state.reducedMotion) {
        const px = Math.round(fx + (tx - fx) * alpha);
        const py = Math.round(fy + (ty - fy) * alpha);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px - 2, py - 2, 4, 4);
        if (alpha > 0.72) {
          ctx.fillStyle = color;
          ctx.fillRect(Math.round(tx) - 4, Math.round(ty) - 4, 8, 8);
        }
      }
    }
  }
}
