// Seeded world layout: turns a world seed into terrain heights, sky islands, biome landmarks,
// stars, trees and gear nodes. The classic seed keeps the original hand-built world.
import {
  WORLD_W, CAMP_SURFACE_ROW, ARENA_SURFACE_ROW, DESERT_ARENA_COL0, DESERT_ARENA_COL1, clamp,
} from '../core/types';
import {
  BIOMES, DEFAULT_SURFACE_ROWS, SKY_ISLANDS, SKY_GATES,
  type BiomeDef, type BiomeId, type SkyGateDef, type SkyIsland,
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
  // Two phase offsets used by the cavern lake surface (the classic layout keeps its old values).
  phases: number[];
}

const OFFSET_LO = 4;
const OFFSET_HI = 95;
const VERDANT_HERBS = [31, 40, 51, 57, 64];
const VERDANT_CAPS = [35, 42, 53, 59, 66];
const VERDANT_TREES = [2, 5, 25, 28, 33, 38, 44, 49, 55, 60, 65];
const VERDANT_GEAR: [number, number][] = [[35, 1], [42, 2], [48, 1], [54, 2], [62, 1]];
// The shaft's top ledge (row 25) sits two rows below this lip, so the cave mouth always stays climbable.
const CAVE_MOUTH_ROW = 23;
// Glass spires that can rise on the desert surface when the Glassification is active.
export const PRISM_SURFACE_OFFSETS = [3, 16, 25, 74, 76, 83, 90, 98];
// Verdant wilds columns where creatures can respawn. The layout keeps trees off the initial spawn columns;
// the respawn code skips any of these columns that hold a tree.
export const VERDANT_WILD_SPAWN_COLS = [31, 34, 35, 40, 41, 47, 50, 51, 52, 53, 56, 57, 63, 67];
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

function cloneOffsets(src: BiomeOffsets): BiomeOffsets {
  return {
    pillarOffsets: [...src.pillarOffsets],
    pondRanges: src.pondRanges.map(([a, z]) => [a, z]),
    rockOffsets: [...src.rockOffsets],
    shroomOffsets: [...src.shroomOffsets],
    crystalOffsets: [...src.crystalOffsets],
    spawnCols: [...src.spawnCols],
    glowherbCols: [...src.glowherbCols],
    embercapCols: [...src.embercapCols],
  };
}

function buildDefaultLayout(): MapLayout {
  const biomes = {} as Record<BiomeId, BiomeOffsets>;
  for (const b of BIOMES) biomes[b.id] = cloneOffsets(b);
  return {
    seed: DEFAULT_MAP_SEED,
    isDefault: true,
    surfaceRows: [...DEFAULT_SURFACE_ROWS],
    skyIslands: SKY_ISLANDS.map((isl) => ({ ...isl })),
    skyGates: SKY_GATES.map((gate) => ({ ...gate })),
    biomes,
    wildHerbCols: [...VERDANT_HERBS],
    wildCapCols: [...VERDANT_CAPS],
    wildTreeCols: [...VERDANT_TREES],
    wildGearDefs: VERDANT_GEAR.map(([col, off]) => [col, off]),
    starCols: [46, 68, 98, 151, 181, 251, 281, 351, 381, 451, 481],
    skyVaults: [
      { biome: 'desert', col: 154, row: 8 },
      { biome: 'snow', col: 254, row: 8 },
    ],
    phases: [1.3, 0.4],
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
  for (const c of shuffled(rng, range(lo, hi))) {
    if (picked.length >= count) break;
    if (avoid.has(c)) continue;
    let ok = true;
    for (let d = 1; d < gap; d++) {
      if (picked.includes(c - d) || picked.includes(c + d)) { ok = false; break; }
    }
    if (ok) picked.push(c);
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

function placePonds(rng: () => number): [number, number][] {
  const blocked = new Set<number>();
  addRange(blocked, 0, 3);
  addRange(blocked, 96, 99);
  // Keep ponds and their banks well clear of the gate terrace and the seam ramps.
  addRange(blocked, 13, 25);
  const out: [number, number][] = [];
  for (let tries = 0; tries < 500 && out.length < 3; tries++) {
    const width = randInt(rng, 4, 6);
    const start = randInt(rng, 5, 94 - width);
    let ok = true;
    for (let c = start - 1; c <= start + width; c++) {
      if (blocked.has(c)) { ok = false; break; }
    }
    if (!ok) continue;
    out.push([start, start + width - 1]);
    addRange(blocked, start - 2, start + width + 1);
  }
  return out.sort((a, b) => a[0] - b[0]);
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
  rng: () => number, lo: number, hi: number, hard: Set<number>, extraAvoid: Set<number>,
): number[] {
  for (const gap of [10, 4, 1]) {
    const picked = pickSpaced(rng, 2, lo, hi, union(hard, extraAvoid), gap);
    if (picked.length === 2) return picked;
  }
  return pickSpaced(rng, 2, lo, hi, hard, 1);
}

// ---------- Outer-biome landmarks ----------

interface BiomePlan {
  offsets: BiomeOffsets;
  hard: Set<number>;     // solid columns, water and the gate terrace: nothing else goes here
  decor: Set<number>;    // surface props and gather nodes: spawns and stars prefer to avoid them
  overhead: Set<number>; // floating rock footprints (Astral Scar): decor and stars avoid them
}

function planBiome(rng: () => number, b: BiomeDef): BiomePlan {
  const hard = new Set<number>();
  addRange(hard, 0, OFFSET_LO - 1);
  addRange(hard, OFFSET_HI + 1, 99);
  const gateOff = b.gateCol - b.c0;
  addRange(hard, gateOff - 2, gateOff + 2);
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
    // six two-column dune pillars dot the remaining dunes.
    addRange(hard, 28, 74);
    for (const off of PRISM_SURFACE_OFFSETS) hard.add(off);
    const dune = pickPairs(rng, 6, OFFSET_LO, 94, hard, 3);
    for (const c of dune) { hard.add(c); hard.add(c + 1); }
    offsets.pillarOffsets = [...dune, 29, 72].sort((x, y) => x - y);
    offsets.crystalOffsets = pickDecor(4, 3);
    offsets.glowherbCols = pickDecor(2, 2);
    offsets.embercapCols = pickDecor(2, 2);
    offsets.spawnCols = pickSpawns(rng, 8, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'snow') {
    offsets.pillarOffsets = pickSpaced(rng, 6, OFFSET_LO, OFFSET_HI, hard, 3);
    for (const c of offsets.pillarOffsets) hard.add(c);
    offsets.crystalOffsets = pickDecor(4, 3);
    offsets.glowherbCols = pickDecor(2, 2);
    offsets.embercapCols = pickDecor(2, 2);
    offsets.spawnCols = pickSpawns(rng, 11, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else if (b.id === 'mire') {
    offsets.pondRanges = placePonds(rng);
    for (const [a, z] of offsets.pondRanges) addRange(hard, a - 1, z + 1);
    offsets.shroomOffsets = pickDecor(14, 3);
    offsets.crystalOffsets = pickDecor(4, 3);
    offsets.glowherbCols = pickDecor(2, 2);
    offsets.embercapCols = pickDecor(2, 2);
    offsets.spawnCols = pickSpawns(rng, 11, OFFSET_LO, OFFSET_HI, hard, decor, 2);
  } else {
    // Astral Scar: floating rocks sit seven rows above the ground.
    offsets.rockOffsets = pickRocks(rng, 8, OFFSET_LO, OFFSET_HI, hard, 6);
    for (const c of offsets.rockOffsets) addRange(overhead, c, c + 3 + (c % 3));
    const decorBase = union(hard, overhead);
    offsets.crystalOffsets = pickDecor(4, 3, decorBase);
    offsets.glowherbCols = pickDecor(2, 2, decorBase);
    offsets.embercapCols = pickDecor(2, 2, decorBase);
    offsets.spawnCols = pickSpawns(rng, 11, OFFSET_LO, OFFSET_HI, hard, decor, 2);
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
  // The cave mouth (cols 34-41) and the fixed crystal clusters (cols 43, 47, 58) stay clear of
  // trees, herbs, caps and stars.
  const cave = new Set(range(34, 41));
  const fixedDecor = new Set([43, 47, 58]);
  const gatherAvoid = union(cave, fixedDecor);
  const herbs = pickSpaced(rng, 5, 30, 67, gatherAvoid, 2);
  const afterHerbs = union(gatherAvoid, new Set(herbs));
  let caps = pickSpaced(rng, 5, 30, 67, afterHerbs, 2);
  if (caps.length < 5) {
    caps = [...caps, ...pickSpaced(rng, 5 - caps.length, 30, 67, union(afterHerbs, new Set(caps)), 1)].sort((a, b) => a - b);
  }
  const gathers = union(gatherAvoid, new Set([...herbs, ...caps]));

  let gearCols = pickSpaced(rng, 5, 30, 67, gathers, 3);
  if (gearCols.length < 5) {
    gearCols = [...gearCols, ...pickSpaced(rng, 5 - gearCols.length, 30, 67, union(gathers, new Set(gearCols)), 1)].sort((a, b) => a - b);
  }
  const gearDefs = gearCols.map((col) => [col, randInt(rng, 1, 2)] as [number, number]);

  // One star in the wilds and two in the Warden's Arena airspace.
  let wildStar = pickSpaced(rng, 1, 42, 67, gathers, 2);
  if (wildStar.length === 0) wildStar = pickSpaced(rng, 1, 42, 67, gathers, 1);
  const altarClear = new Set([87, 88, 89, 90, 91, 92]);
  let arenaStars = pickSpaced(rng, 2, 68, 108, altarClear, 10);
  if (arenaStars.length < 2) arenaStars = pickSpaced(rng, 2, 68, 108, altarClear, 2);
  if (arenaStars.length < 2) arenaStars = pickSpaced(rng, 2, 68, 108, new Set(), 1);
  const stars = [...wildStar, ...arenaStars].sort((a, b) => a - b);
  const starSet = new Set(stars);

  const pickTrees = (count: number, lo: number, hi: number, avoid: Set<number>, gap: number): number[] => {
    let picked = pickSpaced(rng, count, lo, hi, avoid, gap);
    for (const g of [gap - 1, 1]) {
      if (picked.length >= count || g < 1) continue;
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
  const wild = pickTrees(6, 30, 67, treeAvoid, 3);
  const treeCols = [...west, ...east, ...wild].sort((a, b) => a - b);

  return { herbs, caps, treeCols, gearDefs, stars };
}

// ---------- Surface heights ----------

function generateSurfaceRows(rng: () => number, mirePonds: [number, number][]): number[] {
  const rows = new Array<number>(WORLD_W).fill(CAMP_SURFACE_ROW);
  const lo = new Array<number>(WORLD_W).fill(17);
  const hi = new Array<number>(WORLD_W).fill(27);
  const fixed = new Array<boolean>(WORLD_W).fill(false);
  const setFixed = (a: number, z: number, row: number): void => {
    for (let c = Math.max(0, a); c <= Math.min(WORLD_W - 1, z); c++) {
      rows[c] = row;
      fixed[c] = true;
    }
  };
  const rr = (a: number, z: number): number => a + (z - a) * rng();

  // Verdant Expanse: flat sanctuary and arena; rolling wilds; a flat lip over the cave mouth.
  setFixed(0, 29, CAMP_SURFACE_ROW);
  for (let c = 30; c <= 67; c++) { lo[c] = 19; hi[c] = 24; }
  for (let c = 68; c <= 111; c++) { lo[c] = 19; hi[c] = 25; }
  const wildP1 = rng() * Math.PI * 2;
  const wildP2 = rng() * Math.PI * 2;
  for (let c = 30; c <= 67; c++) {
    const raw = 21.8 + 1.5 * Math.sin((c - 30) * 0.21 + wildP1) + 1.0 * Math.sin(c * 0.11 + wildP2);
    rows[c] = clamp(Math.round(raw), lo[c], hi[c]);
  }
  setFixed(35, 40, CAVE_MOUTH_ROW);
  setFixed(68, 111, ARENA_SURFACE_ROW);

  // Outer biomes: seeded rolling hills inside each biome's height band.
  for (const b of BIOMES) {
    if (b.id === 'verdant') continue;
    const pa = rng() * Math.PI * 2;
    const pb = rng() * Math.PI * 2;
    const pc = rng() * Math.PI * 2;
    let a1: number, a2: number, a3 = 0, f1: number, f2: number, f3 = 0;
    if (b.id === 'desert') {
      a1 = rr(1.2, 2.0); a2 = rr(0.6, 1.2); f1 = rr(0.045, 0.085); f2 = rr(0.14, 0.22);
    } else if (b.id === 'snow') {
      a1 = rr(1.8, 2.8); a2 = rr(1.1, 1.8); a3 = rr(0.5, 0.9);
      f1 = rr(0.04, 0.07); f2 = rr(0.11, 0.16); f3 = rr(0.24, 0.32);
    } else if (b.id === 'mire') {
      a1 = rr(0.6, 1.2); a2 = rr(0.4, 0.8); f1 = rr(0.045, 0.08); f2 = rr(0.14, 0.21);
    } else {
      a1 = rr(1.3, 2.1); a2 = rr(0.8, 1.3); f1 = rr(0.055, 0.09); f2 = rr(0.16, 0.24);
    }
    for (let off = 0; off < 100; off++) {
      const c = b.c0 + off;
      let raw: number;
      if (b.id === 'desert') {
        lo[c] = 20; hi[c] = 24;
        raw = 22.0 + a1 * Math.sin(off * f1 + pa) + a2 * Math.sin(off * f2 + pb);
      } else if (b.id === 'snow') {
        lo[c] = 17; hi[c] = 24;
        raw = 20.4 + a1 * Math.sin(off * f1 + pa) + a2 * Math.sin(off * f2 + pb) + a3 * Math.sin(off * f3 + pc);
      } else if (b.id === 'mire') {
        lo[c] = 22; hi[c] = 26;
        raw = 24.1 + a1 * Math.sin(off * f1 + pa) + a2 * Math.sin(off * f2 + pb);
      } else {
        lo[c] = 18; hi[c] = 24;
        raw = 21.4 + a1 * Math.sin(off * f1 + pa) + a2 * Math.sin(off * f2 + pb);
      }
      rows[c] = clamp(Math.round(raw), lo[c], hi[c]);
    }
  }

  // A flat terrace under each Sky Gate and a flat Sunken Court floor, with ramps made by relaxation.
  for (const b of BIOMES) {
    const gc = b.gateCol;
    setFixed(gc - 2, gc + 2, clamp(rows[gc], lo[gc], hi[gc]));
  }
  setFixed(DESERT_ARENA_COL0, DESERT_ARENA_COL1, 23);

  // Flatten each Mire pond to the average height of its bed.
  const mire = BIOMES.find((b) => b.id === 'mire');
  if (mire) {
    for (const [a, z] of mirePonds) {
      const cs = mire.c0 + a;
      const ce = mire.c0 + z;
      let sum = 0;
      for (let c = cs; c <= ce; c++) sum += rows[c];
      setFixed(cs, ce, clamp(Math.round(sum / (ce - cs + 1)), 22, 26));
    }
  }

  // Relax the free columns so every step is at most one row and walking never hits a wall.
  // Forward and backward sweeps spread each fixed terrace out into a ramp without oscillating.
  for (let pass = 0; pass < WORLD_W * 2; pass++) {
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

// ---------- Zenith sky islands ----------

function buildRandomSky(rng: () => number): {
  islands: SkyIsland[]; gates: SkyGateDef[]; vaults: SkyVaultSpot[];
} {
  const islands: SkyIsland[] = [];
  const vaults: SkyVaultSpot[] = [];
  for (const b of BIOMES) {
    // Gate island stays above its Sky Gate; the other three islands move within the biome.
    // Spacing 15-22 keeps the three centers inside offsets 34-91 on every roll.
    const c1 = 34 + Math.floor(rng() * 14);
    const c2 = c1 + 15 + Math.floor(rng() * 8);
    const c3 = c2 + 15 + Math.floor(rng() * 8);
    const rest = [c1, c2, c3];
    const gate: SkyIsland = {
      biome: b.id, center: b.c0 + 19, col0: b.c0 + 13, col1: b.c0 + 25, topRow: b.skyTopRow, gate: true,
    };
    const free: SkyIsland[] = [];
    for (const off of rest) {
      const center = b.c0 + off;
      free.push({ biome: b.id, center, col0: center - 6, col1: center + 6, topRow: randInt(rng, 4, 9), gate: false });
    }
    free.sort((x, y) => x.center - y.center);
    const list = [gate, ...free];
    islands.push(...list);
    if (b.id === 'desert' || b.id === 'snow') {
      const isl = list[1 + Math.floor(rng() * 3)];
      vaults.push({ biome: b.id, col: isl.center, row: isl.topRow - 1 });
    }
  }
  const gates: SkyGateDef[] = BIOMES.map((b) => ({
    biome: b.id, col: b.gateCol, landingCol: b.c0 + 19, landingRow: b.skyTopRow,
  }));
  return { islands, gates, vaults };
}

// ---------- Entry point ----------

function generateRandomLayout(seed: number): MapLayout {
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
    const offs = pickStars(rng, OFFSET_LO, OFFSET_HI, plan.hard, union(plan.decor, plan.overhead));
    for (const off of offs) starCols.push(b.c0 + off);
  }

  const surfaceRows = generateSurfaceRows(rng, biomes.mire.pondRanges);
  const sky = buildRandomSky(rng);

  return {
    seed,
    isDefault: false,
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
  const layout = safe === DEFAULT_MAP_SEED ? buildDefaultLayout() : generateRandomLayout(safe);
  if (layoutCache.size >= 8) {
    const oldest = layoutCache.keys().next().value;
    if (oldest !== undefined) layoutCache.delete(oldest);
  }
  layoutCache.set(safe, layout);
  return layout;
}
