import * as THREE from 'three';
import type { World } from './world';
import {
  SPAWN_Y, POT_X, ALEMBIC_X, MEDIUM_X, FISHING_NPC_X, DESERT_THRONE_X, DESERT_ARENA_GROUND_Y, CAMP_SURFACE_ROW, HOME_X0, rowTopY, formatNumber,
} from '../core/types';
import { makeGlowSprite, makeTextSprite } from './textures';
import { BIOMES } from './biomes';

// Sanctuary Crafting Table position (between Kaelen and Elara on the camp floor).
export const CRAFTING_TABLE_X = HOME_X0 + 19.85;

// Frees GPU geometry and materials of a prop group that is removed during a world rebuild.
// Shared image textures are cached elsewhere and stay alive; sprites use a shared geometry.
export function disposePropGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry?.dispose();
    const material = (obj as THREE.Mesh | THREE.Sprite).material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) for (const m of material) m.dispose();
    else material?.dispose();
  });
}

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
    const row = world.surfaceRows[col] ?? CAMP_SURFACE_ROW;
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
  kaelen.position.set(HOME_X0 + 18.0, ground, 0.55);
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
  anvil.position.set(HOME_X0 + 16.75, ground, 0.5);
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
  kaelenLabel.position.set(HOME_X0 + 18.0, ground + 3.05, 0.68);
  kaelenLabel.material.depthTest = false;
  kaelenLabel.renderOrder = 8;
  root.add(kaelenLabel);

  // ----- Elara -----
  const elara = new THREE.Group();
  elara.position.set(HOME_X0 + 21.75, ground, 0.55);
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
    m.position.set(HOME_X0 + 21.75, ground + 1.9, 0.95);
    m.userData.phase = ph;
    m.userData.index = i;
    root.add(m);
    elaraOrbs.push(m);
  });

  const elaraLabel = makeTextSprite('ELARA', 'THE VOID-WEAVER', '#b9a6ff', 0.34);
  elaraLabel.position.set(HOME_X0 + 21.75, ground + 3.05, 0.68);
  elaraLabel.material.depthTest = false;
  elaraLabel.renderOrder = 8;
  root.add(elaraLabel);

  // ----- Crafting Table -----
  const table = new THREE.Group();
  table.position.set(CRAFTING_TABLE_X, ground, 0.5);
  const woodDark = mat('#5b3d28', { roughness: 0.9 });
  const woodTop = mat('#b98552', { roughness: 0.82 });
  const woodEdge = mat('#8a5e3a', { roughness: 0.88 });
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.72), woodTop);
  tableTop.position.y = 0.86;
  table.add(tableTop);
  const tableTrim = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.8), woodEdge);
  tableTrim.position.y = 0.78;
  table.add(tableTrim);
  for (const [lx, lz] of [[-0.64, 0.24], [0.64, 0.24], [-0.64, -0.24], [0.64, -0.24]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.78, 0.13), woodDark);
    leg.position.set(lx, 0.39, lz);
    table.add(leg);
  }
  // Cross brace and lower shelf.
  const brace = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.09, 0.6), woodEdge);
  brace.position.y = 0.26;
  table.add(brace);
  // Blueprint sheet with faint rune lines.
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.42), mat('#e9e2c8', { roughness: 0.95 }));
  sheet.position.set(-0.34, 0.945, 0.04);
  table.add(sheet);
  const sheetLine = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.06), mat('#7fb6d8', { roughness: 0.8, emissive: '#3b7fa8', emissiveIntensity: 0.4 }));
  sheetLine.position.set(-0.34, 0.965, 0.06);
  table.add(sheetLine);
  // Golden cog emblem and a small gear on the tabletop.
  const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 8, 18), mat('#ffd36b', { metalness: 0.6, roughness: 0.35, emissive: '#a8741f', emissiveIntensity: 0.6 }));
  emblem.position.set(0.42, 0.955, 0.02);
  emblem.rotation.x = Math.PI / 2;
  table.add(emblem);
  const emblemHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 10), mat('#8a9bb0', { metalness: 0.7, roughness: 0.3 }));
  emblemHub.position.set(0.42, 0.975, 0.02);
  table.add(emblemHub);
  // A mallet and chisel resting on the right side.
  const malletHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.46, 7), mat('#6f4a33', { roughness: 0.9 }));
  malletHandle.position.set(0.78, 1.0, 0.2);
  malletHandle.rotation.z = 0.5;
  malletHandle.rotation.x = 0.35;
  table.add(malletHandle);
  const malletHead = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.12), mat('#9aa8b8', { metalness: 0.65, roughness: 0.35 }));
  malletHead.position.set(0.89, 1.18, 0.26);
  malletHead.rotation.z = 0.5;
  table.add(malletHead);
  const chisel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.036, 0.34, 6), mat('#c8d4e2', { metalness: 0.75, roughness: 0.28 }));
  chisel.position.set(0.1, 0.965, 0.2);
  chisel.rotation.z = 1.35;
  chisel.rotation.y = 0.5;
  table.add(chisel);
  const tableGlow = makeGlowSprite('#ffd36b', 1.5, 0.3);
  tableGlow.position.set(0.42, 1.0, 0.1);
  table.add(tableGlow);
  root.add(table);
  const tableLabel = makeTextSprite('CRAFTING TABLE', 'WEAPONS & SKILL TREES', '#ffd36b', 0.34);
  tableLabel.position.set(CRAFTING_TABLE_X, ground + 2.55, 0.68);
  tableLabel.material.depthTest = false;
  tableLabel.renderOrder = 8;
  root.add(tableLabel);

  // ----- The Nameless Medium (Soul Transference) -----
  // A floating, hooded figure with a void for a face, drifting cards and a cold teal aura.
  const medium = new THREE.Group();
  medium.position.set(MEDIUM_X, ground, 0.55);
  const shroud = mat('#1f2536', { roughness: 0.88, emissive: '#0d2a33', emissiveIntensity: 0.7 });
  const shroudTrim = mat('#3b4a63', { roughness: 0.8, emissive: '#16414a', emissiveIntensity: 0.8 });
  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.54, 1.42, 12), shroud);
  cloak.position.y = 1.02;
  medium.add(cloak);
  // Tattered hem: small hanging triangles that never touch the ground.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tatter = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4), shroud);
    tatter.position.set(Math.cos(a) * 0.42, 0.3, Math.sin(a) * 0.3 + 0.05);
    tatter.rotation.x = Math.PI;
    medium.add(tatter);
  }
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), shroud);
  shoulders.scale.set(1.15, 0.62, 0.8);
  shoulders.position.y = 1.72;
  medium.add(shoulders);
  const mediumCollar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 14), shroudTrim);
  mediumCollar.position.set(0, 1.84, 0.03);
  mediumCollar.rotation.x = Math.PI / 2;
  medium.add(mediumCollar);
  const mediumHood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68), shroud);
  mediumHood.position.set(0, 2.12, -0.03);
  mediumHood.rotation.x = -0.18;
  medium.add(mediumHood);
  const mediumHoodPeak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 8), shroud);
  mediumHoodPeak.position.set(0, 2.42, -0.17);
  mediumHoodPeak.rotation.x = -0.6;
  medium.add(mediumHoodPeak);
  const voidFace = new THREE.Mesh(new THREE.CircleGeometry(0.17, 14), mat('#050b12', { roughness: 1 }));
  voidFace.position.set(0, 2.1, 0.275);
  medium.add(voidFace);
  for (const e of eyes(0.29, 2.12, '#9ff7e6', 0.06)) medium.add(e);
  const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.6, 8), shroud);
  sleeveL.position.set(-0.36, 1.42, 0.16);
  sleeveL.rotation.z = 0.35;
  const sleeveR = sleeveL.clone();
  sleeveR.position.x = 0.36;
  sleeveR.rotation.z = -0.35;
  medium.add(sleeveL, sleeveR);
  const hoverGlow = makeGlowSprite('#6fe6d2', 1.9, 0.34);
  hoverGlow.position.set(0, 0.28, 0.12);
  medium.add(hoverGlow);
  const auraGlow = makeGlowSprite('#7fe9dc', 2.4, 0.22);
  auraGlow.position.set(0, 1.95, 0.1);
  medium.add(auraGlow);
  // Three tarot cards that circle the Medium, as in its card-reading service.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.3, 0.02),
      mat('#dfe9f2', { emissive: '#6fd9cf', emissiveIntensity: 0.9, roughness: 0.5 }),
    );
    card.position.set(Math.cos(a) * 0.72, 1.15 + Math.sin(a * 2) * 0.14, 0.55 + Math.sin(a) * 0.2);
    card.rotation.y = -Math.cos(a) * 0.5;
    card.rotation.z = Math.sin(a) * 0.3;
    medium.add(card);
  }
  root.add(medium);
  const mediumLabel = makeTextSprite('THE NAMELESS MEDIUM', 'SOUL TRANSFERENCE', '#9ff2e4', 0.34);
  mediumLabel.position.set(MEDIUM_X, ground + 3.15, 0.68);
  mediumLabel.material.depthTest = false;
  mediumLabel.renderOrder = 8;
  root.add(mediumLabel);

  // ----- Old Brine, the Tidecaller (fishing quests, west of the camp on the pond bank) -----
  const brine = new THREE.Group();
  brine.position.set(FISHING_NPC_X, ground, 0.55);
  const brineCoat = mat('#3f6f8a', { roughness: 0.9 });
  const brineVest = mat('#d9a04a', { roughness: 0.9 });
  const brineWaders = mat('#27404c', { roughness: 0.92 });
  const brineSkin = mat('#e0b08a', { roughness: 0.85 });
  const brineHat = mat('#c9a36a', { roughness: 0.9 });
  const brineLegL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.3), brineWaders);
  brineLegL.position.set(-0.16, 0.31, 0);
  const brineLegR = brineLegL.clone();
  brineLegR.position.x = 0.16;
  brine.add(brineLegL, brineLegR);
  const brineTorso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.42), brineCoat);
  brineTorso.position.y = 0.98;
  brine.add(brineTorso);
  const brineVestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.46), brineVest);
  brineVestMesh.position.y = 1.02;
  brine.add(brineVestMesh);
  const brineArmL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.54, 0.2), brineCoat);
  brineArmL.position.set(-0.42, 1.06, 0.06);
  brineArmL.rotation.z = 0.6;
  const brineArmR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.54, 0.2), brineCoat);
  brineArmR.position.set(0.42, 1.04, 0.05);
  brineArmR.rotation.z = -0.24;
  brine.add(brineArmL, brineArmR);
  const brineHandL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), brineSkin);
  brineHandL.position.set(-0.62, 1.24, 0.14);
  const brineHandR = brineHandL.clone();
  brineHandR.position.set(0.49, 0.76, 0.08);
  brine.add(brineHandL, brineHandR);
  const brineHead = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), brineSkin);
  brineHead.position.set(0, 1.58, 0.04);
  brine.add(brineHead);
  const brineBeard = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.46, 8), mat('#d7e2e6', { roughness: 0.95 }));
  brineBeard.position.set(0, 1.32, 0.2);
  brineBeard.rotation.x = 0.25;
  brine.add(brineBeard);
  const brineBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.47, 0.07, 14), brineHat);
  brineBrim.position.set(0, 1.76, 0.02);
  brine.add(brineBrim);
  const brineCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.24, 12), brineHat);
  brineCrown.position.set(0, 1.88, 0.02);
  brine.add(brineCrown);
  for (const e of eyes(0.235, 1.61)) brine.add(e);
  // Fishing rod held out over the pond (to the west, screen left).
  const brineRod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 2.1, 6), mat('#c99568', { roughness: 0.85 }));
  brineRod.position.set(-1.26, 1.6, 0.2);
  brineRod.rotation.z = 0.78;
  brine.add(brineRod);
  const brineLine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.8, 4), mat('#dfeef0', { roughness: 0.6 }));
  brineLine.position.set(-2.0, 1.4, 0.2);
  brine.add(brineLine);
  const brineBob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mat('#ff7a5a', { emissive: '#ff7a5a', emissiveIntensity: 0.6, roughness: 0.4 }));
  brineBob.position.set(-2.0, 0.5, 0.2);
  brine.add(brineBob);
  const brineBucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 12), mat('#5f7382', { metalness: 0.5, roughness: 0.5 }));
  brineBucket.position.set(0.74, 0.15, 0.18);
  brine.add(brineBucket);
  root.add(brine);
  const brineLabel = makeTextSprite('OLD BRINE', 'TIDECALLER · FISHING QUESTS', '#9fe9ff', 0.34);
  brineLabel.position.set(FISHING_NPC_X, ground + 3.15, 0.68);
  brineLabel.material.depthTest = false;
  brineLabel.renderOrder = 8;
  root.add(brineLabel);

  scene.add(root);
  return { root, elaraOrbs };
}

// The Sun Throne at the east end of the Sunken Court. The Desert King rises in front of it when woken.
export interface SunThroneProp {
  group: THREE.Group;
  disc: THREE.Mesh;
  crownMat: THREE.MeshStandardMaterial;
  glowMat: THREE.SpriteMaterial;
  label: THREE.Sprite;
}

export function createSunThroneProp(scene: THREE.Scene, glass: boolean): SunThroneProp {
  const group = new THREE.Group();
  group.position.set(DESERT_THRONE_X, DESERT_ARENA_GROUND_Y, 0);
  const obsidian = mat('#241c34', { roughness: 0.5, metalness: 0.35 });
  const gold = mat('#d9a646', { roughness: 0.35, metalness: 0.7, emissive: '#5a3a10', emissiveIntensity: 0.6 });
  const sandMat = mat('#c9954e', { roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 0.95), sandMat);
  base.position.set(0, 0.14, 0.45);
  group.add(base);
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.85), obsidian);
  step.position.set(0, 0.42, 0.45);
  group.add(step);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.75), gold);
  seat.position.set(0, 0.9, 0.52);
  group.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.5, 0.42), obsidian);
  back.position.set(0, 1.8, 0.2);
  group.add(back);
  const backTrim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.22, 0.5), gold);
  backTrim.position.set(0, 3.08, 0.22);
  group.add(backTrim);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.9, 0.7), obsidian);
    arm.position.set(sx * 0.95, 1.28, 0.5);
    group.add(arm);
    const armCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.78), gold);
    armCap.position.set(sx * 0.95, 1.8, 0.5);
    group.add(armCap);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.9, 4), gold);
    spike.position.set(sx * 1.28, 3.35, 0.2);
    spike.rotation.z = sx * -0.12;
    group.add(spike);
  }
  const crownMat = mat(glass ? '#9ff4ff' : '#ffd36b', {
    emissive: glass ? '#4fd8f2' : '#ff9a2a', emissiveIntensity: 2.3, roughness: 0.25, metalness: 0.2,
  });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 20), crownMat);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 3.75, 0.24);
  group.add(disc);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), gold);
    ray.position.set(Math.cos(a) * 0.68, 3.75 + Math.sin(a) * 0.68, 0.22);
    ray.rotation.z = a - Math.PI / 2;
    group.add(ray);
  }
  const glow = makeGlowSprite(glass ? '#8fefff' : '#ffb347', 3.2, 0.45);
  glow.position.set(0, 3.75, 0.1);
  group.add(glow);
  const label = makeTextSprite('THE SUN THRONE', glass ? 'THE GLASS COURT RESTS' : 'WAKE THE DESERT KING', glass ? '#9ff4ff' : '#ffd36b', 0.32);
  label.position.set(0, 5.0, 0.2);
  group.add(label);
  scene.add(group);
  return { group, disc, crownMat, glowMat: glow.material as THREE.SpriteMaterial, label };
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

// ---------- Gathering nodes (Glowherb & Ember Cap) ----------

export type GatherKind = 'glowherb' | 'embercap';

export interface GatherNode {
  kind: GatherKind;
  col: number;
  x: number;
  y: number;
  baseY: number;
  active: boolean;
  respawn: number;
  phase: number;
  group: THREE.Group;
  glow: THREE.Sprite;
  head: THREE.Group;
}

// Cave patches under the valley: each sits on the solid floor row of a carved chamber or tunnel.
// World columns (old home cols shifted to HOME_X0) and the taller home cave floor rows.
export const CAVE_GATHER: { kind: GatherKind; col: number; floorRow: number }[] = [
  { kind: 'glowherb', col: HOME_X0 + 38, floorRow: CAMP_SURFACE_ROW + 26 },
  { kind: 'glowherb', col: HOME_X0 + 49, floorRow: CAMP_SURFACE_ROW + 28 },
  { kind: 'glowherb', col: HOME_X0 + 61, floorRow: CAMP_SURFACE_ROW + 27 },
  { kind: 'embercap', col: HOME_X0 + 42, floorRow: CAMP_SURFACE_ROW + 26 },
  { kind: 'embercap', col: HOME_X0 + 53, floorRow: CAMP_SURFACE_ROW + 28 },
  { kind: 'embercap', col: HOME_X0 + 59, floorRow: CAMP_SURFACE_ROW + 27 },
];

function buildHerbNode(): { group: THREE.Group; glow: THREE.Sprite; head: THREE.Group } {
  const group = new THREE.Group();
  const head = new THREE.Group();
  const stemMat = mat('#2aa77c', { roughness: 0.8, emissive: '#0f4a38', emissiveIntensity: 0.5 });
  const leafMat = mat('#5ae0b0', { roughness: 0.75, emissive: '#1f6e58', emissiveIntensity: 0.6, flatShading: true });
  const bloomMat = new THREE.MeshStandardMaterial({ color: '#b9fff2', emissive: '#4fe9e0', emissiveIntensity: 2.4, roughness: 0.3, toneMapped: false });
  for (let i = 0; i < 3; i++) {
    const h = 0.34 + i * 0.05;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, h, 5), stemMat);
    stem.position.set((i - 1) * 0.11, h / 2, 0);
    stem.rotation.z = (i - 1) * -0.22;
    head.add(stem);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 4), leafMat);
    leaf.position.set((i - 1) * 0.17, h * 0.72, 0.02);
    leaf.rotation.z = (i - 1) * -0.9 + (i === 1 ? Math.PI : 0);
    leaf.scale.set(1, 1, 0.6);
    head.add(leaf);
  }
  const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), bloomMat);
  flower.position.set(0, 0.52, 0.04);
  head.add(flower);
  const bud = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), bloomMat);
  bud.position.set(-0.14, 0.37, 0.04);
  head.add(bud);
  group.add(head);
  const glow = makeGlowSprite('#6ff2e0', 1.1, 0.42);
  glow.position.set(0, 0.42, 0.05);
  group.add(glow);
  return { group, glow, head };
}

function buildCapNode(): { group: THREE.Group; glow: THREE.Sprite; head: THREE.Group } {
  const group = new THREE.Group();
  const head = new THREE.Group();
  const stemMat = mat('#f0dcc0', { roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#e8693a', emissive: '#8a2c10', emissiveIntensity: 0.75, roughness: 0.55, flatShading: true });
  const spotMat = new THREE.MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffb14a', emissiveIntensity: 1.5, roughness: 0.4 });
  const defs: [number, number, number][] = [[-0.15, 0.24, 0.2], [0.05, 0.38, 0.27], [0.2, 0.2, 0.16]];
  for (const [x, h, r] of defs) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, h, 6), stemMat);
    stem.position.set(x, h / 2, 0);
    head.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    cap.position.set(x, h, 0);
    cap.scale.set(1, 0.72, 1);
    head.add(cap);
    const spot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 6, 4), spotMat);
    spot.position.set(x + r * 0.35, h + r * 0.34, r * 0.35);
    head.add(spot);
  }
  group.add(head);
  const glow = makeGlowSprite('#ff9a5a', 1.1, 0.36);
  glow.position.set(0, 0.35, 0.05);
  group.add(glow);
  return { group, glow, head };
}

export function createGatherNodes(scene: THREE.Scene, world: World): GatherNode[] {
  const out: GatherNode[] = [];
  const add = (kind: GatherKind, cols: number[]) => {
    cols.forEach((col, i) => {
      const row = world.surfaceRows[col] ?? CAMP_SURFACE_ROW;
      const built = kind === 'glowherb' ? buildHerbNode() : buildCapNode();
      const x = col + 0.5;
      const baseY = rowTopY(row);
      built.group.position.set(x, baseY, 0.86);
      scene.add(built.group);
      out.push({
        kind, col, x, y: baseY + 0.45, baseY: baseY + 0.45, active: true, respawn: 0,
        phase: i * 1.7 + (kind === 'glowherb' ? 0 : 2.3), group: built.group, glow: built.glow, head: built.head,
      });
    });
  };
  // Surface patches follow the seeded layout (the classic seed keeps its old columns).
  add('glowherb', world.layout.wildHerbCols);
  add('embercap', world.layout.wildCapCols);
  for (const b of BIOMES) {
    if (b.id === 'verdant') continue;
    const bo = world.layout.biomes[b.id];
    add('glowherb', bo.glowherbCols.map((o) => b.c0 + o));
    add('embercap', bo.embercapCols.map((o) => b.c0 + o));
  }
  // Cave patches sit on chamber floors instead of the surface.
  CAVE_GATHER.forEach((spot, i) => {
    const built = spot.kind === 'glowherb' ? buildHerbNode() : buildCapNode();
    const x = spot.col + 0.5;
    const baseY = rowTopY(spot.floorRow);
    built.group.position.set(x, baseY, 0.86);
    scene.add(built.group);
    out.push({
      kind: spot.kind, col: spot.col, x, y: baseY + 0.45, baseY: baseY + 0.45, active: true, respawn: 0,
      phase: i * 1.9 + (spot.kind === 'glowherb' ? 0.8 : 3.1), group: built.group, glow: built.glow, head: built.head,
    });
  });
  return out;
}

// A planted farm crop: the same herb or cap model as a wild node, placed in the air cell above soil.
export interface CropProp {
  group: THREE.Group;
  glow: THREE.Sprite;
  head: THREE.Group;
  baseY: number;
}

export function createCropProp(scene: THREE.Scene, kind: GatherKind, col: number, row: number): CropProp {
  const built = kind === 'glowherb' ? buildHerbNode() : buildCapNode();
  const baseY = rowTopY(row + 1);
  built.group.position.set(col + 0.5, baseY, 0.86);
  scene.add(built.group);
  return { group: built.group, glow: built.glow, head: built.head, baseY };
}

export function updateGatherNodeVisuals(nodes: GatherNode[], time: number): void {
  for (const n of nodes) {
    if (!n.active) continue;
    n.head.position.y = Math.sin(time * 1.8 + n.phase) * 0.02;
    n.glow.position.y = 0.42 + Math.sin(time * 2.6 + n.phase) * 0.04;
    (n.glow.material as THREE.SpriteMaterial).opacity = 0.34 + 0.14 * Math.sin(time * 3.4 + n.phase);
  }
}

// ---------- Cave treasure chest visual ----------

export function createTreasureProp(): { group: THREE.Group; glow: THREE.Sprite } {
  const g = new THREE.Group();
  const wood = mat('#5a3a24', { roughness: 0.8 });
  const woodDark = mat('#3d2417', { roughness: 0.86 });
  const gold = mat('#f4c15a', { roughness: 0.3, metalness: 0.7, emissive: '#8a5a12', emissiveIntensity: 0.6 });
  const gem = new THREE.MeshStandardMaterial({
    color: '#9ff8ff', emissive: '#35d7ea', emissiveIntensity: 2.4, roughness: 0.25, toneMapped: false,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, 0.6), wood);
  base.position.y = 0.25;
  g.add(base);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.2, 0.66), woodDark);
  lid.position.y = 0.58;
  g.add(lid);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 0.56), gold);
  ridge.position.y = 0.7;
  g.add(ridge);
  for (const sx of [-0.32, 0.32]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 0.64), gold);
    band.position.set(sx, 0.37, 0);
    g.add(band);
  }
  for (const sx of [-0.46, 0.46]) {
    for (const sy of [0.12, 0.62]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.66), gold);
      foot.position.set(sx, sy, 0);
      g.add(foot);
    }
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.08), gold);
  lock.position.set(0, 0.44, 0.34);
  g.add(lock);
  const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), gem);
  jewel.position.set(0, 0.45, 0.4);
  g.add(jewel);
  const glow = makeGlowSprite('#ffd86b', 2.4, 0.36);
  glow.position.set(0, 0.5, 0.02);
  g.add(glow);
  return { group: g, glow };
}

// ---------- Placeable storage chest visual ----------

export function createChestProp(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#8a5a38', { roughness: 0.82 });
  const woodDark = mat('#643f28', { roughness: 0.86 });
  const gold = mat('#e8b25a', { roughness: 0.35, metalness: 0.65, emissive: '#6a4210', emissiveIntensity: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.56), wood);
  base.position.y = 0.23;
  g.add(base);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.62), woodDark);
  lid.position.y = 0.53;
  g.add(lid);
  for (const sx of [-0.28, 0.28]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.64, 0.6), gold);
    band.position.set(sx, 0.34, 0);
    g.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.17, 0.07), gold);
  lock.position.set(0, 0.44, 0.32);
  g.add(lock);
  const key = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), mat('#3a2a1a', { roughness: 0.6 }));
  key.position.set(0, 0.42, 0.36);
  g.add(key);
  return g;
}

// ---------- Sky Gates (surface arch + island Descent Rune) ----------

export interface SkyGateProp {
  biome: string;
  col: number;
  kind: 'gate' | 'rune';
  x: number;
  y: number;
  group: THREE.Group;
  ring: THREE.Mesh;
  glow: THREE.Sprite;
  phase: number;
  rift: THREE.MeshBasicMaterial | null;
}

export function createSkyGateProps(scene: THREE.Scene, world: World): SkyGateProp[] {
  const out: SkyGateProp[] = [];
  const colors: Record<string, [string, string]> = {
    verdant: ['#7ff7ff', '#38d7ea'],
    desert: ['#ffc46b', '#ff8a2a'],
    snow: ['#bfeaff', '#4fb6e8'],
    mire: ['#c58cff', '#7a4ad8'],
    astral: ['#ff8cec', '#ff4ecb'],
  };
  const stone = mat('#43506a', { roughness: 0.85 });
  const stoneDark = mat('#2f3a50', { roughness: 0.9 });
  world.skyGates.forEach((gate, i) => {
    const [c, e] = colors[gate.biome] ?? ['#7ff7ff', '#38d7ea'];
    const glowMat = mat(c, { emissive: e, emissiveIntensity: 2.1, roughness: 0.3 });
    // Surface gate: an arch of stones with a swirling rift in the middle.
    const gateGroup = new THREE.Group();
    const sy = rowTopY(world.surfaceRows[gate.col]);
    gateGroup.position.set(gate.col + 0.5, sy, 0.52);
    for (const sx of [-1.05, 1.05]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.0, 0.56), stone);
      pillar.position.set(sx, 1.5, 0);
      gateGroup.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.3, 0.66), stoneDark);
      cap.position.set(sx, 3.1, 0);
      gateGroup.add(cap);
      const glyph = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), glowMat);
      glyph.position.set(sx, 2.2, 0.3);
      gateGroup.add(glyph);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.44, 0.6), stoneDark);
    lintel.position.set(0, 3.4, 0);
    gateGroup.add(lintel);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 8, 26), glowMat);
    ring.position.set(0, 1.72, 0.05);
    gateGroup.add(ring);
    const riftMat = new THREE.MeshBasicMaterial({
      color: e, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const rift = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24), riftMat);
    rift.position.set(0, 1.72, 0.02);
    gateGroup.add(rift);
    const glow = makeGlowSprite(c, 3.0, 0.4);
    glow.position.set(0, 1.72, -0.05);
    gateGroup.add(glow);
    const label = makeTextSprite('SKY GATE', 'ASCEND TO THE ZENITH', c, 0.3);
    label.position.set(0, 4.35, 0.1);
    gateGroup.add(label);
    scene.add(gateGroup);
    out.push({ biome: gate.biome, col: gate.col, kind: 'gate', x: gate.col + 0.5, y: sy, group: gateGroup, ring, glow, phase: i * 1.3, rift: riftMat });

    // Island landing: a flat rune circle with a hovering shard (the Descent Rune).
    const runeGroup = new THREE.Group();
    const iy = rowTopY(gate.landingRow);
    runeGroup.position.set(gate.landingCol + 0.5, iy, 0.42);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.88, 0.1, 20), stoneDark);
    disc.position.y = 0.05;
    runeGroup.add(disc);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 8, 24), glowMat);
    ring2.position.y = 0.14;
    ring2.rotation.x = Math.PI / 2;
    runeGroup.add(ring2);
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), glowMat);
    shard.position.y = 0.85;
    shard.scale.set(0.8, 1.3, 0.8);
    runeGroup.add(shard);
    const glow2 = makeGlowSprite(c, 2.2, 0.46);
    glow2.position.set(0, 0.85, -0.05);
    runeGroup.add(glow2);
    const label2 = makeTextSprite('DESCENT RUNE', 'RETURN TO THE SURFACE', c, 0.28);
    label2.position.set(0, 1.9, 0.1);
    runeGroup.add(label2);
    scene.add(runeGroup);
    out.push({ biome: gate.biome, col: gate.col, kind: 'rune', x: gate.col + 0.5, y: iy, group: runeGroup, ring: shard, glow: glow2, phase: i * 1.7 + 0.9, rift: null });
  });
  return out;
}

export function updateSkyGateVisuals(gates: SkyGateProp[], time: number): void {
  for (const g of gates) {
    if (g.kind === 'gate') {
      g.ring.rotation.z = time * 0.55 + g.phase;
      if (g.rift) g.rift.opacity = 0.26 + 0.1 * Math.sin(time * 2.2 + g.phase);
    } else {
      g.ring.position.y = 0.85 + Math.sin(time * 2.0 + g.phase) * 0.1;
      g.ring.rotation.y = time * 1.4;
    }
    (g.glow.material as THREE.SpriteMaterial).opacity = 0.36 + 0.12 * Math.sin(time * 2.8 + g.phase);
  }
}

// ---------- Sanctuary workstations (Cooking Pot & Alchemy Table) ----------

export interface Workstations {
  potSteam: THREE.Sprite[];
  potGlow: THREE.SpriteMaterial;
  alembicGlow: THREE.SpriteMaterial;
}

export function createWorkstations(scene: THREE.Scene): Workstations {
  const ground = SPAWN_Y;

  // ----- Cooking Pot -----
  const pot = new THREE.Group();
  pot.position.set(POT_X, ground, 0.56);
  const iron = mat('#2e3947', { roughness: 0.55, metalness: 0.45 });
  const ironDark = mat('#1f2733', { roughness: 0.6, metalness: 0.4 });
  const brass = mat('#d9a556', { roughness: 0.38, metalness: 0.65, emissive: '#5a3a10', emissiveIntensity: 0.35 });
  for (const [lx, lz, rot] of [[-0.32, 0.1, 0.3], [0.32, 0.1, -0.3], [0, -0.22, 0]] as [number, number, number][]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.09), ironDark);
    leg.position.set(lx, 0.21, lz);
    leg.rotation.z = rot;
    pot.add(leg);
  }
  const embers = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.42), mat('#5a2c1a', { roughness: 0.8, emissive: '#ff7a2a', emissiveIntensity: 1.1 }));
  embers.position.y = 0.08;
  pot.add(embers);
  const cauldron = new THREE.Mesh(new THREE.SphereGeometry(0.37, 14, 10), iron);
  cauldron.position.y = 0.66;
  cauldron.scale.set(1, 0.82, 1);
  pot.add(cauldron);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 8, 18), brass);
  rim.position.y = 0.93;
  rim.rotation.x = Math.PI / 2;
  pot.add(rim);
  const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 16), mat('#ffb14a', { roughness: 0.3, emissive: '#ff8a2a', emissiveIntensity: 1.7 }));
  broth.position.y = 0.94;
  pot.add(broth);
  for (const sx of [-0.38, 0.38]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 12), brass);
    handle.position.set(sx, 0.82, 0);
    pot.add(handle);
  }
  const potGlowSprite = makeGlowSprite('#ff9a45', 2.0, 0.38);
  potGlowSprite.position.set(0, 0.45, 0.1);
  pot.add(potGlowSprite);
  const potSteam: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const steam = makeGlowSprite('#fff0d6', 0.48 - i * 0.08, 0.3);
    steam.position.set((i - 1) * 0.1, 1.1 + i * 0.26, 0.06);
    pot.add(steam);
    potSteam.push(steam);
  }
  const potLabel = makeTextSprite('COOKING POT', 'COOK & BREW', '#ffcf7b', 0.3);
  potLabel.position.set(0, 2.12, 0.16);
  potLabel.material.depthTest = false;
  potLabel.renderOrder = 8;
  pot.add(potLabel);
  scene.add(pot);

  // ----- Alchemy Table -----
  const alembic = new THREE.Group();
  alembic.position.set(ALEMBIC_X, ground, 0.56);
  const wood = mat('#6a4632', { roughness: 0.9 });
  const woodTop = mat('#8a5e42', { roughness: 0.85 });
  for (const [lx, lz] of [[-0.42, 0.14], [0.42, 0.14], [-0.42, -0.16], [0.42, -0.16]] as [number, number][]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.1), wood);
    leg.position.set(lx, 0.29, lz);
    alembic.add(leg);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.56), woodTop);
  top.position.y = 0.62;
  alembic.add(top);
  const glass = new THREE.MeshStandardMaterial({ color: '#bfe9ff', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: '#3b7ea8', emissiveIntensity: 0.5 });
  const elixirMat = new THREE.MeshStandardMaterial({ color: '#b28cff', emissive: '#7d4cff', emissiveIntensity: 2.0, roughness: 0.25 });
  const flask = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), glass);
  flask.position.set(-0.22, 0.86, 0.02);
  alembic.add(flask);
  const juice = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), elixirMat);
  juice.position.set(-0.22, 0.82, 0.02);
  alembic.add(juice);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 8), glass);
  neck.position.set(-0.22, 1.12, 0.02);
  alembic.add(neck);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.52, 8), glass);
  tube.position.set(0.02, 1.16, 0.02);
  tube.rotation.z = 1.05;
  alembic.add(tube);
  const beaker = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.2, 10), glass);
  beaker.position.set(0.3, 0.77, 0.02);
  alembic.add(beaker);
  const brew = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.1, 10), mat('#8df7d0', { roughness: 0.3, emissive: '#2fd0a8', emissiveIntensity: 1.6 }));
  brew.position.set(0.3, 0.73, 0.02);
  alembic.add(brew);
  // Little bottles and a mortar
  const bottleA = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.17, 8), mat('#ffb56b', { roughness: 0.3, emissive: '#c06a1f', emissiveIntensity: 0.9 }));
  bottleA.position.set(-0.46, 0.76, 0.14);
  alembic.add(bottleA);
  const bottleB = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.17, 8), mat('#8ff7ff', { roughness: 0.3, emissive: '#2fb0c0', emissiveIntensity: 0.9 }));
  bottleB.position.set(-0.34, 0.76, -0.14);
  alembic.add(bottleB);
  const mortar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.12, 10), mat('#8f9dad', { roughness: 0.5, metalness: 0.3 }));
  mortar.position.set(0.46, 0.73, 0.16);
  alembic.add(mortar);
  const alembicGlowSprite = makeGlowSprite('#b28cff', 1.7, 0.36);
  alembicGlowSprite.position.set(-0.05, 1.05, 0.08);
  alembic.add(alembicGlowSprite);
  const alembicLabel = makeTextSprite('ALCHEMY TABLE', 'BREW ELIXIRS', '#c7a8ff', 0.3);
  alembicLabel.position.set(0, 2.34, 0.16);
  alembicLabel.material.depthTest = false;
  alembicLabel.renderOrder = 8;
  alembic.add(alembicLabel);
  scene.add(alembic);

  return {
    potSteam,
    potGlow: potGlowSprite.material as THREE.SpriteMaterial,
    alembicGlow: alembicGlowSprite.material as THREE.SpriteMaterial,
  };
}
