import type {
  Affix, BagState, ChestSave, InvStack, ItemInstance, ItemKey, MasteryState, OrbCounts, OrbType, PickaxeStats,
  RelicId, Resources, SaveData, StatKey, SwordStats, WorldFlags, PlayerSave, TombstoneSave, ToolKey,
} from '../core/types';
import {
  SAVE_VERSION, WORLD_H, PLAYER_MAX_Y, CAMP_SURFACE_ROW, WORLD_W, TILE_COUNT, HOTBAR_SIZE,
  LEGACY_WORLD_W, LEGACY_WORLD_H,
} from '../core/types';

// Number of Fallen Stars in the world (one per starCols entry in world.ts).
const MAX_STARS = 11;
// Save version 2 (112 x 48 world) is migrated to the current 512 x 128 world on load.
const LEGACY_WORLD_VERSION = 2;
// Versions 2 and 3 stored the hotbar as shortcuts and backpack stacks as a key layout; both migrate to slots.
const LEGACY_INVENTORY_VERSION = 3;
// Old bedrock rows (46-47) were dropped by the migration; old playable rows are 0-45.
const LEGACY_MAX_ROW = 45;
import {
  BACKPACK_SLOTS, BASE_BAG_SLOTS, CHEST_SLOTS, ITEM_ORDER, SATCHEL_SLOTS, STACK_MAX,
  isInvKey, isToolKey, stackMaxFor,
} from './storage';
import { PACK_MAX, emptySlots, invAdd, syncInventoryResources } from './inventory';
import { sanitizeExplored } from './exploration';
import { RELIC_IDS, relicBonuses } from './relics';
import { DEFAULT_MAP_SEED, MAX_MAP_SEED } from '../world/mapgen';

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
};

export const ORB_ORDER: OrbType[] = ['transmutation', 'augmentation', 'scouring', 'exalted'];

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

export function createDefaultPickaxe(): ItemInstance {
  return {
    id: 'pickaxe',
    name: 'Astral Pickaxe',
    baseDamage: 3,
    baseSpeed: 0.42,
    basePower: 2,
    baseTime: 0.42,
    upgradeLevel: 0,
    affixes: { prefix: null, suffix: null },
  };
}

export function createDefaultOrbs(): OrbCounts {
  return { transmutation: 2, augmentation: 2, scouring: 1, exalted: 1 };
}

// Starting carried items. They are placed into real inventory slots by createDefaultSave and by
// legacy saves that are missing item data; resources mirror the slot totals after sync.
const STARTER_ITEMS: [ItemKey, number][] = [
  ['dirt', 20], ['planks', 30], ['campfires', 2], ['chests', 1], ['soup', 2], ['glowherb', 2], ['embercap', 1],
];

// Gold and stones are wallet currencies; every other Resources count mirrors the inventory slots.
export function createDefaultResources(): Resources {
  return {
    gold: 280,
    stones: 2,
    wood: 0,
    gears: 0,
    fallenStars: 0,
    dirt: 0,
    planks: 0,
    campfires: 0,
    chests: 0,
    soup: 0,
    stew: 0,
    flask: 0,
    elixir: 0,
    ironOre: 0,
    astralOre: 0,
    stoneBlocks: 0,
    cores: 0,
    glowherb: 0,
    embercap: 0,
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
  };
}

// Terraria-style starting layout: the hotbar holds the tools and quick items in fixed slots 1-0,
// and the pack starts mostly empty with the herbs picked up into its bottom-right slots.
function createStarterInventory(): { hotbar: (InvStack | null)[]; pack: (InvStack | null)[] } {
  const hotbar = emptySlots(HOTBAR_SIZE);
  const pack = emptySlots(PACK_MAX);
  hotbar[0] = { key: 'pickaxe', count: 1 };
  hotbar[1] = { key: 'sword', count: 1 };
  hotbar[2] = { key: 'dirt', count: 20 };
  hotbar[3] = { key: 'planks', count: 30 };
  hotbar[4] = { key: 'campfires', count: 2 };
  hotbar[5] = { key: 'chests', count: 1 };
  hotbar[6] = { key: 'soup', count: 2 };
  pack[18] = { key: 'embercap', count: 1 };
  pack[19] = { key: 'glowherb', count: 2 };
  return { hotbar, pack };
}

export function createDefaultBag(): BagState {
  return { satchel: false, backpack: false };
}

export function createDefaultFlags(): WorldFlags {
  return { wardenDefeated: false, bloom: false, caveBossDefeated: false, desertKingDefeated: false, glassification: false };
}

export function createDefaultSave(seed: number = DEFAULT_MAP_SEED): SaveData {
  const inv = createStarterInventory();
  const save: SaveData = {
    version: SAVE_VERSION,
    seed,
    sword: createDefaultSword(),
    pickaxe: createDefaultPickaxe(),
    orbs: createDefaultOrbs(),
    relics: [],
    resources: createDefaultResources(),
    flags: createDefaultFlags(),
    mastery: { xp: 0, level: 1 },
    player: { x: 12.5, y: WORLD_H - CAMP_SURFACE_ROW, hp: 100 },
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

export function addMasteryXp(mastery: MasteryState, amount: number): number {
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

// Forge relics add their bonuses on top of the weapon's own stats (affixes, refinement, mastery).
export function computeSwordStats(sword: ItemInstance, mastery: MasteryState, relics: readonly RelicId[] = []): SwordStats {
  const level = sword.upgradeLevel;
  const upgradeMult = UPGRADE_BONUS[level] ?? 0;
  const relic = relicBonuses(relics);
  const affixDamagePct = sumAffix(sword, 'damagePct');
  const damagePct = affixDamagePct + relic.damagePct;
  const speedPct = sumAffix(sword, 'speedPct');
  const critPct = sumAffix(sword, 'critPct') + relic.critPct;
  const movePct = sumAffix(sword, 'movePct') + relic.movePct;
  const lifeFlat = sumAffix(sword, 'lifeFlat') + relic.lifeFlat;
  const masteryBonus = masteryBonusFor(mastery.level);
  const damage = sword.baseDamage * (1 + upgradeMult) * (1 + damagePct / 100) * (1 + masteryBonus);
  const displaySpeed = sword.baseSpeed / (1 + speedPct / 100);
  // The real swing interval is compressed for snappy play; the sheet value stays close to the GDD.
  const interval = (sword.baseSpeed * 0.45) / (1 + speedPct / 100);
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
  };
}

export function computePickaxeStats(pickaxe: ItemInstance, relics: readonly RelicId[] = []): PickaxeStats {
  const level = pickaxe.upgradeLevel;
  const relic = relicBonuses(relics);
  return {
    power: (pickaxe.basePower ?? 2) + level,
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
  if (item.id !== 'sword') {
    return { ok: false, message: 'Only weapons can hold attuned affixes in this prototype.' };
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
  }
}

const ZERO_ORBS: OrbCounts = { transmutation: 0, augmentation: 0, scouring: 0, exalted: 0 };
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
  for (const key of ORB_ORDER) out[key] = cleanInt(r[key], 0, 0, 1_000_000);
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
  return affix;
}

function cleanTombstone(raw: unknown, legacy: boolean): TombstoneSave | null {
  if (!isRecord(raw)) return null;
  const gold = cleanInt(raw.gold, 0, 0, 1_000_000_000);
  const orbs = cleanOrbs(raw.orbs, ZERO_ORBS);
  if (gold <= 0 && !ORB_ORDER.some((k) => orbs[k] > 0)) return null;
  // Version 2 saves stored the world 80 rows lower: add the height difference.
  const rawY = legacy ? cleanNum(raw.y, 24, 2, 44) + (WORLD_H - LEGACY_WORLD_H) : cleanNum(raw.y, 24, 2, WORLD_H - 4);
  return {
    x: cleanNum(raw.x, 40, 1, WORLD_W - 1),
    y: cleanNum(rawY, WORLD_H - 24, 2, WORLD_H - 4),
    gold,
    orbs,
  };
}

// Maps a version 2 cell key (112-wide grid) to the 512-wide grid. Bedrock rows 46-47 are dropped.
function migrateCellKey(key: number): number | null {
  const col = key % LEGACY_WORLD_W;
  const row = Math.floor(key / LEGACY_WORLD_W);
  if (row > LEGACY_MAX_ROW || col >= LEGACY_WORLD_W) return null;
  return row * WORLD_W + col;
}

// Keeps only valid chest stores: in-bounds cell keys, unique chests, 24 slots, each a valid stack.
// Chests may hold tools as well as materials now that tools are real inventory items.
function cleanChests(raw: unknown, legacy: boolean): ChestSave[] {
  if (!Array.isArray(raw)) return [];
  const out: ChestSave[] = [];
  const seen = new Set<number>();
  const cellLimit = WORLD_W * WORLD_H;
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const key = entry.key;
    if (typeof key !== 'number' || !Number.isInteger(key)) continue;
    let newKey = key;
    if (legacy) {
      if (key < 0 || key >= LEGACY_WORLD_W * LEGACY_WORLD_H) continue;
      const mapped = migrateCellKey(key);
      if (mapped === null) continue;
      newKey = mapped;
    }
    if (newKey < 0 || newKey >= cellLimit || seen.has(newKey)) continue;
    seen.add(newKey);
    const rawSlots = Array.isArray(entry.slots) ? entry.slots : [];
    const slots: (InvStack | null)[] = [];
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const s = rawSlots[i];
      if (!isRecord(s) || typeof s.key !== 'string' || !isInvKey(s.key)) {
        slots.push(null);
        continue;
      }
      if (isToolKey(s.key)) {
        slots.push({ key: s.key, count: 1 });
        continue;
      }
      const count = cleanInt(s.count, 0, 0, STACK_MAX);
      slots.push(count > 0 ? { key: s.key, count } : null);
    }
    out.push({ key: newKey, slots });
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
  if (!isRecord(raw) || typeof raw.key !== 'string' || !isInvKey(raw.key)) return null;
  const key = raw.key;
  if (isToolKey(key)) {
    if (seenTools.has(key)) return null;
    seenTools.add(key);
    return { key, count: 1 };
  }
  const count = cleanInt(raw.count, 0, 0, STACK_MAX);
  return count > 0 ? { key, count } : null;
}

// Both tools must always exist somewhere in the carried inventory so a damaged save cannot soft-lock mining.
function ensureTools(hotbar: (InvStack | null)[], pack: (InvStack | null)[], cap: number, seenTools: Set<string>): void {
  for (const tool of ['pickaxe', 'sword'] as ToolKey[]) {
    if (seenTools.has(tool)) continue;
    const free = hotbar.indexOf(null);
    if (free >= 0) hotbar[free] = { key: tool, count: 1 };
    else invAdd(hotbar, pack, cap, tool, 1, true);
    seenTools.add(tool);
  }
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
  ensureTools(hotbar, pack, cap, seenTools);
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
      if (!seenTools.has(value)) {
        hotbar[i] = { key: value, count: 1 };
        seenTools.add(value);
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
  ensureTools(hotbar, pack, cap, seenTools);
  return { hotbar, pack };
}

// Rebuilds a save from known-good fields so missing, NaN or out-of-range values from older
// or hand-edited saves cannot lock gold, health, upgrade levels or the world.
export function normalizeLoadedSave(raw: unknown): SaveData {
  const base = createDefaultSave();
  if (!isRecord(raw)) return base;
  const legacyWorld = raw.version === LEGACY_WORLD_VERSION;
  const legacyInventory = raw.version === LEGACY_WORLD_VERSION || raw.version === LEGACY_INVENTORY_VERSION;
  if (raw.version !== SAVE_VERSION && !legacyInventory) return base;

  const rawSword = isRecord(raw.sword) ? raw.sword : {};
  const rawAffixes = isRecord(rawSword.affixes) ? rawSword.affixes : {};
  const sword: ItemInstance = {
    ...base.sword,
    upgradeLevel: cleanInt(rawSword.upgradeLevel, 0, 0, 9),
    affixes: {
      prefix: cleanAffix(rawAffixes.prefix, 'prefix'),
      suffix: cleanAffix(rawAffixes.suffix, 'suffix'),
    },
  };
  const rawPickaxe = isRecord(raw.pickaxe) ? raw.pickaxe : {};
  const pickaxe: ItemInstance = {
    ...base.pickaxe,
    upgradeLevel: cleanInt(rawPickaxe.upgradeLevel, 0, 0, 9),
    affixes: { prefix: null, suffix: null },
  };

  const rawRes = isRecord(raw.resources) ? raw.resources : null;
  const emptyRes: Resources = {
    gold: 0, stones: 0, wood: 0, gears: 0, fallenStars: 0, dirt: 0, planks: 0,
    campfires: 0, chests: 0, soup: 0, stew: 0, flask: 0, elixir: 0, ironOre: 0,
    astralOre: 0, stoneBlocks: 0, cores: 0, glowherb: 0, embercap: 0, aetherDust: 0,
    fireOre: 0, frostOre: 0, jungleOre: 0, corruptionShards: 0, starMetal: 0, abyssalOre: 0, ignisOre: 0,
    glass: 0, prismShards: 0,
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

  const rawFlags = isRecord(raw.flags) ? raw.flags : {};
  const flags: WorldFlags = {
    wardenDefeated: cleanBool(rawFlags.wardenDefeated, base.flags.wardenDefeated),
    bloom: cleanBool(rawFlags.bloom, base.flags.bloom),
    caveBossDefeated: cleanBool(rawFlags.caveBossDefeated, base.flags.caveBossDefeated),
    desertKingDefeated: cleanBool(rawFlags.desertKingDefeated, base.flags.desertKingDefeated),
    glassification: cleanBool(rawFlags.glassification, base.flags.glassification),
  };

  const rawMastery = isRecord(raw.mastery) ? raw.mastery : {};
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
    } else if (e[0] >= 0 && e[0] < tileLimit) {
      tileDiff.push([e[0], e[1]]);
    }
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

  const save: SaveData = {
    version: SAVE_VERSION,
    seed: cleanInt(raw.seed, base.seed, 0, MAX_MAP_SEED),
    sword,
    pickaxe,
    orbs: cleanOrbs(raw.orbs, base.orbs),
    // Older saves had no relics field: they start with none forged.
    relics: Array.isArray(raw.relics)
      ? Array.from(new Set(raw.relics.filter((r): r is RelicId => typeof r === 'string' && RELIC_IDS.includes(r as RelicId))))
      : [],
    resources,
    flags,
    mastery: {
      level: cleanInt(rawMastery.level, base.mastery.level, 1, 999),
      xp: cleanInt(rawMastery.xp, base.mastery.xp),
    },
    player,
    hasAwakening: cleanBool(raw.hasAwakening, base.hasAwakening) && !flags.wardenDefeated,
    hasThrusters: cleanBool(raw.hasThrusters, base.hasThrusters),
    collectedStars,
    explored: sanitizeExplored(raw.explored),
    tileDiff,
    enemiesKilled: cleanInt(raw.enemiesKilled, 0),
    playTime: cleanNum(raw.playTime, 0, 0, 1_000_000_000),
    selectedSlot,
    hotbar: inventory.hotbar,
    pack: inventory.pack,
    tombstone: cleanTombstone(raw.tombstone, legacyWorld),
    bag,
    chests: cleanChests(raw.chests, legacyWorld),
  };
  syncInventoryResources(save);
  return save;
}
