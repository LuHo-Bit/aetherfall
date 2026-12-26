// The five land biomes of Aetherfall plus the two end oceans, and the layout that ties them to the world grid.
// The Verdant Expanse (home) sits in the middle of the world and an ocean caps each end. The four
// outer biomes fill four fixed slots around the middle; the world seed picks which biome takes each
// slot (see applyBiomeLayout), so the left and right sides mix from map to map.
import {
  WORLD_W, ZENITH_LOW_GRAVITY_Y, VERDANT_W, OUTER_BIOME_W, OCEAN_W, VERDANT_X0, HOME_X0, clamp,
  DESERT_ARENA_OFF0, setDesertArenaCol,
} from '../core/types';

export type BiomeId = 'verdant' | 'desert' | 'snow' | 'mire' | 'astral' | 'ocean';
export type EnemyVariantId = 'desert' | 'snow' | 'mire' | 'astral';
export type HazardKind = 'sandstorm' | 'blizzard' | 'spores' | 'gravity';
export type DepthBand = 'zenith' | 'surface' | 'underground' | 'caverns' | 'core';

// One rule for the Zenith, shared by the Player (low gravity), Game (area band) and camera framing:
// everything above the low-gravity line belongs to the sky.
export function isZenithPosition(x: number, y: number): boolean {
  void x;
  return y > ZENITH_LOW_GRAVITY_Y;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  c0: number;
  c1: number;
  gateCol: number;
  skyTopRow: number;
  undergroundName: string;
  cavernName: string;
  cavernKicker: string;
  undergroundSub: string;
  banner: { kicker: string; title: string; sub: string };
  hazard: HazardKind | null;
  hazardName: string;
  hazardToast: string;
  // Classic landmark columns, stored as offsets from c0. mapgen.ts rebuilds these for seeded worlds;
  // the classic seed (20261222) keeps the values below.
  pillarOffsets: number[];
  pondRanges: [number, number][];
  rockOffsets: number[];
  shroomOffsets: number[];
  crystalOffsets: number[];
  spawnCols: number[];
  glowherbCols: number[];
  embercapCols: number[];
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'verdant',
    name: 'Verdant Expanse',
    c0: VERDANT_X0,
    c1: VERDANT_X0 + VERDANT_W - 1,
    gateCol: HOME_X0 + 27,
    skyTopRow: 9,
    undergroundName: 'Valley Caverns',
    cavernName: 'Deepstone Caverns',
    cavernKicker: 'DEEPSTONE CAVERNS',
    undergroundSub: 'Roots and old machines thread the caves below the valley',
    banner: { kicker: 'VERDANT EXPANSE', title: 'TWILIGHT OF THE SLUMBER', sub: 'Where ancient machinery sleeps beneath the roots' },
    hazard: null,
    hazardName: '',
    hazardToast: '',
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  },
  {
    id: 'desert',
    name: 'Scorched Sands',
    // Left of the Verdant Expanse, next to home.
    c0: VERDANT_X0 - OUTER_BIOME_W,
    c1: VERDANT_X0 - 1,
    gateCol: VERDANT_X0 - OUTER_BIOME_W + 190,
    skyTopRow: 9,
    undergroundName: 'Sandstone Tunnels',
    cavernName: 'The Glass Caverns',
    cavernKicker: 'THE GLASS CAVERNS',
    undergroundSub: 'Dry tunnels wind beneath the dunes',
    banner: { kicker: 'SCORCHED SANDS', title: 'WHERE GLASS SINGS', sub: 'Glass Storms sweep the dunes. Mine Fire Ore, then find cover' },
    hazard: 'sandstorm',
    hazardName: 'Glass Storm',
    hazardToast: 'Glass Storm! Get under solid cover or dash through the shards.',
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  },
  {
    id: 'snow',
    name: 'Frostbound Peaks',
    // Far left, between the west ocean and Scorched Sands.
    c0: OCEAN_W,
    c1: OCEAN_W + OUTER_BIOME_W - 1,
    gateCol: OCEAN_W + 190,
    skyTopRow: 7,
    undergroundName: 'Frozen Caves',
    cavernName: 'Glacier Caverns',
    cavernKicker: 'GLACIER CAVERNS',
    undergroundSub: 'Ancient gears lie locked in blue ice',
    banner: { kicker: 'FROSTBOUND PEAKS', title: 'THE FROZEN MACHINE', sub: 'Ice is slick and blizzards shove. Frost Ore and old gears sleep in the stone' },
    hazard: 'blizzard',
    hazardName: 'Blizzard',
    hazardToast: 'Blizzard! The gale shoves you across the ice.',
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  },
  {
    id: 'mire',
    name: 'Fungal Mire',
    // Right of the Verdant Expanse, next to home.
    c0: VERDANT_X0 + VERDANT_W,
    c1: VERDANT_X0 + VERDANT_W + OUTER_BIOME_W - 1,
    gateCol: VERDANT_X0 + VERDANT_W + 190,
    skyTopRow: 9,
    undergroundName: 'Root Warrens',
    cavernName: 'Deep Root Caverns',
    cavernKicker: 'DEEP ROOT CAVERNS',
    undergroundSub: 'Thick roots and glowing fungus choke the tunnels',
    banner: { kicker: 'FUNGAL MIRE', title: 'THE SPORING DEEP', sub: 'Giant caps glow overhead. Toxic Spores drift across the marsh' },
    hazard: 'spores',
    hazardName: 'Toxic Spores',
    hazardToast: 'Toxic Spores! Take cover under solid blocks.',
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  },
  {
    id: 'astral',
    name: 'Astral Scar',
    // Far right, between Fungal Mire and the east ocean.
    c0: VERDANT_X0 + VERDANT_W + OUTER_BIOME_W,
    c1: WORLD_W - OCEAN_W - 1,
    gateCol: VERDANT_X0 + VERDANT_W + OUTER_BIOME_W + 190,
    skyTopRow: 8,
    undergroundName: 'Scar Tunnels',
    cavernName: 'Void Caverns',
    cavernKicker: 'VOID CAVERNS',
    undergroundSub: 'Reality frays in the tunnels below the Scar',
    banner: { kicker: 'ASTRAL SCAR', title: 'REALITY UNSTITCHED', sub: 'Floating rocks defy the ground. Gravity wells open without warning' },
    hazard: 'gravity',
    hazardName: 'Gravity Well',
    hazardToast: 'A gravity well tears open nearby — it drags you in!',
    pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
    spawnCols: [], glowherbCols: [], embercapCols: [],
  },
];

// The ocean at each end of the world. It has no gate, no sky islands and no spawns.
export const OCEAN_BIOME: BiomeDef = {
  id: 'ocean',
  name: 'Endless Ocean',
  c0: 0,
  c1: OCEAN_W - 1,
  gateCol: -1,
  skyTopRow: 9,
  undergroundName: 'Sea Bed Tunnels',
  cavernName: 'Sunken Caverns',
  cavernKicker: 'SUNKEN CAVERNS',
  undergroundSub: 'Stone and ore sleep under the sea bed',
  banner: { kicker: 'THE ENDLESS OCEAN', title: 'EDGE OF THE CHARTED WORLD', sub: 'Deep water marks the end of each side of the world' },
  hazard: null,
  hazardName: '',
  hazardToast: '',
  pillarOffsets: [], pondRanges: [], rockOffsets: [], shroomOffsets: [], crystalOffsets: [],
  spawnCols: [], glowherbCols: [], embercapCols: [],
};

export const BIOME_BY_ID: Record<BiomeId, BiomeDef> = Object.fromEntries(
  [...BIOMES, OCEAN_BIOME].map((b) => [b.id, b]),
) as Record<BiomeId, BiomeDef>;

export type OuterBiomeId = 'desert' | 'snow' | 'mire' | 'astral';

// The four outer slots, left to right: far left, near left, near right and far right.
// Every slot is one outer biome wide; a Sky Gate sits 190 columns into its slot.
const OUTER_SLOT_STARTS = [
  OCEAN_W,
  VERDANT_X0 - OUTER_BIOME_W,
  VERDANT_X0 + VERDANT_W,
  VERDANT_X0 + VERDANT_W + OUTER_BIOME_W,
];
export const SKY_GATE_OFFSET = 190;
// The order version 11 worlds used: Frostbound Peaks, Scorched Sands | Fungal Mire, Astral Scar.
export const FIXED_BIOME_ORDER: OuterBiomeId[] = ['snow', 'desert', 'mire', 'astral'];

// Places the four outer biomes into the outer slots (order = far left, near left, near right, far right)
// and moves the Sunken Court with Scorched Sands. The Verdant Expanse and both oceans never move.
export function applyBiomeLayout(order: readonly OuterBiomeId[]): void {
  for (let slot = 0; slot < OUTER_SLOT_STARTS.length; slot++) {
    const id = order[slot];
    if (!id) continue;
    const b = BIOME_BY_ID[id];
    const c0 = OUTER_SLOT_STARTS[slot];
    b.c0 = c0;
    b.c1 = c0 + OUTER_BIOME_W - 1;
    b.gateCol = c0 + SKY_GATE_OFFSET;
  }
  setDesertArenaCol(BIOME_BY_ID.desert.c0 + DESERT_ARENA_OFF0);
}

// Start with the classic fixed sides; getMapLayout replaces this for each active seed.
applyBiomeLayout(FIXED_BIOME_ORDER);

export function biomeById(id: BiomeId): BiomeDef {
  return BIOME_BY_ID[id];
}

export function biomeAtCol(col: number): BiomeDef {
  const c = clamp(Math.floor(col), 0, WORLD_W - 1);
  if (c < OCEAN_W || c >= WORLD_W - OCEAN_W) return OCEAN_BIOME;
  for (const b of BIOMES) {
    if (c >= b.c0 && c <= b.c1) return b;
  }
  return BIOMES[BIOMES.length - 1];
}

// ---------- Zenith sky islands ----------

export interface SkyIsland {
  biome: BiomeId;
  center: number;
  col0: number;
  col1: number;
  topRow: number;
  gate: boolean;
}

// Each surface biome has one Sky Gate below its gate island; the island has a matching Descent Rune.
export interface SkyGateDef {
  biome: BiomeId;
  col: number;        // surface gate column
  landingCol: number; // column of the Descent Rune on the gate island
  landingRow: number;
}

// ---------- Background tints ----------

export interface SkyPalette {
  sky: string;
  planet: string;
  mountain: string;
  forest: string;
  mistA: string;
  mistB: string;
}

export type SkyKey = BiomeId | 'verdantBloom' | 'desertGlass' | 'zenith' | 'core' | 'shattering';

export const SKY_PALETTES: Record<SkyKey, SkyPalette> = {
  verdant: { sky: '#ffffff', planet: '#ffffff', mountain: '#ffffff', forest: '#ffffff', mistA: '#b8f2f2', mistB: '#c4b2ff' },
  verdantBloom: { sky: '#f6e4ff', planet: '#ffd6ef', mountain: '#dfcdff', forest: '#ffdcf1', mistA: '#ffbfe6', mistB: '#ffd6a8' },
  desert: { sky: '#ffe2b4', planet: '#ffd2a0', mountain: '#ffc890', forest: '#ffe4bc', mistA: '#ffbe78', mistB: '#ffcf9a' },
  desertGlass: { sky: '#dff6ff', planet: '#ffe8cc', mountain: '#ffd9b8', forest: '#d6f4ff', mistA: '#9fe8ff', mistB: '#ffd0f0' },
  snow: { sky: '#cfe4ff', planet: '#d8ecff', mountain: '#c2dcff', forest: '#dff0ff', mistA: '#a9d6ff', mistB: '#cfe8ff' },
  mire: { sky: '#c8f0d0', planet: '#c0f0d8', mountain: '#a8e0b8', forest: '#c6f0b0', mistA: '#9fe8a8', mistB: '#d4f09a' },
  astral: { sky: '#e0ccff', planet: '#f0c8ff', mountain: '#c8a8f0', forest: '#d8b8f8', mistA: '#c48cff', mistB: '#ff9ee0' },
  ocean: { sky: '#cfeaff', planet: '#e8f6ff', mountain: '#a8c8e8', forest: '#b8e0f0', mistA: '#8fd0e8', mistB: '#c0e8ff' },
  zenith: { sky: '#e8dcff', planet: '#ffe6f8', mountain: '#d8ccff', forest: '#dce8ff', mistA: '#ffd0f0', mistB: '#cfe0ff' },
  core: { sky: '#b06a58', planet: '#c07862', mountain: '#8a4a3e', forest: '#7a3a32', mistA: '#ff8a5a', mistB: '#ffb070' },
  // The Shattering: the seal breaks and the open sky turns to a violent cosmic nebula.
  shattering: { sky: '#2a1046', planet: '#ff5bd8', mountain: '#3a1650', forest: '#1a0c2c', mistA: '#7a2bd8', mistB: '#ff3f9a' },
};
