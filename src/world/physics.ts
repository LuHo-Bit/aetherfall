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

// Axis-separated AABB movement against the tile grid, with optional one-way platforms.
// Returns true when horizontal movement was blocked.
export function stepBody(world: World, b: Body, dt: number, opts: StepOptions = {}): boolean {
  const eps = 0.0001;
  let hitWall = false;

  // Horizontal
  b.x += b.vx * dt;
  if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) {
    if (b.vx > 0) {
      b.x = Math.floor(b.x + b.hw - eps) - b.hw - eps;
    } else if (b.vx < 0) {
      b.x = Math.floor(b.x - b.hw + eps) + 1 + b.hw + eps;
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
      const c0 = Math.floor(b.x - b.hw + eps);
      const c1 = Math.floor(b.x + b.hw - eps);
      const r0 = yToRow(oldY - eps);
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
    }
  } else if (world.solidRect(b.x - b.hw, b.y, b.hw * 2, b.h)) {
    const row = yToRow(b.y + b.h - eps);
    const bottom = rowTopY(row) - 1;
    b.y = bottom - b.h - eps;
    b.vy = 0;
  }

  return hitWall;
}
