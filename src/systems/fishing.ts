// Fishing: fish, rods, pools and Old Brine's angling trials.
// Fish and rods are plain item keys (see Resources and ITEM_DEFS); this module holds their stats,
// the pool lookup for a water cell, the catch roll, the reel difficulty and the quest chain.
import type { FishingSave, ItemKey, OrbType } from '../core/types';
import { CAVERN_TOP_ROW, OCEAN_W, WORLD_W } from '../core/types';
import { biomeAtCol } from '../world/biomes';

export type FishId =
  | 'riverMinnow' | 'verdantPerch' | 'glowKoi' | 'silverfin'
  | 'mireEel' | 'caveCatfish' | 'astralRay' | 'moonfin';
export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export type FishingPool = 'pond' | 'mire' | 'ocean' | 'cavern';
export type RodId = 'driftwoodRod' | 'copperRod' | 'astralRod' | 'abyssalRod';

export const FISH_RARITY_ORDER: FishRarity[] = ['common', 'uncommon', 'rare', 'legendary'];
export const FISH_RARITY_LABEL: Record<FishRarity, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary',
};
export const FISH_RARITY_COLOR: Record<FishRarity, string> = {
  common: '#cfe9e6', uncommon: '#7ff7d6', rare: '#8fd0ff', legendary: '#ffd36b',
};
const RARITY_RANK: Record<FishRarity, number> = { common: 0, uncommon: 1, rare: 2, legendary: 3 };

export interface FishDef {
  id: FishId;
  name: string;
  rarity: FishRarity;
  value: number;
  pools: FishingPool[];
  desc: string;
  color: string;
  icon: string;
}

export const FISH_IDS: FishId[] = [
  'riverMinnow', 'verdantPerch', 'glowKoi', 'silverfin',
  'mireEel', 'caveCatfish', 'astralRay', 'moonfin',
];

export const FISH_DEFS: Record<FishId, FishDef> = {
  riverMinnow: {
    id: 'riverMinnow', name: 'River Minnow', rarity: 'common', value: 12,
    pools: ['pond', 'mire', 'ocean', 'cavern'], icon: 'fishMinnow', color: '#cfe9e6',
    desc: 'A small silver fish that rises in every water. Worth 12 gold.',
  },
  verdantPerch: {
    id: 'verdantPerch', name: 'Verdant Perch', rarity: 'common', value: 20,
    pools: ['pond', 'mire', 'ocean'], icon: 'fishPerch', color: '#9fdc7a',
    desc: 'A green-and-gold perch of the Sanctuary Pond, the Mire ponds and the ocean. Worth 20 gold.',
  },
  glowKoi: {
    id: 'glowKoi', name: 'Glow Koi', rarity: 'uncommon', value: 45,
    pools: ['pond', 'mire'], icon: 'fishKoi', color: '#ffb060',
    desc: 'A glowing koi that shines in the Sanctuary Pond and Mire ponds. Worth 45 gold.',
  },
  silverfin: {
    id: 'silverfin', name: 'Silverfin', rarity: 'uncommon', value: 55,
    pools: ['pond', 'ocean', 'cavern'], icon: 'fishFin', color: '#bfe6ff',
    desc: 'A bright silver fish of the pond, the ocean and cavern lakes. Worth 55 gold.',
  },
  mireEel: {
    id: 'mireEel', name: 'Mire Eel', rarity: 'uncommon', value: 60,
    pools: ['mire'], icon: 'fishEel', color: '#c58cff',
    desc: 'A long purple eel that lives only in Fungal Mire ponds. Worth 60 gold.',
  },
  caveCatfish: {
    id: 'caveCatfish', name: 'Cave Catfish', rarity: 'rare', value: 110,
    pools: ['cavern'], icon: 'fishCat', color: '#7fa6c9',
    desc: 'A whiskered catfish from the cavern lakes below row 110. Worth 110 gold.',
  },
  astralRay: {
    id: 'astralRay', name: 'Astral Ray', rarity: 'rare', value: 140,
    pools: ['cavern'], icon: 'fishRay', color: '#ff8cec',
    desc: 'A glowing ray that glides through cavern lakes. Worth 140 gold.',
  },
  moonfin: {
    id: 'moonfin', name: 'Moonfin', rarity: 'legendary', value: 260,
    pools: ['ocean', 'cavern'], icon: 'fishMoon', color: '#fff0b8',
    desc: 'A pale golden legend of the Endless Ocean and the deep cavern lakes. Worth 260 gold.',
  },
};

export function isFishKey(key: unknown): key is FishId {
  return typeof key === 'string' && (FISH_IDS as string[]).includes(key);
}

export interface RodDef {
  id: RodId;
  name: string;
  // Highest fish rarity rank the rod can hook.
  tier: number;
  biteMin: number;
  biteMax: number;
  // Cast reach in tiles.
  range: number;
  // Catch zone size as a fraction of the reel track (0..1).
  zone: number;
  // Rarity weights per cast.
  weights: Partial<Record<FishRarity, number>>;
  cost: [ItemKey, number][];
  gold: number;
  // Angling trials that must be claimed before Old Brine sells this rod.
  questsNeeded: number;
  desc: string;
  color: string;
  icon: string;
}

export const ROD_IDS: RodId[] = ['driftwoodRod', 'copperRod', 'astralRod', 'abyssalRod'];

export const ROD_DEFS: Record<RodId, RodDef> = {
  driftwoodRod: {
    id: 'driftwoodRod', name: 'Driftwood Rod', tier: 1, biteMin: 2.4, biteMax: 4.4, range: 6, zone: 0.36,
    weights: { common: 0.70, uncommon: 0.30 }, cost: [], gold: 0, questsNeeded: 0,
    desc: 'Your first rod. Short reach, slow bites and a small catch zone. Hooks common and uncommon fish.',
    color: '#c9a36a', icon: 'rodWood',
  },
  copperRod: {
    id: 'copperRod', name: 'Copper Rod', tier: 1, biteMin: 1.8, biteMax: 3.4, range: 7.5, zone: 0.40,
    weights: { common: 0.55, uncommon: 0.45 }, cost: [['copperOre', 8], ['wood', 4]], gold: 120, questsNeeded: 0,
    desc: 'A sturdier rod with longer reach, faster bites and a wider catch zone. More uncommon fish.',
    color: '#e8965a', icon: 'rodCopper',
  },
  astralRod: {
    id: 'astralRod', name: 'Astral Rod', tier: 2, biteMin: 1.4, biteMax: 2.8, range: 9, zone: 0.44,
    weights: { common: 0.40, uncommon: 0.42, rare: 0.18 }, cost: [['astralOre', 8], ['ironOre', 4]], gold: 320, questsNeeded: 2,
    desc: 'Hooks rare fish: Cave Catfish and Astral Rays in the cavern lakes. Needs 2 trials claimed.',
    color: '#8ff7ff', icon: 'rodAstral',
  },
  abyssalRod: {
    id: 'abyssalRod', name: 'Abyssal Rod', tier: 3, biteMin: 1.0, biteMax: 2.2, range: 11, zone: 0.48,
    weights: { common: 0.24, uncommon: 0.40, rare: 0.28, legendary: 0.08 }, cost: [['abyssalOre', 8], ['starMetal', 4]], gold: 700, questsNeeded: 4,
    desc: 'The only rod that can hook a Moonfin. Fast bites, the longest reach and the widest catch zone. Needs 4 trials claimed.',
    color: '#b09cff', icon: 'rodAbyss',
  },
};

export function isRodKey(key: unknown): key is RodId {
  return typeof key === 'string' && (ROD_IDS as string[]).includes(key);
}

export function rodDefFor(key: unknown): RodDef | null {
  return isRodKey(key) ? ROD_DEFS[key] : null;
}

export const FISHING_POOL_LABEL: Record<FishingPool, string> = {
  pond: 'Sanctuary Pond', mire: 'Mire Pond', ocean: 'Endless Ocean', cavern: 'Cavern Lake',
};

// Which fish pool a water cell belongs to.
export function poolForCell(col: number, row: number): FishingPool {
  if (row >= CAVERN_TOP_ROW) return 'cavern';
  if (col < OCEAN_W || col >= WORLD_W - OCEAN_W) return 'ocean';
  if (biomeAtCol(col).id === 'mire') return 'mire';
  return 'pond';
}

// Rolls the catch for a hooked fish: the rod's rarity weights pick a rarity, then a fish of that
// rarity (or the next lower rarity that lives there) is chosen from the pool.
export function pickFish(rod: RodDef, pool: FishingPool, rng: () => number = Math.random): FishId {
  const roll = rng();
  let acc = 0;
  let wanted: FishRarity = 'common';
  for (const r of FISH_RARITY_ORDER) {
    acc += rod.weights[r] ?? 0;
    if (roll < acc) { wanted = r; break; }
  }
  const options = FISH_IDS
    .map((id) => FISH_DEFS[id])
    .filter((f) => f.pools.includes(pool) && RARITY_RANK[f.rarity] <= rod.tier);
  for (let r = RARITY_RANK[wanted]; r >= 0; r--) {
    const rarity = FISH_RARITY_ORDER[r];
    const atRarity = options.filter((f) => f.rarity === rarity);
    if (atRarity.length > 0) return atRarity[Math.floor(rng() * atRarity.length)].id;
  }
  return 'riverMinnow';
}

// Reel minigame difficulty per rarity: how fast the fish darts and how quickly it picks a new spot.
export const FISH_DIFFICULTY: Record<FishRarity, { speed: number; retarget: number }> = {
  common: { speed: 0.55, retarget: 0.85 },
  uncommon: { speed: 0.70, retarget: 0.72 },
  rare: { speed: 0.86, retarget: 0.60 },
  legendary: { speed: 1.02, retarget: 0.48 },
};

// ---------- Old Brine's angling trials ----------

export interface FishTarget {
  // 'any' counts every fish caught; otherwise it counts catches of that fish.
  kind: 'any' | FishId;
  need: number;
}

export interface FishingQuest {
  title: string;
  ask: string;
  targets: FishTarget[];
  gold: number;
  stones: number;
  orbs?: Partial<Record<OrbType, number>>;
}

export const FISHING_QUESTS: FishingQuest[] = [
  {
    title: 'A Line in the Water',
    ask: 'Old Brine taps his rod: "Start simple. Catch any 2 fish. The Sanctuary Pond is right at your feet."',
    targets: [{ kind: 'any', need: 2 }],
    gold: 80, stones: 0,
  },
  {
    title: 'Perch and Glow',
    ask: '"Verdant Perch and Glow Koi live in the Sanctuary Pond and the Mire ponds. A Copper Rod makes both easier."',
    targets: [{ kind: 'verdantPerch', need: 2 }, { kind: 'glowKoi', need: 1 }],
    gold: 150, stones: 1,
  },
  {
    title: 'Eels and Silver',
    ask: '"Mire Eels swim only in the Fungal Mire ponds. Silverfin rise in the pond, the Mire and the Endless Ocean."',
    targets: [{ kind: 'mireEel', need: 2 }, { kind: 'silverfin', need: 2 }],
    gold: 260, stones: 1,
  },
  {
    title: 'What the Dark Keeps',
    ask: '"Cave Catfish and Astral Rays live only in cavern lakes below row 110. Take an Astral Rod down."',
    targets: [{ kind: 'caveCatfish', need: 2 }, { kind: 'astralRay', need: 1 }],
    gold: 420, stones: 2,
  },
  {
    title: "The Moon's Own",
    ask: '"The Moonfin is a legend of the Endless Ocean and the deep cavern lakes. Only the Abyssal Rod can hook it. Bring one Moonfin and two Astral Rays."',
    targets: [{ kind: 'moonfin', need: 1 }, { kind: 'astralRay', need: 2 }],
    gold: 800, stones: 3, orbs: { soulPrism: 1 },
  },
];

export function defaultFishingSave(): FishingSave {
  return { quest: 0, progress: FISHING_QUESTS[0].targets.map(() => 0), totalCaught: 0 };
}

export function fishingQuestMet(f: FishingSave): boolean {
  if (f.quest < 0 || f.quest >= FISHING_QUESTS.length) return false;
  const targets = FISHING_QUESTS[f.quest].targets;
  return targets.every((t, i) => (f.progress[i] ?? 0) >= t.need);
}

// Rebuilds a fishing record from a loaded save: unknown values fall back to a fresh record and
// the progress list always matches the targets of the current trial.
export function normalizeFishing(raw: unknown): FishingSave {
  const def = defaultFishingSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const questRaw = typeof r.quest === 'number' && Number.isFinite(r.quest) ? Math.floor(r.quest) : 0;
  const quest = Math.max(0, Math.min(FISHING_QUESTS.length, questRaw));
  const totalCaught = typeof r.totalCaught === 'number' && Number.isFinite(r.totalCaught)
    ? Math.max(0, Math.floor(r.totalCaught)) : 0;
  if (quest >= FISHING_QUESTS.length) return { quest, progress: [], totalCaught };
  const rawProg = Array.isArray(r.progress) ? r.progress : [];
  const progress = FISHING_QUESTS[quest].targets.map((t, i) => {
    const v = rawProg[i];
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
    return Math.max(0, Math.min(t.need, n));
  });
  return { quest, progress, totalCaught };
}
