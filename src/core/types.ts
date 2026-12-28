// Shared types, constants and lookup tables for Aetherfall.
// World layout: the Verdant Expanse (home) sits in the horizontal middle and an ocean caps each end.
// The four outer biomes fill the four slots on its left and right in a seed-dependent order.
// The player spawns at the horizontal middle of the world.
// Vertically the world has five strata: Zenith sky, surface, underground, Caverns and Core.
export const WORLD_W = 10240;
// Widths of the biomes. Every horizontal layer is twice the version 12 size: Verdant = 2240 columns in
// the middle; each outer biome = 1700 columns; an ocean of 600 columns caps each end of the world.
export const VERDANT_W = 2240;
export const OUTER_BIOME_W = 1700;
export const OCEAN_W = 600;
export const VERDANT_X0 = OCEAN_W + OUTER_BIOME_W * 2; // 4000: first column of the Verdant Expanse
// The home camp and caves moved from the far-left edge to the middle of the Verdant Expanse.
// Old home-local column 0 now sits at HOME_X0, so SPAWN_X lands on the world centre.
export const HOME_SHIFT = VERDANT_W / 2 - 12; // 1108
export const HOME_X0 = VERDANT_X0 + HOME_SHIFT; // 5108
// Sizes of older worlds, used to read old saves: v2 was 112 x 48 and v3/v4 were 512 x 128.
export const LEGACY_WORLD_W = 112;
export const LEGACY_WORLD_H = 48;
export const LEGACY3_WORLD_W = 512;
export const LEGACY3_WORLD_H = 128;
export const LEGACY7_WORLD_H = 128;
// The sky above the ground got taller: the ground, the caverns and the Core moved down, and the
// Zenith sky islands stay near the top, so far more open air sits between them and the ground.
export const SKY_ROWS = 40;
// Zenith sky: rows 0..33. Surface islands float in rows 4..11, far above the ground.
export const ZENITH_ROWS = 34;
export const CAMP_SURFACE_ROW = 22 + SKY_ROWS; // 62
// Depth strata below the surface: the underground band, the Caverns band and the Core band each grew.
export const UNDERGROUND_DEPTH = 48; // shaft and cave band under the camp (was 36)
export const CAVERN_DEPTH = 46;      // Caverns band (was 34)
export const CORE_DEPTH = 48;        // Core band (was 36)
export const CAVERN_TOP_ROW = CAMP_SURFACE_ROW + UNDERGROUND_DEPTH; // 110
export const CORE_TOP_ROW = CAVERN_TOP_ROW + CAVERN_DEPTH; // 156
export const WORLD_H = CORE_TOP_ROW + CORE_DEPTH; // 204
// Highest player y that a save keeps: the open sky above the Zenith lets a double jump rise this far.
export const PLAYER_MAX_Y = WORLD_H + 16;
export const ZENITH_LOW_GRAVITY_Y = WORLD_H - 12 - SKY_ROWS;
// Ocean ends: the sea surface sits one row above the camp floor and the sea bed four rows below it.
export const SEA_SURFACE_ROW = CAMP_SURFACE_ROW - 1;
export const SEA_BED_ROW = CAMP_SURFACE_ROW + 4;

export const SANCTUARY_X = HOME_X0 + 14.5;
export const POT_X = HOME_X0 + 11.6;
export const ALEMBIC_X = HOME_X0 + 24.3;
// Fishing: Old Brine's post and the shallow Sanctuary Pond on the flat ground west of the camp.
export const FISHING_POND_COL0 = HOME_X0 - 24;
export const FISHING_POND_COL1 = HOME_X0 - 18;
export const FISHING_NPC_X = HOME_X0 - 16.2;
// The Nameless Medium floats in the sanctuary between the Cooking Pot and Kaelen's anvil.
export const MEDIUM_X = HOME_X0 + 14.2;
export const SPAWN_X = HOME_X0 + 12.5; // 2560.5: the horizontal middle of the world
export const SPAWN_Y = WORLD_H - CAMP_SURFACE_ROW; // top surface of the camp ground

export const BOSS_NAME = 'Overgrown Warden';
export const BOSS_MAX_HP = 2500;

// Scorched Sands: the Sunken Court, the arena of the Desert King (120 columns wide, flat surface row
// 23 + sky rows). The court sits 330 columns inside the Scorched Sands biome, so it moves with the
// biome when a seed places Scorched Sands in another slot.
export const DESERT_ARENA_OFF0 = 660;
export const DESERT_ARENA_OFF1 = DESERT_ARENA_OFF0 + 119;
export const DESERT_ARENA_ROW = 23 + SKY_ROWS;
export const DESERT_ARENA_GROUND_Y = WORLD_H - DESERT_ARENA_ROW; // 141
export let DESERT_ARENA_COL0 = 2960;
export let DESERT_ARENA_COL1 = 3079;
export let DESERT_ARENA_LEFT = DESERT_ARENA_COL0 + 0.5; // 2960.5
export let DESERT_ARENA_RIGHT = DESERT_ARENA_COL1 + 0.5; // 3079.5
export let DESERT_THRONE_X = DESERT_ARENA_COL0 + 63.5;

// Moves the Sunken Court and its throne into the Scorched Sands slot of the active world layout.
export function setDesertArenaCol(col0: number): void {
  DESERT_ARENA_COL0 = col0;
  DESERT_ARENA_COL1 = col0 + (DESERT_ARENA_OFF1 - DESERT_ARENA_OFF0);
  DESERT_ARENA_LEFT = DESERT_ARENA_COL0 + 0.5;
  DESERT_ARENA_RIGHT = DESERT_ARENA_COL1 + 0.5;
  DESERT_THRONE_X = DESERT_ARENA_COL0 + 63.5;
}
export const DESERT_KING_NAME = 'Desert King';
export const DESERT_KING_MAX_HP = 3600;

// The World Engine: the trigger boss of The Shattering, summoned anywhere with an Engine Sigil.
export const WORLD_ENGINE_NAME = 'The World Engine';
export const WORLD_ENGINE_MAX_HP = 4800;

// Materials for the Engine Sigil at the Crafting Table (endgame: after the Desert King falls).
export const ENGINE_RECIPE = { ignisOre: 6, abyssalOre: 4, prismShards: 2, gold: 2000 } as const;

export const SAVE_KEY = 'aetherfall-save-v2';
export const SAVE_VERSION = 13;
// Version 13 doubled every horizontal layer (world 5120 -> 10240 columns): older saves keep their
// character but restart in the wider world with the world data cleared.
export const LEGACY_WIDTH_SAVE_VERSION = 12;
// Version 11 changed the world layout (home moved to the middle, oceans added, taller strata).
// Older saves keep their character progress but start again in the new sanctuary.
export const LEGACY_LAYOUT_SAVE_VERSION = 10;
// Version 11 kept fixed biome sides. Version 12 shuffles the four outer biomes between the sides.
export const LEGACY_BIOME_SIDES_SAVE_VERSION = 11;
export const BIOME_LAYOUT_FIXED = 1;
export const BIOME_LAYOUT_SHUFFLED = 2;

export const RECIPE = { gears: 10, wood: 50, fallenStars: 1, wardenSeal: 1 } as const;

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
  // Verdant Expanse starter ore (appended so older tile ids in saves stay valid)
  CopperOre = 39,
  // Terraria-style vertical travel: climbable rope, and cavern vines that give rope material
  Vine = 40,
  Rope = 41,
  // The Shattering hardmode ores: Void-Iron in the Caverns, Star-Metal in the Core.
  VoidIron = 42,
  StarMetalOre = 43,
}

export const TILE_COUNT = 44;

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
  [Tile.CopperOre]: 'Copper Ore',
  [Tile.Vine]: 'Cavern Vine',
  [Tile.Rope]: 'Rope',
  [Tile.VoidIron]: 'Void-Iron',
  [Tile.StarMetalOre]: 'Star-Metal',
};

// Minimum pickaxe power needed to break a tile. Each pickaxe tier sets its base power (2 to 6).
// Refinement never raises power; it only makes the break faster.
export const TILE_HARDNESS: Record<Tile, number> = {
  [Tile.Air]: 99,
  [Tile.Dirt]: 0,
  [Tile.Grass]: 0,
  [Tile.Stone]: 1,
  [Tile.Deepstone]: 3,
  [Tile.CopperOre]: 2,
  [Tile.IronOre]: 2,
  [Tile.AstralOre]: 2,
  [Tile.GearOre]: 1,
  [Tile.Log]: 0,
  [Tile.Leaves]: 0,
  [Tile.Plank]: 0,
  [Tile.Campfire]: 0,
  [Tile.Chest]: 0,
  [Tile.Treasure]: 0,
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
  [Tile.StarMetal]: 4,
  [Tile.AbyssalOre]: 4,
  [Tile.Corestone]: 3,
  [Tile.IgnisOre]: 5,
  [Tile.DemonBrick]: 6,
  [Tile.Magma]: 99,
  [Tile.Water]: 99,
  [Tile.Glass]: 1,
  [Tile.PrismaticShard]: 2,
  [Tile.Vine]: 0,
  [Tile.Rope]: 0,
  // Hardmode: Void-Iron needs the Star Metal pickaxe (power 5), Star-Metal needs Ignis (power 6).
  [Tile.VoidIron]: 5,
  [Tile.StarMetalOre]: 6,
};

// Two layers: foreground tiles fill the playfield and block movement. Background tiles (tree trunks
// and canopies, Terraria-style) stand behind the player and never collide, but they still give cover:
// they stop projectiles, block ranged line of sight, and a canopy shelters from surface weather.
const BACKGROUND_TILES: Tile[] = [Tile.Log, Tile.Leaves];
export const BG_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => BACKGROUND_TILES.includes(i as Tile));
// Non-solid tiles: every background tile, the one-way plank platform, campfires, chests, treasure and liquids.
const NON_SOLID_TILES: Tile[] = [
  Tile.Air, Tile.Plank, Tile.Campfire, Tile.Chest, Tile.Treasure, Tile.Magma, Tile.Water,
  Tile.Vine, Tile.Rope, ...BACKGROUND_TILES,
];
export const SOLID_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => !NON_SOLID_TILES.includes(i as Tile));
export const PLATFORM_TILES: boolean[] = Array.from({ length: TILE_COUNT }, (_, i) => i === Tile.Plank);

// Air and the two liquids can never be broken with the pickaxe. An empty world treasure chest can
// be picked up like a placed chest; Game.breakTile checks that it holds no items.
export function isUnbreakableTile(t: Tile): boolean {
  return t === Tile.Air || t === Tile.Magma || t === Tile.Water;
}

export type StatKey = 'damagePct' | 'speedPct' | 'critPct' | 'movePct' | 'lifeFlat' | 'miningPct';

export interface Affix {
  id: string;
  name: string;
  kind: 'prefix' | 'suffix';
  stat: StatKey;
  value: number;
  god?: boolean;
  // Hardmode cosmic affix from a Corrupted Orb (GDD §7.3).
  cosmic?: boolean;
}

export type WeaponClass = 'melee' | 'ranged' | 'magic' | 'summoner' | 'rogue' | 'tinkerer';
export type WeaponId = 'sword' | 'spear' | 'axe' | 'bow' | 'gun' | 'staff' | 'tome' | 'whip' | 'minionPod' | 'dagger' | 'throwing' | 'wrench' | 'turret';
// Pickaxe tiers (GDD §6.5). Each tier is its own tool item with its own refinement level.
export type PickaxeId = 'copperPickaxe' | 'ironPickaxe' | 'astralPickaxe' | 'starMetalPickaxe' | 'ignisPickaxe';
// What the Ashen Anvil can refine: any forged weapon or any pickaxe tier.
export type RefineTarget = WeaponId | PickaxeId;
export type WeaponKind = 'melee' | 'shot' | 'minion' | 'turret';

// Per-class mastery: XP and level feed the class tree, and `ranks` stores allocated skill nodes.
export interface ClassMastery {
  xp: number;
  level: number;
  ranks: Record<string, number>;
}

export interface ItemInstance {
  id: WeaponId | PickaxeId;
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

export type OrbType = 'transmutation' | 'augmentation' | 'scouring' | 'exalted' | 'corrupted' | 'soulPrism';

// Forge relics: permanent gear crafted from the new ores (see systems/relics.ts).
export type RelicId = 'cinderBand' | 'rimeglassCharm' | 'sporewardCrown' | 'voidpulseLens' | 'starforgedSignet' | 'abyssalLodestone' | 'emberheart' | 'prismaticCrown' | 'shatterheart';

export type OrbCounts = Record<OrbType, number>;

export interface Resources {
  gold: number;
  stones: number;
  awakening: number;
  wood: number;
  gears: number;
  fallenStars: number;
  wardenSeal: number;
  dirt: number;
  planks: number;
  campfires: number;
  chests: number;
  soup: number;
  stew: number;
  flask: number;
  elixir: number;
  fishSkewer: number;
  fishChowder: number;
  copperOre: number;
  ironOre: number;
  astralOre: number;
  stoneBlocks: number;
  cores: number;
  glowherb: number;
  embercap: number;
  glowherbSeeds: number;
  embercapSpores: number;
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
  vines: number;
  ropes: number;
  engineSigil: number;
  voidIron: number;
  starMetalHard: number;
  // Fish (caught with a rod) and fishing rods (plain items; stats live in systems/fishing.ts).
  riverMinnow: number;
  verdantPerch: number;
  glowKoi: number;
  silverfin: number;
  mireEel: number;
  caveCatfish: number;
  astralRay: number;
  moonfin: number;
  driftwoodRod: number;
  copperRod: number;
  astralRod: number;
  abyssalRod: number;
}

// Everything that travels in the backpack (gold, stones and orbs are wallet currencies).
export type ItemKey = Exclude<keyof Resources, 'gold' | 'stones'>;

// Tools live in the same slot inventory as every other item (Terraria-style), so they can be moved freely.
// Every pickaxe tier and every weapon is its own tool key, so a player can own many weapons at once.
// Forged relics are single items too: they can be carried in the pack or worn in an accessory slot.
export type ToolKey = PickaxeId | WeaponId | RelicId;
export type InvKey = ItemKey | ToolKey;
export interface InvStack {
  key: InvKey;
  count: number;
}

export interface BagState {
  satchel: boolean;
  backpack: boolean;
}

export interface ChestSave {
  key: number;
  slots: (InvStack | null)[];
}

export interface WorldFlags {
  wardenDefeated: boolean;
  bloom: boolean;
  caveBossDefeated: boolean;
  desertKingDefeated: boolean;
  glassification: boolean;
  worldEngineDefeated: boolean;
  shattering: boolean;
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

// Farming: crops planted on Grass, Dirt or Mycelium (see props.ts and game.ts).
export type CropKind = 'glowherb' | 'embercap';
export interface CropSave {
  col: number;
  row: number;
  kind: CropKind;
  t: number; // seconds grown so far
}
export const CROP_GROW_SECONDS: Record<CropKind, number> = { glowherb: 60, embercap: 75 };
export const CROP_YIELD: Record<CropKind, number> = { glowherb: 2, embercap: 2 };

// Fishing: Old Brine's trials are done in order. `progress` holds one count per target of the current trial.
// `log` keeps the catch count and best weight for every fish species; `bait` is the bait put on the next cast.
export type FishKey =
  | 'riverMinnow' | 'verdantPerch' | 'glowKoi' | 'silverfin'
  | 'mireEel' | 'caveCatfish' | 'astralRay' | 'moonfin';
export type BaitKey = 'none' | 'glowherb' | 'embercap' | 'aetherDust';
export interface FishLogEntry {
  caught: number;
  best: number;
}
export interface FishingSave {
  quest: number;
  progress: number[];
  totalCaught: number;
  log: Partial<Record<FishKey, FishLogEntry>>;
  bait: BaitKey;
}

export interface SaveData {
  version: number;
  seed: number;
  // BIOME_LAYOUT_FIXED keeps the old fixed biome sides; BIOME_LAYOUT_SHUFFLED uses the seed's sides.
  biomeLayout: number;
  // The equipped weapon (always mirrors weapons[sword.id]); kept as `sword` for older saves and code.
  sword: ItemInstance;
  // One refinement record per weapon type; a weapon is owned while its tool key sits in a slot.
  weapons: Record<WeaponId, ItemInstance>;
  // One refinement record per pickaxe tier; the tier is owned while its tool key sits in a slot.
  pickaxes: Record<PickaxeId, ItemInstance>;
  orbs: OrbCounts;
  // Every relic ever forged (tracks ownership and quest progress).
  relics: RelicId[];
  // Worn accessory slots. A relic is only active while its item sits in one of these slots.
  accessories: (InvStack | null)[];
  resources: Resources;
  flags: WorldFlags;
  mastery: MasteryState;
  // Per-class weapon mastery (melee mirrors `mastery` for older code and saves).
  classMastery: Record<WeaponClass, ClassMastery>;
  player: PlayerSave;
  hasAwakening: boolean;
  hasThrusters: boolean;
  collectedStars: number[];
  // Base64 bit field of explored map tiles (see systems/exploration.ts). Empty in older saves.
  explored: string;
  tileDiff: [number, number][];
  enemiesKilled: number;
  playTime: number;
  selectedSlot: number;
  hotbar: (InvStack | null)[];
  pack: (InvStack | null)[];
  tombstone: TombstoneSave | null;
  bag: BagState;
  chests: ChestSave[];
  // Planted crops. Missing in older saves, so it is read as empty.
  crops: CropSave[];
  // Fishing trials and catches. Missing in older saves, so it starts fresh.
  fishing: FishingSave;
}

// The hotbar is a fixed row of 10 real slots (keys 1-9 and 0); empty slots stay visible.
export const HOTBAR_SIZE = 10;

// Key label for a hotbar position: the tenth position is key 0.
export function hotbarKeyLabel(index: number): string {
  return index === 9 ? '0' : `${index + 1}`;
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
  // Weapon class, type and skill-tree effects (see systems/weapons.ts).
  weaponClass: WeaponClass;
  weaponKind: WeaponKind;
  range: number;
  manaCost: number;
  manaMax: number;
  manaRegen: number;
  projectiles: number;
  lifestealPct: number;
  damageTakenMult: number;
  maxHpMult: number;
  summonDuration: number;
  summonInterval: number;
  summonDamage: number;
  turretDuration: number;
  turretInterval: number;
  turretDamage: number;
  keystones: Record<string, boolean>;
  skillDamagePct: number;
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
