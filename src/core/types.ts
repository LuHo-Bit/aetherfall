// Shared types, constants and lookup tables for Aetherfall.
// The world keeps the original Verdant Expanse on the west (cols 0-111) and adds four surface biomes to the east.
// Vertically it keeps the original surface rows and adds the Zenith sky above them and the Caverns and Core below.
export const WORLD_W = 512;
export const WORLD_H = 128;
// Sizes of the first (Verdant-only) world, used to migrate older saves and keep its generation identical.
export const LEGACY_WORLD_W = 112;
export const LEGACY_WORLD_H = 48;
// Zenith sky: rows 0..17. Surface islands float in rows 4..11.
export const ZENITH_ROWS = 18;
// Highest player y that a save keeps: the open sky above the Zenith lets a double jump rise this far.
export const PLAYER_MAX_Y = WORLD_H + 16;
export const ZENITH_LOW_GRAVITY_Y = WORLD_H - 12;
export const ARENA_SKY_Y = 118; // top of the Verdant sky island floating above the boss arena (row 10)
// Depth strata below the surface.
export const CAVERN_TOP_ROW = 58;
export const CORE_TOP_ROW = 92;

export const CAMP_SURFACE_ROW = 22;
export const ARENA_SURFACE_ROW = 23;
export const SANCTUARY_X = 14.5;
export const POT_X = 11.6;
export const ALEMBIC_X = 24.3;
export const SPAWN_X = 12.5;
export const SPAWN_Y = WORLD_H - CAMP_SURFACE_ROW; // top surface of the camp ground

export const ALTAR_X = 89.5;
export const ARENA_GROUND_Y = WORLD_H - ARENA_SURFACE_ROW; // 25
export const ARENA_LEFT = 69.5;
export const ARENA_RIGHT = 109.5;

export const BOSS_NAME = 'Overgrown Warden';
export const BOSS_MAX_HP = 2500;

// Scorched Sands: the Sunken Court, the arena of the Desert King (cols 143-183, flat surface row 23).
export const DESERT_ARENA_COL0 = 143;
export const DESERT_ARENA_COL1 = 183;
export const DESERT_ARENA_ROW = 23;
export const DESERT_ARENA_GROUND_Y = WORLD_H - DESERT_ARENA_ROW; // 105
export const DESERT_ARENA_LEFT = DESERT_ARENA_COL0 + 0.5; // 143.5
export const DESERT_ARENA_RIGHT = DESERT_ARENA_COL1 + 0.5; // 183.5
export const DESERT_THRONE_X = 176.5;
export const DESERT_KING_NAME = 'Desert King';
export const DESERT_KING_MAX_HP = 3600;

export const SAVE_KEY = 'aetherfall-save-v2';
export const SAVE_VERSION = 3;

export const RECIPE = { gears: 10, wood: 50, fallenStars: 1 } as const;

export enum Tile {
  Air = 0,
  Dirt = 1,
  Grass = 2,
  Stone = 3,
  Deepstone = 4,
  IronOre = 5,
  AstralOre = 6,
  GearOre = 7,
  Log = 8,
  Leaves = 9,
  Plank = 10,
  Campfire = 11,
  Chest = 12,
  Treasure = 13,
  // Scorched Sands
  Sand = 14,
  Sandstone = 15,
  Obsidian = 16,
  FireOre = 17,
  // Frostbound Peaks
  Snow = 18,
  Ice = 19,
  Froststone = 20,
  FrostOre = 21,
  // Fungal Mire
  Mycelium = 22,
  MireStone = 23,
  JungleOre = 24,
  // Astral Scar
  Voidstone = 25,
  CorruptedCrust = 26,
  CorruptionShard = 27,
  // Zenith sky islands
  SkyGrass = 28,
  SkyStone = 29,
  StarMetal = 30,
  // Caverns and Core
  AbyssalOre = 31,
  Corestone = 32,
  IgnisOre = 33,
  DemonBrick = 34,
  Magma = 35,
  Water = 36,
  // The Glassification
  Glass = 37,
  PrismaticShard = 38,
}

export const TILE_COUNT = 39;

export const TILE_NAMES: Record<Tile, string> = {
  [Tile.Air]: 'Air',
  [Tile.Dirt]: 'Dirt',
  [Tile.Grass]: 'Grass',
  [Tile.Stone]: 'Stone',
  [Tile.Deepstone]: 'Deepstone',
  [Tile.IronOre]: 'Iron Ore',
  [Tile.AstralOre]: 'Astral Ore',
  [Tile.GearOre]: 'Ancient Gear',
  [Tile.Log]: 'Ancient Log',
  [Tile.Leaves]: 'Astral Leaves',
  [Tile.Plank]: 'Wooden Platform',
  [Tile.Campfire]: 'Campfire',
  [Tile.Chest]: 'Storage Chest',
  [Tile.Treasure]: 'Treasure Chest',
  [Tile.Sand]: 'Sand',
  [Tile.Sandstone]: 'Sandstone',
  [Tile.Obsidian]: 'Obsidian',
  [Tile.FireOre]: 'Fire Ore',
  [Tile.Snow]: 'Snow',
  [Tile.Ice]: 'Ice',
  [Tile.Froststone]: 'Froststone',
  [Tile.FrostOre]: 'Frost Ore',
  [Tile.Mycelium]: 'Mycelium',
  [Tile.MireStone]: 'Mire Stone',
  [Tile.JungleOre]: 'Jungle Ore',
  [Tile.Voidstone]: 'Voidstone',
  [Tile.CorruptedCrust]: 'Astral Crust',
  [Tile.CorruptionShard]: 'Corruption Shard',
  [Tile.SkyGrass]: 'Sky Grass',
  [Tile.SkyStone]: 'Skystone',
  [Tile.StarMetal]: 'Star Metal',
  [Tile.AbyssalOre]: 'Abyssal Ore',
  [Tile.Corestone]: 'Corestone',
  [Tile.IgnisOre]: 'Ignis Ore',
  [Tile.DemonBrick]: 'Demon Brick',
  [Tile.Magma]: 'Magma',
  [Tile.Water]: 'Water',
  [Tile.Glass]: 'Living Glass',
  [Tile.PrismaticShard]: 'Prismatic Shard',
};

// Minimum pickaxe power needed to break a tile. Pickaxe power = 2 + upgrade level.
export const TILE_HARDNESS: Record<Tile, number> = {
  [Tile.Air]: 99,
  [Tile.Dirt]: 0,
  [Tile.Grass]: 0,
  [Tile.Stone]: 1,
  [Tile.Deepstone]: 3,
  [Tile.IronOre]: 1,
  [Tile.AstralOre]: 2,
  [Tile.GearOre]: 1,
  [Tile.Log]: 0,
  [Tile.Leaves]: 0,
  [Tile.Plank]: 0,
  [Tile.Campfire]: 0,
  [Tile.Chest]: 0,
  [Tile.Treasure]: 99,
  [Tile.Sand]: 0,
  [Tile.Sandstone]: 1,
  [Tile.Obsidian]: 3,
  [Tile.FireOre]: 2,
  [Tile.Snow]: 0,
  [Tile.Ice]: 1,
  [Tile.Froststone]: 1,
  [Tile.FrostOre]: 2,
  [Tile.Mycelium]: 0,
  [Tile.MireStone]: 1,
  [Tile.JungleOre]: 2,
  [Tile.Voidstone]: 2,
  [Tile.CorruptedCrust]: 0,
  [Tile.CorruptionShard]: 2,
  [Tile.SkyGrass]: 0,
  [Tile.SkyStone]: 1,
  [Tile.StarMetal]: 3,
  [Tile.AbyssalOre]: 3,
  [Tile.Corestone]: 2,
  [Tile.IgnisOre]: 4,
  [Tile.DemonBrick]: 3,
  [Tile.Magma]: 99,
  [Tile.Water]: 99,
  [Tile.Glass]: 1,
  [Tile.PrismaticShard]: 2,
};

// Two layers: foreground tiles fill the playfield and block movement. Background tiles (tree trunks
// and canopies, Terraria-style) stand behind the player and never collide, but they still give cover:
// they stop projectiles, block ranged line of sight, and a canopy shelters from surface weather.
const BACKGROUND_TILES: Tile[] = [Tile.Log, Tile.Leaves];
export const BG_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => BACKGROUND_TILES.includes(i as Tile));
// Non-solid tiles: every background tile, the one-way plank platform, campfires, chests, treasure and liquids.
const NON_SOLID_TILES: Tile[] = [
  Tile.Air, Tile.Plank, Tile.Campfire, Tile.Chest, Tile.Treasure, Tile.Magma, Tile.Water, ...BACKGROUND_TILES,
];
export const SOLID_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => !NON_SOLID_TILES.includes(i as Tile));
export const PLATFORM_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => i === Tile.Plank);

// Air, treasure chests and the two liquids can never be broken with the pickaxe.
export function isUnbreakableTile(t: Tile): boolean {
  return t === Tile.Air || t === Tile.Treasure || t === Tile.Magma || t === Tile.Water;
}

export type StatKey = 'damagePct' | 'speedPct' | 'critPct' | 'movePct' | 'lifeFlat' | 'miningPct';

export interface Affix {
  id: string;
  name: string;
  kind: 'prefix' | 'suffix';
  stat: StatKey;
  value: number;
  god?: boolean;
}

export interface ItemInstance {
  id: 'sword' | 'pickaxe';
  name: string;
  baseDamage: number;
  baseSpeed: number;
  basePower?: number;
  baseTime?: number;
  upgradeLevel: number;
  affixes: {
    prefix: Affix | null;
    suffix: Affix | null;
  };
}

export type OrbType = 'transmutation' | 'augmentation' | 'scouring' | 'exalted';

// Forge relics: permanent gear crafted from the new ores (see systems/relics.ts).
export type RelicId = 'cinderBand' | 'rimeglassCharm' | 'sporewardCrown' | 'voidpulseLens' | 'starforgedSignet' | 'abyssalLodestone' | 'emberheart' | 'prismaticCrown';

export type OrbCounts = Record<OrbType, number>;

export interface Resources {
  gold: number;
  stones: number;
  wood: number;
  gears: number;
  fallenStars: number;
  dirt: number;
  planks: number;
  campfires: number;
  chests: number;
  soup: number;
  stew: number;
  flask: number;
  elixir: number;
  ironOre: number;
  astralOre: number;
  stoneBlocks: number;
  cores: number;
  glowherb: number;
  embercap: number;
  aetherDust: number;
  fireOre: number;
  frostOre: number;
  jungleOre: number;
  corruptionShards: number;
  starMetal: number;
  abyssalOre: number;
  ignisOre: number;
  glass: number;
  prismShards: number;
}

// Everything that travels in the backpack (gold, stones and orbs are wallet currencies).
export type ItemKey = Exclude<keyof Resources, 'gold' | 'stones'>;

export interface ItemStack {
  key: ItemKey;
  count: number;
}

export interface BagState {
  satchel: boolean;
  backpack: boolean;
}

export interface ChestSave {
  key: number;
  slots: (ItemStack | null)[];
}

export interface WorldFlags {
  wardenDefeated: boolean;
  bloom: boolean;
  caveBossDefeated: boolean;
  desertKingDefeated: boolean;
  glassification: boolean;
}

export interface MasteryState {
  xp: number;
  level: number;
}

export interface PlayerSave {
  x: number;
  y: number;
  hp: number;
}

export interface TombstoneSave {
  x: number;
  y: number;
  gold: number;
  orbs: OrbCounts;
}

export interface SaveData {
  version: number;
  seed: number;
  sword: ItemInstance;
  pickaxe: ItemInstance;
  orbs: OrbCounts;
  relics: RelicId[];
  resources: Resources;
  flags: WorldFlags;
  mastery: MasteryState;
  player: PlayerSave;
  hasAwakening: boolean;
  hasThrusters: boolean;
  collectedStars: number[];
  tileDiff: [number, number][];
  enemiesKilled: number;
  playTime: number;
  selectedSlot: number;
  hotbar: (HotbarSlot | null)[];
  bagLayout: (ItemKey | null)[];
  tombstone: TombstoneSave | null;
  bag: BagState;
  chests: ChestSave[];
}

export type HotbarSlot = 'pickaxe' | 'sword' | 'dirt' | 'plank' | 'campfire' | 'chest' | 'soup' | 'stew' | 'flask' | 'elixir';

// The hotbar has 10 positions; an empty position is null and is hidden in the HUD.
export const HOTBAR_SIZE = 10;
export const HOTBAR_TOOLS: HotbarSlot[] = ['pickaxe', 'sword'];
// Backpack items that can sit in a hotbar position, mapped to their resource count.
export const HOTBAR_RESOURCE: Partial<Record<HotbarSlot, ItemKey>> = {
  dirt: 'dirt', plank: 'planks', campfire: 'campfires', chest: 'chests',
  soup: 'soup', stew: 'stew', flask: 'flask', elixir: 'elixir',
};
export const HOTBAR_ITEMS: HotbarSlot[] = Object.keys(HOTBAR_RESOURCE) as HotbarSlot[];
// The original fixed layout; saves written before the hotbar could be arranged are read in this order.
export const HOTBAR_SLOTS: HotbarSlot[] = [...HOTBAR_TOOLS, ...HOTBAR_ITEMS];
export const RESOURCE_HOTBAR: Partial<Record<ItemKey, HotbarSlot>> = Object.fromEntries(
  HOTBAR_ITEMS.map((slot) => [HOTBAR_RESOURCE[slot] as ItemKey, slot]),
) as Partial<Record<ItemKey, HotbarSlot>>;

// Key label for a hotbar position: the tenth position is key 0.
export function hotbarKeyLabel(index: number): string {
  return index === 9 ? '0' : `${index + 1}`;
}

// New journeys start with the tools and the starting supplies on the hotbar; empty positions are hidden.
export function createDefaultHotbar(): (HotbarSlot | null)[] {
  const out: (HotbarSlot | null)[] = new Array(HOTBAR_SIZE).fill(null);
  const start: HotbarSlot[] = ['pickaxe', 'sword', 'dirt', 'plank', 'campfire', 'chest', 'soup'];
  for (let i = 0; i < start.length; i++) out[i] = start[i];
  return out;
}

export interface SwordStats {
  damage: number;
  interval: number;
  displaySpeed: number;
  critChance: number;
  speedBonus: number;
  damageBonus: number;
  relicDamagePct: number;
  upgradeMult: number;
  masteryBonus: number;
  moveBonus: number;
  lifeBonus: number;
  isAwakened: boolean;
}

export interface PickaxeStats {
  power: number;
  interval: number;
  speedBonus: number;
  isAwakened: boolean;
}

// Coordinate helpers. Rows count down from the top; world Y counts up from the bottom.
export const rowTopY = (row: number): number => WORLD_H - row;
export const rowCenterY = (row: number): number => WORLD_H - row - 0.5;
export const yToRow = (y: number): number => WORLD_H - 1 - Math.floor(y);
export const xToCol = (x: number): number => Math.floor(x);
export const tileKey = (col: number, row: number): number => row * WORLD_W + col;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
