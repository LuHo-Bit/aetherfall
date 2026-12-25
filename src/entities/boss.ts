import * as THREE from 'three';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { World } from '../world/world';
import type { Player } from './player';
import type { ProjectileSystem } from './projectiles';
import {
  BOSS_MAX_HP, WORLD_W, WORLD_H, clamp, lerp, damp, easeOutCubic, rowTopY, yToRow,
} from '../core/types';
import { makeGlowSprite } from '../world/textures';
import { makeCoreTexture, makeOverlayTexture } from './bossTextures';

export type BossState = 'dormant' | 'intro' | 'idle' | 'telegraph' | 'active' | 'recover' | 'transition' | 'dead';
type AttackName = 'spore' | 'slam' | 'radial' | 'summon' | 'dash' | 'laser' | 'despair';

export interface BossHooks {
  onIntroStart(): void;
  onPhaseChange(phase: number): void;
  onDefeated(): void;
  spawnDrones(x: number, y: number, count: number): void;
  shake(amount: number): void;
  hitstop(sec: number): void;
}

const ATTACKS: Record<AttackName, { tele: number; active: number; recover: number }> = {
  spore: { tele: 0.68, active: 0.72, recover: 0.45 },
  slam: { tele: 1.0, active: 0.55, recover: 0.45 },
  radial: { tele: 0.78, active: 0.45, recover: 0.45 },
  summon: { tele: 0.6, active: 0.35, recover: 0.55 },
  dash: { tele: 0.82, active: 1.6, recover: 0.6 },
  laser: { tele: 1.5, active: 1.25, recover: 0.68 },
  despair: { tele: 0.72, active: 0.4, recover: 0.5 },
};

const CYCLES: Record<number, AttackName[]> = {
  1: ['spore', 'slam', 'spore', 'slam'],
  2: ['radial', 'summon', 'dash', 'radial', 'dash'],
  3: ['laser', 'despair', 'laser', 'despair'],
};

const PHASE_COLORS = ['#7ff7ff', '#9dffd0', '#ff6ee7'];
const DORMANT_COLOR = '#3f7f88';
// The Warden hovers this far above the ground under it and its root pillar rises this far.
const HOVER_OFFSET = 7.15;
const PILLAR_TOP_OFFSET = 10.2;
// The Warden can be summoned anywhere in the world, so its only limits are the world edges.
const BOUND_LEFT = 3;
const BOUND_RIGHT = WORLD_W - 3;

export const PHASE_LABELS: Record<number, string> = {
  1: 'PHASE I — THE AWAKENING',
  2: 'PHASE II — THE OVERGROWTH',
  3: 'PHASE III — THE RESONANCE LEAK',
};

export class Boss {
  readonly group = new THREE.Group();
  state: BossState = 'dormant';
  hp = BOSS_MAX_HP;
  readonly maxHp = BOSS_MAX_HP;
  phase = 1;
  x = 0;
  y = 0;
  stateTime = 0;
  currentAttack: AttackName | null = null;

  private hooks: BossHooks | null = null;
  private summonX = 0;
  // Ground height under the Warden; follows the player's ground after it is summoned.
  private groundY = 105;
  private slamGroundY = 105;
  private cyclePos = 0;
  private activeDur = 1;
  private fired = 0;
  private attackFired = false;
  private dashHit = false;
  private dashDir: 1 | -1 = 1;
  private laneY = 0;
  private slamX = 0;
  private aimAngle = 0;
  private beamAngle = 0;
  private laserLocked = false;
  private sweepStart = 0;
  private sweepEnd = 0;
  private flashTimer = 0;
  private time = 0;

  // Visuals
  private coreGroup = new THREE.Group();
  private eyeGroup = new THREE.Group();
  private eyeMat!: THREE.MeshBasicMaterial;
  private eyeGlow!: THREE.Sprite;
  private eyeGlowMat!: THREE.SpriteMaterial;
  private overlayMat!: THREE.MeshBasicMaterial;
  private aura!: THREE.Sprite;
  private auraMat!: THREE.SpriteMaterial;
  private armGlowMat!: THREE.MeshStandardMaterial;
  private vineMat!: THREE.MeshStandardMaterial;
  private leafMat!: THREE.MeshStandardMaterial;
  private leafLightMat!: THREE.MeshStandardMaterial;
  private ringA!: THREE.Mesh;
  private ringB!: THREE.Mesh;
  private armA = new THREE.Group();
  private armB = new THREE.Group();
  private spikes = new THREE.Group();
  private hitFlashMat!: THREE.MeshBasicMaterial;
  private phaseColor = new THREE.Color(PHASE_COLORS[0]);
  private dormantColor = new THREE.Color(DORMANT_COLOR);
  private tmpColor = new THREE.Color();

  // Hazards (scene-space)
  private slamWarnGroup = new THREE.Group();
  private slamColumn!: THREE.Mesh;
  private slamZone!: THREE.Mesh;
  private slamGlow!: THREE.Mesh;
  private slamColumnMat!: THREE.MeshBasicMaterial;
  private slamZoneMat!: THREE.MeshBasicMaterial;
  private slamGlowMat!: THREE.MeshBasicMaterial;
  private rootPillarGroup = new THREE.Group();
  private dashWarnGroup = new THREE.Group();
  private dashLaneMat!: THREE.MeshBasicMaterial;
  private dashLineMat!: THREE.MeshBasicMaterial;
  private dashLane!: THREE.Mesh;
  private dashLine!: THREE.Mesh;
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
    this.applyPhase(1);
  }

  // ---------- Visual construction ----------

  private buildVisuals(): void {
    const coreTex = makeCoreTexture();
    const overlayTex = makeOverlayTexture();

    this.aura = makeGlowSprite(PHASE_COLORS[0], 6.4, 0.24);
    this.aura.position.set(0, 0, -0.6);
    this.group.add(this.aura);
    this.auraMat = this.aura.material as THREE.SpriteMaterial;

    this.group.add(this.coreGroup);
    const coreMat = new THREE.MeshStandardMaterial({
      map: coreTex, roughness: 0.62, metalness: 0.38, emissive: '#1f2c25', emissiveIntensity: 0.4,
    });
    this.coreGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.25, 30, 22), coreMat));

    this.overlayMat = new THREE.MeshBasicMaterial({
      map: overlayTex, color: PHASE_COLORS[0], transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.coreGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.28, 30, 22), this.overlayMat));

    // Wrapped vines
    this.vineMat = new THREE.MeshStandardMaterial({ color: '#2f8259', emissive: '#0f3d2b', emissiveIntensity: 0.6, roughness: 0.85 });
    const vineConfigs: [number, number, number][] = [
      [0.5, 0.3, 0.8], [1.25, -0.4, 2.4], [-0.8, 0.9, -0.5], [0.2, 1.35, 4.1], [1.9, 0.2, 1.5],
    ];
    for (const [rx, ry, rz] of vineConfigs) {
      const vine = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.07, 6, 30, Math.PI * 1.18), this.vineMat);
      vine.rotation.set(rx, ry, rz);
      vine.scale.set(1, 1.03, 1);
      this.coreGroup.add(vine);
    }
    // Moss pads
    const padMat = new THREE.MeshStandardMaterial({ color: '#3d9a67', emissive: '#164a33', emissiveIntensity: 0.45, roughness: 0.9, flatShading: true });
    for (const [x, y, z, sc] of [[-0.6, 1.0, 0.45, 1], [0.75, 0.82, 0.4, 0.8], [-0.95, 0.2, 0.7, 0.75], [0.35, 1.12, 0.2, 0.7]] as [number, number, number, number][]) {
      const pad = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), padMat);
      pad.position.set(x, y, z);
      pad.scale.set(sc * 1.15, sc * 0.55, sc * 0.8);
      pad.rotation.z = x * 0.8;
      this.coreGroup.add(pad);
    }
    // Leaves sprouting from the top and sides
    this.leafMat = new THREE.MeshStandardMaterial({ color: '#2a9468', emissive: '#0d3d2c', emissiveIntensity: 0.5, roughness: 0.8, flatShading: true });
    this.leafLightMat = new THREE.MeshStandardMaterial({ color: '#66d692', emissive: '#1a6042', emissiveIntensity: 0.55, roughness: 0.75, flatShading: true });
    const leafAngles = [-2.25, -1.78, -1.32, -0.86, -0.42, 0.1, 2.5, 3.4];
    leafAngles.forEach((a, i) => {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.64, 4), i % 2 === 0 ? this.leafMat : this.leafLightMat);
      const r = 1.32;
      leaf.position.set(Math.cos(a) * r, Math.sin(a) * r + 0.05, 0.3 + (i % 2) * 0.18);
      leaf.rotation.z = a - Math.PI / 2;
      leaf.scale.set(0.9, 1, 0.42);
      this.coreGroup.add(leaf);
    });
    // Phase 3 crystal spikes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const spikeMat = new THREE.MeshStandardMaterial({
        color: '#ff9aea', emissive: '#ff3fd0', emissiveIntensity: 2.1, roughness: 0.25, metalness: 0.2, flatShading: true,
      });
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.62, 5), spikeMat);
      const r = 1.42;
      spike.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.18 + (i % 2) * 0.3);
      spike.rotation.z = a - Math.PI / 2;
      this.spikes.add(spike);
    }
    this.spikes.visible = false;
    this.coreGroup.add(this.spikes);

    // Gyroscope rings
    const ringMatA = new THREE.MeshStandardMaterial({ color: '#c49a56', roughness: 0.35, metalness: 0.7, emissive: '#4a3210', emissiveIntensity: 0.5 });
    const ringMatB = new THREE.MeshStandardMaterial({ color: '#55616f', roughness: 0.4, metalness: 0.65, emissive: '#15222e', emissiveIntensity: 0.35 });
    this.ringA = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.05, 7, 52), ringMatA);
    this.ringA.rotation.set(1.05, 0.3, 0);
    this.ringB = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.036, 7, 52), ringMatB);
    this.ringB.rotation.set(-0.5, 0.9, 0.2);
    this.coreGroup.add(this.ringA, this.ringB);

    // Eye assembly on the front of the core
    this.eyeMat = new THREE.MeshBasicMaterial({ color: PHASE_COLORS[0], toneMapped: false });
    const socketMat = new THREE.MeshBasicMaterial({ color: '#061018', toneMapped: false });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#140b18', toneMapped: false });
    const glareMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const eyeRingMat = new THREE.MeshStandardMaterial({ color: '#8e6e48', roughness: 0.32, metalness: 0.72, emissive: '#3c270c', emissiveIntensity: 0.5 });
    const eyeDarkMetal = new THREE.MeshStandardMaterial({ color: '#33343d', roughness: 0.4, metalness: 0.65 });
    this.eyeGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.14, 10, 32), eyeRingMat));
    const darkRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 7, 28), eyeDarkMetal);
    darkRing.position.z = 0.06;
    this.eyeGroup.add(darkRing);
    const socket = new THREE.Mesh(new THREE.CircleGeometry(0.49, 30), socketMat);
    socket.position.z = 0.035;
    this.eyeGroup.add(socket);
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.35, 30), this.eyeMat);
    iris.position.z = 0.07;
    this.eyeGroup.add(iris);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.145, 22), pupilMat);
    pupil.position.z = 0.085;
    pupil.scale.set(0.62, 1.15, 1);
    this.eyeGroup.add(pupil);
    const glare = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), glareMat);
    glare.position.set(-0.1, 0.13, 0.095);
    this.eyeGroup.add(glare);
    const glare2 = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), glareMat);
    glare2.position.set(0.11, -0.11, 0.095);
    this.eyeGroup.add(glare2);
    this.eyeGroup.position.set(0.18, 0.24, 1.13);
    this.coreGroup.add(this.eyeGroup);

    this.eyeGlow = makeGlowSprite(PHASE_COLORS[0], 2.9, 0.55);
    this.eyeGlow.position.set(0.18, 0.24, 1.45);
    this.eyeGlowMat = this.eyeGlow.material as THREE.SpriteMaterial;
    this.coreGroup.add(this.eyeGlow);

    // Detached mechanical arms
    this.armGlowMat = new THREE.MeshStandardMaterial({ color: '#7ff7ff', emissive: '#7ff7ff', emissiveIntensity: 1.6, roughness: 0.3, toneMapped: false });
    const bronze = new THREE.MeshStandardMaterial({ color: '#705944', roughness: 0.55, metalness: 0.55, emissive: '#1e150d', emissiveIntensity: 0.3 });
    const bronzeDark = new THREE.MeshStandardMaterial({ color: '#4c403c', roughness: 0.5, metalness: 0.6 });
    const steel = new THREE.MeshStandardMaterial({ color: '#5e6672', roughness: 0.38, metalness: 0.7, emissive: '#141c26', emissiveIntensity: 0.3 });
    const armGold = new THREE.MeshStandardMaterial({ color: '#c59a55', roughness: 0.32, metalness: 0.75, emissive: '#4d310d', emissiveIntensity: 0.5 });
    const mossMat = new THREE.MeshStandardMaterial({ color: '#3a8f63', roughness: 0.9, emissive: '#14402e', emissiveIntensity: 0.45, flatShading: true });
    const buildArm = (pivot: THREE.Group) => {
      const root = new THREE.Group();
      root.scale.setScalar(0.94);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), bronze);
      shoulder.position.set(1.72, 0, 0.08);
      shoulder.scale.set(0.95, 1, 1);
      root.add(shoulder);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), armGold);
      cap.position.set(1.72, 0.34, 0.12);
      root.add(cap);
      const shoulderMoss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), mossMat);
      shoulderMoss.position.set(1.76, 0.25, 0.28);
      shoulderMoss.scale.set(1.15, 0.7, 0.8);
      root.add(shoulderMoss);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.27, 0.29), bronzeDark);
      upper.position.set(2.14, 0.05, 0.05);
      upper.rotation.z = 0.17;
      root.add(upper);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 9), steel);
      elbow.position.set(2.5, 0.13, 0.06);
      root.add(elbow);
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.31, 0.33), bronze);
      forearm.position.set(2.74, 0.05, 0.09);
      forearm.rotation.z = -0.38;
      root.add(forearm);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.37, 0), steel);
      fist.position.set(3.0, -0.16, 0.14);
      fist.scale.set(1, 0.95, 0.9);
      fist.rotation.z = 0.3;
      root.add(fist);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.05), this.armGlowMat);
      plate.position.set(2.99, -0.12, 0.45);
      plate.rotation.z = -0.38;
      root.add(plate);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.05), this.armGlowMat);
      strip.position.set(2.14, 0.185, 0.2);
      strip.rotation.z = 0.17;
      root.add(strip);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.3, 0.05), this.armGlowMat);
      knuckle.position.set(3.0, -0.14, 0.46);
      root.add(knuckle);
      pivot.add(root);
    };
    buildArm(this.armA);
    buildArm(this.armB);
    this.armA.rotation.z = 0.55;
    this.armB.rotation.z = Math.PI - 0.35;
    this.group.add(this.armA, this.armB);

    this.hitFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(1.45, 18, 12), this.hitFlashMat));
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
    // Root slam warning
    this.slamColumnMat = new THREE.MeshBasicMaterial({ color: '#ff2747', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.slamColumn = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.slamColumnMat);
    this.slamColumn.renderOrder = 14;
    this.slamZoneMat = new THREE.MeshBasicMaterial({ color: '#ff3b4f', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.slamZone = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.24), this.slamZoneMat);
    this.slamGlowMat = new THREE.MeshBasicMaterial({ color: '#ff334d', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.slamGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 1.0), this.slamGlowMat);
    this.slamWarnGroup.add(this.slamGlow, this.slamZone, this.slamColumn);
    this.slamWarnGroup.visible = false;
    this.scene.add(this.slamWarnGroup);

    // Root pillar
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.8, 1, 8).translate(0, -0.5, 0),
      new THREE.MeshStandardMaterial({ color: '#55402f', emissive: '#ff7a35', emissiveIntensity: 0.65, roughness: 0.75, flatShading: true }),
    );
    const pillarCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 1, 8).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ color: '#ffb25c', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    pillarCore.position.z = 0.2;
    this.rootPillarGroup.add(pillar, pillarCore);
    this.rootPillarGroup.position.z = 1.36;
    this.rootPillarGroup.visible = false;
    this.scene.add(this.rootPillarGroup);

    // Dash lane warning
    this.dashLaneMat = new THREE.MeshBasicMaterial({ color: '#ff2f4c', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.dashLane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.dashLaneMat);
    this.dashLane.renderOrder = 14;
    this.dashLineMat = new THREE.MeshBasicMaterial({ color: '#ff8a94', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.dashLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.dashLineMat);
    this.dashLine.renderOrder = 14;
    this.dashWarnGroup.add(this.dashLane, this.dashLine);
    this.dashWarnGroup.visible = false;
    this.scene.add(this.dashWarnGroup);

    // Laser sight
    const sight = this.makeAnchoredPlane('#ff3652', 0.9);
    this.sightCore = sight.mesh;
    this.sightCoreMat = sight.mat;
    this.sightCore.scale.set(46, 0.075, 1);
    this.sightCore.renderOrder = 16;
    const sightGlow = this.makeAnchoredPlane('#ff2f4f', 0.22);
    this.sightGlowMat = sightGlow.mat;
    sightGlow.mesh.scale.set(46, 0.28, 1);
    this.sightGroup.add(sightGlow.mesh, this.sightCore);
    this.sightGroup.visible = false;
    this.scene.add(this.sightGroup);

    // Sweeping laser beam
    const outer = this.makeAnchoredPlane('#ff2f86', 0.34);
    this.beamOuterMat = outer.mat;
    outer.mesh.scale.set(46, 1.4, 1);
    outer.mesh.renderOrder = 17;
    const mid = this.makeAnchoredPlane('#ff7be6', 0.95);
    this.beamMid = mid.mesh;
    this.beamMidMat = mid.mat;
    this.beamMid.scale.set(46, 0.62, 1);
    this.beamMid.renderOrder = 18;
    const core = this.makeAnchoredPlane('#fff4ff', 1);
    core.mesh.scale.set(46, 0.2, 1);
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

  hpRatio(): number { return this.hp / this.maxHp; }

  // True while the Warden waits, unsummoned: no body and no hazards are drawn.
  isDormant(): boolean { return this.state === 'dormant'; }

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

  // Summons the Warden at (x, groundY): the player can use the Awakening item anywhere.
  startFight(hooks: BossHooks, x: number, groundY: number): void {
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
    this.slamX = this.summonX;
    this.slamGroundY = groundY;
    this.laneY = this.groundY + HOVER_OFFSET;
    this.y = this.hoverY + 0.25;
    this.group.position.set(this.x, this.y, 0.78);
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.applyPhase(1);
    this.clearHazards();
    hooks.onIntroStart();
  }

  // Top of the first solid floor below the player, used to keep the Warden at the player's ground level.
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
    if (Math.hypot(cx - this.x, cy - this.y) > 1.58) return null;
    const wx = this.x, wy = this.y + 0.24;
    const nx = clamp(wx, x0, x1), ny = clamp(wy, y0, y1);
    return { weak: Math.hypot(nx - wx, ny - wy) < 0.8, x: cx, y: cy };
  }

  takeDamage(baseAmount: number, weak: boolean, crit: boolean, hooks: BossHooks): { dealt: number; died: boolean } {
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
    this.fx.ring(this.x, this.y, color, 7.5, 0.85, 1);
    this.fx.ring(this.x, this.y, '#ffffff', 4.2, 0.5, 0.8);
    this.fx.burst(this.x, this.y, { count: 44, colors: [color, '#ffffff', '#ffd36b'], speed: 12, life: 0.9, size: 0.28, drag: 1.5 });
    this.audio.sfx('phase');
    this.hooks?.onPhaseChange(target);
  }

  private die(hooks: BossHooks): void {
    this.state = 'dead';
    this.stateTime = 0;
    this.currentAttack = null;
    this.clearHazards();
    this.projectiles.clear(true);
    this.fx.ring(this.x, this.y, '#ffd36b', 9, 0.9, 1);
    this.fx.ring(this.x, this.y, '#7ff7ff', 5.5, 0.6, 0.9);
    this.fx.burst(this.x, this.y, { count: 60, colors: ['#7ff7ff', '#ffd36b', '#ff8fd6', '#ffffff'], speed: 13, life: 1.1, size: 0.32, drag: 1.3, gravity: 3 });
    this.audio.sfx('explosion');
    hooks.shake(0.8);
    hooks.onDefeated();
  }

  private applyPhase(phase: number): void {
    this.phaseColor.set(PHASE_COLORS[phase - 1]);
    this.spikes.visible = phase >= 3;
    if (phase >= 3) {
      this.vineMat.color.set('#6e4387'); this.vineMat.emissive.set('#6d2c8f');
      this.leafMat.color.set('#8a4a9e'); this.leafMat.emissive.set('#4a1c62');
      this.leafLightMat.color.set('#ff8fd6'); this.leafLightMat.emissive.set('#8f2b6e');
    } else if (phase === 2) {
      this.vineMat.color.set('#3f9e60'); this.vineMat.emissive.set('#19552e');
      this.leafMat.color.set('#45b878'); this.leafMat.emissive.set('#145238');
      this.leafLightMat.color.set('#9bf0b0'); this.leafLightMat.emissive.set('#2a6f47');
    } else {
      this.vineMat.color.set('#2f8259'); this.vineMat.emissive.set('#0f3d2b');
      this.leafMat.color.set('#2a9468'); this.leafMat.emissive.set('#0d3d2c');
      this.leafLightMat.color.set('#66d692'); this.leafLightMat.emissive.set('#1a6042');
    }
  }

  // ---------- Hazards ----------

  private clearHazards(): void {
    this.slamWarnGroup.visible = false;
    this.rootPillarGroup.visible = false;
    this.dashWarnGroup.visible = false;
    this.sightGroup.visible = false;
    this.beamGroup.visible = false;
  }

  private get phaseSpeed(): number { return this.phase === 1 ? 1 : this.phase === 2 ? 1.2 : 1.5; }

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
    this.laserLocked = false;
    if (name === 'slam') {
      this.slamX = clamp(player.x, BOUND_LEFT + 2.0, BOUND_RIGHT - 2.0);
      this.slamGroundY = this.groundY;
    } else if (name === 'dash') {
      let dir: 1 | -1 = player.x >= this.x ? 1 : -1;
      if (this.x + dir * 5 > BOUND_RIGHT - 2.5 || this.x + dir * 5 < BOUND_LEFT + 2.5) dir = dir === 1 ? -1 : 1;
      this.dashDir = dir;
      this.laneY = this.y;
    } else if (name === 'laser') {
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
    if (name === 'summon') {
      hooks?.spawnDrones(clamp(this.x, BOUND_LEFT, BOUND_RIGHT), this.y + 0.5, 2);
      this.attackFired = true;
      this.audio.sfx('teleport');
      this.fx.ring(this.x, this.y, '#9dffb0', 2.8, 0.4, 0.8);
      this.fx.burst(this.x, this.y, { count: 14, colors: ['#9dffb0', '#ffe38c'], speed: 5, life: 0.5, size: 0.2 });
    } else if (name === 'laser') {
      this.sweepStart = this.aimAngle;
      const rightSide = Math.cos(this.aimAngle) >= 0;
      this.sweepEnd = this.sweepStart + (rightSide ? -1.68 : 1.68);
      this.beamAngle = this.sweepStart;
      this.audio.sfx('laser');
      this.fx.ring(this.x, this.y, '#ff5bd8', 3.6, 0.42, 0.75);
      hooks?.shake(0.2);
    } else if (name === 'dash') {
      this.activeDur = 1.6;
      this.audio.sfx('dash');
      this.fx.ring(this.x, this.y, '#9dffd0', 3.0, 0.35, 0.6);
    }
  }

  private endActive(): void {
    this.rootPillarGroup.visible = false;
    this.beamGroup.visible = false;
    this.state = 'recover';
    this.stateTime = 0;
  }

  private updateTelegraph(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const tele = ATTACKS[name].tele;
    if (name === 'laser' && !this.laserLocked) {
      this.aimAngle = Math.atan2(player.centerY - this.y, player.centerX - this.x);
      if (this.stateTime >= tele - 0.55) this.laserLocked = true;
    } else if (name === 'dash') {
      this.y = damp(this.y, this.laneY, 30, dt);
    }
    if (this.stateTime >= tele) this.beginActive();
  }

  private updateActive(dt: number, player: Player): void {
    const name = this.currentAttack!;
    const hooks = this.hooks;
    if (!hooks) return;
    const ground = this.groundY;
    if (name === 'spore') {
      const thresholds = [0, 0.2, 0.4];
      while (this.fired < 3 && this.stateTime >= thresholds[this.fired]) {
        const base = Math.atan2(player.centerY - this.y, player.centerX - this.x);
        const a = base + (this.fired - 1) * 0.11;
        this.projectiles.spawn('spore', this.x + Math.cos(a) * 1.5, this.y + Math.sin(a) * 1.5, Math.cos(a) * 5.3, Math.sin(a) * 5.3);
        this.audio.sfx('shoot');
        this.fx.burst(this.x + Math.cos(a) * 1.5, this.y + Math.sin(a) * 1.5, { count: 6, colors: ['#8cff6a', '#e9ffd6'], speed: 3, life: 0.3, size: 0.16, angle: a, spread: 1.0 });
        this.fx.ring(this.x + Math.cos(a) * 1.5, this.y + Math.sin(a) * 1.5, '#8cff6a', 1.3, 0.25, 0.45);
        this.fired++;
      }
    } else if (name === 'radial') {
      if (!this.attackFired) {
        const count = 8;
        const offset = (this.cyclePos % 2) * (Math.PI / 8);
        const speed = this.phase >= 3 ? 5.4 : 4.9;
        for (let i = 0; i < count; i++) {
          const a = offset + (i / count) * Math.PI * 2;
          this.projectiles.spawn('radial', this.x + Math.cos(a) * 1.6, this.y + Math.sin(a) * 1.6, Math.cos(a) * speed, Math.sin(a) * speed);
        }
        this.attackFired = true;
        this.audio.sfx('shoot');
        this.fx.ring(this.x, this.y, '#62dcff', 3.0, 0.38, 0.75);
        hooks.shake(0.12);
      }
    } else if (name === 'dash') {
      this.x = clamp(this.x + this.dashDir * 26 * dt, BOUND_LEFT + 2.2, BOUND_RIGHT - 2.2);
      this.fx.trail(this.x - this.dashDir * 1.2, this.y + (Math.random() - 0.5) * 1.5, '#9dffd0', 0.34, 0.35);
      this.fx.trail(this.x - this.dashDir * 1.6, this.y + (Math.random() - 0.5) * 1.2, '#ff6b7a', 0.22, 0.3);
      if (!this.dashHit && !player.dead) {
        if (Math.abs(player.centerX - this.x) < 1.65 && Math.abs(player.centerY - this.y) < 1.75) {
          const res = player.takeDamage(20, this.x);
          if (res === 'dodged') {
            this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            this.audio.sfx('dashDing');
          } else if (res === 'hit' || res === 'dead') {
            this.dashHit = true;
            this.fx.burst(player.centerX, player.centerY, { count: 12, colors: ['#ff6b7a', '#ffffff'], speed: 5, life: 0.4, size: 0.2 });
            hooks.shake(0.45);
          }
        }
      }
      const atEdge = this.dashDir > 0 ? this.x >= BOUND_RIGHT - 2.25 : this.x <= BOUND_LEFT + 2.25;
      if (atEdge) this.endActive();
    } else if (name === 'slam') {
      const slamGround = this.slamGroundY;
      if (!this.attackFired && this.stateTime >= 0.06) {
        this.attackFired = true;
        const hit = Math.abs(player.centerX - this.slamX) < 1.7 && player.y < slamGround + 2.0;
        if (hit && !player.dead) {
          const res = player.takeDamage(18, this.slamX);
          if (res === 'dodged') {
            this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            this.audio.sfx('dashDing');
          }
        }
        this.audio.sfx('slam');
        hooks.shake(0.55);
        this.fx.ring(this.slamX, slamGround + 0.15, '#ffb35c', 3.7, 0.5, 0.9);
        this.fx.ring(this.slamX, slamGround + 0.2, '#c8ff8a', 2.4, 0.4, 0.7);
        this.fx.burst(this.slamX, slamGround + 0.2, { count: 26, colors: ['#ffb35c', '#6b4a35', '#c8ff8a', '#ffffff'], speed: 8, life: 0.65, size: 0.22, angle: Math.PI / 2, spread: 2.5, gravity: 14 });
      }
      if (this.attackFired && Math.random() < dt * 26) {
        this.fx.burst(this.slamX + (Math.random() - 0.5) * 2.6, slamGround + 0.15, { count: 1, colors: ['#c8ff8a', '#ffb35c'], speed: 2.5, life: 0.5, size: 0.18, angle: Math.PI / 2, spread: 1.6, gravity: 6 });
      }
    } else if (name === 'laser') {
      const t = clamp(this.stateTime / this.activeDur, 0, 1);
      this.beamAngle = lerp(this.sweepStart, this.sweepEnd, t);
      const dirx = Math.cos(this.beamAngle), diry = Math.sin(this.beamAngle);
      if (!player.dead) {
        const px = player.centerX - this.x, py = player.centerY - this.y;
        const proj = clamp(px * dirx + py * diry, 1.0, 46);
        const dist = Math.hypot(px - proj * dirx, py - proj * diry);
        if (dist < 0.68 && proj > 1.25) {
          const res = player.takeDamage(22, this.x);
          if (res === 'dodged') {
            this.fx.number(player.x, player.y + 1.35, 'DODGED', '#8ff7ff', 0.42);
            this.audio.sfx('dashDing');
            this.fx.burst(player.centerX, player.centerY, { count: 10, colors: ['#ff8ee9', '#ffffff', '#8ff7ff'], speed: 4.5, life: 0.35, size: 0.18 });
          } else if (res === 'hit' || res === 'dead') {
            this.fx.burst(player.centerX, player.centerY, { count: 12, colors: ['#ff6ee7', '#ffffff'], speed: 5, life: 0.4, size: 0.2 });
            hooks.shake(0.4);
          }
        }
      }
      if (diry < -0.05) {
        const distToGround = (ground + 0.15 - this.y) / diry;
        if (distToGround > 1.5 && distToGround < 46 && Math.random() < dt * 40) {
          const gx = this.x + dirx * distToGround;
          this.fx.burst(gx, ground + 0.18, { count: 2, colors: ['#ff8ee9', '#ffe6ff', '#ffd36b'], speed: 4.5, life: 0.4, size: 0.2, angle: Math.PI / 2, spread: 2.2, gravity: 8 });
        }
      }
    } else if (name === 'despair') {
      if (!this.attackFired) {
        const count = 6;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + this.time * 0.7;
          const sp = 4.6 + (i % 2) * 1.2;
          this.projectiles.spawn('despair', this.x + Math.cos(a) * 1.55, this.y + Math.sin(a) * 1.2 + 0.15, Math.cos(a) * sp, Math.sin(a) * sp + 3.6);
        }
        this.attackFired = true;
        this.audio.sfx('shoot');
        this.fx.ring(this.x, this.y, '#ff8a5c', 3.2, 0.4, 0.8);
        hooks.shake(0.14);
      }
    }
  }

  // ---------- Update ----------

  update(dt: number, time: number, player: Player, world: World, hooks: BossHooks): void {
    this.time = time;
    this.hooks = hooks;
    if (this.state === 'dormant') {
      // Not summoned: the Warden is fully hidden.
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
    // Follow the ground under the player so the fight works on any terrain.
    const playerGround = this.groundUnder(world, player.x, player.y);
    this.groundY = damp(this.groundY, clamp(playerGround, 2, WORLD_H - 4), 2.2, dt);
    const sm = this.phaseSpeed;
    switch (this.state) {
      case 'intro':
        this.x = damp(this.x, this.summonX + Math.sin(time * 0.7) * 0.8, 1.4, dt);
        this.y = damp(this.y, this.hoverY + 0.55 + Math.sin(time * 2.2) * 0.2, 2.2, dt);
        if (this.stateTime >= 1.8) { this.state = 'idle'; this.stateTime = 0; }
        break;
      case 'idle': {
        this.hoverIdle(dt, time, player, sm);
        const gap = this.phase === 1 ? 1.1 : this.phase === 2 ? 0.86 : 0.68;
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
        const rec = ATTACKS[this.currentAttack ?? 'spore'].recover;
        if (this.stateTime >= rec) { this.state = 'idle'; this.stateTime = 0; }
        break;
      }
      case 'transition':
        this.x = damp(this.x, clamp(player.x, BOUND_LEFT, BOUND_RIGHT), 2.4, dt);
        this.y = damp(this.y, this.hoverY + 0.35 + Math.sin(time * 2.3) * 0.25, 2.2, dt);
        if (Math.random() < dt * 20) {
          const a = Math.random() * Math.PI * 2;
          this.fx.burst(this.x + Math.cos(a) * 1.6, this.y + Math.sin(a) * 1.6, { count: 2, colors: [PHASE_COLORS[this.phase - 1], '#ffffff'], speed: 3.5, life: 0.55, size: 0.22 });
        }
        if (this.stateTime >= 2.0) {
          this.state = 'idle';
          this.stateTime = 0;
          this.fx.ring(this.x, this.y, PHASE_COLORS[this.phase - 1], 4.0, 0.5, 0.7);
        }
        break;
    }
    this.updateHazardVisuals(time);
    this.updateVisuals(dt, time, player);
  }

  private hoverIdle(dt: number, time: number, player: Player, speedMult: number): void {
    const targetX = clamp(player.x, BOUND_LEFT, BOUND_RIGHT);
    const maxStep = 2.1 * speedMult * dt;
    if (Math.abs(targetX - this.x) <= maxStep) this.x = targetX;
    else this.x += Math.sign(targetX - this.x) * maxStep;
    this.y = damp(this.y, this.hoverY + Math.sin(time * 1.5) * 0.32, 2.6, dt);
  }

  private updateHazardVisuals(time: number): void {
    this.slamWarnGroup.visible = false;
    this.rootPillarGroup.visible = false;
    this.dashWarnGroup.visible = false;
    this.sightGroup.visible = false;
    this.beamGroup.visible = false;
    const name = this.currentAttack;
    const ground = this.groundY;
    if (this.state === 'telegraph' && name) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 21);
      const ch = this.charge;
      if (name === 'slam') {
        const sg = this.slamGroundY;
        this.slamWarnGroup.visible = true;
        this.slamColumn.position.set(this.slamX, sg, 1.45);
        this.slamColumn.scale.set(0.1 + ch * 0.1, 11.5, 1);
        this.slamColumnMat.opacity = 0.36 + pulse * 0.5;
        this.slamZone.position.set(this.slamX, sg + 0.13, 1.5);
        this.slamGlow.position.set(this.slamX, sg + 0.26, 1.32);
        this.slamZoneMat.opacity = 0.42 + pulse * 0.48;
        this.slamGlowMat.opacity = 0.14 + pulse * 0.16 + ch * 0.1;
      } else if (name === 'dash') {
        this.dashWarnGroup.visible = true;
        const boundary = this.dashDir > 0 ? BOUND_RIGHT - 0.4 : BOUND_LEFT + 0.4;
        const length = Math.max(1, Math.abs(boundary - this.x));
        const mid = (this.x + boundary) / 2;
        this.dashLane.scale.set(length, 2.0, 1);
        this.dashLane.position.set(mid, this.laneY, 1.5);
        this.dashLine.scale.set(length, 0.085, 1);
        this.dashLine.position.set(mid, this.laneY, 1.56);
        this.dashLaneMat.opacity = 0.18 + pulse * 0.16;
        this.dashLineMat.opacity = 0.72 + pulse * 0.26;
      } else if (name === 'laser') {
        this.sightGroup.visible = true;
        this.sightGroup.position.set(this.x, this.y, 1.72);
        this.sightGroup.rotation.z = this.aimAngle;
        this.sightCoreMat.color.set(this.laserLocked ? '#ff1f45' : '#ff5568');
        const lockPulse = 0.5 + 0.5 * Math.sin(time * (this.laserLocked ? 30 : 14));
        this.sightCoreMat.opacity = 0.6 + lockPulse * 0.38;
        this.sightGlowMat.opacity = (this.laserLocked ? 0.24 : 0.12) + lockPulse * 0.16;
        this.sightCore.scale.set(46, this.laserLocked ? 0.095 : 0.06, 1);
      }
    } else if (this.state === 'active' && name) {
      if (name === 'slam') {
        this.rootPillarGroup.visible = true;
        const p = clamp(this.stateTime / 0.08, 0, 1);
        const retract = 1 - clamp((this.stateTime - 0.38) / 0.17, 0, 1);
        const pillarTop = this.slamGroundY + PILLAR_TOP_OFFSET;
        const len = (pillarTop - this.slamGroundY - 0.02) * easeOutCubic(p) * retract;
        this.rootPillarGroup.position.set(this.slamX, pillarTop, 1.36);
        this.rootPillarGroup.scale.set(1, Math.max(0.01, len), 1);
      } else if (name === 'laser') {
        this.beamGroup.visible = true;
        this.beamGroup.position.set(this.x, this.y, 1.72);
        this.beamGroup.rotation.z = this.beamAngle;
        this.beamOuterMat.opacity = 0.3 + 0.08 * Math.sin(time * 31);
        this.beamMidMat.opacity = 0.92 + 0.08 * Math.sin(time * 47);
        this.beamMid.scale.set(46, 0.62 * (0.9 + 0.1 * Math.sin(time * 39) ** 2), 1);
      }
    }
  }

  private updateVisuals(dt: number, time: number, player: Player): void {
    const dormant = this.state === 'dormant';
    const charge = this.charge;
    const bob = dormant ? Math.sin(time * 1.25) * 0.12 : Math.sin(time * 1.9) * 0.07 * (1 - charge * 0.7);
    this.group.position.set(this.x, this.y + bob, 0.78);
    this.group.rotation.z = dormant ? Math.sin(time * 0.6) * 0.025 : Math.sin(time * 1.05) * 0.04 + Math.sin(time * 34) * 0.014 * charge;
    this.group.rotation.y = Math.sin(time * 0.7) * 0.09;

    const target = dormant ? this.dormantColor : this.phaseColor;
    this.tmpColor.copy(target);
    const k = 1 - Math.exp(-dt * 7);
    this.eyeMat.color.lerp(this.tmpColor, k);
    this.overlayMat.color.lerp(this.tmpColor, k);
    this.eyeGlowMat.color.lerp(this.tmpColor, k);
    this.auraMat.color.lerp(this.tmpColor, k);
    this.armGlowMat.color.lerp(this.tmpColor, k);
    this.armGlowMat.emissive.lerp(this.tmpColor, k);

    const eyePulse = 1 + (dormant ? 0.03 : 0.07) * Math.sin(time * 4.2) + (dormant ? 0 : charge * 0.3);
    this.eyeGroup.scale.setScalar(eyePulse);
    this.eyeGroup.position.set(
      0.18 + clamp((player.x - this.x) * 0.028, -0.08, 0.08),
      0.24 + clamp((player.centerY - this.y) * 0.028, -0.08, 0.1),
      1.13,
    );
    this.eyeGlow.position.set(this.eyeGroup.position.x, this.eyeGroup.position.y, 1.45);
    this.eyeGlowMat.opacity = dormant ? 0.12 : 0.48 + charge * 0.32 + 0.08 * Math.sin(time * 5);
    this.overlayMat.opacity = dormant ? 0.32 : 0.6 + charge * 0.3 + 0.1 * Math.sin(time * 3.1);
    this.auraMat.opacity = dormant ? 0.09 : (this.phase === 3 ? 0.34 : 0.24) + charge * 0.2;
    this.aura.scale.setScalar((dormant ? 5.4 : 6.4) + Math.sin(time * 2.4) * 0.25 + charge * 1.2);
    this.hitFlashMat.opacity = clamp(this.flashTimer / 0.14, 0, 1) * 0.5;

    const ringSpeed = dormant ? 0.18 : this.state === 'transition' ? 2.8 : 0.5 + charge * 1.2 + this.phase * 0.18;
    this.ringA.rotation.z = time * ringSpeed;
    this.ringA.rotation.x = 1.05 + Math.sin(time * 0.5) * 0.15;
    this.ringB.rotation.z = -time * ringSpeed * 0.7;
    this.ringB.rotation.y = 0.9 + time * ringSpeed * 0.25;

    const armSpeed = dormant ? 0.28 : this.state === 'transition' ? 3.4 : 0.75 + charge * 0.9 + (this.phase - 1) * 0.16;
    this.armA.rotation.z = time * armSpeed + 0.55;
    this.armB.rotation.z = -time * armSpeed * 0.82 + Math.PI - 0.35;
    const armPulse = 1 + (dormant ? 0 : 0.035 * Math.sin(time * 6 + 1));
    this.armA.scale.setScalar(armPulse);
    this.armB.scale.setScalar(armPulse);
    this.spikes.rotation.z = time * 0.35;
    if (this.phase >= 3) this.spikes.scale.setScalar(1 + 0.08 * Math.sin(time * 5.2));
  }

  private updateDead(dt: number): void {
    const t = this.stateTime;
    this.beamGroup.visible = false;
    this.sightGroup.visible = false;
    this.slamWarnGroup.visible = false;
    this.rootPillarGroup.visible = false;
    this.dashWarnGroup.visible = false;
    if (t < 1.5) {
      this.group.position.set(this.x + Math.sin(t * 41) * 0.08, this.y + Math.sin(t * 13) * 0.1 - t * 0.3, 0.78);
      this.group.rotation.z += dt * 1.2;
      this.eyeGlowMat.opacity = Math.max(0, 0.6 - t * 0.4);
      if (Math.random() < dt * 24) {
        const px = this.x + (Math.random() - 0.5) * 2.8;
        const py = this.y + (Math.random() - 0.5) * 2.4;
        this.fx.burst(px, py, { count: 8, colors: ['#7ff7ff', '#ffd36b', '#ffffff', '#ff8fd6'], speed: 6, life: 0.5, size: 0.26, gravity: 2 });
        this.fx.ring(px, py, Math.random() > 0.5 ? '#ffd36b' : '#7ff7ff', 1.9, 0.35, 0.7);
        if (Math.random() < 0.4) this.audio.sfx('explosion');
      }
    } else {
      this.group.visible = false;
    }
  }
}
