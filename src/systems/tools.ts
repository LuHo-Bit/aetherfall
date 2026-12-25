// Pickaxe tiers (GDD §6.5 Tool Tier Progression).
// Every tier is a separate tool item: it has its own base mining power, break time, recipe,
// inventory key and refinement level. Higher tiers break harder blocks and mine faster.
import type { ItemKey, PickaxeId, PickaxeStats } from '../core/types';

export interface PickaxeDef {
  id: PickaxeId;
  name: string;
  tier: number;
  // Break power of the tier. A tile can be mined when power >= TILE_HARDNESS. Refinement never raises it.
  power: number;
  // Seconds to break a soft block at +0, before refinement and relics.
  time: number;
  color: string;
  // ICONS key for the tier-tinted pickaxe.
  icon: string;
  // One-line summary of what the tier unlocks.
  mines: string;
  desc: string;
  recipe: [ItemKey, number][];
  gold: number;
}

export const PICKAXE_IDS: PickaxeId[] = [
  'copperPickaxe', 'ironPickaxe', 'astralPickaxe', 'starMetalPickaxe', 'ignisPickaxe',
];

export const PICKAXE_DEFS: Record<PickaxeId, PickaxeDef> = {
  copperPickaxe: {
    id: 'copperPickaxe', name: 'Copper Pickaxe', tier: 1, power: 2, time: 0.90, color: '#f0a060', icon: 'pickaxeCopper',
    mines: 'Dirt, stone and surface ores',
    desc: 'Tier 1 pickaxe. Select it on the hotbar and hold LMB to mine. Refine it at the Forge; +9 Awakened digs 2×2 and doubles ore.',
    recipe: [['copperOre', 8], ['wood', 4]], gold: 25,
  },
  ironPickaxe: {
    id: 'ironPickaxe', name: 'Iron Pickaxe', tier: 2, power: 3, time: 0.80, color: '#c9d4e2', icon: 'pickaxeIron',
    mines: 'Deepstone, Obsidian and Corestone',
    desc: 'Tier 2 pickaxe. Cracks Deepstone, Obsidian and Corestone. Refine it at the Forge; +9 Awakened digs 2×2 and doubles ore.',
    recipe: [['ironOre', 10], ['copperOre', 4]], gold: 50,
  },
  astralPickaxe: {
    id: 'astralPickaxe', name: 'Astral Pickaxe', tier: 3, power: 4, time: 0.70, color: '#8ff7ff', icon: 'pickaxeAstral',
    mines: 'Star Metal and Abyssal Ore',
    desc: 'Tier 3 pickaxe. Breaks Star Metal and Abyssal Ore. Refine it at the Forge; +9 Awakened digs 2×2 and doubles ore.',
    recipe: [['astralOre', 10], ['ironOre', 6]], gold: 90,
  },
  starMetalPickaxe: {
    id: 'starMetalPickaxe', name: 'Star Metal Pickaxe', tier: 4, power: 5, time: 0.60, color: '#ffd36b', icon: 'pickaxeStarMetal',
    mines: 'Ignis Ore in the Core',
    desc: 'Tier 4 pickaxe. Breaks Ignis Ore in the Core. Refine it at the Forge; +9 Awakened digs 2×2 and doubles ore.',
    recipe: [['starMetal', 8], ['abyssalOre', 6], ['astralOre', 4]], gold: 160,
  },
  ignisPickaxe: {
    id: 'ignisPickaxe', name: 'Ignis Pickaxe', tier: 5, power: 6, time: 0.50, color: '#ff8a4a', icon: 'pickaxeIgnis',
    mines: 'Demon Brick and every block below it',
    desc: 'Tier 5 pickaxe. Shatters Demon Brick and every block below it. Refine it at the Forge; +9 Awakened digs 2×2 and doubles ore.',
    recipe: [['ignisOre', 10], ['starMetal', 6], ['abyssalOre', 4]], gold: 260,
  },
};

// Seconds to break one block with this pickaxe. Harder blocks take longer (Minecraft/Terraria style).
export function breakSeconds(stats: PickaxeStats, hardness: number): number {
  return Math.max(0.25, stats.interval * (1 + Math.max(0, hardness) * 0.8));
}

export function isPickaxeId(key: unknown): key is PickaxeId {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(PICKAXE_DEFS, key);
}

export function pickaxeDef(id: PickaxeId): PickaxeDef {
  return PICKAXE_DEFS[id];
}

// Lowest-tier pickaxe that breaks a tile of the given hardness at +0.
export function pickaxeForHardness(hardness: number): PickaxeDef | null {
  for (const id of PICKAXE_IDS) {
    if (PICKAXE_DEFS[id].power >= hardness) return PICKAXE_DEFS[id];
  }
  return null;
}

// Hardness steps a pickaxe power unlocks, in order. Shown on the pickaxe showcase and tile tips.
const GATES: { power: number; label: string }[] = [
  { power: 1, label: 'Stone' },
  { power: 2, label: 'Surface ores' },
  { power: 3, label: 'Deepstone' },
  { power: 4, label: 'Star Metal' },
  { power: 5, label: 'Ignis Ore' },
  { power: 6, label: 'Demon Brick' },
];

export function hardnessGateLabel(power: number): string {
  let label = 'Dirt';
  for (const g of GATES) if (power >= g.power) label = g.label;
  return label;
}

export function nextHardnessGate(power: number): { power: number; label: string } | null {
  for (const g of GATES) if (power < g.power) return g;
  return null;
}
