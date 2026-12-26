import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import type { ProjectileSystem } from './projectiles';
import {
  DESERT_KING_MAX_HP, DESERT_ARENA_LEFT, DESERT_ARENA_RIGHT, DESERT_ARENA_GROUND_Y, DESERT_THRONE_X,
  clamp, lerp, damp, easeOutCubic,
} from '../core/types';
import { makeGlowSprite } from '../world/textures';
import { makeRoyalTexture } from './bossTextures';

// The Desert King: a ground-bound, crowned colossus in the Sunken Court of Scorched Sands.
// Three phases, all telegraphed: fan volleys, triple shockwaves, sweeping charges, falling glass
// and radial sunbursts. Jump to strike the sun disc on his chest for double damage.
export type KingState = 'dormant' | 'intro' | 'idle' | 'telegraph' | 'active' | 'recover' | 'transition' | 'dead';
type KingAttack = 'volley' | 'quake' | 'sweep' | 'rain' | 'sunburst';

export interface KingHooks {
  onIntroStart(): void;
  onPhaseChange(phase: number): void;
  onDefeated(): void;
  shake(amount: number): void;
  hitstop(sec: number): void;
}

const ATTACKS: Record<KingAttack, { tele: number; active: number; recover: number }> = {
  volley: { tele: 0.72, active: 0.64, recover: 0.5 },
  quake: { tele: 0.95, active: 0.62, recover: 0.52 },
  sweep: { tele: 0.84, active: 1.6, recover: 0.66 },
  rain: { tele: 1.0, active: 1.08, recover: 0.56 },
  sunburst: { tele: 0.82, active: 0.88, recover: 0.56 },
};

const CYCLES: Record<number, KingAttack[]> = {
  1: ['volley', 'quake', 'volley', 'quake'],
  2: ['sweep', 'rain', 'volley', 'sweep', 'quake'],
  3: ['sunburst', 'rain', 'sweep', 'sunburst', 'quake'],
};

const PHASE_COLORS = ['#ffc45c', '#ff9a3c', '#8fefff'];

export const PHASE_LABELS: Record<number, string> = {
  1: 'PHASE I — THE GILDED CROWN',
  2: 'PHASE II — THE SHATTERING SANDS',
  3: "PHASE III — THE SUN'S LAST EDICT",
};

// The arena bounds and throne move with Scorched Sands, so read them at call time.
const G = DESERT_ARENA_GROUND_Y; // 141
const arenaL = (): number => DESERT_ARENA_LEFT;
const arenaR = (): number => DESERT_ARENA_RIGHT;
const arenaCx = (): number => (arenaL() + arenaR()) / 2;
const arenaMinX = (): number => arenaL() + 2.4;
const arenaMaxX = (): number => arenaR() - 2.4;
const QUAKE_OFFSET = 4.6;
const RAIN_COLS = 8;
const RAIN_TOP = 11;
const RAIN_SPEED = 12.5;
// The sun disc on the King's chest (world y): the weak point that takes double damage.
const SUN_DISC_Y = G + 3.0;

export class DesertKing {
  readonly group = new THREE.Group();
  state: KingState = 'dormant';
  hp = DESERT_KING_MAX_HP;
  readonly maxHp = DESERT_KING_MAX_HP;
  phase = 1;
  x = DESERT_THRONE_X;
  stateTime = 0;
  currentAttack: KingAttack | null = null;

  private hooks: KingHooks | null = null;
  private cyclePos = 0;
  private activeDur = 1;
  private fired = 0;
  private attackFired = false;
  private dashHit = false;
  private dashDir: 1 | -1 = 1;
  private facing: 1 | -1 = -1;
  private vx = 0;
  private aimAngle = Math.PI;
  private quakeXs: number[] = [arenaCx() - QUAKE_OFFSET, arenaCx(), arenaCx() + QUAKE_OFFSET];
  private rainXs: number[] = [];
  private rainFired = new Set<number>();
  private flashTimer = 0;

  // Visuals
  private figure = new THREE.Group();
  private sunMat!: THREE.MeshBasicMaterial;
  private eyeMat!: THREE.MeshBasicMaterial;
  private glassMat!: THREE.MeshStandardMaterial;
  private sunDisc!: THREE.Mesh;
  private sunGlow!: THREE.Sprite;
  private sunGlowMat!: THREE.SpriteMaterial;
  private aura!: THREE.Sprite;
  private auraMat!: THREE.SpriteMaterial;
  private armL!: THREE.Group;
  private armR!: THREE.Group;
  private headGroup!: THREE.Group;
  private crownSpikes = new THREE.Group();
  private hitFlashMat!: THREE.MeshBasicMaterial;
  private shadowMesh!: THREE.Mesh;
  private phaseColor = new THREE.Color(PHASE_COLORS[0]);

  // Hazards (scene-space)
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
  private rainGroup = new THREE.Group();
  private rainWarn: { beam: THREE.Mesh; spot: THREE.Mesh }[] = [];
  private rainMat!: THREE.MeshBasicMaterial;
  private rainSpotMat!: THREE.MeshBasicMaterial;
  private burstRing!: THREE.Mesh;
  private burstRingMat!: THREE.MeshBasicMaterial;

  constructor(
    private scene: THREE.Scene,
    private audio: AudioEngine,
    private fx: Effects,
    private projectiles: ProjectileSystem,
  ) {
    this.buildVisuals();
    this.buildHazards();
    scene.add(this.group);
    this.group.position.set(this.x, G, 0.84);
    this.group.visible = false;
  }

  // ---------- Visual construction ----------

  private buildVisuals(): void {
    const royalTex = makeRoyalTexture();
    const obsidian = new THREE.MeshStandardMaterial({
      color: '#2a2038', roughness: 0.45, metalness: 0.4, emissive: '#120c1c', emissiveIntensity: 0.5, flatShading: true,
    });
    const gold = new THREE.MeshStandardMaterial({ color: '#d9a646', roughness: 0.32, metalness: 0.72, emissive: '#5a3a10', emissiveIntensity: 0.6 });
    const goldDark = new THREE.MeshStandardMaterial({ color: '#a87a34', roughness: 0.4, metalness: 0.65, emissive: '#3a2408', emissiveIntensity: 0.45 });
    const royal = new THREE.MeshStandardMaterial({ map: royalTex, roughness: 0.55, metalness: 0.35, emissive: '#221018', emissiveIntensity: 0.4 });
    this.sunMat = new THREE.MeshBasicMaterial({ color: PHASE_COLORS[0], toneMapped: false });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: PHASE_COLORS[0], toneMapped: false });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: '#bff4ff', emissive: '#38c8ea', emissiveIntensity: 1.5, roughness: 0.22, metalness: 0.2, flatShading: true,
    });

    // Floor shadow
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 24),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false }),
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.set(0, 0.03, -0.1);
    this.group.add(this.shadowMesh);

    // Aura behind the King
    this.aura = makeGlowSprite(PHASE_COLORS[0], 6.0, 0.2);
    this.aura.position.set(0, 2.5, -0.55);
    this.group.add(this.aura);
    this.auraMat = this.aura.material as THREE.SpriteMaterial;

    this.group.add(this.figure);

    // Robe: a wide obsidian skirt with a gold hem and belt
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.42, 0.26, 8), gold);
    hem.position.y = 0.13;
    this.figure.add(hem);
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 1.26, 2.05, 8), obsidian);
    robe.position.y = 1.24;
    this.figure.add(robe);
    const robeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.6, 0.16), goldDark);
    robeTrim.position.set(0, 1.25, 1.02);
    this.figure.add(robeTrim);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.94, 0.2, 8), gold);
    belt.position.y = 2.26;
    this.figure.add(belt);

    // Torso: royal plate
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.18, 1.0), royal);
    torso.position.y = 2.84;
    this.figure.add(torso);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.2, 0.92), gold);
    collar.position.y = 3.46;
    this.figure.add(collar);
    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), gold);
      shoulder.position.set(sx * 1.14, 3.32, 0.06);
      shoulder.scale.set(1.05, 0.9, 0.95);
      this.figure.add(shoulder);
      const pauldron = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 4), goldDark);
      pauldron.position.set(sx * 1.32, 3.62, 0.06);
      pauldron.rotation.z = sx * -0.5;
      this.figure.add(pauldron);
    }

    // Sun disc on the chest: the weak point
    const discRing = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.09, 8, 28), gold);
    discRing.position.set(0, 2.95, 0.53);
    this.figure.add(discRing);
    const socket = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: '#1c1222', toneMapped: false }));
    socket.position.set(0, 2.95, 0.525);
    this.figure.add(socket);
    this.sunDisc = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), this.sunMat);
    this.sunDisc.position.set(0, 2.95, 0.545);
    this.figure.add(this.sunDisc);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 4), gold);
      ray.position.set(Math.cos(a) * 0.55, 2.95 + Math.sin(a) * 0.55, 0.53);
      ray.rotation.z = a - Math.PI / 2;
      this.figure.add(ray);
    }
    this.sunGlow = makeGlowSprite(PHASE_COLORS[0], 2.6, 0.5);
    this.sunGlow.position.set(0, 2.95, 0.62);
    this.figure.add(this.sunGlow);
    this.sunGlowMat = this.sunGlow.material as THREE.SpriteMaterial;

    // Arms: detached armored limbs with glass blades
    const buildArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(side * 1.18, 3.28, 0.08);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.44), obsidian);
      upper.position.set(side * 0.12, -0.5, 0);
      upper.rotation.z = side * 0.1;
      arm.add(upper);
      const bracer = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.52), gold);
      bracer.position.set(side * 0.16, -0.92, 0);
      arm.add(bracer);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), goldDark);
      fist.position.set(side * 0.18, -1.25, 0.02);
      arm.add(fist);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 4), this.glassMat);
        blade.position.set(side * (0.08 + i * 0.12), -1.64 - (i === 1 ? 0.1 : 0), 0.12);
        blade.rotation.z = side * 0.12 - (i - 1) * 0.22;
        arm.add(blade);
      }
      arm.rotation.z = side * 0.16;
      this.figure.add(arm);
      return arm;
    };
    this.armR = buildArm(1);
    this.armL = buildArm(-1);

    // Head: obsidian face, glowing eyes, gilded headdress and a sun crown
    const head = new THREE.Group();
    head.position.set(0, 3.98, 0.12);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), obsidian);
    skull.scale.set(0.92, 1.05, 0.86);
    head.add(skull);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.085, 0.06), this.eyeMat);
      eye.position.set(sx * 0.16, 0.04, 0.355);
      head.add(eye);
    }
    const nemes = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.62, 0.72, 4), gold);
    nemes.position.set(0, 0.2, -0.04);
    nemes.rotation.y = Math.PI / 4;
    nemes.scale.set(1.05, 1, 0.82);
    head.add(nemes);
    const beard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.12), goldDark);
    beard.position.set(0, -0.42, 0.32);
    head.add(beard);
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.2, 10), gold);
    crownBand.position.set(0, 0.62, 0);
    head.add(crownBand);
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.45;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, i === 2 ? 0.8 : 0.5, 4), gold);
      spike.position.set(Math.sin(a) * 0.36, 0.95 + (i === 2 ? 0.12 : 0), 0.16 + Math.cos(a) * 0.1);
      spike.rotation.z = -Math.sin(a) * 0.5;
      head.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), this.sunMat);
    gem.position.set(0, 1.38, 0.2);
    gem.scale.set(0.85, 1.3, 0.85);
    head.add(gem);
    this.headGroup = head;
    this.figure.add(head);

    // Cape of glass shards behind the shoulders
    for (let i = 0; i < 7; i++) {
      const a = -1.05 + i * 0.35;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.1 + (i % 2) * 0.35, 4), this.glassMat);
      shard.position.set(Math.sin(a) * 1.35, 3.1 + Math.cos(a) * 0.55, -0.42);
      shard.rotation.z = -a * 0.9;
      this.figure.add(shard);
    }

    // Phase III: a halo of glass spikes
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 4), this.glassMat);
      spike.position.set(Math.cos(a) * 1.35, 3.15 + Math.sin(a) * 0.95, 0.12 + (i % 2) * 0.25);
      spike.rotation.z = a - Math.PI / 2;
      this.crownSpikes.add(spike);
    }
    this.crownSpikes.visible = false;
    this.figure.add(this.crownSpikes);

    this.hitFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const flash = new THREE.Mesh(new THREE.SphereGeometry(2.0, 18, 12), this.hitFlashMat);
    flash.position.y = 2.6;
    this.group.add(flash);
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
    // Volley aim line
    const aim = this.makeAnchoredPlane('#ffcf6b', 0.7);
    this.aimMesh = aim.mesh;
    this.aimMat = aim.mat;
    this.aimMesh.scale.set(32, 0.07, 1);
    this.aimMesh.renderOrder = 16;
    const aimGlow = this.makeAnchoredPlane('#ffb347', 0.2);
    this.aimGlow = aimGlow.mesh;
    this.aimGlowMat = aimGlow.mat;
    this.aimGlow.scale.set(32, 0.3, 1);
    this.aimGroup.add(this.aimGlow, this.aimMesh);
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    // Quake: three shockwave columns with floor zones and erupting pillars
    this.quakeColMat = new THREE.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.quakeZoneMat = new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.quakeGlowMat = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 3; i++) {
      const col = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.quakeColMat);
      col.renderOrder = 14;
      const zone = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.24), this.quakeZoneMat);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.9), this.quakeGlowMat);
      this.quakeGroup.add(glow, zone, col);
      this.quakeWarn.push({ col, zone, glow });
    }
    this.quakeGroup.visible = false;
    this.scene.add(this.quakeGroup);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#ffcf6b', emissive: '#ff8a2a', emissiveIntensity: 1.15, roughness: 0.35, metalness: 0.3, flatShading: true,
    });
    for (let i = 0; i < 3; i++) {
      const pillar = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1, 5).translate(0, 0.5, 0), pillarMat);
      pillar.visible = false;
      this.quakePillarGroup.add(pillar);
      this.quakePillars.push(pillar);
    }
    this.quakePillarGroup.visible = false;
    this.scene.add(this.quakePillarGroup);

    // Sweep lane
    this.sweepLaneMat = new THREE.MeshBasicMaterial({ color: '#ff7a3c', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.sweepLane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sweepLaneMat);
    this.sweepLane.renderOrder = 14;
    this.sweepLineMat = new THREE.MeshBasicMaterial({ color: '#ffd28a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.sweepLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sweepLineMat);
    this.sweepLine.renderOrder = 14;
    this.sweepGroup.add(this.sweepLane, this.sweepLine);
    this.sweepGroup.visible = false;
    this.scene.add(this.sweepGroup);

    // Glass rain: eight vertical beams with floor spots
    this.rainMat = new THREE.MeshBasicMaterial({
      color: '#9ff4ff', transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false,
    });
    this.rainSpotMat = new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < RAIN_COLS; i++) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.rainMat);
      beam.scale.set(1.05, RAIN_TOP, 1);
      beam.renderOrder = 14;
      const spot = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.22), this.rainSpotMat);
      spot.renderOrder = 14;
      this.rainGroup.add(beam, spot);
      this.rainWarn.push({ beam, spot });
    }
    this.rainGroup.visible = false;
    this.scene.add(this.rainGroup);

    // Sunburst warning ring
    this.burstRingMat = new THREE.MeshBasicMaterial({
      color: '#ffd36b', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false,
    });
    this.burstRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.7, 40), this.burstRingMat);
    this.burstRing.rotation.x = -Math.PI / 2;
    this.burstRing.position.z = 1.25;
    this.burstRing.visible = false;
    this.scene.add(this.burstRing);
  }

  // ---------- State helpers ----------

  isVulnerable(): boolean {
    return this.state === 'idle' || this.state === 'telegraph' || this.state === 'active' || this.state === 'recover';
  }

  isFightActive(): boolean {
    return this.state !== 'dormant' && this.state !== 'dead';
  }

  hpRatio(): number { return this.hp / this.maxHp; }

  resetDormant(): void {
    this.state = 'dormant';
    this.hp = this.maxHp;
    this.phase = 1;
    this.stateTime = 0;
    this.currentAttack = null;
    this.cyclePos = 0;
    this.x = DESERT_THRONE_X;
    this.vx = 0;
    this.facing = -1;
    this.flashTimer = 0;
    this.rainFired.clear();
    this.group.visible = false;
    this.group.rotation.set(0, 0, 0);
    this.figure.scale.set(1, 1, 1);
    this.figure.position.set(0, 0, 0);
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

  startFight(hooks: KingHooks): void {
    if (this.state !== 'dormant') return;
    this.hooks = hooks;
    this.hp = this.maxHp;
    this.phase = 1;
    this.cyclePos = 0;
    this.currentAttack = null;
    this.state = 'intro';
    this.stateTime = 0;
    this.flashTimer = 0;
    this.x = DESERT_THRONE_X;
    this.vx = 0;
    this.facing = -1;
    this.rainFired.clear();
    this.group.visible = true;
    this.group.rotation.set(0, 0, 0);
    this.figure.scale.set(1, 1, 1);
    this.figure.position.set(0, 0, 0);
    this.figure.rotation.set(0, 0, 0);
    this.applyPhase(1);
    this.clearHazards();
    hooks.onIntroStart();
  }

  // ---------- Damage ----------

  tryMelee(x0: number, x1: number, y0: number, y1: number): { weak: boolean; x: number; y: number } | null {
    if (!this.isVulnerable()) return null;
    const bx0 = this.x - 1.45, bx1 = this.x + 1.45;
    const by0 = G, by1 = G + 4.4;
    if (x1 < bx0 || x0 > bx1 || y1 < by0 || y0 > by1) return null;
    const nx = clamp(this.x, x0, x1);
    const ny = clamp(SUN_DISC_Y, y0, y1);
    const weak = Math.hypot(nx - this.x, ny - SUN_DISC_Y) < 0.85;
    return { weak, x: nx, y: clamp(G + 2.5, y0, y1) };
  }

  takeDamage(baseAmount: number, weak: boolean, crit: boolean, hooks: KingHooks): { dealt: number; died: boolean } {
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
    this.vx = 0;
    this.rainFired.clear();
    this.clearHazards();
    this.projectiles.clear(true);
    this.applyPhase(target);
    const color = PHASE_COLORS[target - 1];
    this.fx.ring(this.x, G + 2.2, color, 7.5, 0.85, 1);
    this.fx.ring(this.x, G + 2.2, '#ffffff', 4.2, 0.5, 0.8);
    this.fx.burst(this.x, G + 2.2, { count: 46, colors: [color, '#ffffff', '#ffd36b', '#9ff4ff'], speed: 12, life: 0.9, size: 0.28, drag: 1.5 });
    this.audio.sfx('phase');
    this.hooks?.onPhaseChange(target);
  }

  private die(hooks: KingHooks): void {
    this.state = 'dead';
    this.stateTime = 0;
    this.currentAttack = null;
    this.vx = 0;
    this.clearHazards();
    this.projectiles.clear(true);
    this.fx.ring(this.x, G + 2.2, '#ffd36b', 9, 0.9, 1);
    this.fx.ring(this.x, G + 2.2, '#9ff4ff', 5.5, 0.6, 0.9);
    this.fx.burst(this.x, G + 2.2, { count: 64, colors: ['#ffd36b', '#9ff4ff', '#ffd9f2', '#ffffff'], speed: 13, life: 1.1, size: 0.32, drag: 1.3, gravity: 3 });
    this.audio.sfx('explosion');
    hooks.shake(0.8);
    hooks.onDefeated();
  }

  private applyPhase(phase: number): void {
    this.phaseColor.set(PHASE_COLORS[phase - 1]);
    this.crownSpikes.visible = phase >= 3;
    this.glassMat.color.set(phase >= 3 ? '#d8fbff' : '#bff4ff');
    this.glassMat.emissive.set(phase >= 3 ? '#5fe6ff' : '#38c8ea');
    this.glassMat.emissiveIntensity = phase >= 3 ? 2.2 : phase === 2 ? 1.8 : 1.5;
  }

  // ---------- Hazards ----------

  private clearHazards(): void {
    this.aimGroup.visible = false;
    this.quakeGroup.visible = false;
    this.quakePillarGroup.visible = false;
    this.sweepGroup.visible = false;
    this.rainGroup.visible = false;
    this.burstRing.visible = false;
  }

  private get phaseSpeed(): number { return this.phase === 1 ? 1 : this.phase === 2 ? 1.18 : 1.4; }

  private get charge(): number {
    if (this.state === 'telegraph' && this.currentAttack) return clamp(this.stateTime / ATTACKS[this.currentAttack].tele, 0, 1);
    if (this.state === 'intro') return clamp(this.stateTime / 1.8, 0, 1);
    if (this.state === 'transition') return 0.7 + 0.3 * Math.sin(this.stateTime * 13);
    return 0;
  }

  private startAttack(player: Player): void {
    const cycle = CYCLES[this.phase];
    const name = cycle[this.cyclePos % cycle.length];
    this.cyclePos++;
    this.currentAttack = name;
    this.state = 'telegraph';
    this.stateTime = 0;
    this.fired = 0;
    this.attackFired = false;
    this.dashHit = false;
    this.vx = 0;
    this.rainFired.clear();
    if (name === 'volley') {
      this.aimAngle = Math.atan2(player.centerY - (G + 3.1), player.centerX - this.x);
    } else if (name === 'sweep') {
      let dir: 1 | -1 = player.centerX >= this.x ? 1 : -1;
      if (this.x + dir * 5 > arenaMaxX() - 0.5 || this.x + dir * 5 < arenaMinX() + 0.5) dir = dir === 1 ? -1 : 1;
      this.dashDir = dir;
    } else if (name === 'quake') {
      const qx = clamp(player.centerX, arenaL() + 2.9, arenaR() - 2.9);
      this.quakeXs = [
        clamp(qx - QUAKE_OFFSET, arenaL() + 1.9, arenaR() - 1.9),
        qx,
        clamp(qx + QUAKE_OFFSET, arenaL() + 1.9, arenaR() - 1.9),
      ];
    } else if (name === 'rain') {
      const x0 = arenaL() + 2.6, x1 = arenaR() - 2.6;
      const xs: number[] = [];
      for (let i = 0; i < RAIN_COLS; i++) xs.push(x0 + ((x1 - x0) * i) / (RAIN_COLS - 1));
      // One column always lands on the player's current spot.
      const px = clamp(player.centerX, x0, x1);
      let near = 0;
      for (let i = 1; i < RAIN_COLS; i++) if (Math.abs(xs[i] - px) < Math.abs(xs[near] - px)) near = i;
      xs[near] = px;
      this.rainXs = xs;
    }
  }

  private updateTelegraph(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const tele = ATTACKS[name].tele;
    if (name === 'volley' && this.stateTime < tele - 0.28) {
      this.aimAngle = Math.atan2(player.centerY - (G + 3.1), player.centerX - this.x);
    }
    if (this.stateTime >= tele) this.beginActive();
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
    if (name === 'volley') {
      this.audio.sfx('shoot');
      hooks?.shake(0.12);
      this.fx.ring(this.x + this.facing * 0.95, G + 3.1, '#ffcf6b', 2.2, 0.32, 0.8);
    } else if (name === 'sweep') {
      this.audio.sfx('dash');
      this.fx.ring(this.x, G + 1.6, '#ffcf6b', 3.0, 0.35, 0.6);
    } else if (name === 'rain') {
      this.audio.sfx('teleport');
      hooks?.shake(0.1);
      this.fx.ring(this.x, G + 4.2, '#9ff4ff', 2.6, 0.4, 0.75);
    } else if (name === 'sunburst') {
      this.audio.sfx('shoot');
      hooks?.shake(0.14);
      this.fx.ring(this.x, G + 2.4, '#ffd36b', 3.2, 0.4, 0.8);
    } else if (name === 'quake') {
      this.audio.sfx('click');
    }
  }

  private endActive(): void {
    this.state = 'recover';
    this.stateTime = 0;
    this.vx = 0;
    this.aimGroup.visible = false;
  }

  private updateActive(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const hooks = this.hooks;
    if (!hooks) return;
    if (name !== 'sweep') this.checkContact(player);

    if (name === 'volley') {
      const times = this.phase === 1 ? [0.02] : [0.02, 0.26];
      const count = this.phase >= 3 ? 7 : 5;
      const spread = this.phase >= 3 ? 0.2 : 0.17;
      while (this.fired < times.length && this.stateTime >= times[this.fired]) {
        // Fire along the locked aim line that was drawn during the telegraph.
        const mx = this.x + this.facing * 0.95, my = G + 3.1;
        const base = this.aimAngle;
        for (let i = 0; i < count; i++) {
          const a = base + (i - (count - 1) / 2) * spread;
          this.projectiles.spawn('glass', mx + Math.cos(a) * 0.5, my + Math.sin(a) * 0.5, Math.cos(a) * 11.5, Math.sin(a) * 11.5);
        }
        this.audio.sfx('shoot');
        this.fx.burst(mx, my, { count: 10, colors: ['#9ff4ff', '#fff0b8', '#ffffff'], speed: 4, life: 0.3, size: 0.18, angle: base, spread: 1.2 });
        this.fx.ring(mx, my, '#9ff4ff', 1.5, 0.25, 0.6);
        hooks.shake(0.1);
        this.fired++;
      }
    } else if (name === 'quake') {
      if (!this.attackFired && this.stateTime >= 0.07) {
        this.attackFired = true;
        let hit = false;
        for (const qx of this.quakeXs) {
          this.fx.ring(qx, G + 0.15, '#ffcf6b', 3.4, 0.5, 0.9);
          this.fx.ring(qx, G + 0.2, '#9ff4ff', 2.1, 0.4, 0.7);
          this.fx.burst(qx, G + 0.2, { count: 24, colors: ['#e8c47a', '#ffcf6b', '#9ff4ff', '#ffffff'], speed: 8, life: 0.65, size: 0.22, angle: Math.PI / 2, spread: 2.4, gravity: 14 });
          if (!hit && !player.dead && player.y < G + 2.1 && Math.abs(player.centerX - qx) < 1.35) {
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
      if (this.attackFired && Math.random() < dt * 26) {
        const qx = this.quakeXs[Math.floor(Math.random() * this.quakeXs.length)];
        this.fx.burst(qx + (Math.random() - 0.5) * 2.2, G + 0.15, { count: 1, colors: ['#ffcf6b', '#9ff4ff', '#e8c47a'], speed: 2.5, life: 0.5, size: 0.18, angle: Math.PI / 2, spread: 1.4, gravity: 6 });
      }
    } else if (name === 'sweep') {
      this.x = clamp(this.x + this.dashDir * 21 * dt, arenaMinX(), arenaMaxX());
      this.facing = this.dashDir;
      this.fx.trail(this.x - this.dashDir * 1.1, G + 1.6 + (Math.random() - 0.5) * 1.8, '#ffcf6b', 0.4, 0.32);
      this.fx.trail(this.x - this.dashDir * 1.5, G + 2.2 + (Math.random() - 0.5) * 1.4, '#9ff4ff', 0.24, 0.28);
      if (!this.dashHit && !player.dead && Math.abs(player.centerX - this.x) < 1.65 && player.y < G + 3.4) {
        const res = player.takeDamage(20, this.x);
        if (res === 'dodged') {
          this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
          this.audio.sfx('dashDing');
        } else if (res === 'hit' || res === 'dead') {
          this.dashHit = true;
          this.fx.burst(player.centerX, player.centerY, { count: 12, colors: ['#ffcf6b', '#ffffff'], speed: 5, life: 0.4, size: 0.2 });
          hooks.shake(0.45);
        }
      }
      const atEdge = this.dashDir > 0 ? this.x >= arenaMaxX() - 0.05 : this.x <= arenaMinX() + 0.05;
      if (atEdge) this.endActive();
    } else if (name === 'rain') {
      for (let i = 0; i < RAIN_COLS; i++) {
        const rx = this.rainXs[i] ?? this.x;
        const t1 = 0.06 + i * 0.075;
        const waves = this.phase >= 3 ? 2 : 1;
        for (let w = 0; w < waves; w++) {
          const key = i * 2 + w;
          if (this.stateTime >= t1 + w * 0.38 && !this.rainFired.has(key)) {
            this.rainFired.add(key);
            const drift = w === 1 ? (i % 2 === 0 ? 0.6 : -0.6) : 0;
            this.projectiles.spawn('glass', rx, G + RAIN_TOP, drift, -RAIN_SPEED);
            this.fx.burst(rx, G + RAIN_TOP - 0.2, { count: 5, colors: ['#9ff4ff', '#fff0b8', '#ffffff'], speed: 2.4, life: 0.3, size: 0.16, angle: -Math.PI / 2, spread: 1.2 });
          }
        }
      }
    } else if (name === 'sunburst') {
      const rings: [number, number, number, number][] = [
        [0.02, 10, 0.15, 6.2],
        [0.4, 12, 0.42, 7.3],
      ];
      while (this.fired < rings.length && this.stateTime >= rings[this.fired][0]) {
        const [, count, offset, speed] = rings[this.fired];
        for (let i = 0; i < count; i++) {
          const a = offset + (i / count) * Math.PI * 2;
          this.projectiles.spawn('glass', this.x + Math.cos(a) * 1.25, G + 2.4 + Math.sin(a) * 1.15, Math.cos(a) * speed, Math.sin(a) * speed);
        }
        this.audio.sfx('shoot');
        this.fx.ring(this.x, G + 2.4, '#ffd36b', 3.0 + this.fired * 0.8, 0.36, 0.8);
        this.fx.ring(this.x, G + 2.4, '#9ff4ff', 1.9 + this.fired * 0.5, 0.3, 0.8);
        hooks.shake(0.16);
        this.fired++;
      }
    }
  }

  // ---------- Update ----------

  update(dt: number, time: number, player: Player, _world: World, hooks: KingHooks): void {
    this.hooks = hooks;
    if (this.state === 'dead') {
      this.stateTime += dt;
      this.updateDead(dt);
      return;
    }
    if (this.state === 'dormant') return;
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.stateTime += dt;
    const sm = this.phaseSpeed;
    switch (this.state) {
      case 'intro':
        if (this.stateTime < 1.8 && Math.random() < dt * 40) {
          const px = this.x + (Math.random() - 0.5) * 3.0;
          this.fx.burst(px, G + 0.2, { count: 3, colors: ['#e8c47a', '#ffcf6b', '#fff0c4', '#ffffff'], speed: 6, life: 0.6, size: 0.22, angle: Math.PI / 2, spread: 1.6, gravity: 10 });
        }
        if (this.stateTime >= 1.8) {
          this.state = 'idle';
          this.stateTime = 0;
          this.fx.ring(this.x, G + 0.3, '#ffcf6b', 4.2, 0.55, 0.9);
          this.fx.burst(this.x, G + 0.4, { count: 30, colors: ['#e8c47a', '#ffcf6b', '#ffffff'], speed: 9, life: 0.7, size: 0.24, angle: Math.PI / 2, spread: 2.6, gravity: 12 });
        }
        break;
      case 'idle': {
        this.stalk(dt, player, sm);
        this.checkContact(player);
        const gap = this.phase === 1 ? 1.05 : this.phase === 2 ? 0.85 : 0.68;
        if (this.stateTime >= gap) this.startAttack(player);
        break;
      }
      case 'telegraph':
        this.checkContact(player);
        this.updateTelegraph(dt, player);
        break;
      case 'active':
        this.updateActive(dt, player);
        if (this.state === 'active' && this.stateTime >= this.activeDur) this.endActive();
        break;
      case 'recover': {
        this.vx = 0;
        this.checkContact(player);
        const rec = ATTACKS[this.currentAttack ?? 'volley'].recover;
        if (this.stateTime >= rec) { this.state = 'idle'; this.stateTime = 0; }
        break;
      }
      case 'transition':
        this.x = damp(this.x, arenaCx(), 2.6, dt);
        if (Math.random() < dt * 22) {
          const a = Math.random() * Math.PI * 2;
          this.fx.burst(this.x + Math.cos(a) * 1.6, G + 2.4 + Math.sin(a) * 1.3, { count: 2, colors: [PHASE_COLORS[this.phase - 1], '#ffffff', '#9ff4ff'], speed: 3.5, life: 0.55, size: 0.22 });
        }
        if (this.stateTime >= 1.7) {
          this.state = 'idle';
          this.stateTime = 0;
          this.fx.ring(this.x, G + 2.2, PHASE_COLORS[this.phase - 1], 4.0, 0.5, 0.7);
        }
        break;
    }
    this.updateHazardVisuals(time);
    this.updateVisuals(dt, time);
  }

  private stalk(dt: number, player: Player, speedMult: number): void {
    const dx = player.centerX - this.x;
    this.facing = dx >= 0 ? 1 : -1;
    const want = Math.abs(dx) > 2.4 ? Math.sign(dx) * 1.9 * speedMult : 0;
    this.vx = damp(this.vx, want, 8, dt);
    this.x = clamp(this.x + this.vx * dt, arenaMinX(), arenaMaxX());
  }

  private checkContact(player: Player): void {
    if (player.dead) return;
    if (Math.abs(player.centerX - this.x) < 1.45 && player.y < G + 2.5) {
      const res = player.takeDamage(14, this.x);
      if (res === 'hit' || res === 'dead') {
        this.fx.burst(player.centerX, player.centerY, { count: 10, colors: ['#ffcf6b', '#ffffff'], speed: 5, life: 0.35, size: 0.2 });
        this.hooks?.shake(0.3);
      }
    }
  }

  private updateRainWarn(): void {
    for (let i = 0; i < this.rainWarn.length; i++) {
      const w = this.rainWarn[i];
      const rx = this.rainXs[i] ?? this.x;
      const fired = this.rainFired.has(i * 2) && (this.phase < 3 || this.rainFired.has(i * 2 + 1));
      w.beam.visible = !fired;
      w.spot.visible = !fired;
      w.beam.position.set(rx, G + RAIN_TOP / 2, 1.46);
      w.spot.position.set(rx, G + 0.12, 1.5);
    }
  }

  private updateHazardVisuals(time: number): void {
    this.aimGroup.visible = false;
    this.quakeGroup.visible = false;
    this.quakePillarGroup.visible = false;
    this.sweepGroup.visible = false;
    this.rainGroup.visible = false;
    this.burstRing.visible = false;
    const name = this.currentAttack;
    if (!name) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 21);
    const ch = this.charge;

    if (name === 'rain' && (this.state === 'telegraph' || this.state === 'active')) {
      this.rainGroup.visible = true;
      this.updateRainWarn();
      this.rainMat.opacity = 0.14 + pulse * 0.16 + (this.state === 'telegraph' ? ch * 0.1 : 0);
      this.rainSpotMat.opacity = 0.4 + pulse * 0.45;
    }

    if (this.state === 'telegraph') {
      if (name === 'volley') {
        this.aimGroup.visible = true;
        this.aimGroup.position.set(this.x + this.facing * 0.95, G + 3.1, 1.7);
        this.aimGroup.rotation.z = this.aimAngle;
        this.aimMat.opacity = 0.4 + pulse * 0.45;
        this.aimGlowMat.opacity = 0.1 + pulse * 0.14;
        this.aimMesh.scale.set(32, 0.07 + ch * 0.03, 1);
        this.aimGlow.scale.set(32, 0.3, 1);
      } else if (name === 'quake') {
        this.quakeGroup.visible = true;
        for (let i = 0; i < this.quakeWarn.length; i++) {
          const qx = this.quakeXs[i] ?? this.x;
          const w = this.quakeWarn[i];
          w.col.position.set(qx, G, 1.45);
          w.col.scale.set(0.1 + ch * 0.1, 10.5, 1);
          w.zone.position.set(qx, G + 0.13, 1.5);
          w.glow.position.set(qx, G + 0.26, 1.32);
        }
        this.quakeColMat.opacity = 0.34 + pulse * 0.5;
        this.quakeZoneMat.opacity = 0.42 + pulse * 0.48;
        this.quakeGlowMat.opacity = 0.14 + pulse * 0.16 + ch * 0.1;
      } else if (name === 'sweep') {
        this.sweepGroup.visible = true;
        const boundary = this.dashDir > 0 ? arenaMaxX() + 0.3 : arenaMinX() - 0.3;
        const length = Math.max(1, Math.abs(boundary - this.x));
        const mid = (this.x + boundary) / 2;
        this.sweepLane.scale.set(length, 2.3, 1);
        this.sweepLane.position.set(mid, G + 1.75, 1.5);
        this.sweepLine.scale.set(length, 0.085, 1);
        this.sweepLine.position.set(mid, G + 1.75, 1.56);
        this.sweepLaneMat.opacity = 0.16 + pulse * 0.16;
        this.sweepLineMat.opacity = 0.72 + pulse * 0.26;
      } else if (name === 'sunburst') {
        this.burstRing.visible = true;
        this.burstRing.position.set(this.x, G + 0.1, 1.25);
        this.burstRingMat.opacity = 0.25 + pulse * 0.45;
        this.burstRing.scale.setScalar(0.7 + ch * 0.5);
      }
    } else if (this.state === 'active' && name === 'quake') {
      this.quakePillarGroup.visible = true;
      const p = clamp(this.stateTime / 0.1, 0, 1);
      const retract = 1 - clamp((this.stateTime - 0.36) / 0.2, 0, 1);
      const h = 3.6 * easeOutCubic(p) * retract;
      for (let i = 0; i < this.quakePillars.length; i++) {
        const pillar = this.quakePillars[i];
        pillar.position.set(this.quakeXs[i] ?? this.x, G, 1.32);
        pillar.scale.set(1, Math.max(0.01, h), 1);
        pillar.visible = h > 0.02;
      }
    }
  }

  private updateVisuals(dt: number, time: number): void {
    const charge = this.charge;
    const name = this.currentAttack;
    let rise = 0;
    if (this.state === 'intro') rise = -(1 - easeOutCubic(clamp(this.stateTime / 1.8, 0, 1))) * 5.6;
    const bob = this.state === 'idle' || this.state === 'recover' ? Math.sin(time * 1.7) * 0.05 : 0;
    let lean = 0;
    if (name === 'sweep' && (this.state === 'active' || this.state === 'recover')) lean = this.dashDir * (this.state === 'active' ? 0.14 : 0.05);
    this.group.position.set(this.x + (this.flashTimer > 0 ? (Math.random() - 0.5) * 0.1 : 0), G + rise, 0.84);
    this.group.rotation.z = lerp(this.group.rotation.z, lean, 1 - Math.exp(-dt * 9));
    this.figure.position.y = bob;
    this.figure.scale.x = this.facing;

    // Outfit squash on wind-up, stretch on release
    let squash = 0;
    if (this.state === 'telegraph' && (name === 'quake' || name === 'rain' || name === 'sunburst')) squash = charge * 0.12;
    this.figure.scale.y = 1 - squash;

    // Arms
    let armR = 0.16, armL = -0.16;
    if (this.state === 'intro') {
      const t = clamp(this.stateTime / 1.8, 0, 1);
      const lift = Math.sin(t * Math.PI) * 1.9;
      armR = 0.16 + lift;
      armL = -(0.16 + lift);
    } else if (this.state === 'telegraph') {
      const c = easeOutCubic(charge);
      if (name === 'quake' || name === 'rain' || name === 'sunburst') {
        armR = 0.16 + 1.9 * c;
        armL = -(0.16 + 1.9 * c);
      } else if (name === 'volley') {
        armR = 0.16 + 1.25 * c;
        armL = -(0.16 + 0.75 * c);
      } else if (name === 'sweep') {
        armR = 0.16 + 0.5 * c;
        armL = -(0.16 + 0.5 * c);
      }
    } else if (this.state === 'active') {
      if (name === 'quake') { armR = -0.05; armL = 0.05; }
      else if (name === 'volley') { armR = 1.5; armL = -0.9; }
      else if (name === 'sweep') { armR = 0.75; armL = -0.55; }
      else { armR = 2.0; armL = -2.0; }
    } else if (this.state === 'transition') {
      const s = 0.9 + 0.5 * Math.sin(time * 9);
      armR = 0.16 + s;
      armL = -(0.16 + s);
    } else {
      const sway = Math.sin(time * 1.6) * 0.05;
      armR = 0.16 + sway;
      armL = -(0.16 + sway);
    }
    const k = 1 - Math.exp(-dt * 13);
    this.armR.rotation.z = lerp(this.armR.rotation.z, armR, k);
    this.armL.rotation.z = lerp(this.armL.rotation.z, armL, k);

    // Colour and glow
    const kc = 1 - Math.exp(-dt * 7);
    this.sunMat.color.lerp(this.phaseColor, kc);
    this.eyeMat.color.lerp(this.phaseColor, kc);
    this.auraMat.color.lerp(this.phaseColor, kc);
    this.sunGlowMat.color.lerp(this.phaseColor, kc);
    this.sunDisc.scale.setScalar(1 + 0.08 * Math.sin(time * 4.2) + charge * 0.35);
    this.sunGlowMat.opacity = 0.42 + charge * 0.3 + 0.1 * Math.sin(time * 5);
    this.auraMat.opacity = (this.phase === 3 ? 0.3 : 0.2) + charge * 0.16;
    this.aura.scale.setScalar(5.8 + Math.sin(time * 2.2) * 0.25 + charge * 1.0);
    this.hitFlashMat.opacity = clamp(this.flashTimer / 0.14, 0, 1) * 0.5;
    this.crownSpikes.rotation.z = time * 0.5;
    this.headGroup.rotation.y = Math.sin(time * 0.9) * 0.08;
    this.headGroup.rotation.z = Math.sin(time * 1.3) * 0.03;
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.32 + bob * 0.5;
  }

  private updateDead(dt: number): void {
    const t = this.stateTime;
    this.clearHazards();
    if (t < 1.7) {
      this.group.position.set(this.x + Math.sin(t * 41) * 0.08, G + Math.sin(t * 13) * 0.1 - t * 0.35, 0.84);
      this.group.rotation.z += dt * 1.1;
      this.figure.scale.set(1 - t * 0.1, Math.max(0.05, 1 - t * 0.16), 1);
      this.hitFlashMat.opacity = Math.max(0, 0.6 - t * 0.4);
      if (Math.random() < dt * 26) {
        const px = this.x + (Math.random() - 0.5) * 3.0;
        const py = G + 0.5 + Math.random() * 4.2;
        this.fx.burst(px, py, { count: 8, colors: ['#ffd36b', '#9ff4ff', '#ffd9f2', '#ffffff'], speed: 6, life: 0.5, size: 0.26, gravity: 3 });
        this.fx.ring(px, py, Math.random() > 0.5 ? '#9ff4ff' : '#ffd36b', 1.9, 0.35, 0.7);
        if (Math.random() < 0.35) this.audio.sfx('explosion');
      }
    } else {
      this.group.visible = false;
    }
  }
}
