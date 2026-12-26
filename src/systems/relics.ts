// Forge relics: accessory items forged from the ores of the outer biomes, the Zenith, the Caverns, the Core and the Glassified Scorched Sands.
// A relic is forged once (SaveData.relics tracks ownership). Its item sits in an accessory slot (SaveData.accessories) or in the pack,
// and its bonus is active only while it is worn in an accessory slot.
import type { InvStack, ItemKey, RelicId } from '../core/types';

// Number of worn accessory slots in the inventory (GDD: start with 3).
export const ACCESSORY_SLOTS = 3;

export interface RelicBonuses {
  damagePct: number;
  critPct: number;
  movePct: number;
  lifeFlat: number;
  miningPct: number;
}

export interface RelicDef {
  id: RelicId;
  name: string;
  icon: string; // icon key in ui/icons.ts (the ore's icon)
  source: string;
  // True for the four relics forged from the outer-biome ores (Scorched Sands, Frostbound Peaks, Fungal Mire, Astral Scar).
  outer?: boolean;
  effect: string;
  flavor: string;
  gold: number;
  cost: [ItemKey, number][];
  // Stat bonuses on top of the weapon's own stats (affixes, refinement, mastery).
  bonus?: Partial<RelicBonuses>;
}

export const RELICS: RelicDef[] = [
  {
    id: 'cinderBand',
    name: 'Cinder Band',
    icon: 'fireOre',
    source: 'Scorched Sands',
    outer: true,
    effect: 'Glass Storms and magma deal half damage. +8% sword damage.',
    flavor: 'Fire Ore hammered thin over an iron core. It stays warm in the coldest cave.',
    gold: 120,
    cost: [['fireOre', 6], ['ironOre', 4]],
    bonus: { damagePct: 8 },
  },
  {
    id: 'rimeglassCharm',
    name: 'Rimeglass Charm',
    icon: 'frostOre',
    source: 'Frostbound Peaks',
    outer: true,
    effect: 'Ice no longer slips under you, and Blizzards shove you 70% less.',
    flavor: 'Frost Ore set in a toothed gear frame. The cold grips itself.',
    gold: 120,
    cost: [['frostOre', 6], ['gears', 4]],
  },
  {
    id: 'sporewardCrown',
    name: 'Sporeward Crown',
    icon: 'jungleOre',
    source: 'Fungal Mire',
    outer: true,
    effect: 'Toxic Spores do no harm. +10 max health and +1 HP/s regeneration.',
    flavor: 'A living ring of Jungle Ore and Glowherb that breathes for you.',
    gold: 120,
    cost: [['jungleOre', 6], ['glowherb', 4]],
    bonus: { lifeFlat: 10 },
  },
  {
    id: 'voidpulseLens',
    name: 'Voidpulse Lens',
    icon: 'shard',
    source: 'Astral Scar',
    outer: true,
    effect: 'Gravity Wells pull you 70% less. +8% critical chance.',
    flavor: 'A Corruption Shard polished until it looks back.',
    gold: 120,
    cost: [['corruptionShards', 6], ['aetherDust', 4]],
    bonus: { critPct: 8 },
  },
  {
    id: 'starforgedSignet',
    name: 'Star-Forged Signet',
    icon: 'starMetal',
    source: 'The Zenith',
    effect: '+12% sword damage and +10% critical chance.',
    flavor: 'Star Metal and a fallen star, folded into one bright band.',
    gold: 180,
    cost: [['starMetal', 5], ['fallenStars', 1]],
    bonus: { damagePct: 12, critPct: 10 },
  },
  {
    id: 'abyssalLodestone',
    name: 'Abyssal Lodestone',
    icon: 'abyssal',
    source: 'The Caverns',
    effect: '+25% mining speed. Every ore and shard block yields +1.',
    flavor: 'Abyssal Ore wound around Astral Ore. It hums when it nears a vein.',
    gold: 180,
    cost: [['abyssalOre', 6], ['astralOre', 4]],
    bonus: { miningPct: 25 },
  },
  {
    id: 'emberheart',
    name: 'Emberheart',
    icon: 'ignis',
    source: 'The Core',
    effect: '+25% sword damage, +30 max health and +10% move speed.',
    flavor: 'An Ignis Ore core bound in Star Metal and Abyssal Ore. It beats like the World Engine.',
    gold: 250,
    cost: [['ignisOre', 6], ['starMetal', 3], ['abyssalOre', 3]],
    bonus: { damagePct: 25, lifeFlat: 30, movePct: 10 },
  },
  {
    id: 'shatterheart',
    name: 'Shatterheart',
    icon: 'voidIron',
    source: 'The Shattering',
    effect: '+30% sword damage, +10% critical chance and +15% mining speed.',
    flavor: 'Void-Iron and Star-Metal from the broken world, folded into a heart that still beats. The seal is gone; this is the proof you can carry.',
    gold: 500,
    cost: [['voidIron', 8], ['starMetalHard', 6]],
    bonus: { damagePct: 30, critPct: 10, miningPct: 15 },
  },
  {
    id: 'prismaticCrown',
    name: 'Prismatic Crown',
    icon: 'prismCrown',
    source: 'The Glass Court',
    effect: '+20% sword damage, +12% critical chance and +25 max health. Living Glass shards deal half damage to you.',
    flavor: 'Living Glass and Prismatic Shards set in a circlet of cooled light. The Glass Court remembers its King.',
    gold: 300,
    cost: [['glass', 12], ['prismShards', 6]],
    bonus: { damagePct: 20, critPct: 12, lifeFlat: 25 },
  },
];

export const RELIC_BY_ID: Record<RelicId, RelicDef> = Object.fromEntries(
  RELICS.map((r) => [r.id, r]),
) as Record<RelicId, RelicDef>;

export const RELIC_IDS: RelicId[] = RELICS.map((r) => r.id);
// The four outer-biome relics, tracked as a set by the World Thread card after the Bloom.
export const OUTER_RELICS: RelicDef[] = RELICS.filter((r) => r.outer);

export function hasRelic(owned: readonly RelicId[], id: RelicId): boolean {
  return owned.includes(id);
}

export function isRelicKey(key: unknown): key is RelicId {
  return typeof key === 'string' && (RELIC_IDS as string[]).includes(key);
}

export function createDefaultAccessories(): (InvStack | null)[] {
  return new Array<InvStack | null>(ACCESSORY_SLOTS).fill(null);
}

// Relics worn in the accessory slots. Only these relics give their bonuses.
export function equippedRelics(accessories: readonly (InvStack | null)[] | undefined): RelicId[] {
  const out: RelicId[] = [];
  if (!Array.isArray(accessories)) return out;
  for (const s of accessories) {
    if (s && isRelicKey(s.key) && !out.includes(s.key)) out.push(s.key);
  }
  return out;
}

// Total stat bonus of the owned relics; unknown ids are ignored.
export function relicBonuses(owned: readonly RelicId[]): RelicBonuses {
  const out: RelicBonuses = { damagePct: 0, critPct: 0, movePct: 0, lifeFlat: 0, miningPct: 0 };
  for (const def of RELICS) {
    if (!owned.includes(def.id)) continue;
    const b = def.bonus;
    if (!b) continue;
    out.damagePct += b.damagePct ?? 0;
    out.critPct += b.critPct ?? 0;
    out.movePct += b.movePct ?? 0;
    out.lifeFlat += b.lifeFlat ?? 0;
    out.miningPct += b.miningPct ?? 0;
  }
  return out;
}
