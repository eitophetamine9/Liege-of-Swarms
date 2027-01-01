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
  movingBuildingId: number | null;
  hoverTile: GridPos | null;
  placementGhost: PlacementGhost | null;
  raidMarkers: RaidMarkers;
  replayFrame: RaidFramePayload | null;
  nextReplayFrame: RaidFramePayload | null;
  frameAlpha: number;
}

export const MIN_CAMERA_ZOOM = 0.75;
export const MAX_CAMERA_ZOOM = 2.5;
const ISO_TILE_W = 32;
const ISO_TILE_H = 16;

interface ScreenPt {
  x: number;
  y: number;
}

interface DepthItem {
  depth: number;
  draw: () => void;
}

export function gridToIso(gx: number, gy: number, camera: GridCamera): ScreenPt {
  const hw = (ISO_TILE_W * camera.zoom) / 2;
  const hh = (ISO_TILE_H * camera.zoom) / 2;
  return {
    x: camera.offsetX + (gx - gy) * hw,
    y: camera.offsetY + (gx + gy) * hh,
  };
}

function canvasPtToTileFloat(cx: number, cy: number, camera: GridCamera): ScreenPt {
  const hw = (ISO_TILE_W * camera.zoom) / 2;
  const hh = (ISO_TILE_H * camera.zoom) / 2;
  const dx = (cx - camera.offsetX) / hw;
  const dy = (cy - camera.offsetY) / hh;
  return {
    x: (dx + dy) / 2,
    y: (dy - dx) / 2,
  };
}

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
  const pt = canvasPtToTileFloat(cx, cy, camera);
  return {
    x: Math.floor(pt.x),
    y: Math.floor(pt.y),
  };
}

export function clampCamera(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  gridWidth: number,
  gridHeight: number
): GridCamera {
  const zoom = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, camera.zoom));
  const hw = (ISO_TILE_W * zoom) / 2;
  const hh = (ISO_TILE_H * zoom) / 2;
  const centerGridX = gridWidth / 2;
  const centerGridY = gridHeight / 2;
  const villageCenterOffsetX = (centerGridX - centerGridY) * hw;
  const villageCenterOffsetY = (centerGridX + centerGridY) * hh;

  const halfWorldW = (gridWidth + gridHeight) * hw * 0.5;
  const halfWorldH = (gridWidth + gridHeight) * hh * 0.5;
  const maxPanX = Math.max(60, halfWorldW - canvas.width * 0.2);
  const maxPanY = Math.max(60, halfWorldH - canvas.height * 0.2);

  const idealX = canvas.width / 2 - villageCenterOffsetX;
  const idealY = canvas.height / 2 - villageCenterOffsetY;

  return {
    zoom,
    offsetX: Math.round(Math.max(idealX - maxPanX, Math.min(idealX + maxPanX, camera.offsetX))),
    offsetY: Math.round(Math.max(idealY - maxPanY, Math.min(idealY + maxPanY, camera.offsetY))),
  };
}

export function zoomCameraAt(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  nextZoom: number,
  anchorCanvasX: number,
  anchorCanvasY: number,
  gridWidth: number,
  gridHeight: number
): GridCamera {
  const clampedZoom = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, nextZoom));
  const worldPt = canvasPtToTileFloat(anchorCanvasX, anchorCanvasY, camera);
  const nextHw = (ISO_TILE_W * clampedZoom) / 2;
  const nextHh = (ISO_TILE_H * clampedZoom) / 2;
  const nextOffsetX = anchorCanvasX - (worldPt.x - worldPt.y) * nextHw;
  const nextOffsetY = anchorCanvasY - (worldPt.x + worldPt.y) * nextHh;
  return clampCamera(
    canvas,
    { offsetX: nextOffsetX, offsetY: nextOffsetY, zoom: clampedZoom },
    gridWidth,
    gridHeight
  );
}

export function centerCameraOnGrid(
  canvas: HTMLCanvasElement,
  gridWidth: number,
  gridHeight: number,
  zoom: number
): GridCamera {
  const clampedZoom = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, zoom));
  const hh = (ISO_TILE_H * clampedZoom) / 2;
  const totalH = (gridWidth + gridHeight) * hh;
  return clampCamera(
    canvas,
    {
      offsetX: Math.round(canvas.width / 2),
      offsetY: Math.round((canvas.height - totalH) / 2),
      zoom: clampedZoom,
    },
    gridWidth,
    gridHeight
  );
}

function appendIsoDiamondPath(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hw: number,
  hh: number
): void {
  const rx = Math.round(sx);
  const ry = Math.round(sy);
  const rhw = Math.ceil(hw) + 1;
  const rhh = Math.ceil(hh) + 1;
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx + rhw, ry + rhh);
  ctx.lineTo(rx, ry + rhh * 2);
  ctx.lineTo(rx - rhw, ry + rhh);
  ctx.closePath();
}

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  camera: GridCamera,
  fillStyle: string | null,
  strokeStyle: string | null,
  lineWidth = 1
): void {
  const top = gridToIso(gx, gy, camera);
  const right = gridToIso(gx + w, gy, camera);
  const bottom = gridToIso(gx + w, gy + h, camera);
  const left = gridToIso(gx, gy + h, camera);
  ctx.beginPath();
  ctx.moveTo(Math.round(top.x), Math.round(top.y));
  ctx.lineTo(Math.round(right.x), Math.round(right.y));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y));
  ctx.lineTo(Math.round(left.x), Math.round(left.y));
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawExtrudedBase(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  camera: GridCamera,
  depthPx: number,
  topColor: string,
  leftColor: string,
  rightColor: string
): void {
  const top = gridToIso(gx, gy, camera);
  const right = gridToIso(gx + w, gy, camera);
  const bottom = gridToIso(gx + w, gy + h, camera);
  const left = gridToIso(gx, gy + h, camera);

  ctx.fillStyle = "rgba(18, 16, 14, 0.35)";
  ctx.beginPath();
  ctx.moveTo(Math.round(left.x) - 2, Math.round(left.y) + depthPx + 2);
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y) + depthPx + 4);
  ctx.lineTo(Math.round(right.x) + 2, Math.round(right.y) + depthPx + 2);
  ctx.lineTo(Math.round(top.x), Math.round(top.y) + depthPx);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(Math.round(left.x), Math.round(left.y));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y + depthPx));
  ctx.lineTo(Math.round(left.x), Math.round(left.y + depthPx));
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(Math.round(bottom.x), Math.round(bottom.y));
  ctx.lineTo(Math.round(right.x), Math.round(right.y));
  ctx.lineTo(Math.round(right.x), Math.round(right.y + depthPx));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y + depthPx));
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(Math.round(top.x), Math.round(top.y));
  ctx.lineTo(Math.round(right.x), Math.round(right.y));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y));
  ctx.lineTo(Math.round(left.x), Math.round(left.y));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#1b1917";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  w: number,
  hp: number,
  maxHp: number,
  color: string
): void {
  const pct = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const x = Math.round(cx - w / 2);
  ctx.fillStyle = "#1b1917";
  ctx.fillRect(x, Math.round(y), Math.round(w), 5);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, Math.round(y) + 1, Math.round((w - 2) * pct), 3);
}

function hashCoord(x: number, y: number): number {
  const n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  return ((n ^ (n >>> 13)) >>> 0) % 100;
}

function drawBuildingGlow(
  ctx: CanvasRenderingContext2D,
  b: PlacedBuildingPayload,
  cx: number,
  cy: number,
  spriteW: number,
  animTimeMs: number,
  reducedMotion: boolean,
  isResearching: boolean
): void {
  if (reducedMotion) {
    return;
  }
  const pulse = 0.5 + 0.5 * Math.sin(animTimeMs * 0.005 + b.id * 1.3);
  if (b.kind === "Core") {
    ctx.fillStyle = `rgba(123, 230, 237, ${(0.2 + pulse * 0.3).toFixed(2)})`;
    const r = Math.max(4, Math.round(spriteW * (0.11 + pulse * 0.04)));
    ctx.fillRect(Math.round(cx - r), Math.round(cy - r), r * 2, r * 2);
  } else if (typeof b.kind === "object" && "Offense" in b.kind && b.kind.Offense.kind === "AwakeningChamber") {
    const intensity = isResearching ? 0.35 + pulse * 0.45 : 0.14 + pulse * 0.22;
    ctx.fillStyle = `rgba(192, 132, 252, ${intensity.toFixed(2)})`;
    const r = Math.max(4, Math.round(spriteW * (isResearching ? 0.16 + pulse * 0.07 : 0.1)));
    ctx.fillRect(Math.round(cx - r), Math.round(cy - r), r * 2, r * 2);
  } else if (typeof b.kind === "object" && "Defense" in b.kind) {
    const dk = b.kind.Defense.kind;
    if (dk === "WrathfulOrb") {
      const rgb = b.orb_mode === "MultiTarget" ? "192, 132, 252" : "249, 115, 22";
      ctx.fillStyle = `rgba(${rgb}, ${(0.24 + pulse * 0.35).toFixed(2)})`;
      const r = Math.max(3, Math.round(spriteW * (0.14 + pulse * 0.05)));
      ctx.fillRect(Math.round(cx - r), Math.round(cy - spriteW * 0.2 - r), r * 2, r * 2);
    } else if (dk === "MythicalThorns" || dk === "MysticalElvesWatchtower") {
      ctx.fillStyle = `rgba(123, 230, 237, ${(0.14 + pulse * 0.25).toFixed(2)})`;
      ctx.fillRect(Math.round(cx - 3), Math.round(cy - 3), 6, 6);
    }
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
  ctx.fillStyle = "#354d27";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const hw = (ISO_TILE_W * camera.zoom) / 2;
  const hh = (ISO_TILE_H * camera.zoom) / 2;
  const isoH = ISO_TILE_H * camera.zoom;

  const c0 = canvasPtToTileFloat(0, 0, camera);
  const c1 = canvasPtToTileFloat(canvas.width, 0, camera);
  const c2 = canvasPtToTileFloat(0, canvas.height, camera);
  const c3 = canvasPtToTileFloat(canvas.width, canvas.height, camera);
  const minGx = Math.floor(Math.min(c0.x, c1.x, c2.x, c3.x)) - 2;
  const maxGx = Math.ceil(Math.max(c0.x, c1.x, c2.x, c3.x)) + 2;
  const minGy = Math.floor(Math.min(c0.y, c1.y, c2.y, c3.y)) - 2;
  const maxGy = Math.ceil(Math.max(c0.y, c1.y, c2.y, c3.y)) + 2;

  const pineImg = bundle.sprites.get("env.pine_tree")?.image;
  const rockImg = bundle.sprites.get("env.meadow_rock")?.image;
  const depthItems: DepthItem[] = [];

  const buckets: Record<string, Array<{ sx: number; sy: number }>> = {
    "#385229": [],
    "#324a24": [],
    "#577840": [],
    "#4f6e39": [],
    "#7c756a": [],
    "#716b61": [],
  };

  for (let y = minGy; y <= maxGy; y += 1) {
    for (let x = minGx; x <= maxGx; x += 1) {
      const sx = camera.offsetX + (x - y) * hw;
      const sy = camera.offsetY + (x + y) * hh;
      if (sx + hw < -32 || sx - hw > canvas.width + 32 || sy + isoH < -48 || sy > canvas.height + 48) {
        continue;
      }
      const inside = x >= 0 && y >= 0 && x < state.gridWidth && y < state.gridHeight;
      const isCourtyard = inside && x >= 14 && x <= 25 && y >= 14 && y <= 25;
      const checker = (x + y) & 1;
      const color = !inside
        ? checker === 0
          ? "#385229"
          : "#324a24"
        : isCourtyard
          ? checker === 0
            ? "#7c756a"
            : "#716b61"
          : checker === 0
            ? "#577840"
            : "#4f6e39";
      buckets[color]?.push({ sx, sy });

      if (!inside) {
        const distOut = Math.max(
          x < 0 ? -x : x >= state.gridWidth ? x - state.gridWidth + 1 : 0,
          y < 0 ? -y : y >= state.gridHeight ? y - state.gridHeight + 1 : 0
        );
        const h = hashCoord(x, y);
        if (distOut >= 2 && h < 18 && pineImg) {
          const px = sx;
          const py = sy + hh;
          const sw = Math.round(24 * camera.zoom);
          const sh = Math.round(32 * camera.zoom);
          depthItems.push({
            depth: x + y + 0.5,
            draw: () => {
              ctx.drawImage(pineImg, Math.round(px - sw / 2), Math.round(py - sh + 5 * camera.zoom), sw, sh);
            },
          });
        } else if (distOut >= 2 && h >= 18 && h < 23 && rockImg) {
          const px = sx;
          const py = sy + hh;
          const sw = Math.round(14 * camera.zoom);
          const sh = Math.round(14 * camera.zoom);
          depthItems.push({
            depth: x + y + 0.4,
            draw: () => {
              ctx.drawImage(rockImg, Math.round(px - sw / 2), Math.round(py - sh + 4 * camera.zoom), sw, sh);
            },
          });
        }
      }
    }
  }

  for (const [color, tiles] of Object.entries(buckets)) {
    if (tiles.length === 0) {
      continue;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const t of tiles) {
      appendIsoDiamondPath(ctx, t.sx, t.sy, hw, hh);
    }
    ctx.fill();
  }

  drawIsoDiamond(ctx, 0, 0, state.gridWidth, state.gridHeight, camera, null, "rgba(232, 188, 76, 0.55)", 2);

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

  const rubbleImg = bundle.sprites.get("fx.rubble")?.image;
  for (const b of state.village.buildings) {
    const snap = buildingSnapMap.get(b.id);
    if (snap && snap.destroyed) {
      drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(45, 40, 35, 0.72)", "#292521", 1);
      if (rubbleImg) {
        const center = gridToIso(b.pos.x + b.footprint.w / 2, b.pos.y + b.footprint.h / 2, camera);
        const rsz = Math.round(18 * camera.zoom);
        ctx.drawImage(rubbleImg, Math.round(center.x - rsz / 2), Math.round(center.y - rsz / 2), rsz, rsz);
      }
    }
  }

  if (state.mode !== "raid" || !state.replayFrame) {
    for (const trap of state.village.traps) {
      const img = bundle.sprites.get(spriteKeyForTrap(trap.kind))?.image;
      if (img) {
        const pt = gridToIso(trap.pos.x + 0.5, trap.pos.y + 0.5, camera);
        const sz = Math.round(16 * camera.zoom);
        ctx.globalAlpha = state.mode === "base" ? 0.85 : 0.4;
        ctx.drawImage(img, Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
        ctx.globalAlpha = 1;
      }
    }
  } else {
    for (const trap of state.replayFrame.traps) {
      if (!trap.triggered) {
        continue;
      }
      const gx = trap.x10 / 10;
      const gy = trap.y10 / 10;
      const pt = gridToIso(gx, gy, camera);
      if (trap.puddle_ticks > 0) {
        const bubble = state.reducedMotion ? 0 : Math.sin(state.animTimeMs * 0.008 + trap.id) * 2;
        const rx = 3.0 * hw + bubble;
        const ry = 3.0 * hh + bubble * 0.5;
        ctx.fillStyle = "rgba(110, 196, 78, 0.34)";
        ctx.beginPath();
        ctx.ellipse(Math.round(pt.x), Math.round(pt.y), Math.max(4, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const img = bundle.sprites.get(spriteKeyForTrap(trap.kind))?.image;
      if (img) {
        const sz = Math.round(16 * camera.zoom);
        ctx.drawImage(img, Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      }
    }
  }

  if (state.mode === "raid" && state.replayFrame) {
    for (const tm of state.replayFrame.active_totems) {
      const cx = tm.x10 / 10;
      const cy = tm.y10 / 10;
      const pt = gridToIso(cx, cy, camera);
      const pulse = state.reducedMotion ? 0 : Math.sin(state.animTimeMs * 0.008) * 3;
      const radTiles = tm.radius_tenths / 10;
      const rx = radTiles * hw * 1.1 + pulse;
      const ry = radTiles * hh * 1.1 + pulse * 0.5;
      ctx.strokeStyle = "#e8bc4c";
      ctx.fillStyle = "rgba(232, 188, 76, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(Math.round(pt.x), Math.round(pt.y), Math.max(6, rx), Math.max(3, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const img = bundle.sprites.get(spriteKeyForTotem(tm.kind))?.image;
      if (img) {
        const sw = Math.round(18 * camera.zoom);
        const sh = img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
        ctx.drawImage(img, Math.round(pt.x - sw / 2), Math.round(pt.y - sh + 4 * camera.zoom), sw, sh);
      }
    }
  }

  const hasResearch = state.village.active_research !== null;

  for (const b of state.village.buildings) {
    const snap = buildingSnapMap.get(b.id);
    if (snap && (!snap.revealed || snap.destroyed)) {
      continue;
    }
    const stunned = snap?.stunned ?? false;
    const depth = b.pos.x + b.footprint.w / 2 + b.pos.y + b.footprint.h / 2;

    depthItems.push({
      depth,
      draw: () => {
        const center = gridToIso(b.pos.x + b.footprint.w / 2, b.pos.y + b.footprint.h / 2, camera);
        const span = Math.max(b.footprint.w, b.footprint.h);
        const isMovingSelf = state.mode === "base" && state.movingBuildingId === b.id;
        if (isMovingSelf) {
          ctx.globalAlpha = 0.32;
        }
        const plinthH = Math.max(3, Math.round((b.kind === "Wall" ? 3 : 5) * camera.zoom));
        const topC = b.kind === "Core" ? "#8c8273" : b.kind === "Wall" ? "#91897c" : "#787166";
        const leftC = "#47423c";
        const rightC = "#5e574f";
        drawExtrudedBase(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, plinthH, topC, leftC, rightC);

        const sprite = bundle.sprites.get(spriteKeyForBuilding(b.kind))?.image;
        const spriteW = Math.round(span * 28 * camera.zoom);
        const aspect = sprite && sprite.width > 0 ? sprite.height / sprite.width : 1;
        const spriteH = Math.round(spriteW * aspect);
        const drawX = Math.round(center.x - spriteW / 2);
        const drawY = Math.round(center.y + hh * span * 0.48 - spriteH);
        if (sprite) {
          ctx.drawImage(sprite, drawX, drawY, spriteW, spriteH);
        }

        const isChamberResearching =
          state.mode === "base" &&
          hasResearch &&
          typeof b.kind === "object" &&
          "Offense" in b.kind &&
          b.kind.Offense.kind === "AwakeningChamber";
        drawBuildingGlow(ctx, b, center.x, drawY + spriteH * 0.5, spriteW, state.animTimeMs, state.reducedMotion, isChamberResearching);

        if (stunned) {
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(247, 223, 134, 0.25)", "#f7df86", 2);
        }
        if (state.mode === "base" && state.selectedBuildingId === b.id && !isMovingSelf) {
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(232, 188, 76, 0.22)", "#e8bc4c", 2);
        }
        if (isMovingSelf) {
          ctx.globalAlpha = 1;
        }

        const barW = Math.max(22, Math.round(spriteW * 0.72));
        if (state.mode === "base") {
          const up = upgradeMap.get(b.id);
          if (up) {
            const elapsed = Math.max(0, state.nowSecs - up.started);
            const pct = up.duration > 0 ? Math.min(1, elapsed / up.duration) : 1;
            drawHealthBar(ctx, center.x, drawY - 8, barW, Math.round(pct * 100), 100, "#7be6ed");
            if (!state.reducedMotion) {
              const hop = Math.round(Math.abs(Math.sin(state.animTimeMs * 0.01)) * 5);
              ctx.fillStyle = "#f7df86";
              ctx.fillRect(Math.round(center.x - 2), drawY - 15 - hop, 4, 4);
            }
          } else if (isChamberResearching && state.village.active_research) {
            const res = state.village.active_research;
            const elapsed = Math.max(0, state.nowSecs - res.started_at_secs);
            const pct = res.duration_secs > 0 ? Math.min(1, elapsed / res.duration_secs) : 1;
            drawHealthBar(ctx, center.x, drawY - 8, barW, Math.round(pct * 100), 100, "#c084fc");
          }
        } else if (snap && !snap.destroyed && snap.hp < snap.max_hp) {
          drawHealthBar(ctx, center.x, drawY - 6, barW, snap.hp, snap.max_hp, "#e8bc4c");
        }
      },
    });
  }

  if (state.mode === "raid" && state.replayFrame) {
    const nextActors = new Map<number, ActorSnapshotPayload>();
    if (state.nextReplayFrame) {
      for (const na of state.nextReplayFrame.actors) {
        nextActors.set(na.id, na);
      }
    }
    const alpha = state.reducedMotion ? 0 : Math.max(0, Math.min(1, state.frameAlpha));

    for (const actor of state.replayFrame.actors) {
      if (!actor.alive) {
        continue;
      }
      const nextA = nextActors.get(actor.id);
      const interpX10 = nextA && nextA.alive ? actor.x10 + (nextA.x10 - actor.x10) * alpha : actor.x10;
      const interpY10 = nextA && nextA.alive ? actor.y10 + (nextA.y10 - actor.y10) * alpha : actor.y10;
      const gx = interpX10 / 10;
      const gy = interpY10 / 10;
      const depth = actor.is_airborne ? gx + gy + 60 : gx + gy + 0.1;

      depthItems.push({
        depth,
        draw: () => {
          const groundPt = gridToIso(gx, gy, camera);
          let lungeX = 0;
          let lungeY = 0;
          if (!state.reducedMotion && actor.attacking) {
            const tgtPt = gridToIso(actor.target_x10 / 10, actor.target_y10 / 10, camera);
            const dx = tgtPt.x - groundPt.x;
            const dy = tgtPt.y - groundPt.y;
            const len = Math.hypot(dx, dy) || 1;
            const swing = Math.abs(Math.sin(state.animTimeMs * 0.02 + actor.id)) * 4 * camera.zoom;
            lungeX = (dx / len) * swing;
            lungeY = (dy / len) * swing;
          }

          const flyLift = actor.is_airborne ? Math.round(20 * camera.zoom) : 0;
          const bob = state.reducedMotion
            ? 0
            : actor.is_airborne
              ? Math.round(Math.sin(state.animTimeMs * 0.01 + actor.id * 1.7) * 3)
              : -Math.round(Math.abs(Math.sin(state.animTimeMs * 0.015 + actor.id * 1.1)) * 2.5);

          const ax = Math.round(groundPt.x + lungeX);
          const ay = Math.round(groundPt.y - flyLift + bob + lungeY);
          const spriteW = actor.is_transcendent ? Math.round(28 * camera.zoom) : Math.round(20 * camera.zoom);
          const key = actor.is_transcendent
            ? spriteKeyForTranscendent(actor.transcendent_kind ?? "Krypton")
            : spriteKeyForUnit(actor.unit_kind ?? "Heretics");
          const img = bundle.sprites.get(key)?.image;
          const spriteH = img && img.width > 0 ? Math.round(spriteW * (img.height / img.width)) : spriteW;

          ctx.fillStyle = actor.is_airborne ? "rgba(18, 16, 14, 0.42)" : "rgba(18, 16, 14, 0.5)";
          ctx.beginPath();
          ctx.ellipse(
            Math.round(groundPt.x),
            Math.round(groundPt.y + 2),
            Math.max(4, Math.round(spriteW * 0.34)),
            Math.max(2, Math.round(spriteW * 0.16)),
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();

          if (actor.invulnerable) {
            ctx.strokeStyle = "#f7df86";
            ctx.lineWidth = 2;
            ctx.strokeRect(Math.round(ax - spriteW / 2) - 2, Math.round(ay - spriteH * 0.85) - 2, spriteW + 4, spriteH + 4);
          } else if (actor.enraged) {
            ctx.strokeStyle = "#ef4444";
            ctx.lineWidth = 2;
            ctx.strokeRect(Math.round(ax - spriteW / 2) - 2, Math.round(ay - spriteH * 0.85) - 2, spriteW + 4, spriteH + 4);
          }

          ctx.globalAlpha = actor.cloaked ? 0.45 : 1;
          if (img) {
            ctx.drawImage(img, Math.round(ax - spriteW / 2), Math.round(ay - spriteH * 0.85), spriteW, spriteH);
          }
          ctx.globalAlpha = 1;

          const hpColor = actor.is_transcendent ? "#7be6ed" : "#6ec44e";
          drawHealthBar(ctx, ax, ay - spriteH * 0.88 - 6, Math.max(16, spriteW), actor.hp, actor.max_hp, hpColor);
        },
      });
    }
  } else if (state.mode === "raid" && !state.replayFrame) {
    const idleBob = state.reducedMotion ? 0 : Math.round(Math.sin(state.animTimeMs * 0.008) * 2);
    for (const u of state.raidMarkers.units) {
      const img = bundle.sprites.get(spriteKeyForUnit(u.kind))?.image;
      const pt = gridToIso(u.pos.x + 0.5, u.pos.y + 0.5, camera);
      const sw = Math.round(20 * camera.zoom);
      const sh = img && img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
      depthItems.push({
        depth: u.pos.x + u.pos.y + 0.1,
        draw: () => {
          if (img) {
            ctx.drawImage(img, Math.round(pt.x - sw / 2), Math.round(pt.y - sh * 0.85 + idleBob), sw, sh);
          }
        },
      });
    }
    for (const t of state.raidMarkers.transcendents) {
      const img = bundle.sprites.get(spriteKeyForTranscendent(t.kind))?.image;
      const pt = gridToIso(t.pos.x + 0.5, t.pos.y + 0.5, camera);
      const sw = Math.round(28 * camera.zoom);
      const sh = img && img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
      depthItems.push({
        depth: t.pos.x + t.pos.y + 0.2,
        draw: () => {
          if (img) {
            ctx.drawImage(img, Math.round(pt.x - sw / 2), Math.round(pt.y - sh * 0.85 - idleBob), sw, sh);
          }
        },
      });
    }
    for (const tm of state.raidMarkers.totems) {
      const img = bundle.sprites.get(spriteKeyForTotem(tm.kind))?.image;
      const pt = gridToIso(tm.pos.x + 0.5, tm.pos.y + 0.5, camera);
      const sw = Math.round(18 * camera.zoom);
      const sh = img && img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
      depthItems.push({
        depth: tm.pos.x + tm.pos.y + 0.05,
        draw: () => {
          if (img) {
            ctx.drawImage(img, Math.round(pt.x - sw / 2), Math.round(pt.y - sh * 0.85), sw, sh);
          }
        },
      });
    }
  }

  depthItems.sort((a, b) => a.depth - b.depth);
  for (const item of depthItems) {
    item.draw();
  }

  if (state.mode === "base" && state.placementGhost) {
    const ghost = state.placementGhost;
    const fill = ghost.valid ? "rgba(110, 196, 78, 0.35)" : "rgba(220, 38, 38, 0.4)";
    const stroke = ghost.valid ? "#6ec44e" : "#dc2626";
    drawIsoDiamond(ctx, ghost.pos.x, ghost.pos.y, ghost.footprint.w, ghost.footprint.h, camera, fill, stroke, 2);
    const center = gridToIso(ghost.pos.x + ghost.footprint.w / 2, ghost.pos.y + ghost.footprint.h / 2, camera);
    const span = Math.max(ghost.footprint.w, ghost.footprint.h);
    const img = bundle.sprites.get(spriteKeyForBuilding(ghost.kind))?.image;
    const sw = Math.round(span * 28 * camera.zoom);
    const sh = img && img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
    if (img) {
      ctx.globalAlpha = 0.78;
      ctx.drawImage(img, Math.round(center.x - sw / 2), Math.round(center.y + hh * span * 0.48 - sh), sw, sh);
      ctx.globalAlpha = 1;
    }
  } else if (state.mode === "raid" && state.hoverTile) {
    if (
      state.hoverTile.x >= 0 &&
      state.hoverTile.y >= 0 &&
      state.hoverTile.x < state.gridWidth &&
      state.hoverTile.y < state.gridHeight
    ) {
      drawIsoDiamond(ctx, state.hoverTile.x, state.hoverTile.y, 1, 1, camera, "rgba(123, 230, 237, 0.25)", "#7be6ed", 2);
    }
  }

  if (state.mode === "raid" && state.replayFrame) {
    const alpha = state.reducedMotion ? 0.5 : Math.max(0, Math.min(1, state.frameAlpha));
    for (const shot of state.replayFrame.shots) {
      const fromPt = gridToIso(shot.from_x10 / 10, shot.from_y10 / 10, camera);
      const toPt = gridToIso(shot.to_x10 / 10, shot.to_y10 / 10, camera);
      const liftFrom = shot.style === 0 || shot.style === 2 || shot.style === 3 ? 14 * camera.zoom : 8 * camera.zoom;
      const fx = fromPt.x;
      const fy = fromPt.y - liftFrom;
      const tx = toPt.x;
      const ty = toPt.y - 8 * camera.zoom;

      if (shot.style === 4) {
        if (!state.reducedMotion) {
          ctx.strokeStyle = "#fde68a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(Math.round(tx - 5), Math.round(ty - 5));
          ctx.lineTo(Math.round(tx + 5), Math.round(ty + 5));
          ctx.moveTo(Math.round(tx + 5), Math.round(ty - 5));
          ctx.lineTo(Math.round(tx - 5), Math.round(ty + 5));
          ctx.stroke();
        }
        continue;
      }

      const color =
        shot.style === 3 ? "#c084fc" : shot.style === 2 ? "#f97316" : shot.style === 1 ? "#7be6ed" : "#f7df86";
      if (shot.style === 2) {
        const arcPeak = 38 * camera.zoom;
        const mx = (fx + tx) / 2;
        const my = (fy + ty) / 2 - arcPeak;
        ctx.strokeStyle = "rgba(249, 115, 22, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.round(fx), Math.round(fy));
        ctx.quadraticCurveTo(Math.round(mx), Math.round(my), Math.round(tx), Math.round(ty));
        ctx.stroke();

        const oneMinus = 1 - alpha;
        const px = oneMinus * oneMinus * fx + 2 * oneMinus * alpha * mx + alpha * alpha * tx;
        const py = oneMinus * oneMinus * fy + 2 * oneMinus * alpha * my + alpha * alpha * ty;
        ctx.fillStyle = "#f97316";
        ctx.fillRect(Math.round(px - 3), Math.round(py - 3), 6, 6);
        if (alpha > 0.78) {
          ctx.fillStyle = "rgba(249, 115, 22, 0.65)";
          ctx.beginPath();
          ctx.ellipse(Math.round(tx), Math.round(ty), 12 * camera.zoom, 6 * camera.zoom, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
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
            ctx.fillRect(Math.round(tx - 4), Math.round(ty - 4), 8, 8);
          }
        }
      }
    }
  }
}
