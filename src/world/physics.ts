import type { World } from './world';
import { clamp, rowTopY, yToRow } from '../core/types';

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hw: number;
  h: number;
  grounded: boolean;
  onPlatform: boolean;
}

export interface StepOptions {
  usePlatforms?: boolean;
  dropTimer?: number;
  minX?: number;
  maxX?: number;
}

const EPS = 0.0001;
// Longest distance the body may move per collision pass. A dash or a 50 ms frame moves more than one
// tile, so long moves are split into sub-steps: without them the body can skip a thin floor or end
// up buried inside a wall.
const MAX_STEP = 0.2;
const MAX_SUBSTEPS = 16;

// Axis-separated AABB movement against the tile grid, with optional one-way platforms.
// Returns true when horizontal movement was blocked.
export function stepBody(world: World, b: Body, dt: number, opts: StepOptions = {}): boolean {
  const dx = b.vx * dt;
  const dy = b.vy * dt;
  const steps = clamp(Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / MAX_STEP), 1, MAX_SUBSTEPS);
  const sdt = dt / steps;
  let hitWall = false;
  for (let i = 0; i < steps; i++) {
    if (stepOnce(world, b, sdt, opts)) hitWall = true;
  }
  // Safety net: a body that already overlaps solid tiles (a block appeared in it, or a clamp pushed
  // it in) eases out to the nearest free spot instead of staying stuck.
  if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) unstick(world, b);
  return hitWall;
}

function stepOnce(world: World, b: Body, dt: number, opts: StepOptions): boolean {
  let hitWall = false;

  // Horizontal
  b.x += b.vx * dt;
  if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) {
    if (b.vx > 0) {
      b.x = Math.floor(b.x + b.hw - EPS) - b.hw - EPS;
    } else if (b.vx < 0) {
      b.x = Math.floor(b.x - b.hw + EPS) + 1 + b.hw + EPS;
    }
    b.vx = 0;
    hitWall = true;
  }
  if (opts.minX !== undefined && opts.maxX !== undefined) {
    const lo = opts.minX + b.hw;
    const hi = opts.maxX - b.hw;
    const nx = clamp(b.x, lo, hi);
    if (nx !== b.x) { b.x = nx; hitWall = true; }
  }

  // Vertical
  const oldY = b.y;
  b.y += b.vy * dt;
  b.grounded = false;
  b.onPlatform = false;

  if (b.vy <= 0) {
    let landY: number | null = null;
    let landedPlatform = false;

    if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) {
      const row = yToRow(b.y + 0.001);
      const top = rowTopY(row);
      if (oldY >= top - 0.08) {
        landY = top;
      } else {
        // Fallback for deep overlaps: scan upward for the floor.
        for (let r = yToRow(oldY - 0.01); r < 60; r++) {
          if (world.isSolid(Math.floor(b.x), r)) { landY = rowTopY(r); break; }
        }
      }
    }

    if (opts.usePlatforms && (opts.dropTimer ?? 0) <= 0) {
      const c0 = Math.floor(b.x - b.hw + EPS);
      const c1 = Math.floor(b.x + b.hw - EPS);
      const r0 = yToRow(oldY - EPS);
      const r1 = yToRow(b.y);
      for (let c = c0; c <= c1; c++) {
        for (let r = r0; r <= r1; r++) {
          if (!world.isPlatform(c, r)) continue;
          const top = rowTopY(r);
          if (oldY >= top - 0.02 && b.y <= top + 0.0001) {
            if (landY === null || top > landY) {
              landY = top;
              landedPlatform = true;
            }
          }
        }
      }
    }

    if (landY !== null) {
      b.y = landY;
      b.vy = 0;
      b.grounded = true;
      b.onPlatform = landedPlatform;
    } else if (b.vy === 0) {
      // Resting contact: a landing in an earlier sub-step already stopped the fall, so the body no
      // longer overlaps the floor. Probe just under the feet so grounded and onPlatform stay set for
      // the rest of the frame (keeps the landing sound and dust, and stops one-frame flicker).
      const probe = 0.02;
      if (world.solidRect(b.x - b.hw + EPS, b.y - probe, b.hw * 2 - EPS * 2, probe)) {
        b.grounded = true;
      } else if (opts.usePlatforms && (opts.dropTimer ?? 0) <= 0) {
        const c0 = Math.floor(b.x - b.hw + EPS);
        const c1 = Math.floor(b.x + b.hw - EPS);
        const r = yToRow(b.y - probe * 0.5);
        for (let c = c0; c <= c1; c++) {
          if (world.isPlatform(c, r)) { b.grounded = true; b.onPlatform = true; break; }
        }
      }
    }
  } else if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) {
    const row = yToRow(b.y + b.h - EPS);
    const bottom = rowTopY(row) - 1;
    b.y = bottom - b.h - EPS;
    b.vy = 0;
  }

  return hitWall;
}

// Eases a body that already overlaps solid tiles out to the nearest free spot. It measures the move
// needed up, down, left and right and takes the shortest: ground overlaps lift the body onto the
// surface, ceiling overlaps drop it, and wall overlaps push it out through the nearest face.
function unstick(world: World, b: Body): void {
  const STEP = 0.05;
  const MAX = 120; // up to 6 tiles
  const free = (x: number, y: number): boolean => !world.solidRect(x - b.hw, y, b.hw * 2, b.h);
  let up = Infinity, down = Infinity, left = Infinity, right = Infinity;
  for (let d = STEP; d <= MAX; d += STEP) {
    if (up === Infinity && free(b.x, b.y + d)) up = d;
    if (down === Infinity && free(b.x, b.y - d)) down = d;
    if (left === Infinity && free(b.x - d, b.y)) left = d;
    if (right === Infinity && free(b.x + d, b.y)) right = d;
    if (up !== Infinity && down !== Infinity && left !== Infinity && right !== Infinity) break;
  }
  const best = Math.min(up, down, left, right);
  if (!Number.isFinite(best)) return;
  if (best === up) { b.y += up; b.vy = Math.min(b.vy, 0); }
  else if (best === left) { b.x -= left; b.vx = 0; }
  else if (best === right) { b.x += right; b.vx = 0; }
  else { b.y -= down; if (b.vy > 0) b.vy = 0; }
}
