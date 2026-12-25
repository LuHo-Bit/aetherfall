// Seeded world layout: turns a world seed into terrain heights, sky islands, biome landmarks,
// stars, trees and gear nodes. Every seed (including the classic seed) grows its own layout across
// the wide world: a 1120-column Verdant Expanse and four 1000-column outer biomes.
import {
  WORLD_W, VERDANT_W, OUTER_BIOME_W, CAMP_SURFACE_ROW, DESERT_ARENA_COL0, DESERT_ARENA_COL1, DESERT_ARENA_ROW, SKY_ROWS, clamp,
} from '../core/types';
import {
  BIOMES, type BiomeDef, type BiomeId, type SkyGateDef, type SkyIsland,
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
const OFFSET_HI = 995;
// The shaft's top ledge (row 25) sits two rows below this lip, so the cave mouth always stays climbable.
const CAVE_MOUTH_ROW = 23 + SKY_ROWS;
// Glass spires that can rise on the desert surface when the Glassification is active.
export const PRISM_SURFACE_OFFSETS = [8, 60, 120, 250, 300, 340, 600, 700, 760, 860, 940, 980];
export const VERDANT_BLOOM_SPAWN_COLS = [34, 40, 50, 56];
export const VERDANT_INITIAL_SPAWNS: {
  kind: 'mossling' | 'bloomling' | 'thornspitter' | 'wisp' | 'brambleback';
  cols: number[];
}[] = [
  { kind: 'mossling', cols: [30, 42, 47, 52, 63] },
  { kind: 'thornspitter', cols: [41, 57] },
  { kind: 'wisp', cols: [45, 66] },
  { kind: 'brambleback', cols: [53] },
  { kind: 'bloomling', cols: VERDANT_BLOOM_SPAWN_COLS },
];

// Number of free (non-gate) sky islands per biome.
const FREE_SKY_ISLANDS: Record<BiomeId, number> = { verdant: 5, desert: 9, snow: 9, mire: 9, astral: 9 };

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
  return pickSpaced(rng, count, lo, hi, hard, 1);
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
    const dune = pickPairs(rng, 34, OFFSET_LO, 990, hard, 3);
    for (const c of dune) { hard.add(c); hard.add(c + 1); }
    offsets.pillarOffsets = [...dune, courtLo - 2, courtHi + 2].filter((c) => c > OFFSET_LO && c < OFFSET_HI).sort((x, y) => x - y);
    offsets.crystalOffsets = pickDecor(24, 6);
    offsets.glowherbCols = pickDecor(14, 3);
    offsets.embercapCols = pickDecor(14, 3);
    offsets.spawnCols = pickSpawns(rng, 34, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'snow') {
    offsets.pillarOffsets = pickSpaced(rng, 34, OFFSET_LO, OFFSET_HI, hard, 5);
    for (const c of offsets.pillarOffsets) hard.add(c);
    offsets.crystalOffsets = pickDecor(24, 6);
    offsets.glowherbCols = pickDecor(14, 3);
    offsets.embercapCols = pickDecor(14, 3);
    offsets.spawnCols = pickSpawns(rng, 34, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'mire') {
    offsets.pondRanges = placePonds(rng, hard, 16);
    for (const [a, z] of offsets.pondRanges) addRange(hard, a - 1, z + 1);
    offsets.shroomOffsets = pickDecor(56, 5);
    offsets.crystalOffsets = pickDecor(24, 6);
    offsets.glowherbCols = pickDecor(14, 3);
    offsets.embercapCols = pickDecor(14, 3);
    offsets.spawnCols = pickSpawns(rng, 34, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else {
    // Astral Scar: floating rocks sit seven rows above the ground.
    offsets.rockOffsets = pickRocks(rng, 42, OFFSET_LO, OFFSET_HI, hard, 8);
    for (const c of offsets.rockOffsets) addRange(overhead, c, c + 3 + (c % 3));
    const decorBase = union(hard, overhead);
    offsets.crystalOffsets = pickDecor(24, 6, decorBase);
    offsets.glowherbCols = pickDecor(14, 3, decorBase);
    offsets.embercapCols = pickDecor(14, 3, decorBase);
    offsets.spawnCols = pickSpawns(rng, 34, OFFSET_LO, OFFSET_HI, hard, decor, 2);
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

function pickVerdant(rng: () => number): VerdantPlan {
  const wildLo = 30;
  const wildHi = VERDANT_W - 12;
  // The home cave mouth (cols 34-41) and the fixed crystal clusters (cols 43, 47, 58) stay clear of
  // trees, herbs, caps and stars.
  const cave = new Set(range(34, 41));
  const fixedDecor = new Set([43, 47, 58]);
  const gatherAvoid = union(cave, fixedDecor);
  const herbs = pickSpaced(rng, 70, wildLo, wildHi, gatherAvoid, 5);
  const afterHerbs = union(gatherAvoid, new Set(herbs));
  let caps = pickSpaced(rng, 70, wildLo, wildHi, afterHerbs, 5);
  if (caps.length < 70) {
    caps = [...caps, ...pickSpaced(rng, 70 - caps.length, wildLo, wildHi, union(afterHerbs, new Set(caps)), 2)].sort((a, b) => a - b);
  }
  const gathers = union(gatherAvoid, new Set([...herbs, ...caps]));

  let gearCols = pickSpaced(rng, 42, wildLo, wildHi, gathers, 8);
  if (gearCols.length < 42) {
    gearCols = [...gearCols, ...pickSpaced(rng, 42 - gearCols.length, wildLo, wildHi, union(gathers, new Set(gearCols)), 3)].sort((a, b) => a - b);
  }
  const gearDefs = gearCols.map((col) => [col, randInt(rng, 1, 2)] as [number, number]);

  // Fallen Stars along the Verdant surface: ten per seed.
  const stars = pickStars(rng, 10, 42, wildHi, gathers, new Set());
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
  for (const group of VERDANT_INITIAL_SPAWNS) for (const col of group.cols) spawnClear.add(col);
  const treeAvoid = union(gathers, starSet, spawnClear);
  const west = pickTrees(2, 2, 6, new Set(), 3);
  const east = pickTrees(2, 25, 29, new Set(), 2);
  const wild = pickTrees(110, 30, wildHi, treeAvoid, 5);
  const treeCols = [...west, ...east, ...wild].sort((a, b) => a - b);

  return { herbs, caps, treeCols, gearDefs, stars };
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

  // Verdant Expanse: flat sanctuary; rolling wilds kept clear of the cave mouth (cols 35-40).
  setFixed(0, 29, CAMP_SURFACE_ROW);
  const vp1 = rng() * Math.PI * 2;
  const vp2 = rng() * Math.PI * 2;
  const vp3 = rng() * Math.PI * 2;
  const vp4 = rng() * Math.PI * 2;
  const vBase = rr(21.0, 23.2) + SKY_ROWS;
  for (let c = 30; c < VERDANT_W; c++) { lo[c] = 17 + SKY_ROWS; hi[c] = 26 + SKY_ROWS; }
  for (let c = 30; c < VERDANT_W; c++) {
    const raw = vBase
      + 1.3 * Math.sin((c - 30) * 0.26 + vp1)
      + 0.9 * Math.sin(c * 0.12 + vp2)
      + 2.1 * Math.sin(c * 0.031 + vp3)
      + 1.2 * Math.sin(c * 0.011 + vp4);
    rows[c] = clamp(Math.round(raw), lo[c], hi[c]);
  }
  // The home cave rooms sit under cols 35-68; keep the cave-mouth lip flat and climbable.
  setFixed(35, 40, CAVE_MOUTH_ROW);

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
      setFixed(cs, ce, clamp(Math.round(sum / (ce - cs + 1)), 20, 27));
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

function generateLayout(seed: number): MapLayout {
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
    const offs = pickStars(rng, 10, OFFSET_LO, OFFSET_HI, plan.hard, union(plan.decor, plan.overhead));
    for (const off of offs) starCols.push(b.c0 + off);
  }

  const surfaceRows = generateSurfaceRows(rng, biomes.mire.pondRanges);
  const sky = buildRandomSky(rng);

  return {
    seed,
    isDefault: seed === DEFAULT_MAP_SEED,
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

const layoutCache = new Map<number, MapLayout>();

export function getMapLayout(seed: number): MapLayout {
  const safe = Number.isFinite(seed) ? clamp(Math.trunc(seed), 0, MAX_MAP_SEED) : DEFAULT_MAP_SEED;
  const cached = layoutCache.get(safe);
  if (cached) return cached;
  const layout = generateLayout(safe);
  if (layoutCache.size >= 8) {
    const oldest = layoutCache.keys().next().value;
    if (oldest !== undefined) layoutCache.delete(oldest);
  }
  layoutCache.set(safe, layout);
  return layout;
}
