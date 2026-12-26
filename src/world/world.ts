import * as THREE from 'three';
import {
  Tile, WORLD_W, WORLD_H, VERDANT_W, VERDANT_X0, OCEAN_W, HOME_X0, CAMP_SURFACE_ROW, SOLID_TILES, PLATFORM_TILES, BG_TILES,
  CAVERN_TOP_ROW, CORE_TOP_ROW, DESERT_ARENA_COL0, DESERT_ARENA_ROW, SEA_SURFACE_ROW,
  FISHING_POND_COL0, FISHING_POND_COL1,
  clamp, rowTopY, rowCenterY, yToRow, tileKey,
  type ItemKey, type OrbCounts,
} from '../core/types';
import {
  BIOMES, biomeAtCol,
  type BiomeId, type SkyGateDef, type SkyIsland,
} from './biomes';
import { DEFAULT_MAP_SEED, PRISM_SURFACE_OFFSETS, getMapLayout, type MapLayout } from './mapgen';
import { hash2, fbm2, mulberry32 } from './noise';
import {
  getTileTextureSet, makeCanvas, texFromCanvas, makeGlowSprite,
} from './textures';
import { createChestProp, createTreasureProp } from './props';

// Treasure chests and their loot. The first three sit in the Verdant home caves; the rest reward the sky,
// the deep caverns and the Core halls (cell coords).
export interface TreasureDef {
  col: number; row: number; gold: number; stones: number; orbs: Partial<OrbCounts>; items: [ItemKey, number][];
}
// Home columns from before the world relayout, in world columns now (the home sits in the middle of Verdant).
const VX = (localCol: number): number => HOME_X0 + localCol;
// Old home cave row numbers sit this far down now: the whole cave cluster moved with the camp.
const U = CAMP_SURFACE_ROW;
// Floor rows of the carved home caves (camp row + 26..29).
const CAVE_FLOOR_A = U + 26;
const CAVE_FLOOR_B = U + 27;
const CAVE_FLOOR_C = U + 28;
// Hidden cavern vaults sit a little above the middle of the taller Caverns band.
const CAVERN_VAULT_ROW = CAVERN_TOP_ROW + 26;
// Core halls: top and floor rows of the Demon Brick chambers in the taller Core band.
export const CORE_HALL_TOP = CORE_TOP_ROW + 23;
export const CORE_HALL_FLOOR = CORE_TOP_ROW + 34;
export const CORE_HALL_CHEST_ROW = CORE_HALL_FLOOR - 1;
export const CORE_HALLS = [112, 860, 1600, 2320, 3000, 3720, 4520, 5320, 6120, 6920, 7720, 8520, 9320, 10060];
export const CAVERN_VAULTS: [number, number][] = [
  [112, CAVERN_VAULT_ROW], [552, CAVERN_VAULT_ROW], [1560, CAVERN_VAULT_ROW], [2560, CAVERN_VAULT_ROW], [3560, CAVERN_VAULT_ROW],
  [4560, CAVERN_VAULT_ROW], [5560, CAVERN_VAULT_ROW], [6560, CAVERN_VAULT_ROW], [7560, CAVERN_VAULT_ROW], [8560, CAVERN_VAULT_ROW],
  [9560, CAVERN_VAULT_ROW],
];
// The Deepstone Vault chest (old cols 60-68, floored at CAVE_FLOOR_B): the cave mini-boss guards it.
export const DEEPSTONE_VAULT_CHEST = { col: VX(68), row: CAVE_FLOOR_B - 1 };
const VERDANT_TREASURE_SPOTS: TreasureDef[] = [
  { col: VX(40), row: CAVE_FLOOR_A - 1, gold: 140, stones: 1, orbs: { augmentation: 1 }, items: [['glowherb', 2], ['aetherDust', 2]] },
  { col: VX(51), row: CAVE_FLOOR_C - 1, gold: 260, stones: 2, orbs: { transmutation: 1, scouring: 1 }, items: [['astralOre', 4], ['aetherDust', 3], ['flask', 1]] },
  { col: DEEPSTONE_VAULT_CHEST.col, row: DEEPSTONE_VAULT_CHEST.row, gold: 420, stones: 3, orbs: { augmentation: 1, exalted: 1 }, items: [['astralOre', 6], ['aetherDust', 4], ['stew', 1], ['fallenStars', 1], ['wardenSeal', 1]] },
];
// A sky vault sits on one free island in the desert and one in the snow; the layout picks the island.
const SKY_VAULT_LOOT: Record<'desert' | 'snow', Omit<TreasureDef, 'col' | 'row'>> = {
  desert: { gold: 520, stones: 3, orbs: { augmentation: 1, exalted: 1 }, items: [['starMetal', 3], ['astralOre', 2], ['stew', 1]] },
  snow: { gold: 480, stones: 3, orbs: { transmutation: 1, augmentation: 1 }, items: [['starMetal', 3], ['frostOre', 4], ['flask', 1]] },
};
const DEEP_TREASURE_SPOTS: TreasureDef[] = [
  // Hidden cavern vaults, one in each stretch of the deep caverns.
  ...CAVERN_VAULTS.map(([col, floorRow], i): TreasureDef => ({
    col, row: floorRow - 1,
    gold: 760 + i * 90,
    stones: 4 + Math.min(2, Math.floor(i / 4)),
    orbs: i % 2 === 0 ? { augmentation: 1, exalted: 1 } : { transmutation: 1, scouring: 1, exalted: 1 },
    items: i % 2 === 0
      ? [['abyssalOre', 5], ['astralOre', 4], ['aetherDust', 3]]
      : [['abyssalOre', 6], ['frostOre', 4], ['stew', 1]],
  })),
  // Core halls, spread across the whole Core.
  ...CORE_HALLS.map((col, i): TreasureDef => ({
    col, row: CORE_HALL_CHEST_ROW,
    gold: 900 + i * 40,
    stones: 5 + Math.min(1, Math.floor(i / 6)),
    orbs: i === CORE_HALLS.length - 1 ? { exalted: 2, augmentation: 1 } : { exalted: 1, augmentation: 1 },
    items: [['ignisOre', 5 + Math.min(2, Math.floor(i / 5))], ['starMetal', 1 + Math.min(1, Math.floor(i / 6))], ['abyssalOre', 3 + Math.min(2, Math.floor(i / 4))]],
  })),
];

function buildTreasureSpots(layout: MapLayout): TreasureDef[] {
  const sky = layout.skyVaults.map((v) => ({ ...SKY_VAULT_LOOT[v.biome], col: v.col, row: v.row }));
  return [...VERDANT_TREASURE_SPOTS, ...sky, ...DEEP_TREASURE_SPOTS];
}
// Extra Astral Ore grown into the carved cave walls and ceilings (old pre-sky row numbers).
const CAVE_ASTRAL_OLD: [number, number][] = [
  [35, 36], [40, 36], [41, 36], [34, 37], [43, 37], [44, 39],
  [49, 38], [51, 38], [52, 37], [67, 37], [68, 37], [69, 39], [69, 40], [69, 41],
];
const CAVE_ASTRAL: [number, number][] = CAVE_ASTRAL_OLD.map(([c, r]) => [VX(c), CAVE_FLOOR_A + (r - 42)]);
// The cave mouth shaft (old cols 36-39) and its zig-zag ledges, bottom to top.
// Ledges sit on old cols 36 and 39 (two open columns between them) and rise 3 tiles each
// (a full jump clears 3.39), so a jump toward the next ledge never bumps its underside.
export const CAVE_SHAFT_COLS = [36, 37, 38, 39].map(VX);
const CAVE_SHAFT_LEDGES: [number, number][] = [
  [36, CAVE_FLOOR_A - 2], [39, CAVE_FLOOR_A - 5], [36, CAVE_FLOOR_A - 8], [39, CAVE_FLOOR_A - 11],
  [36, CAVE_FLOOR_A - 14], [39, CAVE_FLOOR_A - 17], [36, CAVE_FLOOR_A - 20], [39, CAVE_FLOOR_A - 23],
].map(([c, r]) => [VX(c), r] as [number, number]);
// The cave mini-boss waits on the Deepstone Vault floor (CAVE_FLOOR_B).
export const CAVE_BOSS_SPAWN = { x: VX(65.5), floorRow: CAVE_FLOOR_B };

interface TileInstance {
  col: number;
  row: number;
  r: number;
  g: number;
  b: number;
}

const TILE_BOX = new THREE.BoxGeometry(1.02, 1.02, 0.86);
const PLANK_BOX = new THREE.BoxGeometry(1.03, 0.26, 0.82);
const LIQUID_BOX = new THREE.BoxGeometry(1.03, 0.8, 0.82);
// Ropes and vines are thin lines that hang in open air, so they use their own narrow boxes.
const ROPE_BOX = new THREE.BoxGeometry(0.34, 1.02, 0.3);
const VINE_BOX = new THREE.BoxGeometry(0.94, 1.02, 0.16);
// Ropes and vines draw just behind the front face of solid blocks, so they are visible in a shaft.
const CLIMB_TILE_Z = -0.06;
// Background-layer tiles (tree trunks and canopies) sit this far behind the foreground tile face,
// so the player, creatures and foreground blocks always draw in front of them.
const BG_TILE_Z = -0.86;
// Tiles render in 64-column chunks; only chunks near the camera are drawn.
const CHUNK_COLS = 64;
const CHUNK_COUNT = Math.ceil(WORLD_W / CHUNK_COLS);
// Slightly darker, cooler tint that reads as a layer behind the playfield.
const BG_TINT: [number, number, number] = [0.85, 0.88, 0.93];

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
const tuftCache = new Map<string, THREE.CanvasTexture>();

function getTileMaterial(tile: Tile, bloom: boolean): THREE.MeshStandardMaterial {
  const key = `${bloom ? 'b' : 'n'}-${tile}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const set = getTileTextureSet(bloom);
  const map = set.tiles[tile] ?? null;
  let mat: THREE.MeshStandardMaterial;
  if (tile === Tile.Leaves) {
    mat = new THREE.MeshStandardMaterial({
      map, transparent: false, alphaTest: 0.42, roughness: 1, metalness: 0,
      emissive: new THREE.Color(bloom ? '#5c3650' : '#1b5c50'),
      emissiveMap: map, emissiveIntensity: bloom ? 0.4 : 0.32,
    });
  } else if (tile === Tile.AstralOre) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.55, metalness: 0.1,
      emissive: new THREE.Color('#63e9ff'), emissiveMap: map, emissiveIntensity: 1.05,
    });
  } else if (tile === Tile.GearOre) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.65, metalness: 0.35,
      emissive: new THREE.Color('#8a5d24'), emissiveMap: map, emissiveIntensity: 0.55,
    });
  } else if (tile === Tile.CopperOre) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.62, metalness: 0.22,
      emissive: new THREE.Color('#7a3c1c'), emissiveMap: map, emissiveIntensity: 0.3,
    });
  } else if (tile === Tile.Plank) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0.05 });
  } else if (tile === Tile.Vine) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 1, metalness: 0, transparent: true, alphaTest: 0.32, side: THREE.DoubleSide,
      emissive: new THREE.Color('#2a7a3c'), emissiveMap: map, emissiveIntensity: 0.22,
    });
  } else if (tile === Tile.Rope) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.95, metalness: 0, transparent: true, alphaTest: 0.32, side: THREE.DoubleSide,
    });
  } else if (tile === Tile.FireOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0.08, emissive: new THREE.Color('#ff8a2a'), emissiveMap: map, emissiveIntensity: 1.05 });
  } else if (tile === Tile.FrostOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.12, emissive: new THREE.Color('#7fe0ff'), emissiveMap: map, emissiveIntensity: 0.95 });
  } else if (tile === Tile.JungleOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.08, emissive: new THREE.Color('#8fe85a'), emissiveMap: map, emissiveIntensity: 0.9 });
  } else if (tile === Tile.CorruptionShard) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.1, emissive: new THREE.Color('#ff5ee0'), emissiveMap: map, emissiveIntensity: 1.1 });
  } else if (tile === Tile.StarMetal) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.35, emissive: new THREE.Color('#ffd36b'), emissiveMap: map, emissiveIntensity: 1.0 });
  } else if (tile === Tile.AbyssalOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.15, emissive: new THREE.Color('#7a8cff'), emissiveMap: map, emissiveIntensity: 1.0 });
  } else if (tile === Tile.IgnisOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.1, emissive: new THREE.Color('#ff7e2a'), emissiveMap: map, emissiveIntensity: 1.3 });
  } else if (tile === Tile.Ice) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.24, metalness: 0.18, emissive: new THREE.Color('#4fb6e8'), emissiveMap: map, emissiveIntensity: 0.25 });
  } else if (tile === Tile.Magma) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0, emissive: new THREE.Color('#ff8a2a'), emissiveMap: map, emissiveIntensity: 2.0 });
  } else if (tile === Tile.Water) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.15, metalness: 0.08, transparent: true, opacity: 0.82, depthWrite: false,
      emissive: new THREE.Color('#1a6a9a'), emissiveMap: map, emissiveIntensity: 0.55,
    });
  } else if (tile === Tile.DemonBrick) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.05, emissive: new THREE.Color('#3a120c'), emissiveIntensity: 0.4 });
  } else if (tile === Tile.Glass) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.2, metalness: 0.24, emissive: new THREE.Color('#3fb6d8'), emissiveMap: map, emissiveIntensity: 0.5,
    });
  } else if (tile === Tile.PrismaticShard) {
    mat = new THREE.MeshStandardMaterial({
      map, roughness: 0.34, metalness: 0.2, emissive: new THREE.Color('#8fe6ff'), emissiveMap: map, emissiveIntensity: 1.2,
    });
  } else if (tile === Tile.VoidIron) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.3, emissive: new THREE.Color('#8a3cff'), emissiveMap: map, emissiveIntensity: 1.15 });
  } else if (tile === Tile.StarMetalOre) {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.35, emissive: new THREE.Color('#ffe08a'), emissiveMap: map, emissiveIntensity: 1.25 });
  } else {
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.93, metalness: 0.02 });
  }
  materialCache.set(key, mat);
  return mat;
}

function getTuftTexture(variant: number, bloom: boolean): THREE.CanvasTexture {
  const key = `${variant}-${bloom ? 'b' : 'n'}`;
  const cached = tuftCache.get(key);
  if (cached) return cached;
  const { canvas, ctx } = makeCanvas(36, 40);
  ctx.imageSmoothingEnabled = false;
  const rng = mulberry32(7100 + variant * 37 + (bloom ? 500 : 0));
  const greens = bloom ? ['#1f9d79', '#37cf9b', '#7bf0bd', '#e8d27f'] : ['#1a8d76', '#2cc39a', '#6be8bb', '#38a9a2'];
  for (let i = 0; i < 7; i++) {
    const x = 6 + Math.floor(rng() * 24);
    const height = 12 + Math.floor(rng() * 22);
    ctx.strokeStyle = greens[Math.floor(rng() * 3)];
    ctx.lineWidth = 2 + Math.floor(rng() * 2);
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.quadraticCurveTo(x + (rng() - 0.5) * 8, 40 - height * 0.6, x + (rng() - 0.5) * 16, 40 - height);
    ctx.stroke();
  }
  const flowers = bloom ? ['#ff96da', '#ffe38c', '#7ff5ff'] : ['#7ff5ff', '#9ff1ff', '#ffe38c'];
  const count = variant === 0 ? 0 : (bloom ? 4 : 2);
  for (let i = 0; i < count; i++) {
    const x = 7 + Math.floor(rng() * 22);
    const y = 6 + Math.floor(rng() * 16);
    const c = flowers[Math.floor(rng() * flowers.length)];
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 4, 4);
    ctx.fillRect(x - 2, y + 1, 8, 2);
    ctx.fillRect(x + 1, y - 2, 2, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 1, y + 1, 2, 2);
  }
  const tex = texFromCanvas(canvas, { nearest: true, mipmaps: false });
  tuftCache.set(key, tex);
  return tex;
}

interface CampfireFlicker {
  glow: THREE.Sprite;
  baseScale: number;
  phase: number;
}

export type LiquidInfo = { kind: 'water' | 'magma'; surfaceY: number };

// ---------- Smooth 3D trees and giant mushrooms ----------
// Shared unit shapes and cached materials keep the smooth props light to draw.
const TREE_TRUNK_GEO = new THREE.CylinderGeometry(0.13, 0.25, 1, 9);
const TREE_BASE_GEO = new THREE.ConeGeometry(0.4, 0.7, 9);
const TREE_BLOB_GEO = new THREE.SphereGeometry(1, 12, 9);
const TREE_BEAD_GEO = new THREE.SphereGeometry(1, 7, 5);
const shapeMatCache = new Map<string, THREE.MeshStandardMaterial>();
function shapeMat(color: string, opts: { emissive?: string; emissiveIntensity?: number; roughness?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? ''}|${opts.roughness ?? ''}`;
  const cached = shapeMatCache.get(key);
  if (cached) return cached;
  const m = new THREE.MeshStandardMaterial({
    color, roughness: opts.roughness ?? 0.82, metalness: 0.02,
    emissive: opts.emissive ?? '#000000', emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
  shapeMatCache.set(key, m);
  return m;
}

// One tree, built from smooth rounded parts. Size, canopy width, lean and colour vary by tree
// (seeded by its column and id), so every tree reads as its own shape instead of a block grid.
function buildTreeMesh(col: number, id: number, trunkH: number, bloom: boolean, baseY: number): THREE.Group {
  const g = new THREE.Group();
  const r1 = hash2(col, id, 301), r2 = hash2(col, id, 303), r3 = hash2(col, id, 307), r4 = hash2(col, id, 311);
  const size = 0.84 + r1 * 0.5;   // small young trees up to tall old giants
  const width = 0.82 + r2 * 0.52;
  const trunkHt = (trunkH + 0.2) * size;
  const lean = (r4 - 0.5) * 0.11;
  const palettes = bloom
    ? [
        { dark: '#8a3a76', mid: '#bf5599', light: '#e588c2', accent: '#ffe08a' },
        { dark: '#6f4a92', mid: '#9a66b8', light: '#c79ce0', accent: '#8ff7ff' },
        { dark: '#2f8f74', mid: '#4fc49a', light: '#a4f2c8', accent: '#ffa6dd' },
      ]
    : [
        { dark: '#256f52', mid: '#37986c', light: '#5fce93', accent: '#c8f7c0' },
        { dark: '#2b7a56', mid: '#46a874', light: '#7ad898', accent: '#e0ffc0' },
        { dark: '#2c6a5e', mid: '#3f9c84', light: '#6fd0b0', accent: '#c0ffe8' },
      ];
  const pal = palettes[Math.min(palettes.length - 1, Math.floor(r3 * palettes.length))];
  const bark = shapeMat(r2 > 0.5 ? '#6b4632' : '#5a3a2a', { roughness: 0.92 });
  const trunk = new THREE.Mesh(TREE_TRUNK_GEO, bark);
  trunk.scale.set(size * 0.95, trunkHt, size * 0.66);
  trunk.rotation.z = lean;
  trunk.position.set(-Math.sin(lean) * trunkHt * 0.5, trunkHt * 0.5, 0);
  g.add(trunk);
  const base = new THREE.Mesh(TREE_BASE_GEO, bark);
  base.scale.set(size, size, size * 0.66);
  base.position.set(0.02, 0.18 * size, 0);
  g.add(base);
  const topX = -Math.sin(lean) * trunkHt;
  const cy = trunkHt + 0.35 * size;
  const cw = 1.08 * size * width;
  const blobs: [number, number, number, number, number, string][] = [
    [0.04, 0.42, cw, 0.92, 0.62, pal.mid],
    [-0.6, -0.08, cw * 0.72, 0.86, 0.55, pal.dark],
    [0.64, -0.02, cw * 0.68, 0.88, 0.55, pal.light],
    [0.14, 0.95, cw * 0.58, 0.78, 0.5, pal.light],
    [-0.34, 0.68, cw * 0.5, 0.72, 0.48, pal.mid],
  ];
  for (const [ox, oy, rad, ys, zs, color] of blobs) {
    const blob = new THREE.Mesh(TREE_BLOB_GEO, shapeMat(color, { roughness: 0.86, emissive: bloom ? pal.dark : '#123a2c', emissiveIntensity: bloom ? 0.4 : 0.22 }));
    blob.scale.set(rad, rad * ys, rad * zs);
    blob.position.set(topX + ox * cw, cy + oy * cw * 0.8, 0);
    g.add(blob);
  }
  // Small blossoms (Bloom) or bright leaf clusters sit on the canopy surface.
  const bead = shapeMat(pal.accent, {
    roughness: 0.5, emissive: pal.accent, emissiveIntensity: bloom ? 1.6 : 0.35,
  });
  const beadCount = bloom ? 4 : 3;
  for (let i = 0; i < beadCount; i++) {
    const a = hash2(col + i * 7, id, 313) * Math.PI * 2;
    const up = 0.25 + hash2(col + i * 3, id, 317) * 0.85;
    const rr = cw * (0.55 + hash2(col + i, id, 319) * 0.35);
    const m = new THREE.Mesh(TREE_BEAD_GEO, bead);
    const s = cw * (bloom ? 0.14 : 0.1);
    m.scale.set(s, s, s * 0.6);
    m.position.set(topX + Math.cos(a) * rr * 0.6, cy + up * cw * 0.62, rr * 0.42);
    g.add(m);
  }
  if (bloom) {
    const glow = makeGlowSprite('#ff9ad8', cw * 2.8, 0.15);
    glow.position.set(topX, cy + cw * 0.3, -0.2);
    g.add(glow);
  }
  g.position.set(col + 0.5, baseY, BG_TILE_Z - 0.05);
  return g;
}

// One giant mushroom with a curved stem, a smooth cap, pale gills and glowing spots.
function buildGiantMushroomMesh(height: number, capR: number, capColor: string, capGlow: string, seed: number): { group: THREE.Group; glow: THREE.Sprite } {
  const g = new THREE.Group();
  const stemMat = shapeMat('#e9dcc8', { roughness: 0.82, emissive: '#4a3a5a', emissiveIntensity: 0.25 });
  const gillMat = shapeMat('#f6e9d6', { roughness: 0.9, emissive: capGlow, emissiveIntensity: 0.18 });
  const capMat = shapeMat(capColor, { roughness: 0.5, emissive: capGlow, emissiveIntensity: 0.8 });
  const spotMat = shapeMat('#fff2c4', { roughness: 0.4, emissive: '#ffd36b', emissiveIntensity: 1.35 });
  const stemR = capR * 0.2;
  const lean = (hash2(seed, 4, 213) - 0.5) * 0.14;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(stemR * 0.58, stemR, height, 10), stemMat);
  stem.rotation.z = lean;
  stem.position.set(-Math.sin(lean) * height * 0.5, height * 0.5, 0);
  g.add(stem);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(stemR * 1.3, 10, 7), stemMat);
  bulb.scale.set(1, 0.5, 0.9);
  bulb.position.set(0.02, stemR * 0.3, 0);
  g.add(bulb);
  const capX = -Math.sin(lean) * height;
  const skirt = new THREE.Mesh(new THREE.TorusGeometry(stemR * 0.74, stemR * 0.17, 6, 12), gillMat);
  skirt.rotation.x = Math.PI / 2;
  skirt.position.set(capX * 0.84, height * 0.84, 0);
  g.add(skirt);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(capR, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
  cap.position.set(capX, height - 0.05, 0);
  cap.scale.set(1, 0.72, 1);
  g.add(cap);
  const gill = new THREE.Mesh(new THREE.CircleGeometry(capR * 0.94, 20), gillMat);
  gill.rotation.x = Math.PI / 2;
  gill.position.set(capX, height - 0.07, 0);
  g.add(gill);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.399 + seed * 0.7;
    const phi = 0.32 + (i % 3) * 0.42;
    const spot = new THREE.Mesh(TREE_BEAD_GEO, spotMat);
    const sr = capR * (0.1 + (i % 2) * 0.035);
    spot.scale.set(sr, sr * 0.55, sr);
    spot.position.set(
      capX + Math.cos(a) * Math.sin(phi) * capR,
      height - 0.05 + Math.cos(phi) * capR * 0.72,
      Math.sin(a) * Math.sin(phi) * capR,
    );
    g.add(spot);
  }
  const glow = makeGlowSprite(capGlow, 2.4 + capR * 1.7, 0.24);
  glow.position.set(capX, height + capR * 0.25, -0.1);
  g.add(glow);
  return { group: g, glow };
}

export interface MushroomNode {
  col: number;
  groundRow: number;
  baseY: number;
  height: number;
  capR: number;
  capColor: string;
  capGlow: string;
  group: THREE.Group;
  glow: THREE.Sprite;
  phase: number;
  alive: boolean;
  respawn: number;
  grow: number;
}

// Seconds for a mined giant mushroom to grow back.
export const MUSHROOM_REGROW = 90;

export class World {
  readonly group = new THREE.Group();
  // Tiles are drawn in 64-column chunks so only the chunks near the camera are submitted.
  // Background tiles (trees) sit behind the foreground tiles and never collide.
  private chunkRoot = new THREE.Group();
  private propRoot = new THREE.Group();
  private decorRoot = new THREE.Group();
  private bloomRoot = new THREE.Group();
  private mushroomRoot = new THREE.Group();
  mushroomNodes: MushroomNode[] = [];
  private mushroomTime = -1;
  private treeDefs: { col: number; id: number; trunkH: number }[] = [];
  // Grass tufts by column, so a broken grass block takes its floating tuft with it.
  private grassTufts = new Map<number, { row: number; sprite: THREE.Sprite; root: THREE.Group }[]>();
  private chunks: { group: THREE.Group; bg: THREE.Group; fg: THREE.Group }[] = [];
  private chunkDirty: boolean[] = [];
  private chunkVisible: boolean[] = [];
  private chunksVisible = false;
  private propsDirty = false;

  tiles = new Uint8Array(WORLD_W * WORLD_H);
  diff = new Map<number, Tile>();
  seed = DEFAULT_MAP_SEED;
  layout: MapLayout = getMapLayout(DEFAULT_MAP_SEED);
  surfaceRows: number[] = [...this.layout.surfaceRows];

  readonly treeTiles = new Map<number, number>();
  treeCells: number[][] = [];
  readonly gearNodes: { col: number; row: number }[] = [];
  readonly treasureNodes: { col: number; row: number }[] = [];
  // Cave ceilings that can hold a vine strand: col/row is the top tile, len is the full length.
  readonly vineSpots: { col: number; row: number; len: number }[] = [];
  // Fallen Stars: twenty on the Verdant surface and twenty in every outer biome (from the seeded layout).
  starCols: number[] = [];
  skyGates: SkyGateDef[] = [];
  skyIslands: SkyIsland[] = [];
  treasureSpots: TreasureDef[] = [];
  gearDefs: [number, number][] = [];
  bloomActive = false;
  // True once the Desert King has fallen: Scorched Sands is living glass and Prismatic Shards grow there.
  glassActive = false;
  // True once the World Engine has fallen: the hardmode ores grow in the Caverns and the Core.
  shatterActive = false;
  // Bumped on every rebuild so the survey map can cache its base image.
  revision = 0;

  private campfireFlickers: CampfireFlicker[] = [];
  private treasureFlickers: { glow: THREE.Sprite; phase: number }[] = [];
  private campfireMat: THREE.SpriteMaterial | null = null;

  constructor(
    scene: THREE.Scene, seed = DEFAULT_MAP_SEED, diff: [number, number][] = [], bloom = false, glass = false, shattered = false,
    fixedBiomes = false,
  ) {
    this.group.add(this.chunkRoot, this.propRoot, this.decorRoot, this.bloomRoot, this.mushroomRoot);
    scene.add(this.group);
    this.reset(seed, diff, bloom, glass, shattered, fixedBiomes);
  }

  reset(
    seed: number = this.seed, diff: [number, number][] = [], bloom = false, glass = false, shattered = false,
    fixedBiomes = false,
  ): void {
    const layout = getMapLayout(seed, fixedBiomes);
    this.seed = layout.seed;
    this.layout = layout;
    this.surfaceRows = [...layout.surfaceRows];
    this.starCols = [...layout.starCols];
    this.skyGates = layout.skyGates.map((g) => ({ ...g }));
    this.skyIslands = layout.skyIslands.map((isl) => ({ ...isl }));
    this.gearDefs = layout.wildGearDefs.map(([col, off]) => [col, off]);
    this.treasureSpots = buildTreasureSpots(layout);
    this.bloomActive = bloom;
    this.glassActive = glass;
    this.shatterActive = shattered;
    this.diff = new Map<number, Tile>();
    for (const [k, v] of diff) this.diff.set(k, v as Tile);
    this.generate();
    if (this.shatterActive) this.injectShatterOres();
    for (const [k, v] of this.diff) this.tiles[k] = v;
    // A save from before the caves can hold an edited (Air) cell where a climb ledge now sits.
    // Restore that ledge so the shaft stays climbable; a player's non-air build on the cell is kept.
    for (const [col, row] of CAVE_SHAFT_LEDGES) {
      const k = tileKey(col, row);
      if (this.tiles[k] === Tile.Air) { this.tiles[k] = Tile.Deepstone; this.diff.delete(k); }
    }
    this.rebuild();
    this.rebuildDecor();
    this.mushroomTime = -1;
    this.buildMushrooms();
  }

  // Hardmode ore injection: the Shattering seeds Void-Iron into the Caverns and Star-Metal into the
  // Core. Ores only replace stone that touches open air, so a vein is always visible from a tunnel.
  // The result depends only on the seed, so old saves get the same veins and no save data is spent.
  private injectShatterOres(): void {
    const stoneish = (t: Tile): boolean => t === Tile.Stone || t === Tile.Deepstone || t === Tile.Voidstone
      || t === Tile.Froststone || t === Tile.MireStone || t === Tile.Corestone;
    const exposed = (c: number, r: number): boolean => {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        if (this.getTile(c + dc, r + dr) === Tile.Air) return true;
      }
      return false;
    };
    for (let col = 1; col < WORLD_W - 1; col++) {
      for (let row = CAVERN_TOP_ROW; row < WORLD_H - 2; row++) {
        const idx = tileKey(col, row);
        const t = this.tiles[idx];
        if (!stoneish(t)) continue;
        if (!exposed(col, row)) continue;
        if (row < CORE_TOP_ROW) {
          if (fbm2(col * 0.33 + 71, row * 0.37 + 13, this.nseed(3311), 3) > 0.738) this.tiles[idx] = Tile.VoidIron;
        } else if (fbm2(col * 0.31 + 83, row * 0.35 + 29, this.nseed(3321), 3) > 0.75) {
          this.tiles[idx] = Tile.StarMetalOre;
        }
      }
    }
    // Two starter pockets so a player who just broke the seal can find each ore close to home.
    this.sprinkleShatterOre(Tile.VoidIron, VX(46), CAVERN_TOP_ROW + 3, 10);
    this.sprinkleShatterOre(Tile.StarMetalOre, VX(62), CORE_TOP_ROW + 6, 8);
  }

  // Turns nearby exposed stone into the given hardmode ore, nearest to (fromCol, fromRow) first.
  private sprinkleShatterOre(tile: Tile, fromCol: number, fromRow: number, count: number): void {
    let placed = 0;
    for (let radius = 1; radius < 40 && placed < count; radius++) {
      for (let d = -radius; d <= radius && placed < count; d++) {
        for (const [c, r] of [[fromCol + d, fromRow - radius], [fromCol + d, fromRow + radius], [fromCol - radius, fromRow + d], [fromCol + radius, fromRow + d]] as [number, number][]) {
          if (c < 1 || c >= WORLD_W - 1 || r < 1 || r >= WORLD_H - 1) continue;
          const k = tileKey(c, r);
          const t = this.tiles[k];
          if (t !== Tile.Stone && t !== Tile.Deepstone && t !== Tile.Corestone) continue;
          let open = false;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
            if (this.getTile(c + dc, r + dr) === Tile.Air) { open = true; break; }
          }
          if (!open) continue;
          this.tiles[k] = tile;
          placed++;
        }
      }
    }
  }

  setBloom(bloom: boolean): void {
    if (this.bloomActive === bloom) return;
    this.bloomActive = bloom;
    this.rebuild();
    this.rebuildDecor();
  }

  // ---------- Generation ----------

  surfaceRowFor(col: number): number {
    return this.layout.surfaceRows[clamp(Math.floor(col), 0, WORLD_W - 1)];
  }

  // Per-seed noise salt. The classic layout returns the original noise seed unchanged.
  private nseed(base: number): number {
    if (this.layout.isDefault) return base;
    return (Math.imul(base, 73856093) ^ Math.imul(this.seed + 1, 19349663)) & 0x7fffffff;
  }

  private fillTile(c: number, r: number, t: Tile): void {
    if (c < 0 || c >= WORLD_W || r < 0 || r >= WORLD_H) return;
    this.tiles[tileKey(c, r)] = t;
  }

  // A flat-floored room: air from floorRow - height to floorRow - 1, a solid floor, and solid walls and ceiling.
  private carveVault(c0: number, c1: number, floorRow: number, height: number, wall: Tile, floorTile: Tile): void {
    for (let c = c0 - 1; c <= c1 + 1; c++) {
      for (let r = floorRow - height - 1; r <= floorRow; r++) {
        if (r === floorRow) this.fillTile(c, r, floorTile);
        else if (c === c0 - 1 || c === c1 + 1 || r === floorRow - height - 1) this.fillTile(c, r, wall);
        else this.fillTile(c, r, Tile.Air);
      }
    }
  }

  private generate(): void {
    this.tiles.fill(Tile.Air);
    this.treeTiles.clear();
    this.treeCells = [];
    this.treeDefs = [];
    this.gearNodes.length = 0;
    this.treasureNodes.length = 0;

    // Surface heights and the base strata of each biome.
    for (let col = 0; col < WORLD_W; col++) {
      const h = this.surfaceRowFor(col);
      this.surfaceRows[col] = h;
      const b = biomeAtCol(col);
      for (let row = 0; row < WORLD_H; row++) {
        let t = Tile.Air;
        if (row === h) {
          // The Frostbound Peaks surface alternates snow and slick ice fields.
          t = b.id === 'verdant' ? Tile.Grass
            : b.id === 'desert' ? Tile.Sand
              : b.id === 'snow' ? (fbm2(col * 0.17 + 3, 1.3, this.nseed(271), 2) > 0.545 ? Tile.Ice : Tile.Snow)
                : b.id === 'mire' ? Tile.Mycelium
                  : b.id === 'ocean' ? Tile.Sand
                    : Tile.CorruptedCrust;
        } else if (row > h) {
          const inCore = row >= CORE_TOP_ROW + 4 && row <= WORLD_H - 5;
          if (b.id === 'verdant') {
            if (row <= h + 3) t = Tile.Dirt;
            else if (row <= CAMP_SURFACE_ROW + 19) t = Tile.Stone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          } else if (b.id === 'desert') {
            if (row <= h + 10) t = Tile.Sandstone;
            else if (row <= CAMP_SURFACE_ROW + 33) t = Tile.Stone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          } else if (b.id === 'snow') {
            if (row <= h + 2) t = Tile.Ice;
            else if (row <= CAMP_SURFACE_ROW + 40) t = Tile.Froststone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          } else if (b.id === 'mire') {
            // Mycelium sits straight on Mirestone (a brown Dirt band under it read as wooden planks).
            if (row <= CAMP_SURFACE_ROW + 37) t = Tile.MireStone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          } else if (b.id === 'ocean') {
            if (row <= h + 3) t = Tile.Sand;
            else if (row <= CAMP_SURFACE_ROW + 30) t = Tile.Stone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          } else {
            if (row <= CAMP_SURFACE_ROW + 40) t = Tile.Voidstone;
            else if (inCore) t = Tile.Corestone;
            else t = Tile.Deepstone;
          }
        }
        this.tiles[tileKey(col, row)] = t;
      }
    }

    // Ocean ends: fill the sea from the waterline down to the sea bed.
    for (const [a, z] of [[0, OCEAN_W - 1], [WORLD_W - OCEAN_W, WORLD_W - 1]] as [number, number][]) {
      for (let col = a; col <= z; col++) {
        const h = this.surfaceRows[col];
        for (let row = SEA_SURFACE_ROW; row < h; row++) this.tiles[tileKey(col, row)] = Tile.Water;
      }
    }

    // ===== Verdant Expanse: home sits in the middle, wilds spread out on both sides =====
    // Caves in the forest hills and under the Verdant wilds.
    for (let col = VERDANT_X0 + 30; col < VERDANT_X0 + VERDANT_W; col++) {
      const h = this.surfaceRows[col];
      for (let row = h + 5; row < CAMP_SURFACE_ROW + 32; row++) {
        const n = fbm2(col * 0.16 + 3.1, row * 0.22 + 1.7, this.nseed(51), 3);
        const n2 = fbm2(col * 0.07 + 10, row * 0.1 + 4, this.nseed(77), 2);
        if (n * 0.64 + n2 * 0.36 > 0.605) this.tiles[tileKey(col, row)] = Tile.Air;
      }
    }

    // Carved caves under the valley: an open shaft near the sanctuary leads to three worked chambers.
    const carveRoom = (c0: number, c1: number, floorRow: number, height: number) => {
      for (let c = c0; c <= c1; c++) {
        for (let r = floorRow - height; r < floorRow; r++) this.tiles[tileKey(c, r)] = Tile.Air;
        this.tiles[tileKey(c, floorRow)] = Tile.Deepstone;
      }
    };
    carveRoom(VX(35), VX(42), CAVE_FLOOR_A, 5);
    for (let r = this.surfaceRows[CAVE_SHAFT_COLS[0]]; r < CAVE_FLOOR_A; r++) {
      for (const c of CAVE_SHAFT_COLS) this.tiles[tileKey(c, r)] = Tile.Air;
    }
    carveRoom(VX(43), VX(47), CAVE_FLOOR_B, 3);
    carveRoom(VX(48), VX(54), CAVE_FLOOR_C, 5);
    carveRoom(VX(55), VX(59), CAVE_FLOOR_B, 4);
    carveRoom(VX(60), VX(68), CAVE_FLOOR_B, 5);

    // Ore veins through the Verdant hills and wilds.
    for (let col = VERDANT_X0 + 2; col < VERDANT_X0 + VERDANT_W - 2; col++) {
      const h = this.surfaceRows[col];
      for (let row = h + 4; row < CAMP_SURFACE_ROW + 32; row++) {
        const idx = tileKey(col, row);
        const t = this.tiles[idx];
        if (t !== Tile.Stone && t !== Tile.Deepstone) continue;
        // Copper sits in the upper layers, iron a little deeper, astral below that.
        const copperN = fbm2(col * 0.34 + 11, row * 0.34 + 4, this.nseed(91), 2);
        if (row <= CAMP_SURFACE_ROW + 11 && copperN > 0.67) { this.tiles[idx] = Tile.CopperOre; continue; }
        const ironN = fbm2(col * 0.31 + 5, row * 0.31 + 9, this.nseed(101), 2);
        if (row <= CAMP_SURFACE_ROW + 16 && ironN > 0.69) { this.tiles[idx] = Tile.IronOre; continue; }
        const astralN = fbm2(col * 0.28 + 17, row * 0.28 + 2, this.nseed(131), 2);
        if (row >= CAMP_SURFACE_ROW + 12 && astralN > 0.71) this.tiles[idx] = Tile.AstralOre;
      }
    }

    // Guaranteed ancient gear nodes (5 nodes x 2 gears = 10 gears).
    for (const [col, off] of this.gearDefs) {
      const row = this.surfaceRows[col] + off;
      this.tiles[tileKey(col, row)] = Tile.GearOre;
      this.gearNodes.push({ col, row });
    }
    // A visible copper cluster in the first hills east of camp, easy to find on the first dig.
    for (const [col, off] of [[48, 3], [49, 3], [49, 4], [50, 3], [51, 4], [51, 5], [52, 4]] as [number, number][]) {
      const c = VX(col);
      const row = this.surfaceRows[c] + off;
      this.tiles[tileKey(c, row)] = Tile.CopperOre;
    }
    // A visible astral cluster in the central hill, easy to find while digging.
    for (const [col, off] of [[45, 4], [46, 4], [46, 5], [50, 5]] as [number, number][]) {
      const c = VX(col);
      const row = this.surfaceRows[c] + off;
      this.tiles[tileKey(c, row)] = Tile.AstralOre;
    }
    for (const [col, row] of CAVE_ASTRAL) {
      this.tiles[tileKey(col, row)] = Tile.AstralOre;
    }
    // Shaft ledges are laid after the ore veins so the climb path stays clean Deepstone.
    for (const [col, row] of CAVE_SHAFT_LEDGES) this.tiles[tileKey(col, row)] = Tile.Deepstone;

    // Wooden platform helper (the Sunken Court uses it for its staggered fight platforms).
    const addPlatform = (x0: number, x1: number, row: number) => {
      for (let c = x0; c <= x1; c++) this.tiles[tileKey(c, row)] = Tile.Plank;
    };

    // Sanctuary campfire (old col 14, row 21 sits directly above the ground).
    this.tiles[tileKey(VX(14), CAMP_SURFACE_ROW - 1)] = Tile.Campfire;

    // Old Brine's fishing pond: shallow water on the flat ground just west of the camp.
    for (let col = FISHING_POND_COL0; col <= FISHING_POND_COL1; col++) {
      this.tiles[tileKey(col, CAMP_SURFACE_ROW)] = Tile.Water;
      this.tiles[tileKey(col, CAMP_SURFACE_ROW + 1)] = Tile.Water;
      this.tiles[tileKey(col, CAMP_SURFACE_ROW + 2)] = Tile.Dirt;
    }

    // Trees follow the seeded layout: classic spots for the classic seed, open wilds columns otherwise.
    this.layout.wildTreeCols.forEach((col, id) => this.addTree(col, id));

    // ===== New surface biomes: tunnels, ores and landmarks =====
    // Rolling underground tunnels in the new biomes (rows up to the Caverns roof).
    for (const b of BIOMES) {
      if (b.id === 'verdant') continue;
      for (let col = b.c0 + 1; col < b.c1; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 5; row < CAVERN_TOP_ROW; row++) {
          const n = fbm2(col * 0.15 + 7.3, row * 0.21 + 2.9, this.nseed(151), 3);
          const n2 = fbm2(col * 0.06 + 4, row * 0.09 + 8, this.nseed(177), 2);
          if (n * 0.62 + n2 * 0.38 > 0.615) this.tiles[tileKey(col, row)] = Tile.Air;
        }
      }
    }

    // Scorched Sands: dunes, Fire Ore veins and obsidian pillars.
    {
      const b = BIOMES[1];
      const bo = this.layout.biomes[b.id];
      for (let col = b.c0 + 2; col <= b.c1 - 2; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 5; row <= CAVERN_TOP_ROW + 18; row++) {
          const idx = tileKey(col, row);
          const t = this.tiles[idx];
          if (t === Tile.Air || t === Tile.Deepstone) continue;
          if (fbm2(col * 0.29 + 33, row * 0.31 + 7, this.nseed(221), 2) > 0.695) this.tiles[idx] = Tile.FireOre;
        }
      }
      for (const off of bo.pillarOffsets) {
        for (const dc of [0, 1]) {
          const col = b.c0 + off + dc;
          const h = this.surfaceRows[col];
          const height = 4 + ((off + dc * 2) % 3);
          for (let r = h - height; r < h; r++) this.tiles[tileKey(col, r)] = Tile.Obsidian;
        }
      }
      // The Sunken Court: three rows of platforms for the Desert King fight (3 tiles apart, so each row is jumpable).
      // Platform rows follow the court floor (3, 6 and 9 rows above DESERT_ARENA_ROW).
      addPlatform(DESERT_ARENA_COL0 + 10, DESERT_ARENA_COL0 + 21, DESERT_ARENA_ROW - 3);
      addPlatform(DESERT_ARENA_COL0 + 44, DESERT_ARENA_COL0 + 57, DESERT_ARENA_ROW - 3);
      addPlatform(DESERT_ARENA_COL0 + 15, DESERT_ARENA_COL0 + 29, DESERT_ARENA_ROW - 6);
      addPlatform(DESERT_ARENA_COL0 + 48, DESERT_ARENA_COL0 + 56, DESERT_ARENA_ROW - 6);
      addPlatform(DESERT_ARENA_COL0 + 11, DESERT_ARENA_COL0 + 22, DESERT_ARENA_ROW - 9);
      addPlatform(DESERT_ARENA_COL0 + 29, DESERT_ARENA_COL0 + 42, DESERT_ARENA_ROW - 9);
    }

    // Frostbound Peaks: Frost Ore veins, frozen machinery and ice spires.
    {
      const b = BIOMES[2];
      const bo = this.layout.biomes[b.id];
      for (let col = b.c0 + 2; col <= b.c1 - 2; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 4; row <= CAVERN_TOP_ROW + 18; row++) {
          const idx = tileKey(col, row);
          const t = this.tiles[idx];
          if (t === Tile.Air || t === Tile.Deepstone || t === Tile.Ice) continue;
          if (fbm2(col * 0.29 + 41, row * 0.31 + 13, this.nseed(231), 2) > 0.695) this.tiles[idx] = Tile.FrostOre;
        }
      }
      for (const off of bo.pillarOffsets) {
        const col = b.c0 + off;
        const h = this.surfaceRows[col];
        for (const [dc, dr] of [[0, 9], [1, 9], [0, 10], [-1, 11], [2, 12]] as [number, number][]) {
          const c = col + dc;
          const r = h + dr;
          if (c > 0 && c < WORLD_W - 1 && this.tiles[tileKey(c, r)] !== Tile.Air) {
            this.tiles[tileKey(c, r)] = Tile.GearOre;
            this.gearNodes.push({ col: c, row: r });
          }
        }
      }
      for (const off of bo.pillarOffsets) {
        const col = b.c0 + off;
        const h = this.surfaceRows[col];
        const height = 4 + ((off * 5) % 3);
        for (let r = h - height; r < h; r++) this.tiles[tileKey(col, r)] = Tile.Ice;
      }
    }

    // Fungal Mire: Jungle Ore veins and shallow surface ponds.
    {
      const b = BIOMES[3];
      const bo = this.layout.biomes[b.id];
      for (let col = b.c0 + 2; col <= b.c1 - 2; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 5; row <= CAVERN_TOP_ROW + 18; row++) {
          const idx = tileKey(col, row);
          const t = this.tiles[idx];
          if (t === Tile.Air || t === Tile.Deepstone) continue;
          if (fbm2(col * 0.29 + 51, row * 0.31 + 19, this.nseed(241), 2) > 0.695) this.tiles[idx] = Tile.JungleOre;
        }
      }
      for (const [a, z] of bo.pondRanges) {
        for (let col = b.c0 + a; col <= b.c0 + z; col++) {
          const h = this.surfaceRows[col];
          this.tiles[tileKey(col, h)] = Tile.Water;
          this.tiles[tileKey(col, h + 1)] = Tile.Water;
        }
      }
    }

    // Astral Scar: Corruption Shard and Astral Ore veins, plus floating rocks above the surface.
    {
      const b = BIOMES[4];
      const bo = this.layout.biomes[b.id];
      for (let col = b.c0 + 2; col <= b.c1 - 2; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 4; row <= CAVERN_TOP_ROW + 20; row++) {
          const idx = tileKey(col, row);
          const t = this.tiles[idx];
          if (t === Tile.Air || t === Tile.Deepstone) continue;
          const shard = fbm2(col * 0.29 + 61, row * 0.31 + 23, this.nseed(251), 2);
          const astral = fbm2(col * 0.27 + 71, row * 0.29 + 29, this.nseed(261), 2);
          if (shard > 0.70) this.tiles[idx] = Tile.CorruptionShard;
          else if (astral > 0.68) this.tiles[idx] = Tile.AstralOre;
        }
      }
      for (const off of bo.rockOffsets) {
        const col = b.c0 + off;
        const h = this.surfaceRows[col];
        const width = 4 + (off % 3);
        const top = h - 7 - (off % 3);
        for (let c = col; c < col + width; c++) {
          const edge = c === col || c === col + width - 1;
          for (let r = top + (edge ? 1 : 0); r <= top + 2; r++) {
            if (r > 0 && this.tiles[tileKey(c, r)] === Tile.Air) this.tiles[tileKey(c, r)] = Tile.Voidstone;
          }
        }
        this.tiles[tileKey(col + 2, top + 1)] = Tile.CorruptionShard;
      }
    }

    // ===== Zenith sky islands (all biomes) =====
    for (const isl of this.skyIslands) {
      for (let c = isl.col0 - 1; c <= isl.col1 + 1; c++) {
        const taper = c === isl.col0 - 1 || c === isl.col1 + 1;
        for (let r = isl.topRow + (taper ? 1 : 0); r <= isl.topRow + 2; r++) {
          if (r < 0 || r >= WORLD_H) continue;
          this.tiles[tileKey(c, r)] = !taper && r === isl.topRow ? Tile.SkyGrass : Tile.SkyStone;
        }
      }
      for (const [dc, dr] of [[-4, 1], [-1, 2], [3, 1], [5, 2]] as [number, number][]) {
        this.tiles[tileKey(isl.center + dc, isl.topRow + dr)] = Tile.StarMetal;
      }
    }

    // ===== Global depth: Caverns and Core =====
    // Huge open caverns with underground lakes.
    for (let col = 2; col <= WORLD_W - 3; col++) {
      for (let row = CAVERN_TOP_ROW; row < CORE_TOP_ROW; row++) {
        const n = fbm2(col * 0.052 + 2.3, row * 0.095 + 5.1, this.nseed(301), 3) * 0.68
          + fbm2(col * 0.021 + 9.7, row * 0.04 + 3.3, this.nseed(311), 2) * 0.32;
        if (n > 0.565) this.tiles[tileKey(col, row)] = Tile.Air;
      }
    }
    // Hidden vaults in the Caverns: a flat room for a treasure chest.
    for (const [vc, floorRow] of CAVERN_VAULTS) {
      this.carveVault(vc - 3, vc + 3, floorRow, 3, Tile.Deepstone, Tile.Deepstone);
    }
    for (let col = 2; col <= WORLD_W - 3; col++) {
      const waterRow = CAVERN_TOP_ROW + 38 + Math.round(
        2.2 * Math.sin(col * 0.043 + this.layout.phases[0]) + 1.2 * Math.sin(col * 0.017 + this.layout.phases[1]),
      );
      for (let row = CAVERN_TOP_ROW; row < CORE_TOP_ROW; row++) {
        const idx = tileKey(col, row);
        const t = this.tiles[idx];
        if (t === Tile.Deepstone) {
          if (fbm2(col * 0.33 + 13, row * 0.33 + 17, this.nseed(331), 2) > 0.71) this.tiles[idx] = Tile.AbyssalOre;
          else if (row >= CAVERN_TOP_ROW + 16 && fbm2(col * 0.28 + 27, row * 0.3 + 5, this.nseed(341), 2) > 0.70) this.tiles[idx] = Tile.AstralOre;
        } else if (t === Tile.Air && row >= waterRow) {
          this.tiles[idx] = Tile.Water;
        }
      }
    }

    // Core: magma chambers carved through the Corestone, with two-deep magma pools.
    for (let col = 2; col <= WORLD_W - 3; col++) {
      let magmaDepth = 0;
      for (let row = CORE_TOP_ROW + 43; row >= CORE_TOP_ROW + 4; row--) {
        const idx = tileKey(col, row);
        if (this.tiles[idx] !== Tile.Corestone) { magmaDepth = 0; continue; }
        const n = fbm2(col * 0.075 + 11.3, row * 0.13 + 4.7, this.nseed(401), 3) * 0.64
          + fbm2(col * 0.03 + 3.9, row * 0.055 + 8.1, this.nseed(411), 2) * 0.36;
        if (n > 0.60) {
          if (magmaDepth < 2) { this.tiles[idx] = Tile.Magma; magmaDepth++; }
          else this.tiles[idx] = Tile.Air;
        } else {
          magmaDepth = 0;
        }
      }
    }
    // Ignis Ore veins through the remaining Corestone.
    for (let col = 2; col <= WORLD_W - 3; col++) {
      for (let row = CORE_TOP_ROW + 4; row <= CORE_TOP_ROW + 43; row++) {
        const idx = tileKey(col, row);
        if (this.tiles[idx] !== Tile.Corestone) continue;
        if (fbm2(col * 0.31 + 43, row * 0.33 + 31, this.nseed(421), 2) > 0.695) this.tiles[idx] = Tile.IgnisOre;
      }
    }
    // Demonic halls of the Core: six-chamber vaults of Demon Brick with magma trenches
    // and a treasure chest on the centre dais.
    for (const c of CORE_HALLS) {
      const left = c - 9, right = c + 9, top = CORE_HALL_TOP, floor = CORE_HALL_FLOOR;
      for (let col = left; col <= right; col++) {
        for (let row = top; row <= floor; row++) {
          const edge = col === left || col === right || row === top || row === floor;
          this.tiles[tileKey(col, row)] = edge ? Tile.DemonBrick : Tile.Air;
        }
      }
      for (const dc of [-5, 5]) {
        for (let row = top + 1; row < floor; row++) this.tiles[tileKey(c + dc, row)] = Tile.DemonBrick;
      }
      for (const dc of [-3, 3]) this.tiles[tileKey(c + dc, top + 1)] = Tile.GearOre;
      for (const dc of [-8, -7, -6, 6, 7, 8]) this.tiles[tileKey(c + dc, floor - 1)] = Tile.Magma;
    }

    // ===== Cavern vines: they hang from cave ceilings and give rope material when cut =====
    // Terraria-style: a vine starts under a solid block, hangs through open air, and is broken tile by tile.
    for (let col = 2; col <= WORLD_W - 3; col++) {
      for (let row = 12; row < WORLD_H - 5; row++) {
        const idx = tileKey(col, row);
        if (this.tiles[idx] !== Tile.Air) continue;
        const above = this.tiles[tileKey(col, row - 1)];
        if (!SOLID_TILES[above]) continue;
        if (hash2(col, row, 607) > 0.15) continue;
        const length = 2 + Math.floor(hash2(col, row, 613) * 4);
        let grown = 0;
        for (let d = 0; d < length; d++) {
          const r = row + d;
          const i2 = tileKey(col, r);
          if (r >= WORLD_H - 4 || this.tiles[i2] !== Tile.Air) break;
          this.tiles[i2] = Tile.Vine;
          grown += 1;
        }
        // Remember the ceiling so cut strands can grow back over time.
        if (grown > 0) this.vineSpots.push({ col, row, len: grown });
      }
    }

    // Treasure chests (Verdant caves, sky islands, cavern vaults and Core halls).
    for (const t of this.treasureSpots) {
      this.tiles[tileKey(t.col, t.row)] = Tile.Treasure;
      this.treasureNodes.push({ col: t.col, row: t.row });
    }

    // ===== The Glassification: Scorched Sands turns to living glass and Prismatic Shards rise =====
    if (this.glassActive) {
      const desert = BIOMES[1];
      for (let col = desert.c0; col <= desert.c1; col++) {
        for (let row = 0; row < CAVERN_TOP_ROW; row++) {
          const idx = tileKey(col, row);
          if (this.tiles[idx] === Tile.Sand) this.tiles[idx] = Tile.Glass;
        }
      }
      // Crystal spires standing on the glass dunes.
      PRISM_SURFACE_OFFSETS.forEach((off, i) => {
        const col = desert.c0 + off;
        const h = this.surfaceRows[col];
        if (this.getTile(col, h) !== Tile.Glass) return;
        const height = 2 + (i % 2);
        for (let k = 1; k <= height; k++) {
          if (this.getTile(col, h - k) !== Tile.Air) break;
          this.tiles[tileKey(col, h - k)] = Tile.PrismaticShard;
        }
      });
      // Veins through the sandstone under the dunes.
      for (let col = desert.c0 + 1; col < desert.c1; col++) {
        const h = this.surfaceRows[col];
        for (let row = h + 2; row <= h + 9; row++) {
          const idx = tileKey(col, row);
          if (this.tiles[idx] !== Tile.Sandstone) continue;
          if (fbm2(col * 0.42 + 19, row * 0.46 + 7, this.nseed(521), 2) > 0.735) this.tiles[idx] = Tile.PrismaticShard;
        }
      }
    }

    // Solid world borders at the far left and right columns, and the bedrock floor.
    for (let row = 0; row < WORLD_H; row++) {
      this.tiles[tileKey(0, row)] = Tile.Deepstone;
      this.tiles[tileKey(WORLD_W - 1, row)] = Tile.Deepstone;
    }
    for (let col = 0; col < WORLD_W; col++) {
      this.tiles[tileKey(col, WORLD_H - 1)] = Tile.Deepstone;
      this.tiles[tileKey(col, WORLD_H - 2)] = Tile.Deepstone;
    }
    // Re-assert gear nodes after border/bedrock work.
    for (const [col, off] of this.gearDefs) {
      const row = this.surfaceRows[col] + off;
      this.tiles[tileKey(col, row)] = Tile.GearOre;
    }

    // Keep only the vine strands that survived every later pass, so cut vines grow back where they can.
    this.vineSpots.length = 0;
    for (let col = 2; col <= WORLD_W - 3; col++) {
      for (let row = 12; row < WORLD_H - 5; row++) {
        if (this.tiles[tileKey(col, row)] !== Tile.Vine) continue;
        if (!SOLID_TILES[this.tiles[tileKey(col, row - 1)]]) continue;
        let len = 0;
        while (len < 6 && this.tiles[tileKey(col, row + len)] === Tile.Vine) len++;
        this.vineSpots.push({ col, row, len });
        row += len - 1;
      }
    }
  }

  private addTree(col: number, id: number): void {
    const h = this.surfaceRows[col];
    const trunkH = 4 + (id % 3);
    const topRow = h - trunkH;
    const cells: number[] = [];
    const place = (c: number, r: number, tile: Tile, onlyAir: boolean) => {
      if (c <= 1 || c >= WORLD_W - 1 || r < 1 || r >= WORLD_H - 1) return;
      const idx = tileKey(c, r);
      if (this.tiles[idx] === Tile.Plank || this.tiles[idx] === Tile.Campfire) return;
      if (onlyAir && this.tiles[idx] !== Tile.Air) return;
      this.tiles[idx] = tile;
      cells.push(idx);
    };
    for (let i = 0; i < trunkH; i++) {
      const r = h - 1 - i;
      if (this.tiles[tileKey(col, r)] === Tile.Plank) continue;
      place(col, r, Tile.Log, false);
    }
    const canopy: [number, number][] = [
      [-2, -1], [-2, 0], [-2, 1],
      [-1, -2], [-1, -1], [-1, 0], [-1, 1], [-1, 2],
      [0, -2], [0, -1], [0, 1], [0, 2],
      [1, -2], [1, -1], [1, 1], [1, 2],
      [2, -1], [2, 0], [2, 1],
    ];
    for (const [dr, dc] of canopy) place(col + dc, topRow + dr, Tile.Leaves, true);
    if (cells.length > 0) {
      const treeId = this.treeCells.length;
      this.treeCells.push(cells);
      for (const idx of cells) this.treeTiles.set(idx, treeId);
      this.treeDefs.push({ col, id: treeId, trunkH: trunkH - 1 });
    }
  }

  // True while any log or leaf tile of the tree still stands.
  private treeAlive(id: number): boolean {
    const cells = this.treeCells[id];
    if (!cells) return false;
    for (const idx of cells) {
      const t = this.tiles[idx];
      if (t === Tile.Log || t === Tile.Leaves) return true;
    }
    return false;
  }

  // The giant mushroom that covers this world point (stem or cap), or null.
  mushroomAt(wx: number, wy: number): MushroomNode | null {
    let best: MushroomNode | null = null;
    let bestD = Infinity;
    for (const m of this.mushroomNodes) {
      if (!m.alive) continue;
      const half = Math.max(0.62, m.capR * 0.95);
      const dx = Math.abs(wx - (m.col + 0.5));
      if (dx > half) continue;
      if (wy < m.baseY - 0.15 || wy > m.baseY + m.height + m.capR * 0.62) continue;
      if (dx < bestD) { bestD = dx; best = m; }
    }
    return best;
  }

  // ---------- Queries ----------

  isInside(col: number, row: number): boolean {
    return col >= 0 && col < WORLD_W && row >= 0 && row < WORLD_H;
  }

  getTile(col: number, row: number): Tile {
    if (!this.isInside(col, row)) return Tile.Deepstone;
    return this.tiles[tileKey(col, row)] as Tile;
  }

  setTile(col: number, row: number, tile: Tile, record = true): void {
    if (!this.isInside(col, row)) return;
    const key = tileKey(col, row);
    const old = this.tiles[key] as Tile;
    this.tiles[key] = tile;
    if (record) this.diff.set(key, tile);
    if (this.treeTiles.has(key) && tile !== Tile.Log && tile !== Tile.Leaves) {
      this.treeTiles.delete(key);
    }
    if (old !== tile) {
      this.revision += 1;
      this.chunkDirty[Math.floor(col / CHUNK_COLS)] = true;
      // A tuft needs grass below it and open air above it; otherwise it would float in the air.
      this.refreshGrassDecor(col, row);
      if (old === Tile.Campfire || old === Tile.Chest || old === Tile.Treasure
        || tile === Tile.Campfire || tile === Tile.Chest || tile === Tile.Treasure) {
        this.propsDirty = true;
      }
    }
  }

  // Rows above the world top are open sky: no invisible roof stops a low gravity jump or double jump
  // at the top of the Zenith. The side walls and the floor below the world stay solid.
  private isOpenSkyRow(row: number): boolean {
    return row < 0;
  }

  isSolid(col: number, row: number): boolean {
    if (this.isOpenSkyRow(row)) return false;
    if (!this.isInside(col, row)) return true;
    return SOLID_TILES[this.tiles[tileKey(col, row)]];
  }

  isPlatform(col: number, row: number): boolean {
    if (!this.isInside(col, row)) return false;
    return PLATFORM_TILES[this.tiles[tileKey(col, row)]];
  }

  // True when the point sits on a climbable rope tile.
  isRopeAt(wx: number, wy: number): boolean {
    const col = Math.floor(wx);
    const row = yToRow(wy);
    if (!this.isInside(col, row)) return false;
    return this.tiles[tileKey(col, row)] === Tile.Rope;
  }

  solidAtWorld(wx: number, wy: number): boolean {
    const col = Math.floor(wx);
    const row = yToRow(wy);
    if (this.isOpenSkyRow(row)) return false;
    if (!this.isInside(col, row)) return true;
    return SOLID_TILES[this.tiles[tileKey(col, row)]];
  }

  // True when a point is solid or covered by a background tree (trunk or canopy). Movement passes
  // through trees, but they stop projectiles and break ranged line of sight just like solid ground.
  blocksShotAt(wx: number, wy: number): boolean {
    const col = Math.floor(wx);
    const row = yToRow(wy);
    if (this.isOpenSkyRow(row)) return false;
    if (!this.isInside(col, row)) return true;
    const t = this.tiles[tileKey(col, row)];
    return SOLID_TILES[t] || BG_TILES[t];
  }

  // Axis-aligned rectangle test. x,y = lower-left corner; w,h = size.
  solidRect(x: number, y: number, w: number, h: number): boolean {
    const eps = 0.0001;
    const c0 = Math.floor(x + eps);
    const c1 = Math.floor(x + w - eps);
    const r0 = yToRow(y + h - eps);
    const r1 = yToRow(y + eps);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.isSolid(c, r)) return true;
      }
    }
    return false;
  }

  treeIdAt(col: number, row: number): number | undefined {
    return this.treeTiles.get(tileKey(col, row));
  }

  // Returns the top Y of the first floor below (x,y), or null if none within maxDrop.
  floorBelow(x: number, y: number, maxDrop = 8): number | null {
    const col = Math.floor(x);
    const startRow = Math.max(0, yToRow(y) + 1);
    for (let row = startRow; row < Math.min(WORLD_H, startRow + maxDrop); row++) {
      if (this.isSolid(col, row) || this.isPlatform(col, row)) return rowTopY(row);
    }
    return null;
  }

  campfireNear(x: number, y: number, radius: number): { col: number; row: number; x: number; y: number } | null {
    const c0 = Math.max(0, Math.floor(x - radius));
    const c1 = Math.min(WORLD_W - 1, Math.floor(x + radius));
    const r0 = Math.max(0, yToRow(y + radius));
    const r1 = Math.min(WORLD_H - 1, yToRow(y - radius));
    let best: { col: number; row: number; x: number; y: number } | null = null;
    let bestD = radius * radius;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.getTile(c, r) !== Tile.Campfire) continue;
        const cx = c + 0.5;
        const cy = rowCenterY(r) - 0.2;
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if (d <= bestD) { bestD = d; best = { col: c, row: r, x: cx, y: cy }; }
      }
    }
    return best;
  }

  // Nearest tile of a given type around a world point (uses cell centers).
  nearestTile(x: number, y: number, radius: number, tile: Tile): { col: number; row: number; key: number; x: number; y: number } | null {
    const c0 = Math.max(0, Math.floor(x - radius));
    const c1 = Math.min(WORLD_W - 1, Math.floor(x + radius));
    const r0 = Math.max(0, yToRow(y + radius));
    const r1 = Math.min(WORLD_H - 1, yToRow(y - radius));
    let best: { col: number; row: number; key: number; x: number; y: number } | null = null;
    let bestD = radius * radius;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.getTile(c, r) !== tile) continue;
        const cx = c + 0.5;
        const cy = rowCenterY(r);
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if (d <= bestD) { bestD = d; best = { col: c, row: r, key: tileKey(c, r), x: cx, y: cy }; }
      }
    }
    return best;
  }

  // Finds the loot table for a treasure chest at this cell (sky vaults move with the seeded layout).
  treasureAt(col: number, row: number): TreasureDef | undefined {
    return this.treasureSpots.find((t) => t.col === col && t.row === row);
  }

  // Cells kept clear of player-built blocks so NPCs, spawn and the Sky Gates stay usable.
  isReservedCell(col: number, row: number): boolean {
    if (col <= 1 || col >= WORLD_W - 2) return true;
    if (col >= VX(16) && col <= VX(23) && row >= CAMP_SURFACE_ROW - 2 && row <= CAMP_SURFACE_ROW - 1) return true;
    // Old Brine's pond, his bank and the ground above the water stay clear of player blocks.
    if (col >= FISHING_POND_COL0 - 2 && col <= FISHING_POND_COL1 + 4
      && row >= CAMP_SURFACE_ROW - 3 && row <= CAMP_SURFACE_ROW - 1) return true;
    for (const g of this.skyGates) {
      const sy = this.surfaceRows[g.col];
      if (Math.abs(col - g.col) <= 1 && row >= sy - 4 && row <= sy - 1) return true;
      if (Math.abs(col - g.landingCol) <= 2 && row >= g.landingRow - 3 && row <= g.landingRow - 1) return true;
    }
    return false;
  }

  // True when a solid tile or a tree canopy sits within `depth` rows above the cell (shelter from surface hazards).
  hasRoof(col: number, row: number, depth = 6): boolean {
    if (col < 0 || col >= WORLD_W) return false;
    for (let r = row - 1; r >= Math.max(0, row - depth); r--) {
      const t = this.tiles[tileKey(col, r)];
      if (SOLID_TILES[t] || t === Tile.Leaves) return true;
    }
    return false;
  }

  // The solid tile directly under a point at foot height (used for slippery ice).
  standingTile(x: number, y: number): Tile {
    const col = Math.floor(x);
    const row = yToRow(Math.max(0, y - 0.08));
    if (!this.isInside(col, row)) return Tile.Air;
    return this.tiles[tileKey(col, row)] as Tile;
  }

  isSlipperyAt(x: number, y: number): boolean {
    return this.standingTile(x, y) === Tile.Ice;
  }

  private tileAtPoint(x: number, y: number): Tile {
    const col = Math.floor(x);
    const row = yToRow(y);
    if (!this.isInside(col, row)) return Tile.Air;
    return this.tiles[tileKey(col, row)] as Tile;
  }

  isWaterAt(x: number, y: number): boolean {
    return this.tileAtPoint(x, y) === Tile.Water;
  }

  isMagmaAt(x: number, y: number): boolean {
    return this.tileAtPoint(x, y) === Tile.Magma;
  }

  // The liquid at a point, with the Y of the top surface of its column (null when the point is dry).
  liquidInfo(x: number, y: number): LiquidInfo | null {
    const col = Math.floor(x);
    let row = yToRow(y);
    if (!this.isInside(col, row)) return null;
    const t = this.tiles[tileKey(col, row)] as Tile;
    if (t !== Tile.Water && t !== Tile.Magma) return null;
    while (row > 0 && this.tiles[tileKey(col, row - 1)] === t) row--;
    return { kind: t === Tile.Water ? 'water' : 'magma', surfaceY: rowTopY(row) };
  }

  // ---------- Rendering ----------

  // Rebuilds every tile chunk and prop sprite. Called after a reset or a Bloom change.
  rebuild(): void {
    this.revision += 1;
    if (this.chunks.length !== CHUNK_COUNT) {
      this.chunkRoot.clear();
      this.chunks = [];
      this.chunkDirty = new Array<boolean>(CHUNK_COUNT).fill(false);
    }
    for (let ci = 0; ci < CHUNK_COUNT; ci++) {
      this.buildChunk(ci);
      this.chunkDirty[ci] = false;
    }
    this.rebuildProps();
  }

  private buildChunk(ci: number): void {
    let ch = this.chunks[ci];
    if (!ch) {
      const group = new THREE.Group();
      const bg = new THREE.Group();
      const fg = new THREE.Group();
      group.add(bg, fg);
      this.chunkRoot.add(group);
      ch = { group, bg, fg };
      this.chunks[ci] = ch;
    }
    for (const g of [ch.bg, ch.fg]) {
      g.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
      g.clear();
    }
    const c0 = ci * CHUNK_COLS;
    const c1 = Math.min(WORLD_W, c0 + CHUNK_COLS);
    const buckets = new Map<Tile, TileInstance[]>();
    for (let row = 0; row < WORLD_H; row++) {
      for (let col = c0; col < c1; col++) {
        const t = this.tiles[tileKey(col, row)] as Tile;
        // Trees are drawn as smooth 3D props below, not as blocky background tiles.
        if (t === Tile.Air || t === Tile.Campfire || t === Tile.Chest || t === Tile.Treasure || t === Tile.Log || t === Tile.Leaves) continue;
        let bucket = buckets.get(t);
        if (!bucket) { bucket = []; buckets.set(t, bucket); }
        const v = hash2(col, row, 31);
        const shade = 0.9 + v * 0.14;
        let r = shade, g = shade, b = shade;
        if (t === Tile.AstralOre) {
          r = 1.0; g = 1.0; b = 1.0;
        } else if (t === Tile.Grass) {
          r = 0.94 + v * 0.1; g = 0.96 + v * 0.08; b = 0.96 + v * 0.08;
        } else if (t === Tile.Snow || t === Tile.Sand || t === Tile.SkyGrass || t === Tile.Mycelium || t === Tile.CorruptedCrust) {
          r = 0.97 + v * 0.06; g = 0.97 + v * 0.05; b = 0.97 + v * 0.05;
        } else if (t === Tile.Glass) {
          r = 0.94 + v * 0.12; g = 0.96 + v * 0.1; b = 1.0;
        } else if (t === Tile.PrismaticShard) {
          r = 0.97 + v * 0.08; g = 0.97 + v * 0.06; b = 1.0;
        }
        if (BG_TILES[t]) {
          r *= BG_TINT[0]; g *= BG_TINT[1]; b *= BG_TINT[2];
        }
        bucket.push({ col, row, r, g, b });
      }
    }

    for (const [tile, list] of buckets) {
      const isPlank = tile === Tile.Plank;
      const isLiquid = tile === Tile.Magma || tile === Tile.Water;
      const isRope = tile === Tile.Rope;
      const isVine = tile === Tile.Vine;
      const isBg = BG_TILES[tile];
      const mesh = new THREE.InstancedMesh(
        isRope ? ROPE_BOX : isVine ? VINE_BOX : isPlank ? PLANK_BOX : isLiquid ? LIQUID_BOX : TILE_BOX,
        getTileMaterial(tile, this.bloomActive),
        list.length,
      );
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      let i = 0;
      for (const inst of list) {
        if (isPlank) {
          dummy.position.set(inst.col + 0.5, rowTopY(inst.row) - 0.13, -0.41);
          dummy.scale.set(1, 1, 1);
        } else if (isRope || isVine) {
          dummy.position.set(inst.col + 0.5, rowCenterY(inst.row), CLIMB_TILE_Z);
          dummy.scale.set(1, 1, 1);
        } else if (isLiquid) {
          dummy.position.set(inst.col + 0.5, rowTopY(inst.row) - 0.4, -0.43);
        } else if (isBg) {
          dummy.position.set(inst.col + 0.5, rowCenterY(inst.row), BG_TILE_Z);
        } else {
          dummy.position.set(inst.col + 0.5, rowCenterY(inst.row), -0.44);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setRGB(inst.r, inst.g, inst.b);
        mesh.setColorAt(i, color);
        i++;
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      (isBg ? ch.bg : ch.fg).add(mesh);
    }
    // Smooth 3D trees for every standing tree in this chunk (still felled through their tiles).
    for (const def of this.treeDefs) {
      if (def.col < c0 || def.col >= c1) continue;
      if (!this.treeAlive(def.id)) continue;
      ch.bg.add(buildTreeMesh(def.col, def.id, def.trunkH, this.bloomActive, rowTopY(this.surfaceRows[def.col])));
    }
    ch.group.visible = !this.chunksVisible || this.chunkVisible[ci];
  }

  // Shows only the tile chunks near the camera. Called by the camera update.
  updateVisibility(camX: number, halfW: number): void {
    const margin = 12;
    const first = clamp(Math.floor((camX - halfW - margin) / CHUNK_COLS), 0, CHUNK_COUNT - 1);
    const last = clamp(Math.floor((camX + halfW + margin) / CHUNK_COLS), 0, CHUNK_COUNT - 1);
    this.chunksVisible = true;
    for (let ci = 0; ci < CHUNK_COUNT; ci++) {
      const vis = ci >= first && ci <= last;
      this.chunkVisible[ci] = vis;
      const ch = this.chunks[ci];
      if (ch) ch.group.visible = vis;
    }
  }

  // Campfire, chest and treasure sprites sit in their own small root, so they rebuild without touching tiles.
  private rebuildProps(): void {
    this.propRoot.clear();
    this.campfireFlickers = [];
    this.treasureFlickers = [];
    if (!this.campfireMat) {
      const set = getTileTextureSet(this.bloomActive);
      this.campfireMat = new THREE.SpriteMaterial({
        map: set.campfire, transparent: true, alphaTest: 0.08, depthWrite: false, toneMapped: false,
      });
    } else {
      this.campfireMat.map = getTileTextureSet(this.bloomActive).campfire;
      this.campfireMat.needsUpdate = true;
    }
    for (let row = 0; row < WORLD_H; row++) {
      for (let col = 0; col < WORLD_W; col++) {
        const t = this.tiles[tileKey(col, row)] as Tile;
        if (t === Tile.Campfire) {
          const sprite = new THREE.Sprite(this.campfireMat);
          const cx = col + 0.5;
          const cy = rowCenterY(row) - 0.02;
          sprite.position.set(cx, cy, 0.36);
          sprite.scale.set(1.3, 1.3, 1);
          this.propRoot.add(sprite);
          const glow = makeGlowSprite('#ff9a3c', 2.3, 0.36);
          glow.position.set(cx, cy + 0.12, 0.3);
          this.propRoot.add(glow);
          this.campfireFlickers.push({ glow, baseScale: 2.3, phase: hash2(col, row, 9) * 6 });
        } else if (t === Tile.Chest) {
          const prop = createChestProp();
          prop.position.set(col + 0.5, rowCenterY(row) - 0.5, 0.12);
          this.propRoot.add(prop);
        } else if (t === Tile.Treasure) {
          const prop = createTreasureProp();
          prop.group.position.set(col + 0.5, rowCenterY(row) - 0.5, 0.12);
          this.propRoot.add(prop.group);
          this.treasureFlickers.push({ glow: prop.glow, phase: hash2(col, row, 7) * 6 });
        }
      }
    }
  }

  // Removes any grass tuft in this column whose grass block is gone or covered (rows: the changed
  // cell and the cell directly below it, whose tuft sits on top of it).
  private refreshGrassDecor(col: number, row: number): void {
    const list = this.grassTufts.get(col);
    if (!list) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      if (t.row !== row && t.row !== row + 1) continue;
      const ok = this.getTile(col, t.row) === Tile.Grass && this.getTile(col, t.row - 1) === Tile.Air;
      if (ok) continue;
      t.root.remove(t.sprite);
      list.splice(i, 1);
    }
    if (list.length === 0) this.grassTufts.delete(col);
  }

  private addGrassTuft(col: number, row: number, sprite: THREE.Sprite, root: THREE.Group): void {
    let list = this.grassTufts.get(col);
    if (!list) { list = []; this.grassTufts.set(col, list); }
    list.push({ row, sprite, root });
  }

  private rebuildDecor(): void {
    this.decorRoot.clear();
    this.bloomRoot.clear();
    this.grassTufts.clear();

    for (let col = 2; col < WORLD_W - 2; col++) {
      const row = this.surfaceRows[col];
      if (this.getTile(col, row) !== Tile.Grass) continue;
      if (this.getTile(col, row - 1) !== Tile.Air) continue;
      const v = hash2(col, 3, 41);
      if (v > 0.62) continue;
      if (col >= VX(12) && col <= VX(23)) continue;
      const variant = hash2(col, 7, 43) > 0.55 ? 1 : 0;
      const map = getTuftTexture(variant, this.bloomActive);
      const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.1, toneMapped: false });
      const spr = new THREE.Sprite(mat);
      const s = 0.62 + hash2(col, 5, 47) * 0.35;
      spr.scale.set(s * 0.9, s, 1);
      spr.position.set(col + 0.2 + hash2(col, 9, 53) * 0.6, rowTopY(row) + s * 0.42, 0.14);
      this.decorRoot.add(spr);
      this.addGrassTuft(col, row, spr, this.decorRoot);
    }

    for (const col of [VX(43), VX(47), VX(58)]) {
      this.addCrystalCluster(col, this.surfaceRows[col], '#63eef5', '#35d7ea', '#5be7ff');
    }

    // New biome landmarks: glowing crystal clusters and the giant mushrooms of the Fungal Mire.
    const crystalPalettes: Record<string, [string, string, string]> = {
      desert: ['#ffb056', '#ff7a2a', '#ffb056'],
      snow: ['#bfeaff', '#4fb6e8', '#8fd8ff'],
      mire: ['#c58cff', '#7a4ad8', '#c08cff'],
      astral: ['#ff8cec', '#ff4ecb', '#ff8ed8'],
    };
    for (const b of BIOMES) {
      if (b.id === 'verdant') continue;
      const [c, e, gcol] = crystalPalettes[b.id];
      const bo = this.layout.biomes[b.id];
      for (const off of bo.crystalOffsets) {
        const col = b.c0 + off;
        this.addCrystalCluster(col, this.surfaceRows[col], c, e, gcol);
      }
    }
    // Sky islands: a pale crystal spire on every island except the gate landings and vault islands.
    for (const isl of this.skyIslands) {
      if (isl.gate) continue;
      if (this.treasureSpots.some((t) => t.col === isl.center && t.row === isl.topRow - 1)) continue;
      this.addCrystalCluster(isl.center, isl.topRow, '#bfe0ff', '#6fa8ff', '#9fd0ff');
    }

    // Warm glow at the cave mouth in the western wilds so the shaft is easy to spot.
    const mouthCol = CAVE_SHAFT_COLS[0];
    const mouthCx = (CAVE_SHAFT_COLS[0] + CAVE_SHAFT_COLS[CAVE_SHAFT_COLS.length - 1] + 1) / 2;
    const mouthRow = this.surfaceRows[mouthCol];
    if (this.getTile(mouthCol, mouthRow) === Tile.Air) {
      const glow = makeGlowSprite('#ffb056', 3.0, 0.42);
      glow.position.set(mouthCx, rowTopY(mouthRow) + 0.2, 0.32);
      this.decorRoot.add(glow);
    }

    this.buildSanctuaryDecor();

    if (this.bloomActive) {
      for (let col = 4; col < WORLD_W - 4; col += 3) {
        const row = this.surfaceRows[col];
        if (this.getTile(col, row) !== Tile.Grass || this.getTile(col, row - 1) !== Tile.Air) continue;
        const v = hash2(col, 13, 91);
        const map = getTuftTexture(1, true);
        const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.1, toneMapped: false });
        const spr = new THREE.Sprite(mat);
        const s = 0.75 + v * 0.45;
        spr.scale.set(s * 0.95, s, 1);
        spr.position.set(col + 0.5, rowTopY(row) + s * 0.45, 0.2);
        this.bloomRoot.add(spr);
        this.addGrassTuft(col, row, spr, this.bloomRoot);
        if (v > 0.45) {
          const glow = makeGlowSprite(v > 0.72 ? '#ff8ed8' : '#ffe38c', 1.5, 0.28);
          glow.position.set(col + 0.5, rowTopY(row) + 0.45, 0.16);
          this.bloomRoot.add(glow);
        }
      }
    }

    // The Glassification: prismatic shimmer and little glass sprigs across the glassified dunes.
    if (this.glassActive) {
      const desert = BIOMES[1];
      for (let col = desert.c0; col <= desert.c1; col += 4) {
        const row = this.surfaceRows[col];
        if (this.getTile(col, row) !== Tile.Glass || this.getTile(col, row - 1) !== Tile.Air) continue;
        const v = hash2(col, 23, 97);
        const glow = makeGlowSprite(v > 0.55 ? '#ffd9f2' : '#8fefff', 1.4 + v * 0.9, 0.2 + v * 0.16);
        glow.position.set(col + 0.5, rowTopY(row) + 0.4, 0.16);
        this.bloomRoot.add(glow);
        if (v < 0.12) this.addGlassSprig(col, row, hash2(col, 29, 101));
      }
    }
  }

  private addGlassSprig(col: number, groundRow: number, seed: number): void {
    const group = new THREE.Group();
    const colors: [string, string][] = [['#9ff4ff', '#3fc8ea'], ['#ffd9f2', '#e878c0'], ['#fff0b8', '#e8b24a']];
    for (let i = 0; i < 3; i++) {
      const [c, e] = colors[(i + Math.floor(seed * 5)) % colors.length];
      const mat = new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: 1.5, roughness: 0.28, metalness: 0.15 });
      const h = 0.3 + i * 0.16 + seed * 0.12;
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.08 + i * 0.012, h, 5), mat);
      mesh.position.set((i - 1) * 0.13, h / 2, 0);
      mesh.rotation.z = (i - 1) * 0.2;
      group.add(mesh);
    }
    group.position.set(col + 0.5, rowTopY(groundRow), 0.3);
    this.bloomRoot.add(group);
  }

  private addCrystalCluster(col: number, groundRow: number, color: string, emissive: string, glowColor: string): void {
    if (this.getTile(col, groundRow - 1) !== Tile.Air) return;
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color, emissive, emissiveIntensity: 1.3, roughness: 0.3, metalness: 0.1,
    });
    for (let i = 0; i < 3; i++) {
      const h = 0.35 + i * 0.17;
      const geo = new THREE.ConeGeometry(0.12 + i * 0.015, h, 5);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((i - 1) * 0.2, h / 2, 0);
      mesh.rotation.z = (i - 1) * 0.22;
      group.add(mesh);
    }
    group.position.set(col + 0.55, rowTopY(groundRow), 0.3);
    this.decorRoot.add(group);
    const glow = makeGlowSprite(glowColor, 1.5, 0.35);
    glow.position.copy(group.position).add(new THREE.Vector3(0, 0.4, -0.05));
    this.decorRoot.add(glow);
  }

  // Giant mushrooms of the Fungal Mire. They come in many sizes and can be mined, then regrow.
  private buildMushrooms(): void {
    this.mushroomRoot.clear();
    this.mushroomNodes = [];
    const b = BIOMES[3];
    if (!b || b.id !== 'mire') return;
    const bo = this.layout.biomes[b.id];
    const capPalettes: [string, string][] = [['#c94a8c', '#ff6ec7'], ['#2f9a8c', '#4fe8d0'], ['#d8842e', '#ffb45a'], ['#7a5cd8', '#b08cff']];
    bo.shroomOffsets.forEach((off, i) => {
      const col = b.c0 + off;
      const groundRow = this.surfaceRows[col];
      if (this.getTile(col, groundRow) !== Tile.Mycelium) return;
      if (this.getTile(col, groundRow - 1) !== Tile.Air) return;
      const h1 = hash2(col, 3, 201);
      const h2 = hash2(col, 5, 203);
      const height = 2.1 + h1 * 5.1;                      // short toadstools up to tall giants
      const capR = 0.78 + h2 * 1.15 + height * 0.09;       // taller stems carry wider caps
      const [cc, cg] = capPalettes[i % capPalettes.length];
      const built = buildGiantMushroomMesh(height, capR, cc, cg, col);
      const baseY = rowTopY(groundRow);
      built.group.position.set(col + 0.5, baseY, 0.34);
      this.mushroomRoot.add(built.group);
      this.mushroomNodes.push({
        col, groundRow, baseY, height, capR, capColor: cc, capGlow: cg,
        group: built.group, glow: built.glow, phase: hash2(col, 9, 205) * 6.283,
        alive: true, respawn: 0, grow: 1,
      });
    });
  }

  private updateMushrooms(time: number): void {
    if (this.mushroomNodes.length === 0) return;
    const dt = this.mushroomTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.mushroomTime));
    this.mushroomTime = time;
    for (const m of this.mushroomNodes) {
      if (m.alive) {
        if (m.grow < 1) {
          m.grow = Math.min(1, m.grow + dt / 0.9);
          const s = 0.15 + 0.85 * (1 - (1 - m.grow) ** 3);
          m.group.scale.set(s, s, s);
        }
        (m.glow.material as THREE.SpriteMaterial).opacity = 0.22 + 0.08 * Math.sin(time * 2.4 + m.phase);
      } else {
        m.respawn = Math.max(0, m.respawn - dt);
        if (m.respawn <= 0) {
          m.alive = true;
          m.grow = 0.05;
          m.group.scale.set(0.15, 0.15, 0.15);
          m.group.visible = true;
        }
      }
    }
  }

  private buildSanctuaryDecor(): void {
    const ground = rowTopY(CAMP_SURFACE_ROW);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6a4632', roughness: 0.9 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#c49a56', roughness: 0.45, metalness: 0.6 });
    const clothMat = new THREE.MeshStandardMaterial({
      color: '#1c7c84', roughness: 0.85, emissive: '#0c3d45', emissiveIntensity: 0.6, side: THREE.DoubleSide,
    });
    const clothMatB = new THREE.MeshStandardMaterial({
      color: '#33518a', roughness: 0.85, emissive: '#17264d', emissiveIntensity: 0.6, side: THREE.DoubleSide,
    });
    for (const [x, mat, flip] of [[VX(9.4), clothMat, 1], [VX(25.4), clothMatB, -1]] as [number, THREE.Material, number][]) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.0, 8), woodMat);
      pole.position.y = 2.0;
      g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), woodMat);
      arm.position.set(flip * 0.35, 3.7, 0);
      g.add(arm);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.55), mat);
      banner.position.set(flip * 0.58, 2.85, 0.04);
      banner.rotation.z = flip * 0.025;
      g.add(banner);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), new THREE.MeshStandardMaterial({
        color: '#8ef7ff', emissive: '#62e9ff', emissiveIntensity: 2.2, roughness: 0.3,
      }));
      gem.position.set(flip * 0.58, 2.95, 0.12);
      g.add(gem);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), metalMat);
      cap.position.y = 4.06;
      g.add(cap);
      const lantern = makeGlowSprite('#ffb056', 1.8, 0.42);
      lantern.position.set(flip * 0.8, 3.5, 0.1);
      g.add(lantern);
      g.position.set(x, ground, 0.25);
      this.decorRoot.add(g);
    }
  }

  update(time: number): void {
    this.updateMushrooms(time);
    if (this.chunkDirty.length === CHUNK_COUNT) {
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        if (this.chunkDirty[ci]) { this.buildChunk(ci); this.chunkDirty[ci] = false; }
      }
    }
    if (this.propsDirty) { this.propsDirty = false; this.rebuildProps(); }
    for (const f of this.campfireFlickers) {
      const k = 0.9 + 0.12 * Math.sin(time * 8.5 + f.phase) + 0.06 * Math.sin(time * 17.3 + f.phase * 2.1);
      f.glow.scale.set(f.baseScale * k, f.baseScale * k * 1.08, 1);
      (f.glow.material as THREE.SpriteMaterial).opacity = 0.3 + 0.1 * Math.sin(time * 11 + f.phase);
    }
    for (const t of this.treasureFlickers) {
      const k = 1 + 0.1 * Math.sin(time * 3.2 + t.phase);
      t.glow.scale.set(2.4 * k, 2.4 * k, 1);
      (t.glow.material as THREE.SpriteMaterial).opacity = 0.34 + 0.1 * Math.sin(time * 4.1 + t.phase);
    }
  }

  remainingGearNodes(): { col: number; row: number }[] {
    return this.gearNodes.filter((g) => this.getTile(g.col, g.row) === Tile.GearOre);
  }

  remainingTreasureNodes(): { col: number; row: number }[] {
    return this.treasureNodes.filter((t) => this.getTile(t.col, t.row) === Tile.Treasure);
  }
}
