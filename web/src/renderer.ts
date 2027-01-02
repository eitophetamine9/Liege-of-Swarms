import type { AssetBundle, LoadedSprite } from "./assets.js";
import {
  spriteKeyForBuilder,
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
  PlacedTrapPayload,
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
  entityType?: "building" | "trap";
  kind?: BuildingKindJson;
  trapKind?: string;
  level?: number;
  footprint: Footprint;
  pos: GridPos;
  valid: boolean;
}

export interface RaidMarkers {
  units: UnitDeployPayload[];
  transcendents: TranscendentDeployPayload[];
  totems: TotemDeployPayload[];
}

export interface WallExtendDir {
  dx: number;
  dy: number;
  tile: GridPos;
}

export interface WallExtendHandles {
  anchorPos: GridPos;
  dirs: WallExtendDir[];
  hoveredDirIdx: number | null;
}

export interface WallChainGhost {
  tiles: Array<{ pos: GridPos; valid: boolean }>;
  totalCost: number;
}

export interface RenderState {
  mode: "base" | "layout" | "campaign" | "raid";
  gridWidth: number;
  gridHeight: number;
  village: VillageStatePayload;
  nowSecs: number;
  animTimeMs: number;
  reducedMotion: boolean;
  selectedBuildingId: number | null;
  movingBuildingId: number | null;
  hoveredBuildingId: number | null;
  selectedTrapId?: number | null;
  movingTrapId?: number | null;
  hoveredTrapId?: number | null;
  hoverTile: GridPos | null;
  placementGhost: PlacementGhost | null;
  wallExtendHandles?: WallExtendHandles | null;
  wallChainGhost?: WallChainGhost | null;
  raidMarkers: RaidMarkers;
  replayFrame: RaidFramePayload | null;
  nextReplayFrame: RaidFramePayload | null;
  frameAlpha: number;
}

export const MIN_CAMERA_ZOOM = 1.0;
export const MAX_CAMERA_ZOOM = 2.5;
const ISO_TILE_W = 32;
const ISO_TILE_H = 16;

export function getEffectiveMinZoom(
  canvas: HTMLCanvasElement,
  gridWidth: number,
  gridHeight: number
): number {
  const minZoomW = (canvas.width * 0.92) / ((gridWidth + gridHeight) * (ISO_TILE_W / 2));
  const minZoomH = (canvas.height * 0.92) / ((gridWidth + gridHeight) * (ISO_TILE_H / 2));
  return Math.max(1.0, Math.min(1.35, Math.max(minZoomW, minZoomH)));
}

interface ScreenPt {
  x: number;
  y: number;
}

interface DepthItem {
  depth: number;
  draw: () => void;
}

interface BorderProp {
  x: number;
  y: number;
  kind: "pine" | "rock";
  depth: number;
}

let cachedPropsKey = "";
let cachedBorderProps: BorderProp[] = [];

function getBorderProps(gridWidth: number, gridHeight: number): BorderProp[] {
  const key = `${gridWidth}x${gridHeight}`;
  if (cachedPropsKey === key) {
    return cachedBorderProps;
  }
  const props: BorderProp[] = [];
  const ring = 5;
  for (let y = -ring; y < gridHeight + ring; y += 1) {
    for (let x = -ring; x < gridWidth + ring; x += 1) {
      if (x >= 0 && y >= 0 && x < gridWidth && y < gridHeight) {
        continue;
      }
      const distOut = Math.max(
        x < 0 ? -x : x >= gridWidth ? x - gridWidth + 1 : 0,
        y < 0 ? -y : y >= gridHeight ? y - gridHeight + 1 : 0
      );
      if (distOut < 2 || distOut > ring) {
        continue;
      }
      const h = hashCoord(x, y);
      if (h < 10) {
        props.push({ x, y, kind: "pine", depth: x + y + 0.5 });
      } else if (h >= 10 && h < 13) {
        props.push({ x, y, kind: "rock", depth: x + y + 0.4 });
      }
    }
  }
  cachedPropsKey = key;
  cachedBorderProps = props;
  return props;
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

function resolveBuildingSprite(
  bundle: AssetBundle,
  kind: BuildingKindJson,
  level?: number
): LoadedSprite | undefined {
  return (
    bundle.sprites.get(spriteKeyForBuilding(kind, level)) ??
    bundle.sprites.get(spriteKeyForBuilding(kind))
  );
}

function resolveBuildingImage(
  bundle: AssetBundle,
  kind: BuildingKindJson,
  level?: number
): HTMLImageElement | undefined {
  return resolveBuildingSprite(bundle, kind, level)?.image;
}

function isAlphaMaskHit(
  sprite: LoadedSprite | undefined,
  cx: number,
  cy: number,
  drawX: number,
  drawY: number,
  spriteW: number,
  spriteH: number,
  zoom: number
): boolean {
  if (spriteW <= 0 || spriteH <= 0 || cx < drawX || cx >= drawX + spriteW || cy < drawY || cy >= drawY + spriteH) {
    return false;
  }
  const mask = sprite?.alphaMask ?? null;
  const mw = sprite?.maskWidth ?? 0;
  const mh = sprite?.maskHeight ?? 0;
  if (!mask || mw <= 0 || mh <= 0) {
    return (
      cx >= drawX + spriteW * 0.14 &&
      cx <= drawX + spriteW * 0.86 &&
      cy >= drawY + spriteH * 0.08 &&
      cy <= drawY + spriteH * 0.96
    );
  }
  const px = Math.floor(((cx - drawX) / spriteW) * mw);
  const py = Math.floor(((cy - drawY) / spriteH) * mh);
  const hitPx = (x: number, y: number): boolean =>
    x >= 0 && x < mw && y >= 0 && y < mh && mask[y * mw + x] === 1;
  if (hitPx(px, py)) {
    return true;
  }
  if (zoom < 1.2) {
    return hitPx(px - 1, py) || hitPx(px + 1, py) || hitPx(px, py - 1) || hitPx(px, py + 1);
  }
  return false;
}

function clientToCanvasPt(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number
): ScreenPt {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / Math.max(1, rect.width);
  const scaleY = canvas.height / Math.max(1, rect.height);
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function screenToTileFloat(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  clientX: number,
  clientY: number
): { x: number; y: number } {
  const pt = clientToCanvasPt(canvas, clientX, clientY);
  return canvasPtToTileFloat(pt.x, pt.y, camera);
}

export function screenToTile(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  clientX: number,
  clientY: number
): GridPos {
  const pt = screenToTileFloat(canvas, camera, clientX, clientY);
  return {
    x: Math.floor(pt.x),
    y: Math.floor(pt.y),
  };
}

function pointInIsoDiamond(
  cx: number,
  cy: number,
  gx: number,
  gy: number,
  w: number,
  h: number,
  camera: GridCamera
): boolean {
  const tile = canvasPtToTileFloat(cx, cy, camera);
  return tile.x >= gx && tile.x <= gx + w && tile.y >= gy && tile.y <= gy + h;
}

export function pickBuildingAtScreen(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  bundle: AssetBundle,
  village: VillageStatePayload,
  clientX: number,
  clientY: number
): PlacedBuildingPayload | null {
  const pt = clientToCanvasPt(canvas, clientX, clientY);
  const cx = pt.x;
  const cy = pt.y;
  const hh = (ISO_TILE_H * camera.zoom) / 2;

  const sorted = village.buildings
    .map((building, idx) => ({ building, idx }))
    .sort((a, b) => {
      const depthA = a.building.pos.x + a.building.footprint.w / 2 + a.building.pos.y + a.building.footprint.h / 2;
      const depthB = b.building.pos.x + b.building.footprint.w / 2 + b.building.pos.y + b.building.footprint.h / 2;
      if (depthB !== depthA) {
        return depthB - depthA;
      }
      return b.idx - a.idx;
    })
    .map((entry) => entry.building);

  const plinthOffset = Math.max(3, Math.round(5 * camera.zoom));

  for (const b of sorted) {
    const center = gridToIso(b.pos.x + b.footprint.w / 2, b.pos.y + b.footprint.h / 2, camera);
    const span = Math.max(b.footprint.w, b.footprint.h);
    const loaded = resolveBuildingSprite(bundle, b.kind, b.level);
    const sprite = loaded?.image;
    const spriteW = Math.round(span * 28 * camera.zoom);
    const aspect = sprite && sprite.width > 0 ? sprite.height / sprite.width : 1;
    const spriteH = Math.round(spriteW * aspect);
    const drawX = Math.round(center.x - spriteW / 2);
    const drawY = Math.round(center.y + hh * span * 0.48 - spriteH);

    if (isAlphaMaskHit(loaded, cx, cy, drawX, drawY, spriteW, spriteH, camera.zoom)) {
      return b;
    }
    if (pointInIsoDiamond(cx, cy, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera)) {
      return b;
    }
    if (
      b.kind !== "Wall" &&
      pointInIsoDiamond(cx, cy - plinthOffset, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera)
    ) {
      return b;
    }
  }
  return null;
}

export function pickTrapAtScreen(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  village: VillageStatePayload,
  clientX: number,
  clientY: number
): PlacedTrapPayload | null {
  const pt = clientToCanvasPt(canvas, clientX, clientY);
  const cx = pt.x;
  const cy = pt.y;
  const trapSz = Math.round(16 * camera.zoom);

  const sorted = [...village.traps].sort((a, b) => {
    const depthA = a.pos.x + a.pos.y;
    const depthB = b.pos.x + b.pos.y;
    if (depthB !== depthA) {
      return depthB - depthA;
    }
    return b.id - a.id;
  });

  for (const trap of sorted) {
    if (pointInIsoDiamond(cx, cy, trap.pos.x, trap.pos.y, 1, 1, camera)) {
      return trap;
    }
    const center = gridToIso(trap.pos.x + 0.5, trap.pos.y + 0.5, camera);
    const half = Math.max(8, trapSz * 0.58);
    if (cx >= center.x - half && cx <= center.x + half && cy >= center.y - half && cy <= center.y + half) {
      return trap;
    }
  }
  return null;
}

export function pickWallArrowAtScreen(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  handles: WallExtendHandles | null,
  clientX: number,
  clientY: number
): number | null {
  if (!handles || handles.dirs.length === 0) {
    return null;
  }
  const pt = clientToCanvasPt(canvas, clientX, clientY);
  if (pointInIsoDiamond(pt.x, pt.y, handles.anchorPos.x, handles.anchorPos.y, 1, 1, camera)) {
    return null;
  }
  const anchorCenter = gridToIso(handles.anchorPos.x + 0.5, handles.anchorPos.y + 0.5, camera);
  const anchorDist = Math.hypot(pt.x - anchorCenter.x, pt.y - anchorCenter.y);
  const hitRadius = Math.max(12, 12.5 * camera.zoom);
  let bestIdx: number | null = null;
  let bestDist = hitRadius;
  for (let i = 0; i < handles.dirs.length; i += 1) {
    const dir = handles.dirs[i];
    if (!dir) {
      continue;
    }
    const center = gridToIso(dir.tile.x + 0.5, dir.tile.y + 0.5, camera);
    const dist = Math.hypot(pt.x - center.x, pt.y - center.y);
    if (dist <= bestDist && dist < anchorDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function clampCamera(
  canvas: HTMLCanvasElement,
  camera: GridCamera,
  gridWidth: number,
  gridHeight: number
): GridCamera {
  const minZoom = getEffectiveMinZoom(canvas, gridWidth, gridHeight);
  const zoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, camera.zoom));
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
  const minZoom = getEffectiveMinZoom(canvas, gridWidth, gridHeight);
  const clampedZoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, nextZoom));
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
  const minZoom = getEffectiveMinZoom(canvas, gridWidth, gridHeight);
  const clampedZoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, zoom));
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

export function centerCameraOnTile(
  canvas: HTMLCanvasElement,
  gx: number,
  gy: number,
  gridWidth: number,
  gridHeight: number,
  zoom: number
): GridCamera {
  const minZoom = getEffectiveMinZoom(canvas, gridWidth, gridHeight);
  const clampedZoom = Math.max(minZoom, Math.min(MAX_CAMERA_ZOOM, zoom));
  const hw = (ISO_TILE_W * clampedZoom) / 2;
  const hh = (ISO_TILE_H * clampedZoom) / 2;
  return clampCamera(
    canvas,
    {
      offsetX: Math.round(canvas.width / 2 - (gx - gy) * hw),
      offsetY: Math.round(canvas.height / 2 - (gx + gy) * hh),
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
  const rhw = Math.round(hw);
  const rhh = Math.round(hh);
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

function drawConstructionScaffold(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  w: number,
  h: number,
  camera: GridCamera,
  heightPx: number
): void {
  const top = gridToIso(gx, gy, camera);
  const right = gridToIso(gx + w, gy, camera);
  const bottom = gridToIso(gx + w, gy + h, camera);
  const left = gridToIso(gx, gy + h, camera);

  drawIsoDiamond(ctx, gx, gy, w, h, camera, "rgba(89, 64, 38, 0.45)", "#8f6236", 1.5);

  const corners = [top, right, bottom, left];
  const postW = Math.max(2, Math.round(2.5 * camera.zoom));

  ctx.strokeStyle = "#54371b";
  ctx.lineWidth = postW + 1;
  ctx.beginPath();
  for (const pt of corners) {
    ctx.moveTo(Math.round(pt.x), Math.round(pt.y));
    ctx.lineTo(Math.round(pt.x), Math.round(pt.y - heightPx));
  }
  ctx.stroke();

  ctx.strokeStyle = "#b07c44";
  ctx.lineWidth = postW;
  ctx.beginPath();
  for (const pt of corners) {
    ctx.moveTo(Math.round(pt.x), Math.round(pt.y));
    ctx.lineTo(Math.round(pt.x), Math.round(pt.y - heightPx));
  }
  ctx.stroke();

  const railY1 = Math.round(heightPx * 0.45);
  const railY2 = Math.round(heightPx * 0.9);
  ctx.strokeStyle = "#c99555";
  ctx.lineWidth = Math.max(1.5, Math.round(1.8 * camera.zoom));
  for (const lift of [railY1, railY2]) {
    ctx.beginPath();
    ctx.moveTo(Math.round(left.x), Math.round(left.y - lift));
    ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y - lift));
    ctx.lineTo(Math.round(right.x), Math.round(right.y - lift));
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(214, 184, 124, 0.75)";
  ctx.lineWidth = Math.max(1, Math.round(1.2 * camera.zoom));
  ctx.beginPath();
  ctx.moveTo(Math.round(left.x), Math.round(left.y - railY1));
  ctx.lineTo(Math.round(bottom.x), Math.round(bottom.y - railY2));
  ctx.moveTo(Math.round(bottom.x), Math.round(bottom.y - railY1));
  ctx.lineTo(Math.round(right.x), Math.round(right.y - railY2));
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
  zoom: number,
  animTimeMs: number,
  reducedMotion: boolean,
  isResearching: boolean
): void {
  if (reducedMotion) {
    return;
  }
  const pulse = 0.5 + 0.5 * Math.sin(animTimeMs * 0.005 + b.id * 1.3);
  if (b.kind === "Core") {
    const coreY = cy - spriteW * 0.25;
    const glowR = Math.max(6, Math.round(spriteW * (0.2 + pulse * 0.06)));
    ctx.fillStyle = `rgba(134, 242, 252, ${(0.18 + pulse * 0.24).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(Math.round(cx), Math.round(coreY), glowR, Math.round(glowR * 1.15), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(254, 236, 156, ${(0.28 + pulse * 0.35).toFixed(2)})`;
    const coreDot = Math.max(3, Math.round(spriteW * 0.06));
    ctx.fillRect(Math.round(cx - coreDot / 2), Math.round(coreY - coreDot / 2), coreDot, coreDot);
    const orbitAngle = animTimeMs * 0.003;
    const ox = Math.round(Math.cos(orbitAngle) * spriteW * 0.26);
    const oy = Math.round(Math.sin(orbitAngle) * spriteW * 0.11);
    const wisp = Math.max(2, Math.round(3.5 * zoom));
    ctx.fillStyle = "#86f2fc";
    ctx.fillRect(Math.round(cx + ox - wisp / 2), Math.round(coreY + oy - wisp / 2), wisp, wisp);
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
      ctx.fillRect(Math.round(cx - r), Math.round(cy - spriteW * 0.35 - r), r * 2, r * 2);
    } else if (dk === "MythicalThorns" || dk === "MysticalElvesWatchtower") {
      ctx.fillStyle = `rgba(123, 230, 237, ${(0.14 + pulse * 0.25).toFixed(2)})`;
      ctx.fillRect(Math.round(cx - 3), Math.round(cy - 3), 6, 6);
    } else if (dk === "BrimstoneBrazier") {
      const flicker = 0.5 + 0.5 * Math.sin(animTimeMs * 0.013 + b.id * 2.1);
      const flameY = cy - spriteW * 0.28;
      const r = Math.max(4, Math.round(spriteW * (0.14 + flicker * 0.06)));
      ctx.fillStyle = `rgba(249, 115, 22, ${(0.22 + flicker * 0.34).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(flameY), r, Math.round(r * 0.85), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.3 + flicker * 0.42).toFixed(2)})`;
      const emberSz = Math.max(2, Math.round(3 * zoom));
      const sparkLift = Math.round(((animTimeMs * 0.02 + b.id * 7) % 10) * zoom * 0.7);
      const sparkDrift = Math.round(Math.sin(animTimeMs * 0.01 + b.id) * 3 * zoom);
      ctx.fillRect(Math.round(cx + sparkDrift - emberSz / 2), Math.round(flameY - sparkLift - emberSz / 2), emberSz, emberSz);
    } else if (dk === "FrostObelisk") {
      const shimmer = 0.5 + 0.5 * Math.sin(animTimeMs * 0.007 + b.id * 1.9);
      const apexY = cy - spriteW * 0.34;
      const r = Math.max(4, Math.round(spriteW * (0.14 + shimmer * 0.05)));
      ctx.fillStyle = `rgba(103, 232, 249, ${(0.2 + shimmer * 0.32).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(apexY), r, Math.round(r * 1.25), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(224, 242, 254, ${(0.35 + shimmer * 0.45).toFixed(2)})`;
      const glint = Math.max(2, Math.round(3.2 * zoom));
      ctx.fillRect(Math.round(cx - glint / 2), Math.round(apexY - glint / 2), glint, glint);
    }
  } else if (typeof b.kind === "object" && "Storage" in b.kind) {
    const sk = b.kind.Storage.kind;
    if (sk === "TokenVault") {
      const glint = 0.5 + 0.5 * Math.sin(animTimeMs * 0.006 + b.id * 1.7);
      const vaultY = cy - spriteW * 0.14;
      const r = Math.max(4, Math.round(spriteW * (0.13 + glint * 0.04)));
      ctx.fillStyle = `rgba(247, 214, 107, ${(0.14 + glint * 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(vaultY), r, Math.round(r * 0.72), 0, 0, Math.PI * 2);
      ctx.fill();
      if (glint > 0.65) {
        const star = Math.max(2, Math.round(2.8 * zoom));
        ctx.fillStyle = `rgba(255, 243, 196, ${((glint - 0.65) * 2.4).toFixed(2)})`;
        ctx.fillRect(Math.round(cx + spriteW * 0.12), Math.round(vaultY - spriteW * 0.08), star, star);
      }
    } else if (sk === "EssenceVessel") {
      const orbY = cy - spriteW * 0.18;
      const r = Math.max(4, Math.round(spriteW * (0.15 + pulse * 0.05)));
      ctx.fillStyle = `rgba(217, 123, 247, ${(0.18 + pulse * 0.3).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(cx), Math.round(orbY), r, Math.round(r * 1.05), 0, 0, Math.PI * 2);
      ctx.fill();
      const coreSz = Math.max(2, Math.round(3 * zoom));
      ctx.fillStyle = `rgba(245, 214, 255, ${(0.28 + pulse * 0.4).toFixed(2)})`;
      ctx.fillRect(Math.round(cx - coreSz / 2), Math.round(orbY - coreSz / 2), coreSz, coreSz);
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
  ctx.fillStyle = "#2d4421";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const hw = (ISO_TILE_W * camera.zoom) / 2;
  const hh = (ISO_TILE_H * camera.zoom) / 2;
  const isoH = ISO_TILE_H * camera.zoom;

  drawIsoDiamond(ctx, -6, -6, state.gridWidth + 12, state.gridHeight + 12, camera, "#385229", null);
  drawIsoDiamond(ctx, 0, 0, state.gridWidth, state.gridHeight, camera, "#577840", null);
  drawIsoDiamond(ctx, 14, 14, 12, 12, camera, "#7c756a", null);

  const c0 = canvasPtToTileFloat(0, 0, camera);
  const c1 = canvasPtToTileFloat(canvas.width, 0, camera);
  const c2 = canvasPtToTileFloat(0, canvas.height, camera);
  const c3 = canvasPtToTileFloat(canvas.width, canvas.height, camera);
  const minGx = Math.max(0, Math.floor(Math.min(c0.x, c1.x, c2.x, c3.x)) - 1);
  const maxGx = Math.min(state.gridWidth - 1, Math.ceil(Math.max(c0.x, c1.x, c2.x, c3.x)) + 1);
  const minGy = Math.max(0, Math.floor(Math.min(c0.y, c1.y, c2.y, c3.y)) - 1);
  const maxGy = Math.min(state.gridHeight - 1, Math.ceil(Math.max(c0.y, c1.y, c2.y, c3.y)) + 1);

  const checkerAlpha = Math.max(0, Math.min(1, (camera.zoom - 0.85) / 0.2));
  if (checkerAlpha > 0.02 && minGx <= maxGx && minGy <= maxGy) {
    ctx.globalAlpha = checkerAlpha;
    ctx.fillStyle = "#4f6e39";
    ctx.beginPath();
    for (let y = minGy; y <= maxGy; y += 1) {
      for (let x = minGx; x <= maxGx; x += 1) {
        if (((x + y) & 1) === 0 || (x >= 14 && x <= 25 && y >= 14 && y <= 25)) {
          continue;
        }
        const sx = camera.offsetX + (x - y) * hw;
        const sy = camera.offsetY + (x + y) * hh;
        if (sx + hw < -8 || sx - hw > canvas.width + 8 || sy + isoH < -8 || sy > canvas.height + 8) {
          continue;
        }
        appendIsoDiamondPath(ctx, sx, sy, hw, hh);
      }
    }
    ctx.fill();

    ctx.fillStyle = "#716b61";
    ctx.beginPath();
    const sMinX = Math.max(14, minGx);
    const sMaxX = Math.min(25, maxGx);
    const sMinY = Math.max(14, minGy);
    const sMaxY = Math.min(25, maxGy);
    for (let y = sMinY; y <= sMaxY; y += 1) {
      for (let x = sMinX; x <= sMaxX; x += 1) {
        if (((x + y) & 1) === 0) {
          continue;
        }
        const sx = camera.offsetX + (x - y) * hw;
        const sy = camera.offsetY + (x + y) * hh;
        if (sx + hw < -8 || sx - hw > canvas.width + 8 || sy + isoH < -8 || sy > canvas.height + 8) {
          continue;
        }
        appendIsoDiamondPath(ctx, sx, sy, hw, hh);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const pineImg = bundle.sprites.get("env.pine_tree")?.image;
  const rockImg = bundle.sprites.get("env.meadow_rock")?.image;
  const depthItems: DepthItem[] = [];
  const props = getBorderProps(state.gridWidth, state.gridHeight);
  const pineW = Math.round(28 * camera.zoom);
  const pineH = pineImg && pineImg.width > 0 ? Math.round(pineW * (pineImg.height / pineImg.width)) : Math.round(36 * camera.zoom);
  const rockW = Math.round(16 * camera.zoom);
  const rockH = rockImg && rockImg.width > 0 ? Math.round(rockW * (rockImg.height / rockImg.width)) : rockW;
  const propPadX = Math.max(pineW, rockW) + 8;
  const propPadBot = Math.max(pineH, rockH) + 12;

  for (let i = 0; i < props.length; i += 1) {
    const p = props[i];
    if (!p) {
      continue;
    }
    const sx = camera.offsetX + (p.x - p.y) * hw;
    const sy = camera.offsetY + (p.x + p.y) * hh + hh;
    if (sx < -propPadX || sx > canvas.width + propPadX || sy < -32 || sy > canvas.height + propPadBot) {
      continue;
    }
    if (p.kind === "pine" && pineImg) {
      depthItems.push({
        depth: p.depth,
        draw: () => {
          ctx.drawImage(pineImg, Math.round(sx - pineW / 2), Math.round(sy - pineH + 6 * camera.zoom), pineW, pineH);
        },
      });
    } else if (p.kind === "rock" && rockImg) {
      depthItems.push({
        depth: p.depth,
        draw: () => {
          ctx.drawImage(rockImg, Math.round(sx - rockW / 2), Math.round(sy - rockH + 4 * camera.zoom), rockW, rockH);
        },
      });
    }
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
      const center = gridToIso(b.pos.x + b.footprint.w / 2, b.pos.y + b.footprint.h / 2, camera);
      const pad = Math.round(Math.max(b.footprint.w, b.footprint.h) * 24 * camera.zoom) + 24;
      if (center.x + pad < 0 || center.x - pad > canvas.width || center.y + pad < 0 || center.y - pad > canvas.height) {
        continue;
      }
      drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(45, 40, 35, 0.72)", "#292521", 1);
      if (rubbleImg) {
        const rsz = Math.round(18 * camera.zoom);
        ctx.drawImage(rubbleImg, Math.round(center.x - rsz / 2), Math.round(center.y - rsz / 2), rsz, rsz);
      }
    }
  }

  if (state.mode !== "raid" || !state.replayFrame) {
    const trapSz = Math.round(16 * camera.zoom);
    for (const trap of state.village.traps) {
      const img = bundle.sprites.get(spriteKeyForTrap(trap.kind))?.image;
      const pt = gridToIso(trap.pos.x + 0.5, trap.pos.y + 0.5, camera);
      if (pt.x + trapSz < 0 || pt.x - trapSz > canvas.width || pt.y + trapSz < 0 || pt.y - trapSz > canvas.height) {
        continue;
      }
      const isMovingTrap = state.mode === "layout" && state.movingTrapId === trap.id;
      const isSelectedTrap = state.mode === "layout" && state.selectedTrapId === trap.id && !isMovingTrap;
      const isHoveredTrap = state.mode === "layout" && state.hoveredTrapId === trap.id && !isMovingTrap && !isSelectedTrap;
      if (isSelectedTrap) {
        drawIsoDiamond(ctx, trap.pos.x, trap.pos.y, 1, 1, camera, "rgba(232, 188, 76, 0.28)", "#f7d66b", 2.5);
      } else if (isHoveredTrap) {
        drawIsoDiamond(ctx, trap.pos.x, trap.pos.y, 1, 1, camera, "rgba(247, 214, 107, 0.25)", "#f7d66b", 2);
      }
      if (img) {
        ctx.globalAlpha = isMovingTrap ? 0.32 : state.mode === "layout" ? 0.96 : state.mode === "base" ? 0.85 : 0.4;
        ctx.drawImage(img, Math.round(pt.x - trapSz / 2), Math.round(pt.y - trapSz / 2), trapSz, trapSz);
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
      const cullRx = 3.2 * hw + 24;
      const cullRy = 3.2 * hh + 24;
      if (pt.x + cullRx < 0 || pt.x - cullRx > canvas.width || pt.y + cullRy < 0 || pt.y - cullRy > canvas.height) {
        continue;
      }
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
      if (pt.x + rx + 24 < 0 || pt.x - rx - 24 > canvas.width || pt.y + ry + 32 < 0 || pt.y - ry - 32 > canvas.height) {
        continue;
      }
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
    const center = gridToIso(b.pos.x + b.footprint.w / 2, b.pos.y + b.footprint.h / 2, camera);
    const span = Math.max(b.footprint.w, b.footprint.h);
    const cullPad = Math.round(span * 36 * camera.zoom) + 32;
    if (
      center.x + cullPad < 0 ||
      center.x - cullPad > canvas.width ||
      center.y + cullPad < 0 ||
      center.y - cullPad > canvas.height
    ) {
      continue;
    }
    const stunned = snap?.stunned ?? false;
    const depth = b.pos.x + b.footprint.w / 2 + b.pos.y + b.footprint.h / 2;

    depthItems.push({
      depth,
      draw: () => {
        const isEditableMode = state.mode === "base" || state.mode === "layout";
        const isMovingSelf = isEditableMode && state.movingBuildingId === b.id;
        const isUnderConstruction = b.level === 0;
        if (isMovingSelf) {
          ctx.globalAlpha = 0.32;
        }
        if (b.kind !== "Wall" && camera.zoom >= 0.9 && !isUnderConstruction) {
          const plinthH = Math.max(3, Math.round(5 * camera.zoom));
          const topC = b.kind === "Core" ? "#8c8273" : "#787166";
          const leftC = "#47423c";
          const rightC = "#5e574f";
          drawExtrudedBase(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, plinthH, topC, leftC, rightC);
        }

        const sprite = resolveBuildingImage(bundle, b.kind, b.level);
        const spriteW = Math.round(span * 28 * camera.zoom);
        const aspect = sprite && sprite.width > 0 ? sprite.height / sprite.width : 1;
        const spriteH = Math.round(spriteW * aspect);
        const drawX = Math.round(center.x - spriteW / 2);
        const drawY = Math.round(center.y + hh * span * 0.48 - spriteH);

        if (isUnderConstruction) {
          const scaffoldH = Math.max(14, Math.round(span * 14 * camera.zoom));
          if (sprite) {
            ctx.globalAlpha = isMovingSelf ? 0.22 : 0.45;
            ctx.drawImage(sprite, drawX, drawY, spriteW, spriteH);
            ctx.globalAlpha = isMovingSelf ? 0.32 : 1;
          }
          drawConstructionScaffold(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, scaffoldH);
        } else if (sprite) {
          ctx.drawImage(sprite, drawX, drawY, spriteW, spriteH);
        }

        const isChamberResearching =
          state.mode === "base" &&
          !isUnderConstruction &&
          hasResearch &&
          typeof b.kind === "object" &&
          "Offense" in b.kind &&
          b.kind.Offense.kind === "AwakeningChamber";
        if (!isUnderConstruction) {
          drawBuildingGlow(ctx, b, center.x, drawY + spriteH * 0.5, spriteW, camera.zoom, state.animTimeMs, state.reducedMotion, isChamberResearching);
        }

        if (stunned) {
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(247, 223, 134, 0.25)", "#f7df86", 2);
        }
        if (isEditableMode && state.selectedBuildingId === b.id && !isMovingSelf) {
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, null, "rgba(247, 214, 107, 0.32)", 5);
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(232, 188, 76, 0.24)", "#f7d66b", 2.5);
        } else if (isEditableMode && state.hoveredBuildingId === b.id && !isMovingSelf) {
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, null, "rgba(123, 230, 237, 0.36)", 5);
          drawIsoDiamond(ctx, b.pos.x, b.pos.y, b.footprint.w, b.footprint.h, camera, "rgba(247, 214, 107, 0.22)", "#f7d66b", 2.5);
        }
        if (isMovingSelf) {
          ctx.globalAlpha = 1;
        }

        const barW = Math.max(24, Math.round(spriteW * 0.74));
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

  if (state.mode === "base" && state.village.upgrades.length > 0) {
    const walkImg = bundle.sprites.get(spriteKeyForBuilder("walk"))?.image;
    const hammerImg = bundle.sprites.get(spriteKeyForBuilder("hammer"))?.image;
    if (walkImg || hammerImg) {
      const completedWorkshops = state.village.buildings.filter(
        (item) =>
          item.level > 0 &&
          typeof item.kind === "object" &&
          "Offense" in item.kind &&
          item.kind.Offense.kind === "BuildersWorkshop"
      );
      const coreBuilding = state.village.buildings.find((item) => item.kind === "Core") ?? null;
      const wallNowSecs = Date.now() / 1000;
      const bw = Math.max(16, Math.round(24 * camera.zoom));
      const bh = bw;

      for (const up of state.village.upgrades) {
        const targetB = state.village.buildings.find((item) => item.id === up.building_id);
        if (!targetB) {
          continue;
        }
        const workGx = targetB.pos.x + targetB.footprint.w + 0.12;
        const workGy = targetB.pos.y + targetB.footprint.h * 0.58;

        const roughElapsed = state.nowSecs - up.started_at_secs;
        const smoothElapsed =
          Math.abs(wallNowSecs - state.nowSecs) <= 2.5
            ? Math.max(0, wallNowSecs - up.started_at_secs)
            : Math.max(0, roughElapsed);
        const wantsWalk = !state.reducedMotion && roughElapsed >= 0 && roughElapsed < 3 && smoothElapsed < 2.5;
        let isWalking = false;

        let builderGx = workGx;
        let builderGy = workGy;

        if (wantsWalk) {
          let origin: PlacedBuildingPayload | null = null;
          let bestDist = Infinity;
          for (const ws of completedWorkshops) {
            if (ws.id === targetB.id) {
              continue;
            }
            const cx = ws.pos.x + ws.footprint.w / 2;
            const cy = ws.pos.y + ws.footprint.h / 2;
            const d = Math.hypot(workGx - cx, workGy - cy);
            if (d < bestDist) {
              bestDist = d;
              origin = ws;
            }
          }
          if (!origin && coreBuilding && coreBuilding.id !== targetB.id) {
            origin = coreBuilding;
          }
          if (origin) {
            isWalking = true;
            const originGx = origin.pos.x + origin.footprint.w / 2;
            const originGy = origin.pos.y + origin.footprint.h / 2;
            const t = Math.max(0, Math.min(1, smoothElapsed / 2.5));
            builderGx = originGx + (workGx - originGx) * t;
            builderGy = originGy + (workGy - originGy) * t;
          }
        }

        const groundPt = gridToIso(builderGx, builderGy, camera);
        const cullPad = bw + 24;
        if (
          groundPt.x < -cullPad ||
          groundPt.x > canvas.width + cullPad ||
          groundPt.y < -cullPad ||
          groundPt.y > canvas.height + cullPad
        ) {
          continue;
        }

        const builderDepth = builderGx + builderGy + 0.15;
        const workPt = gridToIso(workGx, workGy, camera);

        depthItems.push({
          depth: builderDepth,
          draw: () => {
            const footX = Math.round(groundPt.x);
            const footY = Math.round(groundPt.y);

            ctx.fillStyle = "rgba(18, 16, 14, 0.48)";
            ctx.beginPath();
            ctx.ellipse(
              footX,
              footY + 1,
              Math.max(4, Math.round(bw * 0.28)),
              Math.max(2, Math.round(bw * 0.13)),
              0,
              0,
              Math.PI * 2
            );
            ctx.fill();

            let img: HTMLImageElement | undefined;
            let bounceY = 0;
            let flipX = true;
            let drawSparks = false;
            let sparkPhase = 0;

            if (isWalking) {
              img = walkImg ?? hammerImg;
              bounceY = -Math.round(Math.abs(Math.sin(state.animTimeMs * 0.018 + up.builder_id * 1.3)) * 2.5 * camera.zoom);
              flipX = workPt.x < groundPt.x;
            } else if (state.reducedMotion) {
              img = hammerImg ?? walkImg;
              bounceY = 0;
              flipX = true;
            } else {
              const cycleMs = state.animTimeMs + up.builder_id * 110;
              const hammering = Math.floor(cycleMs / 260) % 2 === 0;
              img = (hammering ? hammerImg : walkImg) ?? hammerImg ?? walkImg;
              bounceY = hammering ? -Math.round(1.6 * camera.zoom) : 0;
              flipX = true;
              drawSparks = hammering;
              sparkPhase = (cycleMs % 260) / 260;
            }

            if (img) {
              const drawTopY = Math.round(footY - bh * (22 / 24) + bounceY);
              ctx.save();
              ctx.translate(footX, drawTopY);
              if (flipX) {
                ctx.scale(-1, 1);
              }
              ctx.drawImage(img, Math.round(-bw / 2), 0, bw, bh);
              ctx.restore();
            }

            if (drawSparks) {
              const strikeX = footX - Math.round(bw * 0.34);
              const strikeY = footY - Math.round(bh * 0.42);
              const sparkSz = Math.max(2, Math.round(2.2 * camera.zoom));
              const spread = (1 + sparkPhase * 4.5) * camera.zoom;
              ctx.fillStyle = "#fff3c4";
              ctx.fillRect(Math.round(strikeX - spread * 0.8), Math.round(strikeY - spread), sparkSz, sparkSz);
              ctx.fillStyle = "#f7d66b";
              ctx.fillRect(Math.round(strikeX - spread * 1.2), Math.round(strikeY + spread * 0.2), sparkSz, sparkSz);
              ctx.fillStyle = "#f59e0b";
              ctx.fillRect(Math.round(strikeX + spread * 0.3), Math.round(strikeY - spread * 1.1), sparkSz, sparkSz);
            }
          },
        });
      }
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

    for (const actor of state.replayFrame.actors) {
      if (!actor.alive) {
        continue;
      }
      const nextA = nextActors.get(actor.id);
      const interpX10 = nextA && nextA.alive ? actor.x10 + (nextA.x10 - actor.x10) * alpha : actor.x10;
      const interpY10 = nextA && nextA.alive ? actor.y10 + (nextA.y10 - actor.y10) * alpha : actor.y10;
      const gx = interpX10 / 10;
      const gy = interpY10 / 10;
      const groundPt = gridToIso(gx, gy, camera);
      const sidePad = Math.round(36 * camera.zoom) + 20;
      const botPad = Math.round((actor.is_airborne ? 68 : 46) * camera.zoom) + 28;
      if (
        groundPt.x < -sidePad ||
        groundPt.x > canvas.width + sidePad ||
        groundPt.y < -sidePad ||
        groundPt.y > canvas.height + botPad
      ) {
        continue;
      }
      const depth = actor.is_airborne ? gx + gy + 60 : gx + gy + 0.1;

      depthItems.push({
        depth,
        draw: () => {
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
    const markerPad = Math.round(40 * camera.zoom) + 24;
    for (const u of state.raidMarkers.units) {
      const img = bundle.sprites.get(spriteKeyForUnit(u.kind))?.image;
      const pt = gridToIso(u.pos.x + 0.5, u.pos.y + 0.5, camera);
      if (pt.x < -markerPad || pt.x > canvas.width + markerPad || pt.y < -markerPad || pt.y > canvas.height + markerPad) {
        continue;
      }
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
      if (pt.x < -markerPad || pt.x > canvas.width + markerPad || pt.y < -markerPad || pt.y > canvas.height + markerPad) {
        continue;
      }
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
      if (pt.x < -markerPad || pt.x > canvas.width + markerPad || pt.y < -markerPad || pt.y > canvas.height + markerPad) {
        continue;
      }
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

  if (state.mode === "base" && state.wallChainGhost && state.wallChainGhost.tiles.length > 0) {
    const wallImg = resolveBuildingImage(bundle, "Wall", 1);
    const sw = Math.round(28 * camera.zoom);
    const sh = wallImg && wallImg.width > 0 ? Math.round(sw * (wallImg.height / wallImg.width)) : sw;
    const sortedGhostTiles = [...state.wallChainGhost.tiles].sort(
      (a, b) => a.pos.x + a.pos.y - (b.pos.x + b.pos.y)
    );
    let validCount = 0;
    for (const tileEntry of sortedGhostTiles) {
      const fill = tileEntry.valid ? "rgba(52, 211, 153, 0.36)" : "rgba(220, 38, 38, 0.42)";
      const stroke = tileEntry.valid ? "#34d399" : "#ef4444";
      drawIsoDiamond(ctx, tileEntry.pos.x, tileEntry.pos.y, 1, 1, camera, fill, stroke, 2);
      if (tileEntry.valid) {
        validCount += 1;
        if (wallImg) {
          const center = gridToIso(tileEntry.pos.x + 0.5, tileEntry.pos.y + 0.5, camera);
          ctx.globalAlpha = 0.78;
          ctx.drawImage(wallImg, Math.round(center.x - sw / 2), Math.round(center.y + hh * 0.48 - sh), sw, sh);
          ctx.globalAlpha = 1;
        }
      }
    }
    const endTile = state.wallChainGhost.tiles[state.wallChainGhost.tiles.length - 1];
    if (endTile) {
      const endCenter = gridToIso(endTile.pos.x + 0.5, endTile.pos.y + 0.5, camera);
      const badgeLabel = validCount > 0 ? `x${validCount}` : "BLOCKED";
      const fontSize = Math.max(11, Math.round(11 * camera.zoom));
      ctx.font = `800 ${fontSize}px Alegreya, Georgia, serif`;
      const textW = ctx.measureText(badgeLabel).width;
      const padX = Math.max(7, Math.round(7 * camera.zoom));
      const boxW = Math.round(textW + padX * 2);
      const boxH = Math.max(20, Math.round(19 * camera.zoom));
      const bx = Math.round(endCenter.x - boxW / 2);
      const by = Math.round(endCenter.y - Math.max(24, Math.round(24 * camera.zoom)) - boxH / 2);
      ctx.fillStyle = "rgba(20, 17, 14, 0.92)";
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = validCount > 0 ? "#f7d66b" : "#ef4444";
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.fillStyle = validCount > 0 ? "#fff2c2" : "#fecaca";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeLabel, Math.round(bx + boxW / 2), Math.round(by + boxH / 2) + 1);
    }
  } else if ((state.mode === "base" || state.mode === "layout") && state.placementGhost) {
    const ghost = state.placementGhost;
    const fill = ghost.valid ? "rgba(110, 196, 78, 0.35)" : "rgba(220, 38, 38, 0.4)";
    const stroke = ghost.valid ? "#6ec44e" : "#dc2626";
    drawIsoDiamond(ctx, ghost.pos.x, ghost.pos.y, ghost.footprint.w, ghost.footprint.h, camera, fill, stroke, 2);
    const center = gridToIso(ghost.pos.x + ghost.footprint.w / 2, ghost.pos.y + ghost.footprint.h / 2, camera);
    if (ghost.entityType === "trap" && ghost.trapKind) {
      const img = bundle.sprites.get(spriteKeyForTrap(ghost.trapKind))?.image;
      const sz = Math.round(16 * camera.zoom);
      if (img) {
        ctx.globalAlpha = 0.82;
        ctx.drawImage(img, Math.round(center.x - sz / 2), Math.round(center.y - sz / 2), sz, sz);
        ctx.globalAlpha = 1;
      }
    } else if (ghost.kind) {
      const span = Math.max(ghost.footprint.w, ghost.footprint.h);
      const img = resolveBuildingImage(bundle, ghost.kind, ghost.level);
      const sw = Math.round(span * 28 * camera.zoom);
      const sh = img && img.width > 0 ? Math.round(sw * (img.height / img.width)) : sw;
      if (img) {
        ctx.globalAlpha = 0.78;
        ctx.drawImage(img, Math.round(center.x - sw / 2), Math.round(center.y + hh * span * 0.48 - sh), sw, sh);
        ctx.globalAlpha = 1;
      }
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

  if (state.mode === "base" && state.wallExtendHandles && state.wallExtendHandles.dirs.length > 0 && !state.wallChainGhost) {
    const handles = state.wallExtendHandles;
    const anchorCenter = gridToIso(handles.anchorPos.x + 0.5, handles.anchorPos.y + 0.5, camera);
    const pulseWave = state.reducedMotion ? 0 : 0.5 + 0.5 * Math.sin(state.animTimeMs * 0.007);
    const pulseShift = state.reducedMotion ? 0 : Math.sin(state.animTimeMs * 0.007) * 1.6 * camera.zoom;

    for (let i = 0; i < handles.dirs.length; i += 1) {
      const dir = handles.dirs[i];
      if (!dir) {
        continue;
      }
      const hovered = handles.hoveredDirIdx === i;
      drawIsoDiamond(
        ctx,
        dir.tile.x,
        dir.tile.y,
        1,
        1,
        camera,
        hovered ? "rgba(123, 230, 237, 0.28)" : "rgba(247, 214, 107, 0.14)",
        hovered ? "#7be6ed" : "rgba(247, 214, 107, 0.6)",
        hovered ? 2 : 1.5
      );

      const tileCenter = gridToIso(dir.tile.x + 0.5, dir.tile.y + 0.5, camera);
      const vx = tileCenter.x - anchorCenter.x;
      const vy = tileCenter.y - anchorCenter.y;
      const vLen = Math.hypot(vx, vy) || 1;
      const angle = Math.atan2(vy, vx);
      const nudge = hovered ? 2.2 * camera.zoom : pulseShift * 0.65;
      const cx = tileCenter.x + (vx / vLen) * nudge;
      const cy = tileCenter.y + (vy / vLen) * nudge;

      const badgeR = Math.max(10, Math.round((hovered ? 12 : 10.5) * camera.zoom));
      const glowR = badgeR + Math.max(3, Math.round((hovered ? 6 : 3 + pulseWave * 2.5) * camera.zoom));

      ctx.fillStyle = hovered
        ? "rgba(123, 230, 237, 0.34)"
        : `rgba(247, 214, 107, ${(0.22 + pulseWave * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(cy), glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(20, 17, 14, 0.88)";
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(cy), badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hovered ? "#ffffff" : "#f7d66b";
      ctx.lineWidth = hovered ? 2.2 : 1.8;
      ctx.stroke();

      const sz = badgeR * 0.68;
      ctx.save();
      ctx.translate(Math.round(cx), Math.round(cy));
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.15, -sz * 0.78);
      ctx.lineTo(-sz * 0.15, -sz * 0.34);
      ctx.lineTo(-sz * 0.85, -sz * 0.34);
      ctx.lineTo(-sz * 0.85, sz * 0.34);
      ctx.lineTo(-sz * 0.15, sz * 0.34);
      ctx.lineTo(-sz * 0.15, sz * 0.78);
      ctx.closePath();
      ctx.fillStyle = hovered ? "#e0fcff" : "#f7d66b";
      ctx.fill();
      ctx.strokeStyle = "#1b1713";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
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
      const arcPad = shot.style === 2 ? 48 * camera.zoom : 16 * camera.zoom;
      if (
        Math.max(fx, tx) + 20 < 0 ||
        Math.min(fx, tx) - 20 > canvas.width ||
        Math.max(fy, ty) + 20 < 0 ||
        Math.min(fy, ty) - arcPad > canvas.height
      ) {
        continue;
      }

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
