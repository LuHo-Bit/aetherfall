import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import type { ProjectileSystem } from './projectiles';
import {
  WORLD_ENGINE_MAX_HP, WORLD_W, WORLD_H, clamp, lerp, damp, easeOutCubic, rowTopY, yToRow,
} from '../core/types';
import { makeGlowSprite } from '../world/textures';

// The World Engine: the machine buried in the Core that kept the cosmic horrors sealed.
// It is summoned anywhere with an Engine Sigil, hovers over any terrain and runs three phases:
// missile fans and ground shock (I), sweeping charges and radial rings (II), and a locked
// sweeping beam (III). Its exposed core is a weak point that takes double damage.
export type EngineState = 'dormant' | 'intro' | 'idle' | 'telegraph' | 'active' | 'recover' | 'transition' | 'dead';
type EngineAttack = 'missiles' | 'quake' | 'sweep' | 'ring' | 'beam';

export interface EngineHooks {
  onIntroStart(): void;
  onPhaseChange(phase: number): void;
  onDefeated(): void;
  shake(amount: number): void;
  hitstop(sec: number): void;
}

const ATTACKS: Record<EngineAttack, { tele: number; active: number; recover: number }> = {
  missiles: { tele: 0.76, active: 0.86, recover: 0.5 },
  quake: { tele: 0.95, active: 0.58, recover: 0.5 },
  sweep: { tele: 0.84, active: 1.5, recover: 0.62 },
  ring: { tele: 0.76, active: 0.46, recover: 0.46 },
  beam: { tele: 1.42, active: 1.15, recover: 0.66 },
};

const CYCLES: Record<number, EngineAttack[]> = {
  1: ['missiles', 'quake', 'missiles', 'ring'],
  2: ['sweep', 'ring', 'missiles', 'sweep', 'quake'],
  3: ['beam', 'ring', 'sweep', 'beam', 'quake'],
};

const PHASE_COLORS = ['#ffb15c', '#ff7a4a', '#ff4d8f'];

export const ENGINE_PHASE_LABELS: Record<number, string> = {
  1: 'PHASE I — THE SEAL HOLDS',
  2: 'PHASE II — THE SEAL CRACKS',
  3: 'PHASE III — THE SEAL BREAKS',
};

// The Engine floats low enough that a jump reaches the core (the final boss must be hittable on the ground).
const HOVER_OFFSET = 3.4;
const BOUND_LEFT = 4;
const BOUND_RIGHT = WORLD_W - 4;
const QUAKE_OFFSET = 4.4;

export class WorldEngine {
  readonly group = new THREE.Group();
  state: EngineState = 'dormant';
  hp = WORLD_ENGINE_MAX_HP;
  readonly maxHp = WORLD_ENGINE_MAX_HP;
  phase = 1;
  x = 0;
  y = 0;
  stateTime = 0;
  currentAttack: EngineAttack | null = null;

  private hooks: EngineHooks | null = null;
  private groundY = 105;
  private summonX = 0;
  private cyclePos = 0;
  private activeDur = 1;
  private fired = 0;
  private attackFired = false;
  private dashHit = false;
  private dashDir: 1 | -1 = 1;
  private laneY = 0;
  private aimAngle = 0;
  private beamAngle = 0;
  private laserLocked = false;
  private sweepStart = 0;
  private sweepEnd = 0;
  private quakeXs: number[] = [0, 1, 2];
  private flashTimer = 0;
  private time = 0;

  // Visuals
  private body = new THREE.Group();
  private coreMat!: THREE.MeshBasicMaterial;
  private coreGlowMat!: THREE.SpriteMaterial;
  private coreGlow!: THREE.Sprite;
  private plateMat!: THREE.MeshStandardMaterial;
  private ringA!: THREE.Mesh;
  private ringB!: THREE.Mesh;
  private ringC!: THREE.Mesh;
  private ventGlowMat!: THREE.MeshBasicMaterial;
  private aura!: THREE.Sprite;
  private auraMat!: THREE.SpriteMaterial;
  private spikeGroup = new THREE.Group();
  private hitFlashMat!: THREE.MeshBasicMaterial;

  // Hazards
  private aimGroup = new THREE.Group();
  private aimMesh!: THREE.Mesh;
  private aimGlow!: THREE.Mesh;
  private aimMat!: THREE.MeshBasicMaterial;
  private aimGlowMat!: THREE.MeshBasicMaterial;
  private quakeGroup = new THREE.Group();
  private quakeWarn: { col: THREE.Mesh; zone: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private quakeColMat!: THREE.MeshBasicMaterial;
  private quakeZoneMat!: THREE.MeshBasicMaterial;
  private quakeGlowMat!: THREE.MeshBasicMaterial;
  private quakePillarGroup = new THREE.Group();
  private quakePillars: THREE.Mesh[] = [];
  private sweepGroup = new THREE.Group();
  private sweepLane!: THREE.Mesh;
  private sweepLine!: THREE.Mesh;
  private sweepLaneMat!: THREE.MeshBasicMaterial;
  private sweepLineMat!: THREE.MeshBasicMaterial;
  private sightGroup = new THREE.Group();
  private sightCore!: THREE.Mesh;
  private sightCoreMat!: THREE.MeshBasicMaterial;
  private sightGlowMat!: THREE.MeshBasicMaterial;
  private beamGroup = new THREE.Group();
  private beamMid!: THREE.Mesh;
  private beamOuterMat!: THREE.MeshBasicMaterial;
  private beamMidMat!: THREE.MeshBasicMaterial;

  constructor(
    private scene: THREE.Scene,
    private audio: AudioEngine,
    private fx: Effects,
    private projectiles: ProjectileSystem,
  ) {
    this.buildVisuals();
    this.buildHazards();
    scene.add(this.group);
    this.group.visible = false;
    this.applyPhase(1);
  }

  // ---------- Visual construction ----------

  private buildVisuals(): void {
    this.aura = makeGlowSprite(PHASE_COLORS[0], 8.2, 0.18);
    this.aura.position.set(0, 0, -0.7);
    this.group.add(this.aura);
    this.auraMat = this.aura.material as THREE.SpriteMaterial;

    this.group.add(this.body);
    const hull = new THREE.MeshStandardMaterial({
      color: '#3a3440', roughness: 0.42, metalness: 0.72, emissive: '#1a1014', emissiveIntensity: 0.45, flatShading: true,
    });
    this.plateMat = new THREE.MeshStandardMaterial({
      color: '#5c4a48', roughness: 0.34, metalness: 0.78, emissive: '#2a1410', emissiveIntensity: 0.5, flatShading: true,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: '#b9834a', roughness: 0.3, metalness: 0.8, emissive: '#4a2a0c', emissiveIntensity: 0.55,
    });
    this.coreMat = new THREE.MeshBasicMaterial({ color: PHASE_COLORS[0], toneMapped: false });
    this.ventGlowMat = new THREE.MeshBasicMaterial({ color: PHASE_COLORS[0], toneMapped: false });

    // Main hull: a faceted sphere inside an armored shell.
    this.body.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.72, 1), hull));

    // Armor plates clamped over the hull.
    const plateAngles = [0.35, 1.65, 2.95, 4.25, 5.55];
    for (const a of plateAngles) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 1.05), this.plateMat);
      plate.position.set(Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0);
      plate.rotation.z = a;
      this.body.add(plate);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), brass);
      bolt.position.set(Math.cos(a) * 2.05, Math.sin(a) * 2.05, 0.36);
      this.body.add(bolt);
    }

    // The exposed core at the centre: the weak point.
    const socket = new THREE.Mesh(new THREE.CircleGeometry(0.85, 26), new THREE.MeshBasicMaterial({ color: '#160e14', toneMapped: false }));
    socket.position.z = 1.5;
    this.body.add(socket);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.13, 10, 34), brass);
    ring.position.z = 1.5;
    this.body.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.6, 30), this.coreMat);
    core.position.z = 1.56;
    this.body.add(core);
    this.coreGlow = makeGlowSprite(PHASE_COLORS[0], 3.6, 0.5);
    this.coreGlow.position.set(0, 0, 1.72);
    this.coreGlowMat = this.coreGlow.material as THREE.SpriteMaterial;
    this.body.add(this.coreGlow);

    // Gyroscope rings.
    this.ringA = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.07, 8, 58), brass);
    this.ringA.rotation.set(1.0, 0.25, 0);
    this.ringB = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.045, 8, 58), hull);
    this.ringB.rotation.set(-0.45, 0.95, 0.2);
    this.ringC = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.055, 8, 50), this.plateMat);
    this.ringC.rotation.set(0.2, -0.7, 0.9);
    this.body.add(this.ringA, this.ringB, this.ringC);

    // Exhausts: four nozzles at the back that glow with the phase colour.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const nx = Math.cos(a) * 1.35, ny = Math.sin(a) * 1.0;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.55, 8), hull);
      nozzle.position.set(nx, ny, -1.55);
      nozzle.rotation.x = Math.PI / 2;
      this.body.add(nozzle);
      const vent = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), this.ventGlowMat);
      vent.position.set(nx, ny, -1.85);
      vent.rotation.y = Math.PI;
      this.body.add(vent);
    }

    // Phase III: a crown of cracked shards around the core.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.6, 4), this.coreMat);
      spike.position.set(Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0.4);
      spike.rotation.z = a - Math.PI / 2;
      this.spikeGroup.add(spike);
    }
    this.spikeGroup.visible = false;
    this.body.add(this.spikeGroup);

    this.hitFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(1.85, 18, 12), this.hitFlashMat));
    this.group.position.set(this.x, this.y, 0.78);
  }

  private makeAnchoredPlane(color: string, opacity: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      depthWrite: false, depthTest: false, toneMapped: false,
    });
    const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 15;
    return { mesh, mat };
  }

  private buildHazards(): void {
    // Missile aim line
    const aim = this.makeAnchoredPlane('#ffbe7a', 0.62);
    this.aimMesh = aim.mesh;
    this.aimMat = aim.mat;
    this.aimMesh.scale.set(40, 0.07, 1);
    this.aimMesh.renderOrder = 16;
    const aimGlow = this.makeAnchoredPlane('#ff9a4a', 0.18);
    this.aimGlow = aimGlow.mesh;
    this.aimGlowMat = aimGlow.mat;
    this.aimGlow.scale.set(40, 0.3, 1);
    this.aimGroup.add(this.aimGlow, this.aimMesh);
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    // Ground shock: three columns with floor zones and erupting pillars.
    this.quakeColMat = new THREE.MeshBasicMaterial({ color: '#ff8a5a', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.quakeZoneMat = new THREE.MeshBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.quakeGlowMat = new THREE.MeshBasicMaterial({ color: '#ffb78a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 3; i++) {
      const col = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.quakeColMat);
      col.renderOrder = 14;
      const zone = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.24), this.quakeZoneMat);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.9), this.quakeGlowMat);
      this.quakeGroup.add(glow, zone, col);
      this.quakeWarn.push({ col, zone, glow });
    }
    this.quakeGroup.visible = false;
    this.scene.add(this.quakeGroup);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#ffb15c', emissive: '#ff6a2a', emissiveIntensity: 1.2, roughness: 0.35, metalness: 0.35, flatShading: true,
    });
    for (let i = 0; i < 3; i++) {
      const pillar = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0), pillarMat);
      pillar.visible = false;
      this.quakePillarGroup.add(pillar);
      this.quakePillars.push(pillar);
    }
    this.quakePillarGroup.visible = false;
    this.scene.add(this.quakePillarGroup);

    // Charge lane
    this.sweepLaneMat = new THREE.MeshBasicMaterial({ color: '#ff7a4a', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.sweepLane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sweepLaneMat);
    this.sweepLane.renderOrder = 14;
    this.sweepLineMat = new THREE.MeshBasicMaterial({ color: '#ffd0a0', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.sweepLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sweepLineMat);
    this.sweepLine.renderOrder = 14;
    this.sweepGroup.add(this.sweepLane, this.sweepLine);
    this.sweepGroup.visible = false;
    this.scene.add(this.sweepGroup);

    // Beam sight
    const sight = this.makeAnchoredPlane('#ff3652', 0.9);
    this.sightCore = sight.mesh;
    this.sightCoreMat = sight.mat;
    this.sightCore.scale.set(42, 0.075, 1);
    this.sightCore.renderOrder = 16;
    const sightGlow = this.makeAnchoredPlane('#ff2f7f', 0.22);
    this.sightGlowMat = sightGlow.mat;
    sightGlow.mesh.scale.set(42, 0.28, 1);
    this.sightGroup.add(sightGlow.mesh, this.sightCore);
    this.sightGroup.visible = false;
    this.scene.add(this.sightGroup);

    // Beam body
    const outer = this.makeAnchoredPlane('#ff2f7f', 0.34);
    this.beamOuterMat = outer.mat;
    outer.mesh.scale.set(42, 1.3, 1);
    outer.mesh.renderOrder = 17;
    const mid = this.makeAnchoredPlane('#ff7be6', 0.95);
    this.beamMid = mid.mesh;
    this.beamMidMat = mid.mat;
    this.beamMid.scale.set(42, 0.6, 1);
    this.beamMid.renderOrder = 18;
    const core = this.makeAnchoredPlane('#fff4ff', 1);
    core.mesh.scale.set(42, 0.2, 1);
    core.mesh.renderOrder = 19;
    this.beamGroup.add(outer.mesh, this.beamMid, core.mesh);
    this.beamGroup.visible = false;
    this.scene.add(this.beamGroup);
  }

  // ---------- State helpers ----------

  isVulnerable(): boolean {
    return this.state === 'idle' || this.state === 'telegraph' || this.state === 'active' || this.state === 'recover';
  }

  isFightActive(): boolean {
    return this.state !== 'dormant' && this.state !== 'dead';
  }

  isDormant(): boolean { return this.state === 'dormant'; }

  hpRatio(): number { return this.hp / this.maxHp; }

  private get hoverY(): number { return this.groundY + HOVER_OFFSET; }

  resetDormant(): void {
    this.state = 'dormant';
    this.hp = this.maxHp;
    this.phase = 1;
    this.stateTime = 0;
    this.currentAttack = null;
    this.cyclePos = 0;
    this.x = 0;
    this.y = 0;
    this.summonX = 0;
    this.group.visible = false;
    this.group.scale.setScalar(1);
    this.group.rotation.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.flashTimer = 0;
    this.clearHazards();
    this.applyPhase(1);
  }

  setDefeated(): void {
    this.state = 'dead';
    this.hp = 0;
    this.stateTime = 99;
    this.group.visible = false;
    this.clearHazards();
  }

  // Summons the World Engine at (x, groundY). Like the Warden, it can be called anywhere.
  startFight(hooks: EngineHooks, x: number, groundY: number): void {
    if (this.state !== 'dormant') return;
    this.hooks = hooks;
    this.hp = this.maxHp;
    this.phase = 1;
    this.cyclePos = 0;
    this.currentAttack = null;
    this.state = 'intro';
    this.stateTime = 0;
    this.flashTimer = 0;
    this.summonX = clamp(x, BOUND_LEFT, BOUND_RIGHT);
    this.x = this.summonX;
    this.groundY = groundY;
    this.laneY = this.groundY + HOVER_OFFSET;
    this.y = this.hoverY + 0.4;
    this.group.position.set(this.x, this.y, 0.78);
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.body.rotation.set(0, 0, 0);
    this.applyPhase(1);
    this.clearHazards();
    hooks.onIntroStart();
  }

  private groundUnder(world: World, x: number, y: number): number {
    const col = Math.floor(clamp(x, 1, WORLD_W - 2));
    const startRow = Math.max(0, yToRow(y + 1.0));
    for (let row = startRow; row < Math.min(WORLD_H, startRow + 40); row++) {
      if (world.isSolid(col, row) || world.isPlatform(col, row)) return rowTopY(row);
    }
    return y - 1.35;
  }

  // ---------- Damage ----------

  tryMelee(x0: number, x1: number, y0: number, y1: number): { weak: boolean; x: number; y: number } | null {
    if (!this.isVulnerable()) return null;
    const cx = clamp(this.x, x0, x1);
    const cy = clamp(this.y, y0, y1);
    if (Math.hypot(cx - this.x, cy - this.y) > 2.0) return null;
    const weak = Math.hypot(cx - this.x, cy - this.y) < 1.0;
    return { weak, x: cx, y: cy };
  }

  takeDamage(baseAmount: number, weak: boolean, crit: boolean, hooks: EngineHooks): { dealt: number; died: boolean } {
    if (!this.isVulnerable()) return { dealt: 0, died: false };
    const dealt = Math.round(baseAmount * (weak ? 2 : 1) * (crit ? 1.6 : 1));
    this.hp = Math.max(0, this.hp - dealt);
    this.flashTimer = 0.14;
    hooks.hitstop(0.055);
    hooks.shake(weak ? 0.28 : 0.16);
    if (this.hp <= 0) {
      this.die(hooks);
      return { dealt, died: true };
    }
    const ratio = this.hp / this.maxHp;
    const targetPhase: 1 | 2 | 3 = ratio <= 0.3 ? 3 : ratio <= 0.65 ? 2 : 1;
    if (targetPhase > this.phase) this.enterTransition(targetPhase as 2 | 3);
    return { dealt, died: false };
  }

  private enterTransition(target: 2 | 3): void {
    this.phase = target;
    this.state = 'transition';
    this.stateTime = 0;
    this.cyclePos = 0;
    this.currentAttack = null;
    this.clearHazards();
    this.projectiles.clear(true);
    this.applyPhase(target);
    const color = PHASE_COLORS[target - 1];
    this.fx.ring(this.x, this.y, color, 8.5, 0.9, 1);
    this.fx.ring(this.x, this.y, '#ffffff', 4.6, 0.55, 0.8);
    this.fx.burst(this.x, this.y, { count: 48, colors: [color, '#ffffff', '#ffd36b'], speed: 13, life: 0.9, size: 0.3, drag: 1.5 });
    this.audio.sfx('phase');
    this.hooks?.onPhaseChange(target);
  }

  private die(hooks: EngineHooks): void {
    this.state = 'dead';
    this.stateTime = 0;
    this.currentAttack = null;
    this.clearHazards();
    this.projectiles.clear(true);
    this.fx.ring(this.x, this.y, '#ffd36b', 10, 1, 1);
    this.fx.ring(this.x, this.y, '#ff4d8f', 6, 0.65, 0.9);
    this.fx.burst(this.x, this.y, { count: 72, colors: ['#ffb15c', '#ff4d8f', '#ffd36b', '#ffffff'], speed: 14, life: 1.1, size: 0.34, drag: 1.3, gravity: 3 });
    this.audio.sfx('explosion');
    hooks.shake(0.9);
    hooks.onDefeated();
  }

  private applyPhase(phase: number): void {
    const color = PHASE_COLORS[phase - 1];
    this.coreMat.color.set(color);
    this.ventGlowMat.color.set(color);
    this.spikeGroup.visible = phase >= 3;
    this.plateMat.emissiveIntensity = phase >= 3 ? 0.85 : phase === 2 ? 0.65 : 0.5;
  }

  // ---------- Hazards ----------

  private clearHazards(): void {
    this.aimGroup.visible = false;
    this.quakeGroup.visible = false;
    this.quakePillarGroup.visible = false;
    this.sweepGroup.visible = false;
    this.sightGroup.visible = false;
    this.beamGroup.visible = false;
  }

  private get phaseSpeed(): number { return this.phase === 1 ? 1 : this.phase === 2 ? 1.18 : 1.4; }

  private get charge(): number {
    if (this.state === 'telegraph' && this.currentAttack) return clamp(this.stateTime / ATTACKS[this.currentAttack].tele, 0, 1);
    if (this.state === 'intro') return clamp(this.stateTime / 1.9, 0, 1);
    if (this.state === 'transition') return 0.7 + 0.3 * Math.sin(this.stateTime * 13);
    return 0;
  }

  private startAttack(player: Player): void {
    const cycle = CYCLES[this.phase] ?? CYCLES[1];
    const name = cycle[this.cyclePos % cycle.length];
    this.cyclePos++;
    this.currentAttack = name;
    this.state = 'telegraph';
    this.stateTime = 0;
    this.fired = 0;
    this.attackFired = false;
    this.dashHit = false;
    this.laserLocked = false;
    if (name === 'missiles') {
      this.aimAngle = Math.atan2(player.centerY - this.y, player.centerX - this.x);
    } else if (name === 'sweep') {
      let dir: 1 | -1 = player.centerX >= this.x ? 1 : -1;
      if (this.x + dir * 6 > BOUND_RIGHT - 3 || this.x + dir * 6 < BOUND_LEFT + 3) dir = dir === 1 ? -1 : 1;
      this.dashDir = dir;
      this.laneY = this.y;
    } else if (name === 'quake') {
      const qx = clamp(player.centerX, BOUND_LEFT + 3, BOUND_RIGHT - 3);
      this.quakeXs = [
        clamp(qx - QUAKE_OFFSET, BOUND_LEFT + 2, BOUND_RIGHT - 2),
        qx,
        clamp(qx + QUAKE_OFFSET, BOUND_LEFT + 2, BOUND_RIGHT - 2),
      ];
    } else if (name === 'beam') {
      this.aimAngle = Math.atan2(player.centerY - this.y, player.centerX - this.x);
    }
  }

  private beginActive(): void {
    const name = this.currentAttack!;
    this.state = 'active';
    this.stateTime = 0;
    this.fired = 0;
    this.attackFired = false;
    this.dashHit = false;
    this.activeDur = ATTACKS[name].active;
    const hooks = this.hooks;
    if (name === 'beam') {
      this.sweepStart = this.aimAngle;
      const rightSide = Math.cos(this.aimAngle) >= 0;
      this.sweepEnd = this.sweepStart + (rightSide ? -1.5 : 1.5);
      this.beamAngle = this.sweepStart;
      this.audio.sfx('laser');
      this.fx.ring(this.x, this.y, '#ff5bd8', 3.8, 0.42, 0.75);
      hooks?.shake(0.2);
    } else if (name === 'sweep') {
      this.activeDur = 1.5;
      this.audio.sfx('dash');
      this.fx.ring(this.x, this.y, '#ff8a5a', 3.2, 0.35, 0.6);
    } else if (name === 'quake') {
      this.audio.sfx('slam');
    } else {
      this.audio.sfx('shoot');
      hooks?.shake(0.12);
    }
  }

  private endActive(): void {
    this.beamGroup.visible = false;
    this.sweepGroup.visible = false;
    this.state = 'recover';
    this.stateTime = 0;
  }

  private updateTelegraph(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const tele = ATTACKS[name].tele;
    if (name === 'beam' && !this.laserLocked) {
      this.aimAngle = Math.atan2(player.centerY - this.y, player.centerX - this.x);
      if (this.stateTime >= tele - 0.55) this.laserLocked = true;
    } else if (name === 'missiles' && this.stateTime < tele - 0.28) {
      this.aimAngle = Math.atan2(player.centerY - this.y, player.centerX - this.x);
    } else if (name === 'sweep') {
      this.y = damp(this.y, this.laneY, 30, dt);
    }
    if (this.stateTime >= tele) this.beginActive();
  }

  private updateActive(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const hooks = this.hooks;
    if (!hooks) return;
    const ground = this.groundY;
    if (name === 'missiles') {
      const waves = this.phase >= 3 ? [0, 0.24, 0.48] : this.phase === 2 ? [0, 0.3] : [0];
      const count = this.phase >= 3 ? 9 : 7;
      while (this.fired < waves.length && this.stateTime >= waves[this.fired]) {
        const base = this.aimAngle;
        for (let i = 0; i < count; i++) {
          const a = base + (i - (count - 1) / 2) * 0.12;
          const sx = this.x + Math.cos(a) * 1.8, sy = this.y + Math.sin(a) * 1.8;
          this.projectiles.spawn('radial', sx, sy, Math.cos(a) * 9.5, Math.sin(a) * 9.5);
          this.fx.burst(sx, sy, { count: 4, colors: ['#ffd0a0', '#ffffff'], speed: 3, life: 0.24, size: 0.14, angle: a, spread: 1.0 });
        }
        this.audio.sfx('shoot');
        this.fx.ring(this.x + Math.cos(base) * 1.8, this.y + Math.sin(base) * 1.8, '#ffb15c', 1.7, 0.28, 0.6);
        hooks.shake(0.1);
        this.fired++;
      }
    } else if (name === 'ring') {
      if (!this.attackFired) {
        const count = this.phase >= 3 ? 14 : 10;
        const offset = (this.cyclePos % 2) * (Math.PI / count);
        const speed = this.phase >= 3 ? 6.0 : 5.4;
        for (let i = 0; i < count; i++) {
          const a = offset + (i / count) * Math.PI * 2;
          this.projectiles.spawn('radial', this.x + Math.cos(a) * 1.8, this.y + Math.sin(a) * 1.8, Math.cos(a) * speed, Math.sin(a) * speed);
        }
        this.attackFired = true;
        this.audio.sfx('shoot');
        this.fx.ring(this.x, this.y, '#ffd36b', 3.4, 0.38, 0.75);
        hooks.shake(0.14);
      }
    } else if (name === 'sweep') {
      this.x = clamp(this.x + this.dashDir * 24 * dt, BOUND_LEFT + 2.5, BOUND_RIGHT - 2.5);
      this.body.rotation.z = this.dashDir * -0.12;
      this.fx.trail(this.x - this.dashDir * 1.4, this.y + (Math.random() - 0.5) * 1.8, '#ffb15c', 0.36, 0.35);
      this.fx.trail(this.x - this.dashDir * 1.8, this.y + (Math.random() - 0.5) * 1.4, '#ff4d5a', 0.22, 0.3);
      if (!this.dashHit && !player.dead) {
        if (Math.abs(player.centerX - this.x) < 1.95 && Math.abs(player.centerY - this.y) < 2.0) {
          const res = player.takeDamage(20, this.x);
          if (res === 'dodged') {
            this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            this.audio.sfx('dashDing');
          } else if (res === 'hit' || res === 'dead') {
            this.dashHit = true;
            this.fx.burst(player.centerX, player.centerY, { count: 12, colors: ['#ff8a5a', '#ffffff'], speed: 5, life: 0.4, size: 0.2 });
            hooks.shake(0.45);
          }
        }
      }
      const atEdge = this.dashDir > 0 ? this.x >= BOUND_RIGHT - 2.55 : this.x <= BOUND_LEFT + 2.55;
      if (atEdge) this.endActive();
    } else if (name === 'quake') {
      if (!this.attackFired && this.stateTime >= 0.06) {
        this.attackFired = true;
        let hit = false;
        for (const qx of this.quakeXs) {
          this.fx.ring(qx, ground + 0.15, '#ffb15c', 3.6, 0.5, 0.9);
          this.fx.ring(qx, ground + 0.2, '#ff4d5a', 2.2, 0.4, 0.7);
          this.fx.burst(qx, ground + 0.2, { count: 24, colors: ['#ffb15c', '#ff4d5a', '#6b4a35', '#ffffff'], speed: 8, life: 0.65, size: 0.22, angle: Math.PI / 2, spread: 2.4, gravity: 14 });
          if (!hit && !player.dead && player.y < ground + 2.1 && Math.abs(player.centerX - qx) < 1.4) {
            const res = player.takeDamage(18, qx);
            if (res === 'dodged') {
              this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
              this.audio.sfx('dashDing');
            } else if (res === 'hit' || res === 'dead') {
              hit = true;
            }
          }
        }
        this.audio.sfx('slam');
        hooks.shake(0.55);
      }
      if (this.attackFired && Math.random() < dt * 24) {
        const qx = this.quakeXs[Math.floor(Math.random() * this.quakeXs.length)];
        this.fx.burst(qx + (Math.random() - 0.5) * 2.2, ground + 0.15, { count: 1, colors: ['#ffb15c', '#ff4d5a'], speed: 2.5, life: 0.5, size: 0.18, angle: Math.PI / 2, spread: 1.4, gravity: 6 });
      }
    } else if (name === 'beam') {
      const t = clamp(this.stateTime / this.activeDur, 0, 1);
      this.beamAngle = lerp(this.sweepStart, this.sweepEnd, t);
      const dirx = Math.cos(this.beamAngle), diry = Math.sin(this.beamAngle);
      if (!player.dead) {
        const px = player.centerX - this.x, py = player.centerY - this.y;
        const proj = clamp(px * dirx + py * diry, 1.4, 42);
        const dist = Math.hypot(px - proj * dirx, py - proj * diry);
        if (dist < 0.66 && proj > 1.7) {
          const res = player.takeDamage(22, this.x);
          if (res === 'dodged') {
            this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            this.audio.sfx('dashDing');
            this.fx.burst(player.centerX, player.centerY, { count: 10, colors: ['#ff8ee9', '#ffffff', '#8ff7ff'], speed: 4.5, life: 0.35, size: 0.18 });
          } else if (res === 'hit' || res === 'dead') {
            this.fx.burst(player.centerX, player.centerY, { count: 12, colors: ['#ff4d8f', '#ffffff'], speed: 5, life: 0.4, size: 0.2 });
            hooks.shake(0.4);
          }
        }
      }
      if (diry < -0.05) {
        const distToGround = (ground + 0.15 - this.y) / diry;
        if (distToGround > 1.5 && distToGround < 42 && Math.random() < dt * 38) {
          const gx = this.x + dirx * distToGround;
          this.fx.burst(gx, ground + 0.18, { count: 2, colors: ['#ff8ee9', '#ffe6ff', '#ffb15c'], speed: 4.5, life: 0.4, size: 0.2, angle: Math.PI / 2, spread: 2.2, gravity: 8 });
        }
      }
    }
  }

  // ---------- Update ----------

  update(dt: number, time: number, player: Player, world: World, hooks: EngineHooks): void {
    this.time = time;
    this.hooks = hooks;
    if (this.state === 'dormant') {
      this.group.visible = false;
      this.clearHazards();
      return;
    }
    if (this.state === 'dead') {
      this.stateTime += dt;
      this.updateDead(dt);
      return;
    }
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.stateTime += dt;
    const playerGround = this.groundUnder(world, player.x, player.y);
    this.groundY = damp(this.groundY, clamp(playerGround, 2, WORLD_H - 4), 2.2, dt);
    const sm = this.phaseSpeed;
    switch (this.state) {
      case 'intro':
        this.x = damp(this.x, this.summonX + Math.sin(time * 0.7) * 0.9, 1.3, dt);
        this.y = damp(this.y, this.hoverY + 0.6 + Math.sin(time * 2.1) * 0.22, 2.0, dt);
        if (this.stateTime >= 1.9) { this.state = 'idle'; this.stateTime = 0; }
        break;
      case 'idle': {
        this.hoverIdle(dt, time, player, sm);
        const gap = this.phase === 1 ? 1.05 : this.phase === 2 ? 0.85 : 0.66;
        if (this.stateTime >= gap) this.startAttack(player);
        break;
      }
      case 'telegraph':
        this.updateTelegraph(dt, player);
        break;
      case 'active':
        this.updateActive(dt, player);
        if (this.state === 'active' && this.stateTime >= this.activeDur) this.endActive();
        break;
      case 'recover': {
        this.hoverIdle(dt, time, player, sm);
        const rec = ATTACKS[this.currentAttack ?? 'missiles'].recover;
        if (this.stateTime >= rec) { this.state = 'idle'; this.stateTime = 0; }
        break;
      }
      case 'transition':
        this.x = damp(this.x, clamp(player.x, BOUND_LEFT, BOUND_RIGHT), 2.3, dt);
        this.y = damp(this.y, this.hoverY + 0.4 + Math.sin(time * 2.2) * 0.26, 2.0, dt);
        if (Math.random() < dt * 22) {
          const a = Math.random() * Math.PI * 2;
          this.fx.burst(this.x + Math.cos(a) * 1.9, this.y + Math.sin(a) * 1.9, { count: 2, colors: [PHASE_COLORS[this.phase - 1], '#ffffff'], speed: 3.6, life: 0.55, size: 0.24 });
        }
        if (this.stateTime >= 1.9) {
          this.state = 'idle';
          this.stateTime = 0;
          this.fx.ring(this.x, this.y, PHASE_COLORS[this.phase - 1], 4.2, 0.5, 0.7);
        }
        break;
    }
    this.updateHazardVisuals(time);
    this.updateVisuals(dt, time, player);
  }

  private hoverIdle(dt: number, time: number, player: Player, speedMult: number): void {
    const targetX = clamp(player.x, BOUND_LEFT, BOUND_RIGHT);
    const maxStep = 2.0 * speedMult * dt;
    if (Math.abs(targetX - this.x) <= maxStep) this.x = targetX;
    else this.x += Math.sign(targetX - this.x) * maxStep;
    this.y = damp(this.y, this.hoverY + Math.sin(time * 1.4) * 0.36, 2.4, dt);
    this.body.rotation.z = damp(this.body.rotation.z, 0, 4, dt);
  }

  private updateHazardVisuals(time: number): void {
    this.aimGroup.visible = false;
    this.quakeGroup.visible = false;
    this.quakePillarGroup.visible = false;
    this.sweepGroup.visible = false;
    this.sightGroup.visible = false;
    this.beamGroup.visible = false;
    const name = this.currentAttack;
    const ground = this.groundY;
    if (this.state === 'telegraph' && name) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 21);
      const ch = this.charge;
      if (name === 'missiles') {
        this.aimGroup.visible = true;
        this.aimGroup.position.set(this.x, this.y, 1.7);
        this.aimGroup.rotation.z = this.aimAngle;
        this.aimMat.opacity = 0.36 + pulse * 0.4;
        this.aimGlowMat.opacity = 0.1 + pulse * 0.14;
        this.aimMesh.scale.set(40, 0.07 + ch * 0.03, 1);
        this.aimGlow.scale.set(40, 0.3, 1);
      } else if (name === 'quake') {
        this.quakeGroup.visible = true;
        for (let i = 0; i < this.quakeWarn.length; i++) {
          const qx = this.quakeXs[i] ?? this.x;
          const w = this.quakeWarn[i];
          w.col.position.set(qx, ground, 1.45);
          w.col.scale.set(0.1 + ch * 0.1, 10.5, 1);
          w.zone.position.set(qx, ground + 0.13, 1.5);
          w.glow.position.set(qx, ground + 0.26, 1.32);
        }
        this.quakeColMat.opacity = 0.34 + pulse * 0.5;
        this.quakeZoneMat.opacity = 0.42 + pulse * 0.48;
        this.quakeGlowMat.opacity = 0.14 + pulse * 0.16 + ch * 0.1;
      } else if (name === 'sweep') {
        this.sweepGroup.visible = true;
        const boundary = this.dashDir > 0 ? BOUND_RIGHT - 0.4 : BOUND_LEFT + 0.4;
        const length = Math.max(1, Math.abs(boundary - this.x));
        const mid = (this.x + boundary) / 2;
        this.sweepLane.scale.set(length, 2.6, 1);
        this.sweepLane.position.set(mid, this.laneY, 1.5);
        this.sweepLine.scale.set(length, 0.085, 1);
        this.sweepLine.position.set(mid, this.laneY, 1.56);
        this.sweepLaneMat.opacity = 0.16 + pulse * 0.16;
        this.sweepLineMat.opacity = 0.72 + pulse * 0.26;
      } else if (name === 'beam') {
        this.sightGroup.visible = true;
        this.sightGroup.position.set(this.x, this.y, 1.72);
        this.sightGroup.rotation.z = this.aimAngle;
        this.sightCoreMat.color.set(this.laserLocked ? '#ff1f45' : '#ff5568');
        const lockPulse = 0.5 + 0.5 * Math.sin(time * (this.laserLocked ? 30 : 14));
        this.sightCoreMat.opacity = 0.6 + lockPulse * 0.38;
        this.sightGlowMat.opacity = (this.laserLocked ? 0.24 : 0.12) + lockPulse * 0.16;
        this.sightCore.scale.set(42, this.laserLocked ? 0.095 : 0.06, 1);
      }
    } else if (this.state === 'active' && name === 'quake') {
      this.quakePillarGroup.visible = true;
      const p = clamp(this.stateTime / 0.09, 0, 1);
      const retract = 1 - clamp((this.stateTime - 0.36) / 0.2, 0, 1);
      const h = 3.8 * easeOutCubic(p) * retract;
      for (let i = 0; i < this.quakePillars.length; i++) {
        const pillar = this.quakePillars[i];
        pillar.position.set(this.quakeXs[i] ?? this.x, ground, 1.32);
        pillar.scale.set(1, Math.max(0.01, h), 1);
        pillar.visible = h > 0.02;
      }
    } else if (this.state === 'active' && name === 'beam') {
      this.beamGroup.visible = true;
      this.beamGroup.position.set(this.x, this.y, 1.72);
      this.beamGroup.rotation.z = this.beamAngle;
      this.beamOuterMat.opacity = 0.3 + 0.08 * Math.sin(time * 31);
      this.beamMidMat.opacity = 0.92 + 0.08 * Math.sin(time * 47);
      this.beamMid.scale.set(42, 0.6 * (0.9 + 0.1 * Math.sin(time * 39) ** 2), 1);
    }
  }

  private updateVisuals(dt: number, time: number, player: Player): void {
    const charge = this.charge;
    const bob = Math.sin(time * 1.7) * 0.09 * (1 - charge * 0.6);
    this.group.position.set(this.x, this.y + bob, 0.78);
    this.group.rotation.z = Math.sin(time * 0.9) * 0.03 + Math.sin(time * 32) * 0.012 * charge;
    this.group.rotation.y = Math.sin(time * 0.6) * 0.06;

    const target = new THREE.Color(PHASE_COLORS[this.phase - 1]);
    const k = 1 - Math.exp(-dt * 7);
    this.coreMat.color.lerp(target, k);
    this.ventGlowMat.color.lerp(target, k);
    this.coreGlowMat.color.lerp(target, k);
    this.auraMat.color.lerp(target, k);
    this.coreGlowMat.opacity = 0.45 + charge * 0.4 + 0.08 * Math.sin(time * 5);
    this.auraMat.opacity = (this.phase === 3 ? 0.3 : 0.18) + charge * 0.16;
    this.aura.scale.setScalar((this.phase === 3 ? 8.6 : 7.8) + Math.sin(time * 2.2) * 0.3 + charge * 1.2);
    this.hitFlashMat.opacity = clamp(this.flashTimer / 0.14, 0, 1) * 0.5;

    const spin = this.state === 'transition' ? 3.4 : 0.5 + charge * 1.4 + this.phase * 0.2;
    this.ringA.rotation.z = time * spin;
    this.ringA.rotation.x = 1.0 + Math.sin(time * 0.5) * 0.16;
    this.ringB.rotation.z = -time * spin * 0.7;
    this.ringB.rotation.y = 0.95 + time * spin * 0.25;
    this.ringC.rotation.z = time * spin * 1.3;
    this.ringC.rotation.x = 0.2 + Math.sin(time * 0.8) * 0.4;

    this.spikeGroup.rotation.z = time * 0.4;
    if (this.phase >= 3) this.spikeGroup.scale.setScalar(1 + 0.08 * Math.sin(time * 5.4));

    // The core looks toward the player and swells while charging.
    const look = clamp((player.x - this.x) * 0.02, -0.1, 0.1);
    this.body.rotation.y = lerp(this.body.rotation.y, look, 1 - Math.exp(-dt * 6));
    this.coreGlow.position.set(look * 3, clamp((player.centerY - this.y) * 0.2, -0.2, 0.2), 1.72);
  }

  private updateDead(dt: number): void {
    const t = this.stateTime;
    this.clearHazards();
    if (t < 1.8) {
      this.group.position.set(this.x + Math.sin(t * 41) * 0.08, this.y + Math.sin(t * 13) * 0.1 - t * 0.32, 0.78);
      this.group.rotation.z += dt * 1.15;
      this.hitFlashMat.opacity = Math.max(0, 0.6 - t * 0.4);
      if (Math.random() < dt * 26) {
        const px = this.x + (Math.random() - 0.5) * 3.2;
        const py = this.y + (Math.random() - 0.5) * 2.8;
        this.fx.burst(px, py, { count: 8, colors: ['#ffb15c', '#ff4d8f', '#ffd36b', '#ffffff'], speed: 6, life: 0.5, size: 0.26, gravity: 3 });
        this.fx.ring(px, py, Math.random() > 0.5 ? '#ffd36b' : '#ff4d8f', 2.0, 0.35, 0.7);
        if (Math.random() < 0.35) this.audio.sfx('explosion');
      }
    } else {
      this.group.visible = false;
    }
  }
}
