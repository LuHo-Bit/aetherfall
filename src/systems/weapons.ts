// Weapon definitions, recipes and mastery skill trees (GDD §4-5).
// Six weapon classes (Melee, Ranged, Magic, Summoner, Rogue, Tinkerer) each have their own
// weapon types, mastery XP and a passive skill tree with a keystone. The Crafting Table forges
// the weapons; mastery level ups earn one skill point per level above 1.
import type { ItemKey, WeaponClass, WeaponId, WeaponKind, ClassMastery } from '../core/types';

export interface WeaponClassDef {
  id: WeaponClass;
  name: string;
  fantasy: string;
  playstyle: string;
  color: string;
  icon: string;
  usesMana: boolean;
}

export const WEAPON_CLASSES: WeaponClassDef[] = [
  { id: 'melee', name: 'Melee', fantasy: 'Sword, Spear, Axe', playstyle: 'Close range: reach, heavy hits and durability', color: '#8ff7ff', icon: 'sword', usesMana: false },
  { id: 'ranged', name: 'Ranged', fantasy: 'Bow, Gun', playstyle: 'Keep your distance; aim with the mouse', color: '#ffd36b', icon: 'bow', usesMana: false },
  { id: 'magic', name: 'Magic', fantasy: 'Staff, Tome', playstyle: 'Spend mana on elemental shots', color: '#c2a8ff', icon: 'staff', usesMana: true },
  { id: 'summoner', name: 'Summoner', fantasy: 'Whip, Minion Pod', playstyle: 'Whip strikes and a loyal minion', color: '#9ff7a8', icon: 'minionPod', usesMana: false },
  { id: 'rogue', name: 'Rogue', fantasy: 'Dagger, Throwing', playstyle: 'Fast, short strikes and thrown knives', color: '#ff9ec4', icon: 'dagger', usesMana: false },
  { id: 'tinkerer', name: 'Tinkerer', fantasy: 'Wrench, Turret', playstyle: 'Place a sentry turret that fights with you', color: '#ffb056', icon: 'turret', usesMana: false },
];

export const WEAPON_CLASS_BY_ID: Record<WeaponClass, WeaponClassDef> = WEAPON_CLASSES.reduce((acc, c) => {
  acc[c.id] = c;
  return acc;
}, {} as Record<WeaponClass, WeaponClassDef>);

export const WEAPON_CLASS_IDS: WeaponClass[] = WEAPON_CLASSES.map((c) => c.id);

export interface WeaponDef {
  id: WeaponId;
  name: string;
  class: WeaponClass;
  kind: WeaponKind;
  subtype: string;
  description: string;
  mechanic: string;
  baseDamage: number;
  // Seconds between attacks, shown in the stats panel (same scale as the Astral Greatsword's 1.2s).
  baseSpeed: number;
  // Melee reach in tiles, or projectile range multiplier for shot weapons.
  range: number;
  color: string;
  // Shot weapons
  projSpeed?: number;
  projGravity?: number;
  projLife?: number;
  projRadius?: number;
  projectiles?: number;
  spread?: number;
  manaCost?: number;
  // Summoner minion / Tinkerer turret
  summonDuration?: number;
  summonInterval?: number;
  summonRange?: number;
  turretDuration?: number;
  turretInterval?: number;
  turretRange?: number;
  recipe: [ItemKey, number][];
  gold: number;
}

export const WEAPON_IDS: WeaponId[] = [
  'sword', 'spear', 'axe', 'bow', 'gun', 'staff', 'tome', 'whip', 'minionPod', 'dagger', 'throwing', 'wrench', 'turret',
];

// Icon key for every weapon, so the hotbar shows the weapon you actually forged.
export const WEAPON_ICONS: Record<WeaponId, string> = {
  sword: 'sword', spear: 'spear', axe: 'axe', bow: 'bow', gun: 'gun', staff: 'staff', tome: 'tome',
  whip: 'whip', minionPod: 'minionPod', dagger: 'dagger', throwing: 'throwing', wrench: 'wrench', turret: 'turret',
};

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  // ----- Melee -----
  sword: {
    id: 'sword', name: 'Astral Greatsword', class: 'melee', kind: 'melee', subtype: 'Sword',
    description: 'The balanced blade of the Ashen Forge.',
    mechanic: 'Sweeping melee arc. Balanced damage, speed and reach.',
    baseDamage: 50, baseSpeed: 1.2, range: 2.2, color: '#8ff7ff',
    recipe: [['astralOre', 8], ['ironOre', 4]], gold: 60,
  },
  spear: {
    id: 'spear', name: 'Astral Spear', class: 'melee', kind: 'melee', subtype: 'Spear',
    description: 'A long thrusting spear that strikes from safety.',
    mechanic: 'Long melee reach, slower than the sword.',
    baseDamage: 42, baseSpeed: 1.45, range: 3.0, color: '#9ff7d0',
    recipe: [['astralOre', 6], ['planks', 4]], gold: 50,
  },
  axe: {
    id: 'axe', name: 'Iron Battleaxe', class: 'melee', kind: 'melee', subtype: 'Axe',
    description: 'A heavy axe with a wide, brutal cleave.',
    mechanic: 'High damage per hit, slower swing.',
    baseDamage: 72, baseSpeed: 1.8, range: 2.15, color: '#ffb056',
    recipe: [['ironOre', 8], ['astralOre', 4]], gold: 60,
  },
  // ----- Ranged -----
  bow: {
    id: 'bow', name: 'Verdant Bow', class: 'ranged', kind: 'shot', subtype: 'Bow',
    description: 'A recurve bow that looses arrows in a gentle arc.',
    mechanic: 'Fires arrows toward the mouse. Arrows drop with gravity.',
    baseDamage: 28, baseSpeed: 1.0, range: 1.0, color: '#ffd36b',
    projSpeed: 16, projGravity: 5, projLife: 1.4, projRadius: 0.16, projectiles: 1,
    recipe: [['planks', 6], ['ironOre', 4]], gold: 40,
  },
  gun: {
    id: 'gun', name: 'Aether Carbine', class: 'ranged', kind: 'shot', subtype: 'Gun',
    description: 'A compact carbine that fires fast, flat bolts.',
    mechanic: 'Fast straight shots with a short cooldown.',
    baseDamage: 22, baseSpeed: 0.7, range: 1.1, color: '#ffe08a',
    projSpeed: 26, projGravity: 0, projLife: 0.9, projRadius: 0.14, projectiles: 1,
    recipe: [['ironOre', 6], ['gears', 2], ['fireOre', 4]], gold: 80,
  },
  // ----- Magic -----
  staff: {
    id: 'staff', name: 'Emberwood Staff', class: 'magic', kind: 'shot', subtype: 'Staff',
    description: 'A staff crowned with a humming crystal.',
    mechanic: 'Fires a magic bolt toward the mouse. Costs 8 mana.',
    baseDamage: 34, baseSpeed: 1.1, range: 1.2, color: '#c2a8ff',
    projSpeed: 14, projGravity: 0, projLife: 1.6, projRadius: 0.26, projectiles: 1, manaCost: 8,
    recipe: [['astralOre', 4], ['glowherb', 2], ['aetherDust', 2]], gold: 70,
  },
  tome: {
    id: 'tome', name: 'Tome of Echoes', class: 'magic', kind: 'shot', subtype: 'Tome',
    description: 'A floating tome that releases a fan of echoes.',
    mechanic: 'Fires three magic bolts in a fan. Costs 14 mana.',
    baseDamage: 24, baseSpeed: 1.6, range: 1.15, color: '#b28cff',
    projSpeed: 11, projGravity: 0, projLife: 1.5, projRadius: 0.24, projectiles: 3, spread: 0.22, manaCost: 14,
    recipe: [['aetherDust', 4], ['glowherb', 2], ['fallenStars', 1]], gold: 80,
  },
  // ----- Summoner -----
  whip: {
    id: 'whip', name: 'Thorn Whip', class: 'summoner', kind: 'melee', subtype: 'Whip',
    description: 'A living vine whip that lashes from mid range.',
    mechanic: 'Fast mid-range lash.',
    baseDamage: 26, baseSpeed: 0.9, range: 2.9, color: '#9ff7a8',
    recipe: [['planks', 6], ['glowherb', 4]], gold: 50,
  },
  minionPod: {
    id: 'minionPod', name: 'Hive Pod', class: 'summoner', kind: 'minion', subtype: 'Minion Pod',
    description: 'A seed pod that hatches a loyal thorn sprite.',
    mechanic: 'Summons a minion that follows you and attacks nearby foes. Lasts 14s.',
    baseDamage: 18, baseSpeed: 2.0, range: 1.0, color: '#9ff7a8',
    summonDuration: 14, summonInterval: 0.55, summonRange: 9,
    recipe: [['gears', 4], ['aetherDust', 4], ['jungleOre', 4]], gold: 90,
  },
  // ----- Rogue -----
  dagger: {
    id: 'dagger', name: 'Shadow Dagger', class: 'rogue', kind: 'melee', subtype: 'Dagger',
    description: 'A short blade that strikes very quickly.',
    mechanic: 'Very fast, short-range stabs.',
    baseDamage: 20, baseSpeed: 0.55, range: 1.55, color: '#ff9ec4',
    recipe: [['ironOre', 4], ['gears', 2]], gold: 40,
  },
  throwing: {
    id: 'throwing', name: 'Star Knives', class: 'rogue', kind: 'shot', subtype: 'Throwing',
    description: 'Balanced knives thrown toward the cursor.',
    mechanic: 'Throws a fast, slightly arcing knife.',
    baseDamage: 18, baseSpeed: 0.9, range: 1.0, color: '#ffb7d6',
    projSpeed: 18, projGravity: 4, projLife: 1.2, projRadius: 0.16, projectiles: 1,
    recipe: [['ironOre', 4], ['planks', 2]], gold: 40,
  },
  // ----- Tinkerer -----
  wrench: {
    id: 'wrench', name: 'Gear Wrench', class: 'tinkerer', kind: 'melee', subtype: 'Wrench',
    description: 'A heavy wrench swung like a club.',
    mechanic: 'Solid melee swing with good stagger.',
    baseDamage: 30, baseSpeed: 1.3, range: 1.9, color: '#ffb056',
    recipe: [['ironOre', 6], ['gears', 3]], gold: 60,
  },
  turret: {
    id: 'turret', name: 'Sentry Kit', class: 'tinkerer', kind: 'turret', subtype: 'Turret',
    description: 'A deployable sentry turret that shoots nearby foes.',
    mechanic: 'Places a turret that fires at nearby foes for 20s.',
    baseDamage: 16, baseSpeed: 2.4, range: 1.0, color: '#ffb056',
    turretDuration: 20, turretInterval: 0.45, turretRange: 12,
    recipe: [['ironOre', 6], ['gears', 4], ['fireOre', 2]], gold: 100,
  },
};

export function isWeaponId(key: unknown): key is WeaponId {
  return typeof key === 'string' && (WEAPON_IDS as string[]).includes(key);
}

export function weaponDef(id: string): WeaponDef {
  return WEAPON_DEFS[id as WeaponId] ?? WEAPON_DEFS.sword;
}

export function weaponClassOf(id: string): WeaponClass {
  return weaponDef(id).class;
}

// ---------- Mastery & skill trees ----------

export interface SkillMods {
  damagePct: number;
  attackSpeedPct: number;
  critPct: number;
  movePct: number;
  lifeFlat: number;
  rangePct: number;
  manaMax: number;
  manaRegenPct: number;
  summonDamagePct: number;
  summonDurationPct: number;
  turretDamagePct: number;
  turretDurationPct: number;
  turretRatePct: number;
  projectiles: number;
  lifestealPct: number;
  damageTakenPct: number;
  maxHpPct: number;
}

export type SkillNumeric = Partial<SkillMods>;
export type KeystoneId = 'bloodOath' | 'splitShot' | 'manaSiphon' | 'sacrificialPact' | 'shadowDance' | 'overclock';

export interface SkillNode {
  id: string;
  class: WeaponClass;
  name: string;
  desc: string;
  tier: 1 | 2 | 3 | 4;
  col: 0 | 1 | 2;
  maxRank: number;
  req?: string;
  keystone?: KeystoneId;
  mods: SkillNumeric;
}

function node(
  cls: WeaponClass, id: string, tier: 1 | 2 | 3 | 4, col: 0 | 1 | 2,
  name: string, desc: string, maxRank: number, mods: SkillNumeric, req?: string, keystone?: KeystoneId,
): SkillNode {
  return { id: `${cls}_${id}`, class: cls, name, desc, tier, col, maxRank, req: req ? `${cls}_${req}` : undefined, keystone, mods };
}

export const SKILL_TREES: Record<WeaponClass, SkillNode[]> = {
  melee: [
    node('melee', 'edge', 1, 0, 'Honed Edge', '+4% damage per rank.', 3, { damagePct: 4 }),
    node('melee', 'vigor', 1, 2, 'Iron Vigor', '+10 max HP per rank.', 3, { lifeFlat: 10 }),
    node('melee', 'crit', 2, 0, 'Weak Point', '+3% crit chance per rank.', 3, { critPct: 3 }, 'edge'),
    node('melee', 'swift', 2, 1, 'Quick Hands', '+5% attack speed per rank.', 2, { attackSpeedPct: 5 }, 'edge'),
    node('melee', 'reach', 2, 2, 'Long Grip', '+8% melee reach per rank.', 2, { rangePct: 8 }, 'vigor'),
    node('melee', 'steel', 3, 0, 'Battle Trance', '+10% damage per rank.', 2, { damagePct: 10 }, 'crit'),
    node('melee', 'guard', 3, 2, 'Second Wind', '+25 max HP per rank.', 2, { lifeFlat: 25 }, 'reach'),
    node('melee', 'blood', 4, 0, 'Blood Oath', 'Keystone: melee hits heal 2% of max HP, but you take 20% more damage.', 1,
      { lifestealPct: 2, damageTakenPct: 20 }, 'steel', 'bloodOath'),
  ],
  ranged: [
    node('ranged', 'aim', 1, 0, 'Steady Aim', '+4% damage per rank.', 3, { damagePct: 4 }),
    node('ranged', 'draw', 1, 2, 'Light Draw', '+5% attack speed per rank.', 2, { attackSpeedPct: 5 }),
    node('ranged', 'crit', 2, 0, 'Marked Target', '+4% crit chance per rank.', 2, { critPct: 4 }, 'aim'),
    node('ranged', 'nock', 2, 1, 'Twin Nock', '+1 projectile per shot.', 1, { projectiles: 1 }, 'aim'),
    node('ranged', 'run', 2, 2, 'Running Shot', '+6% move speed per rank.', 2, { movePct: 6 }, 'draw'),
    node('ranged', 'focus', 3, 0, "Hunter's Focus", '+12% damage per rank.', 2, { damagePct: 12 }, 'crit'),
    node('ranged', 'flight', 3, 2, 'Long Flight', '+15% projectile range per rank.', 2, { rangePct: 15 }, 'run'),
    node('ranged', 'split', 4, 0, 'Split Shot', 'Keystone: +2 projectiles, but each projectile deals 30% less damage.', 1,
      { projectiles: 2 }, 'focus', 'splitShot'),
  ],
  magic: [
    node('magic', 'focus', 1, 0, 'Arcane Focus', '+4% damage per rank.', 3, { damagePct: 4 }),
    node('magic', 'well', 1, 2, 'Deep Well', '+20 max mana per rank.', 3, { manaMax: 20 }),
    node('magic', 'edge', 2, 0, 'Elemental Edge', '+3% crit chance per rank.', 2, { critPct: 3 }, 'focus'),
    node('magic', 'flow', 2, 1, 'Mana Flow', '+15% mana regeneration per rank.', 2, { manaRegenPct: 15 }, 'focus'),
    node('magic', 'cast', 2, 2, 'Quick Cast', '+5% attack speed per rank.', 2, { attackSpeedPct: 5 }, 'well'),
    node('magic', 'charge', 3, 0, 'Overcharge', '+12% damage per rank.', 2, { damagePct: 12 }, 'edge'),
    node('magic', 'shell', 3, 2, 'Mana Shell', '+20 max HP per rank.', 2, { lifeFlat: 20 }, 'cast'),
    node('magic', 'siphon', 4, 0, 'Mana Siphon', 'Keystone: when mana is too low, spells cost HP instead.', 1,
      {}, 'charge', 'manaSiphon'),
  ],
  summoner: [
    node('summoner', 'bond', 1, 0, 'Pack Bond', '+5% minion damage per rank.', 3, { summonDamagePct: 5 }),
    node('summoner', 'vigor', 1, 2, 'Wild Vigor', '+10 max HP per rank.', 3, { lifeFlat: 10 }),
    node('summoner', 'mark', 2, 0, "Alpha's Mark", '+3% crit chance per rank.', 2, { critPct: 3 }, 'bond'),
    node('summoner', 'service', 2, 1, 'Long Service', '+10% minion duration per rank.', 2, { summonDurationPct: 10 }, 'bond'),
    node('summoner', 'whistle', 2, 2, 'Quick Whistle', '+5% attack speed per rank.', 2, { attackSpeedPct: 5 }, 'vigor'),
    node('summoner', 'frenzy', 3, 0, 'Frenzy', '+12% minion damage per rank.', 2, { summonDamagePct: 12 }, 'mark'),
    node('summoner', 'ward', 3, 2, 'Thorn Ward', '+10% whip reach per rank.', 2, { rangePct: 10 }, 'whistle'),
    node('summoner', 'pact', 4, 0, 'Sacrificial Pact', 'Keystone: your minion explodes for 200% damage when it expires or is recast.', 1,
      {}, 'frenzy', 'sacrificialPact'),
  ],
  rogue: [
    node('rogue', 'precise', 1, 0, 'Precise Cuts', '+4% damage per rank.', 3, { damagePct: 4 }),
    node('rogue', 'fleet', 1, 2, 'Fleet Foot', '+5% move speed per rank.', 2, { movePct: 5 }),
    node('rogue', 'gap', 2, 0, 'Find the Gap', '+4% crit chance per rank.', 3, { critPct: 4 }, 'precise'),
    node('rogue', 'strikes', 2, 1, 'Quick Strikes', '+6% attack speed per rank.', 2, { attackSpeedPct: 6 }, 'precise'),
    node('rogue', 'frame', 2, 2, 'Light Frame', '+8 max HP per rank.', 2, { lifeFlat: 8 }, 'fleet'),
    node('rogue', 'lethal', 3, 0, 'Lethal Edge', '+12% damage per rank.', 2, { damagePct: 12 }, 'gap'),
    node('rogue', 'veil', 3, 2, 'Veil Step', '+5% move speed per rank.', 2, { movePct: 5 }, 'frame'),
    node('rogue', 'dance', 4, 0, 'Shadow Dance', 'Keystone: dashing makes your next attack within 3s a guaranteed critical, but your max HP is halved.', 1,
      { maxHpPct: -50 }, 'lethal', 'shadowDance'),
  ],
  tinkerer: [
    node('tinkerer', 'build', 1, 0, 'Sturdy Build', '+5% turret damage per rank.', 3, { turretDamagePct: 5 }),
    node('tinkerer', 'drill', 1, 2, 'Field Training', '+10 max HP per rank.', 3, { lifeFlat: 10 }),
    node('tinkerer', 'rate', 2, 0, 'Rapid Fire', '+8% turret fire rate per rank.', 2, { turretRatePct: 8 }, 'build'),
    node('tinkerer', 'barrel', 2, 1, 'Long Barrel', '+10% turret duration per rank.', 2, { turretDurationPct: 10 }, 'build'),
    node('tinkerer', 'scan', 2, 2, 'Weak-Point Scans', '+3% crit chance per rank.', 2, { critPct: 3 }, 'drill'),
    node('tinkerer', 'rounds', 3, 0, 'Heavy Rounds', '+12% turret damage per rank.', 2, { turretDamagePct: 12 }, 'rate'),
    node('tinkerer', 'armor', 3, 2, 'Reinforced Frame', '+25 max HP per rank.', 2, { lifeFlat: 25 }, 'scan'),
    node('tinkerer', 'overclock', 4, 0, 'Overclock', 'Keystone: turrets fire twice as fast and last 40% less, then explode for area damage.', 1,
      { turretRatePct: 100, turretDurationPct: -40 }, 'rounds', 'overclock'),
  ],
};

export function skillNode(id: string): SkillNode | undefined {
  for (const cls of WEAPON_CLASS_IDS) {
    const found = SKILL_TREES[cls].find((n) => n.id === id);
    if (found) return found;
  }
  return undefined;
}

export function spentPoints(ranks: Record<string, number>): number {
  let n = 0;
  for (const v of Object.values(ranks)) n += Math.max(0, Math.round(v));
  return n;
}

export function availablePoints(mastery: ClassMastery): number {
  return Math.max(0, mastery.level - 1) - spentPoints(mastery.ranks);
}

export function rankOf(mastery: ClassMastery, nodeId: string): number {
  return Math.max(0, Math.round(mastery.ranks[nodeId] ?? 0));
}

export function isNodeUnlocked(cls: WeaponClass, mastery: ClassMastery, n: SkillNode): boolean {
  if (!n.req) return true;
  return rankOf(mastery, n.req) > 0;
}

export function allocateSkillNode(cls: WeaponClass, mastery: ClassMastery, nodeId: string): boolean {
  const n = SKILL_TREES[cls].find((s) => s.id === nodeId);
  if (!n) return false;
  if (!isNodeUnlocked(cls, mastery, n)) return false;
  const rank = rankOf(mastery, nodeId);
  if (rank >= n.maxRank) return false;
  if (availablePoints(mastery) <= 0) return false;
  mastery.ranks[nodeId] = rank + 1;
  return true;
}

// Sums every allocated node's modifiers for a class tree.
export function computeSkillMods(cls: WeaponClass, ranks: Record<string, number>): {
  mods: SkillMods; keystones: Record<KeystoneId, boolean>;
} {
  const mods: SkillMods = {
    damagePct: 0, attackSpeedPct: 0, critPct: 0, movePct: 0, lifeFlat: 0, rangePct: 0,
    manaMax: 0, manaRegenPct: 0, summonDamagePct: 0, summonDurationPct: 0,
    turretDamagePct: 0, turretDurationPct: 0, turretRatePct: 0, projectiles: 0,
    lifestealPct: 0, damageTakenPct: 0, maxHpPct: 0,
  };
  const keystones: Record<KeystoneId, boolean> = {
    bloodOath: false, splitShot: false, manaSiphon: false, sacrificialPact: false, shadowDance: false, overclock: false,
  };
  for (const n of SKILL_TREES[cls]) {
    const rank = rankOf({ xp: 0, level: 1, ranks }, n.id);
    if (rank <= 0) continue;
    if (n.keystone) keystones[n.keystone] = true;
    for (const [key, value] of Object.entries(n.mods) as [keyof SkillMods, number][]) {
      mods[key] += value * rank;
    }
  }
  return { mods, keystones };
}

// Drops ranks from the highest tiers down until the spent points fit the mastery's level.
// Nodes whose prerequisite has no ranks left go first. Returns the number of refunded points.
export function trimSkillRanks(cls: WeaponClass, mastery: ClassMastery): number {
  let removed = 0;
  const dropStranded = (): void => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of SKILL_TREES[cls]) {
        if (n.req && rankOf(mastery, n.req) <= 0 && rankOf(mastery, n.id) > 0) {
          removed += rankOf(mastery, n.id);
          delete mastery.ranks[n.id];
          changed = true;
        }
      }
    }
  };
  dropStranded();
  const byTier = [...SKILL_TREES[cls]].sort((a, b) => b.tier - a.tier || a.col - b.col);
  while (spentPoints(mastery.ranks) > Math.max(0, mastery.level - 1)) {
    const top = byTier.find((n) => rankOf(mastery, n.id) > 0);
    if (!top) break;
    const next = rankOf(mastery, top.id) - 1;
    if (next <= 0) delete mastery.ranks[top.id];
    else mastery.ranks[top.id] = next;
    removed += 1;
    dropStranded();
  }
  return removed;
}

export function createDefaultClassMastery(): ClassMastery {
  return { xp: 0, level: 1, ranks: {} };
}

export function createDefaultClassMasteries(): Record<WeaponClass, ClassMastery> {
  const out = {} as Record<WeaponClass, ClassMastery>;
  for (const cls of WEAPON_CLASS_IDS) out[cls] = createDefaultClassMastery();
  return out;
}
