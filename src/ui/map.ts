// Minimap and full World Map rendering.
// The minimap is a player-centred local view with three zoom levels and edge pips for nearby
// objectives. The full map is a pannable/zoomable chart of the whole 5120 x 128 tile world with
// fog of war (unexplored tiles stay black), terrain, biome and strata labels, live markers and
// hover location data.
import type { Game } from '../game';
import {
  Tile, WORLD_W, WORLD_H, ZENITH_ROWS, CAVERN_TOP_ROW, CORE_TOP_ROW, CAMP_SURFACE_ROW, OCEAN_W,
  SANCTUARY_X, SPAWN_Y, DESERT_THRONE_X, DESERT_ARENA_GROUND_Y,
  clamp, tileKey,
} from '../core/types';
import { BIOMES, OCEAN_BIOME, biomeAtCol, biomeById, isZenithPosition, type BiomeId } from '../world/biomes';

export interface MapView {
  cx: number; // world tile X at the centre of the view
  cy: number; // top-down tile Y (0 = Zenith, WORLD_H = Core floor) at the centre
  zoom: number; // screen pixels per tile
}

export type MarkerKind =
  | 'sanctuary' | 'gear' | 'treasure' | 'star' | 'altar' | 'warden' | 'bloom'
  | 'throne' | 'king' | 'miniboss' | 'gate' | 'chest' | 'tombstone';

export interface MapMarker {
  kind: MarkerKind;
  x: number;
  y: number;
  label: string;
  color: string;
  priority: number;
}

export const MINIMAP_ZOOM_LEVELS = [40, 68, 108];
export const MINIMAP_ZOOM_LABELS = ['Near', 'Wide', 'Far'];
export const MAP_MAX_ZOOM = 24;

// Terrain palettes: index = Tile enum value, 0 = Air.
const NORMAL_PALETTE = [
  '', '#684a3b', '#2fbf9b', '#414c67', '#262d4a', '#c79681', '#62ecf7', '#eab24e', '#8a5c3d', '#228f73', '#d6a25c', '#ffb055', '#e0a65e', '#ffcf5c',
  '#e2c27a', '#c08a4a', '#2a2238', '#ff8a3a', '#e8f2ff', '#a8dcf5', '#5f86a8', '#7fd8ff', '#9a5cc0', '#4f6a4a', '#8fe05a', '#3c2f5c', '#6a2c78', '#ff6ee0',
  '#7fe0c0', '#7f9cc0', '#ffd36b', '#6a7cf0', '#6a3a4a', '#ff6a3a', '#5a2a2c', '#ff7a2a', '#3f8fd0',
  '#9fe9f4', '#ffd9f2', '#d98a55',
];
const BLOOM_PALETTE = [
  '', '#6d4a44', '#3fc191', '#454e6b', '#2a2c50', '#cf9b8e', '#7df0ff', '#f5bd58', '#8f5d45', '#c25a9e', '#e0ab68', '#ffb867', '#f0b56a', '#ffd97a',
  '#e2c27a', '#c08a4a', '#2a2238', '#ff8a3a', '#e8f2ff', '#a8dcf5', '#5f86a8', '#7fd8ff', '#9a5cc0', '#4f6a4a', '#8fe05a', '#3c2f5c', '#6a2c78', '#ff6ee0',
  '#7fe0c0', '#7f9cc0', '#ffd36b', '#6a7cf0', '#6a3a4a', '#ff6a3a', '#5a2a2c', '#ff7a2a', '#3f8fd0',
  '#9fe9f4', '#ffd9f2', '#e39a62',
];

const STRATA: { name: string; r0: number; r1: number; color: string }[] = [
  { name: 'ZENITH', r0: 0, r1: ZENITH_ROWS, color: '#9fe9ff' },
  { name: 'SURFACE', r0: ZENITH_ROWS, r1: CAMP_SURFACE_ROW + 10, color: '#8fe05a' },
  { name: 'UNDERGROUND', r0: CAMP_SURFACE_ROW + 10, r1: CAVERN_TOP_ROW, color: '#d2ae83' },
  { name: 'CAVERNS', r0: CAVERN_TOP_ROW, r1: CORE_TOP_ROW, color: '#98a6ff' },
  { name: 'CORE', r0: CORE_TOP_ROW, r1: WORLD_H, color: '#ff8a5a' },
];

const BIOME_COLORS: Record<BiomeId, string> = {
  verdant: '#62d98f',
  desert: '#f2b45c',
  snow: '#bfe8ff',
  mire: '#9be06a',
  astral: '#e08cff',
  ocean: '#3f8fd0',
};

function hexRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const NORMAL_RGB = NORMAL_PALETTE.map((h) => (h ? hexRgb(h) : null));
const BLOOM_RGB = BLOOM_PALETTE.map((h) => (h ? hexRgb(h) : null));

export function playerMapPos(game: Game): { x: number; y: number } {
  return { x: game.player.x, y: WORLD_H - (game.player.y + 0.45) };
}

// Converts a world height coordinate (y up) to top-down map rows (0 = top of the sky).
export function toMapY(worldY: number): number {
  return WORLD_H - worldY;
}

// Uses the same rules as the game's area tracker: local surface row for the Underground,
// fixed cavern/core rows and the shared Zenith boundary.
function bandAtMapTile(game: Game, col: number, tileY: number): string {
  const row = Math.floor(tileY);
  const worldY = WORLD_H - tileY;
  const surfRow = game.world.surfaceRowFor(col);
  if (isZenithPosition(col + 0.5, worldY)) return 'ZENITH';
  if (row >= CORE_TOP_ROW) return 'CORE';
  if (row >= CAVERN_TOP_ROW) return 'CAVERNS';
  if (row > surfRow + 4) return 'UNDERGROUND';
  return 'SURFACE';
}

export function locationLabel(game: Game, tileX: number, tileY: number): string {
  if (tileX < 0 || tileX >= WORLD_W || tileY < 0 || tileY >= WORLD_H) return 'Beyond the charted world';
  const col = Math.floor(tileX);
  const row = Math.floor(tileY);
  if (!game.isExploredMapCell(col, row)) return 'Unexplored — travel here to reveal the map';
  const biome = biomeAtCol(col).name;
  const band = bandAtMapTile(game, col, tileY);
  const bandText = band.charAt(0) + band.slice(1).toLowerCase();
  return `${biome} · ${bandText} · col ${col + 1}, row ${row + 1}`;
}

// Collects every live marker. Coordinates are already top-down tile coordinates.
export function collectMarkers(game: Game): MapMarker[] {
  const out: MapMarker[] = [];
  const state = game.state;
  const world = game.world;
  out.push({ kind: 'sanctuary', x: SANCTUARY_X, y: toMapY(SPAWN_Y + 0.6), label: 'Sanctuary Campfire', color: '#ffb65c', priority: 4 });
  for (const node of world.remainingGearNodes()) {
    out.push({ kind: 'gear', x: node.col + 0.5, y: node.row + 0.5, label: 'Ancient Gear node', color: '#f6cf7a', priority: 3 });
  }
  const openedChests = new Set(state.chests.map((c) => c.key));
  for (const t of world.remainingTreasureNodes()) {
    const opened = openedChests.has(tileKey(t.col, t.row));
    out.push({ kind: 'treasure', x: t.col + 0.5, y: t.row + 0.5, label: opened ? 'Treasure Chest (opened)' : 'Treasure Chest', color: '#ffd24a', priority: 3 });
  }
  for (const s of game.starPickups) {
    if (s.collected) continue;
    out.push({ kind: 'star', x: s.x, y: toMapY(s.y + 0.6), label: 'Fallen Star', color: '#ffe08a', priority: 2 });
  }
  // The Warden has no fixed home: it appears on the map only while it is summoned and fighting.
  if (game.boss.isFightActive()) {
    out.push({ kind: 'warden', x: game.boss.x, y: toMapY(game.boss.y), label: 'Overgrown Warden (fight)', color: '#ff6ee7', priority: 5 });
  }
  if (game.engine.isFightActive()) {
    out.push({ kind: 'king', x: game.engine.x, y: toMapY(game.engine.y), label: 'The World Engine (fight)', color: '#ffb15c', priority: 5 });
  }
  if (game.king.isFightActive()) {
    out.push({ kind: 'king', x: game.king.x, y: toMapY(DESERT_ARENA_GROUND_Y + 3.4), label: 'Desert King (fight)', color: '#ffc45c', priority: 5 });
  } else {
    const glass = state.flags.glassification;
    out.push({ kind: 'throne', x: DESERT_THRONE_X, y: toMapY(DESERT_ARENA_GROUND_Y + 2.6), label: glass ? 'Sun Throne — Glassified Court' : 'Sun Throne', color: glass ? '#9ff4ff' : '#ffc45c', priority: 4 });
  }
  const mini = game.getMiniboss();
  if (mini) {
    out.push({ kind: 'miniboss', x: mini.x, y: toMapY(mini.y + 0.8), label: 'Deepstone Golem', color: '#ffb347', priority: 4 });
  }
  for (const gate of world.skyGates) {
    // The Sky Gate arch stands on the surface; the Descent Rune is its Zenith partner.
    const surfaceRow = world.surfaceRowFor(gate.col);
    out.push({ kind: 'gate', x: gate.col + 0.5, y: surfaceRow + 0.5, label: `${biomeById(gate.biome).name} Sky Gate`, color: '#8ff7ff', priority: 2.8 });
  }
  for (const chest of state.chests) {
    const col = chest.key % WORLD_W;
    const row = Math.floor(chest.key / WORLD_W);
    // Opened world treasure chests already have a treasure marker; only placed chests get this one.
    if (world.getTile(col, row) === Tile.Treasure) continue;
    out.push({ kind: 'chest', x: col + 0.5, y: row + 0.5, label: 'Storage Chest', color: '#f0b56a', priority: 1 });
  }
  if (state.tombstone) {
    out.push({ kind: 'tombstone', x: state.tombstone.x, y: toMapY(state.tombstone.y), label: 'Tombstone — recover gold and orbs', color: '#e6f0f5', priority: 5 });
  }
  // Markers in ground the player has never revealed stay hidden.
  return out.filter((m) => game.isExploredMapCell(Math.floor(m.x), Math.floor(m.y)));
}

// ---------- Canvas glyph helpers ----------

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
}

function star4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
  ctx.closePath();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawGlyph(ctx: CanvasRenderingContext2D, kind: MarkerKind, x: number, y: number, r: number, color: string, pulse: number, now: number, compact: boolean): void {
  ctx.save();
  const stroke = '#08111c';
  switch (kind) {
    case 'gear':
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 0 : 6;
      diamond(ctx, x, y, r + (compact ? 0 : Math.sin(now * 3 + x) * 0.5));
      ctx.fillStyle = color; ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#2b1c08'; ctx.lineWidth = compact ? 0.8 : 1.2; ctx.stroke();
      break;
    case 'treasure':
    case 'chest': {
      const w = r * 1.55, h = r * 1.2;
      ctx.shadowColor = '#ffd24a'; ctx.shadowBlur = compact ? 0 : 5 + pulse * 4;
      ctx.fillStyle = kind === 'chest' ? '#d99a4e' : '#ffd24a';
      ctx.strokeStyle = '#3a2008'; ctx.lineWidth = compact ? 0.8 : 1.1;
      roundRect(ctx, x - w / 2, y - h / 2, w, h, r * 0.25); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#7a4a12';
      ctx.fillRect(x - w / 2 + 0.6, y - 0.7, w - 1.2, compact ? 0.9 : 1.2);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(x - 0.8, y - 1.4, 1.6, 2);
      break;
    }
    case 'star':
      ctx.translate(x, y); ctx.rotate(now * 0.7);
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 2 : 8;
      star4(ctx, 0, 0, r + 0.8 + pulse * (compact ? 0.4 : 1));
      ctx.fillStyle = color; ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#fff9e2'; ctx.lineWidth = compact ? 0.7 : 1.1; ctx.stroke();
      break;
    case 'sanctuary':
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 0 : 8;
      ctx.beginPath(); ctx.arc(x, y, r * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = '#2a1608'; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = compact ? 1.4 : 1.9; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      break;
    case 'gate':
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 2 : 6;
      ctx.strokeStyle = color; ctx.lineWidth = compact ? 1.1 : 1.6;
      diamond(ctx, x, y, r * 1.15); ctx.stroke();
      ctx.globalAlpha = 0.7; diamond(ctx, x, y, r * 0.55); ctx.fillStyle = color; ctx.fill();
      break;
    case 'altar':
    case 'bloom':
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 2 : 8;
      ctx.strokeStyle = color; ctx.lineWidth = compact ? 1.1 : 1.8;
      ctx.beginPath(); ctx.arc(x, y, r * 1.25 + pulse * 1.4, 0, Math.PI * 2); ctx.stroke();
      diamond(ctx, x, y, r * 0.72);
      ctx.fillStyle = kind === 'bloom' ? '#ff9ae5' : '#ff6ee7'; ctx.fill();
      break;
    case 'warden':
    case 'king':
    case 'miniboss': {
      const isKing = kind === 'king';
      const isMini = kind === 'miniboss';
      ctx.strokeStyle = color; ctx.globalAlpha = 0.65; ctx.lineWidth = compact ? 1 : 1.4;
      ctx.beginPath(); ctx.arc(x, y, r * 1.25 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 2 : 10;
      if (isKing) diamond(ctx, x, y, r * 0.95); else { ctx.beginPath(); ctx.arc(x, y, r * 0.82, 0, Math.PI * 2); }
      ctx.fillStyle = color; ctx.fill();
      if (!isMini) { ctx.strokeStyle = '#fff6dd'; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.shadowBlur = 0;
      break;
    }
    case 'throne':
      ctx.shadowColor = color; ctx.shadowBlur = compact ? 0 : 7;
      ctx.strokeStyle = color; ctx.lineWidth = compact ? 1.1 : 1.7;
      ctx.beginPath(); ctx.arc(x, y, r * 1.2 + pulse * 1.2, 0, Math.PI * 2); ctx.stroke();
      diamond(ctx, x, y, r * 0.68); ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke();
      break;
    case 'tombstone':
      ctx.fillStyle = color; ctx.strokeStyle = stroke; ctx.lineWidth = compact ? 0.8 : 1.1;
      roundRect(ctx, x - r * 0.75, y - r * 0.9, r * 1.5, r * 1.9, r * 0.6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#435163'; ctx.fillRect(x - r * 0.12, y - r * 0.4, r * 0.24, r * 0.95);
      ctx.fillRect(x - r * 0.45, y - r * 0.1, r * 0.9, r * 0.24);
      break;
    default:
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}

function drawPlayerMarker(ctx: CanvasRenderingContext2D, x: number, y: number, pulse: number, compact: boolean): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(160, 250, 255, 0.5)';
  ctx.lineWidth = compact ? 1.3 : 1.6;
  ctx.beginPath(); ctx.arc(x, y, (compact ? 6.5 : 9) + pulse * 2, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#9ffaff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = compact ? 1.5 : 2;
  ctx.shadowColor = '#7ff7ff'; ctx.shadowBlur = compact ? 5 : 10;
  ctx.beginPath(); ctx.arc(x, y, compact ? 3.6 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function pillLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts: { fg?: string; bg?: string; font?: string; align?: 'left' | 'center'; dot?: string } = {}): number {
  const font = opts.font ?? '700 10.5px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const textW = ctx.measureText(text).width;
  const dotW = opts.dot ? 10 : 0;
  const padX = 6;
  const h = 17;
  const w = textW + dotW + padX * 2;
  const left = opts.align === 'left' ? x : x - w / 2;
  roundRect(ctx, left, y - h / 2, w, h, 6);
  ctx.fillStyle = opts.bg ?? 'rgba(4, 11, 20, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (opts.dot) {
    ctx.beginPath(); ctx.arc(left + padX + 3, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = opts.dot; ctx.fill();
  }
  ctx.fillStyle = opts.fg ?? '#dff3f4';
  ctx.fillText(text, left + padX + dotW, y + 0.5);
  ctx.restore();
  return w;
}

// ---------- Renderer ----------

export class MapRenderer {
  private terrain: HTMLCanvasElement | null = null;
  private terrainKey = '';
  private charted: HTMLCanvasElement | null = null;
  private chartedKey = '';

  // Builds (or reuses) a 5120 x 128 one-pixel-per-tile terrain image.
  private ensureTerrain(game: Game): HTMLCanvasElement {
    const world = game.world;
    const bloom = game.state.flags.bloom;
    const rgb = bloom ? BLOOM_RGB : NORMAL_RGB;
    const key = `${game.state.seed}|${world.revision}|${bloom ? 1 : 0}`;
    if (!this.terrain) {
      this.terrain = document.createElement('canvas');
      this.terrain.width = WORLD_W;
      this.terrain.height = WORLD_H;
    }
    if (this.terrainKey !== key) {
      this.terrainKey = key;
      // The charted image reads these pixels back, so ask the browser for a CPU-side canvas.
      const bctx = this.terrain.getContext('2d', { willReadFrequently: true })!;
      const img = bctx.createImageData(WORLD_W, WORLD_H);
      const data = img.data;
      const tiles = world.tiles;
      const cols = rgb.length;
      for (let row = 0; row < WORLD_H; row++) {
        for (let col = 0; col < WORLD_W; col++) {
          const t = tiles[row * WORLD_W + col];
          if (t === Tile.Air || t >= cols) continue;
          const c = rgb[t];
          if (!c) continue;
          const o = (row * WORLD_W + col) * 4;
          data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
        }
      }
      bctx.putImageData(img, 0, 0);
    }
    return this.terrain;
  }

  // The terrain image with unexplored tiles painted opaque black (fog of war). Rebuilt whenever
  // the terrain or the explored mask changes.
  private ensureCharted(game: Game): HTMLCanvasElement {
    const terrain = this.ensureTerrain(game);
    const key = `${this.terrainKey}|${game.exploredVersion}`;
    if (!this.charted) {
      this.charted = document.createElement('canvas');
      this.charted.width = WORLD_W;
      this.charted.height = WORLD_H;
    }
    if (this.chartedKey !== key) {
      this.chartedKey = key;
      const ctx = this.charted.getContext('2d')!;
      const src = terrain.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, WORLD_W, WORLD_H);
      const out = ctx.createImageData(WORLD_W, WORLD_H);
      // Copy whole pixels in one 32-bit pass; the wide world has over half a million tiles.
      const s32 = new Uint32Array(src.data.buffer);
      const d32 = new Uint32Array(out.data.buffer);
      const mask = game.getExploredMask();
      const total = WORLD_W * WORLD_H;
      for (let i = 0; i < total; i++) {
        d32[i] = (mask[i >> 3] & (1 << (i & 7))) !== 0 ? s32[i] : 0xff000000;
      }
      ctx.putImageData(out, 0, 0);
    }
    return this.charted;
  }

  // Local HUD minimap, centred on the player.
  drawMinimap(ctx: CanvasRenderingContext2D, cw: number, ch: number, game: Game, visibleTiles: number, now: number): void {
    const terrain = this.ensureCharted(game);
    const p = playerMapPos(game);
    const scale = cw / visibleTiles;
    const pulse = 0.5 + 0.5 * Math.sin(now * 4);
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#040c16';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;
    const ox = cw / 2 - p.x * scale;
    const oy = ch / 2 - p.y * scale;
    ctx.drawImage(terrain, 0, 0, WORLD_W, WORLD_H, ox, oy, WORLD_W * scale, WORLD_H * scale);

    // World boundary hint when the view reaches beyond the map.
    ctx.strokeStyle = 'rgba(127, 247, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, WORLD_W * scale, WORLD_H * scale);

    const markers = collectMarkers(game);
    const edge: MapMarker[] = [];
    for (const m of markers) {
      const sx = cw / 2 + (m.x - p.x) * scale;
      const sy = ch / 2 + (m.y - p.y) * scale;
      if (sx >= 6 && sx <= cw - 6 && sy >= 6 && sy <= ch - 6) {
        const r = m.kind === 'warden' || m.kind === 'king' || m.kind === 'miniboss' ? 3.4 : 2.7;
        drawGlyph(ctx, m.kind, sx, sy, r, m.color, pulse, now, true);
      } else if (m.priority >= 2.5) {
        edge.push(m);
      }
    }

    // Edge pips: nearby direction hints for objectives outside the local window.
    ctx.save();
    // Keep the border readable: only the most important off-screen objectives get edge pips.
    for (const m of edge.sort((a, b) => b.priority - a.priority).slice(0, 10)) {
      const dx = m.x - p.x;
      const dy = m.y - p.y;
      const rx = cw / 2 - 8, ry = ch / 2 - 8;
      const t = Math.min(rx / Math.max(0.001, Math.abs(dx * scale)), ry / Math.max(0.001, Math.abs(dy * scale)));
      const px = cw / 2 + dx * scale * t;
      const py = ch / 2 + dy * scale * t;
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = m.color;
      ctx.strokeStyle = '#07101b';
      ctx.lineWidth = 1;
      diamond(ctx, px, py, m.priority >= 4 ? 3.4 : 2.5);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();

    const pulseRing = 0.5 + 0.5 * Math.sin(now * 4 + 1);
    drawPlayerMarker(ctx, cw / 2, ch / 2, pulseRing, true);
    // Inner border shading.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, cw - 1, ch - 1);
  }

  // Full pannable/zoomable World Map painted in screen space (logical CSS pixels).
  drawWorldMap(ctx: CanvasRenderingContext2D, cw: number, ch: number, game: Game, view: MapView, now: number): void {
    const terrain = this.ensureCharted(game);
    const zoom = view.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(now * 4);
    const ox = cw / 2 - view.cx * zoom;
    const oy = ch / 2 - view.cy * zoom;
    const sx = (wx: number): number => ox + wx * zoom;
    const sy = (wy: number): number => oy + wy * zoom;

    ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#061423');
    bg.addColorStop(1, '#030912');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    // Subtle chart dots in the void around the world.
    ctx.fillStyle = 'rgba(127, 247, 255, 0.08)';
    for (let gx = ((ox % 32) + 32) % 32; gx < cw; gx += 32) {
      for (let gy = ((oy % 32) + 32) % 32; gy < ch; gy += 32) ctx.fillRect(gx, gy, 1, 1);
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(terrain, 0, 0, WORLD_W, WORLD_H, ox, oy, WORLD_W * zoom, WORLD_H * zoom);

    // World border.
    ctx.save();
    ctx.strokeStyle = 'rgba(127, 247, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(127, 247, 255, 0.35)';
    ctx.shadowBlur = 12;
    ctx.strokeRect(ox, oy, WORLD_W * zoom, WORLD_H * zoom);
    ctx.restore();

    const left = view.cx - cw / (2 * zoom);
    const right = view.cx + cw / (2 * zoom);
    const top = view.cy - ch / (2 * zoom);
    const bottom = view.cy + ch / (2 * zoom);

    // A whole-world view is dense: keep the terrain, markers and player name, but skip labels
    // that would collide with each other.
    const dense = WORLD_H * zoom < 130;

    // Sticky biome labels across the top of the visible map; only draw a label when its
    // visible slice is wide enough for the pill.
    for (const b of BIOMES) {
      const c0 = b.c0, c1 = b.c1 + 1;
      const a = Math.max(c0, left), z = Math.min(c1, right);
      if (z <= a) continue;
      const explored = game.exploredBoundsInRect(a, top, z, bottom);
      if (!explored) continue;
      const span = (explored.c1 - explored.c0) * zoom;
      if (span < b.name.length * 6.4 + 26) continue;
      const centerX = sx((explored.c0 + explored.c1) / 2);
      if (centerX < 64 || centerX > cw - 64) continue;
      pillLabel(ctx, b.name, centerX, 20, { dot: BIOME_COLORS[b.id], font: '800 11px system-ui, -apple-system, Segoe UI, sans-serif', fg: '#f2fbfb' });
    }
    // Ocean labels on the two ends of the world.
    for (const [oc0, oc1] of [[0, OCEAN_W], [WORLD_W - OCEAN_W, WORLD_W]] as [number, number][]) {
      const a = Math.max(oc0, left), z = Math.min(oc1, right);
      if (z <= a) continue;
      const explored = game.exploredBoundsInRect(a, top, z, bottom);
      if (!explored) continue;
      const span = (explored.c1 - explored.c0) * zoom;
      if (span < OCEAN_BIOME.name.length * 6.4 + 26) continue;
      const centerX = sx((explored.c0 + explored.c1) / 2);
      if (centerX < 64 || centerX > cw - 64) continue;
      pillLabel(ctx, OCEAN_BIOME.name, centerX, 20, { dot: BIOME_COLORS.ocean, font: '800 11px system-ui, -apple-system, Segoe UI, sans-serif', fg: '#f2fbfb' });
    }

    // Sticky strata labels along the left edge, clamped to the visible slice of each layer.
    if (!dense) {
      for (const band of STRATA) {
        const a = Math.max(band.r0, top), z = Math.min(band.r1, bottom);
        if (z <= a) continue;
        const explored = game.exploredBoundsInRect(left, a, right, z);
        if (!explored) continue;
        const ea = Math.max(a, explored.r0), ez = Math.min(z, explored.r1);
        const h = (ez - ea) * zoom;
        if (h < 22) continue;
        const centerY = clamp(sy((ea + ez) / 2), 44, ch - 22);
        pillLabel(ctx, band.name, 10, centerY, { fg: band.color, font: '800 10px system-ui, -apple-system, Segoe UI, sans-serif', align: 'left' });
      }
    }

    const markers = collectMarkers(game);
    const labelCandidates: { m: MapMarker; x: number; y: number }[] = [];
    for (const m of markers) {
      const x = sx(m.x), y = sy(m.y);
      if (x < -24 || x > cw + 24 || y < -24 || y > ch + 24) continue;
      const major = m.priority >= 4;
      const r = major ? 8 : m.priority >= 2.5 ? 5.5 : 4.2;
      drawGlyph(ctx, m.kind, x, y, r, m.color, pulse, now, false);
      if ((major && !dense) || (m.kind === 'gate' && zoom >= 5) || (m.kind === 'gear' && zoom >= 11)) {
        labelCandidates.push({ m, x, y });
      }
    }

    // Labels are placed in priority order and skip any spot that would overlap an earlier pill.
    const labelBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const placeLabelBox = (desiredX: number, cy: number, text: string, hasDot: boolean): number | null => {
      const w = text.length * 5.8 + (hasDot ? 22 : 12);
      const cx = clamp(desiredX, w / 2 + 6, cw - w / 2 - 6);
      const box = { x0: cx - w / 2, y0: cy - 10, x1: cx + w / 2, y1: cy + 10 };
      if (labelBoxes.some((b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1))) return null;
      labelBoxes.push(box);
      return cx;
    };
    labelCandidates.sort((a, b) => b.m.priority - a.m.priority);
    let gateLabels = 0;
    for (const { m, x, y } of labelCandidates) {
      if (m.priority >= 4) {
        const cx = placeLabelBox(x, y - 18, m.label, true);
        if (cx !== null) {
          pillLabel(ctx, m.label, cx, y - 18, { fg: '#f6fbfb', dot: m.color, font: '700 10.5px system-ui, -apple-system, Segoe UI, sans-serif' });
        }
      } else if (m.kind === 'gate' && gateLabels < 6) {
        const cx = placeLabelBox(x, y - 15, m.label, false);
        if (cx !== null) {
          gateLabels++;
          pillLabel(ctx, m.label, cx, y - 15, { fg: '#bdf6ff', font: '700 10px system-ui, -apple-system, Segoe UI, sans-serif' });
        }
      } else if (m.kind === 'gear') {
        const cx = placeLabelBox(x, y - 13, 'Gear', false);
        if (cx !== null) {
          pillLabel(ctx, 'Gear', cx, y - 13, { fg: '#ffe3a3', font: '700 9.5px system-ui, -apple-system, Segoe UI, sans-serif' });
        }
      }
    }

    const p = playerMapPos(game);
    const px = sx(p.x), py = sy(p.y);
    if (px >= -20 && px <= cw + 20 && py >= -20 && py <= ch + 20) {
      drawPlayerMarker(ctx, px, py, pulse, false);
      pillLabel(ctx, 'You', px, py - 20, { fg: '#dffcff', dot: '#7ff7ff', font: '800 10px system-ui, -apple-system, Segoe UI, sans-serif' });
    }
  }
}

export function fitWorldZoom(cw: number, ch: number): number {
  return Math.min(cw / WORLD_W, ch / WORLD_H);
}
