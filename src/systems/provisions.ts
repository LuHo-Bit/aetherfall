// Cooking, alchemy and home-upgrade recipes.
import type { ItemKey } from '../core/types';

export type ConsumableKey = 'soup' | 'stew' | 'flask' | 'elixir' | 'fishSkewer' | 'fishChowder';
export type HomeRecipeId = 'chest' | 'satchel' | 'backpack';

export interface ProvisionRecipe {
  id: ConsumableKey;
  kind: 'cook' | 'brew';
  name: string;
  icon: string;
  effect: string;
  flavor: string;
  cost: [ItemKey, number][];
}

export const PROVISION_RECIPES: ProvisionRecipe[] = [
  {
    id: 'soup',
    kind: 'cook',
    name: 'Swiftness Soup',
    icon: 'soup',
    effect: '+15% move speed for 60 seconds.',
    flavor: 'A light broth of Glowherb and Ember Cap. The old trail recipe.',
    cost: [['glowherb', 2], ['embercap', 1]],
  },
  {
    id: 'stew',
    kind: 'cook',
    name: 'Hearty Stew',
    icon: 'stew',
    effect: '+30 max HP and +1.5 HP/s regeneration for 120 seconds.',
    flavor: 'Thick ember-cap stew dusted with Aether Dust. It keeps you standing.',
    cost: [['embercap', 2], ['aetherDust', 1]],
  },
  {
    id: 'flask',
    kind: 'brew',
    name: 'Aegis Flask',
    icon: 'flask',
    effect: 'Absorbs the next hit, then recharges every 30 seconds. Lasts 120 seconds.',
    flavor: 'Bottled light that breaks a blow instead of you.',
    cost: [['glowherb', 2], ['aetherDust', 1]],
  },
  {
    id: 'elixir',
    kind: 'brew',
    name: 'Tesla Elixir',
    icon: 'elixir',
    effect: 'Melee hits chain lightning to up to 3 nearby foes (45% damage) for 60 seconds.',
    flavor: 'Sharp, bright and a little dangerous to hold.',
    cost: [['glowherb', 1], ['embercap', 1], ['aetherDust', 2]],
  },
  {
    id: 'fishSkewer',
    kind: 'cook',
    name: 'Grilled Fish Skewer',
    icon: 'fishSkewer',
    effect: '+20 max HP and +1 HP/s regeneration for 90 seconds.',
    flavor: 'Small river fish roasted over an ember cap. Simple and filling.',
    cost: [['riverMinnow', 2], ['embercap', 1]],
  },
  {
    id: 'fishChowder',
    kind: 'cook',
    name: "Angler's Chowder",
    icon: 'fishChowder',
    effect: 'Bite times are 25% shorter and the hook window is 0.4 seconds longer for 120 seconds.',
    flavor: 'A pale, creamy silverfin chowder with glowherb. Old Brine swears by it.',
    cost: [['silverfin', 1], ['glowherb', 1]],
  },
];

export const PROVISION_BY_ID: Record<ConsumableKey, ProvisionRecipe> = {
  soup: PROVISION_RECIPES[0],
  stew: PROVISION_RECIPES[1],
  flask: PROVISION_RECIPES[2],
  elixir: PROVISION_RECIPES[3],
  fishSkewer: PROVISION_RECIPES[4],
  fishChowder: PROVISION_RECIPES[5],
};

export interface ConsumableMeta {
  name: string;
  effect: string;
  pop: string;
  colors: string[];
  ring: string;
}

export const CONSUMABLE_META: Record<ConsumableKey, ConsumableMeta> = {
  soup: { name: 'Swiftness Soup', effect: '+15% move speed for 60 seconds.', pop: 'SWIFTNESS', colors: ['#8df7a5', '#ffe38c', '#ffffff'], ring: '#8df7a5' },
  stew: { name: 'Hearty Stew', effect: '+30 max HP and +1.5 HP/s regeneration for 120 seconds.', pop: 'HEARTY', colors: ['#ffb56b', '#ffe38c', '#ffffff'], ring: '#ffb56b' },
  flask: { name: 'Aegis Flask', effect: 'absorbs the next hit, then recharges every 30 seconds. Lasts 120 seconds.', pop: 'AEGIS', colors: ['#ffd36b', '#8ff7ff', '#ffffff'], ring: '#ffd36b' },
  elixir: { name: 'Tesla Elixir', effect: 'melee hits chain lightning to up to 3 nearby foes (45% damage) for 60 seconds.', pop: 'TESLA', colors: ['#9fe9ff', '#d6c2ff', '#ffffff'], ring: '#9fe9ff' },
  fishSkewer: { name: 'Grilled Fish Skewer', effect: '+20 max HP and +1 HP/s regeneration for 90 seconds.', pop: 'SKEWER', colors: ['#ffb56b', '#ffd9a0', '#ffffff'], ring: '#ffb56b' },
  fishChowder: { name: "Angler's Chowder", effect: 'bite times are 25% shorter and the hook window is 0.4 seconds longer for 120 seconds.', pop: 'ANGLER', colors: ['#bfe6ff', '#8ff7ff', '#ffffff'], ring: '#8ff7ff' },
};

export interface HomeRecipe {
  id: HomeRecipeId;
  name: string;
  icon: string;
  desc: string;
  gold: number;
  cost: [ItemKey, number][];
}

export const HOME_RECIPES: HomeRecipe[] = [
  {
    id: 'chest',
    name: 'Storage Chest',
    icon: 'chest',
    desc: 'Place with right-click, then press E to store or take items. Holds 24 stacks of 99.',
    gold: 0,
    cost: [['wood', 8], ['ironOre', 2]],
  },
  {
    id: 'satchel',
    name: 'Leather Satchel',
    icon: 'satchel',
    desc: 'Pack upgrade: +10 backpack slots (20 → 30).',
    gold: 80,
    cost: [['wood', 15], ['glowherb', 4]],
  },
  {
    id: 'backpack',
    name: 'Aether-Weave Backpack',
    icon: 'backpack',
    desc: 'Pack upgrade: +20 backpack slots (30 → 50). Needs the Leather Satchel, Astral Ore and Aether Dust.',
    gold: 250,
    cost: [['astralOre', 6], ['aetherDust', 8]],
  },
];

export const HOME_BY_ID: Record<HomeRecipeId, HomeRecipe> = {
  chest: HOME_RECIPES[0],
  satchel: HOME_RECIPES[1],
  backpack: HOME_RECIPES[2],
};
