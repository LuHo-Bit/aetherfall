import * as THREE from 'three';
import { makeCanvas, texFromCanvas } from '../world/textures';
import { mulberry32 } from '../world/noise';

export function makeCoreTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = mulberry32(8181);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#755a48');
  g.addColorStop(0.45, '#56443a');
  g.addColorStop(1, '#2f2c33');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const plates: [number, number, number, number][] = [
    [10, 12, 108, 68], [126, 12, 118, 68], [10, 90, 60, 90], [78, 90, 70, 90],
    [156, 90, 88, 90], [10, 190, 110, 56], [130, 190, 114, 56],
  ];
  for (const [x, y, w, h] of plates) {
    const tone = 0.06 + rng() * 0.12;
    ctx.fillStyle = `rgba(${rng() > 0.5 ? '255, 228, 190' : '20, 18, 22'}, ${tone})`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(18, 14, 16, 0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 225, 180, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h - 3); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x + w - 3, y + 3);
    ctx.stroke();
    for (const [rx, ry] of [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]]) {
      ctx.fillStyle = '#2b2220';
      ctx.beginPath(); ctx.arc(rx, ry + 1.5, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b18f66';
      ctx.beginPath(); ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8cb9e';
      ctx.fillRect(rx - 1.5, ry - 2, 2.5, 2);
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = rng() * 256, y = rng() * 256, r = 8 + rng() * 24;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rng() > 0.5 ? 'rgba(166, 92, 48, 0.35)' : 'rgba(110, 54, 36, 0.3)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 24; i++) {
    const x = rng() * 256, y = rng() * 256, r = 10 + rng() * 28;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rng() > 0.4 ? 'rgba(68, 152, 108, 0.6)' : 'rgba(42, 110, 88, 0.55)');
    rg.addColorStop(0.65, 'rgba(34, 92, 76, 0.32)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 210, 150, 0.55)' : 'rgba(44, 118, 88, 0.6)';
    ctx.fillRect(Math.floor(rng() * 256), Math.floor(rng() * 256), 2 + Math.floor(rng() * 3), 2 + Math.floor(rng() * 3));
  }
  ctx.strokeStyle = 'rgba(20, 16, 16, 0.4)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const x = rng() * 230 + 10, y = rng() * 230 + 10;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 18 + rng() * 24, y + (rng() - 0.5) * 16); ctx.stroke();
  }
  return texFromCanvas(canvas, { mipmaps: false });
}

// Royal plate for the Desert King's torso: gilded sandstone bands over dark obsidian, with sun motifs.
export function makeRoyalTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = mulberry32(7373);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3a2c44');
  g.addColorStop(0.5, '#2a2038');
  g.addColorStop(1, '#1c1528');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Horizontal gold bands
  for (const y of [28, 92, 156, 220]) {
    ctx.fillStyle = '#c9963f';
    ctx.fillRect(0, y, 256, 16);
    ctx.fillStyle = 'rgba(255, 232, 170, 0.55)';
    ctx.fillRect(0, y, 256, 4);
    ctx.fillStyle = 'rgba(60, 36, 8, 0.6)';
    ctx.fillRect(0, y + 12, 256, 4);
  }
  // Sandstone plates
  const plates: [number, number, number, number][] = [
    [14, 52, 68, 30], [94, 52, 68, 30], [174, 52, 68, 30],
    [40, 118, 80, 30], [136, 118, 80, 30],
    [14, 182, 100, 30], [140, 182, 100, 30],
  ];
  for (const [x, y, w, h] of plates) {
    ctx.fillStyle = `rgba(214, 164, 86, ${0.28 + rng() * 0.14})`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(18, 12, 20, 0.8)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 228, 170, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h - 3); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x + w - 3, y + 3);
    ctx.stroke();
    for (const [rx, ry] of [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]]) {
      ctx.fillStyle = '#1c1424';
      ctx.beginPath(); ctx.arc(rx, ry + 1.5, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9a646';
      ctx.beginPath(); ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9b8';
      ctx.fillRect(rx - 1.5, ry - 2, 2.5, 2);
    }
  }
  // Sun glyphs
  const drawSun = (cx: number, cy: number, r: number) => {
    ctx.fillStyle = '#ffcf6b';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffcf6b';
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    }
  };
  drawSun(128, 56, 20);
  drawSun(58, 128, 15);
  drawSun(198, 128, 15);
  // Cracks and wear
  ctx.strokeStyle = 'rgba(12, 8, 16, 0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const x = rng() * 220 + 12, y = rng() * 220 + 12;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14 + rng() * 20, y + (rng() - 0.5) * 14); ctx.stroke();
  }
  return texFromCanvas(canvas, { mipmaps: false });
}

// Glowing cracks and nodes, drawn in white so the material color can tint them per phase.
export function makeOverlayTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = mulberry32(9292);
  const drawCrack = (x: number, y: number, len: number, angle: number, width: number, depth: number) => {
    ctx.strokeStyle = `rgba(255,255,255,${0.45 + rng() * 0.45})`;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let px = x, py = y;
    ctx.moveTo(px, py);
    const steps = 3 + Math.floor(rng() * 3);
    let a = angle;
    for (let i = 0; i < steps; i++) {
      a += (rng() - 0.5) * 0.9;
      px += (Math.cos(a) * len) / steps;
      py += (Math.sin(a) * len) / steps;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (depth > 0) {
      drawCrack(x + Math.cos(angle) * len * 0.4, y + Math.sin(angle) * len * 0.4, len * 0.55, angle + 0.8, width * 0.6, depth - 1);
      drawCrack(x + Math.cos(angle) * len * 0.6, y + Math.sin(angle) * len * 0.6, len * 0.45, angle - 0.9, width * 0.55, depth - 1);
    }
  };
  for (let i = 0; i < 9; i++) {
    drawCrack(30 + rng() * 196, 20 + rng() * 200, 34 + rng() * 34, rng() * Math.PI * 2, 3 + rng() * 2, 2);
  }
  for (let i = 0; i < 22; i++) {
    const x = rng() * 256, y = rng() * 256, r = 5 + rng() * 14;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,255,255,0.85)');
    rg.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 150; i++) {
    const side = rng() > 0.5 ? 1 : -1;
    const x = 128 + side * (40 + rng() * 86), y = 30 + rng() * 196;
    ctx.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.5})`;
    ctx.fillRect(x, y, 2 + (rng() > 0.7 ? 2 : 0), 2);
  }
  return texFromCanvas(canvas, { mipmaps: false });
}
