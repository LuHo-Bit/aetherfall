import * as THREE from 'three';
import type { Input } from '../core/input';
import type { AudioEngine } from '../core/audio';
import type { Effects } from '../fx/effects';
import type { LiquidInfo, World } from '../world/world';
import {
  WORLD_W, PLAYER_MAX_Y, clamp, lerp, easeOutCubic, easeInOutQuad, type WeaponId,
} from '../core/types';
import { isZenithPosition } from '../world/biomes';
import { stepBody } from '../world/physics';
import {
  getCapeTexture, getShadowTexture, getGlowTexture,
} from '../world/textures';

export type HeldKind = 'pickaxe' | 'weapon' | 'rod';

const RUN_SPEED = 6.4;
const GRAVITY = 34;
const JUMP_VEL = 15.2;
const DOUBLE_JUMP_VEL = 14.4;
// Releasing jump early cuts the rise to JUMP_CUT_VEL, so a short tap jumps lower than a held jump.
// The same cut speed applies in the low gravity Zenith: a tap is a small hop there too, while a
// held jump keeps rising longer before it reaches full height.
const JUMP_CUT_VEL = 5.4;
const MAX_FALL = 24;
const DASH_SPEED = 21;
const DASH_TIME = 0.16;
const DASH_COOLDOWN = 0.72;
// Water buoyancy (tiles/s²) at full submersion. Gravity in water is 0.3 × GRAVITY, so the body
// floats with its feet about 0.37 tiles under the surface.
const BUOYANCY = 24;
// The feet may rise this far above a liquid surface and still count as inside it. Without this band,
// treading at the surface flips between wet and dry every few frames (splash and sound spam).
const LIQUID_EXIT_BAND = 0.45;
// Rope travel (Terraria-style): W climbs up, S slides down, and Space hops off.
const ROPE_CLIMB_UP = 6.6;
const ROPE_CLIMB_DOWN = 10.5;
const ROPE_HOP = 0.26;
// Swing timeline: almost no wind-up, a very fast strike that lands the hit, then a snap recovery.
// Total length stays well under the attack cooldown so the next swing starts on time.
const ATTACK_DUR = 0.24;
const SWING_WINDUP = 0.025;
const SWING_END = 0.115;
const SWING_HIT = 0.045;
const HURT_INVULN = 0.85;
const SWORD_REST = -2.25;
// Rest angle of a fishing rod: held up and forward like a rod at the water's edge.
const ROD_REST = -0.9;
// Run stride: the lifted boot rises by RUN_LEG_LIFT tiles and swings forward by RUN_LEG_SWING radians.
// The planted boot stays straight and on the floor, and the body root never moves.
const RUN_LEG_LIFT = 0.11;
const RUN_LEG_SWING = 0.34;
// Rest angle of the weapon in hand, per weapon type.
const WEAPON_REST: Record<string, number> = {
  sword: SWORD_REST, spear: SWORD_REST, axe: SWORD_REST, dagger: SWORD_REST, wrench: SWORD_REST,
  whip: -2.0, throwing: -1.9, minionPod: -1.7, turret: -1.55, gun: -1.45, staff: -2.05, bow: 0, tome: 0.15,
};
// Melee weapons sweep a slash arc; the others kick back like a recoil.
const WEAPON_SWING = new Set<string>(['sword', 'spear', 'axe', 'dagger', 'wrench', 'whip']);

function lerpAngle(a: number, b: number, t: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function moveToward(v: number, target: number, maxDelta: number): number {
  if (Math.abs(target - v) <= maxDelta) return target;
  return v + Math.sign(target - v) * maxDelta;
}

export class Player {
  // Physics body (feet position)
  x = 12.5;
  y = 26;
  vx = 0;
  vy = 0;
  readonly hw = 0.27;
  readonly h = 0.86;
  grounded = false;
  onPlatform = false;

  facing: 1 | -1 = 1;
  hp = 100;
  maxHp = 100;
  // Multiplier on incoming damage (Blood Oath keystone raises it). Set by the Game on stat refresh.
  damageTakenMult = 1;
  dead = false;
  // Cheat toggles (Sturfmode): god mode ignores damage; fly mode replaces gravity with direct vertical control;
  // noclip flies through solid tiles. flySpeed is the cheat flight speed in tiles/s (default 11).
  godMode = false;
  flyMode = false;
  noclip = false;
  flySpeed = 11;

  // Timers
  invuln = 0;
  // Optional shield hook (Aegis Flask). Return true to absorb the hit completely.
  hitAbsorber: (() => boolean) | null = null;
  hurtFlash = 0;
  private blinkTimer = 0;
  private dashTimer = 0;
  private dashIFrames = 0;
  private dashCooldown = 0;
  private dashDir: 1 | -1 = 1;
  private dropTimer = 0;
  private coyote = 0;
  private jumpBuffer = 0;
  private jumpsUsed = 0;
  private jumpCutArmed = false;
  private jumpHeldPrev = false;
  private wasGroundedPrev = false;
  // Liquid feedback: the liquid the body was last in, and the ripple/ember emit timer.
  private liquidKind: 'water' | 'magma' | null = null;
  private liquidSurfaceY: number | null = null;
  private liquidFxTimer = 0;
  // Short window after hopping off a rope, so the grab does not pull the body right back.
  private ropeHop = 0;

  // Combat / tools
  private attackTimer = 0;
  private attackCooldown = 0;
  // A click made just before the swing is ready still fires: this keeps fast clicking from being lost.
  private attackBuffer = 0;
  private lastAttackInterval = 0.5;
  private lastAttackHeavy = false;
  private swingHitAt = 0.12;
  private swingHitDone = true;
  private swingReady = false;
  private toolSwingT = 1;
  private heldKind: HeldKind = 'weapon';
  private swordAwakened = false;
  private swordLevel = 0;
  // Every weapon type has its own hand model, tinted to the weapon colour.
  private weaponGroups = new Map<string, THREE.Group>();
  private weaponTintMats = new Map<string, THREE.MeshStandardMaterial[]>();
  private weaponGlows = new Map<string, THREE.Sprite>();
  private weaponTips = new Map<string, THREE.Object3D>();
  // Every fishing rod has its own hand model, with accent parts in the rod's item colour.
  private rodGroups = new Map<string, THREE.Group>();
  private rodAccentMats = new Map<string, THREE.MeshStandardMaterial[]>();
  private rodTips = new Map<string, THREE.Object3D>();
  private activeRod: string | null = null;
  private rodCastT = 1;
  private activeWeapon: WeaponId = 'sword';
  private tintColor = '#8ff7ff';
  private pickAwakened = false;
  private pickLevel = 0;

  // Callbacks
  onHurt: ((amount: number) => void) | null = null;

  // Three.js objects
  readonly visual = new THREE.Group();
  private shadow: THREE.Mesh;
  readonly group = new THREE.Group();
  private upper = new THREE.Group();
  private legA = new THREE.Group();
  private legB = new THREE.Group();
  private cape: THREE.Mesh;
  private scarfTail: THREE.Mesh;
  private swordGroup = new THREE.Group();
  private pickGroup = new THREE.Group();
  private bladeMat: THREE.MeshStandardMaterial;
  private bladeCoreMat: THREE.MeshStandardMaterial;
  private guardMat: THREE.MeshStandardMaterial;
  private pickHeadMat: THREE.MeshStandardMaterial;
  private bladeGlow: THREE.Sprite;
  private pickGlow: THREE.Sprite;
  private aura: THREE.Sprite;
  private hurtGlow: THREE.Sprite;
  private slashPivot = new THREE.Group();
  private slashMesh: THREE.Mesh;
  private slashMesh2: THREE.Mesh;
  private swordTip = new THREE.Object3D();
  private headGroup = new THREE.Group();
  private tmpVec = new THREE.Vector3();

  // Animation state
  runPhase = 0;
  private visualTime = 0;
  private yaw = -0.26;
  private targetYaw = -0.26;
  private capeAngle = 0.1;
  private hurtLight = 0;

  constructor(scene: THREE.Scene, private audio: AudioEngine, private fx: Effects) {
    const skinMat = new THREE.MeshStandardMaterial({ color: '#f0c9a4', roughness: 0.75 });
    const teal = new THREE.MeshStandardMaterial({ color: '#176774', roughness: 0.6, metalness: 0.15, emissive: '#0a313a', emissiveIntensity: 0.5 });
    const tealDark = new THREE.MeshStandardMaterial({ color: '#0e3d4c', roughness: 0.75, emissive: '#08242e', emissiveIntensity: 0.4 });
    const tealLight = new THREE.MeshStandardMaterial({ color: '#2a98a2', roughness: 0.55, metalness: 0.2, emissive: '#0f4c54', emissiveIntensity: 0.5 });
    const navy = new THREE.MeshStandardMaterial({ color: '#172b3e', roughness: 0.85 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#e3b25d', roughness: 0.35, metalness: 0.65, emissive: '#5a3a10', emissiveIntensity: 0.45 });
    const silver = new THREE.MeshStandardMaterial({ color: '#e9f4f7', roughness: 0.5, emissive: '#274452', emissiveIntensity: 0.3 });
    const coral = new THREE.MeshStandardMaterial({ color: '#e79d45', roughness: 0.7, emissive: '#6d3c0c', emissiveIntensity: 0.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5d3c29', roughness: 0.85 });
    const cyanGlow = new THREE.MeshStandardMaterial({
      color: '#c4fdff', emissive: '#5cf2ff', emissiveIntensity: 3.2, roughness: 0.25, toneMapped: false,
    });

    // Shadow (kept in scene space, behind the character).
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.34),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }),
    );
    this.shadow.position.z = 0.22;
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);

    this.group.add(this.visual);
    scene.add(this.group);
    this.visual.position.z = 1.05;

    // ----- Legs (pivot at hip, boxes hang down) -----
    const makeLeg = (z: number, grp: THREE.Group) => {
      grp.position.set(0, 0.5, z);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.42, 0.16), navy);
      leg.position.y = -0.2;
      grp.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.15, 0.2), tealDark);
      boot.position.set(0.035, -0.425, 0);
      grp.add(boot);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.04, 0.21), goldMat);
      trim.position.set(0.035, -0.345, 0);
      grp.add(trim);
    };
    makeLeg(-0.1, this.legA);
    makeLeg(0.1, this.legB);
    this.visual.add(this.legA, this.legB);

    // ----- Upper body -----
    this.upper.position.y = 0.5;
    this.visual.add(this.upper);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.36), teal);
    torso.position.y = 0.24;
    this.upper.add(torso);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.07, 0.385), goldMat);
    belt.position.y = 0.04;
    this.upper.add(belt);
    const buckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), goldMat);
    buckle.position.set(0.07, 0.04, 0.2);
    this.upper.add(buckle);
    // Chest diamond + shoulder guards
    const chest = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), cyanGlow);
    chest.position.set(0.13, 0.32, 0.16);
    chest.scale.set(0.7, 1.15, 0.6);
    this.upper.add(chest);
    for (const z of [-0.2, 0.2]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), tealLight);
      pad.position.set(0, 0.455, z);
      pad.scale.set(1.05, 0.82, 1.05);
      this.upper.add(pad);
      const padTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.07), goldMat);
      padTrim.position.set(0.01, 0.5, z);
      this.upper.add(padTrim);
    }

    // Scarf ring and tail
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.055, 7, 14), coral);
    scarfRing.position.set(0.0, 0.53, 0.0);
    scarfRing.rotation.x = Math.PI / 2;
    this.upper.add(scarfRing);
    this.scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.05), coral);
    this.scarfTail.geometry.translate(0, -0.21, 0);
    this.scarfTail.position.set(-0.13, 0.52, -0.04);
    this.upper.add(this.scarfTail);

    // Cape
    const capeTex = getCapeTexture();
    this.cape = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.74),
      new THREE.MeshStandardMaterial({
        map: capeTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9,
        emissive: '#0b3942', emissiveIntensity: 0.55,
      }),
    );
    this.cape.geometry.translate(0, -0.37, 0);
    this.cape.position.set(-0.15, 0.46, -0.07);
    this.cape.rotation.y = 0.12;
    this.upper.add(this.cape);

    // Head / hood
    this.headGroup.position.set(0.02, 0.66, 0);
    this.upper.add(this.headGroup);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 12), tealDark);
    hood.position.set(-0.04, 0.02, 0);
    hood.scale.set(1.06, 1.04, 1.02);
    this.headGroup.add(hood);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.168, 14, 12), skinMat);
    face.position.set(0.075, -0.01, 0.02);
    face.scale.set(0.92, 1.0, 0.95);
    this.headGroup.add(face);
    // hair tufts
    const hair1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.2), silver);
    hair1.position.set(0.12, 0.13, 0.07);
    hair1.rotation.z = -0.25;
    this.headGroup.add(hair1);
    const hair2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.1), silver);
    hair2.position.set(0.185, 0.07, 0.105);
    hair2.rotation.z = -0.35;
    this.headGroup.add(hair2);
    // glowing eyes
    for (const z of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), cyanGlow);
      eye.position.set(0.226, 0.0, z);
      this.headGroup.add(eye);
    }
    // hood gold trim
    const hoodTrim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 16, Math.PI * 1.15), goldMat);
    hoodTrim.position.set(0.015, 0.01, 0.02);
    hoodTrim.rotation.set(0.15, 0.35, -0.55);
    this.headGroup.add(hoodTrim);

    // Sleeve and hand holding the weapon
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.31, 0.14), teal);
    sleeve.position.set(0.16, 0.33, 0.22);
    sleeve.rotation.z = -0.75;
    this.upper.add(sleeve);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
    hand.position.set(0.27, 0.2, 0.25);
    this.upper.add(hand);

    // ----- Sword -----
    this.bladeMat = new THREE.MeshStandardMaterial({
      color: '#a8f4ff', emissive: '#2fc9ee', emissiveIntensity: 1.0, roughness: 0.25, metalness: 0.45,
    });
    this.bladeCoreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff', emissive: '#bffaff', emissiveIntensity: 2.0, roughness: 0.2, toneMapped: false,
    });
    this.guardMat = new THREE.MeshStandardMaterial({ color: '#e3b25d', roughness: 0.32, metalness: 0.7, emissive: '#5a3a10', emissiveIntensity: 0.5 });
    this.swordGroup.position.set(0.27, 0.2, 0.27);
    this.swordGroup.rotation.z = SWORD_REST;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.27, 0.07), woodMat);
    this.swordGroup.add(grip);
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), this.guardMat);
    pommel.position.y = -0.16;
    this.swordGroup.add(pommel);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.105), this.guardMat);
    guard.position.y = 0.15;
    this.swordGroup.add(guard);
    for (const x of [-0.2, 0.2]) {
      const quillon = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), this.guardMat);
      quillon.position.set(x, 0.15, 0);
      this.swordGroup.add(quillon);
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.16, 0.055), this.bladeMat);
    blade.position.y = 0.78;
    this.swordGroup.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.26, 4), this.bladeMat);
    tip.position.y = 1.47;
    tip.rotation.y = Math.PI / 4;
    tip.scale.z = 0.45;
    this.swordGroup.add(tip);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.08, 0.068), this.bladeCoreMat);
    core.position.y = 0.77;
    this.swordGroup.add(core);
    for (const x of [-0.075, 0.075]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.1, 0.062), this.bladeCoreMat);
      edge.position.set(x, 0.78, 0);
      this.swordGroup.add(edge);
    }
    this.swordTip.position.y = 1.62;
    this.swordGroup.add(this.swordTip);
    this.bladeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#58e8ff', transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.bladeGlow.position.set(0, 0.86, 0.06);
    this.bladeGlow.scale.set(1.5, 1.9, 1);
    this.swordGroup.add(this.bladeGlow);
    this.upper.add(this.swordGroup);

    // ----- Pickaxe -----
    this.pickHeadMat = new THREE.MeshStandardMaterial({
      color: '#c5edf4', emissive: '#2c9ebf', emissiveIntensity: 0.75, roughness: 0.28, metalness: 0.72,
    });
    this.pickGroup.position.copy(this.swordGroup.position);
    this.pickGroup.rotation.z = 0.55;
    this.pickGroup.visible = false;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.0, 0.075), woodMat);
    handle.position.y = 0.37;
    this.pickGroup.add(handle);
    const handleWrap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.09), goldMat);
    handleWrap.position.y = 0.02;
    this.pickGroup.add(handleWrap);
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.075, 7, 14, Math.PI), this.pickHeadMat);
    head.position.y = 0.84;
    head.scale.y = 0.86;
    this.pickGroup.add(head);
    for (const sx of [-1, 1]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.2, 5), this.pickHeadMat);
      spike.position.set(sx * 0.33, 0.74, 0);
      spike.rotation.z = sx * 0.25 + Math.PI;
      this.pickGroup.add(spike);
    }
    this.pickGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#5be7ff', transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.pickGlow.position.set(0, 0.92, 0.05);
    this.pickGlow.scale.set(1.2, 1.2, 1);
    this.pickGroup.add(this.pickGlow);
    this.upper.add(this.pickGroup);

    // Aura and hurt glow (behind the character, in visual local space)
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#ffcf6b', transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.aura.position.set(0, 0.75, -0.16);
    this.aura.scale.set(2.4, 2.4, 1);
    this.visual.add(this.aura);
    this.hurtGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: '#ff4258', transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.hurtGlow.position.set(0, 0.72, -0.14);
    this.hurtGlow.scale.set(2.0, 2.0, 1);
    this.visual.add(this.hurtGlow);

    // Slash arcs
    this.slashPivot.position.set(0.05, 0.72, 0.42);
    this.visual.add(this.slashPivot);
    const slashMat = new THREE.MeshBasicMaterial({
      color: '#7ff7ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false,
    });
    this.slashMesh = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.76, 32, 1, -1.25, 2.5), slashMat);
    this.slashMesh.visible = false;
    this.slashMesh.renderOrder = 15;
    this.slashPivot.add(this.slashMesh);
    const slashMat2 = new THREE.MeshBasicMaterial({
      color: '#ffd36b', transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false,
    });
    this.slashMesh2 = new THREE.Mesh(new THREE.RingGeometry(0.52, 1.96, 32, 1, -1.05, 2.1), slashMat2);
    this.slashMesh2.visible = false;
    this.slashMesh2.renderOrder = 14;
    this.slashPivot.add(this.slashMesh2);

    // Register the sword group as the first weapon model, and build the other twelve.
    this.weaponGroups.set('sword', this.swordGroup);
    this.weaponTintMats.set('sword', [this.bladeMat]);
    this.weaponGlows.set('sword', this.bladeGlow);
    this.weaponTips.set('sword', this.swordTip);
    this.buildExtraWeaponModels();
    this.buildRodModels();

    scene.add(this.group);
  }

  // Builds one hand model per weapon type so the item in hand always matches the equipped weapon.
  private buildExtraWeaponModels(): void {
    interface Parts {
      tint: THREE.MeshStandardMaterial; metal: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial;
      wood: THREE.MeshStandardMaterial; glow: (x: number, y: number, sx: number, sy: number) => THREE.Sprite;
      tip: (y: number) => void;
    }
    const make = (id: WeaponId, rest: number, build: (g: THREE.Group, m: Parts) => void): void => {
      const g = new THREE.Group();
      g.position.copy(this.swordGroup.position);
      g.rotation.z = rest;
      g.visible = false;
      const tint = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.45 });
      const metal = new THREE.MeshStandardMaterial({ color: '#c7d2e0', roughness: 0.35, metalness: 0.7 });
      const dark = new THREE.MeshStandardMaterial({ color: '#3a4356', roughness: 0.55, metalness: 0.5 });
      const wood = new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 0.8 });
      const glow = (x: number, y: number, sx: number, sy: number): THREE.Sprite => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlowTexture(), color: '#ffffff', transparent: true, opacity: 0.3,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        }));
        sp.position.set(x, y, 0.06);
        sp.scale.set(sx, sy, 1);
        g.add(sp);
        return sp;
      };
      const tipObj = new THREE.Object3D();
      const tip = (y: number): void => { tipObj.position.y = y; g.add(tipObj); };
      build(g, { tint, metal, dark, wood, glow, tip });
      this.upper.add(g);
      this.weaponGroups.set(id, g);
      this.weaponTintMats.set(id, [tint]);
      this.weaponTips.set(id, tipObj);
      const gs = g.children.find((c): c is THREE.Sprite => c instanceof THREE.Sprite);
      if (gs) this.weaponGlows.set(id, gs);
    };

    // ----- Spear: long shaft with a crystal point -----
    make('spear', WEAPON_REST.spear, (g, { tint, wood, tip }) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 2.05, 8), wood);
      shaft.position.y = 0.7; g.add(shaft);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 6), tint);
      head.position.y = 1.93; g.add(head);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.09, 8), tint);
      collar.position.y = 1.7; g.add(collar);
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.03), tint);
      ribbon.position.set(0.11, 1.62, 0); ribbon.rotation.z = 0.5; g.add(ribbon);
      tip(2.12);
    });

    // ----- Axe: heavy double head on a short haft -----
    make('axe', WEAPON_REST.axe, (g, { tint, wood, dark, tip }) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 1.28, 8), wood);
      shaft.position.y = 0.48; g.add(shaft);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.1), tint);
      head.position.set(0.2, 1.03, 0); g.add(head);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.54, 0.075), tint);
      edge.position.set(0.44, 1.03, 0); g.add(edge);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.13), dark);
      back.position.set(-0.1, 1.03, 0); g.add(back);
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.24, 8), dark);
      wrap.position.y = 0.08; g.add(wrap);
      tip(1.12);
    });

    // ----- Bow: curved limbs, a string and a nocked arrow -----
    make('bow', WEAPON_REST.bow, (g, { tint, wood, glow, tip }) => {
      const R = 0.64, arc = 2.4;
      const limb = new THREE.Mesh(new THREE.TorusGeometry(R, 0.048, 8, 24, arc), wood);
      limb.rotation.z = -arc / 2; limb.position.set(-0.34, 0.12, 0); g.add(limb);
      const ty = Math.sin(arc / 2) * R;
      const tx = Math.cos(arc / 2) * R - 0.34;
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.016, ty * 2, 0.016), new THREE.MeshBasicMaterial({ color: '#e6f7ff' }));
      string.position.set(tx, 0.12, 0); g.add(string);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.24, 8), new THREE.MeshStandardMaterial({ color: '#2f8f7a', roughness: 0.6 }));
      grip.position.set(R - 0.34, 0.12, 0); g.add(grip);
      const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.86, 6), new THREE.MeshStandardMaterial({ color: '#ffe9b8', emissive: '#7a5a20', emissiveIntensity: 0.4 }));
      arrow.rotation.z = -Math.PI / 2; arrow.position.set(tx + 0.5, 0.12, 0.03); g.add(arrow);
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), tint);
      point.rotation.z = -Math.PI / 2; point.position.set(tx + 1.0, 0.12, 0.03); g.add(point);
      glow(R - 0.34, 0.24, 1.0, 1.3);
      tip(tx + 1.05);
    });

    // ----- Gun: compact carbine with a glowing muzzle -----
    make('gun', WEAPON_REST.gun, (g, { tint, metal, dark, glow, tip }) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.44, 0.11), dark);
      body.position.y = 0.26; g.add(body);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.64, 8), metal);
      barrel.position.y = 0.8; g.add(barrel);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.1, 8), tint);
      muzzle.position.y = 1.13; g.add(muzzle);
      const sight = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.05), tint);
      sight.position.set(0.09, 0.52, 0); g.add(sight);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.12), metal);
      stock.position.set(-0.1, -0.02, 0); stock.rotation.z = 0.3; g.add(stock);
      glow(0, 1.13, 0.8, 0.8);
      tip(1.18);
    });

    // ----- Staff: tall wood shaft with a floating crystal -----
    make('staff', WEAPON_REST.staff, (g, { tint, wood, glow, tip }) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.052, 1.5, 8), wood);
      shaft.position.y = 0.56; g.add(shaft);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), tint);
      crystal.position.y = 1.46; crystal.scale.y = 1.35; g.add(crystal);
      for (const sx of [-1, 1]) {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.32, 5), wood);
        prong.position.set(sx * 0.13, 1.34, 0); prong.rotation.z = sx * -0.35; g.add(prong);
      }
      glow(0, 1.46, 1.3, 1.3);
      tip(1.66);
    });

    // ----- Tome: a floating book beside the hand -----
    make('tome', WEAPON_REST.tome, (g, { tint, metal, glow, tip }) => {
      const book = new THREE.Group();
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.08), new THREE.MeshStandardMaterial({ color: '#2f5f8f', roughness: 0.55 }));
      book.add(cover);
      const pages = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.43, 0.1), tint);
      pages.position.z = 0.02; book.add(pages);
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.48, 8), metal);
      spine.position.x = -0.19; book.add(spine);
      const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), tint);
      rune.position.set(0.02, 0, 0.1); book.add(rune);
      book.position.set(0.26, 0.66, 0.12);
      book.rotation.set(0.18, -0.25, -0.14);
      g.add(book);
      glow(0.26, 0.66, 1.1, 1.2);
      tip(0.8);
    });

    // ----- Whip: a coil of living vine on a short grip -----
    make('whip', WEAPON_REST.whip, (g, { tint, dark, glow, tip }) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.3, 8), dark);
      grip.position.y = 0.1; g.add(grip);
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.18 - i * 0.02, 0.036, 6, 14), tint);
        coil.position.set(0.02 * i, 0.4 + i * 0.13, 0); coil.rotation.set(Math.PI / 2, 0, 0.3 * i); g.add(coil);
      }
      glow(0, 0.46, 0.95, 1.15);
      tip(0.72);
    });

    // ----- Minion pod: a glowing seed pod with two leaves -----
    make('minionPod', WEAPON_REST.minionPod, (g, { tint, wood, glow, tip }) => {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), tint);
      pod.position.y = 0.24; pod.scale.set(1, 1.25, 1); g.add(pod);
      for (const sx of [-1, 1]) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 5), wood);
        leaf.position.set(sx * 0.13, 0.48, 0); leaf.rotation.z = sx * -0.7; g.add(leaf);
      }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.26, 6), wood);
      stem.position.y = -0.02; g.add(stem);
      glow(0, 0.24, 0.95, 0.95);
      tip(0.44);
    });

    // ----- Dagger: a short blade -----
    make('dagger', WEAPON_REST.dagger, (g, { tint, dark, glow, tip }) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.2, 8), dark);
      grip.position.y = 0.05; g.add(grip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.075), dark);
      guard.position.y = 0.16; g.add(guard);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.46, 0.04), tint);
      blade.position.y = 0.43; g.add(blade);
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), tint);
      point.position.y = 0.74; point.rotation.y = Math.PI / 4; point.scale.z = 0.5; g.add(point);
      glow(0, 0.46, 0.7, 1.0);
      tip(0.83);
    });

    // ----- Throwing knives: a fan of three small blades -----
    make('throwing', WEAPON_REST.throwing, (g, { tint, glow, tip }) => {
      const hiltMat = new THREE.MeshStandardMaterial({ color: '#4a3a5c', roughness: 0.7 });
      [-0.34, 0, 0.34].forEach((a, i) => {
        const knife = new THREE.Group();
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.03), tint);
        blade.position.y = 0.3; knife.add(blade);
        const point = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 4), tint);
        point.position.y = 0.53; knife.add(point);
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.045), hiltMat);
        hilt.position.y = 0.07; knife.add(hilt);
        knife.rotation.z = a; knife.position.set(i * 0.06, 0, 0.035 * i); g.add(knife);
      });
      glow(0.06, 0.36, 0.95, 1.0);
      tip(0.56);
    });

    // ----- Wrench: heavy club with an open jaw -----
    make('wrench', WEAPON_REST.wrench, (g, { tint, metal, dark, tip }) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.95, 8), metal);
      handle.position.y = 0.43; g.add(handle);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.11), metal);
      head.position.y = 0.99; g.add(head);
      for (const sx of [-1, 1]) {
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.11), metal);
        jaw.position.set(sx * 0.175, 1.18, 0); g.add(jaw);
      }
      const bolt = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), tint);
      bolt.position.set(0, 0.99, 0.07); g.add(bolt);
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.2, 8), dark);
      wrap.position.y = 0.06; g.add(wrap);
      tip(1.2);
    });

    // ----- Turret kit: a folded sentry box with a lit lamp -----
    make('turret', WEAPON_REST.turret, (g, { tint, metal, dark, glow, tip }) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.22), dark);
      box.position.y = 0.18; g.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.24), metal);
      lid.position.y = 0.35; g.add(lid);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), tint);
      lamp.position.set(0.05, 0.43, 0.05); g.add(lamp);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.34, 6), metal);
      barrel.position.set(0.12, 0.64, 0); g.add(barrel);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), metal);
      handle.position.y = 0.46; handle.rotation.z = 0.2; g.add(handle);
      glow(0.05, 0.43, 0.8, 0.8);
      tip(0.7);
    });
  }

  // Builds one hand model per fishing rod so the rod on the hotbar is the rod in hand.
  private buildRodModels(): void {
    interface RodParts {
      shaft: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial;
      metal: THREE.MeshStandardMaterial; grip: THREE.MeshStandardMaterial;
      tip: THREE.Object3D;
      glow: (parent: THREE.Object3D, x: number, y: number, sx: number, sy: number, opacity: number) => THREE.Sprite;
    }
    const make = (id: string, shaftColor: string, build: (g: THREE.Group, m: RodParts, top: THREE.Group) => void): void => {
      const g = new THREE.Group();
      g.position.copy(this.swordGroup.position);
      g.rotation.z = ROD_REST;
      g.visible = false;
      const accent = new THREE.MeshStandardMaterial({
        color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.55,
      });
      const shaft = new THREE.MeshStandardMaterial({ color: shaftColor, roughness: 0.5, metalness: 0.35 });
      const metal = new THREE.MeshStandardMaterial({ color: '#c7d2e0', roughness: 0.35, metalness: 0.75 });
      const grip = new THREE.MeshStandardMaterial({ color: '#332720', roughness: 0.85 });
      const glow = (parent: THREE.Object3D, x: number, y: number, sx: number, sy: number, opacity: number): THREE.Sprite => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlowTexture(), color: '#ffffff', transparent: true, opacity,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        }));
        sp.position.set(x, y, 0.06);
        sp.scale.set(sx, sy, 1);
        parent.add(sp);
        return sp;
      };
      // Lower half shared by every rod: grip, butt cap, blank and a curved top section.
      const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.24, 8), grip);
      gripMesh.position.y = 0.1; g.add(gripMesh);
      const butt = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accent);
      butt.position.y = -0.04; g.add(butt);
      const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.78, 8), shaft);
      blank.position.y = 0.56; g.add(blank);
      const top = new THREE.Group();
      top.position.y = 0.95;
      top.rotation.z = -0.18;
      g.add(top);
      // Anchor at the rod tip: the fishing line starts here, wherever the rod points.
      const tip = new THREE.Object3D();
      top.add(tip);
      build(g, { shaft, accent, metal, grip, tip, glow }, top);
      this.upper.add(g);
      this.rodGroups.set(id, g);
      this.rodAccentMats.set(id, [accent]);
      this.rodTips.set(id, tip);
    };
    // A spinning reel on the side of the blank with a small crank.
    const addReel = (g: THREE.Group, m: RodParts, y: number, r: number, color: THREE.Material): void => {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.07, 12), color);
      reel.rotation.x = Math.PI / 2;
      reel.position.set(-0.085, y, 0.03); g.add(reel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.08, 10), m.accent);
      hub.rotation.x = Math.PI / 2;
      hub.position.copy(reel.position); g.add(hub);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.03), m.metal);
      arm.position.set(-0.085 + r * 0.78, y + 0.05, 0.075); g.add(arm);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), m.grip);
      knob.position.set(-0.085 + r * 0.78, y + 0.1, 0.085); g.add(knob);
    };
    // A line guide ring that wraps the blank.
    const addGuide = (parent: THREE.Object3D, m: RodParts, y: number, x: number, r: number): void => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.014, 5, 10), m.metal);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = 0.2;
      ring.position.set(x, y, 0);
      parent.add(ring);
    };
    const addUpper = (m: RodParts, top: THREE.Group, len: number, r0: number, r1: number): void => {
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 8), m.shaft);
      upper.position.y = len / 2;
      top.add(upper);
      m.tip.position.y = len + 0.03;
    };

    // ----- Driftwood Rod: plain weathered wood, twine wraps and a wood reel -----
    make('driftwoodRod', '#a8835a', (g, m, top) => {
      addUpper(m, top, 0.86, 0.016, 0.026);
      addReel(g, m, 0.32, 0.062, new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 }));
      for (const y of [0.2, 0.92]) {
        const twine = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.035, 8), m.grip);
        twine.position.y = y; g.add(twine);
      }
      addGuide(top, m, 0.32, 0.035, 0.04);
      addGuide(top, m, 0.62, 0.02, 0.032);
      const bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), m.accent);
      bead.position.set(0, 0.88, 0); top.add(bead);
    });

    // ----- Copper Rod: copper bands, a brass reel and a warm tip -----
    make('copperRod', '#b97845', (g, m, top) => {
      addUpper(m, top, 0.94, 0.017, 0.027);
      addReel(g, m, 0.33, 0.078, new THREE.MeshStandardMaterial({ color: '#d9864c', roughness: 0.3, metalness: 0.8 }));
      for (const y of [0.21, 0.3]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 10), m.accent);
        band.position.y = y; g.add(band);
      }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 8), m.accent);
      collar.position.y = 0.95; g.add(collar);
      addGuide(top, m, 0.3, 0.04, 0.045);
      addGuide(top, m, 0.6, 0.025, 0.036);
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 6), m.accent);
      point.position.y = 0.98; top.add(point);
      m.glow(top, 0, 0.96, 0.7, 0.7, 0.3);
    });

    // ----- Astral Rod: dark steel blank with crystal shards and a glowing tip -----
    make('astralRod', '#2e4d66', (g, m, top) => {
      addUpper(m, top, 0.98, 0.017, 0.027);
      addReel(g, m, 0.33, 0.07, m.metal);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.05, 8), m.accent);
      collar.position.y = 0.95; g.add(collar);
      for (const y of [0.26, 0.58]) {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.062, 0), m.accent);
        shard.position.set(y === 0.26 ? 0.06 : 0.045, y, 0); shard.scale.y = 1.5; top.add(shard);
      }
      addGuide(top, m, 0.42, -0.035, 0.038);
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), m.accent);
      tip.position.y = 1.02; tip.scale.y = 1.6; top.add(tip);
      m.glow(top, 0, 1.02, 1.0, 1.1, 0.42);
    });

    // ----- Abyssal Rod: dark violet blank, twin prongs that cradle a floating orb -----
    make('abyssalRod', '#3d2f63', (g, m, top) => {
      addUpper(m, top, 1.0, 0.018, 0.028);
      addReel(g, m, 0.33, 0.082, new THREE.MeshStandardMaterial({ color: '#55467a', roughness: 0.35, metalness: 0.7 }));
      for (const y of [0.2, 0.31]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10), m.accent);
        band.position.y = y; g.add(band);
      }
      addGuide(top, m, 0.36, 0.04, 0.04);
      for (const sx of [-1, 1]) {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.28, 6), m.accent);
        prong.position.set(sx * 0.075, 1.08, 0); prong.rotation.z = sx * -0.42; top.add(prong);
      }
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), m.accent);
      orb.position.y = 1.04; orb.scale.y = 1.3; top.add(orb);
      m.glow(top, 0, 1.04, 1.1, 1.15, 0.44);
    });
  }

  // ---------- Public API ----------

  reset(x: number, y: number, hp: number): void {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.hp = clamp(hp, 1, this.maxHp);
    this.dead = false;
    this.invuln = 1.2;
    this.hurtFlash = 0;
    this.blinkTimer = 0;
    this.dashTimer = 0; this.dashIFrames = 0; this.dashCooldown = 0;
    this.dropTimer = 0; this.coyote = 0; this.jumpBuffer = 0; this.jumpsUsed = 0;
    this.liquidKind = null; this.liquidSurfaceY = null; this.liquidFxTimer = 0;
    this.attackTimer = 0; this.attackCooldown = 0; this.attackBuffer = 0; this.swingHitDone = true; this.swingReady = false;
    this.toolSwingT = 1;
    this.rodCastT = 1;
    this.grounded = false; this.onPlatform = false;
    this.visual.visible = true;
    this.facing = 1;
    this.yaw = -0.26; this.targetYaw = -0.26;
    this.visual.rotation.y = this.yaw;
    this.hurtGlow.material.opacity = 0;
  }

  revive(x: number, y: number): void {
    this.reset(x, y, this.maxHp);
    this.invuln = 1.8;
  }

  setMaxHp(max: number, keepRatio = true): void {
    if (max === this.maxHp) return;
    const ratio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.maxHp = max;
    if (keepRatio && !this.dead) this.hp = clamp(Math.round(max * ratio), 1, max);
    this.hp = Math.min(this.hp, max);
  }

  setHeldKind(kind: HeldKind): void {
    this.heldKind = kind;
    this.pickGroup.visible = kind === 'pickaxe';
    for (const [wid, g] of this.weaponGroups) g.visible = kind === 'weapon' && wid === this.activeWeapon;
    for (const [rid, g] of this.rodGroups) g.visible = kind === 'rod' && rid === this.activeRod;
  }

  // Shows the hand model for the selected rod, with the accent parts in the rod's item colour.
  setRodModel(id: string, tint: string): void {
    this.activeRod = id;
    for (const [rid, g] of this.rodGroups) g.visible = this.heldKind === 'rod' && rid === id;
    const mats = this.rodAccentMats.get(id) ?? [];
    for (const m of mats) {
      m.color.set(tint);
      m.emissive.set(tint);
    }
  }

  // A short back-and-forward swing of the rod when the line goes out.
  playRodCast(): void {
    if (this.rodCastT >= 0.55) this.rodCastT = 0;
  }

  // World position of the tip of the rod in hand, where the fishing line starts.
  getRodTipWorld(out: THREE.Vector3): boolean {
    const tip = this.activeRod ? this.rodTips.get(this.activeRod) : null;
    if (!tip) return false;
    tip.getWorldPosition(out);
    return true;
  }

  getActiveWeapon(): WeaponId { return this.activeWeapon; }

  face(dir: number): void {
    if (dir > 0) this.facing = 1;
    else if (dir < 0) this.facing = -1;
  }

  getHeldKind(): HeldKind { return this.heldKind; }

  isDashing(): boolean { return this.dashTimer > 0; }
  getDashCooldownRatio(): number { return clamp(1 - this.dashCooldown / DASH_COOLDOWN, 0, 1); }
  isInvulnerable(): boolean { return this.invuln > 0; }

  get centerX(): number { return this.x; }
  get centerY(): number { return this.y + 0.45; }

  // Shows the hand model for the equipped weapon, tinted to its colour (gold when awakened).
  setWeaponModel(id: WeaponId, level: number, awakened: boolean, tint: string): void {
    this.activeWeapon = id;
    this.swordLevel = level;
    this.swordAwakened = awakened;
    this.tintColor = tint;
    for (const [wid, g] of this.weaponGroups) g.visible = this.heldKind === 'weapon' && wid === id;
    const mats = this.weaponTintMats.get(id) ?? [];
    for (const m of mats) {
      if (awakened) {
        m.color.set('#fff0bd');
        m.emissive.set('#ffb347');
        m.emissiveIntensity = 3.0;
      } else {
        m.color.set(tint);
        m.emissive.set(tint);
        m.emissiveIntensity = 0.9 + level * 0.12;
      }
    }
    // The sword keeps its bright core and gold guard when awakened.
    if (id === 'sword') {
      if (awakened) {
        this.bladeCoreMat.color.set('#fffbe8'); this.bladeCoreMat.emissive.set('#ffe6a6'); this.bladeCoreMat.emissiveIntensity = 3.4;
        this.guardMat.color.set('#ffe09a'); this.guardMat.emissive.set('#b07120'); this.guardMat.emissiveIntensity = 1.2;
      } else {
        const boosted = level >= 6;
        this.bladeCoreMat.color.set('#ffffff'); this.bladeCoreMat.emissive.set('#bffaff'); this.bladeCoreMat.emissiveIntensity = 1.7 + level * 0.12;
        this.guardMat.color.set('#e3b25d'); this.guardMat.emissive.set('#5a3a10'); this.guardMat.emissiveIntensity = 0.5;
        this.bladeMat.color.set(boosted ? '#c4faff' : '#a8f4ff');
        this.bladeMat.emissive.set(boosted ? '#4be4ff' : '#2fc9ee');
      }
    }
    const glow = this.weaponGlows.get(id);
    if (glow) (glow.material as THREE.SpriteMaterial).color.set(awakened ? '#ffc65a' : tint);
    this.aura.material.color.set(awakened ? '#ffc45a' : tint);
    (this.slashMesh.material as THREE.MeshBasicMaterial).color.set(awakened ? '#ffe3a0' : tint);
    (this.slashMesh2.material as THREE.MeshBasicMaterial).color.set(awakened ? '#ffffff' : tint);
  }

  setPickaxeTier(level: number, awakened: boolean, tint = '#8ff7ff'): void {
    this.pickLevel = level;
    this.pickAwakened = awakened;
    if (awakened) {
      this.pickHeadMat.color.set('#ffe3a8');
      this.pickHeadMat.emissive.set('#ff9a3c');
      this.pickHeadMat.emissiveIntensity = 2.8;
      this.pickGlow.material.color.set('#ffb04a');
      this.pickGlow.material.opacity = 0.55;
      this.pickGlow.scale.set(1.9, 1.9, 1);
    } else {
      const boosted = level >= 6;
      // Each pickaxe tier tints the metal: copper, iron, astral, star metal and ignis read at a glance.
      const c = new THREE.Color(tint);
      this.pickHeadMat.color.copy(c).lerp(new THREE.Color('#ffffff'), boosted ? 0.4 : 0.55);
      this.pickHeadMat.emissive.copy(c);
      this.pickHeadMat.emissiveIntensity = 0.7 + level * 0.12;
      this.pickGlow.material.color.copy(c);
      this.pickGlow.material.opacity = 0.14 + level * 0.025;
      this.pickGlow.scale.set(1.2, 1.2, 1);
    }
  }

  tryAttack(interval: number, heavy: boolean): boolean {
    if (this.dead) return false;
    this.lastAttackInterval = Math.max(0.24, interval);
    this.lastAttackHeavy = heavy;
    if (this.attackCooldown > 0) {
      // Remember the click for a moment so quick taps land as soon as the swing is ready.
      this.attackBuffer = Math.max(this.attackBuffer, 0.18);
      return false;
    }
    this.startSwing();
    return true;
  }

  private startSwing(): void {
    this.attackCooldown = this.lastAttackInterval;
    this.attackTimer = ATTACK_DUR;
    // The hit lands at the start of the strike, not after the wind-up has played out.
    this.swingHitAt = SWING_HIT;
    this.swingHitDone = false;
    this.swingReady = false;
    // A small step-in on the ground makes the swing feel driven instead of static.
    if (this.grounded && this.dashTimer <= 0) this.vx += this.facing * 1.8;
    this.audio.sfx(this.lastAttackHeavy ? 'swingHeavy' : 'swing');
  }

  // Returns true once per swing, at the moment the blade connects.
  consumeSwingHit(): boolean {
    if (!this.swingReady) return false;
    this.swingReady = false;
    return true;
  }

  playToolSwing(): void {
    if (this.toolSwingT >= 0.55) this.toolSwingT = 0;
  }

  isToolSwingActive(): boolean { return this.toolSwingT < 0.75; }

  heal(amount: number): number {
    if (this.dead) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - before;
  }

  // Returns 'dodged' for dash i-frames, 'ignored' for other invulnerability, 'absorbed' when a shield takes the hit, 'hit', or 'dead'.
  takeDamage(amount: number, sourceX: number): 'hit' | 'dodged' | 'ignored' | 'absorbed' | 'dead' {
    if (this.dead) return 'ignored';
    if (this.godMode) return 'ignored';
    if (this.dashIFrames > 0) return 'dodged';
    if (this.invuln > 0) return 'ignored';
    if (amount <= 0) return 'ignored';
    amount = amount * this.damageTakenMult;
    if (this.hitAbsorber && this.hitAbsorber()) {
      // Short grace window so one blow or a touching enemy cannot drain the shield on the next frame.
      this.invuln = Math.max(this.invuln, 0.5);
      return 'absorbed';
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = HURT_INVULN;
    this.blinkTimer = 0.72;
    this.hurtFlash = 1;
    this.hurtLight = 1;
    this.attackTimer = 0;
    this.swingHitDone = true;
    this.dashTimer = 0;
    const dir = this.x >= sourceX ? 1 : -1;
    this.vx = dir * 7.5;
    this.vy = Math.max(this.vy, 5.6);
    this.grounded = false;
    this.fx.burst(this.centerX, this.centerY, { count: 12, colors: ['#ff6b7d', '#ffb36b', '#ffffff'], speed: 5.5, life: 0.45, size: 0.18, gravity: 6 });
    this.fx.number(this.x, this.y + 1.25, `-${Number.isInteger(amount) ? amount : amount.toFixed(1)}`, '#ff7587', 0.62);
    this.audio.sfx('hurt');
    this.onHurt?.(amount);
    if (this.hp <= 0) {
      this.dead = true;
      this.vx = 0;
      return 'dead';
    }
    return 'hit';
  }

  // ---------- Update ----------

  update(dt: number, input: Input, world: World, canControl: boolean, speedMult = 1, hasDoubleJump = false, noSlip = false): void {
    this.visualTime += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.dashIFrames > 0) this.dashIFrames = Math.max(0, this.dashIFrames - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dropTimer > 0) this.dropTimer = Math.max(0, this.dropTimer - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackBuffer > 0) {
      this.attackBuffer = Math.max(0, this.attackBuffer - dt);
      if (this.attackCooldown <= 0 && !this.dead && this.attackTimer <= 0) {
        this.attackBuffer = 0;
        this.startSwing();
      }
    }
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.6);
    if (this.blinkTimer > 0) this.blinkTimer = Math.max(0, this.blinkTimer - dt);
    if (this.hurtLight > 0) this.hurtLight = Math.max(0, this.hurtLight - dt * 3.5);
    if (this.ropeHop > 0) this.ropeHop = Math.max(0, this.ropeHop - dt);
    if (this.toolSwingT < 1) this.toolSwingT = Math.min(1, this.toolSwingT + dt / 0.34);

    // Attack swing timing
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const elapsed = ATTACK_DUR - this.attackTimer;
      if (!this.swingHitDone && elapsed >= this.swingHitAt) {
        this.swingHitDone = true;
        this.swingReady = true;
      }
    }

    const wasGrounded = this.grounded;
    const fallSpeed = this.vy;
    const flying = this.flyMode || this.noclip;
    const speed = RUN_SPEED * speedMult * (flying ? this.flySpeed / 11 : 1);
    // Environmental movement: water floats and slows the player, magma is thick, ice is slick and the
    // Zenith has low gravity. Both liquids are sampled at the feet, then at the body centre. Once wet,
    // the feet may rise a little above the surface and still count as inside (no surface chatter).
    let liquid = world.liquidInfo(this.x, this.y + 0.12) ?? world.liquidInfo(this.x, this.centerY);
    if (!liquid && this.liquidKind && this.liquidSurfaceY !== null && this.y <= this.liquidSurfaceY + LIQUID_EXIT_BAND) {
      const column = world.liquidInfo(this.x, this.liquidSurfaceY - 0.05);
      if (column && column.kind === this.liquidKind) liquid = column;
    }
    const inWater = liquid?.kind === 'water';
    const inMagma = liquid?.kind === 'magma';
    // How much of the body sits under the liquid surface (0 = at the surface, 1 = fully under).
    const sub = liquid ? clamp((liquid.surfaceY - this.y) / this.h, 0, 1) : 0;
    const lowGrav = isZenithPosition(this.x, this.y);
    // The Rimeglass Charm relic keeps the player's boots from slipping on ice.
    const slippery = !noSlip && this.grounded && world.isSlipperyAt(this.x, this.y);
    // A rope the body overlaps is grabbed. Water and magma win: the body swims instead.
    const onRope = !liquid && this.ropeHop <= 0 && (
      world.isRopeAt(this.x, this.y + 0.15)
      || world.isRopeAt(this.x, this.y + this.h * 0.5)
      || world.isRopeAt(this.x, this.y + this.h - 0.12)
    );

    if (this.dead) {
      // Limp fall.
      if (!this.grounded) this.vy = Math.max(-MAX_FALL, this.vy - GRAVITY * dt);
      else this.vx = moveToward(this.vx, 0, 40 * dt);
      stepBody(world, this, dt, { usePlatforms: true, dropTimer: 0, minX: 1.25, maxX: WORLD_W - 1.25 });
      this.updateVisual(dt);
      return;
    }

    let axis = 0;
    let jumpHeld = false;
    let jumpPressed = false;
    let downHeld = false;
    let dashPressed = false;

    if (canControl) {
      axis = (input.anyDown('KeyD', 'ArrowRight') ? 1 : 0) - (input.anyDown('KeyA', 'ArrowLeft') ? 1 : 0);
      jumpHeld = input.anyDown('Space', 'KeyW', 'ArrowUp');
      jumpPressed = input.anyPressed('Space', 'KeyW', 'ArrowUp');
      downHeld = input.anyDown('KeyS', 'ArrowDown');
      dashPressed = input.anyPressed('ShiftLeft', 'ShiftRight');
    }

    // Facing: locked only during the wind-up and strike, so the player can turn again right after the hit.
    const swingLock = this.attackTimer > ATTACK_DUR - SWING_END;
    if (axis !== 0 && !swingLock && this.dashTimer <= 0) this.facing = axis > 0 ? 1 : -1;

    // Horizontal movement (skipped during dash)
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vx = this.dashDir * DASH_SPEED;
      this.vy = 0;
      this.fx.trail(this.x - this.dashDir * 0.2, this.y + 0.45 + (Math.random() - 0.5) * 0.5, '#6feef5', 0.3, 0.28);
      if (this.dashTimer <= 0) {
        this.vx = this.dashDir * speed * 0.7;
      }
    } else {
      // Liquids drag sideways too: water slows the body, thick magma slows it more.
      const targetSpeed = axis * speed * (inMagma ? 0.5 : inWater ? 0.72 : 1);
      const accel = inMagma ? 30 : inWater ? 46 : slippery ? 22 : 78;
      const decel = inMagma ? 40 : inWater ? 34 : slippery ? 9 : 70;
      const airAccel = inMagma ? 18 : inWater ? 36 : 46;
      const airDecel = inMagma ? 24 : inWater ? 22 : 18;
      if (axis !== 0) {
        this.vx = moveToward(this.vx, targetSpeed, (this.grounded ? accel : airAccel) * dt);
      } else {
        this.vx = moveToward(this.vx, 0, (this.grounded ? decel : airDecel) * dt);
      }
    }

    // Platform auto-drop when holding down on a platform
    if (canControl && downHeld && this.grounded && this.onPlatform && this.dropTimer <= 0 && this.dashTimer <= 0) {
      this.dropTimer = 0.14;
      this.y -= 0.05;
      this.grounded = false;
      this.onPlatform = false;
    }

    // Coyote time and jump buffer
    if (this.grounded) { this.coyote = 0.1; this.jumpsUsed = 0; }
    else this.coyote = Math.max(0, this.coyote - dt);
    if (jumpPressed) this.jumpBuffer = 0.12;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (canControl && this.jumpBuffer > 0 && this.dashTimer <= 0 && !this.flyMode && !this.noclip) {
      if (onRope) {
        // On a rope Space hops off it. W and the up arrow climb instead of jumping.
        this.jumpBuffer = 0;
        this.jumpCutArmed = false;
        if (input.anyPressed('Space')) {
          this.ropeHop = ROPE_HOP;
          this.vy = JUMP_VEL * 0.78;
          this.grounded = false;
          this.coyote = 0;
          this.jumpsUsed = 1;
          this.audio.sfx('jump');
          this.fx.burst(this.x, this.y + 0.3, { count: 5, colors: ['#d9b98a', '#a67c4c', '#ffffff'], speed: 2.4, life: 0.3, size: 0.14, gravity: 4 });
        }
      } else if (jumpPressed && downHeld && this.grounded && this.onPlatform) {
        this.dropTimer = 0.22;
        this.y -= 0.06;
        this.grounded = false;
        this.onPlatform = false;
        this.jumpBuffer = 0;
      } else if (this.grounded || this.coyote > 0) {
        // Liquid jumps are weak; holding jump in water rises steadily instead.
        this.vy = inMagma ? 17 : inWater ? 8 : JUMP_VEL;
        this.grounded = false;
        this.onPlatform = false;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.jumpsUsed = 1;
        // Only a dry jump that is still held when it fires can be cut short. A buffered or coyote
        // jump whose key was already released keeps its full height.
        this.jumpCutArmed = jumpHeld && !inWater && !inMagma;
        this.dropTimer = 0;
        this.audio.sfx('jump');
        this.fx.burst(this.x, this.y + 0.05, { count: 5, colors: ['#a9fbff', '#ffffff'], speed: 2.4, life: 0.32, size: 0.14, angle: Math.PI / 2, spread: 2.6, gravity: 2 });
      } else if (inMagma) {
        // One heavy kick out of the magma pool: about one tile above the surface.
        this.vy = 17;
        this.jumpBuffer = 0;
        this.jumpCutArmed = false;
        this.audio.sfx('jump');
      } else if (inWater) {
        // Hop out of the water: enough lift to clear a one-tile bank.
        this.vy = 12.5;
        this.jumpBuffer = 0;
        this.jumpCutArmed = false;
        this.audio.sfx('jump');
      } else if (hasDoubleJump && this.jumpsUsed < 2) {
        this.vy = DOUBLE_JUMP_VEL;
        this.jumpsUsed = 2;
        this.jumpBuffer = 0;
        this.jumpCutArmed = jumpHeld;
        this.audio.sfx('doubleJump');
        this.fx.ring(this.x, this.y + 0.2, '#ffcf6b', 1.3, 0.38, 0.8);
        this.fx.burst(this.x, this.y + 0.1, { count: 12, colors: ['#ffcf6b', '#7ff7ff', '#ffffff'], speed: 4.2, life: 0.4, size: 0.17, angle: -Math.PI / 2, spread: 2.2, gravity: 3 });
      }
    }

    // Variable jump height: releasing jump early cuts the rise to JUMP_CUT_VEL, so a short tap is a
    // low hop on the ground and in the low gravity Zenith alike. In low gravity the cut rise hangs
    // longer and a held jump keeps climbing for about 0.65 s before it reaches full height.
    if (this.jumpCutArmed && !jumpHeld) {
      this.jumpCutArmed = false;
      if (this.vy > JUMP_CUT_VEL) this.vy = JUMP_CUT_VEL;
    }

    // Dash start
    if (canControl && dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0) {
      this.dashDir = axis !== 0 ? (axis > 0 ? 1 : -1) : this.facing;
      this.facing = this.dashDir;
      this.dashTimer = DASH_TIME;
      this.dashIFrames = Math.max(this.dashIFrames, 0.24);
      this.dashCooldown = DASH_COOLDOWN;
      this.vy = 0;
      this.dropTimer = 0;
      this.jumpCutArmed = false;
      this.audio.sfx('dash');
      this.fx.ring(this.x, this.y + 0.45, '#7ff7ff', 1.6, 0.34, 0.7);
      this.fx.burst(this.x, this.y + 0.45, { count: 10, colors: ['#7ff7ff', '#c7ffff', '#ffffff'], speed: 4, life: 0.35, size: 0.2, angle: this.dashDir > 0 ? Math.PI : 0, spread: 1.4 });
    }

    // Gravity (suspended during dash). Water is buoyant: the deeper the body sits, the harder the
    // water pushes it back to the surface, and it bobs there. Hold S to dive, hold jump to swim up.
    // Magma is thick: heavy drag and a slow sink, with only a weak stroke from holding jump.
    if (this.dashTimer <= 0) {
      if (flying) {
        // Cheat flight: Space or W rises, S sinks, no gravity. Noclip also passes through tiles.
        const up = canControl && input.anyDown('Space', 'KeyW', 'ArrowUp');
        const down = canControl && input.anyDown('KeyS', 'ArrowDown');
        const flySpeed = this.flySpeed;
        this.vy = moveToward(this.vy, ((up ? 1 : 0) - (down ? 1 : 0)) * flySpeed, 95 * dt);
        this.grounded = false;
        this.onPlatform = false;
        this.jumpsUsed = 0;
        this.jumpCutArmed = false;
        this.jumpBuffer = 0;
      } else if (onRope) {
        // The rope holds the body: gravity is off. W climbs up, S slides down, no key hangs still.
        const climbUp = canControl && input.anyDown('KeyW', 'ArrowUp');
        if (climbUp) this.vy = moveToward(this.vy, ROPE_CLIMB_UP, 90 * dt);
        else if (canControl && downHeld) this.vy = moveToward(this.vy, -ROPE_CLIMB_DOWN, 140 * dt);
        else this.vy = moveToward(this.vy, 0, 65 * dt);
      } else if (inMagma) {
        this.vy = Math.max(-3.2, this.vy - GRAVITY * 0.5 * dt);
        this.vy *= Math.exp(-2.2 * dt);
        if (canControl && jumpHeld && sub > 0 && this.vy < 2.4) {
          this.vy = Math.min(2.4, this.vy + 26 * dt);
        }
      } else if (inWater) {
        this.vy = Math.max(-4.5, this.vy - GRAVITY * 0.3 * dt);
        if (canControl && sub > 0 && downHeld) {
          // Dive: push down against the buoyancy.
          this.vy = Math.max(-5.2, this.vy - 34 * dt);
        } else if (sub > 0 && this.vy < 4.6) {
          // Only push up to the float speed: a hop or a hurt launch keeps its own speed.
          this.vy = Math.min(4.6, this.vy + BUOYANCY * sub * dt);
        }
        this.vy *= Math.exp(-4.2 * dt);
        // Swimmers hold jump to rise while under the surface; it gives no lift once they break it.
        if (jumpHeld && canControl && sub > 0 && this.vy < 3.6) {
          this.vy = Math.min(3.6, this.vy + 30 * dt);
        }
      } else {
        const grav = lowGrav ? GRAVITY * 0.45 : GRAVITY;
        const maxFall = lowGrav ? 14 : MAX_FALL;
        this.vy = Math.max(-maxFall, this.vy - grav * dt);
      }
    }

    if (this.noclip) {
      // Cheat noclip: move freely with no tile collision. Only the world edges hold the body.
      this.x = clamp(this.x + this.vx * dt, 1.25, WORLD_W - 1.25);
      this.y = clamp(this.y + this.vy * dt, 2, PLAYER_MAX_Y);
      this.grounded = false;
      this.onPlatform = false;
    } else {
      stepBody(world, this, dt, {
        usePlatforms: true,
        dropTimer: this.dropTimer,
        minX: 1.25,
        maxX: WORLD_W - 1.25,
      });
    }

    // Landing feedback
    if (!wasGrounded && this.grounded && fallSpeed < -8.5 && !inWater && !inMagma) {
      this.audio.sfx('land');
      this.fx.burst(this.x, this.y + 0.04, { count: 7, colors: ['#b5d8d8', '#7bd6cb', '#ffffff'], speed: 2.6, life: 0.32, size: 0.17, angle: Math.PI, spread: Math.PI, gravity: 4 });
    }

    // Liquid feedback: splashes on entry and exit, bubbles while swimming and embers in magma.
    this.updateLiquidFx(dt, liquid, fallSpeed);

    // Run phase drives leg and cape motion.
    if (this.grounded && Math.abs(this.vx) > 0.4) {
      this.runPhase += Math.abs(this.vx) * dt * 2.25;
    } else if (this.grounded) {
      this.runPhase += dt * 1.5;
    }

    this.jumpHeldPrev = jumpHeld;
    this.wasGroundedPrev = wasGrounded;
    void this.wasGroundedPrev;
    void this.wasGroundedPrev;
    this.updateVisual(dt);
  }

  // Splashes, ripples, bubbles and embers for the liquids the body moves through.
  private updateLiquidFx(dt: number, now: LiquidInfo | null, fallSpeed: number): void {
    const kind = now ? now.kind : null;
    // On the way out, drop the splash at the surface the body just left.
    const surf = now ? now.surfaceY : (this.liquidSurfaceY ?? this.y);
    const was = this.liquidKind;
    this.liquidFxTimer -= dt;
    if (kind !== was) {
      if (kind === 'water') {
        const power = clamp(-fallSpeed / 14, 0.25, 1);
        this.fx.ring(this.x, surf, '#bfeaff', 0.7 + power * 0.9, 0.38, 0.75);
        this.fx.burst(this.x, surf, { count: 8 + Math.round(power * 10), colors: ['#bfeaff', '#ffffff', '#5fb8e8'], speed: 2.6 + power * 3.4, life: 0.45, size: 0.16, angle: Math.PI / 2, spread: 2.1, gravity: 14 });
        this.audio.sfx('splash');
        this.liquidFxTimer = 0.2;
      } else if (kind === 'magma') {
        this.fx.ring(this.x, surf, '#ff9a4a', 1.1, 0.35, 0.8);
        this.fx.burst(this.x, surf, { count: 12, colors: ['#ffb14a', '#ff6a2a', '#fff0b0'], speed: 4, life: 0.5, size: 0.18, angle: Math.PI / 2, spread: 2.2, gravity: -3 });
        this.audio.sfx('sizzle');
        this.liquidFxTimer = 0.2;
      } else if (was === 'water') {
        if (this.vy > 1.5) {
          this.fx.burst(this.x, surf, { count: 7, colors: ['#bfeaff', '#ffffff', '#5fb8e8'], speed: 2.6, life: 0.35, size: 0.15, angle: Math.PI / 2, spread: 2, gravity: 14 });
          this.audio.sfx('splash');
        }
      } else if (was === 'magma') {
        this.fx.burst(this.x, surf, { count: 6, colors: ['#ffb14a', '#ffe08a'], speed: 2.4, life: 0.4, size: 0.15, angle: Math.PI / 2, spread: 1.8, gravity: -2 });
      }
      this.liquidKind = kind;
    }
    if (now) this.liquidSurfaceY = now.surfaceY;
    if (this.liquidFxTimer > 0) return;
    if (kind === 'water') {
      this.liquidFxTimer = 0.22;
      const moving = Math.abs(this.vx) > 1.2 || Math.abs(this.vy) > 1.2;
      if (moving) {
        // Bubbles trail the body while it swims or bobs.
        this.fx.burst(this.x + (Math.random() - 0.5) * 0.4, this.y + 0.15, { count: 1, colors: ['#dff6ff', '#9fe4ff'], speed: 1.4, life: 0.5, size: 0.1, gravity: -2.5 });
      }
      if (Math.abs(this.vx) > 1.5) {
        // A small ring at the surface marks the wake of a swimmer.
        this.fx.ring(this.x - Math.sign(this.vx) * 0.25, surf, '#bfeaff', 0.55, 0.32, 0.4);
      }
    } else if (kind === 'magma') {
      this.liquidFxTimer = 0.18;
      // Embers drift up from the surface while the body is in the pool.
      this.fx.burst(this.x + (Math.random() - 0.5) * 0.5, surf, { count: 1, colors: ['#ffb14a', '#ffe08a', '#ff6a2a'], speed: 1.6 + Math.random(), life: 0.55, size: 0.12, gravity: -2.6 });
    }
  }

  private updateVisual(dt: number): void {
    const t = this.visualTime;
    if (this.rodCastT < 1) this.rodCastT = Math.min(1, this.rodCastT + dt / 0.36);
    const speedNorm = clamp(Math.abs(this.vx) / RUN_SPEED, 0, 1.4);
    const moving = this.grounded && speedNorm > 0.08;
    const dashing = this.dashTimer > 0;

    // Root position, facing turn, slight dash lean. The root stays exactly at the feet and never
    // bobs: the run cycle lives in the legs, so the body holds steady and nothing shakes.
    this.visual.position.set(this.x, this.y, 1.05);
    this.targetYaw = this.facing === 1 ? -0.26 : Math.PI + 0.26;
    this.yaw = lerpAngle(this.yaw, this.targetYaw, 1 - Math.exp(-dt * 20));
    this.visual.rotation.y = this.yaw;
    this.visual.rotation.z = dashing ? -this.dashDir * 0.1 : 0;

    // Invulnerability blink after being hurt
    if (this.blinkTimer > 0) {
      this.visual.visible = Math.floor(this.blinkTimer * 26) % 2 === 0;
    } else {
      this.visual.visible = true;
    }

    // Legs: one boot stays straight on the floor while the other lifts and swings forward, so the
    // stride reads as steps. Neither leg moves the body root, so there is no run bounce or shake.
    const stride = moving ? Math.sin(this.runPhase) * clamp(speedNorm, 0, 1) : 0;
    const legLiftK = 1 - Math.exp(-dt * 28);
    this.legA.position.y = lerp(this.legA.position.y, 0.5 + (dashing || !this.grounded ? 0 : Math.max(0, stride) * RUN_LEG_LIFT), legLiftK);
    this.legB.position.y = lerp(this.legB.position.y, 0.5 + (dashing || !this.grounded ? 0 : Math.max(0, -stride) * RUN_LEG_LIFT), legLiftK);
    if (dashing) {
      this.legA.rotation.z = lerp(this.legA.rotation.z, 0.75, 1 - Math.exp(-dt * 25));
      this.legB.rotation.z = lerp(this.legB.rotation.z, -0.55, 1 - Math.exp(-dt * 25));
    } else if (!this.grounded) {
      const rising = this.vy > 0;
      this.legA.rotation.z = lerp(this.legA.rotation.z, rising ? 0.55 : 0.25, 1 - Math.exp(-dt * 14));
      this.legB.rotation.z = lerp(this.legB.rotation.z, rising ? -0.35 : -0.45, 1 - Math.exp(-dt * 14));
    } else if (moving) {
      // Only the lifted leg swings. The planted leg stays at zero, so its boot sits flat on the ground.
      this.legA.rotation.z = Math.max(0, stride) * RUN_LEG_SWING;
      this.legB.rotation.z = Math.min(0, stride) * RUN_LEG_SWING;
    } else {
      this.legA.rotation.z = lerp(this.legA.rotation.z, 0.04, 1 - Math.exp(-dt * 10));
      this.legB.rotation.z = lerp(this.legB.rotation.z, -0.04, 1 - Math.exp(-dt * 10));
    }

    // Upper body lean: the torso also twists into a melee swing so the whole body drives the hit.
    const swingTwist = this.attackTimer > 0 && WEAPON_SWING.has(this.activeWeapon)
      ? Math.sin(clamp((ATTACK_DUR - this.attackTimer) / SWING_END, 0, 1) * Math.PI) * -0.22
      : 0;
    const targetLean = (dashing ? 0.24 : moving ? -0.07 * Math.min(1, speedNorm) : 0) + swingTwist;
    this.upper.rotation.z = lerp(this.upper.rotation.z, targetLean, 1 - Math.exp(-dt * 16));
    this.upper.position.y = 0.5 + (moving ? Math.abs(Math.sin(this.runPhase + 0.6)) * 0.01 : Math.sin(t * 2.2 + 0.5) * 0.012);
    this.headGroup.rotation.z = lerp(this.headGroup.rotation.z, moving ? Math.sin(this.runPhase * 2) * 0.01 : Math.sin(t * 1.3) * 0.035, 1 - Math.exp(-dt * 8));

    // Cape and scarf motion
    const capeTarget = dashing ? 1.15 : !this.grounded ? clamp(0.35 + (-this.vy) * 0.025, 0.15, 0.95) : 0.14 + speedNorm * 0.52 + Math.sin(t * 2.6) * 0.06;
    this.capeAngle = lerp(this.capeAngle, capeTarget, 1 - Math.exp(-dt * 9));
    this.cape.rotation.z = -this.capeAngle;
    this.cape.rotation.x = Math.sin(t * 3.1) * 0.05;
    this.scarfTail.rotation.z = -(this.capeAngle * 0.8 + 0.1) + Math.sin(t * 5.2) * 0.08;

    // Weapon pose: melee weapons sweep a fast slash arc, the others kick back like a recoil.
    const restAngle = WEAPON_REST[this.activeWeapon] ?? SWORD_REST;
    const wGroup = this.weaponGroups.get(this.activeWeapon) ?? this.swordGroup;
    const swinger = WEAPON_SWING.has(this.activeWeapon);
    if (this.attackTimer > 0) {
      const e = ATTACK_DUR - this.attackTimer;
      if (swinger) {
        let angle: number;
        if (e < SWING_WINDUP) angle = lerp(restAngle, restAngle - 0.6, easeOutCubic(clamp(e / SWING_WINDUP, 0, 1)));
        else if (e < SWING_END) angle = lerp(restAngle - 0.6, restAngle + 2.55, easeOutCubic(clamp((e - SWING_WINDUP) / (SWING_END - SWING_WINDUP), 0, 1)));
        else angle = lerp(restAngle + 2.55, restAngle, easeOutCubic(clamp((e - SWING_END) / (ATTACK_DUR - SWING_END), 0, 1)));
        wGroup.rotation.z = angle;
        // The arm reaches forward a little during the strike.
        const reach = Math.sin(clamp((e - SWING_WINDUP) / (SWING_END - SWING_WINDUP), 0, 1) * Math.PI);
        wGroup.position.x = 0.27 + 0.12 * reach;
        // Slash arc flash and a short weapon-tip trail.
        const arcStart = SWING_WINDUP * 0.5;
        const arcEnd = SWING_END + 0.06;
        if (e >= arcStart && e <= arcEnd) {
          const p = clamp((e - arcStart) / (arcEnd - arcStart), 0, 1);
          this.slashMesh.visible = true;
          const mat = this.slashMesh.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.sin(Math.min(1, p * 1.12) * Math.PI) * 0.95;
          this.slashPivot.rotation.z = lerp(-0.72, 0.56, p);
          const sc = 0.76 + p * 0.66;
          this.slashPivot.scale.set(sc, sc, 1);
          if (this.swordAwakened) {
            this.slashMesh2.visible = true;
            const mat2 = this.slashMesh2.material as THREE.MeshBasicMaterial;
            mat2.opacity = (1 - p) * 0.85;
            this.slashMesh2.rotation.z = lerp(-0.3, 0.36, p);
          } else {
            this.slashMesh2.visible = false;
          }
          this.visual.updateMatrixWorld(true);
          const tipObj = this.weaponTips.get(this.activeWeapon) ?? this.swordTip;
          tipObj.getWorldPosition(this.tmpVec);
          this.fx.trail(this.tmpVec.x, this.tmpVec.y, this.tintColor, 0.13 + this.swordLevel * 0.012, 0.22);
          if (this.swordAwakened) {
            this.fx.trail(this.tmpVec.x, this.tmpVec.y, '#ffd36b', 0.28, 0.32);
            this.fx.trail(this.tmpVec.x, this.tmpVec.y, this.tintColor, 0.16, 0.26);
          }
        } else {
          this.slashMesh.visible = false;
          this.slashMesh2.visible = false;
        }
      } else {
        const k = e < 0.055
          ? easeOutCubic(clamp(e / 0.055, 0, 1))
          : 1 - easeInOutQuad(clamp((e - 0.055) / (ATTACK_DUR - 0.055), 0, 1));
        wGroup.rotation.z = restAngle - 0.3 * k;
        wGroup.position.x = 0.27 - 0.06 * k;
        this.slashMesh.visible = false;
        this.slashMesh2.visible = false;
      }
    } else {
      const sway = Math.sin(t * 2.1) * 0.03;
      wGroup.rotation.z = lerp(wGroup.rotation.z, restAngle + sway + (dashing ? 0.35 : 0), 1 - Math.exp(-dt * 16));
      wGroup.position.x = lerp(wGroup.position.x, 0.27, 1 - Math.exp(-dt * 18));
      this.slashMesh.visible = false;
      this.slashMesh2.visible = false;
    }

    // Fishing rod pose: a gentle sway, plus a back-and-forward cast swing when the line goes out.
    const rod = this.activeRod ? this.rodGroups.get(this.activeRod) : null;
    if (rod) {
      let rodAngle = ROD_REST + Math.sin(t * 1.9) * 0.035 + (dashing ? 0.3 : 0);
      if (this.rodCastT < 1) {
        const p = this.rodCastT;
        const swing = p < 0.32
          ? lerp(0, -0.55, easeOutCubic(p / 0.32))
          : p < 0.56
            ? lerp(-0.55, 0.62, easeOutCubic((p - 0.32) / 0.24))
            : lerp(0.62, 0, easeInOutQuad((p - 0.56) / 0.44));
        rodAngle += swing;
      }
      rod.rotation.z = lerp(rod.rotation.z, rodAngle, 1 - Math.exp(-dt * 26));
      rod.position.x = lerp(rod.position.x, 0.27, 1 - Math.exp(-dt * 18));
    }

    // Pickaxe pose
    let pickAngle = 0.55;
    if (this.toolSwingT < 1) {
      const p = this.toolSwingT;
      if (p < 0.25) pickAngle = lerp(0.55, -0.8, easeOutCubic(p / 0.25));
      else if (p < 0.58) pickAngle = lerp(-0.8, 2.0, easeOutCubic((p - 0.25) / 0.33));
      else pickAngle = lerp(2.0, 0.55, easeInOutQuad((p - 0.58) / 0.42));
    }
    this.pickGroup.rotation.z = lerp(this.pickGroup.rotation.z, pickAngle, 1 - Math.exp(-dt * 30));

    // Glow / aura pulses follow the weapon in hand.
    const activeGlow = this.weaponGlows.get(this.activeWeapon) ?? this.bladeGlow;
    const glowMat = activeGlow.material as THREE.SpriteMaterial;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    if (this.swordAwakened) {
      glowMat.opacity = 0.62 + pulse * 0.22;
      glowMat.color.setHSL(0.1 + Math.sin(t * 1.7) * 0.03, 0.95, 0.68);
      this.aura.material.opacity = 0.24 + pulse * 0.1;
      this.aura.scale.setScalar(2.35 + pulse * 0.18);
      if (!this.dead && Math.random() < dt * 8) {
        const ox = (Math.random() - 0.5) * 1.1;
        this.fx.burst(this.x + ox, this.y + 0.25 + Math.random() * 0.9, {
          count: 1, colors: Math.random() > 0.5 ? '#ffd36b' : '#7ff7ff', speed: 0.7, life: 0.9, size: 0.14, gravity: -0.6, drag: 0.6,
        });
      }
    } else {
      glowMat.opacity = 0.24 + this.swordLevel * 0.035 + pulse * 0.08;
      glowMat.color.set(this.tintColor);
      this.aura.material.opacity = 0;
    }
    (this.pickGlow.material as THREE.SpriteMaterial).opacity = (this.pickAwakened ? 0.45 : 0.12 + this.pickLevel * 0.025) + pulse * 0.08;

    // Hurt flash
    this.hurtGlow.material.opacity = this.hurtFlash * 0.85;
    if (this.hurtLight > 0) {
      const k = 1 + this.hurtLight * 0.9;
      this.group.scale.set(k, 1 / Math.sqrt(k), 1);
    } else if (this.group.scale.x !== 1) {
      this.group.scale.set(1, 1, 1);
    }

    // Blob shadow follows the floor below.
    this.shadow.visible = !this.dead || true;
    const floor = this.shadowFloor(this.x, this.y);
    if (floor !== null) {
      const diff = Math.max(0, this.y - floor);
      const sc = clamp(1 - diff * 0.075, 0.42, 1);
      this.shadow.position.set(this.x, floor + 0.03, 0.22);
      this.shadow.scale.set(sc, sc, 1);
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.72 * sc;
      this.shadow.visible = !this.dead || true;
    } else {
      this.shadow.visible = false;
    }
  }

  private lastWorld: World | null = null;
  private shadowFloor(x: number, y: number): number | null {
    if (!this.lastWorld) return null;
    return this.lastWorld.floorBelow(x, y + 0.15, 14);
  }

  bindWorld(world: World): void { this.lastWorld = world; }
}
