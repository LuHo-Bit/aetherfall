import * as THREE from 'three';
import { Tile } from '../core/types';
import { fbm2, mulberry32 } from './noise';

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return { canvas, ctx };
}

export function texFromCanvas(
  canvas: HTMLCanvasElement,
  opts: { nearest?: boolean; repeat?: boolean; mipmaps?: boolean } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const nearest = opts.nearest ?? false;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = opts.mipmaps === false ? THREE.NearestFilter : THREE.NearestMipmapLinearFilter;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  if (opts.mipmaps === false) {
    tex.generateMipmaps = false;
  }
  return tex;
}

function speckle(
  ctx: Ctx, rng: () => number, colors: string[], count: number,
  x0 = 0, y0 = 0, x1 = 64, y1 = 64, minS = 2, maxS = 4,
): void {
  for (let i = 0; i < count; i++) {
    const s = minS + Math.floor(rng() * (maxS - minS + 1));
    const x = Math.floor(x0 + rng() * Math.max(1, x1 - x0 - s));
    const y = Math.floor(y0 + rng() * Math.max(1, y1 - y0 - s));
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    ctx.fillRect(x, y, s, s);
  }
}

function tileBase(seed: number, colors: string[], speckCount: number): { canvas: HTMLCanvasElement; ctx: Ctx; rng: () => number } {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.imageSmoothingEnabled = false;
  const rng = mulberry32(seed);
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, 64, 64);
  speckle(ctx, rng, colors.slice(1), speckCount);
  return { canvas, ctx, rng };
}

function finishTile(ctx: Ctx, strength = 1): void {
  // Subtle bevel and edge shade so tiles read as separate blocks.
  ctx.fillStyle = `rgba(5, 10, 18, ${0.28 * strength})`;
  ctx.fillRect(0, 62, 64, 2);
  ctx.fillRect(0, 60, 3, 4);
  ctx.fillRect(61, 0, 3, 64);
  ctx.fillStyle = `rgba(255, 255, 255, ${0.08 * strength})`;
  ctx.fillRect(0, 0, 64, 2);
  ctx.fillRect(0, 2, 2, 60);
  ctx.fillStyle = `rgba(4, 9, 16, ${0.22 * strength})`;
  ctx.fillRect(0, 0, 3, 3);
  ctx.fillRect(61, 0, 3, 3);
}

function drawDirtBase(ctx: Ctx, rng: () => number): void {
  ctx.fillStyle = '#6b4838';
  ctx.fillRect(0, 0, 64, 64);
  speckle(ctx, rng, ['#7c5844', '#5b3b2f', '#835f49', '#4f3228', '#73503c'], 38, 0, 0, 64, 64, 2, 4);
  // small embedded stones
  for (let i = 0; i < 4; i++) {
    const x = 4 + Math.floor(rng() * 48);
    const y = 8 + Math.floor(rng() * 48);
    ctx.fillStyle = '#4b3128';
    ctx.fillRect(x, y + 4, 12, 3);
    ctx.fillStyle = '#957764';
    ctx.fillRect(x + 1, y + 1, 9, 4);
    ctx.fillRect(x + 3, y, 5, 2);
    ctx.fillStyle = '#b3937c';
    ctx.fillRect(x + 2, y + 1, 4, 2);
  }
  speckle(ctx, rng, ['#49302a', '#8e6b53'], 10, 0, 8, 64, 62, 2, 3);
  // faint roots
  ctx.strokeStyle = 'rgba(48, 28, 24, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, 20);
  ctx.lineTo(18, 28);
  ctx.lineTo(16, 38);
  ctx.stroke();
}

function makeGrassTile(bloom: boolean): HTMLCanvasElement {
  const seed = bloom ? 303 : 101;
  const { canvas, ctx, rng } = tileBase(seed, ['#6b4838', '#7c5844', '#5b3b2f', '#4f3228'], 24);
  // rebuild dirt cleanly below the grass band
  ctx.fillStyle = '#6b4838';
  ctx.fillRect(0, 14, 64, 50);
  speckle(ctx, rng, ['#7c5844', '#5b3b2f', '#835f49', '#4f3228'], 20, 0, 16, 64, 63, 2, 4);
  drawDirtBase(ctx, rng);
  // grass band gradient
  const g = ctx.createLinearGradient(0, 0, 0, 16);
  if (bloom) {
    g.addColorStop(0, '#8df5c8');
    g.addColorStop(0.45, '#2fc59c');
    g.addColorStop(1, '#177865');
  } else {
    g.addColorStop(0, '#73e8bc');
    g.addColorStop(0.45, '#2ab993');
    g.addColorStop(1, '#167462');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 12);
  // jagged grass bottom edge
  for (let x = 0; x < 64; x += 4) {
    const h = 2 + Math.floor(rng() * 6);
    ctx.fillStyle = rng() > 0.55 ? '#1d8a73' : '#249a7f';
    ctx.fillRect(x, 12, 4, h);
  }
  // blades and highlights
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(rng() * 58) + 2;
    const y = 2 + Math.floor(rng() * 6);
    ctx.fillStyle = rng() > 0.5 ? '#a8f9d6' : '#49d4a8';
    ctx.fillRect(x, y, 2, 5);
    ctx.fillRect(x + 2, y - 2, 2, 4);
  }
  ctx.fillStyle = '#c2ffe2';
  ctx.fillRect(0, 0, 64, 2);
  // flowers
  const flowerColors = bloom ? ['#ff9bdd', '#ffe38c', '#7ff5ff', '#ffb4e8'] : ['#7ff5ff', '#8fe9ff'];
  const count = bloom ? 8 : 4;
  for (let i = 0; i < count; i++) {
    const x = 4 + Math.floor(rng() * 56);
    const y = 1 + Math.floor(rng() * 8);
    ctx.fillStyle = flowerColors[Math.floor(rng() * flowerColors.length)];
    ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x, y, 1, 1);
  }
  finishTile(ctx, 0.8);
  return canvas;
}

function makeStoneTile(seed = 202): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(seed, ['#3e4c64', '#465671', '#333f56', '#4d5f7b'], 22);
  // large facets
  ctx.fillStyle = 'rgba(92, 113, 143, 0.35)';
  ctx.fillRect(4, 6, 22, 14);
  ctx.fillRect(34, 34, 22, 18);
  ctx.fillStyle = 'rgba(27, 36, 54, 0.4)';
  ctx.fillRect(34, 8, 20, 12);
  ctx.fillRect(8, 38, 18, 16);
  speckle(ctx, rng, ['#566a86', '#2e3a50', '#495a74', '#607692'], 26, 0, 0, 64, 64, 2, 4);
  // cracks
  ctx.strokeStyle = '#222c3e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(22, 6);
  ctx.lineTo(27, 18);
  ctx.lineTo(23, 27);
  ctx.lineTo(31, 36);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(45, 24);
  ctx.lineTo(52, 30);
  ctx.lineTo(50, 42);
  ctx.stroke();
  ctx.fillStyle = 'rgba(160, 192, 226, 0.35)';
  ctx.fillRect(5, 5, 18, 2);
  ctx.fillRect(35, 33, 18, 2);
  finishTile(ctx);
  return canvas;
}

function makeDeepstoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(404, ['#1f243d', '#262c4a', '#181c31', '#2c3355'], 26);
  ctx.fillStyle = 'rgba(56, 65, 104, 0.5)';
  ctx.fillRect(6, 8, 20, 10);
  ctx.fillRect(36, 38, 20, 12);
  ctx.fillStyle = 'rgba(10, 13, 25, 0.5)';
  ctx.fillRect(38, 10, 16, 12);
  speckle(ctx, rng, ['#323a60', '#161a2d', '#3a4370', '#262e4c'], 24, 0, 0, 64, 64, 2, 4);
  // violet veins
  ctx.strokeStyle = 'rgba(124, 104, 214, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, 24);
  ctx.lineTo(22, 30);
  ctx.lineTo(28, 42);
  ctx.lineTo(40, 46);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(42, 14);
  ctx.lineTo(50, 22);
  ctx.lineTo(56, 20);
  ctx.stroke();
  // glints
  ctx.fillStyle = '#7be9f6';
  ctx.fillRect(20, 28, 2, 2);
  ctx.fillRect(47, 20, 2, 2);
  ctx.fillStyle = 'rgba(150, 130, 240, 0.4)';
  ctx.fillRect(4, 5, 16, 2);
  finishTile(ctx);
  return canvas;
}

function makeIronOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(505, ['#3e4c64', '#465671', '#333f56'], 16);
  ctx.fillStyle = 'rgba(27, 36, 54, 0.28)';
  ctx.fillRect(0, 0, 64, 64);
  const clusters = [
    { x: 11, y: 13, n: 4 },
    { x: 35, y: 25, n: 5 },
    { x: 18, y: 40, n: 4 },
    { x: 45, y: 46, n: 3 },
  ];
  for (const c of clusters) {
    for (let i = 0; i < c.n; i++) {
      const px = c.x + Math.floor(rng() * 11);
      const py = c.y + Math.floor(rng() * 10);
      const s = 3 + Math.floor(rng() * 4);
      ctx.fillStyle = '#5d3d3c';
      ctx.fillRect(px, py + s, s + 2, 2);
      ctx.fillStyle = '#c9957a';
      ctx.fillRect(px, py, s + 2, s);
      ctx.fillStyle = '#f1c9a5';
      ctx.fillRect(px + 1, py + 1, Math.max(2, s - 2), 2);
      ctx.fillStyle = '#ffe7cf';
      ctx.fillRect(px + 1, py + 1, 2, 2);
    }
  }
  finishTile(ctx);
  return canvas;
}

function makeCopperOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(959, ['#51433f', '#5c4b45', '#453936'], 16);
  ctx.fillStyle = 'rgba(28, 22, 22, 0.22)';
  ctx.fillRect(0, 0, 64, 64);
  // Thin copper seams through the rock.
  ctx.strokeStyle = 'rgba(214, 128, 74, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 22);
  ctx.lineTo(20, 27);
  ctx.lineTo(27, 38);
  ctx.lineTo(40, 42);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(36, 14);
  ctx.lineTo(45, 20);
  ctx.lineTo(54, 18);
  ctx.stroke();
  const clusters = [
    { x: 11, y: 12, n: 5 },
    { x: 34, y: 24, n: 6 },
    { x: 17, y: 40, n: 5 },
    { x: 44, y: 46, n: 4 },
  ];
  for (const c of clusters) {
    for (let i = 0; i < c.n; i++) {
      const px = c.x + Math.floor(rng() * 11);
      const py = c.y + Math.floor(rng() * 10);
      const s = 3 + Math.floor(rng() * 4);
      ctx.fillStyle = '#6e3a24';
      ctx.fillRect(px, py + s, s + 2, 2);
      ctx.fillStyle = '#c9753c';
      ctx.fillRect(px, py, s + 2, s);
      ctx.fillStyle = '#f2a565';
      ctx.fillRect(px + 1, py + 1, Math.max(2, s - 2), 2);
      ctx.fillStyle = '#ffd9b0';
      ctx.fillRect(px + 1, py + 1, 2, 2);
    }
  }
  finishTile(ctx);
  return canvas;
}

function makeGearOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(606, ['#4a463f', '#575047', '#3b3834', '#61574b'], 22);
  ctx.fillStyle = 'rgba(24, 22, 21, 0.35)';
  ctx.fillRect(0, 0, 64, 64);
  // gear polygon
  const cx = 32, cy = 32;
  const outer = 17.5, root = 12.5;
  const teeth = 9;
  const pts: [number, number][] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const phase = i % 4;
    const r = phase === 0 || phase === 1 ? outer : root;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const g = ctx.createLinearGradient(14, 14, 50, 50);
  g.addColorStop(0, '#ffe6a1');
  g.addColorStop(0.45, '#e2a84a');
  g.addColorStop(1, '#a66a28');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#5e3a18';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = '#3c3029';
  ctx.fill();
  ctx.strokeStyle = '#ffdf93';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - 1, cy - 1, 11.5, Math.PI * 0.9, Math.PI * 1.55);
  ctx.strokeStyle = 'rgba(255, 250, 220, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // sparkles
  ctx.fillStyle = '#fff6d6';
  ctx.fillRect(48, 12, 2, 2);
  ctx.fillRect(9, 20, 2, 2);
  ctx.fillRect(50, 49, 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeAstralOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(707, ['#1c213a', '#232945', '#151a2e', '#29304f'], 20);
  const crystals = [
    { x: 31, y: 29, w: 12, h: 26, c: '#63f3ff' },
    { x: 15, y: 35, w: 9, h: 18, c: '#46d5ff' },
    { x: 43, y: 39, w: 10, h: 17, c: '#8cf8ff' },
    { x: 44, y: 14, w: 7, h: 14, c: '#4edfff' },
  ];
  for (const k of crystals) {
    const { x, y, w, h, c } = k;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - h / 2);
    ctx.lineTo(x + w, y - 2);
    ctx.lineTo(x + w * 0.82, y + h / 2);
    ctx.lineTo(x + w * 0.25, y + h / 2 + 3);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = '#195b9c';
    ctx.lineWidth = 2;
    ctx.stroke();
    // lit facet
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - h / 2 + 2);
    ctx.lineTo(x + w - 3, y - 1);
    ctx.lineTo(x + w / 2 + 1, y + 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(235, 255, 255, 0.85)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillRect(x + w * 0.45, y + 4, 2, 5);
  }
  ctx.fillStyle = 'rgba(104, 240, 255, 0.75)';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 56), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeLogTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(808, ['#6b4631', '#774e37', '#5b3a2a', '#80573d'], 10);
  for (let x = 0; x < 64; x += 4) {
    ctx.fillStyle = ['#744b34', '#5e3c2b', '#81563a', '#69432f'][Math.floor(rng() * 4)];
    ctx.fillRect(x, 0, 3, 64);
  }
  ctx.fillStyle = 'rgba(41, 24, 17, 0.6)';
  for (let i = 0; i < 6; i++) {
    const x = 4 + Math.floor(rng() * 54);
    ctx.fillRect(x, Math.floor(rng() * 50), 2, 8 + Math.floor(rng() * 12));
  }
  // knots
  ctx.fillStyle = '#42281d';
  ctx.fillRect(24, 30, 10, 12);
  ctx.fillStyle = '#8b6044';
  ctx.fillRect(26, 32, 6, 8);
  ctx.fillStyle = '#42281d';
  ctx.fillRect(28, 35, 2, 2);
  // moss
  ctx.fillStyle = 'rgba(43, 143, 119, 0.8)';
  ctx.fillRect(2, 8, 10, 5);
  ctx.fillRect(4, 13, 6, 3);
  ctx.fillRect(50, 48, 10, 6);
  ctx.fillStyle = 'rgba(112, 232, 184, 0.6)';
  ctx.fillRect(4, 8, 5, 2);
  // top/bottom rims
  ctx.fillStyle = 'rgba(255, 205, 150, 0.16)';
  ctx.fillRect(0, 0, 64, 3);
  ctx.fillStyle = 'rgba(25, 14, 10, 0.35)';
  ctx.fillRect(0, 60, 64, 4);
  finishTile(ctx, 0.7);
  return canvas;
}

function drawLeaf(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function makeLeavesTile(bloom: boolean): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.imageSmoothingEnabled = false;
  const rng = mulberry32(bloom ? 909 : 900);
  const palette = bloom
    ? ['#125a4e', '#1c7c64', '#28a477', '#48cf92', '#8bf0b4']
    : ['#0f4d46', '#176a5a', '#229473', '#37bd8d', '#7ce9b8'];
  // branch hints
  ctx.strokeStyle = '#3b2a22';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(32, 64);
  ctx.lineTo(30, 42);
  ctx.lineTo(18, 26);
  ctx.moveTo(30, 42);
  ctx.lineTo(46, 24);
  ctx.stroke();
  // dark base blobs
  const blobs = [
    [16, 22, 14, 11], [34, 16, 17, 12], [50, 25, 12, 11], [22, 38, 15, 11],
    [42, 40, 15, 11], [12, 48, 10, 9], [53, 47, 10, 9], [32, 31, 16, 12], [32, 50, 13, 9],
  ];
  for (const [x, y, rx, ry] of blobs) drawLeaf(ctx, x, y, rx, ry, rng() * 3, palette[0]);
  // mid-tone leaves
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2;
    const r = 6 + rng() * 21;
    drawLeaf(ctx, 32 + Math.cos(a) * r * 1.05, 33 + Math.sin(a) * r * 0.9, 5 + rng() * 4, 3 + rng() * 2, rng() * 3.14, palette[1 + Math.floor(rng() * 2)]);
  }
  // highlights
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI * 0.9 + rng() * Math.PI * 1.4;
    const r = 7 + rng() * 18;
    drawLeaf(ctx, 32 + Math.cos(a) * r, 31 + Math.sin(a) * r * 0.85, 3 + rng() * 3, 2 + rng() * 1.5, rng() * 3.14, palette[3 + Math.floor(rng() * 2)]);
  }
  // glowing astral veins
  ctx.fillStyle = bloom ? '#ffe6a3' : '#7ff7ff';
  const glow = bloom ? ['#ff8ed8', '#ffe38c', '#8cf7ff'] : ['#7ff7ff', '#5ad8ff', '#a9fbff'];
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = glow[Math.floor(rng() * glow.length)];
    const x = 8 + Math.floor(rng() * 48);
    const y = 8 + Math.floor(rng() * 46);
    ctx.fillRect(x, y, 2, 2);
    if (rng() > 0.45) ctx.fillRect(x + 2, y - 2, 1, 1);
  }
  if (bloom) {
    // blossoms
    for (let i = 0; i < 5; i++) {
      const x = 8 + Math.floor(rng() * 46);
      const y = 8 + Math.floor(rng() * 44);
      ctx.fillStyle = '#ff8fd4';
      ctx.fillRect(x, y, 4, 4);
      ctx.fillRect(x - 2, y + 2, 8, 2);
      ctx.fillRect(x + 1, y + 1, 2, 2);
      ctx.fillStyle = '#fff2c4';
      ctx.fillRect(x + 1, y + 1, 2, 2);
    }
  }
  return canvas;
}

function makePlankTile(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(64, 24);
  const rng = mulberry32(1111);
  const g = ctx.createLinearGradient(0, 0, 0, 24);
  g.addColorStop(0, '#d9ad7c');
  g.addColorStop(0.4, '#b88055');
  g.addColorStop(1, '#86583a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 24);
  // grain
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(84, 50, 31, 0.55)' : 'rgba(246, 208, 163, 0.4)';
    const y = 4 + Math.floor(rng() * 15);
    ctx.fillRect(6 + Math.floor(rng() * 38), y, 8 + Math.floor(rng() * 16), 1 + Math.floor(rng() * 2));
  }
  // plank seams
  ctx.fillStyle = 'rgba(63, 37, 24, 0.7)';
  ctx.fillRect(0, 11, 64, 2);
  ctx.fillRect(0, 0, 64, 2);
  ctx.fillRect(0, 22, 64, 2);
  // astral binding straps
  for (const bx of [7, 51]) {
    ctx.fillStyle = '#1f6f78';
    ctx.fillRect(bx, 0, 7, 24);
    ctx.fillStyle = '#3aa6a5';
    ctx.fillRect(bx + 1, 2, 2, 20);
    ctx.fillStyle = '#ffd47e';
    ctx.fillRect(bx + 2, 5, 3, 3);
    ctx.fillRect(bx + 2, 16, 3, 3);
  }
  ctx.fillStyle = 'rgba(255, 244, 220, 0.55)';
  ctx.fillRect(0, 2, 64, 1);
  return canvas;
}

function makeCampfireSprite(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(64, 64);
  // stones
  const stones = [[12, 52, 12, 8], [24, 55, 14, 7], [40, 54, 13, 8], [51, 51, 9, 7]];
  for (const [x, y, w, h] of stones) {
    ctx.fillStyle = '#3b4655';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#69788a';
    ctx.fillRect(x + 1, y, w - 2, 3);
  }
  // logs
  ctx.save();
  ctx.translate(32, 48);
  ctx.rotate(-0.25);
  ctx.fillStyle = '#5a3826';
  ctx.fillRect(-20, -4, 40, 8);
  ctx.fillStyle = '#8a5a3a';
  ctx.fillRect(-18, -4, 36, 3);
  ctx.restore();
  ctx.save();
  ctx.translate(32, 49);
  ctx.rotate(0.32);
  ctx.fillStyle = '#4a2d20';
  ctx.fillRect(-18, -4, 36, 8);
  ctx.fillStyle = '#7b4f33';
  ctx.fillRect(-16, -4, 32, 2);
  ctx.restore();
  // flames
  const layers: [string, [number, number, number, number][]][] = [
    ['#ff7d26', [[28, 30, 8, 20], [25, 22, 6, 12], [33, 16, 6, 18], [30, 9, 5, 12], [20, 36, 8, 10], [37, 34, 7, 12]]],
    ['#ffb43b', [[29, 34, 6, 13], [31, 24, 5, 12], [27, 19, 4, 8], [33, 12, 4, 9], [24, 38, 5, 6]]],
    ['#ffe58a', [[30, 36, 4, 9], [32, 28, 3, 8], [30, 22, 3, 5]]],
    ['#fff9dc', [[31, 37, 2, 6], [32, 30, 2, 4]]],
  ];
  for (const [color, rects] of layers) {
    ctx.fillStyle = color;
    for (const [x, y, w, h] of rects) ctx.fillRect(x, y, w, h);
  }
  // sparks
  ctx.fillStyle = '#ffd06a';
  ctx.fillRect(21, 13, 2, 2);
  ctx.fillRect(40, 8, 2, 2);
  ctx.fillRect(36, 20, 2, 2);
  ctx.fillStyle = '#fff3c2';
  ctx.fillRect(29, 4, 2, 2);
  return canvas;
}

// ---------- Biome, Zenith, Caverns and Core tile textures ----------

function drawShard(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, light: string, dark: string): void {
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y);
  ctx.lineTo(x + w, y + h * 0.42);
  ctx.lineTo(x + w * 0.78, y + h);
  ctx.lineTo(x + w * 0.18, y + h);
  ctx.lineTo(x, y + h * 0.48);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + 2);
  ctx.lineTo(x + w - 3, y + h * 0.44);
  ctx.lineTo(x + w * 0.5 + 1, y + h * 0.5);
  ctx.closePath();
  ctx.fillStyle = light;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(x + w * 0.44), Math.round(y + h * 0.42), 2, 3);
}

function makeSandTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1212, ['#d9b56e', '#e4c380', '#cba25c', '#eed08e'], 34);
  ctx.strokeStyle = 'rgba(160, 120, 62, 0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const y = 10 + i * 14 + Math.floor(rng() * 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(20, y - 4, 38, y + 1);
    ctx.quadraticCurveTo(52, y + 4, 64, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 240, 196, 0.55)';
  for (let i = 0; i < 9; i++) ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx, 0.75);
  return canvas;
}

function makeSandstoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1313, ['#a9784a', '#b8875a', '#986a40', '#c2946a'], 26);
  for (const y of [14, 30, 46]) {
    ctx.fillStyle = 'rgba(84, 52, 26, 0.5)';
    ctx.fillRect(0, y, 64, 3);
    ctx.fillStyle = 'rgba(236, 200, 150, 0.3)';
    ctx.fillRect(0, y + 3, 64, 2);
  }
  ctx.fillStyle = 'rgba(84, 52, 26, 0.35)';
  ctx.fillRect(22, 0, 2, 14);
  ctx.fillRect(44, 17, 2, 13);
  ctx.fillRect(14, 33, 2, 13);
  ctx.fillRect(50, 49, 2, 15);
  speckle(ctx, rng, ['#c79a6a', '#8a5c36'], 12, 0, 0, 64, 64, 2, 3);
  finishTile(ctx);
  return canvas;
}

function makeObsidianTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1414, ['#221a33', '#2c2244', '#191327', '#3a2c5c'], 18);
  ctx.fillStyle = 'rgba(126, 92, 220, 0.32)';
  ctx.beginPath();
  ctx.moveTo(6, 50);
  ctx.lineTo(22, 10);
  ctx.lineTo(30, 14);
  ctx.lineTo(14, 54);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(120, 232, 255, 0.36)';
  ctx.beginPath();
  ctx.moveTo(38, 52);
  ctx.lineTo(52, 22);
  ctx.lineTo(57, 26);
  ctx.lineTo(44, 56);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.fillRect(23, 14, 2, 10);
  ctx.fillRect(51, 28, 2, 6);
  speckle(ctx, rng, ['#4d3a78', '#120d1f'], 14, 0, 0, 64, 64, 2, 3);
  finishTile(ctx);
  return canvas;
}

// Living Glass: the sand of Scorched Sands after the Glassification. Cool, glossy and full of glints.
function makeGlassTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1717, ['#7fd7e8', '#96e6f2', '#6cc4dc', '#b8f4fb'], 16);
  ctx.fillStyle = 'rgba(240, 253, 255, 0.5)';
  ctx.beginPath();
  ctx.moveTo(5, 44);
  ctx.lineTo(22, 10);
  ctx.lineTo(32, 14);
  ctx.lineTo(16, 50);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 226, 170, 0.4)';
  ctx.beginPath();
  ctx.moveTo(36, 52);
  ctx.lineTo(50, 20);
  ctx.lineTo(58, 26);
  ctx.lineTo(44, 56);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(20, 12, 3, 12);
  ctx.fillRect(48, 27, 2, 8);
  ctx.fillRect(8, 46, 2, 2);
  ctx.strokeStyle = 'rgba(40, 104, 128, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, 20);
  ctx.lineTo(26, 26);
  ctx.lineTo(30, 38);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(40, 12);
  ctx.lineTo(46, 18);
  ctx.stroke();
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 214, 150, 0.85)' : 'rgba(235, 255, 255, 0.85)';
    ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 54), 2, 2);
  }
  finishTile(ctx, 0.8);
  return canvas;
}

// Prismatic Shard: a rainbow crystal cluster that grows only in glassified Scorched Sands.
function makePrismaticShardTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1818, ['#243048', '#2c3a58', '#1d2840', '#38486c'], 14);
  const shards = [
    { x: 26, y: 26, w: 13, h: 34, c: '#9ff4ff' },
    { x: 10, y: 36, w: 9, h: 22, c: '#ffd9f2' },
    { x: 42, y: 38, w: 11, h: 24, c: '#fff0b8' },
    { x: 40, y: 16, w: 8, h: 18, c: '#c8b8ff' },
  ];
  for (const k of shards) {
    const { x, y, w, h, c } = k;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - h / 2);
    ctx.lineTo(x + w, y - 2);
    ctx.lineTo(x + w * 0.82, y + h / 2);
    ctx.lineTo(x + w * 0.25, y + h / 2 + 3);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = '#3a6c9c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - h / 2 + 2);
    ctx.lineTo(x + w - 3, y - 1);
    ctx.lineTo(x + w / 2 + 1, y + 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillRect(x + w * 0.45, y + 4, 2, 5);
  }
  ctx.fillStyle = 'rgba(180, 246, 255, 0.8)';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 56), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeSnowTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1515, ['#e8f1fb', '#f6fbff', '#d6e4f5', '#ffffff'], 36);
  ctx.fillStyle = 'rgba(150, 184, 224, 0.4)';
  ctx.fillRect(0, 52, 64, 10);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (let i = 0; i < 12; i++) ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 44), 2, 2);
  ctx.strokeStyle = 'rgba(160, 196, 236, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(10, 20);
  ctx.lineTo(24, 14);
  ctx.lineTo(34, 22);
  ctx.moveTo(40, 40);
  ctx.lineTo(54, 34);
  ctx.stroke();
  finishTile(ctx, 0.55);
  return canvas;
}

function makeIceTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1616, ['#a9d8ef', '#bfe6f8', '#93c8e6', '#d9f4ff'], 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.moveTo(4, 56);
  ctx.lineTo(26, 6);
  ctx.lineTo(36, 6);
  ctx.lineTo(14, 58);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.moveTo(40, 58);
  ctx.lineTo(56, 20);
  ctx.lineTo(61, 24);
  ctx.lineTo(46, 60);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(238, 252, 255, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 12);
  ctx.lineTo(20, 20);
  ctx.lineTo(18, 32);
  ctx.lineTo(30, 38);
  ctx.stroke();
  ctx.fillStyle = 'rgba(60, 130, 180, 0.45)';
  speckle(ctx, rng, ['#7fb8dc', '#dff6ff'], 10, 0, 0, 64, 64, 2, 3);
  finishTile(ctx, 0.6);
  return canvas;
}

function makeFroststoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1717, ['#55688a', '#617699', '#475a7c', '#7187ac'], 24);
  ctx.fillStyle = 'rgba(190, 226, 250, 0.28)';
  ctx.fillRect(5, 7, 22, 12);
  ctx.fillRect(34, 36, 22, 14);
  ctx.fillStyle = 'rgba(20, 30, 52, 0.35)';
  ctx.fillRect(36, 10, 18, 10);
  speckle(ctx, rng, ['#b8daf4', '#32435f', '#8fb6d6'], 16, 0, 0, 64, 64, 2, 3);
  ctx.strokeStyle = 'rgba(190, 226, 250, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 26);
  ctx.lineTo(26, 34);
  ctx.lineTo(22, 46);
  ctx.stroke();
  finishTile(ctx);
  return canvas;
}

function makeFrostOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1718, ['#55688a', '#617699', '#475a7c'], 14);
  ctx.fillStyle = 'rgba(22, 32, 54, 0.3)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 10, 16, 30, '#8fe4ff', '#d9f8ff', '#2a6a9c');
  drawShard(ctx, 8, 30, 12, 22, '#6fd0f6', '#c4f2ff', '#255e8c');
  drawShard(ctx, 36, 26, 15, 26, '#a4ecff', '#ecfdff', '#2a6a9c');
  drawShard(ctx, 40, 8, 10, 18, '#7ad8fa', '#cff5ff', '#255e8c');
  ctx.fillStyle = 'rgba(200, 244, 255, 0.8)';
  for (let i = 0; i < 6; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeFireOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1818, ['#3a2c33', '#46343a', '#2c2128', '#54404a'], 18);
  ctx.fillStyle = 'rgba(18, 12, 14, 0.35)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 12, 16, 28, '#ff8a3c', '#ffd98a', '#8a3a12');
  drawShard(ctx, 8, 28, 13, 24, '#ff6a2c', '#ffc46a', '#7c2e0e');
  drawShard(ctx, 36, 28, 16, 26, '#ffa64a', '#ffe9a8', '#8a3a12');
  drawShard(ctx, 42, 8, 11, 20, '#ff7e34', '#ffd07a', '#7c2e0e');
  ctx.fillStyle = '#fff2c4';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeMyceliumTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(1919, ['#5c4438', '#6d5142', '#4c382e'], 18);
  const g = ctx.createLinearGradient(0, 0, 0, 16);
  g.addColorStop(0, '#c9a6ff');
  g.addColorStop(0.45, '#7a58c8');
  g.addColorStop(1, '#3d2a72');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 13);
  for (let x = 0; x < 64; x += 4) {
    const h = 2 + Math.floor(rng() * 6);
    ctx.fillStyle = rng() > 0.5 ? '#35245f' : '#4a338a';
    ctx.fillRect(x, 13, 4, h);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = rng() > 0.5 ? '#e6d4ff' : '#9ff2d8';
    ctx.fillRect(3 + Math.floor(rng() * 57), 2 + Math.floor(rng() * 8), 3, 3);
  }
  ctx.fillStyle = 'rgba(190, 160, 255, 0.6)';
  ctx.fillRect(0, 0, 64, 2);
  finishTile(ctx, 0.7);
  return canvas;
}

function makeMireStoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2020, ['#3f5248', '#4a5f53', '#33443b', '#587064'], 22);
  ctx.fillStyle = 'rgba(140, 200, 120, 0.26)';
  ctx.fillRect(5, 8, 20, 10);
  ctx.fillRect(36, 38, 20, 12);
  ctx.fillStyle = 'rgba(14, 24, 20, 0.4)';
  ctx.fillRect(36, 8, 18, 10);
  speckle(ctx, rng, ['#7fbf7a', '#25352c', '#93d68a', '#4f6c5c'], 16, 0, 0, 64, 64, 2, 4);
  ctx.strokeStyle = 'rgba(30, 44, 34, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 16);
  ctx.lineTo(30, 28);
  ctx.lineTo(24, 42);
  ctx.stroke();
  finishTile(ctx);
  return canvas;
}

function makeJungleOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2121, ['#3f5248', '#4a5f53', '#33443b'], 14);
  ctx.fillStyle = 'rgba(12, 22, 16, 0.3)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 12, 16, 30, '#8fe85a', '#e2ffb0', '#2f6a1c');
  drawShard(ctx, 8, 30, 12, 22, '#6cd24a', '#c8ff9a', '#285c16');
  drawShard(ctx, 36, 26, 16, 28, '#a6f46a', '#eeffd0', '#2f6a1c');
  drawShard(ctx, 42, 8, 10, 18, '#7ee052', '#d6ffae', '#285c16');
  ctx.fillStyle = 'rgba(220, 255, 170, 0.8)';
  for (let i = 0; i < 6; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeVoidstoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2222, ['#2b2148', '#352a57', '#21183a', '#44366c'], 22);
  ctx.fillStyle = 'rgba(120, 84, 210, 0.32)';
  ctx.fillRect(6, 8, 20, 10);
  ctx.fillRect(36, 38, 20, 12);
  ctx.fillStyle = 'rgba(8, 4, 18, 0.45)';
  ctx.fillRect(38, 8, 18, 12);
  // glitch dashes
  const cols = ['#ff6ee7', '#7ff7ff', '#b28cff'];
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
    ctx.fillRect(4 + Math.floor(rng() * 44), 6 + Math.floor(rng() * 52), 6 + Math.floor(rng() * 10), 2);
  }
  speckle(ctx, rng, ['#5a4890', '#18102c'], 14, 0, 0, 64, 64, 2, 3);
  finishTile(ctx);
  return canvas;
}

function makeCorruptedCrustTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2323, ['#2b2148', '#352a57', '#21183a'], 16);
  const g = ctx.createLinearGradient(0, 0, 0, 15);
  g.addColorStop(0, '#ff9ef0');
  g.addColorStop(0.4, '#a64ad8');
  g.addColorStop(1, '#4a2280');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 12);
  for (let x = 0; x < 64; x += 4) {
    const h = 2 + Math.floor(rng() * 6);
    ctx.fillStyle = rng() > 0.5 ? '#3c1c68' : '#5a2c96';
    ctx.fillRect(x, 12, 4, h);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = rng() > 0.5 ? '#8ff7ff' : '#ffe6ff';
    ctx.fillRect(4 + Math.floor(rng() * 56), 2 + Math.floor(rng() * 7), 3, 2);
  }
  ctx.fillStyle = '#ffb4f4';
  ctx.fillRect(0, 0, 64, 2);
  finishTile(ctx, 0.7);
  return canvas;
}

function makeCorruptionShardTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2424, ['#2b2148', '#352a57', '#21183a'], 14);
  ctx.fillStyle = 'rgba(8, 4, 18, 0.3)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 10, 16, 30, '#ff6ee7', '#ffd6fb', '#7a1c6a');
  drawShard(ctx, 8, 30, 12, 22, '#e85ad4', '#ffc2f4', '#6e1a5e');
  drawShard(ctx, 36, 26, 16, 28, '#ff8cec', '#fff0fd', '#7a1c6a');
  drawShard(ctx, 42, 8, 10, 18, '#f06ede', '#ffd9f8', '#6e1a5e');
  ctx.fillStyle = 'rgba(160, 246, 255, 0.85)';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeSkyStoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2525, ['#c2cde6', '#d4def2', '#aebbe0', '#e6ecfa'], 24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.ellipse(20, 22, 14, 7, -0.2, 0, Math.PI * 2);
  ctx.ellipse(46, 42, 12, 6, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(126, 146, 196, 0.35)';
  ctx.beginPath();
  ctx.ellipse(44, 16, 12, 5, 0.15, 0, Math.PI * 2);
  ctx.fill();
  speckle(ctx, rng, ['#f4f8ff', '#9aa8d0'], 12, 0, 0, 64, 64, 2, 3);
  finishTile(ctx, 0.7);
  return canvas;
}

function makeSkyGrassTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2626, ['#c2cde6', '#d4def2', '#aebbe0'], 14);
  const g = ctx.createLinearGradient(0, 0, 0, 16);
  g.addColorStop(0, '#d6fbff');
  g.addColorStop(0.45, '#7fe4f2');
  g.addColorStop(1, '#3a9cc4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 12);
  for (let x = 0; x < 64; x += 4) {
    const h = 2 + Math.floor(rng() * 6);
    ctx.fillStyle = rng() > 0.5 ? '#3592ba' : '#55b6da';
    ctx.fillRect(x, 12, 4, h);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(22, 32, 14, 6, -0.2, 0, Math.PI * 2);
  ctx.ellipse(48, 50, 11, 5, 0.2, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rng() > 0.5 ? '#ffffff' : '#ffe9a8';
    ctx.fillRect(4 + Math.floor(rng() * 56), 2 + Math.floor(rng() * 7), 2, 2);
  }
  ctx.fillStyle = '#effdff';
  ctx.fillRect(0, 0, 64, 2);
  finishTile(ctx, 0.7);
  return canvas;
}

function makeStarMetalTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2727, ['#1f2a4a', '#27345a', '#18213c', '#33446e'], 18);
  ctx.fillStyle = 'rgba(8, 12, 26, 0.35)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 12, 15, 26, '#ffd86a', '#fff6cf', '#8a5a12');
  drawShard(ctx, 8, 32, 12, 20, '#ffc44e', '#ffeeb0', '#7a4c0c');
  drawShard(ctx, 36, 28, 16, 26, '#ffe08a', '#fffbe6', '#8a5a12');
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 8; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  ctx.strokeStyle = 'rgba(180, 226, 255, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(28, 22);
  ctx.lineTo(34, 26);
  ctx.lineTo(40, 24);
  ctx.stroke();
  finishTile(ctx);
  return canvas;
}

function makeAbyssalOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2828, ['#1c2a4e', '#24365f', '#15203e', '#2f477a'], 18);
  ctx.fillStyle = 'rgba(6, 10, 24, 0.35)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 12, 16, 28, '#7a7cff', '#d6d8ff', '#2a2c8a');
  drawShard(ctx, 8, 30, 12, 22, '#5a6cf0', '#b8c4ff', '#22247a');
  drawShard(ctx, 36, 28, 15, 26, '#8f9cff', '#e6e9ff', '#2a2c8a');
  drawShard(ctx, 42, 8, 10, 18, '#6a7cf6', '#c8d2ff', '#22247a');
  ctx.fillStyle = 'rgba(140, 240, 255, 0.8)';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

function makeCorestoneTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(2929, ['#2a2028', '#33262e', '#211920', '#3d2c34'], 22);
  ctx.fillStyle = 'rgba(70, 46, 56, 0.4)';
  ctx.fillRect(6, 8, 20, 10);
  ctx.fillRect(36, 38, 20, 12);
  ctx.strokeStyle = 'rgba(255, 110, 56, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 26);
  ctx.lineTo(22, 32);
  ctx.lineTo(28, 44);
  ctx.lineTo(42, 48);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(42, 14);
  ctx.lineTo(52, 22);
  ctx.lineTo(58, 20);
  ctx.stroke();
  ctx.fillStyle = '#ffb24a';
  ctx.fillRect(22, 32, 2, 2);
  ctx.fillRect(52, 22, 2, 2);
  speckle(ctx, rng, ['#4a323c', '#1a1218'], 12, 0, 0, 64, 64, 2, 3);
  finishTile(ctx);
  return canvas;
}

function makeIgnisOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3030, ['#2a2028', '#33262e', '#211920'], 14);
  ctx.fillStyle = 'rgba(12, 8, 10, 0.35)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 10, 16, 30, '#ffb238', '#fff4b8', '#8a3608');
  drawShard(ctx, 8, 30, 13, 22, '#ff7a2c', '#ffd67a', '#7c2808');
  drawShard(ctx, 36, 26, 16, 28, '#ffd24e', '#fffbe0', '#8a3608');
  drawShard(ctx, 42, 8, 10, 18, '#ff962e', '#ffe6a0', '#7c2808');
  ctx.fillStyle = '#fff6c8';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

// The Shattering: Void-Iron veins, purple metal shot through with black glass.
function makeVoidIronTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3231, ['#1c1630', '#241c3c', '#150f26', '#2e2348'], 16);
  ctx.fillStyle = 'rgba(6, 4, 14, 0.4)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 18, 10, 16, 30, '#9a4cff', '#e0c8ff', '#3a1470');
  drawShard(ctx, 8, 30, 12, 22, '#7a2ce0', '#c8a8ff', '#2e0c58');
  drawShard(ctx, 36, 26, 16, 28, '#b06aff', '#f2e6ff', '#3a1470');
  drawShard(ctx, 42, 8, 10, 18, '#8a3cf0', '#d8c0ff', '#2e0c58');
  ctx.fillStyle = '#ffe6ff';
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  finishTile(ctx);
  return canvas;
}

// The Shattering: Star-Metal veins, white-gold metal that burns in the dark.
function makeStarMetalOreTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3332, ['#221a2c', '#2c2238', '#191322', '#382c48'], 16);
  ctx.fillStyle = 'rgba(10, 6, 16, 0.38)';
  ctx.fillRect(0, 0, 64, 64);
  drawShard(ctx, 20, 10, 16, 30, '#ffe9a8', '#ffffff', '#9a6a10');
  drawShard(ctx, 8, 30, 13, 22, '#ffe08a', '#fffbe6', '#8a5c08');
  drawShard(ctx, 36, 26, 16, 28, '#ffd36b', '#fff6d0', '#9a6a10');
  drawShard(ctx, 42, 8, 10, 18, '#ffe9a8', '#ffffff', '#8a5c08');
  ctx.fillStyle = 'rgba(255, 246, 210, 0.95)';
  for (let i = 0; i < 8; i++) ctx.fillRect(4 + Math.floor(rng() * 54), 4 + Math.floor(rng() * 54), 2, 2);
  ctx.strokeStyle = 'rgba(200, 150, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(26, 34);
  ctx.lineTo(33, 38);
  ctx.lineTo(40, 35);
  ctx.stroke();
  finishTile(ctx);
  return canvas;
}

function makeDemonBrickTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3131, ['#3a1820', '#1e0c12'], 4);
  ctx.fillStyle = '#4a1f29';
  const rows = [0, 16, 32, 48];
  rows.forEach((y, r) => {
    const off = r % 2 === 0 ? 0 : 16;
    for (let x = -16; x < 64; x += 32) {
      ctx.fillStyle = '#431c26';
      ctx.fillRect(x + off + 2, y + 2, 28, 12);
      ctx.fillStyle = 'rgba(120, 56, 66, 0.55)';
      ctx.fillRect(x + off + 2, y + 2, 28, 3);
    }
  });
  ctx.fillStyle = 'rgba(255, 120, 60, 0.55)';
  ctx.fillRect(0, 15, 64, 2);
  ctx.fillRect(0, 47, 64, 2);
  ctx.fillStyle = '#ffb24a';
  ctx.fillRect(14, 31, 3, 3);
  ctx.fillRect(46, 15, 3, 3);
  speckle(ctx, rng, ['#2a1018', '#5a2a36'], 10, 0, 0, 64, 64, 2, 3);
  finishTile(ctx);
  return canvas;
}

function makeMagmaTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3232, ['#ff7a22', '#ffb23e', '#ffd86a'], 10);
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(rng() * 56);
    const y = Math.floor(rng() * 56);
    const r = 6 + Math.floor(rng() * 9);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 246, 190, 0.95)');
    g.addColorStop(0.5, 'rgba(255, 170, 54, 0.7)');
    g.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = 'rgba(90, 26, 10, 0.55)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(8 + Math.floor(rng() * 48), 8 + Math.floor(rng() * 48), 8 + rng() * 6, 3 + rng() * 3, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function makeWaterTile(): HTMLCanvasElement {
  const { canvas, ctx, rng } = tileBase(3333, ['#1c5680', '#246694', '#184a70'], 14);
  ctx.strokeStyle = 'rgba(150, 230, 255, 0.5)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const y = 10 + i * 14;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(16, y - 5, 32, y);
    ctx.quadraticCurveTo(48, y + 5, 64, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(190, 244, 255, 0.55)';
  for (let i = 0; i < 10; i++) ctx.fillRect(4 + Math.floor(rng() * 56), 4 + Math.floor(rng() * 54), 3, 2);
  return canvas;
}

// Cavern vines: green strands that hang from a cave ceiling. The canvas is transparent between the strands.
function makeVineTile(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(64, 64);
  const rng = mulberry32(7171);
  const strands = 4;
  for (let s = 0; s < strands; s++) {
    const x0 = 6 + s * 16 + Math.floor(rng() * 8);
    ctx.strokeStyle = s % 2 === 0 ? '#3f9c4a' : '#57b95c';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, -2);
    ctx.bezierCurveTo(x0 - 7, 18, x0 + 8, 34, x0 - 4, 66);
    ctx.stroke();
    // leaves
    for (let l = 0; l < 4; l++) {
      const ly = 8 + l * 15 + Math.floor(rng() * 5);
      const lx = x0 + (l % 2 === 0 ? -5 : 4);
      ctx.fillStyle = rng() > 0.5 ? '#7fe07a' : '#4cae52';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 5, 3, (rng() - 0.5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // a few hanging tips
  ctx.fillStyle = '#6ed070';
  for (let i = 0; i < 6; i++) ctx.fillRect(6 + Math.floor(rng() * 52), 50 + Math.floor(rng() * 12), 3, 4);
  return canvas;
}

// Rope: brown braided strands on a transparent canvas, so it reads as a line you can climb.
function makeRopeTile(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.lineCap = 'round';
  const strands: [number, string][] = [[24, '#c39a63'], [40, '#d9b98a']];
  for (const [x, color] of strands) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(x, -4);
    ctx.bezierCurveTo(x - 6, 20, x + 6, 40, x - 3, 68);
    ctx.stroke();
  }
  // twist marks
  ctx.strokeStyle = 'rgba(120, 88, 52, 0.7)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 6; i++) {
    const y = 2 + i * 11;
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(32, y + 5);
    ctx.lineTo(46, y);
    ctx.stroke();
  }
  // a knot at the top end, where the rope is tied off
  ctx.fillStyle = '#a67c4c';
  ctx.beginPath();
  ctx.ellipse(32, 4, 13, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

export interface TileTextureSet {
  tiles: Partial<Record<Tile, THREE.CanvasTexture>>;
  campfire: THREE.CanvasTexture;
}

const tileSets: Partial<Record<'normal' | 'bloom', TileTextureSet>> = {};

function toTex(canvas: HTMLCanvasElement, nearest = true): THREE.CanvasTexture {
  return texFromCanvas(canvas, { nearest, mipmaps: nearest });
}

export function getTileTextureSet(bloom: boolean): TileTextureSet {
  const key = bloom ? 'bloom' : 'normal';
  if (tileSets[key]) return tileSets[key]!;
  const set: TileTextureSet = {
    tiles: {
      [Tile.Dirt]: toTex(makeDirtCanvas()),
      [Tile.Grass]: toTex(makeGrassTile(bloom)),
      [Tile.Stone]: toTex(makeStoneTile()),
      [Tile.Deepstone]: toTex(makeDeepstoneTile()),
      [Tile.CopperOre]: toTex(makeCopperOreTile()),
      [Tile.IronOre]: toTex(makeIronOreTile()),
      [Tile.AstralOre]: toTex(makeAstralOreTile()),
      [Tile.GearOre]: toTex(makeGearOreTile()),
      [Tile.Log]: toTex(makeLogTile()),
      [Tile.Leaves]: toTex(makeLeavesTile(bloom)),
      [Tile.Plank]: toTex(makePlankTile()),
      [Tile.Sand]: toTex(makeSandTile()),
      [Tile.Sandstone]: toTex(makeSandstoneTile()),
      [Tile.Obsidian]: toTex(makeObsidianTile()),
      [Tile.FireOre]: toTex(makeFireOreTile()),
      [Tile.Snow]: toTex(makeSnowTile()),
      [Tile.Ice]: toTex(makeIceTile()),
      [Tile.Froststone]: toTex(makeFroststoneTile()),
      [Tile.FrostOre]: toTex(makeFrostOreTile()),
      [Tile.Mycelium]: toTex(makeMyceliumTile()),
      [Tile.MireStone]: toTex(makeMireStoneTile()),
      [Tile.JungleOre]: toTex(makeJungleOreTile()),
      [Tile.Voidstone]: toTex(makeVoidstoneTile()),
      [Tile.CorruptedCrust]: toTex(makeCorruptedCrustTile()),
      [Tile.CorruptionShard]: toTex(makeCorruptionShardTile()),
      [Tile.SkyGrass]: toTex(makeSkyGrassTile()),
      [Tile.SkyStone]: toTex(makeSkyStoneTile()),
      [Tile.StarMetal]: toTex(makeStarMetalTile()),
      [Tile.AbyssalOre]: toTex(makeAbyssalOreTile()),
      [Tile.Corestone]: toTex(makeCorestoneTile()),
      [Tile.IgnisOre]: toTex(makeIgnisOreTile()),
      [Tile.DemonBrick]: toTex(makeDemonBrickTile()),
      [Tile.Magma]: toTex(makeMagmaTile()),
      [Tile.Water]: toTex(makeWaterTile()),
      [Tile.Glass]: toTex(makeGlassTile()),
      [Tile.PrismaticShard]: toTex(makePrismaticShardTile()),
      [Tile.Vine]: toTex(makeVineTile()),
      [Tile.Rope]: toTex(makeRopeTile()),
      [Tile.VoidIron]: toTex(makeVoidIronTile()),
      [Tile.StarMetalOre]: toTex(makeStarMetalOreTile()),
    },
    campfire: toTex(makeCampfireSprite()),
  };
  tileSets[key] = set;
  return set;
}

function makeDirtCanvas(): HTMLCanvasElement {
  const base = tileBase(102, ['#6b4838'], 0);
  drawDirtBase(base.ctx, base.rng);
  finishTile(base.ctx);
  return base.canvas;
}

// ---------- Effect textures ----------

let glowTex: THREE.CanvasTexture | null = null;
export function getGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTex = texFromCanvas(canvas, { mipmaps: false });
  return glowTex;
}

let starTex: THREE.CanvasTexture | null = null;
export function getStarTexture(): THREE.CanvasTexture {
  if (starTex) return starTex;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // four-point star
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  const cx = 64, cy = 64;
  const outer = 60, inner = 8;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  starTex = texFromCanvas(canvas, { mipmaps: false });
  return starTex;
}

// Five crack stages drawn on the block under the pickaxe. Stage 0 is a small chip, stage 4 is nearly broken.
let crackTexs: THREE.CanvasTexture[] | null = null;
export function getCrackTextures(): THREE.CanvasTexture[] {
  if (crackTexs) return crackTexs;
  const rng = mulberry32(9127);
  const out: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 5; stage++) {
    const { canvas, ctx } = makeCanvas(64, 64);
    ctx.clearRect(0, 0, 64, 64);
    ctx.strokeStyle = `rgba(10,7,12,${0.75 + stage * 0.05})`;
    ctx.lineCap = 'round';
    const arms = 4 + stage * 2;
    for (let a = 0; a < arms; a++) {
      const ang = (a / arms) * Math.PI * 2 + rng() * 0.7;
      let x = 32 + (rng() - 0.5) * 5;
      let y = 32 + (rng() - 0.5) * 5;
      let dir = ang;
      const len = 9 + stage * 5 + rng() * 4;
      const steps = 3 + stage;
      ctx.lineWidth = 1.8 + stage * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < steps; s++) {
        dir += (rng() - 0.5) * 0.7;
        const d = len / steps;
        x += Math.cos(dir) * d;
        y += Math.sin(dir) * d;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      // A short twig off the middle of the arm makes the break look less like a spider.
      if (stage > 0) {
        ctx.lineWidth = 1.2 + stage * 0.4;
        const bx = 32 + Math.cos(ang) * len * 0.55;
        const by = 32 + Math.sin(ang) * len * 0.55;
        const tw = ang + (rng() < 0.5 ? 0.9 : -0.9);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(tw) * (3 + stage * 1.5), by + Math.sin(tw) * (3 + stage * 1.5));
        ctx.stroke();
      }
    }
    out.push(texFromCanvas(canvas, { nearest: true }));
  }
  crackTexs = out;
  return out;
}

let softTex: THREE.CanvasTexture | null = null;
export function getSoftTexture(): THREE.CanvasTexture {
  if (softTex) return softTex;
  const { canvas, ctx } = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  softTex = texFromCanvas(canvas, { mipmaps: false });
  return softTex;
}

let ringTex: THREE.CanvasTexture | null = null;
export function getRingTexture(): THREE.CanvasTexture {
  if (ringTex) return ringTex;
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 14;
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(128, 128, 104, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.stroke();
  ringTex = texFromCanvas(canvas, { mipmaps: false });
  return ringTex;
}

// Soft dark orb with a magenta rim for the Astral Scar gravity well.
let wellTex: THREE.CanvasTexture | null = null;
export function getWellTexture(): THREE.CanvasTexture {
  if (wellTex) return wellTex;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 3, 64, 64, 64);
  g.addColorStop(0, 'rgba(5, 2, 14, 1)');
  g.addColorStop(0.36, 'rgba(16, 6, 40, 0.98)');
  g.addColorStop(0.5, 'rgba(74, 26, 128, 0.88)');
  g.addColorStop(0.62, 'rgba(255, 120, 232, 0.62)');
  g.addColorStop(0.8, 'rgba(255, 150, 240, 0.2)');
  g.addColorStop(1, 'rgba(255, 150, 240, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  wellTex = texFromCanvas(canvas, { mipmaps: false });
  return wellTex;
}

let crackTex: THREE.CanvasTexture | null = null;
export function getCrackTexture(): THREE.CanvasTexture {
  if (crackTex) return crackTex;
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.strokeStyle = 'rgba(7, 10, 18, 0.92)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  const branches: [number, number][][] = [
    [[32, 30], [24, 20], [18, 15], [12, 6]],
    [[32, 30], [40, 22], [50, 18], [58, 8]],
    [[32, 30], [38, 38], [46, 46], [54, 58]],
    [[32, 30], [24, 42], [20, 52], [10, 59]],
    [[32, 30], [30, 44], [32, 58]],
    [[24, 20], [14, 26], [4, 24]],
    [[40, 22], [52, 30], [61, 34]],
    [[38, 38], [30, 48]],
  ];
  for (const line of branches) {
    ctx.beginPath();
    line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  for (const line of branches.slice(0, 5)) {
    ctx.beginPath();
    line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x - 1, y - 1) : ctx.lineTo(x - 1, y - 1)));
    ctx.stroke();
  }
  crackTex = texFromCanvas(canvas, { mipmaps: false });
  return crackTex;
}

let shadowTex: THREE.CanvasTexture | null = null;
export function getShadowTexture(): THREE.CanvasTexture {
  if (shadowTex) return shadowTex;
  const { canvas, ctx } = makeCanvas(64, 24);
  const g = ctx.createRadialGradient(32, 12, 2, 32, 12, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(32, 12);
  ctx.scale(1, 0.375);
  ctx.translate(-32, -32);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.restore();
  // Redraw as ellipse-friendly radial gradient.
  ctx.clearRect(0, 0, 64, 24);
  ctx.save();
  ctx.translate(32, 12);
  ctx.scale(1, 0.375);
  const g2 = ctx.createRadialGradient(0, 0, 2, 0, 0, 31);
  g2.addColorStop(0, 'rgba(0,0,0,0.8)');
  g2.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(0, 0, 31, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  shadowTex = texFromCanvas(canvas, { mipmaps: false });
  return shadowTex;
}

let capeTex: THREE.CanvasTexture | null = null;
export function getCapeTexture(): THREE.CanvasTexture {
  if (capeTex) return capeTex;
  const { canvas, ctx } = makeCanvas(36, 52);
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.moveTo(6, 2); ctx.lineTo(30, 2); ctx.lineTo(32, 40); ctx.lineTo(28, 48);
  ctx.lineTo(23, 42); ctx.lineTo(18, 49); ctx.lineTo(13, 42); ctx.lineTo(8, 48);
  ctx.lineTo(4, 40); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, 52);
  g.addColorStop(0, '#1e7a84'); g.addColorStop(0.55, '#135763'); g.addColorStop(1, '#0b3244');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#e8b45c';
  ctx.lineWidth = 2;
  ctx.stroke();
  // rune diamond
  ctx.fillStyle = '#7ff7ef';
  ctx.beginPath();
  ctx.moveTo(18, 16); ctx.lineTo(23, 23); ctx.lineTo(18, 30); ctx.lineTo(13, 23);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0f4c58';
  ctx.fillRect(17, 20, 2, 2);
  ctx.fillRect(17, 24, 2, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(8, 4, 3, 34);
  capeTex = texFromCanvas(canvas, { nearest: true, mipmaps: false });
  return capeTex;
}

// ---------- Background art ----------

export interface BackgroundTextures {
  sky: THREE.CanvasTexture;
  planet: THREE.CanvasTexture;
  mountains: THREE.CanvasTexture;
  forest: THREE.CanvasTexture;
  mist: THREE.CanvasTexture;
}

let backgroundTextures: BackgroundTextures | null = null;

export function getBackgroundTextures(): BackgroundTextures {
  if (backgroundTextures) return backgroundTextures;
  backgroundTextures = {
    sky: texFromCanvas(makeSky(), { mipmaps: false }),
    planet: texFromCanvas(makePlanet(), { mipmaps: false }),
    mountains: texFromCanvas(makeMountains(), { mipmaps: false }),
    forest: texFromCanvas(makeForest(), { mipmaps: false }),
    mist: texFromCanvas(makeMist(), { mipmaps: false }),
  };
  return backgroundTextures;
}

function makeSky(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(1024, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#02040b');
  g.addColorStop(0.24, '#050d1c');
  g.addColorStop(0.4, '#081c32');
  g.addColorStop(0.5, '#0d3048');
  g.addColorStop(0.57, '#17495a');
  g.addColorStop(0.63, '#173c50');
  g.addColorStop(0.75, '#0b1d30');
  g.addColorStop(1.0, '#050b14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // soft horizon glow
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const horizon = ctx.createRadialGradient(620, 310, 10, 620, 310, 430);
  horizon.addColorStop(0, 'rgba(63, 205, 196, 0.34)');
  horizon.addColorStop(0.35, 'rgba(46, 118, 196, 0.2)');
  horizon.addColorStop(0.7, 'rgba(91, 53, 160, 0.08)');
  horizon.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 60, 1024, 452);

  const nebulaColors = [
    'rgba(38, 128, 170, 0.22)', 'rgba(70, 72, 190, 0.2)', 'rgba(144, 65, 190, 0.14)',
    'rgba(36, 184, 168, 0.18)', 'rgba(196, 72, 166, 0.12)',
  ];
  const rng = mulberry32(4242);
  // diagonal nebula band
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const x = 80 + t * 900 + (rng() - 0.5) * 220;
    const y = 350 - t * 210 + (rng() - 0.5) * 110;
    const r = 70 + rng() * 130;
    const col = nebulaColors[Math.floor(rng() * nebulaColors.length)];
    const blob = ctx.createRadialGradient(x, y, 0, x, y, r);
    blob.addColorStop(0, col);
    blob.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = blob;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // horizon cloud streaks
  for (let i = 0; i < 18; i++) {
    const x = rng() * 1024;
    const y = 270 + rng() * 80;
    const rx = 120 + rng() * 180;
    const ry = 10 + rng() * 18;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(86, 184, 205, 0.08)' : 'rgba(126, 102, 206, 0.08)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // stars
  const starRng = mulberry32(1717);
  for (let i = 0; i < 520; i++) {
    const x = Math.floor(starRng() * 1024);
    const y = Math.floor(starRng() * 390);
    const size = starRng() > 0.93 ? 3 : starRng() > 0.72 ? 2 : 1;
    const tintRoll = starRng();
    const col = tintRoll > 0.85 ? '#ffe6b8' : tintRoll > 0.6 ? '#b6f4ff' : '#ffffff';
    ctx.globalAlpha = 0.25 + starRng() * 0.75;
    ctx.fillStyle = col;
    ctx.fillRect(x, y, size, size);
    if (size === 3) {
      ctx.globalAlpha *= 0.35;
      ctx.fillRect(x - 3, y + 1, 9, 1);
      ctx.fillRect(x + 1, y - 3, 1, 9);
    }
  }
  ctx.globalAlpha = 1;

  // vignette at top corners
  const topShade = ctx.createLinearGradient(0, 0, 0, 140);
  topShade.addColorStop(0, 'rgba(1,3,8,0.5)');
  topShade.addColorStop(1, 'rgba(1,3,8,0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, 1024, 140);
  return canvas;
}

function makePlanet(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(512, 512);
  const cx = 256, cy = 250, R = 148;
  // outer glow
  const glow = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, 252);
  glow.addColorStop(0, 'rgba(112, 236, 240, 0.3)');
  glow.addColorStop(0.5, 'rgba(80, 180, 230, 0.13)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  // ring behind
  const drawRing = () => {
    const radii = [186, 198, 209, 221, 233, 243];
    const cols = ['rgba(255,224,170,0.55)', 'rgba(124,240,230,0.45)', 'rgba(255,224,170,0.5)', 'rgba(160,170,255,0.3)', 'rgba(255,224,170,0.32)', 'rgba(124,240,230,0.2)'];
    const widths = [7, 4, 9, 3, 5, 2];
    radii.forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = cols[i];
      ctx.lineWidth = widths[i];
      ctx.stroke();
    });
  };
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.3);
  ctx.scale(1, 0.3);
  drawRing();
  ctx.restore();

  // planet body
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  const body = ctx.createRadialGradient(cx - 58, cy - 66, 8, cx, cy, R + 20);
  body.addColorStop(0, '#d4fff5');
  body.addColorStop(0.22, '#83e7e0');
  body.addColorStop(0.5, '#2e98b8');
  body.addColorStop(0.78, '#164f78');
  body.addColorStop(1, '#0a2544');
  ctx.fillStyle = body;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // cloud bands
  for (let i = 0; i < 9; i++) {
    const y = cy - R + 22 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx - 16 + (i % 3) * 16, y, R * 1.15, 11 + (i % 2) * 5, -0.22, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.085)' : 'rgba(6, 28, 62, 0.18)';
    ctx.fill();
  }
  // ring shadow across planet
  ctx.save();
  ctx.translate(cx, cy + 2);
  ctx.rotate(-0.3);
  ctx.scale(1, 0.3);
  ctx.beginPath();
  ctx.arc(0, 0, 214, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(6, 24, 48, 0.32)';
  ctx.lineWidth = 26;
  ctx.stroke();
  ctx.restore();
  // craters
  const craters: [number, number, number][] = [[-56, 36, 15], [-22, 76, 9], [34, 20, 11], [62, 70, 7], [-76, -10, 8], [20, -46, 6]];
  for (const [dx, dy, r] of craters) {
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 54, 86, 0.25)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + dx - 2, cy + dy - 2, r * 0.82, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(210, 255, 248, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // terminator
  const shade = ctx.createRadialGradient(cx - 46, cy - 60, R * 0.4, cx + 30, cy + 30, R * 1.12);
  shade.addColorStop(0, 'rgba(2, 8, 22, 0)');
  shade.addColorStop(0.72, 'rgba(2, 8, 22, 0.25)');
  shade.addColorStop(1, 'rgba(2, 8, 22, 0.78)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.restore();
  // rim light
  ctx.beginPath();
  ctx.arc(cx, cy, R - 1.5, Math.PI * 0.92, Math.PI * 1.68);
  ctx.strokeStyle = 'rgba(220, 255, 248, 0.65)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // ring in front (lower half in rotated space)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.3);
  ctx.scale(1, 0.3);
  ctx.beginPath();
  ctx.rect(-280, 22, 560, 300);
  ctx.clip();
  drawRing();
  ctx.restore();

  // tiny shards orbiting
  const rng = mulberry32(88);
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const d = 200 + rng() * 48;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.3 - 14;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 228, 170, 0.8)' : 'rgba(148, 246, 240, 0.7)';
    ctx.fillRect(x, y, 2 + (i % 2), 2 + (i % 2));
  }
  return canvas;
}

function ridgePath(
  ctx: Ctx, w: number, h: number, baseY: number, amp: number, freq: number, seed: number, offset = 0,
): void {
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) {
    const n = fbm2((x + offset) * freq, seed * 0.37, seed, 4);
    const spike = Math.pow(Math.abs(Math.sin((x + offset) * freq * 3.7 + seed)), 1.8);
    const y = baseY - (n * 0.75 + spike * 0.25) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
}

function makeMountains(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(2048, 512);
  const ridges: { baseY: number; amp: number; freq: number; seed: number; top: string; bottom: string; rim: string }[] = [
    { baseY: 205, amp: 165, freq: 1.2, seed: 12, top: '#1b3b55', bottom: '#0f2238', rim: 'rgba(96, 190, 198, 0.35)' },
    { baseY: 265, amp: 170, freq: 1.8, seed: 29, top: '#132d44', bottom: '#0b1a2c', rim: 'rgba(70, 160, 180, 0.28)' },
    { baseY: 335, amp: 170, freq: 2.6, seed: 47, top: '#0c2032', bottom: '#07131f', rim: 'rgba(50, 130, 150, 0.25)' },
  ];
  const rng = mulberry32(2323);
  for (const r of ridges) {
    // main ridge plus a second offset ridge for depth
    ridgePath(ctx, 2048, 512, r.baseY + 10, r.amp * 0.82, r.freq, r.seed + 7, 380);
    const gBack = ctx.createLinearGradient(0, r.baseY - r.amp, 0, 512);
    gBack.addColorStop(0, r.top);
    gBack.addColorStop(1, r.bottom);
    ctx.fillStyle = gBack;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    ridgePath(ctx, 2048, 512, r.baseY, r.amp, r.freq, r.seed, 0);
    const g = ctx.createLinearGradient(0, r.baseY - r.amp, 0, 512);
    g.addColorStop(0, r.top);
    g.addColorStop(1, r.bottom);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = r.rim;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  // floating broken arches / islands silhouettes
  ctx.fillStyle = '#0b1c2c';
  const islands: [number, number, number][] = [[360, 74, 70], [990, 110, 46], [1580, 64, 84]];
  for (const [x, y, w] of islands) {
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x, y - 22, x + w, y);
    ctx.lineTo(x + w * 0.5, y + 22);
    ctx.lineTo(x + w * 0.1, y + 46);
    ctx.lineTo(x - w * 0.3, y + 18);
    ctx.closePath();
    ctx.fill();
    // ancient pillars on top
    ctx.fillRect(x - w * 0.4, y - 34, 8, 36);
    ctx.fillRect(x - w * 0.1, y - 46, 10, 48);
    ctx.fillRect(x + w * 0.25, y - 26, 7, 28);
  }
  // mist and tiny lights
  const mist = ctx.createLinearGradient(0, 260, 0, 512);
  mist.addColorStop(0, 'rgba(12, 34, 52, 0)');
  mist.addColorStop(0.6, 'rgba(14, 42, 60, 0.55)');
  mist.addColorStop(1, 'rgba(7, 19, 31, 1)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 260, 2048, 252);
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(rng() * 2048);
    const y = 180 + Math.floor(rng() * 150);
    ctx.fillStyle = rng() > 0.7 ? 'rgba(255, 213, 140, 0.8)' : 'rgba(111, 235, 240, 0.65)';
    ctx.fillRect(x, y, 2, 2);
  }
  return canvas;
}

function makeForest(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(2048, 512);
  const rng = mulberry32(5151);
  // ground haze at the bottom
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, 'rgba(8, 22, 34, 0)');
  g.addColorStop(0.55, 'rgba(8, 22, 34, 0.9)');
  g.addColorStop(1, '#07141f');
  // distant tree wall
  ctx.fillStyle = '#0b1e2d';
  for (let x = 0; x < 2048; x += 26) {
    const h = 90 + rng() * 95;
    ctx.beginPath();
    ctx.ellipse(x + 12, 256 - h, 34 + rng() * 22, 48 + rng() * 26, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // big ancient trees
  const trees: { x: number; trunkW: number; topY: number; canopyR: number }[] = [];
  for (let i = 0; i < 11; i++) {
    trees.push({
      x: 60 + i * 190 + (rng() - 0.5) * 70,
      trunkW: 26 + rng() * 24,
      topY: 28 + rng() * 44,
      canopyR: 90 + rng() * 46,
    });
  }
  for (const t of trees) {
    ctx.fillStyle = '#081824';
    // trunk with roots
    ctx.beginPath();
    ctx.moveTo(t.x - t.trunkW * 0.45, 440);
    ctx.quadraticCurveTo(t.x - t.trunkW * 0.3, 250, t.x - t.trunkW * 0.34, t.topY + 100);
    ctx.lineTo(t.x + t.trunkW * 0.34, t.topY + 100);
    ctx.quadraticCurveTo(t.x + t.trunkW * 0.3, 250, t.x + t.trunkW * 0.55, 440);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(t.x - t.trunkW * 0.35, 380);
    ctx.lineTo(t.x - t.trunkW * 1.7, 440);
    ctx.lineTo(t.x - t.trunkW * 0.2, 440);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(t.x + t.trunkW * 0.35, 380);
    ctx.lineTo(t.x + t.trunkW * 1.6, 440);
    ctx.lineTo(t.x + t.trunkW * 0.2, 440);
    ctx.closePath();
    ctx.fill();
    // branches
    ctx.strokeStyle = '#081824';
    ctx.lineWidth = t.trunkW * 0.35;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(t.x, t.topY + 190);
    ctx.quadraticCurveTo(t.x - 60, t.topY + 130, t.x - t.canopyR * 0.8, t.topY + 100);
    ctx.moveTo(t.x, t.topY + 150);
    ctx.quadraticCurveTo(t.x + 50, t.topY + 100, t.x + t.canopyR * 0.75, t.topY + 80);
    ctx.stroke();
    // canopy
    const blobs: [number, number, number, number][] = [];
    for (let b = 0; b < 12; b++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * t.canopyR * 1.1;
      blobs.push([t.x + Math.cos(a) * d, t.topY + 70 + Math.sin(a) * d * 0.55, 50 + rng() * 45, 34 + rng() * 28]);
    }
    blobs.push([t.x, t.topY + 70, t.canopyR * 1.15, 68]);
    for (const [bx, by, brx, bry] of blobs) {
      ctx.beginPath();
      ctx.ellipse(bx, by, brx, bry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#07161f';
      ctx.fill();
    }
    // rim highlights on canopy
    for (let b = 0; b < 5; b++) {
      const bx = t.x - t.canopyR * 0.5 + rng() * t.canopyR;
      const by = t.topY + 20 + rng() * 45;
      ctx.beginPath();
      ctx.ellipse(bx, by, 30 + rng() * 24, 10 + rng() * 8, -0.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(39, 116, 124, 0.3)';
      ctx.fill();
    }
    // glowing astral veins on trunk
    ctx.strokeStyle = 'rgba(94, 236, 232, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(t.x - 3, 420);
    ctx.lineTo(t.x + 5, 380);
    ctx.lineTo(t.x - 4, 340);
    ctx.lineTo(t.x + 3, 300);
    ctx.stroke();
    for (let b = 0; b < 5; b++) {
      const bx = t.x + (rng() - 0.5) * t.canopyR * 1.6;
      const by = t.topY + 30 + rng() * 90;
      ctx.fillStyle = rng() > 0.55 ? 'rgba(255, 220, 140, 0.7)' : 'rgba(120, 244, 246, 0.7)';
      ctx.fillRect(bx, by, 2, 2);
    }
  }
  // floating fireflies / spores
  for (let i = 0; i < 60; i++) {
    const x = rng() * 2048, y = 100 + rng() * 250;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(111, 240, 238, 0.75)' : 'rgba(255, 214, 138, 0.7)';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 250, 2048, 262);
  return canvas;
}

function makeMist(): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(1024, 256);
  const rng = mulberry32(6767);
  for (let i = 0; i < 26; i++) {
    const x = rng() * 1024;
    const y = 90 + rng() * 110;
    const rx = 120 + rng() * 190;
    const ry = 16 + rng() * 30;
    const col = rng() > 0.6 ? 'rgba(94, 224, 224, 0.11)' : rng() > 0.4 ? 'rgba(141, 122, 236, 0.09)' : 'rgba(220, 244, 255, 0.07)';
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rx);
    grad.addColorStop(0, col);
    grad.addColorStop(0.6, col.replace(/0\.\d+\)/, '0.04)'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.translate(-x, -y);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return canvas;
}

// ---------- Text sprites ----------

const labelCache = new Map<string, THREE.CanvasTexture>();

export function createLabelTexture(text: string, sub = '', accent = '#6ff4e4'): THREE.CanvasTexture {
  const key = `${text}|${sub}|${accent}`;
  const cached = labelCache.get(key);
  if (cached) return cached;
  const { canvas, ctx } = makeCanvas(8, 8);
  const mainFont = '700 30px Outfit, Segoe UI, sans-serif';
  const subFont = '600 19px Outfit, Segoe UI, sans-serif';
  ctx.font = mainFont;
  const wMain = ctx.measureText(text).width;
  ctx.font = subFont;
  const wSub = sub ? ctx.measureText(sub).width : 0;
  const padX = 24;
  const width = Math.ceil(Math.max(wMain, wSub) + padX * 2);
  const height = sub ? 78 : 50;
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.clearRect(0, 0, width, height);
  const r = 14;
  c.beginPath();
  c.moveTo(r + 2, 2);
  c.lineTo(width - r - 2, 2);
  c.quadraticCurveTo(width - 2, 2, width - 2, r + 2);
  c.lineTo(width - 2, height - r - 2);
  c.quadraticCurveTo(width - 2, height - 2, width - r - 2, height - 2);
  c.lineTo(r + 2, height - 2);
  c.quadraticCurveTo(2, height - 2, 2, height - r - 2);
  c.lineTo(2, r + 2);
  c.quadraticCurveTo(2, 2, r + 2, 2);
  c.closePath();
  c.fillStyle = 'rgba(5, 11, 20, 0.82)';
  c.fill();
  c.strokeStyle = accent + '66';
  c.lineWidth = 2;
  c.stroke();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = mainFont;
  c.fillStyle = '#eef9f8';
  c.fillText(text, width / 2, sub ? 28 : 26);
  if (sub) {
    c.font = subFont;
    c.fillStyle = accent;
    c.fillText(sub, width / 2, 56);
  }
  const tex = texFromCanvas(canvas, { mipmaps: false });
  labelCache.set(key, tex);
  return tex;
}

export function makeTextSprite(text: string, sub = '', accent = '#6ff4e4', heightWorld = 0.5): THREE.Sprite {
  const tex = createLabelTexture(text, sub, accent);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, toneMapped: false });
  const sprite = new THREE.Sprite(mat);
  const aspect = tex.image.width / tex.image.height;
  sprite.scale.set(heightWorld * aspect, heightWorld, 1);
  return sprite;
}

export function makeGlowSprite(color: string, size: number, opacity = 1): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size, size, 1);
  return sprite;
}

// Soft radial glow texture used by shaders (white RGB, alpha falloff).
export function getParticleTexture(): THREE.CanvasTexture {
  return getSoftTexture();
}
