// Player-side weapon effects: shot projectiles (Ranged, Magic, Rogue throwing), the Summoner's
// minion and the Tinkerer's turrets. All damage goes through Enemy.takeDamage or the extra
// targets (bosses) supplied by the Game each frame.
import * as THREE from 'three';
import type { World } from '../world/world';
import type { Enemy, EnemyContext } from './enemies';
import type { Effects } from '../fx/effects';
import type { AudioEngine } from '../core/audio';

// Bosses and the Desert King are hit through this small adapter built by the Game.
export interface ExtraTarget {
  x: number;
  y: number;
  r: number;
  hit(damage: number, crit: boolean, x: number, y: number): number;
}

export interface ShotOptions {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  critChance: number;
  gravity: number;
  life: number;
  radius: number;
  color: string;
  // Scales with the weapon's skill range bonus.
  rangeMult?: number;
}

interface Shot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  critChance: number;
  gravity: number;
  life: number;
  radius: number;
  color: string;
  mesh: THREE.Mesh;
  glow: THREE.Sprite;
}

interface MinionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  timer: number;
  attackTimer: number;
  damage: number;
  critChance: number;
  interval: number;
  range: number;
  color: string;
  pact: boolean;
  group: THREE.Group;
  glow: THREE.Sprite;
}

interface TurretState {
  x: number;
  y: number;
  timer: number;
  fireTimer: number;
  damage: number;
  critChance: number;
  interval: number;
  range: number;
  color: string;
  explode: boolean;
  group: THREE.Group;
}

interface Explosion { x: number; y: number; damage: number; radius: number; color: string; }

const SHOT_GEO = new THREE.SphereGeometry(1, 10, 8);

function makeGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Arsenal {
  private shots: Shot[] = [];
  private minion: MinionState | null = null;
  private turrets: TurretState[] = [];
  private pending: Explosion[] = [];
  private glowTex: THREE.Texture;
  private shotMats = new Map<string, THREE.MeshBasicMaterial>();

  constructor(private scene: THREE.Scene) {
    this.glowTex = makeGlowTexture();
  }

  clear(): void {
    for (const s of this.shots) { this.scene.remove(s.mesh); this.scene.remove(s.glow); }
    this.shots.length = 0;
    if (this.minion) { this.scene.remove(this.minion.group); this.minion = null; }
    for (const t of this.turrets) this.scene.remove(t.group);
    this.turrets.length = 0;
    this.pending.length = 0;
  }

  hasMinion(): boolean { return this.minion !== null; }
  turretCount(): number { return this.turrets.length; }

  private shotMaterial(color: string): THREE.MeshBasicMaterial {
    let m = this.shotMats.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      this.shotMats.set(color, m);
    }
    return m;
  }

  private makeGlow(color: string, scale: number): THREE.Sprite {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex, color, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    sp.scale.set(scale, scale, 1);
    return sp;
  }

  fireShot(o: ShotOptions): void {
    let s = this.shots.find((x) => !x.active);
    if (!s) {
      if (this.shots.length >= 48) s = this.shots[0];
      else {
        const mesh = new THREE.Mesh(SHOT_GEO, this.shotMaterial(o.color));
        const glow = this.makeGlow(o.color, 1);
        s = { active: false, x: 0, y: 0, vx: 0, vy: 0, damage: 0, critChance: 0, gravity: 0, life: 0, radius: 0.2, color: o.color, mesh, glow };
        this.shots.push(s);
        this.scene.add(mesh);
        this.scene.add(glow);
      }
    }
    s.active = true;
    s.x = o.x; s.y = o.y; s.vx = o.vx; s.vy = o.vy;
    s.damage = o.damage; s.critChance = o.critChance; s.gravity = o.gravity;
    s.life = o.life * (o.rangeMult ?? 1); s.radius = o.radius;
    if (s.color !== o.color) {
      s.color = o.color;
      s.mesh.material = this.shotMaterial(o.color);
      (s.glow.material as THREE.SpriteMaterial).color.set(o.color);
    }
    s.mesh.visible = true; s.glow.visible = true;
    s.mesh.scale.setScalar(o.radius);
    s.glow.scale.set(o.radius * 6, o.radius * 6, 1);
    s.mesh.position.set(o.x, o.y, 0.7);
    s.glow.position.set(o.x, o.y, 0.65);
  }

  // Places the Summoner minion. With Sacrificial Pact, the previous minion explodes first.
  spawnMinion(opts: {
    x: number; y: number; damage: number; critChance: number; duration: number;
    interval: number; range: number; color: string; pact: boolean;
  }): void {
    if (this.minion) {
      if (opts.pact) {
        this.pending.push({ x: this.minion.x, y: this.minion.y, damage: this.minion.damage * 2, radius: 3.5, color: this.minion.color });
      }
      this.scene.remove(this.minion.group);
      this.minion = null;
    }
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({
      color: opts.color, emissive: opts.color, emissiveIntensity: 1.2, roughness: 0.4,
    }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 16), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    group.add(body); group.add(ring);
    const glow = this.makeGlow(opts.color, 1.6);
    group.add(glow);
    group.position.set(opts.x, opts.y, 0.6);
    this.scene.add(group);
    this.minion = {
      x: opts.x, y: opts.y, vx: 0, vy: 0, timer: opts.duration, attackTimer: 0.3,
      damage: opts.damage, critChance: opts.critChance, interval: opts.interval, range: opts.range,
      color: opts.color, group, glow, pact: opts.pact,
    };
  }

  placeTurret(opts: {
    x: number; y: number; damage: number; critChance: number; duration: number;
    interval: number; range: number; color: string; explode: boolean;
  }): void {
    if (this.turrets.length >= 3) {
      const old = this.turrets.shift()!;
      if (old.explode) this.pending.push({ x: old.x, y: old.y + 0.5, damage: old.damage * 3, radius: 3.0, color: old.color });
      this.scene.remove(old.group);
    }
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.44, 0.3, 8), new THREE.MeshStandardMaterial({ color: '#4a4f63', roughness: 0.6, metalness: 0.5 }));
    base.position.y = 0.15;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.45, 6), new THREE.MeshStandardMaterial({ color: '#7c8296', roughness: 0.5, metalness: 0.6 }));
    post.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.34), new THREE.MeshStandardMaterial({
      color: opts.color, emissive: opts.color, emissiveIntensity: 0.9, roughness: 0.4,
    }));
    head.position.y = 0.82;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), new THREE.MeshStandardMaterial({ color: '#d7dbe8', metalness: 0.7, roughness: 0.3 }));
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.28, 0.86, 0);
    group.add(base); group.add(post); group.add(head); group.add(barrel);
    group.position.set(opts.x, opts.y, 0.5);
    this.scene.add(group);
    this.turrets.push({
      x: opts.x, y: opts.y, timer: opts.duration, fireTimer: 0.25,
      damage: opts.damage, critChance: opts.critChance, interval: opts.interval, range: opts.range,
      color: opts.color, explode: opts.explode, group,
    });
  }

  update(
    dt: number, time: number, world: World, enemies: readonly Enemy[], ctx: EnemyContext,
    fx: Effects, audio: AudioEngine, extras: readonly ExtraTarget[], player: { x: number; y: number; facing: number; isDashing(): boolean },
  ): void {
    // Queued minion/turret explosions (Sacrificial Pact, Overclock).
    for (const ex of this.pending) this.explode(ex, enemies, extras, ctx, fx);
    this.pending.length = 0;

    this.updateShots(dt, world, enemies, ctx, fx, audio, extras);
    this.updateMinion(dt, time, enemies, ctx, fx, audio, extras, player);
    this.updateTurrets(dt, time, enemies, ctx, fx, audio, extras, player);
  }

  private explode(ex: Explosion, enemies: readonly Enemy[], extras: readonly ExtraTarget[], ctx: EnemyContext, fx: Effects): void {
    fx.ring(ex.x, ex.y, ex.color, ex.radius, 0.45, 0.9);
    fx.ring(ex.x, ex.y, '#ffffff', ex.radius * 0.6, 0.3, 0.8);
    fx.burst(ex.x, ex.y, { count: 26, colors: [ex.color, '#ffffff', '#ffd36b'], speed: 7, life: 0.5, size: 0.2 });
    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.x - ex.x, dy = e.y + e.h * 0.5 - ex.y;
      if (Math.hypot(dx, dy) > ex.radius + e.hw) continue;
      this.hitEnemy(e, ex.damage, false, Math.sign(dx) || 1, ctx, fx);
    }
    for (const t of extras) {
      if (Math.hypot(t.x - ex.x, t.y - ex.y) <= ex.radius + t.r) {
        this.hitExtra(t, ex.damage, false, ex.x, ex.y, fx);
      }
    }
  }

  private hitEnemy(e: Enemy, damage: number, crit: boolean, dir: number, ctx: EnemyContext, fx: Effects): void {
    const shown = e.previewDamage(damage, crit);
    const dead = e.takeDamage(damage, dir, crit, ctx);
    fx.number(e.x, e.y + e.h + 0.35, `${shown}`, crit ? '#ffd76b' : '#ffffff', crit ? 0.6 : 0.46, crit);
    if (!dead) fx.burst(e.x, e.y + e.h * 0.5, { count: crit ? 10 : 6, colors: [crit ? '#ffd76b' : '#ffffff', '#ffb36b'], speed: 4, life: 0.3, size: 0.14, gravity: 5 });
  }

  private hitExtra(t: ExtraTarget, damage: number, crit: boolean, x: number, y: number, fx: Effects): boolean {
    const dealt = t.hit(damage, crit, x, y);
    if (dealt <= 0) return false;
    fx.number(t.x, t.y + t.r + 0.4, `${Math.round(dealt)}`, crit ? '#ffd76b' : '#ffffff', crit ? 0.6 : 0.46, crit);
    return true;
  }

  private updateShots(
    dt: number, world: World, enemies: readonly Enemy[], ctx: EnemyContext,
    fx: Effects, audio: AudioEngine, extras: readonly ExtraTarget[],
  ): void {
    for (const s of this.shots) {
      if (!s.active) continue;
      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, s.y, 0.7);
      s.glow.position.set(s.x, s.y, 0.65);
      let done = false;
      if (s.life <= 0 || world.blocksShotAt(s.x, s.y)) {
        fx.burst(s.x, s.y, { count: 4, colors: [s.color, '#ffffff'], speed: 2.4, life: 0.22, size: 0.12 });
        done = true;
      }
      if (!done) {
        for (const e of enemies) {
          if (!e.alive) continue;
          const cx = Math.max(e.x - e.hw, Math.min(s.x, e.x + e.hw));
          const cy = Math.max(e.y, Math.min(s.y, e.y + e.h));
          if ((s.x - cx) ** 2 + (s.y - cy) ** 2 > s.radius * s.radius) continue;
          const crit = Math.random() < s.critChance;
          this.hitEnemy(e, s.damage, crit, Math.sign(s.vx) || 1, ctx, fx);
          audio.sfx(crit ? 'crit' : 'hit');
          fx.trail(s.x, s.y, s.color, 0.18, 0.25);
          done = true;
          break;
        }
      }
      if (!done) {
        for (const t of extras) {
          if (Math.hypot(t.x - s.x, t.y - s.y) > t.r + s.radius) continue;
          const crit = Math.random() < s.critChance;
          if (this.hitExtra(t, s.damage, crit, s.x, s.y, fx)) {
            audio.sfx(crit ? 'crit' : 'hit');
            done = true;
            break;
          }
        }
      }
      if (done) {
        s.active = false;
        s.mesh.visible = false;
        s.glow.visible = false;
      }
    }
  }

  private updateMinion(
    dt: number, time: number, enemies: readonly Enemy[], ctx: EnemyContext,
    fx: Effects, audio: AudioEngine, extras: readonly ExtraTarget[], player: { x: number; y: number; facing: number },
  ): void {
    const m = this.minion;
    if (!m) return;
    m.timer -= dt;
    if (m.timer <= 0) {
      if (m.pact) this.pending.push({ x: m.x, y: m.y, damage: m.damage * 2, radius: 3.5, color: m.color });
      fx.ring(m.x, m.y, m.color, 2.2, 0.4, 0.8);
      fx.burst(m.x, m.y, { count: 14, colors: [m.color, '#ffffff'], speed: 4, life: 0.4, size: 0.16 });
      this.scene.remove(m.group);
      this.minion = null;
      return;
    }
    // Hover behind the player.
    const tx = player.x - player.facing * 1.5;
    const ty = player.y + 1.35 + Math.sin(time * 3) * 0.12;
    m.vx += ((tx - m.x) * 14 - m.vx * 5) * dt;
    m.vy += ((ty - m.y) * 14 - m.vy * 5) * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.group.position.set(m.x, m.y, 0.6);
    m.group.rotation.y = time * 2.2;

    m.attackTimer -= dt;
    if (m.attackTimer > 0) return;
    // Find the nearest target near the player.
    let bestE: Enemy | null = null;
    let bestD = m.range;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - player.x, e.y + e.h * 0.5 - (player.y + 0.5));
      if (d < bestD) { bestD = d; bestE = e; }
    }
    let bestT: ExtraTarget | null = null;
    let bestTD = m.range;
    for (const t of extras) {
      const d = Math.hypot(t.x - player.x, t.y - (player.y + 0.5));
      if (d < bestTD && d > 0) { bestTD = d; bestT = t; }
    }
    if (!bestE && !bestT) return;
    m.attackTimer = m.interval;
    const crit = Math.random() < m.critChance;
    if (bestE && (!bestT || bestD <= bestTD)) {
      const ey = bestE.y + bestE.h * 0.55;
      fx.beam(m.x, m.y, bestE.x, ey, m.color, 0.16, 0.09);
      audio.sfx(crit ? 'crit' : 'hit');
      this.hitEnemy(bestE, m.damage, crit, Math.sign(bestE.x - m.x) || 1, ctx, fx);
    } else if (bestT) {
      fx.beam(m.x, m.y, bestT.x, bestT.y, m.color, 0.16, 0.09);
      audio.sfx(crit ? 'crit' : 'hit');
      this.hitExtra(bestT, m.damage, crit, bestT.x, bestT.y, fx);
    }
  }

  private updateTurrets(
    dt: number, _time: number, enemies: readonly Enemy[], ctx: EnemyContext,
    fx: Effects, audio: AudioEngine, extras: readonly ExtraTarget[], player: { x: number; y: number },
  ): void {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.timer -= dt;
      if (t.timer <= 0) {
        if (t.explode) this.pending.push({ x: t.x, y: t.y + 0.5, damage: t.damage * 3, radius: 3.0, color: t.color });
        fx.burst(t.x, t.y + 0.5, { count: 10, colors: [t.color, '#ffffff'], speed: 3, life: 0.35, size: 0.14 });
        this.scene.remove(t.group);
        this.turrets.splice(i, 1);
        continue;
      }
      t.fireTimer -= dt;
      if (t.fireTimer > 0) continue;
      let bestE: Enemy | null = null;
      let bestD = t.range;
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - t.x, e.y + e.h * 0.5 - (t.y + 0.8));
        if (d < bestD) { bestD = d; bestE = e; }
      }
      let bestT: ExtraTarget | null = null;
      let bestTD = t.range;
      for (const ex of extras) {
        const d = Math.hypot(ex.x - t.x, ex.y - (t.y + 0.8));
        if (d < bestTD && d > 0) { bestTD = d; bestT = ex; }
      }
      if (!bestE && !bestT) continue;
      t.fireTimer = t.interval;
      const crit = Math.random() < t.critChance;
      if (bestE && (!bestT || bestD <= bestTD)) {
        fx.beam(t.x, t.y + 0.86, bestE.x, bestE.y + bestE.h * 0.55, t.color, 0.12, 0.07);
        audio.sfx(crit ? 'crit' : 'hit');
        this.hitEnemy(bestE, t.damage, crit, Math.sign(bestE.x - t.x) || 1, ctx, fx);
      } else if (bestT) {
        fx.beam(t.x, t.y + 0.86, bestT.x, bestT.y, t.color, 0.12, 0.07);
        audio.sfx(crit ? 'crit' : 'hit');
        this.hitExtra(bestT, t.damage, crit, bestT.x, bestT.y, fx);
      }
    }
  }
}
