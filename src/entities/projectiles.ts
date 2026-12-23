import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import { ARENA_LEFT, ARENA_RIGHT, ARENA_GROUND_Y, WORLD_W, clamp } from '../core/types';
import { getGlowTexture } from '../world/textures';

export type ProjectileKind = 'spore' | 'radial' | 'despair' | 'thorn' | 'wispbolt' | 'shard' | 'glass';

interface Proj {
  active: boolean;
  kind: ProjectileKind;
  x: number; y: number; vx: number; vy: number;
  r: number; damage: number;
  life: number; fuse: number;
  gravity: number;
  bounces: number;
  age: number;
  trailTimer: number;
  group: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  glow: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
}

export interface ProjectileHooks {
  onPlayerHit(res: 'hit' | 'dead' | 'dodged' | 'ignored' | 'absorbed'): void;
  onDespairExplode(x: number, y: number): void;
  shake(amount: number): void;
  hitstop(sec: number): void;
  // True while the Prismatic Crown relic is forged: living glass shards deal half damage.
  glassWard(): boolean;
}

const POOL_SIZE = 64;

const DEFAULTS: Record<ProjectileKind, { r: number; damage: number; life: number; fuse: number; gravity: number; bounces: number; core: string; glow: string }> = {
  spore: { r: 0.34, damage: 11, life: 6.0, fuse: 0, gravity: 0, bounces: 0, core: '#b5ff84', glow: '#6dff4f' },
  radial: { r: 0.3, damage: 10, life: 5.0, fuse: 0, gravity: 0, bounces: 0, core: '#bdf3ff', glow: '#45c9ff' },
  despair: { r: 0.42, damage: 16, life: 6.0, fuse: 3.0, gravity: 11, bounces: 3, core: '#ffd28a', glow: '#ff6a4a' },
  thorn: { r: 0.2, damage: 8, life: 4.2, fuse: 0, gravity: 0, bounces: 0, core: '#e4ff9c', glow: '#9cff4a' },
  wispbolt: { r: 0.27, damage: 9, life: 5.0, fuse: 0, gravity: 0, bounces: 0, core: '#d6c6ff', glow: '#8f6bff' },
  shard: { r: 0.24, damage: 12, life: 4.5, fuse: 0, gravity: 9, bounces: 0, core: '#ffd89a', glow: '#ff9846' },
  // Living glass: straight-flying shards used by the Desert King and by Glassified desert creatures.
  glass: { r: 0.27, damage: 12, life: 4.5, fuse: 0, gravity: 0, bounces: 0, core: '#e6fdff', glow: '#58e4ff' },
};

function projCore(kind: ProjectileKind): string {
  switch (kind) {
    case 'spore': return '#8cff6a';
    case 'radial': return '#74e2ff';
    case 'despair': return '#ff825c';
    case 'thorn': return '#c9f26a';
    case 'wispbolt': return '#b79cff';
    case 'shard': return '#ffc46b';
    case 'glass': return '#a8f4ff';
  }
}

function projTrail(kind: ProjectileKind): string {
  switch (kind) {
    case 'spore': return '#7dff5b';
    case 'radial': return '#5ad7ff';
    case 'despair': return '#ff7a59';
    case 'thorn': return '#a8e85c';
    case 'wispbolt': return '#9c7dff';
    case 'shard': return '#ff9b4a';
    case 'glass': return '#5fe6ff';
  }
}

export class ProjectileSystem {
  private pool: Proj[] = [];
  private tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(1, 12, 8);
    const glowTex = getGlowTexture();
    for (let i = 0; i < POOL_SIZE; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      const core = new THREE.Mesh(geo, coreMat);
      const glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: '#ffffff', transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const glow = new THREE.Sprite(glowMat);
      group.add(glow, core);
      group.visible = false;
      group.position.z = 1.62;
      scene.add(group);
      this.pool.push({
        active: false, kind: 'spore', x: 0, y: 0, vx: 0, vy: 0, r: 0.3, damage: 10, life: 0, fuse: 0,
        gravity: 0, bounces: 0, age: 0, trailTimer: 0, group, core, coreMat, glow, glowMat,
      });
    }
  }

  spawn(kind: ProjectileKind, x: number, y: number, vx: number, vy: number): void {
    const slot = this.pool.find((p) => !p.active) ?? this.pool[0];
    const d = DEFAULTS[kind];
    slot.active = true;
    slot.kind = kind;
    slot.x = x; slot.y = y; slot.vx = vx; slot.vy = vy;
    slot.r = d.r; slot.damage = d.damage; slot.life = d.life; slot.fuse = d.fuse;
    slot.gravity = d.gravity; slot.bounces = d.bounces; slot.age = 0; slot.trailTimer = 0;
    slot.coreMat.color.set(d.core);
    slot.glowMat.color.set(d.glow);
    slot.core.scale.setScalar(d.r * 0.72);
    slot.glow.scale.set(d.r * 5.2, d.r * 5.2, 1);
    slot.group.visible = true;
    slot.group.position.set(x, y, 1.62);
  }

  private kill(p: Proj, fx?: Effects, color?: string): void {
    p.active = false;
    p.group.visible = false;
    if (color && fx) fx.burst(p.x, p.y, { count: 5, colors: [color, '#ffffff'], speed: 3, life: 0.3, size: 0.14 });
  }

  activeCount(): number {
    return this.pool.reduce((n, p) => n + (p.active ? 1 : 0), 0);
  }

  clear(silent = true): void {
    for (const p of this.pool) {
      p.active = false;
      p.group.visible = false;
    }
    void silent;
  }

  update(dt: number, time: number, world: World, player: Player, fx: Effects, audio: AudioEngine, hooks: ProjectileHooks): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      p.life -= dt;

      // Desperation orb pulsing and fuse
      if (p.kind === 'despair') {
        p.fuse -= dt;
        const fuseLeft = Math.max(0, p.fuse);
        const nearing = fuseLeft < 0.9;
        const pulse = 0.5 + 0.5 * Math.sin(time * (nearing ? 26 : 9) + p.x * 2.1);
        slotSetDespair(p, pulse, nearing);
        if (p.fuse <= 0) {
          this.explodeDespair(p, player, fx, audio, hooks);
          continue;
        }
      }

      p.vy -= p.gravity * dt;
      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;

      // Arena bounds for bouncing orbs
      if (p.kind === 'despair') {
        const floorY = ARENA_GROUND_Y + p.r;
        const ceilY = 39.2;
        let bounced = false;
        if (ny - p.r <= floorY && p.vy < 0) {
          p.y = floorY + p.r;
          p.vy = Math.abs(p.vy) * 0.84 + 0.6;
          p.vx *= 0.96;
          p.bounces--;
          bounced = true;
          fx.ring(p.x, ARENA_GROUND_Y + 0.1, '#ff8a5c', 0.9, 0.25, 0.5);
        } else if (ny + p.r >= ceilY && p.vy > 0) {
          p.y = ceilY - p.r;
          p.vy = -Math.abs(p.vy) * 0.7;
          bounced = true;
        }
        if (nx - p.r <= ARENA_LEFT + 0.3 && p.vx < 0) { p.vx = Math.abs(p.vx) * 0.86; bounced = true; p.x = ARENA_LEFT + 0.3 + p.r; }
        else if (nx + p.r >= ARENA_RIGHT - 0.3 && p.vx > 0) { p.vx = -Math.abs(p.vx) * 0.86; bounced = true; p.x = ARENA_RIGHT - 0.3 - p.r; }
        if (!bounced) { p.x = nx; p.y = ny; }
        if (p.bounces <= 0) {
          // Still explodes when the fuse ends; just settles under gravity.
          p.vx *= Math.exp(-4 * dt);
          p.vy = Math.max(p.vy - 10 * dt, -3);
        }
      } else {
        p.x = nx; p.y = ny;
        // Straight projectiles burst on solid terrain and on trees (trunks and canopies give cover).
        const solidHit = world.blocksShotAt(p.x, p.y)
          || world.blocksShotAt(p.x + Math.sign(p.vx) * p.r * 0.7, p.y + Math.sign(p.vy) * p.r * 0.7);
        if (solidHit) {
          const c = projCore(p.kind);
          fx.burst(p.x, p.y, { count: 6, colors: [c, '#ffffff'], speed: 2.5, life: 0.28, size: 0.15 });
          this.kill(p);
          continue;
        }
      }

      if (p.life <= 0 || p.x < 1 || p.x > WORLD_W - 1) {
        this.kill(p);
        continue;
      }

      // Player collision (desperation orbs only hurt through their explosion)
      if (p.kind !== 'despair' && !player.dead) {
        const dx = player.centerX - p.x;
        const dy = player.centerY - p.y;
        const rr = p.r + 0.34;
        if (dx * dx + dy * dy < rr * rr) {
          const warded = p.kind === 'glass' && hooks.glassWard();
          const res = player.takeDamage(warded ? Math.max(1, Math.round(p.damage * 0.5)) : p.damage, p.x);
          if (res === 'dodged') {
            const c = projCore(p.kind);
            fx.burst(p.x, p.y, { count: 10, colors: [c, '#ffffff', '#7ff7ff'], speed: 4.5, life: 0.35, size: 0.16 });
            fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            audio.sfx('dashDing');
            this.kill(p);
            hooks.onPlayerHit(res);
            continue;
          } else if (res === 'hit' || res === 'dead') {
            const c = projCore(p.kind);
            fx.burst(p.x, p.y, { count: 8, colors: [c, '#ffffff'], speed: 3.5, life: 0.3, size: 0.16 });
            if (warded) {
              // Put the tag on the far side of the player from the shard's origin, clear of "-6" and the attacker's loot popups.
              const side = p.vx > 0 ? 1 : -1;
              fx.number(player.x + side * 0.5, player.y + 1.85, 'WARDED', '#9ff4ff', 0.34);
              fx.ring(player.x, player.y + 0.85, '#9ff4ff', 1.3, 0.25, 0.7);
            }
            hooks.shake(0.28);
            this.kill(p);
            hooks.onPlayerHit(res);
            continue;
          } else if (res === 'absorbed') {
            // The Aegis shield broke the projectile; remove it so it cannot hit again on the next frame.
            const c = projCore(p.kind);
            fx.burst(p.x, p.y, { count: 8, colors: ['#ffe08a', c, '#ffffff'], speed: 3.5, life: 0.3, size: 0.16 });
            this.kill(p);
            hooks.onPlayerHit(res);
            continue;
          } else {
            hooks.onPlayerHit(res);
          }
        }
      }

      // Trail particles and transforms
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = 0.045;
        fx.trail(p.x + (Math.random() - 0.5) * p.r, p.y + (Math.random() - 0.5) * p.r, projTrail(p.kind), p.r * 0.75, 0.3);
      }
      p.group.position.set(p.x, p.y, 1.62);
      p.group.rotation.z += dt * (p.kind === 'despair' ? 2.5 : 5);
      p.group.rotation.x += dt * 1.6;
    }
  }

  private explodeDespair(p: Proj, player: Player, fx: Effects, audio: AudioEngine, hooks: ProjectileHooks): void {
    const radius = 1.85;
    fx.ring(p.x, p.y, '#ff825c', radius * 1.55, 0.42, 0.95);
    fx.ring(p.x, p.y, '#ffe6a6', radius, 0.32, 0.8);
    fx.burst(p.x, p.y, { count: 24, colors: ['#ff7a4a', '#ffd36b', '#ffffff'], speed: 8.5, life: 0.55, size: 0.24, gravity: 3, drag: 2.2 });
    audio.sfx('explosion');
    hooks.shake(0.34);
    hooks.onDespairExplode(p.x, p.y);
    if (!player.dead) {
      const dx = player.centerX - p.x;
      const dy = player.centerY - p.y;
      if (dx * dx + dy * dy < (radius + 0.15) * (radius + 0.15)) {
        const res = player.takeDamage(p.damage, p.x);
        if (res === 'dodged') {
          fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
          audio.sfx('dashDing');
        }
        hooks.onPlayerHit(res);
      }
    }
    this.kill(p);
  }
}

function slotSetDespair(p: Proj, pulse: number, nearing: boolean): void {
  const freq = nearing ? 22 : 9;
  void freq;
  if (nearing) {
    p.coreMat.color.set('#fff6d8');
    p.glowMat.color.setRGB(1.0, 0.42 + pulse * 0.35, 0.25 + pulse * 0.25);
    const s = 1.0 + pulse * 0.28;
    p.core.scale.setScalar(p.r * 0.72 * s);
    p.glow.scale.set(p.r * 5.2 * (1.1 + pulse * 0.35), p.r * 5.2 * (1.1 + pulse * 0.35), 1);
  } else {
    p.coreMat.color.set('#ffd28a');
    p.glowMat.color.set('#ff6a4a');
    p.core.scale.setScalar(p.r * 0.72);
    p.glow.scale.set(p.r * 5.2, p.r * 5.2, 1);
  }
}
