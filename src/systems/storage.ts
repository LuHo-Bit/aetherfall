// Inventory item definitions, storage chests and pack upgrades.
// Slot data lives in core/types.ts; inventory operations live in systems/inventory.ts.
import type {
  BagState, ChestSave, InvKey, InvStack, ItemKey, PickaxeId, RelicId, ToolKey, WeaponId,
} from '../core/types';
import { PICKAXE_DEFS, PICKAXE_IDS, isPickaxeId } from './tools';
import { WEAPON_DEFS, WEAPON_ICONS, WEAPON_IDS, isWeaponId } from './weapons';
import { RELICS, RELIC_IDS, isRelicKey } from './relics';
import { FISH_DEFS, FISH_IDS, ROD_DEFS, ROD_IDS, type FishId, type RodId } from './fishing';

export const STACK_MAX = 99;
export const BASE_BAG_SLOTS = 20;
export const SATCHEL_SLOTS = 10;
export const BACKPACK_SLOTS = 20;
export const CHEST_SLOTS = 24;

export interface ItemDef {
  name: string;
  icon: string;
  desc: string;
  color: string;
}

// Display/sort order for the pack grid (tools sort before materials).
export const ITEM_ORDER: ItemKey[] = [
  'wood', 'gears', 'fallenStars', 'wardenSeal', 'copperOre', 'ironOre', 'astralOre',
  'fireOre', 'frostOre', 'jungleOre', 'corruptionShards', 'starMetal', 'abyssalOre', 'ignisOre',
  'glass', 'prismShards',
  'stoneBlocks', 'dirt', 'planks', 'campfires', 'chests', 'ropes', 'vines',
  'glowherb', 'embercap', 'glowherbSeeds', 'embercapSpores', 'aetherDust',
  'soup', 'stew', 'flask', 'elixir', 'fishSkewer', 'fishChowder',
  'cores', 'awakening', 'engineSigil', 'voidIron', 'starMetalHard',
  ...FISH_IDS, ...ROD_IDS,
];

const CORE_ITEM_DEFS: Record<Exclude<ItemKey, FishId | RodId>, ItemDef> = {
  wood: { name: 'Wood', icon: 'wood', desc: 'Felled from trees. Used for planks, campfires, chests and the Awakening.', color: '#e0b48a' },
  gears: { name: 'Ancient Gear', icon: 'gear', desc: "Gear nodes in the wilds carry these. Ten forge Warden's Awakening.", color: '#ffd36b' },
  fallenStars: { name: 'Fallen Star', icon: 'star', desc: "A glowing star on the surface. One is needed for Warden's Awakening.", color: '#ffe08a' },
  wardenSeal: { name: "Warden's Seal", icon: 'seal', desc: "Taken from the Deepstone Vault chest after the Deepstone Golem falls. One is needed for Warden's Awakening.", color: '#ffcf6b' },
  copperOre: { name: 'Copper Ore', icon: 'copper', desc: 'Warm reddish ore near the surface of the Verdant Expanse. Forges Copper Pickaxes and early gear.', color: '#f0a060' },
  ironOre: { name: 'Iron Ore', icon: 'iron', desc: 'Mined from iron veins in the hills. Used for Iron Pickaxes, storage chests and weapons.', color: '#ffd0bb' },
  astralOre: { name: 'Astral Ore', icon: 'astral', desc: 'Glowing cyan ore deep in the hills. Used for the Aether-Weave Backpack.', color: '#8ff7ff' },
  fireOre: { name: 'Fire Ore', icon: 'fireOre', desc: 'Warm ore from the Scorched Sands. Forges the Cinder Band relic at the Forge.', color: '#ff9a4a' },
  frostOre: { name: 'Frost Ore', icon: 'frostOre', desc: 'Cold blue ore from the Frostbound Peaks. Forges the Rimeglass Charm relic at the Forge.', color: '#9fe8ff' },
  jungleOre: { name: 'Jungle Ore', icon: 'jungleOre', desc: 'Overgrown ore from the Fungal Mire. Forges the Sporeward Crown relic at the Forge.', color: '#a6f06a' },
  corruptionShards: { name: 'Corruption Shard', icon: 'shard', desc: 'A humming crystal from the Astral Scar. Forges the Voidpulse Lens relic at the Forge.', color: '#ff8cec' },
  starMetal: { name: 'Star Metal', icon: 'starMetal', desc: 'Sky-forged metal from the Zenith islands. Forges the Star-Forged Signet relic at the Forge.', color: '#ffe08a' },
  abyssalOre: { name: 'Abyssal Ore', icon: 'abyssal', desc: 'Dark ore from the deep Caverns. Forges the Abyssal Lodestone relic at the Forge.', color: '#9aa6ff' },
  ignisOre: { name: 'Ignis Ore', icon: 'ignis', desc: 'Molten-hearted ore from the Core. Forges the Emberheart relic at the Forge.', color: '#ff7e5a' },
  stoneBlocks: { name: 'Stone', icon: 'stoneBlock', desc: 'Broken from stone and deepstone.', color: '#c6d2e3' },
  dirt: { name: 'Dirt', icon: 'dirt', desc: 'Put it on the hotbar, select it and right-click to place it.', color: '#e0b48a' },
  planks: { name: 'Wooden Platform', icon: 'plank', desc: 'One-way platforms. Put them on the hotbar and right-click to place. Drop through with S + Space.', color: '#ffe0b4' },
  campfires: { name: 'Campfire', icon: 'campfire', desc: 'Warmth regeneration aura. Place it with right-click, then rest with E for a full heal, Well Fed and a save.', color: '#ffcf6b' },
  chests: { name: 'Storage Chest', icon: 'chest', desc: 'Put it on the hotbar, select it and right-click to place it. Press E to store or take items. Holds 24 stacks.', color: '#f0b56a' },
  vines: { name: 'Vines', icon: 'vine', desc: 'Cut from the vines that hang in the caves. One vine makes one rope at the Crafting Table.', color: '#7fe07a' },
  ropes: { name: 'Rope', icon: 'rope', desc: 'Put it on the hotbar and right-click to hang a rope. Hold W to climb up, S to slide down, and Space to jump off.', color: '#d9b98a' },
  glowherb: { name: 'Glowherb', icon: 'herb', desc: 'A glowing herb that regrows in the wilds. Cooking and alchemy ingredient.', color: '#7ff7d6' },
  embercap: { name: 'Ember Cap', icon: 'cap', desc: 'A warm mushroom that regrows in the wilds. Cooking and alchemy ingredient.', color: '#ff9d5c' },
  glowherbSeeds: { name: 'Glowherb Seeds', icon: 'seeds', desc: 'Plant on Grass, Dirt or Mycelium with right-click. Ripens in about 60 seconds; walk over the grown crop to harvest 2 Glowherb.', color: '#7ff7d6' },
  embercapSpores: { name: 'Ember Cap Spores', icon: 'spores', desc: 'Plant on Grass, Dirt or Mycelium with right-click. Ripens in about 75 seconds; walk over the grown crop to harvest 2 Ember Cap.', color: '#ff9d5c' },
  aetherDust: { name: 'Aether Dust', icon: 'dust', desc: 'Dropped by forest creatures. Used in stews, flasks and elixirs.', color: '#c9a8ff' },
  soup: { name: 'Swiftness Soup', icon: 'soup', desc: 'Select it on the hotbar and press LMB: +15% move speed for 60 seconds.', color: '#8df7a5' },
  stew: { name: 'Hearty Stew', icon: 'stew', desc: 'Select it on the hotbar and press LMB: +30 max HP and +1.5 HP/s regeneration for 120 seconds.', color: '#ffb56b' },
  flask: { name: 'Aegis Flask', icon: 'flask', desc: 'Select it on the hotbar and press LMB: absorbs the next hit, then recharges every 30 seconds. Lasts 120 seconds.', color: '#ffd36b' },
  elixir: { name: 'Tesla Elixir', icon: 'elixir', desc: 'Select it on the hotbar and press LMB: melee hits chain lightning to 3 nearby foes for 60 seconds.', color: '#9fe9ff' },
  fishSkewer: { name: 'Grilled Fish Skewer', icon: 'fishSkewer', desc: 'Cooked from river fish and an ember cap. Select it on the hotbar and press LMB: +20 max HP and +1 HP/s regeneration for 90 seconds.', color: '#ffb56b' },
  fishChowder: { name: "Angler's Chowder", icon: 'fishChowder', desc: "A silverfin chowder with glowherb. Select it on the hotbar and press LMB: bite times are 25% shorter and the hook window is 0.4 seconds longer for 120 seconds.", color: '#8ff7ff' },
  cores: { name: "Warden's Core", icon: 'core', desc: 'Trophy of the Overgrown Warden. Proof that the Bloom has begun.', color: '#7ff7ff' },
  awakening: { name: "Warden's Awakening", icon: 'awakening', desc: 'Select it on the hotbar and press LMB anywhere in the world to summon the Overgrown Warden. Used up when it summons.', color: '#ff8ed8' },
  glass: { name: 'Living Glass', icon: 'glass', desc: 'A block of living glass from the Glassified dunes of Scorched Sands. Forges the Prismatic Crown relic at the Forge.', color: '#9fe9f4' },
  prismShards: { name: 'Prismatic Shard', icon: 'prism', desc: 'A rainbow crystal that rises from the Glassified Scorched Sands. Forges the Prismatic Crown relic at the Forge.', color: '#ffd9f2' },
  engineSigil: { name: 'Engine Sigil', icon: 'engine', desc: 'Select it on the hotbar and press LMB anywhere in the world to summon The World Engine. Used up when it summons.', color: '#ffb15c' },
  voidIron: { name: 'Void-Iron', icon: 'voidIron', desc: 'Hardmode ore. It grows in the Caverns after The Shattering. Needs the Star Metal pickaxe. Forges the Shatterheart at the Forge.', color: '#b06aff' },
  starMetalHard: { name: 'Star-Metal', icon: 'starHard', desc: 'Hardmode ore. It grows in the Core after The Shattering. Needs the Ignis pickaxe. Forges the Shatterheart at the Forge.', color: '#ffe6a0' },
};

// Fish and rods are plain items: their names, icons and descriptions come from systems/fishing.ts.
const FISH_ITEM_DEFS = FISH_IDS.reduce((acc, id) => {
  const f = FISH_DEFS[id];
  acc[id] = { name: f.name, icon: f.icon, desc: f.desc, color: f.color };
  return acc;
}, {} as Record<FishId, ItemDef>);

const ROD_ITEM_DEFS = ROD_IDS.reduce((acc, id) => {
  const r = ROD_DEFS[id];
  acc[id] = { name: r.name, icon: r.icon, desc: `${r.desc} Put it on the hotbar, aim at water and press LMB to cast.`, color: r.color };
  return acc;
}, {} as Record<RodId, ItemDef>);

export const ITEM_DEFS: Record<ItemKey, ItemDef> = {
  ...CORE_ITEM_DEFS,
  ...FISH_ITEM_DEFS,
  ...ROD_ITEM_DEFS,
};

export const TOOL_KEYS: ToolKey[] = [...PICKAXE_IDS, ...WEAPON_IDS, ...RELIC_IDS];

const PICKAXE_TOOL_DEFS = PICKAXE_IDS.reduce((acc, id) => {
  const def = PICKAXE_DEFS[id];
  acc[id] = { name: def.name, icon: def.icon, desc: def.desc, color: def.color };
  return acc;
}, {} as Record<PickaxeId, ItemDef>);

// Every forged weapon is its own tool item, so the pack can hold several weapons at once.
const WEAPON_TOOL_DEFS = WEAPON_IDS.reduce((acc, id) => {
  const def = WEAPON_DEFS[id];
  acc[id] = { name: def.name, icon: WEAPON_ICONS[id], desc: `${def.mechanic} ${def.description} Refine and attune it at the Forge.`, color: def.color };
  return acc;
}, {} as Record<WeaponId, ItemDef>);

// Forged relics are single accessory items: carry them in the pack or wear them in an accessory slot.
const RELIC_TOOL_DEFS = RELICS.reduce((acc, relic) => {
  acc[relic.id] = { name: relic.name, icon: relic.icon, desc: `${relic.effect} Wear it in an accessory slot in your inventory.`, color: '#ffe2a0' };
  return acc;
}, {} as Record<RelicId, ItemDef>);

export const TOOL_DEFS: Record<ToolKey, ItemDef> = {
  ...PICKAXE_TOOL_DEFS,
  ...WEAPON_TOOL_DEFS,
  ...RELIC_TOOL_DEFS,
};

export function isPickaxeKey(key: unknown): key is PickaxeId {
  return isPickaxeId(key);
}

export function isWeaponKey(key: unknown): key is WeaponId {
  return isWeaponId(key);
}

export function isToolKey(key: unknown): key is ToolKey {
  return isPickaxeId(key) || isWeaponId(key) || isRelicKey(key);
}

export function isItemKey(key: unknown): key is ItemKey {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(ITEM_DEFS, key);
}

export function isInvKey(key: unknown): key is InvKey {
  return isToolKey(key) || isItemKey(key);
}

export function invKeyDef(key: InvKey): ItemDef {
  return isToolKey(key) ? TOOL_DEFS[key] : ITEM_DEFS[key];
}

export function invKeyName(key: InvKey): string {
  return invKeyDef(key).name;
}

// Stack limit for one slot: 99 for materials and meals, 1 for tools.
export function stackMaxFor(key: InvKey): number {
  return isToolKey(key) ? 1 : STACK_MAX;
}

// Number of unlocked pack slots (the hotbar is always a separate row of 10).
export function bagCapacity(bag: BagState): number {
  return BASE_BAG_SLOTS + (bag.satchel ? SATCHEL_SLOTS : 0) + (bag.backpack ? BACKPACK_SLOTS : 0);
}

// ---------- Chests ----------

export function createChestSlots(): (InvStack | null)[] {
  return new Array<InvStack | null>(CHEST_SLOTS).fill(null);
}

export function chestUsed(slots: (InvStack | null)[]): number {
  let n = 0;
  for (const s of slots) if (s && s.count > 0) n++;
  return n;
}

// Adds as many as fit into the chest (partial stacks of the same item first, then empty slots).
export function chestAdd(slots: (InvStack | null)[], key: InvKey, n: number): number {
  if (n <= 0) return 0;
  const max = stackMaxFor(key);
  let left = Math.round(n);
  for (const s of slots) {
    if (left <= 0) break;
    if (s && s.key === key && s.count < max) {
      const take = Math.min(max - s.count, left);
      s.count += take;
      left -= take;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (!slots[i]) {
      const take = Math.min(max, left);
      slots[i] = { key, count: take };
      left -= take;
    }
  }
  return Math.round(n) - left;
}

// Adds into one chosen chest slot first (empty slot, or a partial stack of the same item).
export function chestAddToSlot(slots: (InvStack | null)[], index: number, key: InvKey, n: number): number {
  if (n <= 0 || index < 0 || index >= slots.length) return 0;
  const max = stackMaxFor(key);
  const target = slots[index];
  if (!target) {
    const take = Math.min(max, Math.round(n));
    slots[index] = { key, count: take };
    return take;
  }
  if (target.key === key && target.count < max) {
    const take = Math.min(max - target.count, Math.round(n));
    target.count += take;
    return take;
  }
  return 0;
}

export function chestTotals(slots: readonly (InvStack | null)[]): [InvKey, number][] {
  const map = new Map<InvKey, number>();
  for (const s of slots) {
    if (s && s.count > 0) map.set(s.key, (map.get(s.key) ?? 0) + s.count);
  }
  return Array.from(map.entries());
}

export function findChest(chests: ChestSave[], key: number): ChestSave | undefined {
  return chests.find((c) => c.key === key);
}
