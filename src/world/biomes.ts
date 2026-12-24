// The five surface biomes of Aetherfall and the layout that ties them to the world grid.
// The Verdant Expanse keeps the original column numbers (0-111) so old builds and dungeons stay in place.
import {
  WORLD_W, CAMP_SURFACE_ROW, ARENA_SURFACE_ROW, ARENA_LEFT, ARENA_RIGHT, ZENITH_LOW_GRAVITY_Y, ARENA_SKY_Y,
  DESERT_ARENA_COL0, DESERT_ARENA_COL1, DESERT_ARENA_ROW, clamp, lerp,
} from '../core/types';

export type BiomeId = 'verdant' | 'desert' | 'snow' | 'mire' | 'astral';
export type EnemyVariantId = 'desert' | 'snow' | 'mire' | 'astral';
export type HazardKind = 'sandstorm' | 'blizzard' | 'spores' | 'gravity';
export type DepthBand = 'zenith' | 'surface' | 'underground' | 'caverns' | 'core';

// One rule for the Zenith, shared by the Player (low gravity), Game (area band) and camera framing:
// above the low-gravity line and not in the arena airspace below the island that floats over it.
export function isZenithPosition(x: number, y: number): boolean {
  if (y <= ZENITH_LOW_GRAVITY_Y) return false;
  if (x > ARENA_LEFT && x < ARENA_RIGHT && y < ARENA_SKY_Y) return false;
  return true;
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
    c0: 0,
    c1: 111,
    gateCol: 27,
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
    c0: 112,
    c1: 211,
    gateCol: 131,
    skyTopRow: 9,
    undergroundName: 'Sandstone Tunnels',
    cavernName: 'The Glass Caverns',
    cavernKicker: 'THE GLASS CAVERNS',
    undergroundSub: 'Dry tunnels wind beneath the dunes',
    banner: { kicker: 'SCORCHED SANDS', title: 'WHERE GLASS SINGS', sub: 'Glass Storms sweep the dunes. Mine Fire Ore, then find cover' },
    hazard: 'sandstorm',
    hazardName: 'Glass Storm',
    hazardToast: 'Glass Storm! Get under solid cover or dash through the shards.',
    // Two pillars frame each end of the Sunken Court (offsets 29-30 and 72-73); the rest dot the dunes.
    pillarOffsets: [6, 10, 22, 29, 72, 79, 88, 95],
    pondRanges: [],
    rockOffsets: [],
    shroomOffsets: [],
    crystalOffsets: [8, 24, 86, 93],
    spawnCols: [8, 14, 23, 26, 74, 80, 90, 96],
    glowherbCols: [27, 75],
    embercapCols: [20, 84],
  },
  {
    id: 'snow',
    name: 'Frostbound Peaks',
    c0: 212,
    c1: 311,
    gateCol: 231,
    skyTopRow: 7,
    undergroundName: 'Frozen Caves',
    cavernName: 'Glacier Caverns',
    cavernKicker: 'GLACIER CAVERNS',
    undergroundSub: 'Ancient gears lie locked in blue ice',
    banner: { kicker: 'FROSTBOUND PEAKS', title: 'THE FROZEN MACHINE', sub: 'Ice is slick and blizzards shove. Frost Ore and old gears sleep in the stone' },
    hazard: 'blizzard',
    hazardName: 'Blizzard',
    hazardToast: 'Blizzard! The gale shoves you across the ice.',
    pillarOffsets: [30, 35, 57, 62, 84, 89],
    pondRanges: [],
    rockOffsets: [],
    shroomOffsets: [],
    crystalOffsets: [24, 46, 72, 94],
    spawnCols: [14, 23, 26, 37, 44, 48, 54, 66, 72, 80, 96],
    glowherbCols: [27, 75],
    embercapCols: [50, 92],
  },
  {
    id: 'mire',
    name: 'Fungal Mire',
    c0: 312,
    c1: 411,
    gateCol: 331,
    skyTopRow: 9,
    undergroundName: 'Root Warrens',
    cavernName: 'Deep Root Caverns',
    cavernKicker: 'DEEP ROOT CAVERNS',
    undergroundSub: 'Thick roots and glowing fungus choke the tunnels',
    banner: { kicker: 'FUNGAL MIRE', title: 'THE SPORING DEEP', sub: 'Giant caps glow overhead. Toxic spores drift across the marsh' },
    hazard: 'spores',
    hazardName: 'Toxic Spores',
    hazardToast: 'Toxic Spores! Take cover under solid blocks.',
    pillarOffsets: [],
    pondRanges: [[5, 9], [44, 48], [74, 78]],
    rockOffsets: [],
    shroomOffsets: [3, 11, 17, 21, 29, 35, 41, 54, 60, 71, 82, 88, 93, 97],
    crystalOffsets: [2, 34, 62, 86],
    spawnCols: [14, 23, 26, 33, 38, 52, 57, 63, 68, 84, 96],
    glowherbCols: [16, 66],
    embercapCols: [30, 90],
  },
  {
    id: 'astral',
    name: 'Astral Scar',
    c0: 412,
    c1: 511,
    gateCol: 431,
    skyTopRow: 8,
    undergroundName: 'Scar Tunnels',
    cavernName: 'Void Caverns',
    cavernKicker: 'VOID CAVERNS',
    undergroundSub: 'Reality frays in the tunnels below the Scar',
    banner: { kicker: 'ASTRAL SCAR', title: 'REALITY UNSTITCHED', sub: 'Floating rocks defy the ground. Gravity wells open without warning' },
    hazard: 'gravity',
    hazardName: 'Gravity Well',
    hazardToast: 'A gravity well tears open nearby — it drags you in!',
    pillarOffsets: [],
    pondRanges: [],
    rockOffsets: [8, 14, 28, 34, 52, 58, 76, 82],
    shroomOffsets: [],
    crystalOffsets: [24, 46, 66, 88],
    spawnCols: [16, 24, 27, 33, 37, 45, 54, 57, 63, 74, 93],
    glowherbCols: [12, 66],
    embercapCols: [30, 90],
  },
];

export const BIOME_BY_ID: Record<BiomeId, BiomeDef> = Object.fromEntries(
  BIOMES.map((b) => [b.id, b]),
) as Record<BiomeId, BiomeDef>;

export function biomeById(id: BiomeId): BiomeDef {
  return BIOME_BY_ID[id];
}

export function biomeAtCol(col: number): BiomeDef {
  const c = clamp(Math.floor(col), 0, WORLD_W - 1);
  for (const b of BIOMES) {
    if (c >= b.c0 && c <= b.c1) return b;
  }
  return BIOMES[BIOMES.length - 1];
}

// ---------- Surface heights ----------

function baseSurface(col: number): number {
  if (col <= 111) {
    // Original Verdant Expanse code, kept verbatim so its terrain and saves line up.
    if (col <= 29) return CAMP_SURFACE_ROW;
    if (col >= 68) return ARENA_SURFACE_ROW;
    let raw = 22 + 1.7 * Math.sin((col - 30) * 0.26) + 1.15 * Math.sin(col * 0.12 + 1.4);
    raw = clamp(raw, 19, 24);
    let h = Math.round(raw);
    if (col < 34) h = Math.round(lerp(CAMP_SURFACE_ROW, h, (col - 29) / 5));
    if (col > 62) h = Math.round(lerp(h, ARENA_SURFACE_ROW, (col - 62) / 5));
    return h;
  }
  const b = biomeAtCol(col);
  const off = col - b.c0;
  switch (b.id) {
    case 'desert':
      return Math.round(clamp(22.6 + 1.8 * Math.sin(off * 0.085 + 0.7) + 1.1 * Math.sin(off * 0.19 + 2.2), 19, 25));
    case 'snow':
      return Math.round(clamp(19.6 + 2.5 * Math.sin(off * 0.07 + 0.3) + 1.7 * Math.sin(off * 0.16 + 1.1) + 1.0 * Math.sin(off * 0.31), 17, 25));
    case 'mire':
      return Math.round(clamp(24.4 + 1.1 * Math.sin(off * 0.08 + 1.9) + 0.7 * Math.sin(off * 0.21 + 0.3), 22, 27));
    default:
      return Math.round(clamp(21.4 + 2.0 * Math.sin(off * 0.10 + 2.6) + 1.2 * Math.sin(off * 0.24 + 0.9), 18, 25));
  }
}

const SURFACE_ROWS: number[] = (() => {
  const rows: number[] = new Array<number>(WORLD_W);
  for (let col = 0; col < WORLD_W; col++) rows[col] = baseSurface(col);
  // Smooth the four biome seams so walking east never hits a wall higher than a jump.
  // Seams that reshape both sides get an eight-column ramp centred on the boundary (one row per column at most).
  const seams: [number, boolean][] = [[112, false], [212, true], [312, true], [412, true]];
  for (const [seam, bothSides] of seams) {
    const lv = rows[seam - 1];
    const rv = rows[seam];
    for (let k = 1; k <= 4; k++) rows[seam - 1 + k] = Math.round(lerp(lv, rv, bothSides ? (4 + k) / 9 : k / 5));
    if (bothSides) {
      for (let k = 1; k <= 4; k++) rows[seam - k] = Math.round(lerp(lv, rv, (5 - k) / 9));
    }
  }
  // Scorched Sands: the Sunken Court — a flat arena floor (row 23) with a five-column ramp on each side.
  const a0 = DESERT_ARENA_COL0, a1 = DESERT_ARENA_COL1, aRow = DESERT_ARENA_ROW;
  const leftBase = rows[a0 - 6];
  for (let col = a0 - 5; col < a0; col++) rows[col] = Math.round(lerp(leftBase, aRow, (col - (a0 - 6)) / 6));
  for (let col = a0; col <= a1; col++) rows[col] = aRow;
  const rightBase = rows[a1 + 6];
  for (let col = a1 + 1; col <= a1 + 5; col++) rows[col] = Math.round(lerp(aRow, rightBase, (col - a1) / 6));
  return rows;
})();

// The classic seed's surface profile. Seeded worlds build their own rows in mapgen.ts.
export const DEFAULT_SURFACE_ROWS: readonly number[] = SURFACE_ROWS;

export function surfaceRowFor(col: number): number {
  return SURFACE_ROWS[clamp(Math.floor(col), 0, WORLD_W - 1)];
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

function buildSkyIslands(): SkyIsland[] {
  const out: SkyIsland[] = [];
  for (const b of BIOMES) {
    const centers = [19, 42, 64, 86].map((o) => b.c0 + o);
    const extraTops = [b.skyTopRow + 2, b.skyTopRow - 3, b.skyTopRow + 1].map((t) => clamp(t, 4, 9));
    centers.forEach((center, i) => {
      const topRow = i === 0 ? b.skyTopRow : extraTops[i - 1];
      out.push({ biome: b.id, center, col0: center - 6, col1: center + 6, topRow, gate: i === 0 });
    });
  }
  return out;
}

export const SKY_ISLANDS: SkyIsland[] = buildSkyIslands();

// Each surface biome has one Sky Gate below its gate island; the island has a matching Descent Rune.
export interface SkyGateDef {
  biome: BiomeId;
  col: number;        // surface gate column
  landingCol: number; // column of the Descent Rune on the gate island
  landingRow: number;
}

export const SKY_GATES: SkyGateDef[] = BIOMES.map((b) => ({
  biome: b.id,
  col: b.gateCol,
  // The gate island is the first sky island of the biome (centre c0 + 19).
  landingCol: b.c0 + 19,
  landingRow: b.skyTopRow,
}));

// ---------- Background tints ----------

export interface SkyPalette {
  sky: string;
  planet: string;
  mountain: string;
  forest: string;
  mistA: string;
  mistB: string;
}

export type SkyKey = BiomeId | 'verdantBloom' | 'desertGlass' | 'zenith' | 'core';

export const SKY_PALETTES: Record<SkyKey, SkyPalette> = {
  verdant: { sky: '#ffffff', planet: '#ffffff', mountain: '#ffffff', forest: '#ffffff', mistA: '#b8f2f2', mistB: '#c4b2ff' },
  verdantBloom: { sky: '#f6e4ff', planet: '#ffd6ef', mountain: '#dfcdff', forest: '#ffdcf1', mistA: '#ffbfe6', mistB: '#ffd6a8' },
  desert: { sky: '#ffe2b4', planet: '#ffd2a0', mountain: '#ffc890', forest: '#ffe4bc', mistA: '#ffbe78', mistB: '#ffcf9a' },
  desertGlass: { sky: '#dff6ff', planet: '#ffe8cc', mountain: '#ffd9b8', forest: '#d6f4ff', mistA: '#9fe8ff', mistB: '#ffd0f0' },
  snow: { sky: '#cfe4ff', planet: '#d8ecff', mountain: '#c2dcff', forest: '#dff0ff', mistA: '#a9d6ff', mistB: '#cfe8ff' },
  mire: { sky: '#c8f0d0', planet: '#c0f0d8', mountain: '#a8e0b8', forest: '#c6f0b0', mistA: '#9fe8a8', mistB: '#d4f09a' },
  astral: { sky: '#e0ccff', planet: '#f0c8ff', mountain: '#c8a8f0', forest: '#d8b8f8', mistA: '#c48cff', mistB: '#ff9ee0' },
  zenith: { sky: '#e8dcff', planet: '#ffe6f8', mountain: '#d8ccff', forest: '#dce8ff', mistA: '#ffd0f0', mistB: '#cfe0ff' },
  core: { sky: '#b06a58', planet: '#c07862', mountain: '#8a4a3e', forest: '#7a3a32', mistA: '#ff8a5a', mistB: '#ffb070' },
};
