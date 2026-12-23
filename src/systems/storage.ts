// Backpack stacks, storage chests and bag upgrades.
// Counts live in Resources; backpack slots are derived from those counts (one stack per 99 items).
import type {
  BagState, ChestSave, ItemKey, ItemStack, Resources,
} from '../core/types';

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

// Display order for the backpack grid.
export const ITEM_ORDER: ItemKey[] = [
  'wood', 'gears', 'fallenStars', 'ironOre', 'astralOre',
  'fireOre', 'frostOre', 'jungleOre', 'corruptionShards', 'starMetal', 'abyssalOre', 'ignisOre',
  'glass', 'prismShards',
  'stoneBlocks', 'dirt', 'planks', 'campfires', 'chests',
  'glowherb', 'embercap', 'aetherDust',
  'soup', 'stew', 'flask', 'elixir',
  'cores',
];

export const ITEM_DEFS: Record<ItemKey, ItemDef> = {
  wood: { name: 'Wood', icon: 'wood', desc: 'Felled from trees. Used for planks, campfires, chests and the Awakening.', color: '#e0b48a' },
  gears: { name: 'Ancient Gear', icon: 'gear', desc: "Gear nodes in the wilds carry these. Ten forge Warden's Awakening.", color: '#ffd36b' },
  fallenStars: { name: 'Fallen Star', icon: 'star', desc: "A glowing star on the surface. One is needed for Warden's Awakening.", color: '#ffe08a' },
  ironOre: { name: 'Iron Ore', icon: 'iron', desc: 'Mined from iron veins in the hills. Used for storage chests.', color: '#ffd0bb' },
  astralOre: { name: 'Astral Ore', icon: 'astral', desc: 'Glowing cyan ore deep in the hills. Used for the Aether-Weave Backpack.', color: '#8ff7ff' },
  fireOre: { name: 'Fire Ore', icon: 'fireOre', desc: 'Warm ore from the Scorched Sands. Forges the Cinder Band relic at the Forge.', color: '#ff9a4a' },
  frostOre: { name: 'Frost Ore', icon: 'frostOre', desc: 'Cold blue ore from the Frostbound Peaks. Forges the Rimeglass Charm relic at the Forge.', color: '#9fe8ff' },
  jungleOre: { name: 'Jungle Ore', icon: 'jungleOre', desc: 'Overgrown ore from the Fungal Mire. Forges the Sporeward Crown relic at the Forge.', color: '#a6f06a' },
  corruptionShards: { name: 'Corruption Shard', icon: 'shard', desc: 'A humming crystal from the Astral Scar. Forges the Voidpulse Lens relic at the Forge.', color: '#ff8cec' },
  starMetal: { name: 'Star Metal', icon: 'starMetal', desc: 'Sky-forged metal from the Zenith islands. Forges the Star-Forged Signet relic at the Forge.', color: '#ffe08a' },
  abyssalOre: { name: 'Abyssal Ore', icon: 'abyssal', desc: 'Dark ore from the deep Caverns. Forges the Abyssal Lodestone relic at the Forge.', color: '#9aa6ff' },
  ignisOre: { name: 'Ignis Ore', icon: 'ignis', desc: 'Molten-hearted ore from the Core. Forges the Emberheart relic at the Forge.', color: '#ff7e5a' },
  stoneBlocks: { name: 'Stone', icon: 'stoneBlock', desc: 'Broken from stone and deepstone.', color: '#c6d2e3' },
  dirt: { name: 'Dirt', icon: 'dirt', desc: 'Dig ground and place it again from the hotbar with right-click.', color: '#e0b48a' },
  planks: { name: 'Wooden Platform', icon: 'plank', desc: 'One-way platforms. Place with right-click, drop through with S + Space.', color: '#ffe0b4' },
  campfires: { name: 'Campfire', icon: 'campfire', desc: 'Warmth regeneration aura. Rest with E for a full heal, Well Fed and a save.', color: '#ffcf6b' },
  chests: { name: 'Storage Chest', icon: 'chest', desc: 'Place with right-click, then press E to store or take items. Holds 24 stacks.', color: '#f0b56a' },
  glowherb: { name: 'Glowherb', icon: 'herb', desc: 'A glowing herb that regrows in the wilds. Cooking and alchemy ingredient.', color: '#7ff7d6' },
  embercap: { name: 'Ember Cap', icon: 'cap', desc: 'A warm mushroom that regrows in the wilds. Cooking and alchemy ingredient.', color: '#ff9d5c' },
  aetherDust: { name: 'Aether Dust', icon: 'dust', desc: 'Dropped by forest creatures. Used in stews, flasks and elixirs.', color: '#c9a8ff' },
  soup: { name: 'Swiftness Soup', icon: 'soup', desc: 'Use from the hotbar: +15% move speed for 60 seconds.', color: '#8df7a5' },
  stew: { name: 'Hearty Stew', icon: 'stew', desc: 'Use from the hotbar: +30 max HP and +1.5 HP/s regeneration for 120 seconds.', color: '#ffb56b' },
  flask: { name: 'Aegis Flask', icon: 'flask', desc: 'Use from the hotbar: absorbs the next hit, then recharges every 30 seconds. Lasts 120 seconds.', color: '#ffd36b' },
  elixir: { name: 'Tesla Elixir', icon: 'elixir', desc: 'Use from the hotbar: melee hits chain lightning to 3 nearby foes for 60 seconds.', color: '#9fe9ff' },
  cores: { name: "Warden's Core", icon: 'core', desc: 'Trophy of the Overgrown Warden. Proof that the Bloom has begun.', color: '#7ff7ff' },
  glass: { name: 'Living Glass', icon: 'glass', desc: 'A block of living glass from the Glassified dunes of Scorched Sands. Forges the Prismatic Crown relic at the Forge.', color: '#9fe9f4' },
  prismShards: { name: 'Prismatic Shard', icon: 'prism', desc: 'A rainbow crystal that rises from the Glassified Scorched Sands. Forges the Prismatic Crown relic at the Forge.', color: '#ffd9f2' },
};

export function bagCapacity(bag: BagState): number {
  return BASE_BAG_SLOTS + (bag.satchel ? SATCHEL_SLOTS : 0) + (bag.backpack ? BACKPACK_SLOTS : 0);
}

function stackCount(count: number): number {
  return count > 0 ? Math.ceil(count / STACK_MAX) : 0;
}

export function bagSlotsUsed(res: Resources): number {
  let used = 0;
  for (const key of ITEM_ORDER) used += stackCount(res[key]);
  return used;
}

// How many more of `key` fit before the backpack runs out of stacks or stack space.
function bagSpaceFor(res: Resources, capacity: number, key: ItemKey): number {
  const cur = res[key];
  let space = 0;
  if (cur > 0 && cur % STACK_MAX !== 0) space += STACK_MAX - (cur % STACK_MAX);
  const free = Math.max(0, capacity - bagSlotsUsed(res));
  space += free * STACK_MAX;
  return space;
}

// True when every gain fits at once (used before breaking tiles or moving whole chests).
export function fitsAll(res: Resources, capacity: number, gains: [ItemKey, number][]): boolean {
  const added = new Map<ItemKey, number>();
  for (const [key, n] of gains) added.set(key, (added.get(key) ?? 0) + n);
  let used = 0;
  for (const key of ITEM_ORDER) used += stackCount(res[key] + (added.get(key) ?? 0));
  return used <= capacity;
}

// Adds as many as fit and returns the amount that was added.
export function addItem(res: Resources, capacity: number, key: ItemKey, n: number): number {
  if (n <= 0) return 0;
  const added = Math.min(n, bagSpaceFor(res, capacity, key));
  res[key] += added;
  return added;
}

// Backpack slots in display order. `layout` holds one entry per placed stack (null marks a gap);
// stacks that are not listed yet (new pickups or extra stacks) append after the arranged area.
// When the bag overflows (guaranteed rewards), the extra stacks are appended after the grid.
export function bagSlots(res: Resources, capacity: number, layout: (ItemKey | null)[] = []): (ItemStack | null)[] {
  const left: Partial<Record<ItemKey, number>> = {};
  for (const key of ITEM_ORDER) left[key] = res[key];
  const takeStack = (key: ItemKey): ItemStack | null => {
    const remaining = left[key] ?? 0;
    if (remaining <= 0) return null;
    const take = Math.min(STACK_MAX, remaining);
    left[key] = remaining - take;
    return { key, count: take };
  };
  const out: (ItemStack | null)[] = [];
  for (let i = 0; i < layout.length; i++) {
    const key = layout[i];
    out.push(key && ITEM_ORDER.includes(key) ? takeStack(key) : null);
  }
  for (const key of ITEM_ORDER) {
    let stack = takeStack(key);
    while (stack) {
      out.push(stack);
      stack = takeStack(key);
    }
  }
  while (out.length < capacity) out.push(null);
  return out;
}

// ---------- Chests ----------

export function createChestSlots(): (ItemStack | null)[] {
  return new Array<ItemStack | null>(CHEST_SLOTS).fill(null);
}

export function chestUsed(slots: (ItemStack | null)[]): number {
  let n = 0;
  for (const s of slots) if (s && s.count > 0) n++;
  return n;
}

// Adds as many as fit into the chest (partial stacks of the same item first, then empty slots).
export function chestAdd(slots: (ItemStack | null)[], key: ItemKey, n: number): number {
  let left = n;
  for (const s of slots) {
    if (left <= 0) break;
    if (s && s.key === key && s.count < STACK_MAX) {
      const take = Math.min(STACK_MAX - s.count, left);
      s.count += take;
      left -= take;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (!slots[i]) {
      const take = Math.min(STACK_MAX, left);
      slots[i] = { key, count: take };
      left -= take;
    }
  }
  return n - left;
}

// Adds into one chosen chest slot first (empty slot, or a partial stack of the same item).
export function chestAddToSlot(slots: (ItemStack | null)[], index: number, key: ItemKey, n: number): number {
  if (n <= 0 || index < 0 || index >= slots.length) return 0;
  const target = slots[index];
  if (!target) {
    const take = Math.min(STACK_MAX, n);
    slots[index] = { key, count: take };
    return take;
  }
  if (target.key === key && target.count < STACK_MAX) {
    const take = Math.min(STACK_MAX - target.count, n);
    target.count += take;
    return take;
  }
  return 0;
}

export function chestTotals(slots: (ItemStack | null)[]): [ItemKey, number][] {
  const map = new Map<ItemKey, number>();
  for (const s of slots) {
    if (s && s.count > 0) map.set(s.key, (map.get(s.key) ?? 0) + s.count);
  }
  return Array.from(map.entries());
}

export function findChest(chests: ChestSave[], key: number): ChestSave | undefined {
  return chests.find((c) => c.key === key);
}
