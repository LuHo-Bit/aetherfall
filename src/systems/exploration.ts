// Fog-of-war tracking for the minimap and World Map.
// One bit per world tile marks ground the player has revealed. The mask is stored in the save as a
// base64 bit field so the map stays black until the player travels there.
import { WORLD_W, WORLD_H, VERDANT_W, OUTER_BIOME_W, LEGACY3_WORLD_W, LEGACY3_WORLD_H, LEGACY7_WORLD_H, SKY_ROWS, clamp } from '../core/types';

const EXPLORED_TILES = WORLD_W * WORLD_H;
const EXPLORED_BYTES = Math.ceil(EXPLORED_TILES / 8);
const EXPLORED_B64_LENGTH = Math.ceil(EXPLORED_BYTES / 3) * 4;
// Tiles lit around the player. A walk leaves a readable trail on the minimap without showing
// the whole biome.
export const REVEAL_RADIUS = 12;

export function createExploredMask(): Uint8Array {
  return new Uint8Array(EXPLORED_BYTES);
}

function mapCellIndex(col: number, row: number): number {
  return row * WORLD_W + col;
}

export function isMapCellRevealed(mask: Uint8Array, col: number, row: number): boolean {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= WORLD_W || row < 0 || row >= WORLD_H) return false;
  const idx = mapCellIndex(col, row);
  return (mask[idx >> 3] & (1 << (idx & 7))) !== 0;
}

// Reveals every tile in a circle around the given map cell. Returns true when at least one new
// tile was revealed so callers can bump their render version.
export function revealCircle(mask: Uint8Array, col: number, row: number, radius = REVEAL_RADIUS): boolean {
  const cx = Math.floor(col);
  const cy = Math.floor(row);
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || radius <= 0) return false;
  const r = Math.ceil(radius);
  const r2 = radius * radius;
  const c0 = Math.max(0, cx - r);
  const c1 = Math.min(WORLD_W - 1, cx + r);
  const r0 = Math.max(0, cy - r);
  const r1 = Math.min(WORLD_H - 1, cy + r);
  let changed = false;
  for (let rr = r0; rr <= r1; rr++) {
    const dy = rr - cy;
    const span = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
    const a = Math.max(c0, cx - span);
    const b = Math.min(c1, cx + span);
    for (let cc = a; cc <= b; cc++) {
      const idx = mapCellIndex(cc, rr);
      const bit = 1 << (idx & 7);
      const byte = idx >> 3;
      if ((mask[byte] & bit) === 0) {
        mask[byte] |= bit;
        changed = true;
      }
    }
  }
  return changed;
}

export interface ExploredBounds {
  c0: number;
  r0: number;
  c1: number;
  r1: number;
}

// Half-open bounds of the revealed tiles inside the map rectangle [c0, c1) x [r0, r1), or null
// when nothing there is revealed. Map labels use this to sit only over explored ground.
export function exploredBoundsInRect(mask: Uint8Array, c0: number, r0: number, c1: number, r1: number): ExploredBounds | null {
  const x0 = clamp(Math.floor(c0), 0, WORLD_W);
  const x1 = clamp(Math.ceil(c1), 0, WORLD_W);
  const y0 = clamp(Math.floor(r0), 0, WORLD_H);
  const y1 = clamp(Math.ceil(r1), 0, WORLD_H);
  if (x1 <= x0 || y1 <= y0) return null;
  let minC = x1, maxC = x0, minR = y1, maxR = y0;
  let found = false;
  for (let row = y0; row < y1; row++) {
    for (let col = x0; col < x1; col++) {
      const idx = mapCellIndex(col, row);
      if ((mask[idx >> 3] & (1 << (idx & 7))) === 0) continue;
      found = true;
      if (col < minC) minC = col;
      if (col + 1 > maxC) maxC = col + 1;
      if (row < minR) minR = row;
      if (row + 1 > maxR) maxR = row + 1;
    }
  }
  return found ? { c0: minC, r0: minR, c1: maxC, r1: maxR } : null;
}

export function encodeExplored(mask: Uint8Array): string {
  let binary = '';
  const size = Math.min(mask.length, EXPLORED_BYTES);
  for (let i = 0; i < size; i++) binary += String.fromCharCode(mask[i]);
  return typeof btoa === 'function' ? btoa(binary) : '';
}

export function decodeExplored(raw: unknown): Uint8Array | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  try {
    const binary = typeof atob === 'function' ? atob(raw) : '';
    if (binary.length !== EXPLORED_BYTES) return null;
    const mask = new Uint8Array(EXPLORED_BYTES);
    for (let i = 0; i < EXPLORED_BYTES; i++) mask[i] = binary.charCodeAt(i) & 0xff;
    return mask;
  } catch {
    return null;
  }
}

// Keeps a valid exploration string; older saves without one return an empty string so the game can
// seed the starting area.
export function sanitizeExplored(raw: unknown): string {
  const mask = decodeExplored(raw);
  if (!mask) return '';
  return typeof raw === 'string' && raw.length === EXPLORED_B64_LENGTH ? raw : encodeExplored(mask);
}

// Maps an old 512-wide world column to the current world. The 112-column home region keeps its
// columns; each old 100-column outer biome stretches ten times into its new 1000-column biome.
export function migrateCol512(col: number): number {
  if (col < 112) return col;
  const b = Math.min(3, Math.floor((col - 112) / 100));
  const off = (col - 112) - b * 100;
  return VERDANT_W + b * OUTER_BIOME_W + off * 10;
}

// Lifts the explored mask of an older 128-row save (version 7) onto the taller world: the ground moved
// down by SKY_ROWS rows, so every revealed tile moves down with it.
export function migrateExploredSky(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  try {
    const binary = typeof atob === 'function' ? atob(raw) : '';
    if (binary.length !== Math.ceil(WORLD_W * LEGACY7_WORLD_H / 8)) return '';
    const out = createExploredMask();
    for (let row = 0; row < LEGACY7_WORLD_H; row++) {
      const nr = row + SKY_ROWS;
      if (nr >= WORLD_H) continue;
      for (let col = 0; col < WORLD_W; col++) {
        const oi = row * WORLD_W + col;
        if ((binary.charCodeAt(oi >> 3) & (1 << (oi & 7))) === 0) continue;
        const ni = nr * WORLD_W + col;
        out[ni >> 3] |= 1 << (ni & 7);
      }
    }
    return encodeExplored(out);
  } catch {
    return '';
  }
}

// Stretches the explored mask of a 512 x 128 save (version 3 or 4) onto the current world.
export function migrateExplored512(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  try {
    const binary = typeof atob === 'function' ? atob(raw) : '';
    const oldTiles = LEGACY3_WORLD_W * LEGACY3_WORLD_H;
    const oldBytes = Math.ceil(oldTiles / 8);
    if (binary.length !== oldBytes) return '';
    const out = createExploredMask();
    for (let row = 0; row < LEGACY3_WORLD_H; row++) {
      for (let col = 0; col < LEGACY3_WORLD_W; col++) {
        const oi = row * LEGACY3_WORLD_W + col;
        if ((binary.charCodeAt(oi >> 3) & (1 << (oi & 7))) === 0) continue;
        const nc = migrateCol512(col);
        if (nc < 0 || nc >= WORLD_W) continue;
        const ni = row * WORLD_W + nc;
        out[ni >> 3] |= 1 << (ni & 7);
      }
    }
    return encodeExplored(out);
  } catch {
    return '';
  }
}
