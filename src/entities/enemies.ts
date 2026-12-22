import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import {
  WORLD_W, ARENA_LEFT, ARENA_RIGHT, ARENA_GROUND_Y, clamp, lerp, easeOutCubic,
} from '../core/types';
import { stepBody } from '../world/physics';
import { getShadowTexture, getGlowTexture } from '../world/textures';

export type EnemyKind = 'mossling' | 'bloomling' | 'drone';

export interface EnemyContext {
  world: World;
  fx: Effects;
  audio: AudioEngine;
  player: Player;
  onEnemyKilled(kind: EnemyKind, x: number, y: number, crit: boolean): void;
}

function moveToward(v: number, target: number, maxDelta: number): number {
  if (Math.abs(target - v) <= maxDelta) return target;
  return v + Math.sign(target - v) * maxDelta;
}

export class Enemy {
  readonly kind: EnemyKind;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  hw = 0.34;
  h = 0.6;
  grounded = false;
  onPlatform = false;
  alive = true;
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

  constructor(scene: THREE.Scene, kind: EnemyKind, x: number, y: number) {
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.homeX = x;
    this.phase = Math.random() * Math.PI * 2;
    this.hopTimer = 0.5 + Math.random() * 0.9;
    this.patrolDir = Math.random() < 0.5 ? 1 : -1;
    this.contactDamage = kind === 'bloomling' ? 11 : kind === 'drone' ? 9 : 8;
    this.maxHp = kind === 'bloomling' ? 95 : kind === 'drone' ? 55 : 65;
    this.hp = this.maxHp;

    if (kind === 'drone') {
      this.buildDrone();
    } else {
      this.buildCrawler(kind);
    }
    scene.add(this.group);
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

  takeDamage(amount: number, dir: number, crit: boolean, ctx: EnemyContext): boolean {
    if (!this.alive) return false;
    const dmg = Math.round(amount * (crit ? 1.6 : 1));
    this.hp -= dmg;
    this.flash = 0.14;
    if (this.kind === 'drone') {
      this.vx += dir * 3.4;
      this.vy += 1.4;
    } else {
      this.vx = dir * 6.4;
      this.vy = Math.max(this.vy, crit ? 6.6 : 4.8);
      this.grounded = false;
    }
    if (this.hp <= 0) {
      this.alive = false;
      this.group.visible = false;
      const colors = this.kind === 'drone' ? ['#9dffad', '#ffe38c', '#ffffff']
        : this.kind === 'bloomling' ? ['#ff8fd6', '#ffe38c', '#c07aff'] : ['#65de9c', '#b7ffd2', '#ffffff'];
      ctx.fx.burst(this.x, this.y + (this.kind === 'drone' ? 0 : 0.45), { count: 20, colors, speed: 6, life: 0.55, size: 0.2, gravity: 7 });
      ctx.fx.ring(this.x, this.y + (this.kind === 'drone' ? 0 : 0.45), this.kind === 'bloomling' ? '#ff8fd6' : '#7ff4b5', 2.0, 0.4, 0.75);
      this.onEnemyKilledLoot(ctx, crit);
      return true;
    }
    return false;
  }

  private onEnemyKilledLoot(ctx: EnemyContext, crit: boolean): void {
    ctx.onEnemyKilled(this.kind, this.x, this.y + 0.45, crit);
  }

  // Damage before gold/xp is dealt (used by Game for floating numbers).
  previewDamage(amount: number, crit: boolean): number {
    return Math.round(amount * (crit ? 1.6 : 1));
  }

  update(dt: number, time: number, ctx: EnemyContext): void {
    if (!this.alive) return;
    this.visualTime += dt;
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 1.9;
      this.accentMat.emissiveIntensity = 1.7;
    } else {
      this.bodyMat.emissive.copy(this.baseEmissive);
      this.bodyMat.emissiveIntensity = this.baseIntensity;
    }

    if (this.kind === 'drone') {
      this.updateDrone(dt, time, ctx);
    } else {
      this.updateCrawler(dt, time, ctx);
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
    this.x = clamp(this.x + this.vx * dt, ARENA_LEFT + 1.0, ARENA_RIGHT - 1.0);
    this.y = clamp(this.y + this.vy * dt, ARENA_GROUND_Y + 1.2, 38.0);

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
