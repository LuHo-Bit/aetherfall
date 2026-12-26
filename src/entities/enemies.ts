import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import {
  WORLD_W, WORLD_H, clamp, lerp, easeOutCubic,
} from '../core/types';
import { stepBody } from '../world/physics';
import { getShadowTexture, getGlowTexture } from '../world/textures';
import type { EnemyVariantId } from '../world/biomes';

export type EnemyKind = 'mossling' | 'bloomling' | 'drone' | 'thornspitter' | 'wisp' | 'brambleback' | 'golem' | 'zombie' | 'skeleton';

export interface EnemyContext {
  world: World;
  fx: Effects;
  audio: AudioEngine;
  player: Player;
  onEnemyKilled(kind: EnemyKind, x: number, y: number, crit: boolean, variant: EnemyVariantId | null): void;
  spawnProjectile(kind: 'thorn' | 'wispbolt' | 'shard' | 'glass' | 'bone', x: number, y: number, vx: number, vy: number): void;
  // True once the Desert King has fallen: glass-touched desert creatures reflect a shard when struck.
  glassified: boolean;
}

const STATS: Record<EnemyKind, { hp: number; contact: number }> = {
  mossling: { hp: 65, contact: 8 },
  bloomling: { hp: 95, contact: 11 },
  drone: { hp: 55, contact: 9 },
  thornspitter: { hp: 70, contact: 8 },
  wisp: { hp: 50, contact: 7 },
  brambleback: { hp: 130, contact: 13 },
  golem: { hp: 460, contact: 16 },
  zombie: { hp: 90, contact: 11 },
  skeleton: { hp: 65, contact: 8 },
};

const DEATH: Record<EnemyKind, { colors: string[]; ring: string }> = {
  mossling: { colors: ['#65de9c', '#b7ffd2', '#ffffff'], ring: '#7ff4b5' },
  bloomling: { colors: ['#ff8fd6', '#ffe38c', '#c07aff'], ring: '#ff8fd6' },
  drone: { colors: ['#9dffad', '#ffe38c', '#ffffff'], ring: '#7ff4b5' },
  thornspitter: { colors: ['#9bd46a', '#ffd36b', '#ffffff'], ring: '#9bd46a' },
  wisp: { colors: ['#c3a4ff', '#8ff7ff', '#ffffff'], ring: '#b28cff' },
  brambleback: { colors: ['#b0764a', '#9bd46a', '#e0b48a', '#ffffff'], ring: '#c98a5a' },
  golem: { colors: ['#6d7ca8', '#ffcf6b', '#c8d6ff', '#ffffff'], ring: '#ffcf6b' },
  zombie: { colors: ['#6fae72', '#2f4a34', '#d6ffb0', '#ffffff'], ring: '#7fd48a' },
  skeleton: { colors: ['#e8e4d2', '#b8b29a', '#ff8a6a', '#ffffff'], ring: '#e8e4d2' },
};

// Biome palettes for the four new surface biomes. Verdant creatures keep their original colours.
const VARIANT_PALETTES: Record<EnemyVariantId, { body: string; bodyEm: string; accent: string; accentEm: string; eye: string; eyeEm: string; glow: string }> = {
  desert: { body: '#b06a3a', bodyEm: '#3a1c0c', accent: '#e8b25a', accentEm: '#6a4310', eye: '#ffe6b0', eyeEm: '#ff9a3a', glow: '#ffb056' },
  snow: { body: '#6f9fc4', bodyEm: '#1c3a54', accent: '#c8ecff', accentEm: '#3a6a8c', eye: '#e6f8ff', eyeEm: '#6fd0ff', glow: '#8fd8ff' },
  mire: { body: '#6a4a8c', bodyEm: '#2a1644', accent: '#c58cff', accentEm: '#5a2a9a', eye: '#f4e8ff', eyeEm: '#c07aff', glow: '#c08cff' },
  astral: { body: '#4a3a7a', bodyEm: '#1f1440', accent: '#ff8cec', accentEm: '#8a2a7a', eye: '#ffffff', eyeEm: '#ff6ee0', glow: '#ff8ed8' },
};

// The Deepstone Golem never leaves its vault (cols 60-68, floor row 43); these bounds keep it on the floor.
const GOLEM_MIN_X = 60.8;
const GOLEM_MAX_X = 68.2;

function moveToward(v: number, target: number, maxDelta: number): number {
  if (Math.abs(target - v) <= maxDelta) return target;
  return v + Math.sign(target - v) * maxDelta;
}

// Ranged creatures only cast when the shot can leave the muzzle and reach the player: solid tiles and
// trees (trunks and canopies) block the line. Sampled at most 0.4 tiles apart so a 1-tile trunk cannot
// be skipped, and both the muzzle and the player are sampled.
function hasLineOfSight(ctx: EnemyContext, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (ctx.world.blocksShotAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
  }
  return true;
}

export class Enemy {
  readonly kind: EnemyKind;
  readonly variant: EnemyVariantId | null;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  hw = 0.34;
  h = 0.6;
  grounded = false;
  onPlatform = false;
  alive = true;
  // Set by Game while sunlight burns this undead on the open surface.
  burning = false;
  hp: number;
  maxHp: number;
  contactDamage: number;
  readonly group = new THREE.Group();
  readonly homeX: number;
  readonly phase: number;

  private bodyGroup = new THREE.Group();
  private bodyMat!: THREE.MeshStandardMaterial;
  private accentMat!: THREE.MeshStandardMaterial;
  private eyeMat!: THREE.MeshStandardMaterial;
  private baseEmissive!: THREE.Color;
  private baseIntensity = 0.4;
  private rotor: THREE.Group | null = null;
  private glow: THREE.Sprite | null = null;
  private shadowMesh: THREE.Mesh | null = null;
  private facing = 1;
  private hopTimer: number;
  private patrolDir: number;
  private flash = 0;
  private squash = 0;
  private trailTimer = 0;
  private visualTime = 0;
  private bodyBaseZ = 0.42;

  // Ranged enemies (thornspitter, wisp)
  private attackTimer: number;
  private windup = 0;
  private baseEyeIntensity = 2.4;

  // Brambleback charge
  private chargeState: 0 | 1 | 2 | 3 = 0;
  private chargeTimer = 0;
  private chargeCooldown = 0;
  private chargeDir = 1;

  // Deepstone Golem cave mini-boss
  private slamState: 0 | 1 | 2 = 0;
  private slamTimer = 0;
  private slamCooldown = 0;
  private shardWindup = 0;
  private shardCooldown = 0;
  private armL: THREE.Group | null = null;
  private armR: THREE.Group | null = null;
  // The Glassification: cooldown between reflected glass shards for desert creatures.
  private reflectCooldown = 0;

  constructor(scene: THREE.Scene, kind: EnemyKind, x: number, y: number, variant: EnemyVariantId | null = null) {
    this.kind = kind;
    this.variant = variant;
    this.x = x;
    this.y = y;
    this.homeX = x;
    this.phase = Math.random() * Math.PI * 2;
    this.hopTimer = 0.5 + Math.random() * 0.9;
    this.patrolDir = Math.random() < 0.5 ? 1 : -1;
    this.attackTimer = 1.1 + Math.random() * 1.3;
    this.contactDamage = STATS[kind].contact;
    this.maxHp = STATS[kind].hp;
    this.hp = this.maxHp;

    switch (kind) {
      case 'drone':
        this.buildDrone();
        break;
      case 'wisp':
        this.buildWisp();
        break;
      case 'thornspitter':
        this.buildSpitter();
        break;
      case 'brambleback':
        this.buildBramble();
        break;
      case 'golem':
        this.buildGolem();
        break;
      case 'zombie':
        this.buildZombie();
        break;
      case 'skeleton':
        this.buildSkeleton();
        break;
      default:
        this.buildCrawler(kind);
        break;
    }
    if (variant) this.applyVariant(variant);
    scene.add(this.group);
  }

  // Re-skins a creature for a surface biome: body, accents, eyes and glow take the biome palette.
  private applyVariant(variant: EnemyVariantId): void {
    if (this.kind === 'golem') return;
    const p = VARIANT_PALETTES[variant];
    this.bodyMat.color.set(p.body);
    this.bodyMat.emissive.set(p.bodyEm);
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.bodyMat.emissiveIntensity = this.baseIntensity;
    this.accentMat.color.set(p.accent);
    this.accentMat.emissive.set(p.accentEm);
    this.eyeMat.color.set(p.eye);
    this.eyeMat.emissive.set(p.eyeEm);
    if (this.glow) (this.glow.material as THREE.SpriteMaterial).color.set(p.glow);
  }

  private buildCrawler(kind: 'mossling' | 'bloomling'): void {
    const bloom = kind === 'bloomling';
    this.hw = 0.36; this.h = 0.62;
    this.bodyBaseZ = 0.42;
    this.group.add(this.bodyGroup);

    // Shadow
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.34),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    // Little legs
    const legMat = new THREE.MeshStandardMaterial({ color: bloom ? '#3d2048' : '#1d3b38', roughness: 0.85 });
    for (const sx of [-0.24, 0.24]) {
      for (const sz of [-0.12, 0.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.24, 0.16), legMat);
        leg.position.set(sx, 0.13, sz);
        leg.rotation.z = sx > 0 ? 0.18 : -0.18;
        this.group.add(leg);
      }
    }

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: bloom ? '#87418f' : '#2f8c63',
      roughness: 0.78,
      flatShading: true,
      emissive: bloom ? '#3d1644' : '#0f3c2d',
      emissiveIntensity: 0.55,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.55;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: bloom ? '#ff8fd6' : '#59c995',
      emissive: bloom ? '#8a2d6e' : '#1b5c48',
      emissiveIntensity: 0.55, roughness: 0.7, flatShading: true,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: bloom ? '#c9fbff' : '#ffe6a1',
      emissive: bloom ? '#6ff4ff' : '#ffbf4a',
      emissiveIntensity: 2.4, roughness: 0.3, toneMapped: false,
    });

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), this.bodyMat);
    body.scale.set(1.12, 0.88, 0.94);
    this.bodyGroup.add(body);
    // Lighter belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), this.accentMat);
    belly.position.set(0.08, -0.12, 0.22);
    belly.scale.set(1.0, 0.72, 0.72);
    this.bodyGroup.add(belly);
    // Eyes on the front face
    for (const ex of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), this.eyeMat);
      eye.position.set(ex, 0.08, 0.35);
      eye.scale.set(0.85, 1.05, 0.6);
      this.bodyGroup.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.05), this.bodyMat);
      brow.position.set(ex, 0.175, 0.35);
      brow.rotation.z = ex > 0 ? -0.35 : 0.35;
      this.bodyGroup.add(brow);
    }
    // Mouth
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.04), new THREE.MeshStandardMaterial({ color: '#132226', roughness: 0.9 }));
    mouth.position.set(0, -0.1, 0.385);
    this.bodyGroup.add(mouth);
    // Leaves / horns on its back
    for (let i = 0; i < 4; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 4), i % 2 === 0 ? this.accentMat : this.bodyMat);
      leaf.position.set((i - 1.5) * 0.15, 0.4 + (i % 2) * 0.06, -0.05 - (i % 2) * 0.12);
      leaf.rotation.z = (i - 1.5) * -0.25;
      leaf.rotation.x = -0.25;
      this.bodyGroup.add(leaf);
    }
  }

  private buildDrone(): void {
    this.hw = 0.3; this.h = 0.6;
    this.group.add(this.bodyGroup);
    const shell = new THREE.MeshStandardMaterial({
      color: '#2e7a68', roughness: 0.5, metalness: 0.35, flatShading: true,
      emissive: '#123f36', emissiveIntensity: 0.6,
    });
    this.bodyMat = shell;
    this.baseEmissive = shell.emissive.clone();
    this.baseIntensity = 0.6;
    const metal = new THREE.MeshStandardMaterial({ color: '#9b7a4d', roughness: 0.35, metalness: 0.7, emissive: '#3c2a0e', emissiveIntensity: 0.4 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: '#7ce38b', emissive: '#2d7a3b', emissiveIntensity: 0.7, roughness: 0.6, flatShading: true });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: '#fff2bd', emissive: '#ffc94a', emissiveIntensity: 2.6, roughness: 0.3, toneMapped: false });

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), shell);
    core.scale.set(1, 1.05, 1);
    this.bodyGroup.add(core);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.06, 6, 14), metal);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1, 0.95, 1);
    this.bodyGroup.add(collar);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), this.eyeMat);
    eye.position.set(0, 0.02, 0.27);
    eye.scale.z = 0.65;
    this.bodyGroup.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#1a1510', toneMapped: false }));
    pupil.position.set(0, 0.02, 0.36);
    pupil.scale.z = 0.4;
    this.bodyGroup.add(pupil);

    // Spinning leaf rotor
    this.rotor = new THREE.Group();
    this.rotor.position.y = 0.42;
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.09), this.accentMat);
      blade.position.x = 0.22;
      const holder = new THREE.Group();
      holder.rotation.y = (i / 3) * Math.PI * 2;
      holder.rotation.x = 0.18;
      holder.add(blade);
      this.rotor.add(holder);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 6), metal);
    stem.position.y = 0.36;
    this.bodyGroup.add(stem);
    this.bodyGroup.add(this.rotor);

    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#8cff8f', transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.glow.scale.set(1.7, 1.7, 1);
    this.glow.position.z = -0.2;
    this.group.add(this.glow);
  }

  // Thornspitter: a rooted, snapping plant that lobs thorns from range.
  private buildSpitter(): void {
    this.hw = 0.4; this.h = 0.64;
    this.bodyBaseZ = 0.4;
    this.group.add(this.bodyGroup);

    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.38),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    const legMat = new THREE.MeshStandardMaterial({ color: '#2c3a2a', roughness: 0.9 });
    for (const sx of [-0.26, 0.26]) {
      for (const sz of [-0.12, 0.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.26, 0.18), legMat);
        leg.position.set(sx, 0.13, sz);
        leg.rotation.z = sx > 0 ? 0.22 : -0.22;
        this.group.add(leg);
      }
    }

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#5d7d3f', roughness: 0.82, flatShading: true, emissive: '#243a12', emissiveIntensity: 0.5,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.5;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#d9a04a', roughness: 0.7, flatShading: true, emissive: '#6a4310', emissiveIntensity: 0.5,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#eaffb0', emissive: '#a6ff3f', emissiveIntensity: 2.4, roughness: 0.3, toneMapped: false,
    });
    this.baseEyeIntensity = 2.4;

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), this.bodyMat);
    body.scale.set(1.06, 0.9, 1);
    body.position.z = 0.02;
    this.bodyGroup.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), this.accentMat);
    belly.position.set(0, -0.16, 0.22);
    belly.scale.set(1, 0.6, 0.7);
    this.bodyGroup.add(belly);
    // Snout aims forward (+z)
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.48, 6), this.accentMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.02, 0.52);
    this.bodyGroup.add(snout);
    const maw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), this.eyeMat);
    maw.position.set(0, 0.02, 0.62);
    this.bodyGroup.add(maw);
    for (const ex of [-0.16, 0.16]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), this.eyeMat);
      eye.position.set(ex, 0.17, 0.33);
      this.bodyGroup.add(eye);
    }
    // Thorns along the back
    for (let i = 0; i < 5; i++) {
      const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 4), i % 2 ? this.accentMat : this.bodyMat);
      thorn.position.set((i - 2) * 0.14, 0.38, -0.08 - (i % 2) * 0.1);
      thorn.rotation.z = (i - 2) * -0.22;
      thorn.rotation.x = -0.5;
      this.bodyGroup.add(thorn);
    }
  }

  // Wisp: a floating arcane mote that keeps its distance and casts slow bolts.
  private buildWisp(): void {
    this.hw = 0.3; this.h = 0.6;
    this.group.add(this.bodyGroup);
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#4a3a8f', roughness: 0.35, metalness: 0.2, flatShading: true, emissive: '#5a36c9', emissiveIntensity: 1.2,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 1.2;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#7ff7ff', emissive: '#36c9ea', emissiveIntensity: 1.8, roughness: 0.3, flatShading: true,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff', emissive: '#c4f6ff', emissiveIntensity: 2.8, roughness: 0.2, toneMapped: false,
    });
    this.baseEyeIntensity = 2.8;

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), this.bodyMat);
    this.bodyGroup.add(core);
    const cage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.37, 0),
      new THREE.MeshBasicMaterial({ color: '#9f8cff', wireframe: true, transparent: true, opacity: 0.55, toneMapped: false }),
    );
    this.bodyGroup.add(cage);
    for (const ex of [-0.1, 0.1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), this.eyeMat);
      eye.position.set(ex, 0.05, 0.26);
      eye.scale.z = 0.6;
      this.bodyGroup.add(eye);
    }
    this.rotor = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), this.accentMat);
      shard.position.x = 0.56;
      const holder = new THREE.Group();
      holder.rotation.z = (i / 3) * Math.PI * 2;
      holder.add(shard);
      this.rotor.add(holder);
    }
    this.rotor.rotation.x = 0.35;
    this.bodyGroup.add(this.rotor);

    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#8f7bff', transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.glow.scale.set(2.4, 2.4, 1);
    this.glow.position.z = -0.25;
    this.group.add(this.glow);
  }

  // Brambleback: an armored brute that braces, then charges in a straight line.
  private buildBramble(): void {
    this.hw = 0.48; this.h = 0.78;
    this.bodyBaseZ = 0.36;
    this.group.add(this.bodyGroup);

    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.42),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    const legMat = new THREE.MeshStandardMaterial({ color: '#2a231d', roughness: 0.9 });
    for (const sx of [-0.3, 0.3]) {
      for (const sz of [-0.16, 0.16]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.22), legMat);
        leg.position.set(sx, 0.15, sz);
        leg.rotation.z = sx > 0 ? 0.14 : -0.14;
        this.group.add(leg);
      }
    }

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#6b4d38', roughness: 0.85, flatShading: true, emissive: '#2c1c10', emissiveIntensity: 0.5,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.5;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#4d8c4c', roughness: 0.8, flatShading: true, emissive: '#173d1b', emissiveIntensity: 0.55,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#ffe2a0', emissive: '#ff9d2e', emissiveIntensity: 2.5, roughness: 0.3, toneMapped: false,
    });
    this.baseEyeIntensity = 2.5;

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), this.bodyMat);
    body.scale.set(1.2, 0.86, 1.0);
    body.position.y = 0.06;
    this.bodyGroup.add(body);
    for (let i = 0; i < 4; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.46), this.accentMat);
      plate.position.set((i - 1.5) * 0.22, 0.43 - Math.abs(i - 1.5) * 0.045, -0.02);
      plate.rotation.z = (i - 1.5) * -0.16;
      this.bodyGroup.add(plate);
    }
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 0), this.bodyMat);
    head.position.set(0, 0.02, 0.42);
    this.bodyGroup.add(head);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.44, 5), this.accentMat);
    horn.rotation.x = Math.PI / 2;
    horn.position.set(0, 0.1, 0.74);
    this.bodyGroup.add(horn);
    for (const ex of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), this.eyeMat);
      eye.position.set(ex, 0.11, 0.63);
      this.bodyGroup.add(eye);
    }
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 4), this.accentMat);
      spike.position.set((i - 1) * 0.24, 0.58, -0.12);
      spike.rotation.x = -0.3;
      this.bodyGroup.add(spike);
    }
  }

  // Deepstone Golem: the cave mini-boss. Slow, heavy, and armed with a quake slam and crystal shards.
  private buildGolem(): void {
    this.hw = 0.6; this.h = 1.25;
    this.bodyBaseZ = 0.34;
    this.group.add(this.bodyGroup);

    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.56),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    const legMat = new THREE.MeshStandardMaterial({ color: '#242a44', roughness: 0.88, flatShading: true });
    for (const sx of [-0.3, 0.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.4), legMat);
      leg.position.set(sx, 0.18, 0);
      this.group.add(leg);
    }

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#3c476f', roughness: 0.86, flatShading: true, emissive: '#161c38', emissiveIntensity: 0.55,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.55;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#8b7cc9', roughness: 0.7, flatShading: true, emissive: '#30256a', emissiveIntensity: 0.6,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#fff0bd', emissive: '#ffb23e', emissiveIntensity: 2.6, roughness: 0.3, toneMapped: false,
    });
    this.baseEyeIntensity = 2.6;
    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#9ff8ff', emissive: '#35d7ea', emissiveIntensity: 2.1, roughness: 0.25, flatShading: true,
    });

    const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), this.bodyMat);
    torso.scale.set(1.12, 1.0, 0.9);
    torso.position.set(0, 0.82, 0.02);
    this.bodyGroup.add(torso);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), crystalMat);
    core.position.set(0, 0.86, 0.5);
    this.bodyGroup.add(core);
    for (let i = 0; i < 3; i++) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 5), crystalMat);
      shard.position.set((i - 1) * 0.24, 1.38 - Math.abs(i - 1) * 0.08, -0.2);
      shard.rotation.x = -0.5;
      shard.rotation.z = (i - 1) * -0.35;
      this.bodyGroup.add(shard);
    }
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), this.bodyMat);
    head.position.set(0, 1.44, 0.18);
    this.bodyGroup.add(head);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.3), this.accentMat);
    brow.position.set(0, 1.6, 0.24);
    this.bodyGroup.add(brow);
    for (const ex of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), this.eyeMat);
      eye.position.set(ex, 1.46, 0.43);
      this.bodyGroup.add(eye);
    }
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 0), this.accentMat);
      pauldron.position.set(side * 0.68, 1.12, 0.04);
      this.bodyGroup.add(pauldron);
      const arm = new THREE.Group();
      arm.position.set(side * 0.7, 1.02, 0.06);
      const limb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.72, 0.3), this.bodyMat);
      limb.position.y = -0.36;
      arm.add(limb);
      const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), this.accentMat);
      fist.position.y = -0.8;
      arm.add(fist);
      arm.rotation.z = side * 0.1;
      this.bodyGroup.add(arm);
      if (side < 0) this.armL = arm; else this.armR = arm;
    }

    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#ffb347', transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.glow.scale.set(3.0, 3.0, 1);
    this.glow.position.set(0, 0.9, -0.25);
    this.group.add(this.glow);
  }

  // Zombie: a slow, hunched walker that shambles after the player and climbs one-tile steps.
  private buildZombie(): void {
    this.hw = 0.34; this.h = 0.94;
    this.group.add(this.bodyGroup);
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.36),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#5d8f63', roughness: 0.86, flatShading: true, emissive: '#173a20', emissiveIntensity: 0.45,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.45;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#3b3550', roughness: 0.9, flatShading: true, emissive: '#15122a', emissiveIntensity: 0.35,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#f4ffc8', emissive: '#c4ff4a', emissiveIntensity: 2.4, roughness: 0.3, toneMapped: false,
    });

    for (const sx of [-0.13, 0.13]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.52, 0.2), this.accentMat);
      leg.position.set(sx, 0.26, 0);
      this.bodyGroup.add(leg);
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.3), this.bodyMat);
    torso.position.set(0, 0.76, 0);
    this.bodyGroup.add(torso);
    const hem = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.32), this.accentMat);
    hem.position.set(0, 0.56, 0);
    this.bodyGroup.add(hem);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), this.bodyMat);
    head.position.set(0, 1.17, 0.02);
    this.bodyGroup.add(head);
    for (const ex of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), this.eyeMat);
      eye.position.set(ex, 1.19, 0.2);
      this.bodyGroup.add(eye);
    }
    // Arms stretched forward.
    for (const sx of [-0.31, 0.31]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.14), this.bodyMat);
      arm.position.set(sx, 0.92, 0.24);
      arm.rotation.x = -1.15;
      this.bodyGroup.add(arm);
    }
  }

  // Skeleton: a brittle bone archer that keeps its distance and lobs bones in an arc.
  private buildSkeleton(): void {
    this.hw = 0.3; this.h = 0.96;
    this.group.add(this.bodyGroup);
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.34),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false }),
    );
    this.shadowMesh.position.set(0, 0.04, -0.48);
    this.group.add(this.shadowMesh);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#ece7d6', roughness: 0.72, flatShading: true, emissive: '#3c3a2c', emissiveIntensity: 0.35,
    });
    this.baseEmissive = this.bodyMat.emissive.clone();
    this.baseIntensity = 0.35;
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#7a6238', roughness: 0.6, flatShading: true, emissive: '#2a200e', emissiveIntensity: 0.3,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#ffd6cc', emissive: '#ff4a32', emissiveIntensity: 2.6, roughness: 0.3, toneMapped: false,
    });
    this.baseEyeIntensity = 2.6;

    for (const sx of [-0.12, 0.12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.1), this.bodyMat);
      leg.position.set(sx, 0.26, 0);
      leg.rotation.z = sx > 0 ? 0.06 : -0.06;
      this.bodyGroup.add(leg);
    }
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.16), this.bodyMat);
    pelvis.position.set(0, 0.54, 0);
    this.bodyGroup.add(pelvis);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.09), this.bodyMat);
    spine.position.set(0, 0.82, 0);
    this.bodyGroup.add(spine);
    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.38 - i * 0.04, 0.06, 0.2), this.bodyMat);
      rib.position.set(0, 0.68 + i * 0.12, 0);
      this.bodyGroup.add(rib);
    }
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), this.bodyMat);
    skull.position.set(0, 1.18, 0.02);
    this.bodyGroup.add(skull);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.18), this.bodyMat);
    jaw.position.set(0, 1.05, 0.06);
    this.bodyGroup.add(jaw);
    for (const ex of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), this.eyeMat);
      eye.position.set(ex, 1.2, 0.18);
      this.bodyGroup.add(eye);
    }
    for (const sx of [-0.25, 0.25]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), this.bodyMat);
      arm.position.set(sx, 0.92, 0.12);
      arm.rotation.x = sx > 0 ? -0.9 : -1.15;
      this.bodyGroup.add(arm);
    }
    // Bone bow held on the leading side.
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 5, 12, Math.PI), this.accentMat);
    bow.position.set(0.3, 0.98, 0.34);
    bow.rotation.z = -Math.PI / 2;
    this.bodyGroup.add(bow);
  }

  takeDamage(amount: number, dir: number, crit: boolean, ctx: EnemyContext): boolean {
    if (!this.alive) return false;
    const dmg = Math.round(amount * (crit ? 1.6 : 1));
    this.hp -= dmg;
    this.flash = 0.14;
    if (this.kind === 'drone' || this.kind === 'wisp') {
      this.vx += dir * 3.4;
      this.vy += 1.4;
    } else if (this.kind === 'brambleback') {
      this.vx += dir * 2.2;
      if (this.chargeState === 0) this.vy = Math.max(this.vy, 2.4);
    } else if (this.kind === 'golem') {
      this.vx += dir * 0.9;
    } else if (this.kind === 'thornspitter') {
      this.vx = dir * 3.2;
      this.vy = Math.max(this.vy, 2.6);
      this.grounded = false;
    } else {
      this.vx = dir * 6.4;
      this.vy = Math.max(this.vy, crit ? 6.6 : 4.8);
      this.grounded = false;
    }
    // Glass-touched creatures answer every sword hit — even a lethal one — by reflecting a glass shard.
    if (this.variant === 'desert' && ctx.glassified && this.reflectCooldown <= 0 && !ctx.player.dead) {
      this.reflectCooldown = 2.4;
      const ox = this.x, oy = this.y + Math.min(this.h, 1.0) * 0.6;
      const dx = ctx.player.centerX - ox, dy = ctx.player.centerY - oy;
      const d = Math.hypot(dx, dy) || 1;
      ctx.spawnProjectile('glass', ox, oy, (dx / d) * 9.5, (dy / d) * 9.5);
      ctx.fx.ring(ox, oy, '#9ff4ff', 1.5, 0.3, 0.8);
      ctx.fx.burst(ox, oy, { count: 8, colors: ['#9ff4ff', '#ffd9f2', '#ffffff'], speed: 4, life: 0.32, size: 0.16 });
      ctx.fx.number(ox, this.y + this.h + 0.98, 'REFLECT', '#9ff4ff', 0.34);
      ctx.audio.sfx('shield');
    }
    if (this.hp <= 0) return this.kill(ctx, crit);
    return false;
  }

  // Sunlight burn: drains health over time with no knockback. Returns true when it dies.
  burn(amount: number, ctx: EnemyContext): boolean {
    if (!this.alive) return false;
    this.hp -= amount;
    if (this.hp <= 0) return this.kill(ctx, false);
    return false;
  }

  private kill(ctx: EnemyContext, crit: boolean): boolean {
    this.alive = false;
    this.burning = false;
    this.group.visible = false;
    const death = DEATH[this.kind];
    const floating = this.kind === 'drone' || this.kind === 'wisp';
    const big = this.kind === 'golem';
    const fy = floating ? 0 : big ? 0.75 : this.kind === 'brambleback' ? 0.42 : 0.45;
    ctx.fx.burst(this.x, this.y + fy, {
      count: big ? 48 : this.kind === 'brambleback' ? 28 : 20, colors: death.colors, speed: big ? 8 : 6, life: big ? 0.75 : 0.55, size: big ? 0.26 : 0.2,
      gravity: this.kind === 'wisp' ? 1.5 : big ? 6 : 7,
    });
    ctx.fx.ring(this.x, this.y + fy, death.ring, big ? 3.8 : this.kind === 'brambleback' ? 2.6 : 2.0, big ? 0.6 : 0.4, 0.8);
    this.onEnemyKilledLoot(ctx, crit);
    return true;
  }

  private onEnemyKilledLoot(ctx: EnemyContext, crit: boolean): void {
    ctx.onEnemyKilled(this.kind, this.x, this.y + 0.45, crit, this.variant);
  }

  // Damage before gold/xp is dealt (used by Game for floating numbers).
  previewDamage(amount: number, crit: boolean): number {
    return Math.round(amount * (crit ? 1.6 : 1));
  }

  update(dt: number, time: number, ctx: EnemyContext): void {
    if (!this.alive) return;
    this.visualTime += dt;
    if (this.reflectCooldown > 0) this.reflectCooldown = Math.max(0, this.reflectCooldown - dt);
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 1.9;
      this.accentMat.emissiveIntensity = 1.7;
    } else if (this.burning) {
      // Orange glow that flickers while sunlight burns the creature.
      this.bodyMat.emissive.set('#ff7a2a');
      this.bodyMat.emissiveIntensity = 1.0 + Math.sin(this.visualTime * 24) * 0.45;
      this.accentMat.emissiveIntensity = 1.2;
    } else {
      this.bodyMat.emissive.copy(this.baseEmissive);
      this.bodyMat.emissiveIntensity = this.baseIntensity;
    }

    switch (this.kind) {
      case 'drone':
        this.updateDrone(dt, time, ctx);
        break;
      case 'wisp':
        this.updateWisp(dt, time, ctx);
        break;
      case 'thornspitter':
        this.updateSpitter(dt, time, ctx);
        break;
      case 'brambleback':
        this.updateBramble(dt, time, ctx);
        break;
      case 'golem':
        this.updateGolem(dt, time, ctx);
        break;
      case 'zombie':
        this.updateZombie(dt, time, ctx);
        break;
      case 'skeleton':
        this.updateSkeleton(dt, time, ctx);
        break;
      default:
        this.updateCrawler(dt, time, ctx);
        break;
    }
  }

  private updateCrawler(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.x - this.x;
    const dy = player.centerY - (this.y + 0.34);
    const distX = Math.abs(dx);
    const chasing = !player.dead && distX < 12 && Math.abs(dy) < 7.5;
    const fast = this.kind === 'bloomling' ? 1.16 : 1;

    if (this.grounded) {
      this.hopTimer -= dt;
      if (chasing) {
        if (this.hopTimer <= 0) {
          this.facing = dx >= 0 ? 1 : -1;
          this.vx = this.facing * clamp(2.6 + distX * 0.17, 2.6, 5.0) * fast;
          this.vy = (this.kind === 'bloomling' ? 9.5 : 8.8);
          this.grounded = false;
          this.squash = 1;
          this.hopTimer = (this.kind === 'bloomling' ? 0.88 : 1.08) + Math.random() * 0.28;
        } else {
          this.vx = moveToward(this.vx, this.facing * 0.9, 22 * dt);
        }
      } else {
        if (Math.abs(this.x - this.homeX) > 2.8) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (world.solidRect(this.x + this.patrolDir * 0.5 - 0.3, this.y + 0.12, 0.6, 0.5)) this.patrolDir *= -1;
        this.vx = moveToward(this.vx, this.patrolDir * 0.85, 12 * dt);
        this.facing = this.patrolDir >= 0 ? 1 : -1;
      }
    }
    this.vy = Math.max(-22, this.vy - 30 * dt);
    stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });

    // Contact damage
    if (!player.dead) {
      if (Math.abs(player.x - this.x) < 0.76 && Math.abs(player.centerY - (this.y + 0.34)) < 0.74) {
        player.takeDamage(this.contactDamage, this.x);
      }
    }

    // Visuals
    this.squash = Math.max(0, this.squash - dt * 5);
    this.group.position.set(this.x, this.y, 0.92);
    const wasGroundBob = this.grounded ? Math.abs(Math.sin(time * 3.2 + this.phase)) * 0.025 : 0.07;
    this.bodyGroup.position.y = 0.42 + wasGroundBob;
    this.bodyGroup.scale.set(1 + this.squash * 0.16, 1 - this.squash * 0.2, 1);
    this.bodyGroup.rotation.z = clamp(this.vx * 0.025, -0.2, 0.2) * (this.grounded ? 0 : 1);
    const targetRotY = this.facing > 0 ? 0.22 : -0.22;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 9));
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.65 : 0.3;
    }
  }

  private updateZombie(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.x - this.x;
    const dy = player.centerY - (this.y + 0.47);
    const distX = Math.abs(dx);
    const chasing = !player.dead && distX < 16 && Math.abs(dy) < 9;

    if (this.grounded) {
      if (chasing) {
        this.facing = dx >= 0 ? 1 : -1;
        this.vx = moveToward(this.vx, this.facing * 2.0, 14 * dt);
        // Hop over a one-tile step or a low wall.
        if (world.solidRect(this.x + this.facing * 0.5 - 0.2, this.y + 0.1, 0.4, 0.6)) {
          this.vy = 11.4;
          this.grounded = false;
        }
      } else {
        if (Math.abs(this.x - this.homeX) > 2.8) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (world.solidRect(this.x + this.patrolDir * 0.5 - 0.3, this.y + 0.12, 0.6, 0.5)) this.patrolDir *= -1;
        this.vx = moveToward(this.vx, this.patrolDir * 0.6, 9 * dt);
        this.facing = this.patrolDir >= 0 ? 1 : -1;
      }
    }
    this.vy = Math.max(-22, this.vy - 30 * dt);
    stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });

    if (!player.dead && Math.abs(player.x - this.x) < 0.72 && Math.abs(player.centerY - (this.y + 0.47)) < 0.8) {
      player.takeDamage(this.contactDamage, this.x);
    }

    this.group.position.set(this.x, this.y, 0.92);
    const step = this.grounded ? Math.abs(Math.sin(time * 5 + this.phase)) * 0.03 : 0.02;
    this.bodyGroup.position.y = step;
    this.bodyGroup.rotation.z = this.grounded
      ? Math.sin(time * 5 + this.phase) * 0.045
      : clamp(this.vx * 0.02, -0.2, 0.2);
    const targetRotY = this.facing > 0 ? 0.2 : -0.2;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 8));
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.65 : 0.3;
    }
  }

  private updateSkeleton(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.centerX - this.x;
    const dy = player.centerY - (this.y + 0.5);
    const distX = Math.abs(dx);
    const sees = !player.dead && distX < 14 && Math.abs(dy) < 7.5
      && hasLineOfSight(ctx, this.x + this.facing * 0.4, this.y + 0.8, player.centerX, player.centerY);

    if (this.windup > 0) {
      this.windup -= dt;
      this.vx = moveToward(this.vx, 0, 24 * dt);
      if (this.windup <= 0) {
        this.windup = 0;
        const sx = this.x + this.facing * 0.42;
        const sy = this.y + 0.82;
        const tx = player.centerX - sx;
        const ty = player.centerY - sy;
        const g = 5;
        const tt = clamp(Math.abs(tx) / 9.5, 0.35, 1.05);
        ctx.spawnProjectile('bone', sx, sy, tx / tt, ty / tt + 0.5 * g * tt);
        ctx.audio.sfx('shoot');
        ctx.fx.burst(sx, sy, { count: 5, colors: ['#f2ead0', '#ffffff'], speed: 2.4, life: 0.2, size: 0.14 });
        this.flash = 0.08;
      }
    } else if (this.grounded) {
      if (sees) {
        this.facing = dx >= 0 ? 1 : -1;
        // Hold a shooting distance: back off when close, close in when far.
        const want = distX < 5 ? -1 : distX > 9.5 ? 1 : 0;
        this.vx = moveToward(this.vx, this.facing * want * 1.5, 10 * dt);
        this.attackTimer -= dt;
        if (this.attackTimer <= 0 && want === 0) {
          this.attackTimer = 2.5 + Math.random() * 0.6;
          this.windup = 0.45;
          ctx.fx.ring(this.x + this.facing * 0.42, this.y + 0.82, '#ffe9b8', 0.9, 0.32, 0.8);
        }
      } else {
        if (Math.abs(this.x - this.homeX) > 2.6) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (world.solidRect(this.x + this.patrolDir * 0.6 - 0.3, this.y + 0.12, 0.6, 0.5)) this.patrolDir *= -1;
        this.vx = moveToward(this.vx, this.patrolDir * 0.8, 9 * dt);
        this.facing = this.patrolDir >= 0 ? 1 : -1;
        if (this.attackTimer > 0) this.attackTimer = Math.max(0.8, this.attackTimer - dt);
      }
    }
    this.vy = Math.max(-22, this.vy - 30 * dt);
    stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });

    if (!player.dead && Math.abs(player.x - this.x) < 0.74 && Math.abs(player.centerY - (this.y + 0.48)) < 0.78) {
      player.takeDamage(this.contactDamage, this.x);
    }

    this.group.position.set(this.x, this.y, 0.92);
    this.bodyGroup.position.y = this.grounded ? Math.abs(Math.sin(time * 3.0 + this.phase)) * 0.025 : 0.02;
    const wind = this.windup > 0 ? clamp(1 - this.windup / 0.45, 0, 1) : 0;
    this.bodyGroup.rotation.z = lerp(this.bodyGroup.rotation.z, wind * -0.12 * this.facing, 1 - Math.exp(-dt * 12));
    const targetRotY = this.facing > 0 ? 0.22 : -0.22;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 8));
    this.eyeMat.emissiveIntensity = this.windup > 0
      ? this.baseEyeIntensity + 1.0 + Math.sin(time * 30) * 1.2
      : this.baseEyeIntensity;
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.65 : 0.3;
    }
  }

  private updateSpitter(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.centerX - this.x;
    const dy = player.centerY - (this.y + 0.36);
    const distX = Math.abs(dx);
    const inRange = !player.dead && distX < 12.5 && Math.abs(dy) < 6.5
      && hasLineOfSight(ctx, this.x + this.facing * 0.55, this.y + 0.42, player.centerX, player.centerY);

    if (this.windup > 0) {
      this.windup -= dt;
      this.vx = moveToward(this.vx, 0, 24 * dt);
      if (this.windup <= 0) {
        this.windup = 0;
        const sx = this.x + this.facing * 0.55;
        const sy = this.y + 0.42;
        const tx = player.centerX - sx;
        const ty = player.centerY - sy;
        const len = Math.hypot(tx, ty) || 1;
        const speed = 8.4;
        ctx.spawnProjectile('thorn', sx, sy, (tx / len) * speed, (ty / len) * speed);
        ctx.audio.sfx('shoot');
        ctx.fx.burst(sx, sy, { count: 5, colors: ['#d8ff8a', '#ffffff'], speed: 2.4, life: 0.2, size: 0.14 });
        this.flash = 0.08;
      }
    } else if (this.grounded) {
      this.hopTimer -= dt;
      if (inRange) {
        this.facing = dx >= 0 ? 1 : -1;
        this.vx = moveToward(this.vx, 0, 22 * dt);
        this.attackTimer -= dt;
        if (this.attackTimer <= 0) {
          this.attackTimer = 2.5 + Math.random() * 0.6;
          this.windup = 0.5;
          ctx.fx.ring(this.x + this.facing * 0.55, this.y + 0.42, '#c9f26a', 1.0, 0.35, 0.8);
        }
      } else {
        if (this.attackTimer > 0) this.attackTimer = Math.max(0.6, this.attackTimer - dt);
        if (Math.abs(this.x - this.homeX) > 2.4) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (this.hopTimer <= 0) {
          this.hopTimer = 1.9 + Math.random() * 0.8;
          this.facing = this.patrolDir;
          this.vx = this.patrolDir * 1.5;
          this.vy = 6.4;
          this.grounded = false;
          this.squash = 0.7;
        } else {
          this.vx = moveToward(this.vx, 0, 16 * dt);
        }
      }
    }
    this.vy = Math.max(-22, this.vy - 30 * dt);
    stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });

    if (!player.dead && Math.abs(player.x - this.x) < 0.8 && Math.abs(player.centerY - (this.y + 0.36)) < 0.8) {
      player.takeDamage(this.contactDamage, this.x);
    }

    // Visuals
    this.squash = Math.max(0, this.squash - dt * 5);
    this.group.position.set(this.x, this.y, 0.94);
    const bob = this.grounded ? Math.abs(Math.sin(time * 3.0 + this.phase)) * 0.02 : 0.05;
    this.bodyGroup.position.y = this.bodyBaseZ + bob;
    const wind = this.windup > 0 ? clamp((0.5 - this.windup) / 0.5, 0, 1) : 0;
    this.bodyGroup.scale.set(1 + this.squash * 0.12, 1 - this.squash * 0.16 + wind * 0.05, 1 - wind * 0.14);
    const targetRotY = this.facing > 0 ? 0.24 : -0.24;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 9));
    this.eyeMat.emissiveIntensity = this.windup > 0 ? this.baseEyeIntensity + 1.2 + Math.sin(time * 34) * 1.3 : this.baseEyeIntensity;
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.65 : 0.3;
    }
  }

  private updateWisp(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const dx = player.centerX - this.x;
    const dy = player.centerY - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const minX = Math.max(2.6, this.homeX - 5.5);
    const maxX = Math.min(WORLD_W - 2.6, this.homeX + 5.5);
    const floor = ctx.world.floorBelow(this.x, this.y + 0.5, 14) ?? this.y - 1.6;
    const hoverY = floor + 2.15 + Math.sin(time * 1.6 + this.phase) * 0.35;

    let tx = 0;
    let ty = (hoverY - this.y) * 1.5;
    if (!player.dead && dist < 13) {
      const prefer = 5.2;
      if (dist < prefer - 1.2) { tx = (-dx / dist) * 2.2; ty += (-dy / dist) * 1.0; }
      else if (dist > prefer + 1.6) { tx = (dx / dist) * 2.3; ty += (dy / dist) * 1.0; }
      tx += Math.cos(time * 0.9 + this.phase) * 0.7;
      this.facing = dx >= 0 ? 1 : -1;
    } else {
      tx = clamp((this.homeX - this.x) * 0.9, -1.3, 1.3);
    }
    this.vx += (tx - this.vx) * Math.min(1, dt * 2.2);
    this.vy += (ty - this.vy) * Math.min(1, dt * 2.4);
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > 3.4) { this.vx = (this.vx / sp) * 3.4; this.vy = (this.vy / sp) * 3.4; }
    this.x = clamp(this.x + this.vx * dt, minX, maxX);
    // Hover bounds follow the local floor, so wisps work at any elevation (surface, Zenith or caverns).
    const minY = Math.max(1.5, floor + 0.8);
    const maxY = Math.min(WORLD_H - 3, Math.max(minY + 1.5, floor + 10));
    this.y = clamp(this.y + this.vy * dt, minY, maxY);
    this.grounded = false;

    // Casting
    if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup <= 0) {
        this.windup = 0;
        const sx = this.x + this.facing * 0.34;
        const sy = this.y + 0.05;
        const ax = player.centerX - sx;
        const ay = player.centerY - sy;
        const len = Math.hypot(ax, ay) || 1;
        const speed = 5.4;
        ctx.spawnProjectile('wispbolt', sx, sy, (ax / len) * speed, (ay / len) * speed);
        ctx.audio.sfx('shoot');
        ctx.fx.ring(sx, sy, '#b79cff', 0.9, 0.3, 0.8);
        this.flash = 0.08;
      }
    } else if (!player.dead && dist < 11.5 && hasLineOfSight(ctx, this.x + this.facing * 0.34, this.y + 0.05, player.centerX, player.centerY)) {
      this.attackTimer -= dt;
      if (this.attackTimer <= 0) {
        this.attackTimer = 3.1 + Math.random() * 0.5;
        this.windup = 0.55;
        ctx.fx.ring(this.x, this.y, '#b79cff', 1.15, 0.35, 0.7);
      }
    } else if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0.7, this.attackTimer - dt);
    }

    if (!player.dead && Math.hypot(player.centerX - this.x, player.centerY - this.y) < 0.74) {
      player.takeDamage(this.contactDamage, this.x);
    }

    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = 0.09;
      ctx.fx.trail(this.x + (Math.random() - 0.5) * 0.35, this.y - 0.15 + (Math.random() - 0.5) * 0.3, '#9c7dff', 0.2, 0.35);
    }

    this.group.position.set(this.x, this.y, 1.06);
    this.bodyGroup.position.y = Math.sin(time * 2.4 + this.phase) * 0.08;
    this.bodyGroup.rotation.z = Math.sin(time * 1.9 + this.phase) * 0.08;
    if (this.rotor) this.rotor.rotation.y += dt * 2.6;
    if (this.glow) {
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.38 + 0.14 * Math.sin(time * 5 + this.phase) + (this.windup > 0 ? 0.28 : 0);
    }
    this.eyeMat.emissiveIntensity = this.baseEyeIntensity + (this.windup > 0 ? 1.0 + Math.sin(time * 30) * 0.9 : 0);
  }

  private updateBramble(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.centerX - this.x;
    const dy = player.centerY - (this.y + 0.38);
    const distX = Math.abs(dx);
    if (this.chargeCooldown > 0) this.chargeCooldown = Math.max(0, this.chargeCooldown - dt);

    let charging = false;
    if (this.chargeState === 1) {
      // Wind-up: brace, flash, then launch.
      this.chargeTimer -= dt;
      this.vx = moveToward(this.vx, 0, 30 * dt);
      if (this.chargeTimer <= 0) {
        this.chargeState = 2;
        this.chargeTimer = 0.85;
        this.facing = this.chargeDir;
        this.vx = this.chargeDir * 10.6;
        ctx.fx.ring(this.x, this.y + 0.35, '#ffb14a', 1.8, 0.3, 0.85);
        ctx.audio.sfx('dash');
      }
    } else if (this.chargeState === 2) {
      charging = true;
      this.chargeTimer -= dt;
      this.vx = this.chargeDir * 10.6;
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.05;
        ctx.fx.trail(this.x - this.chargeDir * 0.4, this.y + 0.18, '#d9a25c', 0.26, 0.32);
      }
      if (this.chargeTimer <= 0) {
        this.chargeState = 3;
        this.chargeTimer = 0.7;
      }
    } else if (this.chargeState === 3) {
      this.chargeTimer -= dt;
      this.vx = moveToward(this.vx, 0, 26 * dt);
      if (this.chargeTimer <= 0) {
        this.chargeState = 0;
        this.chargeCooldown = 1.1;
      }
    } else if (this.grounded) {
      const seesPlayer = !player.dead && distX < 11 && Math.abs(dy) < 3.6;
      if (seesPlayer && this.chargeCooldown <= 0) {
        this.chargeState = 1;
        this.chargeDir = dx >= 0 ? 1 : -1;
        this.facing = this.chargeDir;
        this.chargeTimer = 0.62;
        this.vx = 0;
        ctx.fx.ring(this.x, this.y + 0.35, '#ffb14a', 1.6, 0.5, 0.85);
        ctx.fx.number(this.x, this.y + 1.35, '!', '#ffb14a', 0.62);
        ctx.audio.sfx('click');
      } else if (seesPlayer) {
        this.facing = dx >= 0 ? 1 : -1;
        this.vx = moveToward(this.vx, this.facing * 1.8, 14 * dt);
      } else {
        if (Math.abs(this.x - this.homeX) > 2.6) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (world.solidRect(this.x + this.patrolDir * 0.7 - 0.4, this.y + 0.12, 0.8, 0.5)) this.patrolDir *= -1;
        this.vx = moveToward(this.vx, this.patrolDir * 0.9, 10 * dt);
        this.facing = this.patrolDir >= 0 ? 1 : -1;
      }
    }

    this.vy = Math.max(-22, this.vy - 30 * dt);
    const blocked = stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });

    // A charge ends early against a wall.
    if (charging && blocked) {
      this.chargeState = 3;
      this.chargeTimer = 1.0;
      this.vx = -this.chargeDir * 2.4;
      const ix = this.x + this.chargeDir * this.hw;
      ctx.fx.burst(ix, this.y + 0.45, { count: 10, colors: ['#d9b68c', '#8a6a4a', '#ffffff'], speed: 4, life: 0.35, size: 0.18, gravity: 5 });
      ctx.audio.sfx('land');
    }

    if (!player.dead && Math.abs(player.x - this.x) < 0.9 && Math.abs(player.centerY - (this.y + 0.4)) < 0.88) {
      player.takeDamage(this.contactDamage, this.x);
    }

    // Visuals
    if (this.chargeState === 1 && Math.floor(this.chargeTimer * 12) % 2 === 0) this.flash = Math.max(this.flash, 0.03);
    this.squash = Math.max(0, this.squash - dt * 5);
    this.group.position.set(this.x, this.y, 0.9);
    const bob = this.grounded ? Math.abs(Math.sin(time * 2.6 + this.phase)) * 0.02 : 0.06;
    this.bodyGroup.position.y = this.bodyBaseZ + bob;
    this.bodyGroup.scale.set(1 + this.squash * 0.12, 1 - this.squash * 0.14, 1);
    const lean = this.chargeState === 2 ? 0.16 * this.chargeDir : this.chargeState === 1 ? -0.1 * this.chargeDir : 0;
    this.bodyGroup.rotation.z = lerp(this.bodyGroup.rotation.z, lean, 1 - Math.exp(-dt * 10));
    const targetRotY = this.facing > 0 ? 0.18 : -0.18;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 8));
    this.eyeMat.emissiveIntensity = this.chargeState === 1
      ? this.baseEyeIntensity + 0.9 + Math.sin(time * 36) * 1.5
      : this.baseEyeIntensity;
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.7 : 0.35;
    }
  }

  private updateGolem(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const world = ctx.world;
    const dx = player.centerX - this.x;
    const dy = player.centerY - (this.y + 0.62);
    const distX = Math.abs(dx);
    if (this.slamCooldown > 0) this.slamCooldown = Math.max(0, this.slamCooldown - dt);
    if (this.shardCooldown > 0) this.shardCooldown = Math.max(0, this.shardCooldown - dt);
    const playerInLair = player.centerX > 59.0 && player.centerX < 70.0;
    const engaged = !player.dead && playerInLair && distX < 11 && Math.abs(dy) < 5.5;
    const hasLos = hasLineOfSight(ctx, this.x + this.facing * 0.55, this.y + 1.0, player.centerX, player.centerY);

    if (this.slamState === 1) {
      // Wind-up: both arms rise, then the fists crash down in a short shockwave.
      this.slamTimer -= dt;
      this.vx = moveToward(this.vx, 0, 26 * dt);
      if (this.slamTimer <= 0) {
        this.slamState = 2;
        this.slamTimer = 0.55;
        this.flash = 0.1;
        ctx.fx.ring(this.x, this.y + 0.22, '#ffcf6b', 3.6, 0.45, 0.95);
        ctx.fx.ring(this.x, this.y + 0.22, '#fff6dc', 2.1, 0.32, 0.8);
        ctx.fx.burst(this.x, this.y + 0.3, { count: 28, colors: ['#6d7ca8', '#ffcf6b', '#c8d6ff', '#ffffff'], speed: 7.5, life: 0.5, size: 0.22, gravity: 6 });
        ctx.audio.sfx('land');
        if (!player.dead && Math.hypot(player.centerX - this.x, player.centerY - (this.y + 0.5)) < 2.75) {
          player.takeDamage(22, this.x);
        }
      }
    } else if (this.slamState === 2) {
      this.slamTimer -= dt;
      this.vx = moveToward(this.vx, 0, 28 * dt);
      if (this.slamTimer <= 0) {
        this.slamState = 0;
        this.slamCooldown = 1.2;
      }
    } else if (this.shardWindup > 0) {
      this.shardWindup -= dt;
      this.vx = moveToward(this.vx, 0, 28 * dt);
      if (this.shardWindup <= 0) {
        this.shardWindup = 0;
        const sx = this.x + this.facing * 0.55;
        const sy = this.y + 1.0;
        const tx = player.centerX - sx;
        const ty = player.centerY - sy;
        const g = 9;
        const baseT = clamp(Math.abs(tx) / 8.0, 0.5, 1.25);
        for (let i = 0; i < 3; i++) {
          const tt = baseT + (i === 1 ? 0 : 0.2);
          const off = (i - 1) * 0.85;
          ctx.spawnProjectile('shard', sx, sy, (tx + off) / tt, ty / tt + 0.5 * g * tt);
        }
        ctx.audio.sfx('shoot');
        ctx.fx.burst(sx, sy, { count: 8, colors: ['#ffd27a', '#ffffff', '#ff9b4a'], speed: 3, life: 0.26, size: 0.16 });
        this.flash = 0.08;
      }
    } else if (this.grounded) {
      if (engaged) {
        this.facing = dx >= 0 ? 1 : -1;
        if (distX < 2.4 && Math.abs(dy) < 2.2 && this.slamCooldown <= 0) {
          this.slamState = 1;
          this.slamTimer = 0.66;
          this.vx = 0;
          ctx.fx.ring(this.x, this.y + 0.45, '#ffcf6b', 2.7, 0.6, 0.9);
          ctx.fx.number(this.x, this.y + 2.0, '!', '#ffcf6b', 0.7);
          ctx.audio.sfx('click');
        } else if (distX > 3.0 && hasLos && this.shardCooldown <= 0) {
          this.shardWindup = 0.58;
          this.shardCooldown = 2.9;
          ctx.fx.ring(this.x + this.facing * 0.55, this.y + 1.0, '#ffd27a', 1.3, 0.4, 0.85);
          ctx.audio.sfx('click');
        } else {
          this.vx = moveToward(this.vx, this.facing * 1.3, 9 * dt);
        }
      } else {
        if (Math.abs(this.x - this.homeX) > 2.4) this.patrolDir = this.homeX > this.x ? 1 : -1;
        if (world.solidRect(this.x + this.patrolDir * 0.8 - 0.5, this.y + 0.12, 1.0, 0.6)) this.patrolDir *= -1;
        this.vx = moveToward(this.vx, this.patrolDir * 0.5, 8 * dt);
        this.facing = this.patrolDir >= 0 ? 1 : -1;
      }
    }

    this.vy = Math.max(-22, this.vy - 30 * dt);
    stepBody(world, this, dt, { usePlatforms: false, minX: 2.2, maxX: WORLD_W - 2.2 });
    // Leash: the golem cannot be pulled out of the Deepstone Vault.
    if (this.x < GOLEM_MIN_X) { this.x = GOLEM_MIN_X; if (this.vx < 0) this.vx = 0; }
    else if (this.x > GOLEM_MAX_X) { this.x = GOLEM_MAX_X; if (this.vx > 0) this.vx = 0; }

    if (!player.dead && Math.abs(player.x - this.x) < 1.02 && Math.abs(player.centerY - (this.y + 0.62)) < 1.0) {
      player.takeDamage(this.contactDamage, this.x);
    }

    // Visuals
    this.squash = Math.max(0, this.squash - dt * 5);
    this.group.position.set(this.x, this.y, 0.9);
    const bob = this.grounded ? Math.abs(Math.sin(time * 1.7 + this.phase)) * 0.015 : 0.04;
    const wind = this.slamState === 1 ? clamp(1 - this.slamTimer / 0.66, 0, 1) : 0;
    const cast = this.shardWindup > 0 ? clamp(1 - this.shardWindup / 0.58, 0, 1) : 0;
    this.bodyGroup.position.y = this.bodyBaseZ + bob + wind * 0.16;
    this.bodyGroup.scale.set(1 + wind * 0.07, 1 - wind * 0.1 + cast * 0.04, 1);
    this.bodyGroup.rotation.z = this.slamState === 2 ? Math.sin(time * 42) * 0.018 : 0;
    const targetRotY = this.facing > 0 ? 0.16 : -0.16;
    this.bodyGroup.rotation.y = lerp(this.bodyGroup.rotation.y, targetRotY, 1 - Math.exp(-dt * 7));
    const raise = wind * 2.2 + cast * 1.5;
    if (this.armL) this.armL.rotation.x = lerp(this.armL.rotation.x, -raise, 1 - Math.exp(-dt * 14));
    if (this.armR) this.armR.rotation.x = lerp(this.armR.rotation.x, -raise, 1 - Math.exp(-dt * 14));
    this.eyeMat.emissiveIntensity = this.slamState === 1 || this.shardWindup > 0
      ? this.baseEyeIntensity + 1.0 + Math.sin(time * 32) * 1.3
      : this.baseEyeIntensity;
    if (this.glow) {
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.3 + 0.1 * Math.sin(time * 3.4 + this.phase) + (wind > 0 ? 0.22 : 0);
    }
    if (this.shadowMesh) {
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = this.grounded ? 0.72 : 0.4;
    }
  }

  private updateDrone(dt: number, time: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const px = player.x;
    const py = player.centerY;
    const dx = px - this.x;
    const dy = py - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = 2.9;
    // Seek with a small orbit bias so drones circle instead of stacking on the player.
    let tx = (dx / dist) * speed;
    let ty = (dy / dist) * speed + Math.sin(time * 1.7 + this.phase) * 0.4;
    if (dist < 2.0) {
      tx += (-dy / dist) * 1.5;
      ty += (dx / dist) * 1.5;
    }
    if (player.dead) { tx = Math.cos(time + this.phase) * 0.8; ty = 0.3; }
    this.vx += (tx - this.vx) * Math.min(1, dt * 2.4);
    this.vy += (ty - this.vy) * Math.min(1, dt * 2.4);
    this.x = clamp(this.x + this.vx * dt, 1.2, WORLD_W - 1.2);
    this.y = clamp(this.y + this.vy * dt, 0.5, WORLD_H + 8);

    if (!player.dead) {
      const d2 = Math.hypot(player.centerX - this.x, player.centerY - this.y);
      if (d2 < 0.72) player.takeDamage(this.contactDamage, this.x);
    }

    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = 0.06;
      ctx.fx.trail(this.x + (Math.random() - 0.5) * 0.25, this.y - 0.1, '#8bff9a', 0.2, 0.35);
    }

    this.group.position.set(this.x, this.y, 1.15);
    this.bodyGroup.position.y = Math.sin(time * 5 + this.phase) * 0.08;
    this.bodyGroup.rotation.z = Math.sin(time * 3.1 + this.phase) * 0.1 + clamp(this.vx * 0.06, -0.25, 0.25);
    if (this.rotor) this.rotor.rotation.y += dt * 14;
    if (this.glow) {
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.3 + 0.12 * Math.sin(time * 8 + this.phase);
    }
  }

  destroy(scene: THREE.Scene): void {
    scene.remove(this.group);
  }
}

export { easeOutCubic };
