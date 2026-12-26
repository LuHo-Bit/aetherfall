// Seeded world layout: turns a world seed into terrain heights, sky islands, biome landmarks,
// stars, trees and gear nodes. Every seed (including the classic seed) grows its own layout across
// the wide world: a 2240-column Verdant Expanse and four 1700-column outer biomes.
import {
  WORLD_W, VERDANT_W, OUTER_BIOME_W, OCEAN_W, VERDANT_X0, HOME_X0, HOME_SHIFT,
  CAMP_SURFACE_ROW, DESERT_ARENA_COL0, DESERT_ARENA_COL1, DESERT_ARENA_ROW, SKY_ROWS, SEA_BED_ROW, clamp,
} from '../core/types';
import {
  BIOMES, FIXED_BIOME_ORDER, applyBiomeLayout, type BiomeDef, type BiomeId, type OuterBiomeId,
  type SkyGateDef, type SkyIsland,
} from './biomes';
import { mulberry32 } from './noise';

export const DEFAULT_MAP_SEED = 20261222;
export const MAX_MAP_SEED = 2_147_483_647;

// Columns are offsets from the biome's first column (c0).
export interface BiomeOffsets {
  pillarOffsets: number[];
  pondRanges: [number, number][];
  rockOffsets: number[];
  shroomOffsets: number[];
  crystalOffsets: number[];
  spawnCols: number[];
  glowherbCols: number[];
  embercapCols: number[];
}

export interface SkyVaultSpot {
  biome: 'desert' | 'snow';
  col: number;
  row: number;
}

export interface MapLayout {
  seed: number;
  isDefault: boolean;
  // Biome of each outer slot, far left to far right. Fixed for legacy saves, shuffled per seed otherwise.
  biomeOrder: OuterBiomeId[];
  surfaceRows: number[];
  skyIslands: SkyIsland[];
  skyGates: SkyGateDef[];
  biomes: Record<BiomeId, BiomeOffsets>;
  wildHerbCols: number[];
  wildCapCols: number[];
  wildTreeCols: number[];
  wildGearDefs: [number, number][];
  starCols: number[];
  skyVaults: SkyVaultSpot[];
  // Two phase offsets used by the cavern lake surface.
  phases: number[];
}

const OFFSET_LO = 4;
const OFFSET_HI = OUTER_BIOME_W - 5;
// The shaft's top ledge (row 25) sits two rows below this lip, so the cave mouth always stays climbable.
const CAVE_MOUTH_ROW = 23 + SKY_ROWS;
// Glass spires that can rise on the desert surface when the Glassification is active.
export const PRISM_SURFACE_OFFSETS = [16, 120, 240, 500, 600, 680, 1200, 1400, 1520, 1600, 1680];
// World columns: the home camp and its surroundings moved to the middle of the Verdant Expanse.
// Initial creatures stay outside the safe zone around the sanctuary (72 tiles from the camp), so
// the player starts in peace and the wilds begin further out.
export const VERDANT_BLOOM_SPAWN_COLS = [82, 94, 106, 120].map((c) => HOME_X0 + c);
export const VERDANT_INITIAL_SPAWNS: {
  kind: 'mossling' | 'bloomling' | 'thornspitter' | 'wisp' | 'brambleback';
  cols: number[];
}[] = [
  { kind: 'mossling', cols: [84, 98, 112, 126, 140].map((c) => HOME_X0 + c) },
  { kind: 'thornspitter', cols: [90, 130].map((c) => HOME_X0 + c) },
  { kind: 'wisp', cols: [104, 146].map((c) => HOME_X0 + c) },
  { kind: 'brambleback', cols: [118].map((c) => HOME_X0 + c) },
  { kind: 'bloomling', cols: VERDANT_BLOOM_SPAWN_COLS },
];

// Number of free (non-gate) sky islands per biome.
const FREE_SKY_ISLANDS: Record<BiomeId, number> = { verdant: 10, desert: 18, snow: 18, mire: 18, astral: 18, ocean: 0 };

export function hashSeedText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = (h >>> 0) & MAX_MAP_SEED;
  return seed === DEFAULT_MAP_SEED ? seed + 1 : seed;
}

// Accepts digits as a plain number; any other text (or an out-of-range number) becomes a stable hash.
export function parseSeedInput(raw: string | null | undefined): number | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  if (/^\d{1,10}$/.test(text)) {
    const n = Number(text);
    if (n <= MAX_MAP_SEED) return n;
  }
  return hashSeedText(text);
}

export function randomSeed(): number {
  const cryptoApi = globalThis.crypto;
  let seed: number;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoApi.getRandomValues(buf);
    seed = buf[0] & MAX_MAP_SEED;
  } else {
    seed = Math.floor(Math.random() * (MAX_MAP_SEED + 1));
  }
  return seed === DEFAULT_MAP_SEED ? (seed + 1) & MAX_MAP_SEED : seed;
}

function emptyOffsets(): BiomeOffsets {
  return {
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  };
}

// ---------- Small deterministic pickers ----------

function range(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let v = lo; v <= hi; v++) out.push(v);
  return out;
}

function addRange(set: Set<number>, lo: number, hi: number): void {
  for (let v = lo; v <= hi; v++) set.add(v);
}

function union(...sets: Set<number>[]): Set<number> {
  const out = new Set<number>();
  for (const s of sets) for (const v of s) out.add(v);
  return out;
}

function shuffled<T>(rng: () => number, list: T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function randInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function pickSpaced(
  rng: () => number, count: number, lo: number, hi: number, avoid: Set<number>, gap = 1,
): number[] {
  const picked: number[] = [];
  if (count <= 0) return picked;
  const pickedSet = new Set<number>();
  for (const c of shuffled(rng, range(lo, hi))) {
    if (picked.length >= count) break;
    if (avoid.has(c)) continue;
    let ok = true;
    for (let d = 1; d < gap; d++) {
      if (pickedSet.has(c - d) || pickedSet.has(c + d)) { ok = false; break; }
    }
    if (ok) { picked.push(c); pickedSet.add(c); }
  }
  return picked.sort((a, b) => a - b);
}

// Picks a group of two-column pillars; `gap` is the minimum distance between their first columns.
function pickPairs(
  rng: () => number, count: number, lo: number, hi: number, avoid: Set<number>, gap = 3,
): number[] {
  const starts = range(lo, hi - 1).filter((c) => !avoid.has(c) && !avoid.has(c + 1));
  const picked: number[] = [];
  for (const c of shuffled(rng, starts)) {
    if (picked.length >= count) break;
    if (picked.some((p) => Math.abs(p - c) < gap)) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a - b);
}

function pickRocks(
  rng: () => number, count: number, lo: number, hi: number, avoid: Set<number>, gap = 6,
): number[] {
  const starts: number[] = [];
  for (let c = lo; c <= hi; c++) {
    const width = 4 + (c % 3);
    if (c + width - 1 > OFFSET_HI) continue;
    let ok = true;
    for (let x = c; x < c + width; x++) {
      if (avoid.has(x)) { ok = false; break; }
    }
    if (ok) starts.push(c);
  }
  const picked: number[] = [];
  for (const c of shuffled(rng, starts)) {
    if (picked.length >= count) break;
    if (picked.some((p) => Math.abs(p - c) < gap)) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a - b);
}

function pickSpawns(
  rng: () => number, count: number, lo: number, hi: number,
  hard: Set<number>, decor: Set<number>, gap = 2,
): number[] {
  const clean = pickSpaced(rng, count, lo, hi, union(hard, decor), gap);
  if (clean.length >= count) return clean;
  const extra = pickSpaced(rng, count - clean.length, lo, hi, union(hard, new Set(clean)), 1);
  return [...clean, ...extra].sort((a, b) => a - b);
}

function pickStars(
  rng: () => number, count: number, lo: number, hi: number, hard: Set<number>, extraAvoid: Set<number>,
): number[] {
  for (const gap of [18, 10, 4, 1]) {
    const picked = pickSpaced(rng, count, lo, hi, union(hard, extraAvoid), gap);
    if (picked.length >= count) return picked;
  }
  return pickSpaced(rng, count, lo, hi, union(hard, extraAvoid), 1);
}

// ---------- Outer-biome landmarks ----------

interface BiomePlan {
  offsets: BiomeOffsets;
  hard: Set<number>;     // solid columns, water and the gate terrace: nothing else goes here
  decor: Set<number>;    // surface props and gather nodes: spawns and stars prefer to avoid them
  overhead: Set<number>; // floating rock footprints (Astral Scar): decor and stars avoid them
}

function placePonds(rng: () => number, avoid: Set<number>, count: number): [number, number][] {
  const blocked = new Set<number>(avoid);
  addRange(blocked, 0, 7);
  addRange(blocked, OFFSET_HI - 3, OFFSET_HI + 10);
  const out: [number, number][] = [];
  for (let tries = 0; tries < 4000 && out.length < count; tries++) {
    const width = randInt(rng, 4, 6);
    const start = randInt(rng, 5, OFFSET_HI - width);
    let ok = true;
    for (let c = start - 2; c <= start + width + 1; c++) {
      if (blocked.has(c)) { ok = false; break; }
    }
    if (!ok) continue;
    out.push([start, start + width - 1]);
    addRange(blocked, start - 3, start + width + 2);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

function planBiome(rng: () => number, b: BiomeDef): BiomePlan {
  const hard = new Set<number>();
  addRange(hard, 0, OFFSET_LO - 1);
  addRange(hard, OFFSET_HI + 1, OUTER_BIOME_W + 10);
  const gateOff = b.gateCol - b.c0;
  addRange(hard, gateOff - 3, gateOff + 3);
  const offsets = emptyOffsets();
  const decor = new Set<number>();
  const overhead = new Set<number>();

  const pickDecor = (count: number, gap: number, base: Set<number> = hard): number[] => {
    const picked = pickSpaced(rng, count, OFFSET_LO, OFFSET_HI, union(base, decor), gap);
    for (const c of picked) decor.add(c);
    return picked;
  };

  if (b.id === 'desert') {
    // The Sunken Court, its frame pillars and the Glassification spire columns stay clear;
    // paired dune pillars dot the remaining dunes.
    const courtLo = DESERT_ARENA_COL0 - b.c0;
    const courtHi = DESERT_ARENA_COL1 - b.c0;
    addRange(hard, courtLo - 8, courtHi + 8);
    for (const off of PRISM_SURFACE_OFFSETS) hard.add(off);
    const dune = pickPairs(rng, 68, OFFSET_LO, OFFSET_HI - 1, hard, 3);
    for (const c of dune) { hard.add(c); hard.add(c + 1); }
    offsets.pillarOffsets = [...dune, courtLo - 2, courtHi + 2].filter((c) => c > OFFSET_LO && c < OFFSET_HI).sort((x, y) => x - y);
    offsets.crystalOffsets = pickDecor(48, 6);
    offsets.glowherbCols = pickDecor(28, 3);
    offsets.embercapCols = pickDecor(28, 3);
    offsets.spawnCols = pickSpawns(rng, 68, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'snow') {
    offsets.pillarOffsets = pickSpaced(rng, 68, OFFSET_LO, OFFSET_HI, hard, 5);
    for (const c of offsets.pillarOffsets) hard.add(c);
    offsets.crystalOffsets = pickDecor(48, 6);
    offsets.glowherbCols = pickDecor(28, 3);
    offsets.embercapCols = pickDecor(28, 3);
    offsets.spawnCols = pickSpawns(rng, 68, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'mire') {
    offsets.pondRanges = placePonds(rng, hard, 32);
    for (const [a, z] of offsets.pondRanges) addRange(hard, a - 1, z + 1);
    offsets.shroomOffsets = pickDecor(112, 5);
    offsets.crystalOffsets = pickDecor(48, 6);
    offsets.glowherbCols = pickDecor(28, 3);
    offsets.embercapCols = pickDecor(28, 3);
    offsets.spawnCols = pickSpawns(rng, 68, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else {
    // Astral Scar: floating rocks sit seven rows above the ground.
    offsets.rockOffsets = pickRocks(rng, 84, OFFSET_LO, OFFSET_HI, hard, 8);
    for (const c of offsets.rockOffsets) addRange(overhead, c, c + 3 + (c % 3));
    const decorBase = union(hard, overhead);
    offsets.crystalOffsets = pickDecor(48, 6, decorBase);
    offsets.glowherbCols = pickDecor(28, 3, decorBase);
    offsets.embercapCols = pickDecor(28, 3, decorBase);
    offsets.spawnCols = pickSpawns(rng, 68, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  }

  return { offsets, hard, decor, overhead };
}

// ---------- Verdant wilds ----------

interface VerdantPlan {
  herbs: number[];
  caps: number[];
  treeCols: number[];
  gearDefs: [number, number][];
  stars: number[];
}

// Picks wild Verdant columns in Verdant-local coordinates, then returns world columns.
// No gear node or Fallen Star lies this close to the sanctuary: the first boss materials wait out in the wilds.
const SANCTUARY_CLEAR_COLS = 300;
function pickVerdant(rng: () => number): VerdantPlan {
  const wildLo = 30;
  const wildHi = VERDANT_W - 12;
  // The old home columns (0-29) sit at HOME_SHIFT now: the sanctuary camp, Old Brine's fishing pond
  // (cols -24..-18), the cave mouth (old cols 34-41) and the fixed crystal clusters (old cols 43, 47, 58)
  // stay clear of trees, herbs, caps and stars.
  const homeZone = new Set(range(HOME_SHIFT - 38, HOME_SHIFT + 76));
  // First boss materials (gears and stars) keep their distance from the spawn column (verdant-local 12).
  const bossClear = new Set(range(HOME_SHIFT + 12 - SANCTUARY_CLEAR_COLS, HOME_SHIFT + 12 + SANCTUARY_CLEAR_COLS));
  const cave = new Set(range(HOME_SHIFT + 34, HOME_SHIFT + 41));
  const fixedDecor = new Set([HOME_SHIFT + 43, HOME_SHIFT + 47, HOME_SHIFT + 58]);
  const gatherAvoid = union(homeZone, cave, fixedDecor);
  const herbs = pickSpaced(rng, 140, wildLo, wildHi, gatherAvoid, 5);
  const afterHerbs = union(gatherAvoid, new Set(herbs));
  let caps = pickSpaced(rng, 140, wildLo, wildHi, afterHerbs, 5);
  if (caps.length < 140) {
    caps = [...caps, ...pickSpaced(rng, 140 - caps.length, wildLo, wildHi, union(afterHerbs, new Set(caps)), 2)].sort((a, b) => a - b);
  }
  const gathers = union(afterHerbs, new Set(caps));

  const gearAvoid = union(gathers, bossClear);
  let gearCols = pickSpaced(rng, 84, wildLo, wildHi, gearAvoid, 8);
  if (gearCols.length < 84) {
    gearCols = [...gearCols, ...pickSpaced(rng, 84 - gearCols.length, wildLo, wildHi, union(gearAvoid, new Set(gearCols)), 3)].sort((a, b) => a - b);
  }
  const gearDefs = gearCols.map((col) => [VERDANT_X0 + col, randInt(rng, 1, 2)] as [number, number]);

  // Fallen Stars along the Verdant surface: twenty per seed.
  const stars = pickStars(rng, 20, 42, wildHi, union(gathers, bossClear), new Set());
  const starSet = new Set(stars);

  const pickTrees = (count: number, lo: number, hi: number, avoid: Set<number>, gap: number): number[] => {
    let picked = pickSpaced(rng, count, lo, hi, avoid, gap);
    for (const g of [Math.max(2, gap - 1), 2, 1]) {
      if (picked.length >= count) continue;
      picked = [...picked, ...pickSpaced(rng, count - picked.length, lo, hi, union(avoid, new Set(picked)), g)];
    }
    return picked.sort((a, b) => a - b);
  };

  // Trees stay off the fixed crystal clusters and off every column that spawns an initial creature,
  // so no starting wisp, spitter or brawler is buried in a trunk or canopy.
  const spawnClear = new Set<number>();
  for (const group of VERDANT_INITIAL_SPAWNS) for (const col of group.cols) spawnClear.add(col - VERDANT_X0);
  const treeAvoid = union(gathers, starSet, spawnClear);
  const west = pickTrees(2, HOME_SHIFT + 2, HOME_SHIFT + 6, new Set(), 3);
  const east = pickTrees(2, HOME_SHIFT + 25, HOME_SHIFT + 29, new Set(), 2);
  const wild = pickTrees(220, 30, wildHi, treeAvoid, 5);
  const treeCols = [...west, ...east, ...wild].map((c) => VERDANT_X0 + c).sort((a, b) => a - b);

  return {
    herbs: herbs.map((c) => VERDANT_X0 + c),
    caps: caps.map((c) => VERDANT_X0 + c),
    treeCols,
    gearDefs,
    stars: stars.map((c) => VERDANT_X0 + c),
  };
}

// ---------- Surface heights ----------

function generateSurfaceRows(rng: () => number, mirePonds: [number, number][]): number[] {
  const rows = new Array<number>(WORLD_W).fill(CAMP_SURFACE_ROW);
  const lo = new Array<number>(WORLD_W).fill(17 + SKY_ROWS);
  const hi = new Array<number>(WORLD_W).fill(27 + SKY_ROWS);
  const fixed = new Array<boolean>(WORLD_W).fill(false);
  const setFixed = (a: number, z: number, row: number): void => {
    for (let c = Math.max(0, a); c <= Math.min(WORLD_W - 1, z); c++) {
      rows[c] = row;
      fixed[c] = true;
    }
  };
  const rr = (a: number, z: number): number => a + (z - a) * rng();

  // Ocean ends: flat sea beds below the waterline.
  setFixed(0, OCEAN_W - 1, SEA_BED_ROW);
  setFixed(WORLD_W - OCEAN_W, WORLD_W - 1, SEA_BED_ROW);

  // Verdant Expanse: flat sanctuary around the middle of the world; rolling wilds kept clear of the
  // cave mouth (old home cols 35-40).
  setFixed(VERDANT_X0, HOME_X0 + 29, CAMP_SURFACE_ROW);
  const vp1 = rng() * Math.PI * 2;
  const vp2 = rng() * Math.PI * 2;
  const vp3 = rng() * Math.PI * 2;
  const vp4 = rng() * Math.PI * 2;
  const vBase = rr(21.0, 23.2) + SKY_ROWS;
  for (let lc = 30; lc < VERDANT_W; lc++) { const c = VERDANT_X0 + lc; lo[c] = 17 + SKY_ROWS; hi[c] = 26 + SKY_ROWS; }
  for (let lc = 30; lc < VERDANT_W; lc++) {
    const c = VERDANT_X0 + lc;
    // The flat sanctuary camp (around HOME_SHIFT) keeps its fixed height.
    if (fixed[c]) continue;
    const raw = vBase
      + 1.3 * Math.sin((lc - 30) * 0.26 + vp1)
      + 0.9 * Math.sin(lc * 0.12 + vp2)
      + 2.1 * Math.sin(lc * 0.031 + vp3)
      + 1.2 * Math.sin(lc * 0.011 + vp4);
    rows[c] = clamp(Math.round(raw), lo[c], hi[c]);
  }
  // The home cave rooms sit under old cols 35-68; keep the cave-mouth lip flat and climbable.
  setFixed(HOME_X0 + 35, HOME_X0 + 40, CAVE_MOUTH_ROW);

  // Outer biomes: seeded rolling hills with wide, seed-dependent swells inside each biome's height band.
  for (const b of BIOMES) {
    if (b.id === 'verdant') continue;
    const pa = rng() * Math.PI * 2;
    const pb = rng() * Math.PI * 2;
    const pc = rng() * Math.PI * 2;
    const pd = rng() * Math.PI * 2;
    let base: number, a1: number, a2: number, a3: number, f1: number, f2: number, f3: number, swell: number;
    if (b.id === 'desert') {
      base = rr(21.4, 23.0) + SKY_ROWS; a1 = rr(1.8, 3.2); a2 = rr(1.0, 2.2); a3 = rr(0.6, 1.4);
      f1 = rr(0.012, 0.022); f2 = rr(0.045, 0.08); f3 = rr(0.11, 0.18); swell = rr(1.2, 2.6);
      addRangeLoTerrace(lo, hi, b.c0, b.c1, 18 + SKY_ROWS, 26 + SKY_ROWS);
    } else if (b.id === 'snow') {
      base = rr(19.4, 21.4) + SKY_ROWS; a1 = rr(2.2, 3.8); a2 = rr(1.2, 2.4); a3 = rr(0.6, 1.2);
      f1 = rr(0.011, 0.02); f2 = rr(0.04, 0.07); f3 = rr(0.09, 0.15); swell = rr(1.4, 3.0);
      addRangeLoTerrace(lo, hi, b.c0, b.c1, 15 + SKY_ROWS, 25 + SKY_ROWS);
    } else if (b.id === 'mire') {
      base = rr(23.4, 25.0) + SKY_ROWS; a1 = rr(1.2, 2.4); a2 = rr(0.8, 1.6); a3 = rr(0.3, 0.7);
      f1 = rr(0.012, 0.022); f2 = rr(0.045, 0.08); f3 = rr(0.11, 0.18); swell = rr(0.8, 1.8);
      addRangeLoTerrace(lo, hi, b.c0, b.c1, 20 + SKY_ROWS, 27 + SKY_ROWS);
    } else {
      base = rr(20.4, 22.4) + SKY_ROWS; a1 = rr(1.8, 3.4); a2 = rr(1.0, 2.0); a3 = rr(0.5, 1.0);
      f1 = rr(0.012, 0.022); f2 = rr(0.045, 0.08); f3 = rr(0.11, 0.18); swell = rr(1.2, 2.8);
      addRangeLoTerrace(lo, hi, b.c0, b.c1, 16 + SKY_ROWS, 26 + SKY_ROWS);
    }
    for (let off = 0; off < OUTER_BIOME_W; off++) {
      const c = b.c0 + off;
      const raw = base
        + a1 * Math.sin(off * f1 + pa)
        + a2 * Math.sin(off * f2 + pb)
        + a3 * Math.sin(off * f3 + pc)
        + swell * Math.sin(off * 0.006 + pd);
      rows[c] = clamp(Math.round(raw), lo[c], hi[c]);
    }
  }

  // A flat terrace under each Sky Gate and a flat Sunken Court floor, with ramps made by relaxation.
  for (const b of BIOMES) {
    const gc = b.gateCol;
    setFixed(gc - 2, gc + 2, clamp(rows[gc], lo[gc], hi[gc]));
  }
  setFixed(DESERT_ARENA_COL0, DESERT_ARENA_COL1, DESERT_ARENA_ROW);

  // Flatten each Mire pond to the average height of its bed.
  const mire = BIOMES.find((b) => b.id === 'mire');
  if (mire) {
    for (const [a, z] of mirePonds) {
      const cs = mire.c0 + a;
      const ce = mire.c0 + z;
      let sum = 0;
      for (let c = cs; c <= ce; c++) sum += rows[c];
      setFixed(cs, ce, clamp(Math.round(sum / (ce - cs + 1)), 20 + SKY_ROWS, 27 + SKY_ROWS));
    }
  }

  // Relax the free columns so every step is at most one row and walking never hits a wall.
  // Forward and backward sweeps spread each fixed terrace out into a ramp without oscillating.
  for (let pass = 0; pass < 400; pass++) {
    let changed = false;
    for (let c = 1; c < WORLD_W; c++) {
      if (fixed[c]) continue;
      const low = Math.max(lo[c], rows[c - 1] - 1);
      const high = Math.min(hi[c], rows[c - 1] + 1);
      const v = low <= high ? clamp(rows[c], low, high) : clamp(rows[c - 1], lo[c], hi[c]);
      if (v !== rows[c]) { rows[c] = v; changed = true; }
    }
    for (let c = WORLD_W - 2; c >= 0; c--) {
      if (fixed[c]) continue;
      const low = Math.max(lo[c], rows[c + 1] - 1);
      const high = Math.min(hi[c], rows[c + 1] + 1);
      const v = low <= high ? clamp(rows[c], low, high) : clamp(rows[c + 1], lo[c], hi[c]);
      if (v !== rows[c]) { rows[c] = v; changed = true; }
    }
    if (!changed) break;
  }
  return rows;
}

function addRangeLoTerrace(lo: number[], hi: number[], c0: number, c1: number, low: number, high: number): void {
  for (let c = c0; c <= c1; c++) { lo[c] = low; hi[c] = high; }
}

// ---------- Zenith sky islands ----------

function buildRandomSky(rng: () => number): {
  islands: SkyIsland[]; gates: SkyGateDef[]; vaults: SkyVaultSpot[];
} {
  const islands: SkyIsland[] = [];
  const vaults: SkyVaultSpot[] = [];
  for (const b of BIOMES) {
    const width = b.c1 - b.c0 + 1;
    // The gate island sits above its Sky Gate; the free islands scatter across the whole biome.
    const gate: SkyIsland = {
      biome: b.id, center: b.gateCol, col0: b.gateCol - 6, col1: b.gateCol + 6, topRow: b.skyTopRow, gate: true,
    };
    const gateAvoid = new Set<number>();
    addRange(gateAvoid, b.gateCol - b.c0 - 17, b.gateCol - b.c0 + 17);
    const offs = pickSpaced(rng, FREE_SKY_ISLANDS[b.id], 22, width - 23, gateAvoid, 17);
    const free: SkyIsland[] = offs.map((off) => {
      const center = b.c0 + off;
      return { biome: b.id, center, col0: center - 6, col1: center + 6, topRow: randInt(rng, 4, 9), gate: false };
    });
    free.sort((x, y) => x.center - y.center);
    const list = [gate, ...free];
    islands.push(...list);
    if ((b.id === 'desert' || b.id === 'snow') && free.length > 0) {
      const isl = free[Math.floor(rng() * free.length)];
      vaults.push({ biome: b.id, col: isl.center, row: isl.topRow - 1 });
    }
  }
  const gates: SkyGateDef[] = BIOMES.map((b) => ({
    biome: b.id, col: b.gateCol, landingCol: b.gateCol, landingRow: b.skyTopRow,
  }));
  return { islands, gates, vaults };
}

// ---------- Entry point ----------

// The seed picks which outer biome takes each of the four outer slots. A legacy save keeps the
// fixed version 11 order; a new map shuffles the four outer biomes with its own random stream, so
// the terrain stream below is unchanged.
function biomeOrderFor(seed: number, fixedBiomes: boolean): OuterBiomeId[] {
  if (fixedBiomes) return FIXED_BIOME_ORDER.slice();
  const rng = mulberry32((seed ^ 0x51ed270b) >>> 0);
  return shuffled(rng, FIXED_BIOME_ORDER.slice());
}

function generateLayout(seed: number, fixedBiomes: boolean): MapLayout {
  const biomeOrder = biomeOrderFor(seed, fixedBiomes);
  applyBiomeLayout(biomeOrder);
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const phases = [rng() * Math.PI * 2, rng() * Math.PI * 2];

  const biomes = {} as Record<BiomeId, BiomeOffsets>;
  biomes.verdant = emptyOffsets();
  const plans = new Map<BiomeId, BiomePlan>();
  for (const b of BIOMES) {
    if (b.id === 'verdant') continue;
    const plan = planBiome(rng, b);
    plans.set(b.id, plan);
    biomes[b.id] = plan.offsets;
  }

  const verdant = pickVerdant(rng);
  const starCols = [...verdant.stars];
  for (const b of BIOMES) {
    if (b.id === 'verdant') continue;
    const plan = plans.get(b.id)!;
    const offs = pickStars(rng, 20, OFFSET_LO, OFFSET_HI, plan.hard, union(plan.decor, plan.overhead));
    for (const off of offs) starCols.push(b.c0 + off);
  }

  const surfaceRows = generateSurfaceRows(rng, biomes.mire.pondRanges);
  const sky = buildRandomSky(rng);

  return {
    seed,
    isDefault: seed === DEFAULT_MAP_SEED,
    biomeOrder,
    surfaceRows,
    skyIslands: sky.islands,
    skyGates: sky.gates,
    biomes,
    wildHerbCols: verdant.herbs,
    wildCapCols: verdant.caps,
    wildTreeCols: verdant.treeCols,
    wildGearDefs: verdant.gearDefs,
    starCols,
    skyVaults: sky.vaults,
    phases,
  };
}

const layoutCache = new Map<string, MapLayout>();

// The active biome sides live in the shared biome definitions, so every return points them at the
// layout the caller just asked for (cached or fresh).
export function getMapLayout(seed: number, fixedBiomes = false): MapLayout {
  const safe = Number.isFinite(seed) ? clamp(Math.trunc(seed), 0, MAX_MAP_SEED) : DEFAULT_MAP_SEED;
  const key = `${safe}|${fixedBiomes ? 'fixed' : 'shuffle'}`;
  const cached = layoutCache.get(key);
  if (cached) {
    applyBiomeLayout(cached.biomeOrder);
    return cached;
  }
  const layout = generateLayout(safe, fixedBiomes);
  if (layoutCache.size >= 8) {
    const oldest = layoutCache.keys().next().value;
    if (oldest !== undefined) layoutCache.delete(oldest);
  }
  layoutCache.set(key, layout);
  return layout;
}
