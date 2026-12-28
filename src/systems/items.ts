import type {
  Affix, BagState, ChestSave, ClassMastery, CropKind, CropSave, InvStack, ItemInstance, ItemKey, MasteryState, OrbCounts, OrbType, PickaxeId, PickaxeStats,
  RelicId, Resources, SaveData, StatKey, SwordStats, WeaponId, WorldFlags, PlayerSave, TombstoneSave, ToolKey,
} from '../core/types';
import {
  CROP_GROW_SECONDS, SAVE_VERSION, LEGACY_LAYOUT_SAVE_VERSION, LEGACY_BIOME_SIDES_SAVE_VERSION, LEGACY_WIDTH_SAVE_VERSION, BIOME_LAYOUT_FIXED, BIOME_LAYOUT_SHUFFLED,
  SPAWN_X, SPAWN_Y, WORLD_H, PLAYER_MAX_Y, WORLD_W, TILE_COUNT, HOTBAR_SIZE, SKY_ROWS,
  LEGACY_WORLD_W, LEGACY_WORLD_H, LEGACY3_WORLD_W, LEGACY3_WORLD_H, LEGACY7_WORLD_H,
} from '../core/types';

// Number of Fallen Stars in the world: twenty in the Verdant wilds and twenty in every outer biome,
// with room to spare (one per starCols entry in mapgen.ts).
const MAX_STARS = 100;
// Save version 2 (112 x 48 world) and versions 3-4 (512 x 128 world) are migrated to the current
// wide world on load.
const LEGACY_WORLD_VERSION = 2;
// Versions 2 and 3 stored the hotbar as shortcuts and backpack stacks as a key layout; both migrate to slots.
const LEGACY_INVENTORY_VERSION = 3;
// Old bedrock rows (46-47) were dropped by the migration; old playable rows are 0-45.
const LEGACY_MAX_ROW = 45;
import {
  BACKPACK_SLOTS, BASE_BAG_SLOTS, CHEST_SLOTS, ITEM_ORDER, SATCHEL_SLOTS, STACK_MAX,
  isInvKey, isToolKey, stackMaxFor,
} from './storage';
import { PICKAXE_DEFS, PICKAXE_IDS, isPickaxeId } from './tools';
import { PACK_MAX, emptySlots, invAdd, syncInventoryResources } from './inventory';
import { migrateCol512, migrateExplored512, migrateExploredSky, sanitizeExplored } from './exploration';
import { ACCESSORY_SLOTS, RELIC_IDS, createDefaultAccessories, isRelicKey, relicBonuses } from './relics';
import { DEFAULT_MAP_SEED, MAX_MAP_SEED } from '../world/mapgen';
import {
  WEAPON_IDS, WEAPON_CLASS_IDS, SKILL_TREES, computeSkillMods, createDefaultClassMasteries, weaponDef,
} from './weapons';
import { defaultFishingSave, isRodKey, normalizeFishing } from './fishing';

// Metin2-style refinement curve: cumulative bonus over +0.
export const UPGRADE_BONUS = [0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.35, 0.45, 0.55, 0.80];

export interface RefineStep {
  stones: number;
  gold: number;
  rate: number; // 0..1
  failure: string;
}

// Index = current upgrade level; describes the attempt to go from level -> level + 1.
// Success rates, bonuses and the downgrade-to-+5 rule follow GDD §4.1. The gold and stone
// costs are tuned for a one-sitting prototype so +9 is reachable after the Bloom.
export const REFINE_STEPS: RefineStep[] = [
  { stones: 1, gold: 10, rate: 1.0, failure: 'Safe' },
  { stones: 1, gold: 15, rate: 1.0, failure: 'Safe' },
  { stones: 1, gold: 20, rate: 1.0, failure: 'Safe' },
  { stones: 1, gold: 25, rate: 1.0, failure: 'Safe' },
  { stones: 1, gold: 30, rate: 1.0, failure: 'Safe' },
  { stones: 1, gold: 10, rate: 0.60, failure: 'Downgrade to +5' },
  { stones: 1, gold: 15, rate: 0.45, failure: 'Downgrade to +5' },
  { stones: 1, gold: 20, rate: 0.30, failure: 'Downgrade to +5' },
  { stones: 2, gold: 25, rate: 0.20, failure: 'Downgrade to +5' },
];

export const STONE_PRICE = 40;

export interface AffixDef {
  id: string;
  name: string;
  kind: 'prefix' | 'suffix';
  stat: StatKey;
  min: number;
  max: number;
  // Hardmode cosmic affixes only come from a Corrupted Orb.
  cosmic?: boolean;
  god?: boolean;
}

export const AFFIX_DEFS: AffixDef[] = [
  { id: 'runic', name: 'Runic', kind: 'prefix', stat: 'damagePct', min: 8, max: 15 },
  { id: 'razor', name: 'Razor', kind: 'prefix', stat: 'speedPct', min: 6, max: 12 },
  { id: 'savage', name: 'Savage', kind: 'prefix', stat: 'critPct', min: 7, max: 14 },
  { id: 'astral', name: 'Astral', kind: 'prefix', stat: 'damagePct', min: 12, max: 20 },
  { id: 'swiftness', name: 'of Swiftness', kind: 'suffix', stat: 'movePct', min: 5, max: 10 },
  { id: 'titan', name: 'of the Titan', kind: 'suffix', stat: 'lifeFlat', min: 15, max: 30 },
  { id: 'ember', name: 'of Embers', kind: 'suffix', stat: 'damagePct', min: 5, max: 9 },
  { id: 'prospector', name: 'of the Prospector', kind: 'suffix', stat: 'miningPct', min: 10, max: 18 },
  { id: 'aegis', name: 'of the Aegis', kind: 'suffix', stat: 'lifeFlat', min: 10, max: 22 },
  { id: 'volatile', name: 'Explosive', kind: 'suffix', stat: 'critPct', min: 5, max: 9 },
];

// GDD §7.3 Cosmic Affixes (Hardmode): overpowered affixes that only a Corrupted Orb can grant.
// Every one is a God Stat. The Corrupted Orb has a 20% chance to destroy the weapon instead.
export const COSMIC_AFFIX_DEFS: AffixDef[] = [
  { id: 'voidborn', name: 'Void-Born', kind: 'prefix', stat: 'damagePct', min: 35, max: 50, cosmic: true, god: true },
  { id: 'starfall', name: 'Starfall', kind: 'prefix', stat: 'speedPct', min: 20, max: 30, cosmic: true, god: true },
  { id: 'eclipse', name: 'Eclipse', kind: 'prefix', stat: 'critPct', min: 22, max: 32, cosmic: true, god: true },
  { id: 'cosmos', name: 'of the Cosmos', kind: 'suffix', stat: 'damagePct', min: 20, max: 30, cosmic: true, god: true },
  { id: 'abyss', name: 'of the Abyss', kind: 'suffix', stat: 'lifeFlat', min: 60, max: 100, cosmic: true, god: true },
  { id: 'comet', name: 'of the Comet', kind: 'suffix', stat: 'movePct', min: 15, max: 25, cosmic: true, god: true },
  { id: 'ruin', name: 'of the Ruin', kind: 'suffix', stat: 'miningPct', min: 30, max: 50, cosmic: true, god: true },
];

export const ORB_INFO: Record<OrbType, { name: string; short: string; effect: string; color: string }> = {
  transmutation: {
    name: 'Orb of Transmutation',
    short: 'Transmutation',
    effect: 'Rerolls all affixes randomly.',
    color: '#a57bff',
  },
  augmentation: {
    name: 'Orb of Augmentation',
    short: 'Augmentation',
    effect: 'Adds an affix to an empty slot.',
    color: '#68c7ff',
  },
  scouring: {
    name: 'Orb of Scouring',
    short: 'Scouring',
    effect: 'Removes all affixes.',
    color: '#9fb3a6',
  },
  exalted: {
    name: 'Exalted Prism',
    short: 'Exalted',
    effect: 'Sets the prefix to a high-tier God Stat (+25% Damage).',
    color: '#ffd36b',
  },
  corrupted: {
    name: 'Corrupted Orb',
    short: 'Corrupted',
    effect: 'Hardmode. Grants a cosmic God Stat. 20% chance to destroy the weapon.',
    color: '#ff5cc8',
  },
  soulPrism: {
    name: 'Prism of Souls',
    short: 'Soul Prism',
    effect: 'Fuel for Soul Transference at the Nameless Medium.',
    color: '#8ef0d8',
  },
};

// Orbs that rewrite weapon affixes at Elara's orb bench. The Corrupted Orb only wakes after The Shattering.
export const ORB_ORDER: OrbType[] = ['transmutation', 'augmentation', 'scouring', 'exalted', 'corrupted'];
// Every wallet orb: the bench orbs plus the Prism of Souls (Soul Transference).
export const ORB_WALLET: OrbType[] = [...ORB_ORDER, 'soulPrism'];
// Elara's price for a Corrupted Orb once The Shattering has advanced her corruption.
export const CORRUPTED_ORB_PRICE = 350;
// GDD §4.1: the Corrupted Orb has a 20% chance to destroy the item.
export const CORRUPTED_DESTROY_CHANCE = 0.2;

export function createDefaultSword(): ItemInstance {
  return {
    id: 'sword',
    name: 'Astral Greatsword',
    baseDamage: 50,
    baseSpeed: 1.2,
    upgradeLevel: 0,
    affixes: { prefix: null, suffix: null },
  };
}

export function createWeapon(id: WeaponId): ItemInstance {
  const def = weaponDef(id);
  return {
    id,
    name: def.name,
    baseDamage: def.baseDamage,
    baseSpeed: def.baseSpeed,
    upgradeLevel: 0,
    affixes: { prefix: null, suffix: null },
  };
}

// One refinement record per weapon type, the same way every pickaxe tier keeps its own record.
export function createDefaultWeapons(): Record<WeaponId, ItemInstance> {
  const out = {} as Record<WeaponId, ItemInstance>;
  for (const id of WEAPON_IDS) out[id] = createWeapon(id);
  return out;
}

export function createDefaultPickaxe(id: PickaxeId = 'copperPickaxe'): ItemInstance {
  const def = PICKAXE_DEFS[id];
  return {
    id,
    name: def.name,
    baseDamage: 3,
    baseSpeed: def.time,
    basePower: def.power,
    baseTime: def.time,
    upgradeLevel: 0,
    affixes: { prefix: null, suffix: null },
  };
}

// Every pickaxe tier keeps its own refinement record, so owning several tiers keeps each +level.
export function createDefaultPickaxes(): Record<PickaxeId, ItemInstance> {
  const out = {} as Record<PickaxeId, ItemInstance>;
  for (const id of PICKAXE_IDS) out[id] = createDefaultPickaxe(id);
  return out;
}

export function createDefaultOrbs(): OrbCounts {
  return { transmutation: 2, augmentation: 2, scouring: 1, exalted: 1, corrupted: 0, soulPrism: 0 };
}

// Starting carried items. They are placed into real inventory slots by createDefaultSave and by
// legacy saves that are missing item data; resources mirror the slot totals after sync.
const STARTER_ITEMS: [ItemKey, number][] = [
  ['dirt', 20], ['planks', 30], ['campfires', 2], ['chests', 1], ['soup', 2], ['glowherb', 2], ['embercap', 1],
  ['ropes', 10],
];

// Gold and stones are wallet currencies; every other Resources count mirrors the inventory slots.
export function createDefaultResources(): Resources {
  return {
    gold: 280,
    stones: 2,
    awakening: 0,
    wood: 0,
    gears: 0,
    fallenStars: 0,
    wardenSeal: 0,
    dirt: 0,
    planks: 0,
    campfires: 0,
    chests: 0,
    soup: 0,
    stew: 0,
    flask: 0,
    elixir: 0,
    fishSkewer: 0,
    fishChowder: 0,
    copperOre: 0,
    ironOre: 0,
    astralOre: 0,
    stoneBlocks: 0,
    cores: 0,
    glowherb: 0,
    embercap: 0,
    glowherbSeeds: 0,
    embercapSpores: 0,
    aetherDust: 0,
    fireOre: 0,
    frostOre: 0,
    jungleOre: 0,
    corruptionShards: 0,
    starMetal: 0,
    abyssalOre: 0,
    ignisOre: 0,
    glass: 0,
    prismShards: 0,
    vines: 0,
    ropes: 0,
    engineSigil: 0,
    voidIron: 0,
    starMetalHard: 0,
    riverMinnow: 0, verdantPerch: 0, glowKoi: 0, silverfin: 0,
    mireEel: 0, caveCatfish: 0, astralRay: 0, moonfin: 0,
    driftwoodRod: 0, copperRod: 0, astralRod: 0, abyssalRod: 0,
  };
}

// Terraria-style starting layout: the hotbar holds the tools and quick items in fixed slots 1-0,
// and the pack starts mostly empty with the herbs picked up into its bottom-right slots.
function createStarterInventory(): { hotbar: (InvStack | null)[]; pack: (InvStack | null)[] } {
  const hotbar = emptySlots(HOTBAR_SIZE);
  const pack = emptySlots(PACK_MAX);
  hotbar[0] = { key: 'copperPickaxe', count: 1 };
  hotbar[1] = { key: 'sword', count: 1 };
  hotbar[2] = { key: 'dirt', count: 20 };
  hotbar[3] = { key: 'planks', count: 30 };
  hotbar[4] = { key: 'campfires', count: 2 };
  hotbar[5] = { key: 'chests', count: 1 };
  hotbar[6] = { key: 'soup', count: 2 };
  hotbar[7] = { key: 'ropes', count: 10 };
  hotbar[8] = { key: 'driftwoodRod', count: 1 };
  pack[18] = { key: 'embercap', count: 1 };
  pack[19] = { key: 'glowherb', count: 2 };
  return { hotbar, pack };
}

export function createDefaultBag(): BagState {
  return { satchel: false, backpack: false };
}

export function createDefaultFlags(): WorldFlags {
  return {
    wardenDefeated: false, bloom: false, caveBossDefeated: false,
    desertKingDefeated: false, glassification: false, worldEngineDefeated: false, shattering: false,
  };
}

export function createDefaultSave(seed: number = DEFAULT_MAP_SEED): SaveData {
  const inv = createStarterInventory();
  const save: SaveData = {
    version: SAVE_VERSION,
    seed,
    biomeLayout: BIOME_LAYOUT_SHUFFLED,
    sword: createDefaultSword(),
    weapons: createDefaultWeapons(),
    pickaxes: createDefaultPickaxes(),
    orbs: createDefaultOrbs(),
    relics: [],
    accessories: createDefaultAccessories(),
    resources: createDefaultResources(),
    flags: createDefaultFlags(),
    mastery: { xp: 0, level: 1 },
    classMastery: createDefaultClassMasteries(),
    player: { x: SPAWN_X, y: SPAWN_Y, hp: 100 },
    hasAwakening: false,
    hasThrusters: false,
    collectedStars: [],
    explored: '',
    tileDiff: [],
    enemiesKilled: 0,
    playTime: 0,
    selectedSlot: 1,
    hotbar: inv.hotbar,
    pack: inv.pack,
    tombstone: null,
    bag: createDefaultBag(),
    chests: [],
    crops: [],
    fishing: defaultFishingSave(),
  };
  syncInventoryResources(save);
  return save;
}

export function sumAffix(item: ItemInstance, stat: StatKey): number {
  let total = 0;
  for (const a of [item.affixes.prefix, item.affixes.suffix]) {
    if (a && a.stat === stat) total += a.value;
  }
  return total;
}

export function masteryBonusFor(level: number): number {
  return Math.max(0, level - 1) * 0.02;
}

// XP required to advance from `level` to `level + 1`: BaseXP * 1.15^(level - 1).
export function masteryXpForLevel(level: number): number {
  return Math.round(100 * Math.pow(1.15, level - 1));
}

export function addMasteryXp(mastery: { xp: number; level: number }, amount: number): number {
  const before = mastery.level;
  mastery.xp += amount;
  let guard = 0;
  while (mastery.xp >= masteryXpForLevel(mastery.level) && guard < 100) {
    mastery.xp -= masteryXpForLevel(mastery.level);
    mastery.level += 1;
    guard += 1;
  }
  return mastery.level - before;
}

// ---------- Soul Transference (GDD 5.5) ----------

// The Nameless Medium keeps 25% of every transferred amount as its toll.
export const SOUL_TRANSFER_TAX = 0.25;

// Total Mastery XP earned by a class across all of its levels.
export function masteryTotalXp(m: { level: number; xp: number }): number {
  return masteryXpForLevels(1, m.level) + Math.max(0, Math.floor(m.xp));
}

// Turns a total XP amount back into a Mastery level and the XP left in its bar.
export function masteryAtXp(total: number): { level: number; xp: number } {
  let level = 1;
  let xp = Math.max(0, Math.floor(total));
  let guard = 0;
  while (xp >= masteryXpForLevel(level) && guard < 200) {
    xp -= masteryXpForLevel(level);
    level += 1;
    guard += 1;
  }
  return { level, xp };
}

// XP earned for the levels from `fromLevel` up to (not including) `toLevel`.
export function masteryXpForLevels(fromLevel: number, toLevel: number): number {
  let total = 0;
  for (let l = Math.max(1, fromLevel); l < toLevel; l++) total += masteryXpForLevel(l);
  return total;
}

// GDD 5.5 cost: 1 Prism of Souls, 4 Aether Dust and 50 gold per 1,000 XP moved (rounded up).
export function soulTransferCost(xp: number): { prisms: number; dust: number; gold: number } {
  const units = Math.max(1, Math.ceil(xp / 1000));
  return { prisms: units, dust: units * 4, gold: units * 50 };
}

// Forge relics add their bonuses on top of the weapon's own stats (affixes, refinement, mastery).
export function computeSwordStats(sword: ItemInstance, mastery: ClassMastery, relics: readonly RelicId[] = []): SwordStats {
  const def = weaponDef(sword.id);
  const cls = def.class;
  const { mods, keystones } = computeSkillMods(cls, mastery?.ranks ?? {});
  const level = sword.upgradeLevel;
  const upgradeMult = UPGRADE_BONUS[level] ?? 0;
  const relic = relicBonuses(relics);
  const affixDamagePct = sumAffix(sword, 'damagePct');
  const skillDamagePct = mods.damagePct;
  const damagePct = affixDamagePct + relic.damagePct + skillDamagePct;
  const speedPct = sumAffix(sword, 'speedPct') + mods.attackSpeedPct;
  const critPct = sumAffix(sword, 'critPct') + relic.critPct + mods.critPct;
  const movePct = sumAffix(sword, 'movePct') + relic.movePct + mods.movePct;
  const lifeFlat = sumAffix(sword, 'lifeFlat') + relic.lifeFlat + mods.lifeFlat;
  const masteryBonus = masteryBonusFor(mastery?.level ?? 1);
  const damage = sword.baseDamage * (1 + upgradeMult) * (1 + damagePct / 100) * (1 + masteryBonus);
  const displaySpeed = sword.baseSpeed / (1 + speedPct / 100);
  // The real swing interval is compressed for snappy play; the sheet value stays close to the GDD.
  const interval = (sword.baseSpeed * 0.4) / (1 + speedPct / 100);
  // Overclock's fire-rate and duration changes live in its skill-node mods (see systems/weapons.ts).
  const turretRateMult = Math.max(0.1, 1 + mods.turretRatePct / 100);
  const turretDuration = (def.turretDuration ?? 0) * Math.max(0.1, 1 + mods.turretDurationPct / 100);
  return {
    damage,
    interval,
    displaySpeed,
    critChance: 0.05 + critPct / 100,
    speedBonus: speedPct,
    damageBonus: affixDamagePct,
    relicDamagePct: relic.damagePct,
    upgradeMult,
    masteryBonus,
    moveBonus: movePct / 100,
    lifeBonus: lifeFlat,
    isAwakened: level >= 9,
    weaponClass: cls,
    weaponKind: def.kind,
    range: (def.range ?? 2.0) * (1 + mods.rangePct / 100),
    manaCost: def.manaCost ?? 0,
    manaMax: 100 + mods.manaMax,
    manaRegen: 14 * (1 + mods.manaRegenPct / 100),
    projectiles: Math.max(1, def.projectiles ?? 1) + mods.projectiles,
    lifestealPct: mods.lifestealPct,
    damageTakenMult: 1 + mods.damageTakenPct / 100,
    maxHpMult: Math.max(0.1, 1 + mods.maxHpPct / 100),
    summonDuration: (def.summonDuration ?? 0) * (1 + mods.summonDurationPct / 100),
    summonInterval: def.summonInterval ?? 0.55,
    summonDamage: damage * (1 + mods.summonDamagePct / 100),
    turretDuration,
    turretInterval: (def.turretInterval ?? 0.45) / turretRateMult,
    turretDamage: damage * (1 + mods.turretDamagePct / 100),
    keystones: keystones as unknown as Record<string, boolean>,
    skillDamagePct,
  };
}

export function computePickaxeStats(pickaxe: ItemInstance, relics: readonly RelicId[] = []): PickaxeStats {
  const level = pickaxe.upgradeLevel;
  const relic = relicBonuses(relics);
  // The tier alone sets the break power. Refinement (+0 to +9) only raises break speed.
  return {
    power: pickaxe.basePower ?? 2,
    interval: (pickaxe.baseTime ?? 0.42) / (1 + level * 0.06 + relic.miningPct / 100),
    speedBonus: level * 6,
    isAwakened: level >= 9,
  };
}

export function describeAffix(affix: Affix): string {
  switch (affix.stat) {
    case 'damagePct': return `+${affix.value}% Damage`;
    case 'speedPct': return `+${affix.value}% Attack Speed`;
    case 'critPct': return `+${affix.value}% Crit Chance`;
    case 'movePct': return `+${affix.value}% Move Speed`;
    case 'lifeFlat': return `+${affix.value} Max Health`;
    case 'miningPct': return `+${affix.value}% Mining Speed`;
  }
}

export function affixStatLabel(stat: StatKey): string {
  switch (stat) {
    case 'damagePct': return 'Damage';
    case 'speedPct': return 'Attack Speed';
    case 'critPct': return 'Crit Chance';
    case 'movePct': return 'Move Speed';
    case 'lifeFlat': return 'Max Health';
    case 'miningPct': return 'Mining Speed';
  }
}

function rollValue(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function rollAffix(kind: 'prefix' | 'suffix'): Affix {
  const pool = AFFIX_DEFS.filter((d) => d.kind === kind);
  const def = pool[Math.floor(Math.random() * pool.length)];
  return { id: def.id, name: def.name, kind, stat: def.stat, value: rollValue(def.min, def.max) };
}

export interface OrbResult {
  ok: boolean;
  message: string;
}

// Applies an orb's effect to the item. The caller consumes the orb only when `ok` is true.
export function applyOrb(item: ItemInstance, orb: OrbType): OrbResult {
  if (isPickaxeId(item.id)) {
    return { ok: false, message: 'Only weapons can hold attuned affixes.' };
  }
  switch (orb) {
    case 'transmutation': {
      const prefix = rollAffix('prefix');
      const suffix = Math.random() < 0.72 ? rollAffix('suffix') : null;
      item.affixes.prefix = prefix;
      item.affixes.suffix = suffix;
      const names = [prefix, suffix].filter(Boolean).map((a) => `${a!.name} (${describeAffix(a!)})`).join(' · ');
      return { ok: true, message: `The threads rewrite themselves: ${names}.` };
    }
    case 'augmentation': {
      if (!item.affixes.prefix) {
        const a = rollAffix('prefix');
        item.affixes.prefix = a;
        return { ok: true, message: `A new prefix awakens: ${a.name} (${describeAffix(a)}).` };
      }
      if (!item.affixes.suffix) {
        const a = rollAffix('suffix');
        item.affixes.suffix = a;
        return { ok: true, message: `A new suffix awakens: ${a.name} (${describeAffix(a)}).` };
      }
      return { ok: false, message: 'Both affix slots are full. Scour the item first to make room.' };
    }
    case 'scouring': {
      if (!item.affixes.prefix && !item.affixes.suffix) {
        return { ok: false, message: 'This weapon has no affixes to scour.' };
      }
      item.affixes.prefix = null;
      item.affixes.suffix = null;
      return { ok: true, message: 'The blade falls silent. All affixes are removed.' };
    }
    case 'exalted': {
      if (item.affixes.prefix?.god) {
        return { ok: false, message: 'This weapon already bears its God Stat.' };
      }
      const before = item.affixes.prefix?.name;
      item.affixes.prefix = { id: 'godtouched', name: 'God-Touched', kind: 'prefix', stat: 'damagePct', value: 25, god: true };
      return {
        ok: true,
        message: before
          ? `The ${before} prefix is exalted into a God Stat: +25% Damage.`
          : 'A God Stat brands the blade: God-Touched (+25% Damage).',
      };
    }
    case 'corrupted': {
      const prefix = item.affixes.prefix;
      const suffix = item.affixes.suffix;
      if (prefix?.cosmic && suffix?.cosmic) {
        return { ok: false, message: 'Both affix slots already hold cosmic power. Nothing is left to corrupt.' };
      }
      // The first free-or-mortal slot takes the cosmic God Stat; a cosmic slot is never overwritten.
      const slot: 'prefix' | 'suffix' = !prefix?.cosmic ? 'prefix' : 'suffix';
      const pool = COSMIC_AFFIX_DEFS.filter((d) => d.kind === slot);
      const def = pool[Math.floor(Math.random() * pool.length)];
      const before = item.affixes[slot]?.name;
      item.affixes[slot] = { id: def.id, name: def.name, kind: slot, stat: def.stat, value: rollValue(def.min, def.max), god: true, cosmic: true };
      const affix = item.affixes[slot]!;
      return {
        ok: true,
        message: `${before ? `The ${before} ${slot} is twisted into` : 'A cosmic God Stat brands the'} <b>${affix.name}</b> (${describeAffix(affix)}). The weapon survived corruption.`,
      };
    }
    case 'soulPrism':
      return { ok: false, message: 'The Prism of Souls is fuel for Soul Transference at the Nameless Medium, not for attuning.' };
  }
}

const ZERO_ORBS: OrbCounts = { transmutation: 0, augmentation: 0, scouring: 0, exalted: 0, corrupted: 0, soulPrism: 0 };
const AFFIX_STATS: StatKey[] = ['damagePct', 'speedPct', 'critPct', 'movePct', 'lifeFlat', 'miningPct'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function cleanInt(v: unknown, fallback: number, min = 0, max = 1_000_000_000): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function cleanNum(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function cleanBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function cleanOrbs(raw: unknown, fallback: OrbCounts): OrbCounts {
  // An absent container keeps the fallback (default loadout); a present container fills missing keys with zero.
  if (raw === undefined || raw === null) return { ...fallback };
  const r = isRecord(raw) ? raw : {};
  const out: OrbCounts = { ...ZERO_ORBS };
  for (const key of ORB_WALLET) out[key] = cleanInt(r[key], 0, 0, 1_000_000);
  return out;
}

function cleanAffix(raw: unknown, kind: 'prefix' | 'suffix'): Affix | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  if (raw.kind !== kind || !AFFIX_STATS.includes(raw.stat as StatKey)) return null;
  const affix: Affix = {
    id: raw.id.slice(0, 40),
    name: raw.name.slice(0, 40),
    kind,
    stat: raw.stat as StatKey,
    value: cleanInt(raw.value, 0, 0, 200),
  };
  if (raw.god === true) affix.god = true;
  if (raw.cosmic === true) affix.cosmic = true;
  return affix;
}

function cleanTombstone(raw: unknown, legacy: boolean | 'v5'): TombstoneSave | null {
  if (!isRecord(raw)) return null;
  const gold = cleanInt(raw.gold, 0, 0, 1_000_000_000);
  const orbs = cleanOrbs(raw.orbs, ZERO_ORBS);
  if (gold <= 0 && !ORB_WALLET.some((k) => orbs[k] > 0)) return null;
  // Version 2 saves stored the world 80 rows lower: add the height difference.
  const rawY = legacy === true ? cleanNum(raw.y, 24, 2, 44) + (WORLD_H - LEGACY_WORLD_H) : cleanNum(raw.y, 24, 2, WORLD_H - 4);
  // Versions 3-4 stored a 512-wide world: stretch the tombstone column into the new biomes.
  const rawX = legacy === 'v5' ? migrateCol512(cleanNum(raw.x, 40, 1, LEGACY3_WORLD_W - 1)) : cleanNum(raw.x, 40, 1, WORLD_W - 1);
  return {
    x: cleanNum(rawX, 40, 1, WORLD_W - 1),
    y: cleanNum(rawY, WORLD_H - 24, 2, WORLD_H - 4),
    gold,
    orbs,
  };
}

// Maps a version 2 cell key (112-wide grid) to the current grid. Bedrock rows 46-47 are dropped.
function migrateCellKey(key: number): number | null {
  const col = key % LEGACY_WORLD_W;
  const row = Math.floor(key / LEGACY_WORLD_W);
  if (row > LEGACY_MAX_ROW || col >= LEGACY_WORLD_W) return null;
  return row * WORLD_W + col;
}

// Maps a version 3/4 cell key (512-wide grid) to the current grid.
const HELPER_ROW_LIMIT = LEGACY3_WORLD_H - 1;
function migrateCellKey512(key: number): number | null {
  if (key < 0 || key >= LEGACY3_WORLD_W * LEGACY3_WORLD_H) return null;
  const col = key % LEGACY3_WORLD_W;
  const row = Math.floor(key / LEGACY3_WORLD_W);
  if (row < 0 || row > HELPER_ROW_LIMIT || col >= LEGACY3_WORLD_W) return null;
  return row * WORLD_W + migrateCol512(col);
}

// Version 6 and older saves stored every pickaxe under the single tool key 'pickaxe' (the Astral Pickaxe).
function migrateToolKey(key: string): string {
  return key === 'pickaxe' ? 'astralPickaxe' : key;
}

// Keeps only valid chest stores: in-bounds cell keys, unique chests, 24 slots, each a valid stack.
// Chests may hold tools as well as materials now that tools are real inventory items.
function cleanChests(raw: unknown, legacy: boolean | 'v5', rowShift = 0): ChestSave[] {
  if (!Array.isArray(raw)) return [];
  const out: ChestSave[] = [];
  const seen = new Set<number>();
  const cellLimit = WORLD_W * WORLD_H;
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const key = entry.key;
    if (typeof key !== 'number' || !Number.isInteger(key)) continue;
    let newKey = key;
    if (legacy === true) {
      if (key < 0 || key >= LEGACY_WORLD_W * LEGACY_WORLD_H) continue;
      const mapped = migrateCellKey(key);
      if (mapped === null) continue;
      newKey = mapped;
    } else if (legacy === 'v5') {
      const mapped = migrateCellKey512(key);
      if (mapped === null) continue;
      newKey = mapped;
    } else if (rowShift !== 0) {
      const col = key % WORLD_W;
      const row = Math.floor(key / WORLD_W) + rowShift;
      if (row < 0 || row >= WORLD_H) continue;
      newKey = row * WORLD_W + col;
    }
    if (newKey < 0 || newKey >= cellLimit || seen.has(newKey)) continue;
    seen.add(newKey);
    const rawSlots = Array.isArray(entry.slots) ? entry.slots : [];
    const slots: (InvStack | null)[] = [];
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const s = rawSlots[i];
      const key = isRecord(s) && typeof s.key === 'string' ? migrateToolKey(s.key) : '';
      if (!isRecord(s) || !isInvKey(key)) {
        slots.push(null);
        continue;
      }
      if (isToolKey(key)) {
        slots.push({ key, count: 1 });
        continue;
      }
      const count = cleanInt(s.count, 0, 0, STACK_MAX);
      slots.push(count > 0 ? { key, count } : null);
    }
    out.push({ key: newKey, slots });
  }
  return out;
}

// Keeps only valid planted crops: in-bounds cells, unique spots, known crop kinds and a sane growth time.
function cleanCrops(raw: unknown): CropSave[] {
  if (!Array.isArray(raw)) return [];
  const out: CropSave[] = [];
  const seen = new Set<number>();
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const col = entry.col, row = entry.row;
    if (typeof col !== 'number' || typeof row !== 'number' || !Number.isInteger(col) || !Number.isInteger(row)) continue;
    if (col < 0 || col >= WORLD_W || row < 1 || row >= WORLD_H) continue;
    const kind: CropKind | null = entry.kind === 'glowherb' ? 'glowherb' : entry.kind === 'embercap' ? 'embercap' : null;
    if (!kind) continue;
    const key = row * WORLD_W + col;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ col, row, kind, t: cleanNum(entry.t, 0, 0, CROP_GROW_SECONDS[kind]) });
    if (out.length >= 400) break;
  }
  return out;
}

// ---------- Inventory slot normalization & legacy migration ----------

const LEGACY_HOTBAR_SLOTS = ['pickaxe', 'sword', 'dirt', 'plank', 'campfire', 'chest', 'soup', 'stew', 'flask', 'elixir'] as const;
const LEGACY_HOTBAR_RESOURCE: Record<string, ItemKey> = {
  dirt: 'dirt', plank: 'planks', campfire: 'campfires', chest: 'chests',
  soup: 'soup', stew: 'stew', flask: 'flask', elixir: 'elixir',
};

type InventoryArrays = { hotbar: (InvStack | null)[]; pack: (InvStack | null)[] };

function cleanInvStack(raw: unknown, seenTools: Set<string>): InvStack | null {
  if (!isRecord(raw) || typeof raw.key !== 'string') return null;
  const key = migrateToolKey(raw.key);
  if (!isInvKey(key)) return null;
  if (isToolKey(key)) {
    if (seenTools.has(key)) return null;
    seenTools.add(key);
    return { key, count: 1 };
  }
  const count = cleanInt(raw.count, 0, 0, STACK_MAX);
  return count > 0 ? { key, count } : null;
}

function addTool(hotbar: (InvStack | null)[], pack: (InvStack | null)[], cap: number, tool: ToolKey): void {
  const free = hotbar.indexOf(null);
  if (free >= 0) hotbar[free] = { key: tool, count: 1 };
  else invAdd(hotbar, pack, cap, tool, 1, true);
}

// At least one weapon must exist somewhere in the carried inventory so a damaged save cannot soft-lock combat.
function ensureSword(hotbar: (InvStack | null)[], pack: (InvStack | null)[], cap: number, seenTools: Set<string>): void {
  if (WEAPON_IDS.some((id) => seenTools.has(id))) return;
  addTool(hotbar, pack, cap, 'sword');
  seenTools.add('sword');
}

// At least one pickaxe must exist in the inventory or a chest so mining cannot soft-lock.
export function ensurePickaxe(hotbar: (InvStack | null)[], pack: (InvStack | null)[], cap: number, chests: readonly ChestSave[]): void {
  const carried = [...hotbar, ...pack].some((s) => s !== null && isPickaxeId(s.key));
  if (carried) return;
  const stored = chests.some((c) => c.slots.some((s) => s !== null && isPickaxeId(s.key)));
  if (stored) return;
  addTool(hotbar, pack, cap, 'copperPickaxe');
}

// At least one rod must exist in the inventory or a chest so fishing is never locked out.
export function ensureRod(hotbar: (InvStack | null)[], pack: (InvStack | null)[], cap: number, chests: readonly ChestSave[]): void {
  const carried = [...hotbar, ...pack].some((s) => s !== null && isRodKey(s.key));
  if (carried) return;
  const stored = chests.some((c) => c.slots.some((s) => s !== null && isRodKey(s.key)));
  if (stored) return;
  const free = hotbar.indexOf(null);
  if (free >= 0) hotbar[free] = { key: 'driftwoodRod', count: 1 };
  else invAdd(hotbar, pack, cap, 'driftwoodRod', 1, true);
}

function cleanSlotInventory(rawHotbar: unknown, rawPack: unknown, cap: number): InventoryArrays {
  const hotbar = emptySlots(HOTBAR_SIZE);
  const pack = emptySlots(PACK_MAX);
  const seenTools = new Set<string>();
  const hotList = Array.isArray(rawHotbar) ? rawHotbar : [];
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    const stack = cleanInvStack(hotList[i], seenTools);
    if (stack) hotbar[i] = stack;
  }
  const packList = Array.isArray(rawPack) ? rawPack : [];
  for (let i = 0; i < PACK_MAX; i++) {
    const stack = cleanInvStack(packList[i], seenTools);
    if (stack) pack[i] = stack;
  }
  ensureSword(hotbar, pack, cap, seenTools);
  return { hotbar, pack };
}

// Versions 2 and 3 kept one count per resource plus a list of hotbar shortcuts and a bag key layout.
// Rebuild real stacks: hotbar shortcuts become stacks first, then the arranged pack layout, then any
// remaining totals (bottom-right pickups) so no item is lost or duplicated.
function migrateLegacyInventory(rawHotbar: unknown, rawBagLayout: unknown, rem: Partial<Record<ItemKey, number>>, cap: number): InventoryArrays {
  const hotbar = emptySlots(HOTBAR_SIZE);
  const pack = emptySlots(PACK_MAX);
  const seenTools = new Set<string>();

  const placeResource = (target: (InvStack | null)[], index: number, key: ItemKey): void => {
    const left = rem[key] ?? 0;
    if (left <= 0) return;
    const take = Math.min(STACK_MAX, left);
    target[index] = { key, count: take };
    rem[key] = left - take;
  };

  const legacyOrder = rawHotbar === undefined;
  const order: unknown[] = legacyOrder ? [...LEGACY_HOTBAR_SLOTS] : (Array.isArray(rawHotbar) ? rawHotbar : []);
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    const value = order[i];
    if (typeof value !== 'string') continue;
    if (value === 'pickaxe' || value === 'sword') {
      const tool: ToolKey = value === 'pickaxe' ? 'astralPickaxe' : 'sword';
      if (!seenTools.has(tool)) {
        hotbar[i] = { key: tool, count: 1 };
        seenTools.add(tool);
      }
      continue;
    }
    const resKey = LEGACY_HOTBAR_RESOURCE[value];
    if (resKey) placeResource(hotbar, i, resKey);
  }

  if (Array.isArray(rawBagLayout)) {
    const limit = Math.min(rawBagLayout.length, PACK_MAX);
    for (let i = 0; i < limit; i++) {
      const key = rawBagLayout[i];
      if (typeof key === 'string' && ITEM_ORDER.includes(key as ItemKey)) placeResource(pack, i, key as ItemKey);
    }
  }

  for (const key of ITEM_ORDER) {
    const left = rem[key] ?? 0;
    if (left > 0) {
      const added = invAdd(hotbar, pack, cap, key, left, true);
      rem[key] = left - added;
    }
  }
  ensureSword(hotbar, pack, cap, seenTools);
  return { hotbar, pack };
}

// Rebuilds a save from known-good fields so missing, NaN or out-of-range values from older
// or hand-edited saves cannot lock gold, health, upgrade levels or the world.
export function normalizeLoadedSave(raw: unknown): SaveData {
  const base = createDefaultSave();
  if (!isRecord(raw)) return base;
  const legacyWorld = raw.version === LEGACY_WORLD_VERSION;
  const legacy512World = raw.version === 3 || raw.version === 4;
  const legacyInventory = raw.version === LEGACY_WORLD_VERSION || raw.version === LEGACY_INVENTORY_VERSION;
  const legacyV5 = raw.version === 5;
  const legacyV6 = raw.version === 6;
  // Version 7 worlds were 16 rows shorter: the ground sits SKY_ROWS lower now, so lift its edits.
  const legacyV7 = raw.version === 7;
  // Version 10 is the world before the relayout: its character data is kept, its world data is not.
  const legacyV10 = raw.version === LEGACY_LAYOUT_SAVE_VERSION;
  // Version 11 has the fixed biome sides; version 12 shuffles the outer biomes between the sides.
  const legacyV11 = raw.version === LEGACY_BIOME_SIDES_SAVE_VERSION;
  const legacyV12 = raw.version === LEGACY_WIDTH_SAVE_VERSION;
  const legacyLayout = typeof raw.version === 'number' && raw.version <= LEGACY_LAYOUT_SAVE_VERSION;
  // Version 12 and older worlds are half the current width: their coordinates no longer match.
  const legacyWidth = typeof raw.version === 'number' && raw.version <= LEGACY_WIDTH_SAVE_VERSION;
  if (raw.version !== SAVE_VERSION && !legacyInventory && !legacy512World && !legacyV5 && !legacyV6 && !legacyV7 && !legacyV10 && !legacyV11 && !legacyV12) return base;
  const chestWorld: boolean | 'v5' = legacyWorld ? true : legacy512World ? 'v5' : false;

  const rawSword = isRecord(raw.sword) ? raw.sword : {};
  const rawAffixes = isRecord(rawSword.affixes) ? rawSword.affixes : {};
  const swordId: WeaponId = typeof rawSword.id === 'string' && (WEAPON_IDS as string[]).includes(rawSword.id)
    ? rawSword.id as WeaponId : 'sword';
  // Every owned weapon keeps its own record. Older saves stored only `sword`: it becomes the one weapon
  // they own, and a second weapon forged before this change keeps its id here.
  const rawWeapons = isRecord(raw.weapons) ? raw.weapons : null;
  const weapons = createDefaultWeapons();
  for (const id of WEAPON_IDS) {
    const rawItem = rawWeapons && isRecord(rawWeapons[id]) ? rawWeapons[id] : (rawWeapons ? null : id === swordId ? rawSword : null);
    if (!rawItem) continue;
    const aff = isRecord(rawItem.affixes) ? rawItem.affixes : {};
    weapons[id] = {
      ...createWeapon(id),
      upgradeLevel: cleanInt(rawItem.upgradeLevel, 0, 0, 9),
      affixes: {
        prefix: cleanAffix(aff.prefix, 'prefix'),
        suffix: cleanAffix(aff.suffix, 'suffix'),
      },
    };
  }
  const sword: ItemInstance = weapons[swordId];
  // Version 6 and older kept one pickaxe: it becomes the Astral Pickaxe and keeps its +level.
  const rawPickaxes = isRecord(raw.pickaxes) ? raw.pickaxes : null;
  const oldPickaxe = !rawPickaxes && isRecord(raw.pickaxe) ? raw.pickaxe : null;
  const pickaxes = createDefaultPickaxes();
  for (const id of PICKAXE_IDS) {
    const rawItem = rawPickaxes && isRecord(rawPickaxes[id]) ? rawPickaxes[id] : null;
    const level = rawItem
      ? cleanInt(rawItem.upgradeLevel, 0, 0, 9)
      : id === 'astralPickaxe' && oldPickaxe ? cleanInt(oldPickaxe.upgradeLevel, 0, 0, 9) : 0;
    pickaxes[id] = { ...createDefaultPickaxe(id), upgradeLevel: level };
  }

  const rawRes = isRecord(raw.resources) ? raw.resources : null;
  const emptyRes: Resources = {
    gold: 0, stones: 0, awakening: 0, wood: 0, gears: 0, fallenStars: 0, wardenSeal: 0, dirt: 0, planks: 0,
    campfires: 0, chests: 0, soup: 0, stew: 0, flask: 0, elixir: 0, fishSkewer: 0, fishChowder: 0, copperOre: 0, ironOre: 0,
    astralOre: 0, stoneBlocks: 0, cores: 0, glowherb: 0, embercap: 0, glowherbSeeds: 0, embercapSpores: 0, aetherDust: 0,
    fireOre: 0, frostOre: 0, jungleOre: 0, corruptionShards: 0, starMetal: 0, abyssalOre: 0, ignisOre: 0,
    glass: 0, prismShards: 0, vines: 0, ropes: 0, engineSigil: 0, voidIron: 0, starMetalHard: 0,
    riverMinnow: 0, verdantPerch: 0, glowKoi: 0, silverfin: 0, mireEel: 0, caveCatfish: 0, astralRay: 0, moonfin: 0,
    driftwoodRod: 0, copperRod: 0, astralRod: 0, abyssalRod: 0,
  };
  // Gold and stones are wallet currencies. Item counts are rebuilt from the slots below.
  const resources: Resources = { ...emptyRes };
  resources.gold = rawRes ? cleanInt(rawRes.gold, 0) : base.resources.gold;
  resources.stones = rawRes ? cleanInt(rawRes.stones, 0) : base.resources.stones;

  const rawBag = isRecord(raw.bag) ? raw.bag : null;
  const bag: BagState = {
    satchel: rawBag ? cleanBool(rawBag.satchel, false) : false,
    backpack: false,
  };
  bag.backpack = bag.satchel && (rawBag ? cleanBool(rawBag.backpack, false) : false);
  const cap = BASE_BAG_SLOTS + (bag.satchel ? SATCHEL_SLOTS : 0) + (bag.backpack ? BACKPACK_SLOTS : 0);
  const chests = cleanChests(raw.chests, chestWorld, legacyV7 ? SKY_ROWS : 0);
  const crops = cleanCrops(raw.crops);

  let inventory: InventoryArrays;
  if (legacyInventory) {
    const rem: Partial<Record<ItemKey, number>> = {};
    const fallback = new Map<ItemKey, number>(STARTER_ITEMS);
    for (const key of ITEM_ORDER) {
      rem[key] = rawRes ? cleanInt(rawRes[key], 0, 0, 1_000_000_000) : (fallback.get(key) ?? 0);
    }
    inventory = migrateLegacyInventory(raw.hotbar, raw.bagLayout, rem, cap);
  } else {
    inventory = cleanSlotInventory(raw.hotbar, raw.pack, cap);
  }
  // Older saves used the single key 'sword' for whatever weapon was equipped. That stack becomes the
  // weapon it really was, and the starter Astral Greatsword comes back as a second weapon.
  if (!rawWeapons && swordId !== 'sword') {
    const rename = (slots: (InvStack | null)[]): void => {
      for (const s of slots) if (s && s.key === 'sword') s.key = swordId;
    };
    rename(inventory.hotbar);
    rename(inventory.pack);
    for (const c of chests) rename(c.slots);
    if (![...inventory.hotbar, ...inventory.pack].some((s) => s?.key === 'sword')) {
      invAdd(inventory.hotbar, inventory.pack, cap, 'sword', 1, true);
    }
  }
  // Old saves kept one shared pickaxe: if it was carried, a migrated 'pickaxe' stack in a chest is a duplicate.
  if (!rawPickaxes) {
    const carriedAstral = [...inventory.hotbar, ...inventory.pack].some((s) => s !== null && s.key === 'astralPickaxe');
    if (carriedAstral) {
      for (const c of chests) {
        for (let i = 0; i < c.slots.length; i++) {
          if (c.slots[i]?.key === 'astralPickaxe') c.slots[i] = null;
        }
      }
    }
  }
  ensurePickaxe(inventory.hotbar, inventory.pack, cap, chests);
  ensureRod(inventory.hotbar, inventory.pack, cap, chests);

  const rawFlags = isRecord(raw.flags) ? raw.flags : {};
  const flags: WorldFlags = {
    wardenDefeated: cleanBool(rawFlags.wardenDefeated, base.flags.wardenDefeated),
    bloom: cleanBool(rawFlags.bloom, base.flags.bloom),
    caveBossDefeated: cleanBool(rawFlags.caveBossDefeated, base.flags.caveBossDefeated),
    desertKingDefeated: cleanBool(rawFlags.desertKingDefeated, base.flags.desertKingDefeated),
    glassification: cleanBool(rawFlags.glassification, base.flags.glassification),
    worldEngineDefeated: cleanBool(rawFlags.worldEngineDefeated, base.flags.worldEngineDefeated),
    shattering: cleanBool(rawFlags.shattering, base.flags.shattering),
  };
  // Saves from before the Shattering event: a fallen World Engine always means the sky is broken.
  if (flags.worldEngineDefeated) flags.shattering = true;

  const rawMastery = isRecord(raw.mastery) ? raw.mastery : {};
  // Per-class mastery (v6). Version 5 and older saves carried a single melee mastery: keep it as the melee tree.
  const rawClassMastery = isRecord(raw.classMastery) ? raw.classMastery : null;
  const classMastery = createDefaultClassMasteries();
  for (const cls of WEAPON_CLASS_IDS) {
    const m = classMastery[cls];
    if (rawClassMastery) {
      const rm = isRecord(rawClassMastery[cls]) ? rawClassMastery[cls] as Record<string, unknown> : {};
      m.level = cleanInt(rm.level, 1, 1, 999);
      m.xp = cleanInt(rm.xp, 0);
      const ranks = isRecord(rm.ranks) ? rm.ranks : {};
      for (const n of SKILL_TREES[cls]) {
        const r = cleanInt(ranks[n.id], 0, 0, n.maxRank);
        if (r > 0) m.ranks[n.id] = r;
      }
    }
  }
  if (!rawClassMastery) {
    classMastery.melee.level = cleanInt(rawMastery.level, base.mastery.level, 1, 999);
    classMastery.melee.xp = cleanInt(rawMastery.xp, base.mastery.xp);
  }
  const rawPlayer = isRecord(raw.player) ? raw.player : {};
  const collectedStars = Array.isArray(raw.collectedStars)
    ? Array.from(new Set(raw.collectedStars.filter((n): n is number =>
      typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < MAX_STARS)))
    : [];
  const tileLimit = WORLD_W * WORLD_H;
  const legacyTileLimit = LEGACY_WORLD_W * LEGACY_WORLD_H;
  const rawTileDiff = Array.isArray(raw.tileDiff) ? raw.tileDiff : [];
  const tileDiff: [number, number][] = [];
  for (const e of rawTileDiff) {
    if (!Array.isArray(e) || e.length !== 2 || !Number.isInteger(e[0]) || !Number.isInteger(e[1])) continue;
    if (e[1] < 0 || e[1] >= TILE_COUNT) continue;
    if (legacyWorld) {
      if (e[0] < 0 || e[0] >= legacyTileLimit) continue;
      const mapped = migrateCellKey(e[0]);
      if (mapped !== null) tileDiff.push([mapped, e[1]]);
    } else if (legacy512World) {
      const mapped = migrateCellKey512(e[0]);
      if (mapped !== null) tileDiff.push([mapped, e[1]]);
    } else if (legacyV7) {
      if (e[0] < 0 || e[0] >= LEGACY7_WORLD_H * WORLD_W) continue;
      const row = Math.floor(e[0] / WORLD_W) + SKY_ROWS;
      if (row >= WORLD_H) continue;
      tileDiff.push([row * WORLD_W + (e[0] % WORLD_W), e[1]]);
    } else if (e[0] >= 0 && e[0] < tileLimit) {
      tileDiff.push([e[0], e[1]]);
    }
  }
  // Saves from the old altar days stored hasAwakening: hand the Awakening item to the inventory.
  const hadAwakening = raw.hasAwakening === true && !flags.wardenDefeated;
  if (hadAwakening) {
    invAdd(inventory.hotbar, inventory.pack, cap, 'awakening', 1, true);
  }

  // Saves written before the 10-slot hotbar stored the Awakening at slot 5; point those at the sword.
  // Empty hotbar slots stay selectable (like Terraria); only the index is clamped.
  const selectedSlot = rawBag || raw.chests !== undefined
    ? cleanInt(raw.selectedSlot, base.selectedSlot, 0, HOTBAR_SIZE - 1)
    : (raw.selectedSlot === 5 ? 1 : cleanInt(raw.selectedSlot, base.selectedSlot, 0, HOTBAR_SIZE - 1));

  const rawHp = cleanInt(rawPlayer.hp, base.player.hp, 0, 100_000);
  const rawPlayerY = legacyWorld ? cleanNum(rawPlayer.y, 24, 2, 44) + (WORLD_H - LEGACY_WORLD_H) : rawPlayer.y;
  const player: PlayerSave = {
    x: cleanNum(rawPlayer.x, base.player.x, 1.5, WORLD_W - 1.5),
    y: cleanNum(rawPlayerY, base.player.y, 2, PLAYER_MAX_Y),
    hp: rawHp > 0 ? rawHp : base.player.hp,
  };

  // Older saves had no relics field: they start with none forged.
  const ownedRelics: RelicId[] = Array.isArray(raw.relics)
    ? Array.from(new Set(raw.relics.filter((r): r is RelicId => typeof r === 'string' && RELIC_IDS.includes(r as RelicId))))
    : [];
  // Accessory slots: relics only. Saves from before the slots had every forged relic always active;
  // seat up to three of them in the slots and hand the rest out as relic items in the pack.
  const accessories = createDefaultAccessories();
  if (Array.isArray(raw.accessories)) {
    for (let i = 0; i < ACCESSORY_SLOTS; i++) {
      const s = raw.accessories[i];
      if (isRecord(s) && isRelicKey(s.key)) accessories[i] = { key: s.key, count: 1 };
    }
  } else {
    const leftover: RelicId[] = [];
    for (const id of ownedRelics) {
      const free = accessories.indexOf(null);
      if (free >= 0) accessories[free] = { key: id, count: 1 };
      else leftover.push(id);
    }
    for (const id of leftover) {
      const alreadyCarried = [...inventory.hotbar, ...inventory.pack].some((s) => s?.key === id);
      if (!alreadyCarried) invAdd(inventory.hotbar, inventory.pack, cap, id, 1, true);
    }
  }

  const save: SaveData = {
    version: SAVE_VERSION,
    seed: cleanInt(raw.seed, base.seed, 0, MAX_MAP_SEED),
    // Version 11 and older keep the fixed biome sides, so their world data still matches.
    biomeLayout: legacyV11 || legacyLayout
      ? BIOME_LAYOUT_FIXED
      : cleanInt(raw.biomeLayout, BIOME_LAYOUT_SHUFFLED, BIOME_LAYOUT_FIXED, BIOME_LAYOUT_SHUFFLED),
    sword,
    weapons,
    pickaxes,
    orbs: cleanOrbs(raw.orbs, base.orbs),
    relics: ownedRelics,
    accessories,
    resources,
    flags,
    mastery: {
      level: classMastery.melee.level,
      xp: classMastery.melee.xp,
    },
    classMastery,
    player,
    hasAwakening: cleanBool(raw.hasAwakening, base.hasAwakening) && !flags.wardenDefeated,
    hasThrusters: cleanBool(raw.hasThrusters, base.hasThrusters),
    collectedStars,
    explored: legacy512World ? migrateExplored512(raw.explored) : legacyV7 ? migrateExploredSky(raw.explored) : sanitizeExplored(raw.explored),
    tileDiff,
    enemiesKilled: cleanInt(raw.enemiesKilled, 0),
    playTime: cleanNum(raw.playTime, 0, 0, 1_000_000_000),
    selectedSlot,
    hotbar: inventory.hotbar,
    pack: inventory.pack,
    tombstone: cleanTombstone(raw.tombstone, chestWorld),
    bag,
    chests,
    crops,
    fishing: normalizeFishing(raw.fishing),
  };
  // Version 13 doubled every horizontal layer: version 12 and older saves keep their character and
  // progress flags but restart in the new sanctuary in the wider world. Version 11 also moved the
  // home camp to the middle, added oceans and made every stratum taller. Saves from an older layout
  // cannot keep tile edits, chests, exploration, collected stars or the tombstone: they all point at
  // old coordinates, so they are cleared.
  if (legacyWidth) {
    save.player.x = SPAWN_X;
    save.player.y = SPAWN_Y;
    save.tileDiff = [];
    save.chests = [];
    save.tombstone = null;
    save.explored = '';
    save.collectedStars = [];
    save.crops = [];
  }
  syncInventoryResources(save);
  return save;
}
