import * as THREE from 'three';
import type { World } from './world';
import { ALTAR_X, ARENA_GROUND_Y, SPAWN_Y, rowTopY, formatNumber } from '../core/types';
import { makeGlowSprite, makeTextSprite } from './textures';

export interface StarPickup {
  index: number;
  x: number;
  y: number;
  baseY: number;
  phase: number;
  collected: boolean;
  group: THREE.Group;
  core: THREE.Mesh;
  glow: THREE.Sprite;
}

export function createStarPickups(scene: THREE.Scene, world: World, collected: number[]): StarPickup[] {
  const out: StarPickup[] = [];
  const geo = new THREE.OctahedronGeometry(0.27, 0);
  world.starCols.forEach((col, index) => {
    const row = world.surfaceRows[col] ?? 22;
    const x = col + 0.5;
    const baseY = rowTopY(row) + 1.35;
    const group = new THREE.Group();
    group.position.set(x, baseY, 0.85);
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ffe08a', emissive: '#ffb23e', emissiveIntensity: 2.1, roughness: 0.25, metalness: 0.5,
      toneMapped: false, flatShading: true,
    });
    const core = new THREE.Mesh(geo, coreMat);
    core.scale.set(0.8, 1.25, 0.8);
    group.add(core);
    const glow = makeGlowSprite('#ffd36b', 2.5, 0.58);
    glow.position.z = -0.1;
    group.add(glow);
    const star = makeGlowSprite('#ffe9a8', 1.1, 0.5);
    star.position.z = 0.08;
    group.add(star);
    const collectedFlag = collected.includes(index);
    group.visible = !collectedFlag;
    scene.add(group);
    out.push({
      index, x, y: baseY, baseY,
      phase: index * 2.1 + 0.6,
      collected: collectedFlag, group, core, glow,
    });
  });
  return out;
}

export function updateStarPickups(stars: StarPickup[], dt: number, time: number): void {
  for (const s of stars) {
    if (s.collected) continue;
    s.group.position.y = s.baseY + Math.sin(time * 2.1 + s.phase) * 0.17;
    s.y = s.group.position.y;
    s.core.rotation.y += dt * 1.9;
    s.core.rotation.x = Math.sin(time * 1.3 + s.phase) * 0.25;
    (s.glow.material as THREE.SpriteMaterial).opacity = 0.48 + 0.16 * Math.sin(time * 4 + s.phase);
  }
}

export function removeStarPickups(scene: THREE.Scene, stars: StarPickup[]): void {
  for (const s of stars) scene.remove(s.group);
  stars.length = 0;
}

function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05, ...opts });
}

function eyes(z: number, y: number, color = '#12202b', spread = 0.075): THREE.Mesh[] {
  return [-spread, spread].map((x) => {
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.04), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    e.position.set(x, y, z);
    return e;
  });
}

// Kaelen the smith, Elara the weaver, an anvil, and their floating nameplates.
export function createSanctuaryProps(scene: THREE.Scene): { root: THREE.Group; elaraOrbs: THREE.Mesh[] } {
  const root = new THREE.Group();
  const ground = SPAWN_Y;

  // ----- Kaelen -----
  const kaelen = new THREE.Group();
  kaelen.position.set(18.0, ground, 0.55);
  const skin = mat('#d9a37e', { roughness: 0.85 });
  const leather = mat('#4c3428', { roughness: 0.9 });
  const apron = mat('#7c5036', { roughness: 0.92 });
  const boots = mat('#2e211c', { roughness: 0.95 });

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.3), boots);
  legL.position.set(-0.16, 0.31, 0);
  const legR = legL.clone();
  legR.position.x = 0.16;
  kaelen.add(legL, legR);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.72, 0.44), leather);
  torso.position.y = 0.98;
  kaelen.add(torso);
  const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.68, 0.08), apron);
  apronMesh.position.set(0, 0.9, 0.235);
  kaelen.add(apronMesh);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.47), mat('#c9974e', { metalness: 0.6, roughness: 0.4 }));
  belt.position.y = 0.76;
  kaelen.add(belt);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.56, 0.22), leather);
  armL.position.set(-0.42, 1.02, 0.04);
  armL.rotation.z = 0.2;
  const armR = armL.clone();
  armR.position.x = 0.42;
  armR.rotation.z = -0.28;
  kaelen.add(armL, armR);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skin);
  handL.position.set(-0.49, 0.74, 0.08);
  const handR = handL.clone();
  handR.position.x = 0.53;
  kaelen.add(handL, handR);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 12), skin);
  head.position.set(0, 1.58, 0.04);
  kaelen.add(head);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 8), mat('#d7d1c5', { roughness: 0.95 }));
  beard.position.set(0, 1.36, 0.2);
  beard.rotation.x = 0.25;
  kaelen.add(beard);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.225, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat('#6d4a35', { roughness: 0.95 }));
  hair.position.set(0, 1.63, 0.0);
  kaelen.add(hair);
  for (const e of eyes(0.235, 1.61)) kaelen.add(e);
  const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.78, 7), mat('#6f4a33', { roughness: 0.9 }));
  hammerHandle.position.set(0.55, 0.7, 0.12);
  hammerHandle.rotation.z = 0.12;
  kaelen.add(hammerHandle);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.2), mat('#8e9caa', { metalness: 0.65, roughness: 0.35 }));
  hammerHead.position.set(0.6, 1.06, 0.12);
  hammerHead.rotation.z = 0.12;
  kaelen.add(hammerHead);
  root.add(kaelen);

  // Anvil beside Kaelen
  const anvil = new THREE.Group();
  anvil.position.set(16.75, ground, 0.5);
  const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.46), mat('#3b4552', { roughness: 0.7 }));
  anvilBase.position.y = 0.23;
  anvil.add(anvilBase);
  const anvilMid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34), mat('#54606e', { roughness: 0.65 }));
  anvilMid.position.y = 0.58;
  anvil.add(anvilMid);
  const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.52), mat('#97a4b2', { metalness: 0.7, roughness: 0.32 }));
  anvilTop.position.set(0.06, 0.82, 0);
  anvil.add(anvilTop);
  const hot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.2), mat('#ffb14a', { emissive: '#ff8a2a', emissiveIntensity: 2.4, roughness: 0.4 }));
  hot.position.set(0.02, 0.955, 0.02);
  anvil.add(hot);
  const anvilGlow = makeGlowSprite('#ff9b45', 1.7, 0.36);
  anvilGlow.position.set(0.04, 1.05, 0.05);
  anvil.add(anvilGlow);
  root.add(anvil);

  const kaelenLabel = makeTextSprite('KAELEN', 'THE ASHEN SMITH', '#f6cf7a', 0.34);
  kaelenLabel.position.set(18.0, ground + 3.05, 0.68);
  kaelenLabel.material.depthTest = false;
  kaelenLabel.renderOrder = 8;
  root.add(kaelenLabel);

  // ----- Elara -----
  const elara = new THREE.Group();
  elara.position.set(21.75, ground, 0.55);
  const robe = mat('#42337f', { roughness: 0.82, emissive: '#1a1244', emissiveIntensity: 0.65 });
  const robeTrim = mat('#6f5bd0', { roughness: 0.7, emissive: '#2c1f6e', emissiveIntensity: 0.6 });
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.5, 1.05, 12), robe);
  skirt.position.y = 0.525;
  elara.add(skirt);
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 0.05), mat('#3ecbc4', { emissive: '#1a6f6c', emissiveIntensity: 0.7 }));
  sash.position.set(0, 0.62, 0.4);
  sash.rotation.x = -0.2;
  elara.add(sash);
  const torsoE = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.6, 10), robe);
  torsoE.position.y = 1.32;
  elara.add(torsoE);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 6, 14), robeTrim);
  collar.position.set(0, 1.6, 0);
  collar.rotation.x = Math.PI / 2;
  elara.add(collar);
  const elaraSkin = mat('#e6b9c9', { roughness: 0.85 });
  const headE = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 12), elaraSkin);
  headE.position.set(0, 1.82, 0.03);
  elara.add(headE);
  for (const e of eyes(0.225, 1.84, '#7ff7ff', 0.07)) elara.add(e);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), robeTrim);
  hood.position.set(0, 1.87, -0.03);
  hood.rotation.x = -0.22;
  elara.add(hood);
  const hoodPeak = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 8), robeTrim);
  hoodPeak.position.set(0, 2.12, -0.16);
  hoodPeak.rotation.x = -0.65;
  elara.add(hoodPeak);
  const armEL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.55, 8), robe);
  armEL.position.set(-0.34, 1.3, 0.18);
  armEL.rotation.z = 1.15;
  armEL.rotation.x = -0.4;
  elara.add(armEL);
  const armER = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.55, 8), robe);
  armER.position.set(0.36, 1.26, 0.26);
  armER.rotation.z = -1.05;
  armER.rotation.x = -0.65;
  elara.add(armER);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 7), mat('#7a5b3f', { roughness: 0.85 }));
  staff.position.set(0.62, 1.02, 0.3);
  staff.rotation.z = -0.05;
  elara.add(staff);
  const staffOrbMat = mat('#b28cff', { emissive: '#7d4cff', emissiveIntensity: 2.3, roughness: 0.25 });
  const staffOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), staffOrbMat);
  staffOrb.position.set(0.63, 2.06, 0.3);
  elara.add(staffOrb);
  const orbGlow = makeGlowSprite('#b28cff', 1.8, 0.5);
  orbGlow.position.set(0.63, 2.07, 0.24);
  elara.add(orbGlow);
  root.add(elara);

  const elaraOrbs: THREE.Mesh[] = [];
  const orbSpecs: [string, string, number][] = [
    ['#b28cff', '#7d4cff', 0.8],
    ['#68c7ff', '#2a9ff0', 1.8],
    ['#ffd36b', '#ffae2e', 2.8],
  ];
  orbSpecs.forEach(([c, e, ph], i) => {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.1, 0),
      mat(c, { emissive: e, emissiveIntensity: 2.2, roughness: 0.25 }),
    );
    m.position.set(21.75, ground + 1.9, 0.95);
    m.userData.phase = ph;
    m.userData.index = i;
    root.add(m);
    elaraOrbs.push(m);
  });

  const elaraLabel = makeTextSprite('ELARA', 'THE VOID-WEAVER', '#b9a6ff', 0.34);
  elaraLabel.position.set(21.75, ground + 3.05, 0.68);
  elaraLabel.material.depthTest = false;
  elaraLabel.renderOrder = 8;
  root.add(elaraLabel);

  scene.add(root);
  return { root, elaraOrbs };
}

export interface AltarProp {
  group: THREE.Group;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  glow: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  label: THREE.Sprite;
}

export function createAltarProp(scene: THREE.Scene, bloom: boolean): AltarProp {
  const group = new THREE.Group();
  group.position.set(ALTAR_X, ARENA_GROUND_Y, 0);
  const stoneA = mat('#39465b', { roughness: 0.85 });
  const stoneB = mat('#4c5c76', { roughness: 0.8 });
  const runeMat = mat('#7ff7ff', { emissive: '#38d7ea', emissiveIntensity: 1.8, roughness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 0.95), stoneA);
  base.position.set(0, 0.15, 0.5);
  group.add(base);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.82), stoneB);
  step.position.set(0, 0.45, 0.5);
  group.add(step);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.5, 8), stoneA);
  plinth.position.set(0, 0.85, 0.5);
  group.add(plinth);
  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 20), runeMat);
  runeRing.position.set(0, 1.12, 0.5);
  runeRing.rotation.x = Math.PI / 2;
  group.add(runeRing);
  for (const sx of [-1, 1]) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.85, 5), stoneB);
    shard.position.set(sx * 0.95, 0.72, 0.5);
    shard.rotation.z = sx * -0.14;
    group.add(shard);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), runeMat);
    tip.position.set(sx * 1.02, 1.22, 0.5);
    group.add(tip);
  }
  const crystalMat = mat(bloom ? '#ff9be0' : '#9ff8ff', {
    emissive: bloom ? '#ff4ecb' : '#37d7ea', emissiveIntensity: 2.4, roughness: 0.25, metalness: 0.2,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), crystalMat);
  crystal.scale.set(0.8, 1.35, 0.8);
  crystal.position.set(0, 1.85, 0.5);
  group.add(crystal);
  const glow = makeGlowSprite(bloom ? '#ff8fd6' : '#7ff7ff', 2.8, 0.5);
  glow.position.set(0, 1.88, 0.46);
  group.add(glow);
  const label = makeTextSprite("WARDEN'S ALTAR", bloom ? 'THE BLOOM RESTS' : 'OFFER THE AWAKENING', '#7ff7ff', 0.32);
  label.position.set(0, 3.4, 0.5);
  group.add(label);
  scene.add(group);
  return { group, crystal, crystalMat, glow, glowMat: glow.material as THREE.SpriteMaterial, label };
}

export function createTombstone(scene: THREE.Scene, x: number, y: number, gold: number, orbCount = 0): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, 0.78);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.3), mat('#525e70', { roughness: 0.85 }));
  slab.position.y = 0.09;
  group.add(slab);
  const stone = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.24), mat('#6d7a8d', { roughness: 0.82 }));
  stone.position.y = 0.5;
  group.add(stone);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 12, 1, false, 0, Math.PI), mat('#7d8a9d', { roughness: 0.8 }));
  cap.rotation.x = Math.PI / 2;
  cap.rotation.z = Math.PI / 2;
  cap.position.y = 0.81;
  group.add(cap);
  const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), mat('#8ff7ff', { emissive: '#4bd8ea', emissiveIntensity: 2, roughness: 0.3 }));
  rune.position.set(0, 0.52, 0.14);
  group.add(rune);
  const glow = makeGlowSprite('#8ff7ff', 1.5, 0.38);
  glow.position.set(0, 0.55, 0.06);
  group.add(glow);
  const lootParts: string[] = [];
  if (gold > 0) lootParts.push(`${formatNumber(gold)} GOLD`);
  if (orbCount > 0) lootParts.push(`${orbCount} ORB${orbCount === 1 ? '' : 'S'}`);
  const label = makeTextSprite(lootParts.join(' + ') || 'EMPTY', 'FALLEN WAYFARER', '#ffd36b', 0.3);
  label.position.set(0, 1.42, 0.14);
  group.add(label);
  scene.add(group);
  return group;
}
