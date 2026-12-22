import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Tile, TILE_NAMES, TILE_HARDNESS, WORLD_W, WORLD_H,
  SPAWN_X, SPAWN_Y, ALTAR_X, ARENA_GROUND_Y, ARENA_LEFT, ARENA_RIGHT, RECIPE, HOTBAR,
  clamp, damp, rowTopY, rowCenterY, yToRow, formatNumber,
  type SaveData, type HotbarSlot, type OrbCounts,
} from './core/types';
import {
  createDefaultSave, normalizeLoadedSave, computeSwordStats, computePickaxeStats,
  addMasteryXp, applyOrb as applyOrbToItem,
  REFINE_STEPS, STONE_PRICE, ORB_INFO, ORB_ORDER, UPGRADE_BONUS, sumAffix,
  type OrbResult,
} from './systems/items';
import { loadSave, writeSave, clearSave } from './systems/save';
import { World } from './world/world';
import { Background } from './world/background';
import { Effects } from './fx/effects';
import { AudioEngine } from './core/audio';
import { Input } from './core/input';
import { Player } from './entities/player';
import { Enemy, type EnemyKind, type EnemyContext } from './entities/enemies';
import { ProjectileSystem, type ProjectileHooks } from './entities/projectiles';
import { Boss, type BossHooks } from './entities/boss';
import {
  createStarPickups, updateStarPickups, removeStarPickups, createSanctuaryProps, createAltarProp,
  createTombstone, type StarPickup, type AltarProp,
} from './world/props';
import { makeTextSprite } from './world/textures';
import { UI, type VictoryData } from './ui/ui';
import type { WorkshopTab, WorkshopResult } from './ui/workshop';
import type { SwordStats, PickaxeStats, OrbType } from './core/types';

export type GameMode = 'title' | 'playing' | 'workshop' | 'paused' | 'help' | 'victory' | 'dead' | 'transition';
type Zone = 'sanctuary' | 'wilds' | 'arena';

interface PromptInfo { key?: string; text: string; locked?: boolean; }
interface TileTipInfo { x: number; y: number; text: string; hard?: string; blocked?: boolean; }
interface BuffInfo { id: string; label: string; timeText: string; kind: 'warm' | 'food'; }

const KAELEN_X = 18.0;
const ELARA_X = 21.75;
const AUTOSAVE_INTERVAL = 30;
// Wild columns with open ground, no tree trunk and no low canopy at the surface.
const WILD_SPAWN_COLS = [31, 34, 35, 36, 37, 39, 40, 41, 47, 50, 51, 52, 53, 56, 57, 63, 67];
const BLOOM_SPAWN_COLS = [34, 40, 50, 56];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

function lootLabel(gold: number, orbTotal: number): string {
  const parts: string[] = [];
  if (gold > 0) parts.push(`${formatNumber(gold)} gold`);
  if (orbTotal > 0) parts.push(`${orbTotal} currency orb${orbTotal === 1 ? '' : 's'}`);
  return parts.join(' and ');
}

export class Game {
  // Rendering
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;

  // Systems
  readonly world: World;
  readonly background: Background;
  readonly fx: Effects;
  readonly audio: AudioEngine;
  readonly input: Input;
  readonly player: Player;
  readonly projectiles: ProjectileSystem;
  readonly boss: Boss;
  readonly enemies: Enemy[] = [];
  readonly ui: UI;

  // State
  state: SaveData = createDefaultSave();
  mode: GameMode = 'title';
  loadedSave: SaveData | null = null;
  hasSave = false;
  hasStarted = false;
  deaths = 0;
  starPickups: StarPickup[] = [];
  time = 0;
  titleTime = 0;

  // Camera
  private viewH = 15.2;
  private viewHApplied = -1;
  private halfW = 13.5;
  private halfH = 7.6;
  private camX = SPAWN_X;
  private camY = 28;
  currentCamX = SPAWN_X;
  currentCamY = 28;
  private snapCameraNext = false;
  private shakeAmount = 0;

  // Runtime
  private hitstopTimer = 0;
  private useCooldown = 0;
  private swiftTimer = 0;
  private wellFedTimer = 0;
  private warmthActive = false;
  private autosaveTimer = 0;
  private wildRespawnTimer = 3;
  private respawnTimer = 0;
  private respawnQueued = false;
  private pendingVictory = false;
  private victoryTimer = 0;
  private helpReturnMode: GameMode = 'playing';
  private workshopDirty = false;
  private chromaOn = false;
  private lastZone: Zone = 'sanctuary';
  private titleHintTimer = 0;
  private tombstone: { group: THREE.Group; x: number; y: number; gold: number; orbs: OrbCounts } | null = null;
  private altarProp: AltarProp;
  private elaraOrbs: THREE.Mesh[];
  private enemyCtx: EnemyContext;
  private bossHooks: BossHooks;
  private projectileHooks: ProjectileHooks;
  private lastFrame = 0;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050b16');
    this.camera = new THREE.OrthographicCamera(-13.5, 13.5, 7.6, -7.6, 0.1, 220);
    this.camera.position.set(84, 31, 40);

    const loaded = loadSave();
    this.loadedSave = loaded;
    this.hasSave = !!loaded;

    // Lights (fixed, stylised diorama lighting)
    this.scene.add(new THREE.AmbientLight('#8fa9c9', 0.42));
    const hemi = new THREE.HemisphereLight('#cfeaff', '#2b2447', 1.05);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 1.35);
    sun.position.set(36, 60, 42);
    this.scene.add(sun);
    const campLight = new THREE.PointLight('#ffab5a', 34, 15, 2);
    campLight.position.set(14.5, 27.4, 3.4);
    this.scene.add(campLight);
    const sanctuaryLight = new THREE.PointLight('#68dcff', 16, 14, 2);
    sanctuaryLight.position.set(12.2, 29.4, 4);
    this.scene.add(sanctuaryLight);
    const arenaLight = new THREE.PointLight('#62e6ff', 26, 24, 2);
    arenaLight.position.set(ALTAR_X, 31.5, 5);
    this.scene.add(arenaLight);

    // Core systems
    this.audio = new AudioEngine();
    this.input = new Input(this.canvas);
    this.fx = new Effects(this.scene);
    this.background = new Background(this.scene);
    const loadedBloom = !!loaded && (loaded.flags.bloom || loaded.flags.wardenDefeated);
    this.world = new World(this.scene, loaded?.tileDiff ?? [], loadedBloom);
    this.background.setMood(loadedBloom);
    this.player = new Player(this.scene, this.audio, this.fx);
    this.player.bindWorld(this.world);
    this.projectiles = new ProjectileSystem(this.scene);
    this.boss = new Boss(this.scene, this.audio, this.fx, this.projectiles);
    if (loaded?.flags.wardenDefeated) this.boss.setDefeated();

    const sanctuary = createSanctuaryProps(this.scene);
    this.elaraOrbs = sanctuary.elaraOrbs;
    this.altarProp = createAltarProp(this.scene, loadedBloom);

    // Post-processing
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.52, 0.55, 0.78);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.player.onHurt = () => {
      this.ui.pulseHurt();
      this.addShake(0.34);
      this.addHitstop(0.045);
    };

    this.enemyCtx = {
      world: this.world,
      fx: this.fx,
      audio: this.audio,
      player: this.player,
      onEnemyKilled: (kind, x, y, crit) => this.onEnemyKilled(kind, x, y, crit),
    };

    this.bossHooks = {
      onIntroStart: () => this.onBossIntro(),
      onPhaseChange: (phase) => this.onBossPhase(phase),
      onDefeated: () => this.onBossDefeated(),
      spawnDrones: (x, y, count) => this.spawnDrones(x, y, count),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
    };

    this.projectileHooks = {
      onPlayerHit: (res) => { if (res === 'hit' || res === 'dead') this.addShake(0.24); },
      onDespairExplode: () => this.addShake(0.32),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
    };

    this.ui = new UI(this);

    window.addEventListener('resize', () => this.onResize());

    this.onResize();
    this.audio.setMusic('title');
    this.ui.showTitle(this.hasSave, this.ui.buildTitleMeta(this.hasSave, this.titleInfoFromSave(loaded)), this.hasSave ? 'New Journey' : 'Begin Journey');

    // Debug / automated testing hook.
    (window as unknown as { __AETHERFALL__?: Game }).__AETHERFALL__ = this;
  }

  start(): void {
    this.lastFrame = performance.now();
    requestAnimationFrame(this.frame);
  }

  // ---------- Helpers ----------

  private titleInfoFromSave(save: SaveData | null): { label: string; bloom: boolean } | null {
    if (!save) return null;
    const status = save.flags.bloom ? 'The Bloom has begun' : save.flags.wardenDefeated ? 'Warden felled' : 'Warden slumbers';
    return {
      label: `Melee Lv ${save.mastery.level} · Sword +${save.sword.upgradeLevel} · ${formatNumber(save.resources.gold)} gold · ${status}`,
      bloom: save.flags.bloom,
    };
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.viewHApplied = -1;
    this.setCameraView(this.mode === 'title' ? 16.4 : 15.2);
  }

  private setCameraView(viewH: number): void {
    if (this.viewHApplied === viewH) return;
    this.viewH = viewH;
    this.viewHApplied = viewH;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.halfH = viewH / 2;
    this.halfW = this.halfH * aspect;
    this.camera.left = -this.halfW;
    this.camera.right = this.halfW;
    this.camera.top = this.halfH;
    this.camera.bottom = -this.halfH;
    this.camera.updateProjectionMatrix();
    this.fx.setPxPerUnit(this.renderer.domElement.height / viewH);
  }

  private zoneFor(x: number): Zone {
    if (x < 29.5) return 'sanctuary';
    if (x < 69.5) return 'wilds';
    return 'arena';
  }

  getRegionLabel(): string {
    const z = this.zoneFor(this.player.x);
    if (z === 'arena') return 'Warden\'s Arena';
    if (z === 'wilds') return this.state.flags.bloom ? 'Blooming Wilds' : 'Verdant Wilds';
    return 'Sanctuary';
  }

  addShake(amount: number): void {
    this.shakeAmount = Math.min(1.35, Math.max(this.shakeAmount, amount));
  }

  addHitstop(sec: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, sec);
  }

  private setChromaState(on: boolean): void {
    if (this.chromaOn === on) return;
    this.chromaOn = on;
    this.ui.setChroma(on);
  }

  // ---------- Title flow ----------

  private updateTitle(dt: number): void {
    this.titleTime += dt;
    this.boss.update(dt, this.time, this.player, this.world, this.bossHooks);
    this.updateAmbientProps(dt);
    this.world.update(this.time);
    this.fx.update(dt);
  }

  newGame(): void {
    this.audio.unlock();
    this.audio.sfx('click');
    if (this.ui.isFading || this.mode !== 'title') return;
    this.ui.fadeThrough(() => {
      this.state = createDefaultSave();
      this.hasSave = false;
      this.beginJourney(true);
    }, 430, 180);
  }

  continueGame(): void {
    this.audio.unlock();
    if (this.ui.isFading || this.mode !== 'title' || !this.loadedSave) return;
    this.audio.sfx('click');
    const save = normalizeLoadedSave(this.loadedSave);
    this.ui.fadeThrough(() => {
      this.state = save;
      this.hasSave = true;
      this.beginJourney(false);
    }, 430, 160);
  }

  private beginJourney(isNew: boolean): void {
    const state = this.state;
    // A save taken at the victory screen already has the Warden felled; finish the Bloom on continue.
    if (state.flags.wardenDefeated && !state.flags.bloom) state.flags.bloom = true;
    this.hasStarted = true;
    this.clearRuntime();
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.deaths = 0;
    this.swiftTimer = 0;
    this.wellFedTimer = 0;
    this.warmthActive = false;
    this.useCooldown = 0;
    this.respawnTimer = 0;
    this.respawnQueued = false;
    this.autosaveTimer = 0;
    this.wildRespawnTimer = 3;
    this.hitstopTimer = 0;
    this.shakeAmount = 0;
    this.helpReturnMode = 'playing';
    this.workshopDirty = false;

    state.selectedSlot = clamp(state.selectedSlot ?? 1, 0, HOTBAR.length - 1);
    state.collectedStars = Array.isArray(state.collectedStars) ? state.collectedStars : [];

    this.world.reset(state.tileDiff, state.flags.bloom);
    this.player.bindWorld(this.world);
    this.background.setMood(state.flags.bloom);
    this.rebuildStars();
    this.spawnInitialEnemies();
    this.applyAltarVisual();
    if (state.flags.wardenDefeated) this.boss.setDefeated(); else this.boss.resetDormant();
    this.fx.clear();

    if (isNew) {
      state.tombstone = null;
    } else if (state.tombstone) {
      this.spawnTombstone(state.tombstone.x, state.tombstone.y, state.tombstone.gold, state.tombstone.orbs);
    }

    this.player.setMaxHp(100, false);
    if (isNew) {
      this.player.reset(SPAWN_X, SPAWN_Y, 100);
    } else {
      const px = clamp(state.player.x, 1.5, WORLD_W - 1.5);
      const py = clamp(state.player.y, 2, 44);
      this.player.reset(px, py, Math.max(1, state.player.hp));
    }
    this.refreshPlayerStats(false);
    if (isNew) this.player.hp = this.player.maxHp;

    this.mode = 'playing';
    this.lastZone = this.zoneFor(this.player.x);
    this.camX = clamp(this.player.x + 0.9, Math.min(this.halfW, WORLD_W / 2), Math.max(WORLD_W - this.halfW, WORLD_W / 2));
    this.camY = this.player.y + 2.0;
    this.currentCamX = this.camX;
    this.currentCamY = this.camY;
    this.snapCameraNext = true;

    this.ui.closeWorkshop();
    this.ui.closePause();
    this.ui.closeHelp();
    this.ui.closeVictory();
    this.ui.clearToasts();
    this.ui.hideAreaBanner();
    this.ui.showDeath(false);
    this.ui.enterGameplay();
    this.ui.setSoundState(this.audio.muted);
    this.setChromaState(state.flags.bloom);
    this.audio.setMusic(state.flags.bloom ? 'bloom' : 'explore');
    this.input.reset();

    window.clearTimeout(this.titleHintTimer);
    if (isNew) {
      this.ui.showAreaBanner('VERDANT EXPANSE', 'TWILIGHT OF THE SLUMBER', 'Where ancient machinery sleeps beneath the roots');
      this.titleHintTimer = window.setTimeout(() => {
        if (this.mode === 'playing' && this.hasStarted) {
          this.ui.toast('Kaelen and Elara wait in the sanctuary. Press B to forge, E to interact.', 'info', 4400);
        }
      }, 1500);
    } else {
      this.showZoneBanner(this.lastZone);
    }
  }

  returnToTitle(): void {
    if (this.mode === 'title' || this.mode === 'transition') return;
    this.audio.unlock();
    this.audio.sfx('close');
    if (this.hasStarted) this.saveGame(false);
    this.loadedSave = loadSave();
    this.hasSave = !!this.loadedSave;
    this.mode = 'title';
    this.hasStarted = false;
    this.pendingVictory = false;
    this.victoryTimer = 0;
    window.clearTimeout(this.titleHintTimer);
    this.ui.closePause();
    this.ui.closeHelp();
    this.ui.closeWorkshop();
    this.ui.closeVictory();
    this.ui.hideAreaBanner();
    this.ui.showDeath(false);
    this.clearRuntime();
    this.fx.clear();
    this.world.reset(this.state.tileDiff, this.state.flags.bloom);
    this.player.bindWorld(this.world);
    this.background.setMood(this.state.flags.bloom);
    this.applyAltarVisual();
    if (this.state.flags.wardenDefeated) this.boss.setDefeated(); else this.boss.resetDormant();
    this.player.setMaxHp(100, false);
    this.player.reset(SPAWN_X, SPAWN_Y, 100);
    this.refreshPlayerStats(false);
    this.audio.setMusic('title');
    this.ui.leaveGameplay();
    this.ui.clearToasts();
    this.ui.showTitle(this.hasSave, this.ui.buildTitleMeta(this.hasSave, this.titleInfoFromSave(this.loadedSave)), this.hasSave ? 'New Journey' : 'Begin Journey');
    this.titleTime = 0;
    this.input.reset();
  }

  private resetJourney(): void {
    if (this.ui.isFading) return;
    const ok = window.confirm('Reset your journey? All progress, gear, and the Verdant Expanse will be erased.');
    if (!ok) return;
    clearSave();
    this.loadedSave = null;
    this.hasSave = false;
    this.ui.closePause();
    this.ui.closeHelp();
    this.mode = 'transition';
    this.audio.sfx('click');
    this.ui.fadeThrough(() => {
      this.state = createDefaultSave();
      this.beginJourney(true);
    }, 140, 180);
  }

  // ---------- Global keys & frame loop ----------

  private handleGlobalKeys(): void {
    const inp = this.input;
    switch (this.mode) {
      case 'title':
        if (inp.wasPressed('Enter') || inp.wasPressed('NumpadEnter')) {
          this.audio.unlock();
          if (this.hasSave && this.loadedSave) this.continueGame(); else this.newGame();
        }
        break;
      case 'playing':
        if (inp.wasPressed('Escape')) { this.openPause(); break; }
        if (inp.wasPressed('KeyB')) { this.openWorkshop('refine'); break; }
        if (inp.wasPressed('KeyM')) { this.toggleSound(); break; }
        break;
      case 'workshop':
        if (inp.wasPressed('Escape') || inp.wasPressed('KeyB')) this.closeWorkshop();
        break;
      case 'paused':
        if (inp.wasPressed('Escape')) this.closePause();
        break;
      case 'help':
        if (inp.wasPressed('Escape')) this.closeHelp();
        break;
      default:
        break;
    }
  }

  private frame = (now: number): void => {
    const dt = clamp((now - this.lastFrame) / 1000, 0.001, 0.05);
    this.lastFrame = now;
    this.time += dt;

    this.handleGlobalKeys();

    switch (this.mode) {
      case 'title':
        this.updateTitle(dt);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'dead':
        this.updateDead(dt);
        break;
      case 'transition':
        this.fx.update(dt);
        break;
      default:
        break;
    }

    this.updateCamera(dt);

    if (this.mode !== 'title' && this.hasStarted) this.ui.updateHUD();
    this.audio.update();

    this.composer.render();
    this.input.endFrame();
    requestAnimationFrame(this.frame);
  };

  // ---------- Camera ----------

  private updateCamera(dt: number): void {
    if (this.mode === 'title' || !this.hasStarted) {
      this.setCameraView(16.4);
      const baseX = ALTAR_X - 0.19 * this.halfW * 2;
      const tx = baseX + Math.sin(this.titleTime * 0.06) * 1.8;
      const ty = 31.25 + Math.sin(this.titleTime * 0.1) * 0.3;
      this.camX = tx;
      this.camY = ty;
      this.currentCamX = tx;
      this.currentCamY = ty;
      this.camera.position.set(tx, ty, 40);
      this.background.update(tx, ty, this.titleTime, dt);
      this.shakeAmount = 0;
      return;
    }

    this.setCameraView(15.2);
    const p = this.player;
    const bossBias = this.boss.isFightActive() ? (this.boss.x - p.x) * 0.13 : 0;
    const lookX = p.x + p.facing * 0.85 + bossBias;
    let targetX: number;
    if (this.halfW * 2 >= WORLD_W) targetX = WORLD_W / 2;
    else targetX = clamp(lookX, this.halfW, WORLD_W - this.halfW);
    const inArena = p.x > ARENA_LEFT;
    const fightOn = this.boss.isFightActive();
    let targetY = p.y + 2.0;
    if (inArena) targetY = Math.max(p.y + (fightOn ? 4.8 : 3.5), 29.7);

    if (this.snapCameraNext) {
      this.camX = targetX;
      this.camY = targetY;
      this.snapCameraNext = false;
    } else {
      this.camX = damp(this.camX, targetX, 5.5, dt);
      this.camY = damp(this.camY, targetY, fightOn ? 6.0 : 4.8, dt);
    }
    this.currentCamX = this.camX;
    this.currentCamY = this.camY;

    let ox = 0, oy = 0;
    if (this.shakeAmount > 0.002) {
      ox = (Math.random() * 2 - 1) * this.shakeAmount * 0.55;
      oy = (Math.random() * 2 - 1) * this.shakeAmount * 0.55;
      this.shakeAmount = damp(this.shakeAmount, 0, 9, dt);
      if (this.shakeAmount < 0.003) this.shakeAmount = 0;
    }
    this.camera.position.set(this.camX + ox, this.camY + oy, 40);
    this.background.update(this.camX, this.camY, this.time, dt);
  }

  private mouseWorld(): { wx: number; wy: number } {
    return {
      wx: this.currentCamX + this.input.mouse.ndcX * this.halfW,
      wy: this.currentCamY + this.input.mouse.ndcY * this.halfH,
    };
  }

  private mouseCell(): { col: number; row: number; wx: number; wy: number } {
    const { wx, wy } = this.mouseWorld();
    return { col: Math.floor(wx), row: yToRow(wy), wx, wy };
  }

  // ---------- Ambient props ----------

  private updateAmbientProps(dt: number): void {
    this.altarProp.crystal.rotation.y += dt * 1.25;
    this.altarProp.crystal.position.y = 1.85 + Math.sin(this.time * 2.0) * 0.11;
    this.altarProp.glowMat.opacity = 0.42 + 0.1 * Math.sin(this.time * 3.4);
    this.altarProp.label.visible = !this.boss.isFightActive();
    for (let i = 0; i < this.elaraOrbs.length; i++) {
      const orb = this.elaraOrbs[i];
      const ph = orb.userData.phase as number;
      orb.position.set(ELARA_X + Math.cos(this.time * 1.05 + ph) * 0.72, SPAWN_Y + 1.9 + Math.sin(this.time * 1.6 + ph) * 0.2, 0.94);
      orb.rotation.y += dt * 2.2;
      orb.rotation.x += dt * 0.9;
    }
  }

  private applyAltarVisual(): void {
    const bloom = this.state.flags.bloom;
    const a = this.altarProp;
    a.crystalMat.color.set(bloom ? '#ff9be0' : '#9ff8ff');
    a.crystalMat.emissive.set(bloom ? '#ff4ecb' : '#37d7ea');
    a.glowMat.color.set(bloom ? '#ff8fd6' : '#7ff7ff');
    const labelText = bloom ? 'THE BLOOM RESTS' : 'OFFER THE AWAKENING';
    const oldLabel = a.label;
    const label = makeTextSprite("WARDEN'S ALTAR", labelText, bloom ? '#ff9be0' : '#7ff7ff', 0.32);
    label.position.copy(oldLabel.position);
    a.group.remove(oldLabel);
    a.group.add(label);
    a.label = label;
  }

  // ---------- Stars, enemies, tombstone ----------

  private rebuildStars(): void {
    removeStarPickups(this.scene, this.starPickups);
    this.starPickups = createStarPickups(this.scene, this.world, this.state.collectedStars);
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number): Enemy {
    const e = new Enemy(this.scene, kind, x, y);
    this.enemies.push(e);
    return e;
  }

  private spawnInitialEnemies(): void {
    for (const col of [30, 36, 42, 47, 52, 58, 63]) {
      const row = this.world.surfaceRows[col] ?? 22;
      this.spawnEnemy('mossling', col + 0.5, rowTopY(row));
    }
    if (this.state.flags.bloom) {
      for (const col of BLOOM_SPAWN_COLS) {
        const row = this.world.surfaceRows[col] ?? 22;
        this.spawnEnemy('bloomling', col + 0.5, rowTopY(row));
      }
    }
  }

  // Wild creatures trickle back over time so gold, stones and orbs can be farmed.
  private updateWildRespawns(dt: number): void {
    const wild = this.enemies.filter((e) => e.alive && (e.kind === 'mossling' || e.kind === 'bloomling'));
    const target = this.state.flags.bloom ? 8 : 7;
    if (wild.length >= target) {
      this.wildRespawnTimer = 5;
      return;
    }
    this.wildRespawnTimer -= dt;
    if (this.wildRespawnTimer > 0) return;
    this.wildRespawnTimer = 6.5;

    const open = WILD_SPAWN_COLS.filter((col) => {
      const row = this.world.surfaceRows[col] ?? 22;
      const t = this.world.getTile(col, row);
      if (t === Tile.Air || t === Tile.Log || t === Tile.Leaves || t === Tile.Campfire) return false;
      const above = this.world.getTile(col, row - 1);
      if (above !== Tile.Air && above !== Tile.Plank) return false;
      const x = col + 0.5;
      if (Math.abs(x - this.player.x) < 8) return false;
      return !this.enemies.some((e) => e.alive && Math.abs(e.x - x) < 2.2);
    });
    if (open.length === 0) {
      this.wildRespawnTimer = 2;
      return;
    }
    const col = open[Math.floor(Math.random() * open.length)];
    const row = this.world.surfaceRows[col] ?? 22;
    const x = col + 0.5;
    const y = rowTopY(row);
    const kind: EnemyKind = this.state.flags.bloom && Math.random() < 0.65 ? 'bloomling' : 'mossling';
    this.spawnEnemy(kind, x, y + 0.02);
    const colors = kind === 'bloomling' ? ['#ff8fd8', '#ffd0f0', '#ffffff'] : ['#8df2bc', '#d6ffe6', '#ffffff'];
    this.fx.ring(x, y + 0.5, colors[0], 1.5, 0.4, 0.75);
    this.fx.burst(x, y + 0.5, { count: 8, colors, speed: 3, life: 0.4, size: 0.16, gravity: 2 });
  }

  private spawnDrones(x: number, y: number, count: number): void {
    const baseY = clamp(y + 1.3, ARENA_GROUND_Y + 2.2, 36.0);
    for (let i = 0; i < count; i++) {
      const dx = (i - (count - 1) / 2) * 2.1;
      const sx = clamp(x + dx, ARENA_LEFT + 2.2, ARENA_RIGHT - 2.2);
      const sy = clamp(baseY + (i % 2 === 0 ? 0 : 0.8), ARENA_GROUND_Y + 2.0, 36.5);
      this.spawnEnemy('drone', sx, sy);
      this.fx.ring(sx, sy, '#8cff8f', 1.7, 0.4, 0.8);
      this.fx.burst(sx, sy, { count: 10, colors: ['#8cff8f', '#d6ffb0', '#ffffff'], speed: 4, life: 0.4, size: 0.18 });
    }
    this.audio.sfx('teleport');
  }

  private clearEnemies(): void {
    for (const e of this.enemies) e.destroy(this.scene);
    this.enemies.length = 0;
  }

  private clearDrones(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.kind !== 'drone') continue;
      this.fx.burst(e.x, e.y, { count: 10, colors: ['#9dffad', '#ffe38c', '#ffffff'], speed: 4.5, life: 0.4, size: 0.18 });
      e.destroy(this.scene);
      this.enemies.splice(i, 1);
    }
  }

  private orbCount(orbs: OrbCounts): number {
    return ORB_ORDER.reduce((n, key) => n + orbs[key], 0);
  }

  // Builds the tombstone prop and mirrors it into save state. A new death overwrites the old pile.
  private spawnTombstone(x: number, y: number, gold: number, orbs: OrbCounts): void {
    this.removeTombstone();
    const group = createTombstone(this.scene, x, y, gold, this.orbCount(orbs));
    this.tombstone = { group, x, y, gold, orbs: { ...orbs } };
    this.state.tombstone = { x, y, gold, orbs: { ...orbs } };
  }

  private removeTombstone(): void {
    if (this.tombstone) {
      this.scene.remove(this.tombstone.group);
      this.tombstone = null;
    }
  }

  private clearTombstone(): void {
    this.removeTombstone();
    this.state.tombstone = null;
  }

  private clearRuntime(): void {
    this.clearEnemies();
    this.clearDrones();
    this.projectiles.clear(true);
    this.removeTombstone();
    removeStarPickups(this.scene, this.starPickups);
    this.starPickups = [];
    window.clearTimeout(this.titleHintTimer);
  }

  // ---------- Player stats & inventory ----------

  private refreshPlayerStats(keepRatio = true): void {
    const swordStats = computeSwordStats(this.state.sword, this.state.mastery);
    const pickStats = computePickaxeStats(this.state.pickaxe);
    const maxHp = 100 + swordStats.lifeBonus;
    this.player.setMaxHp(maxHp, keepRatio && !this.player.dead);
    this.player.setSwordTier(this.state.sword.upgradeLevel, swordStats.isAwakened);
    this.player.setPickaxeTier(this.state.pickaxe.upgradeLevel, pickStats.isAwakened);
    this.syncHeldVisual();
  }

  private syncHeldVisual(): void {
    const slot = HOTBAR[clamp(this.state.selectedSlot, 0, HOTBAR.length - 1)];
    const kind = slot === 'pickaxe' ? 'pickaxe' : slot === 'sword' ? 'sword' : 'other';
    this.player.setHeldKind(kind);
  }

  selectSlot(index: number): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    const i = clamp(Math.round(index), 0, HOTBAR.length - 1);
    if (i === this.state.selectedSlot) return;
    this.state.selectedSlot = i;
    this.syncHeldVisual();
    this.audio.sfx('click');
  }

  private get heldSlot(): HotbarSlot {
    return HOTBAR[clamp(this.state.selectedSlot, 0, HOTBAR.length - 1)];
  }

  toggleSound(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.ui.setSoundState(muted);
    if (!muted) this.audio.sfx('click');
    if (this.mode !== 'title') this.ui.toast(muted ? 'Sound muted.' : 'Sound on.', 'info', 1500);
  }

  // ---------- Playing update ----------

  private updatePlaying(dt: number): void {
    this.updateAmbientProps(dt);
    const state = this.state;
    const p = this.player;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      updateStarPickups(this.starPickups, dt, this.time);
      this.fx.update(dt);
      return;
    }

    if (this.useCooldown > 0) this.useCooldown = Math.max(0, this.useCooldown - dt);
    if (this.swiftTimer > 0) this.swiftTimer = Math.max(0, this.swiftTimer - dt);
    if (this.wellFedTimer > 0) this.wellFedTimer = Math.max(0, this.wellFedTimer - dt);

    const control = !this.pendingVictory && !p.dead;

    if (control) {
      // Hotbar hotkeys & quick swap
      for (let i = 0; i < HOTBAR.length; i++) {
        if (this.input.wasPressed(`Digit${i + 1}`) || this.input.wasPressed(`Numpad${i + 1}`)) this.selectSlot(i);
      }
      if (this.input.wasPressed('KeyQ')) {
        this.selectSlot(this.heldSlot === 'pickaxe' ? 1 : 0);
      }
      if (this.input.wasPressed('KeyE')) this.tryInteract();
    }

    // Campfire warmth & regeneration
    const fire = this.world.campfireNear(p.x, p.y + 0.4, 2.6);
    this.warmthActive = !!fire && !p.dead;
    if (!p.dead && control) {
      let regen = 0;
      if (this.warmthActive) regen += 4;
      if (this.wellFedTimer > 0) regen += 1.5;
      if (regen > 0 && p.hp < p.maxHp) p.heal(regen * dt);
    }

    const swordStats = computeSwordStats(state.sword, state.mastery);
    const pickStats = computePickaxeStats(state.pickaxe);
    const speedMult = 1 + swordStats.moveBonus + (this.swiftTimer > 0 ? 0.15 : 0) + (this.wellFedTimer > 0 ? 0.10 : 0);

    p.update(dt, this.input, this.world, control, speedMult, state.hasThrusters);

    // The arena seals while the Warden is awake, so the fight cannot be skipped or healed from camp.
    if (this.boss.isFightActive()) {
      const lockL = ARENA_LEFT + 0.4;
      const lockR = ARENA_RIGHT - 0.4;
      if (p.x < lockL) { p.x = lockL; if (p.vx < 0) p.vx = 0; }
      else if (p.x > lockR) { p.x = lockR; if (p.vx > 0) p.vx = 0; }
    }

    if (p.dead && !this.pendingVictory) {
      this.handlePlayerDeath();
      return;
    }

    if (control) {
      const slot = this.heldSlot;
      if (slot === 'sword') this.handleSword(swordStats);
      else if (slot === 'pickaxe') this.handlePickaxe(pickStats);
      else if (slot === 'soup') {
        if (this.input.mouse.leftPressed) this.useSoup();
      } else if (slot === 'awakening') {
        if (this.input.mouse.leftPressed) {
          this.audio.sfx('click');
          this.ui.toast(state.hasAwakening
            ? "Offer the Awakening at the Altar in the eastern arena (press E)."
            : "Forge Warden's Awakening in the Forge (B): 10 Ancient Gears, 50 Wood, 1 Fallen Star.", 'info', 2800);
        }
      }
      if (this.input.mouse.rightPressed) this.tryPlace();

      // Star pickups
      const cy = p.y + 0.45;
      for (const s of this.starPickups) {
        if (s.collected) continue;
        if (Math.abs(s.x - p.x) < 0.95 && Math.abs(s.y - cy) < 1.3) {
          this.collectStar(s);
          break;
        }
      }

      // Tombstone recovery: returns the dropped gold and every carried currency orb.
      if (this.tombstone) {
        const t = this.tombstone;
        if (Math.abs(p.x - t.x) < 1.15 && Math.abs(p.y - t.y) < 2.3) {
          const g = t.gold;
          const orbTotal = this.orbCount(t.orbs);
          state.resources.gold += g;
          for (const key of ORB_ORDER) state.orbs[key] += t.orbs[key];
          this.clearTombstone();
          this.fx.ring(p.x, p.y + 0.5, '#ffd36b', 2.2, 0.5, 0.9);
          this.fx.ring(p.x, p.y + 0.5, '#a57bff', 1.5, 0.4, 0.8);
          this.fx.burst(p.x, p.y + 0.6, { count: 16, colors: ['#ffd36b', '#fff3c4', '#7ff7ff', '#a57bff'], speed: 5, life: 0.5, size: 0.18, gravity: -1 });
          if (g > 0) this.fx.number(p.x, p.y + 1.45, `+${formatNumber(g)} gold`, '#ffd36b', 0.5);
          if (orbTotal > 0) this.fx.number(p.x, p.y + 1.95, `+${orbTotal} orb${orbTotal === 1 ? '' : 's'}`, '#c9a8ff', 0.44);
          this.audio.sfx('pickup');
          this.ui.toast(`Recovered ${lootLabel(g, orbTotal)} from your tombstone.`, 'gold', 3000);
          this.saveGame(false);
        }
      }
    }

    // Boss simulation
    this.boss.update(dt, this.time, p, this.world, this.bossHooks);

    // Projectiles
    if (this.boss.isFightActive() || this.projectiles.activeCount() > 0) {
      this.projectiles.update(dt, this.time, this.world, p, this.fx, this.audio, this.projectileHooks);
    }

    // Enemies
    for (const e of this.enemies) {
      if (e.alive) e.update(dt, this.time, this.enemyCtx);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].alive) {
        this.enemies[i].destroy(this.scene);
        this.enemies.splice(i, 1);
      }
    }

    if (p.dead && !this.pendingVictory && this.mode === 'playing') {
      this.handlePlayerDeath();
      return;
    }

    if (!p.dead && !this.boss.isFightActive() && !this.pendingVictory) this.updateWildRespawns(dt);

    updateStarPickups(this.starPickups, dt, this.time);
    this.world.update(this.time);
    this.fx.update(dt);

    // Zone banners
    if (!this.pendingVictory && !this.boss.isFightActive() && !p.dead) {
      const z = this.zoneFor(p.x);
      if (z !== this.lastZone) {
        this.lastZone = z;
        this.showZoneBanner(z);
      }
    }

    // Blossom world tint
    this.setChromaState(state.flags.bloom || (this.boss.isFightActive() && this.boss.phase >= 3));

    // Victory countdown (boss death animation plays out first)
    if (this.pendingVictory) {
      this.victoryTimer -= dt;
      if (this.victoryTimer <= 0 && this.mode === 'playing') this.showVictoryOverlay();
      return;
    }

    // Autosave
    if (!this.boss.isFightActive()) {
      this.autosaveTimer += dt;
      if (this.autosaveTimer >= AUTOSAVE_INTERVAL) {
        this.autosaveTimer = 0;
        this.saveGame(false);
      }
    }
  }

  // ---------- Buffs & prompt data ----------

  getActiveBuffs(): BuffInfo[] {
    const out: BuffInfo[] = [];
    if (this.warmthActive && this.mode === 'playing' && !this.player.dead) {
      out.push({ id: 'warm', label: 'Warmth', timeText: '+HP', kind: 'warm' });
    }
    if (this.wellFedTimer > 0) out.push({ id: 'wellfed', label: 'Well Fed', timeText: `${Math.ceil(this.wellFedTimer)}s`, kind: 'food' });
    if (this.swiftTimer > 0) out.push({ id: 'swift', label: 'Swiftness', timeText: `${Math.ceil(this.swiftTimer)}s`, kind: 'food' });
    return out;
  }

  get overlayOpen(): boolean {
    return this.mode === 'workshop' || this.mode === 'paused' || this.mode === 'help' || this.mode === 'victory';
  }

  getPrompt(): PromptInfo | null {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return null;
    if (this.boss.isFightActive()) return null;
    const p = this.player;
    const atAltar = Math.abs(p.x - ALTAR_X) < 2.9 && Math.abs(p.y - ARENA_GROUND_Y) < 4.0;
    if (atAltar) {
      if (this.state.flags.wardenDefeated) return { text: "The Warden's Altar rests beneath blossoms. Its work is done.", locked: true };
      if (this.state.hasAwakening) return { key: 'E', text: "Offer the Warden's Awakening — summon the Overgrown Warden" };
      return { text: "Warden's Altar — requires Warden's Awakening (forge it with B)", locked: true };
    }
    const candidates: { d: number; prompt: PromptInfo }[] = [];
    if (Math.abs(p.x - KAELEN_X) < 1.4 && Math.abs(p.y - SPAWN_Y) < 2.2) {
      candidates.push({ d: Math.abs(p.x - KAELEN_X), prompt: { key: 'E', text: 'Kaelen, the Ashen Smith — open Refinement' } });
    }
    if (Math.abs(p.x - ELARA_X) < 1.4 && Math.abs(p.y - SPAWN_Y) < 2.2) {
      candidates.push({ d: Math.abs(p.x - ELARA_X), prompt: { key: 'E', text: 'Elara, the Void-Weaver — open Attunement' } });
    }
    const fire = this.world.campfireNear(p.x, p.y + 0.4, 1.9);
    if (fire) {
      candidates.push({ d: Math.hypot(p.x - fire.x, p.y + 0.4 - fire.y), prompt: { key: 'E', text: 'Rest at the Campfire — full heal, Well Fed & save' } });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.d - b.d);
    return candidates[0].prompt;
  }

  getTileTip(): TileTipInfo | null {
    if (this.mode !== 'playing' || this.player.dead || this.pendingVictory) return null;
    const p = this.player;
    const { col, row, wx, wy } = this.mouseCell();
    if (!this.world.isInside(col, row) || wy < 0 || wy > WORLD_H) return null;
    const slot = this.heldSlot;
    const mx = this.input.mouse.x;
    const my = this.input.mouse.y;
    if (slot === 'pickaxe') {
      const tile = this.world.getTile(col, row);
      if (tile === Tile.Air) return null;
      const stats = computePickaxeStats(this.state.pickaxe);
      const hard = TILE_HARDNESS[tile] ?? 0;
      const tooHard = stats.power < hard;
      const cx = col + 0.5, cy = rowCenterY(row);
      const distOk = Math.hypot(cx - p.centerX, cy - p.centerY) <= 5.7;
      let hardText = '';
      if (tooHard) hardText = `Requires Power ${hard} — refine your pickaxe`;
      else if (!distOk) hardText = 'Out of reach';
      else if (hard > 0) hardText = `Power ${hard} · ${(stats.interval / (1 + sumAffix(this.state.sword, 'miningPct') / 100)).toFixed(2)}s`;
      else hardText = 'Soft';
      return { x: mx, y: my, text: TILE_NAMES[tile], hard: hardText, blocked: tooHard || !distOk };
    }
    const info = this.buildSlotInfo(slot);
    if (!info) return null;
    const existing = this.world.getTile(col, row);
    if (existing !== Tile.Air) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Space occupied', blocked: true };
    if (this.world.isReservedCell(col, row)) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Reserved ground', blocked: true };
    const cx = col + 0.5, cy = rowCenterY(row);
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 7.6) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Out of reach', blocked: true };
    const count = this.state.resources[info.resKey];
    if (count <= 0) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'None left — craft more with B', blocked: true };
    if (info.tile === Tile.Dirt && this.cellBlockedByBody(col, row)) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Blocked by a body', blocked: true };
    return { x: mx, y: my, text: `Place ${TILE_NAMES[info.tile]}`, hard: `×${count}` };
  }

  private showZoneBanner(zone: Zone): void {
    const bloom = this.state.flags.bloom;
    if (zone === 'sanctuary') {
      if (bloom) this.ui.showAreaBanner('SANCTUARY', 'EMBER IN THE BLOOM', 'Warmth endures at the edge of the wilds');
      else this.ui.showAreaBanner('SANCTUARY', 'THE LAST CAMPFIRE', 'Kaelen and Elara keep the old forge alive');
    } else if (zone === 'wilds') {
      if (bloom) this.ui.showAreaBanner('VERDANT WILDS', 'THE BLOOMING WILDS', 'Blossoms glow where the Warden once slept');
      else this.ui.showAreaBanner('VERDANT WILDS', 'THE OVERGROWN PATH', 'Gear nodes glint beneath the hills — fell trees, mine ore, refine');
    } else {
      if (this.state.flags.wardenDefeated) {
        this.ui.showAreaBanner("WARDEN'S ARENA", "THE BLOOM'S CRADLE", 'The old seal is broken; blossoms claim the arena', bloom);
      } else if (this.state.hasAwakening) {
        this.ui.showAreaBanner("WARDEN'S ARENA", 'THE SLEEPING ALTAR', "Offer the Warden's Awakening at the altar with E");
      } else {
        this.ui.showAreaBanner("WARDEN'S ARENA", 'THE SLEEPING ALTAR', 'Something ancient sleeps here. Forge the Awakening first');
      }
    }
  }

  // ---------- Interact / services ----------

  private tryInteract(): void {
    if (this.pendingVictory || this.boss.isFightActive()) return;
    const p = this.player;
    const atAltar = Math.abs(p.x - ALTAR_X) < 2.9 && Math.abs(p.y - ARENA_GROUND_Y) < 4.0;
    if (atAltar) {
      if (this.state.flags.wardenDefeated) {
        this.audio.sfx('click');
        this.ui.toast("The altar rests beneath blossoms. Its work is done.", 'info', 2200);
      } else if (this.state.hasAwakening) {
        this.offerAwakening();
      } else {
        this.audio.sfx('click');
        this.ui.toast("The altar is dormant. Forge Warden's Awakening in the Forge (B).", 'info', 2800);
      }
      return;
    }
    const nearK = Math.abs(p.x - KAELEN_X) < 1.4 && Math.abs(p.y - SPAWN_Y) < 2.2;
    const nearE = Math.abs(p.x - ELARA_X) < 1.4 && Math.abs(p.y - SPAWN_Y) < 2.2;
    const fire = this.world.campfireNear(p.x, p.y + 0.4, 1.9);
    const kd = nearK ? Math.abs(p.x - KAELEN_X) : 99;
    const ed = nearE ? Math.abs(p.x - ELARA_X) : 99;
    const fd = fire ? Math.hypot(p.x - fire.x, p.y + 0.4 - fire.y) : 99;
    if (nearK && kd <= ed && kd <= fd) {
      this.openWorkshop('refine');
    } else if (nearE && ed <= fd) {
      this.openWorkshop('attune');
    } else if (fire) {
      this.restAtCampfire();
    }
  }

  private restAtCampfire(): void {
    const p = this.player;
    const healed = p.heal(p.maxHp);
    this.wellFedTimer = 120;
    this.fx.ring(p.x, p.y + 0.5, '#ffb65c', 2.6, 0.6, 0.9);
    this.fx.ring(p.x, p.y + 0.5, '#8df7a5', 1.8, 0.45, 0.8);
    this.fx.burst(p.x, p.y + 0.6, { count: 16, colors: ['#ffcf6b', '#8df7a5', '#ffffff'], speed: 3.2, life: 0.7, size: 0.18, gravity: -1.6 });
    if (healed > 0) this.fx.number(p.x, p.y + 1.4, `+${Math.round(healed)} HP`, '#8df7a5', 0.5);
    this.audio.sfx('rest');
    this.ui.toast('Rested: health restored, Well Fed (+10% speed, regen) for 120s. Progress saved.', 'good', 3200);
    this.saveGame(false);
  }

  private offerAwakening(): void {
    if (this.boss.state !== 'dormant' || this.state.flags.wardenDefeated) return;
    this.audio.sfx('click');
    if (this.heldSlot !== 'sword' && this.heldSlot !== 'pickaxe') this.selectSlot(1);
    this.input.reset();
    this.useCooldown = 0;
    this.boss.startFight(this.bossHooks);
  }

  // ---------- Combat: sword ----------

  private handleSword(stats: SwordStats): void {
    if (this.input.mouse.left) {
      this.player.tryAttack(stats.interval, this.boss.isFightActive());
    }
    if (this.player.consumeSwingHit()) this.resolveSwordHit(stats);
  }

  private resolveSwordHit(stats: SwordStats): void {
    const p = this.player;
    const dir = p.facing;
    const reach = 2.2;
    const x0 = dir > 0 ? p.x - 0.1 : p.x - reach;
    const x1 = dir > 0 ? p.x + reach : p.x + 0.1;
    const y0 = p.y - 0.4;
    const y1 = p.y + 1.95;
    let hitAny = false;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ex0 = e.x - e.hw, ex1 = e.x + e.hw;
      const ey0 = e.y, ey1 = e.y + e.h;
      if (x1 < ex0 || x0 > ex1 || y1 < ey0 || y0 > ey1) continue;
      const crit = Math.random() < stats.critChance;
      const dmg = e.previewDamage(stats.damage, crit);
      e.takeDamage(stats.damage, dir, crit, this.enemyCtx);
      this.fx.number(e.x, e.y + e.h + 0.62, crit ? `${dmg}!` : `${dmg}`, crit ? '#ffe08a' : '#ffffff', crit ? 0.7 : 0.56, crit);
      this.fx.burst(e.x, e.y + e.h * 0.6, {
        count: crit ? 12 : 8, colors: crit ? ['#ffffff', '#ffd36b', '#ffe9b8'] : ['#ffffff', '#9ff7ff'],
        speed: 5, life: 0.3, size: 0.17, angle: dir > 0 ? 0 : Math.PI, spread: 1.9,
      });
      this.audio.sfx(crit ? 'crit' : 'hit');
      if (crit) this.addHitstop(0.04);
      hitAny = true;
    }

    const b = this.boss.tryMelee(x0, x1, y0, y1);
    if (b) {
      const crit = Math.random() < stats.critChance;
      const res = this.boss.takeDamage(stats.damage, b.weak, crit, this.bossHooks);
      if (res.dealt > 0) {
        const strong = b.weak || crit;
        this.fx.number(b.x, b.y + 0.55, strong ? `${res.dealt}!` : `${res.dealt}`, b.weak ? '#ffe08a' : '#ffffff', strong ? 0.76 : 0.62, strong);
        this.fx.burst(b.x, b.y, {
          count: b.weak ? 18 : 10, colors: ['#ffffff', '#7ff7ff', '#ffd36b'], speed: b.weak ? 8 : 6, life: 0.4, size: 0.22, angle: dir > 0 ? 0 : Math.PI, spread: 2.1,
        });
        if (b.weak) this.fx.number(b.x, b.y + 1.25, 'WEAK POINT', '#ffd36b', 0.42);
        this.audio.sfx(strong ? 'crit' : 'hit');
        hitAny = true;
      }
    }
    if (hitAny) this.addShake(0.1);
  }

  // ---------- Sandbox: pickaxe, mining, building ----------

  private tileColors(tile: Tile): string[] {
    switch (tile) {
      case Tile.Grass: return ['#48d7ae', '#2aa98a', '#b7ffd2'];
      case Tile.Dirt: return ['#8a5e46', '#6d4837', '#c99a75'];
      case Tile.Stone: return ['#7b8aa3', '#55627a', '#c6d2e3'];
      case Tile.Deepstone: return ['#4d5a8c', '#333c64', '#9fb0ea'];
      case Tile.IronOre: return ['#d6a48c', '#9a7663', '#ffe0cc'];
      case Tile.AstralOre: return ['#6ff2ff', '#bdfbff', '#ffffff'];
      case Tile.GearOre: return ['#ffd36b', '#e2a13e', '#fff3c4'];
      case Tile.Log: return ['#a27250', '#7c5238', '#e0b48a'];
      case Tile.Leaves: return ['#59dcae', '#b8ffd0', '#2aa98a'];
      case Tile.Plank: return ['#e0b280', '#b8824f', '#ffe0b4'];
      case Tile.Campfire: return ['#ffb14a', '#ff8533', '#ffe6a6'];
      default: return ['#ffffff'];
    }
  }

  private handlePickaxe(stats: PickaxeStats): void {
    if (!this.input.mouse.left || this.useCooldown > 0) return;
    const p = this.player;
    const { col, row, wx, wy } = this.mouseCell();
    p.face(wx >= p.x ? 1 : -1);
    p.playToolSwing();
    this.audio.sfx('mine');
    this.useCooldown = stats.interval / (1 + sumAffix(this.state.sword, 'miningPct') / 100);
    if (!this.world.isInside(col, row)) return;

    const inReach = (c: number, r: number, maxDist: number): boolean => {
      return Math.hypot(c + 0.5 - p.centerX, rowCenterY(r) - p.centerY) <= maxDist;
    };
    const canBreak = (c: number, r: number, maxDist: number): Tile | null => {
      if (!this.world.isInside(c, r) || !inReach(c, r, maxDist)) return null;
      const t = this.world.getTile(c, r);
      if (t === Tile.Air) return null;
      if (stats.power < (TILE_HARDNESS[t] ?? 0)) return null;
      return t;
    };

    const first = canBreak(col, row, 5.8);
    if (!first) {
      const t = this.world.getTile(col, row);
      if (t !== Tile.Air && inReach(col, row, 5.8) && stats.power < (TILE_HARDNESS[t] ?? 0)) {
        this.fx.number(col + 0.5, rowCenterY(row) + 0.2, 'TOO HARD', '#ffb0b8', 0.38);
      }
      return;
    }

    let brokeAny = this.breakTile(col, row);

    if (stats.isAwakened) {
      // 2x2 dig: anchor on the cursor quadrant.
      const left = wx >= col + 0.5 ? col : col - 1;
      const upper = wy >= rowCenterY(row) ? row - 1 : row;
      for (const [tc, tr] of [[left, upper], [left + 1, upper], [left, upper + 1], [left + 1, upper + 1]] as [number, number][]) {
        if (tc === col && tr === row) continue;
        const t = canBreak(tc, tr, 6.3);
        if (!t) continue;
        brokeAny = this.breakTile(tc, tr) || brokeAny;
      }
    }

    if (brokeAny) this.world.rebuild();
  }

  private fellTree(treeId: number, originCol: number, originRow: number): boolean {
    const cells = this.world.treeCells[treeId];
    if (!cells) return false;
    let logs = 0, leaves = 0;
    for (const idx of cells) {
      const c = idx % WORLD_W;
      const r = Math.floor(idx / WORLD_W);
      const t = this.world.getTile(c, r);
      if (t === Tile.Log) { logs++; this.world.setTile(c, r, Tile.Air, true); }
      else if (t === Tile.Leaves) { leaves++; this.world.setTile(c, r, Tile.Air, true); }
    }
    if (logs === 0 && leaves === 0) return false;
    const wood = logs * 5 + leaves * 1;
    const planks = logs * 1;
    this.state.resources.wood += wood;
    this.state.resources.planks += planks;
    const cx = originCol + 0.5, cy = rowCenterY(originRow);
    this.fx.burst(cx, cy + 0.3, { count: 30, colors: ['#59dcae', '#b8ffd0', '#a27250', '#e0b48a'], speed: 7.5, life: 0.85, size: 0.24, gravity: 7 });
    this.fx.burst(cx, cy + 1.8, { count: 26, colors: ['#48d7ae', '#dcffb0', '#2aa98a'], speed: 9, life: 1.1, size: 0.26, gravity: 5 });
    this.fx.ring(cx, cy + 0.4, '#8df2bc', 2.8, 0.5, 0.75);
    this.fx.number(cx, cy + 1.2, `+${wood} Wood`, '#dcffb0', 0.5);
    this.fx.number(cx, cy + 1.75, `+${planks} Planks`, '#ffd36b', 0.42);
    this.audio.sfx('break');
    this.addShake(0.3);
    this.addHitstop(0.035);
    this.ui.toast(`Tree felled! +${wood} Wood, +${planks} Planks.`, 'good', 2300);
    return true;
  }

  private breakTile(col: number, row: number): boolean {
    const tile = this.world.getTile(col, row);
    if (tile === Tile.Air) return false;
    const cx = col + 0.5, cy = rowCenterY(row);
    const res = this.state.resources;
    const stats = computePickaxeStats(this.state.pickaxe);
    const mult = stats.isAwakened ? 2 : 1;

    const treeId = this.world.treeIdAt(col, row);
    if (treeId !== undefined && (tile === Tile.Log || tile === Tile.Leaves)) {
      return this.fellTree(treeId, col, row);
    }

    let label = '';
    let count = 1;
    let color = '#ffffff';
    switch (tile) {
      case Tile.Grass:
      case Tile.Dirt:
        count = 1 * mult; res.dirt += count; label = 'Dirt'; color = '#e0b48a';
        break;
      case Tile.Stone:
        count = 1 * mult; res.stoneBlocks += count; label = 'Stone'; color = '#c6d2e3';
        break;
      case Tile.Deepstone:
        count = 1 * mult; res.stoneBlocks += count; label = 'Deepstone'; color = '#9fb0ea';
        break;
      case Tile.IronOre:
        count = 1 * mult; res.ironOre += count; label = 'Iron Ore'; color = '#ffd0bb';
        break;
      case Tile.AstralOre:
        count = 1 * mult; res.astralOre += count; label = 'Astral Ore'; color = '#8ff7ff';
        this.fx.ring(cx, cy, '#62ecf7', 1.9, 0.42, 0.85); this.audio.sfx('pickup');
        break;
      case Tile.GearOre: {
        count = 2 * mult;
        const before = res.gears;
        res.gears += count; label = 'Ancient Gear'; color = '#ffd36b';
        this.fx.ring(cx, cy, '#ffd36b', 2.3, 0.5, 0.9);
        this.fx.burst(cx, cy, { count: 16, colors: ['#ffd36b', '#fff3c4', '#ffffff'], speed: 5, life: 0.55, size: 0.2, gravity: 5 });
        this.audio.sfx('pickup');
        this.ui.toast(`Ancient Gear recovered ×${count} (${res.gears}/${RECIPE.gears}).`, 'gold', 2600);
        if (before < RECIPE.gears && res.gears >= RECIPE.gears) {
          this.ui.toast('All 10 Ancient Gears recovered! Forge the Warden\'s Awakening in the Forge (B).', 'gold', 3800);
        }
        break;
      }
      case Tile.Log:
        count = 2 * mult; res.wood += count; label = 'Wood'; color = '#e0b48a';
        break;
      case Tile.Leaves:
        count = 1 * mult; res.wood += count; label = 'Wood'; color = '#b8ffd0';
        break;
      case Tile.Plank:
        count = 1; res.planks += count; label = 'Plank'; color = '#ffe0b4';
        break;
      case Tile.Campfire:
        count = 1; res.campfires += count; label = 'Campfire'; color = '#ffcf6b';
        break;
      default:
        break;
    }
    this.world.setTile(col, row, Tile.Air, true);
    this.fx.burst(cx, cy, { count: 12, colors: this.tileColors(tile), speed: 4.5, life: 0.42, size: 0.19, gravity: 6 });
    this.fx.number(cx, cy + 0.2, `+${count} ${label}`, color, 0.42);
    this.audio.sfx(tile === Tile.GearOre ? 'star' : 'break');
    this.addShake(tile === Tile.AstralOre || tile === Tile.GearOre ? 0.15 : 0.08);
    return true;
  }

  private buildSlotInfo(slot: HotbarSlot): { tile: Tile; resKey: 'dirt' | 'planks' | 'campfires' } | null {
    if (slot === 'dirt') return { tile: Tile.Dirt, resKey: 'dirt' };
    if (slot === 'plank') return { tile: Tile.Plank, resKey: 'planks' };
    if (slot === 'campfire') return { tile: Tile.Campfire, resKey: 'campfires' };
    return null;
  }

  private cellBlockedByBody(col: number, row: number): boolean {
    const x0 = col, x1 = col + 1;
    const y1 = rowTopY(row), y0 = y1 - 1;
    const p = this.player;
    if (p.x + p.hw > x0 && p.x - p.hw < x1 && p.y + p.h < y1 && p.y > y0) return true;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.x + e.hw > x0 && e.x - e.hw < x1 && e.y + e.h > y0 && e.y < y1) return true;
    }
    return false;
  }

  private tryPlace(): void {
    const slot = this.heldSlot;
    const info = this.buildSlotInfo(slot);
    if (!info) return;
    const p = this.player;
    const { col, row } = this.mouseCell();
    const res = this.state.resources;
    if (res[info.resKey] <= 0) {
      this.audio.sfx('click');
      this.ui.toast(info.resKey === 'dirt' ? 'No dirt blocks left — mine some ground.' : info.resKey === 'planks' ? 'No platforms left — craft planks in the Forge (B).' : 'No campfires left — craft one in the Forge (B).', 'info', 2200);
      return;
    }
    if (!this.world.isInside(col, row)) return;
    if (this.world.getTile(col, row) !== Tile.Air) return;
    if (this.world.isReservedCell(col, row)) {
      this.ui.toast('That ground is reserved for the sanctuary and altar.', 'info', 1800);
      return;
    }
    const cx = col + 0.5, cy = rowCenterY(row);
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 7.6) return;
    if (info.tile === Tile.Dirt && this.cellBlockedByBody(col, row)) return;

    res[info.resKey] -= 1;
    this.world.setTile(col, row, info.tile, true);
    this.world.rebuild();
    const colors = this.tileColors(info.tile);
    this.fx.burst(cx, cy, { count: 8, colors, speed: 2.8, life: 0.35, size: 0.16, gravity: 3 });
    this.fx.ring(cx, cy, info.tile === Tile.Campfire ? '#ffb65c' : '#8ff7ff', 1.1, 0.28, 0.55);
    this.audio.sfx('place');
    this.addShake(0.035);
  }

  // ---------- Consumables ----------

  private useSoup(): void {
    const res = this.state.resources;
    if (res.soup <= 0) {
      this.audio.sfx('click');
      this.ui.toast('No Swiftness Soup left.', 'info', 1800);
      return;
    }
    if (this.swiftTimer > 0) {
      this.audio.sfx('click');
      this.ui.toast('Swiftness is already flowing.', 'info', 1800);
      return;
    }
    res.soup -= 1;
    this.swiftTimer = 60;
    const p = this.player;
    this.fx.ring(p.x, p.y + 0.5, '#8df7a5', 2.2, 0.5, 0.85);
    this.fx.burst(p.x, p.y + 0.6, { count: 14, colors: ['#8df7a5', '#ffe38c', '#ffffff'], speed: 3.4, life: 0.6, size: 0.18, gravity: -1.5 });
    this.audio.sfx('rest');
    this.ui.toast('Swiftness Soup: +15% move speed for 60 seconds.', 'good', 2600);
  }

  private collectStar(s: StarPickup): void {
    if (s.collected) return;
    s.collected = true;
    s.group.visible = false;
    const state = this.state;
    state.resources.fallenStars += 1;
    if (!state.collectedStars.includes(s.index)) state.collectedStars.push(s.index);
    this.fx.ring(s.x, s.y, '#ffe08a', 2.4, 0.55, 0.9);
    this.fx.ring(s.x, s.y, '#ffffff', 1.3, 0.35, 0.8);
    this.fx.burst(s.x, s.y, { count: 20, colors: ['#ffe08a', '#fff6d8', '#7ff7ff', '#ff9ee0'], speed: 5.5, life: 0.65, size: 0.2, gravity: -2 });
    this.fx.number(s.x, s.y + 0.9, '+1 Fallen Star', '#ffe08a', 0.5);
    this.audio.sfx('star');
    this.ui.toast(`Fallen Star collected (${state.resources.fallenStars}) — a key ingredient of Warden's Awakening.`, 'gold', 3000);
    this.saveGame(false);
  }

  // ---------- Enemy rewards ----------

  private rollOrbDrop(kind: EnemyKind): OrbType | null {
    const r = Math.random();
    const rates: [OrbType, number][] = kind === 'bloomling'
      ? [['transmutation', 0.16], ['augmentation', 0.10], ['scouring', 0.06], ['exalted', 0.03]]
      : kind === 'mossling'
        ? [['transmutation', 0.10], ['augmentation', 0.06], ['scouring', 0.04], ['exalted', 0.02]]
        : [['transmutation', 0.08], ['augmentation', 0.05], ['scouring', 0.035], ['exalted', 0.015]];
    let acc = 0;
    for (const [orb, p] of rates) {
      acc += p;
      if (r < acc) return orb;
    }
    return null;
  }

  private onEnemyKilled(kind: EnemyKind, x: number, y: number, crit: boolean): void {
    void crit;
    const state = this.state;
    state.enemiesKilled += 1;
    const xp = kind === 'bloomling' ? 18 : kind === 'mossling' ? 14 : 10;
    const gold = kind === 'bloomling' ? 16 + Math.floor(Math.random() * 9) : kind === 'mossling' ? 8 + Math.floor(Math.random() * 7) : 6 + Math.floor(Math.random() * 5);
    state.resources.gold += gold;
    // Refinement Stones fuel the +6→+9 chase: Bloomlings always carry two, Mosslings sometimes one.
    const stoneDrop = kind === 'bloomling' ? 2 : kind === 'mossling' && Math.random() < 0.3 ? 1 : 0;
    if (stoneDrop > 0) state.resources.stones += stoneDrop;
    const levels = addMasteryXp(state.mastery, xp);
    this.fx.number(x, y + 0.75, `+${gold} gold`, '#ffd36b', 0.42);
    this.fx.number(x, y + 1.12, `+${xp} XP`, '#c9b4ff', 0.36);
    if (stoneDrop > 0) this.fx.number(x, y + 1.92, `+${stoneDrop} Refinement Stone${stoneDrop > 1 ? 's' : ''}`, '#bfe9ff', 0.34);
    this.audio.sfx('pickup');

    const orb = this.rollOrbDrop(kind);
    if (orb) {
      state.orbs[orb] += 1;
      const info = ORB_INFO[orb];
      this.fx.ring(x, y, info.color, 1.7, 0.45, 0.85);
      this.fx.number(x, y + 1.5, info.name, info.color, 0.36);
      this.ui.toast(`Found ${info.name}!`, 'gold', 2800);
      this.audio.sfx('orb');
    }

    if (levels > 0) {
      this.refreshPlayerStats();
      const p = this.player;
      this.fx.ring(p.x, p.y + 0.5, '#c2a8ff', 2.4, 0.6, 0.85);
      this.fx.number(p.x, p.y + 1.5, `Mastery Lv ${state.mastery.level}!`, '#d9ccff', 0.48);
      this.audio.sfx('upgradeSuccess');
      this.ui.toast(`Melee Mastery Lv ${state.mastery.level}! +2% sword damage.`, 'gold', 3000);
    }
  }

  // ---------- Boss hooks ----------

  private onBossIntro(): void {
    this.audio.setMusic('boss1');
    this.audio.sfx('bossRoar');
    this.addShake(0.5);
    this.fx.ring(ALTAR_X, 32.2, '#7ff7ff', 7.5, 0.9, 1);
    this.ui.hideAreaBanner();
    this.ui.showAreaBanner('THE OVERGROWN WARDEN', 'AWAKENING THE SLUMBER', 'Phase I — the arena seals. Read the red warnings, then strike the glowing eye');
    this.ui.toast('The altar ignites — the Overgrown Warden awakens!', 'danger', 3200);
    this.saveGame(false);
  }

  private onBossPhase(phase: number): void {
    this.audio.setMusic(phase === 2 ? 'boss2' : 'boss3');
    this.ui.flashPhase(phase);
    this.ui.hideAreaBanner();
    if (phase === 2) {
      this.ui.showAreaBanner('PHASE II', 'THE OVERGROWTH', 'Drones swarm the arena — cut them down or dash through their shots');
      this.ui.toast('Phase II — The Overgrowth!', 'danger', 2600);
    } else {
      this.ui.showAreaBanner('PHASE III', 'THE RESONANCE LEAK', 'Locking lasers and bouncing Despair orbs — dash through danger');
      this.ui.toast('Phase III — The Resonance Leak! Final stand.', 'danger', 2800);
      this.setChromaState(true);
    }
  }

  private onBossDefeated(): void {
    const state = this.state;
    if (this.pendingVictory) return;
    this.pendingVictory = true;
    this.victoryTimer = 1.6;
    state.flags.wardenDefeated = true;
    state.hasAwakening = false;
    state.resources.cores += 1;
    state.resources.stones += 3;
    state.resources.gold += 500;
    state.orbs.transmutation += 1;
    state.orbs.augmentation += 1;
    state.orbs.exalted += 1;
    state.hasThrusters = true;
    addMasteryXp(state.mastery, 500);
    if (this.player.dead) {
      // A simultaneous knockout still counts as a victory.
      this.player.dead = false;
      this.player.hp = Math.max(1, this.player.maxHp);
      this.player.invuln = 1.5;
    }
    this.refreshPlayerStats();
    this.clearDrones();
    this.projectiles.clear(true);
    this.input.reset();
    this.audio.setMusic('none');
    this.addShake(0.8);
    this.ui.hideAreaBanner();
    this.ui.toast("The Overgrown Warden falls! Its core hums in your hands.", 'gold', 3400);
    this.fx.ring(ALTAR_X, ARENA_GROUND_Y + 2, '#ffd36b', 8, 0.9, 1);
    this.fx.ring(ALTAR_X, ARENA_GROUND_Y + 2, '#7ff7ff', 5, 0.6, 0.9);
    this.ui.flashPhase(3);
  }

  private showVictoryOverlay(): void {
    if (this.mode !== 'playing') return;
    this.pendingVictory = false;
    this.mode = 'victory';
    const state = this.state;
    this.ui.hideAreaBanner();
    this.audio.setMusic('victory');
    this.input.reset();
    this.saveGame(false);
    const data: VictoryData = {
      timeText: formatTime(state.playTime),
      kills: state.enemiesKilled,
      masteryLevel: state.mastery.level,
      swordLevel: state.sword.upgradeLevel,
      deaths: this.deaths,
      bloomPending: !state.flags.bloom,
    };
    this.ui.showVictory(data);
  }

  private continueAfterVictory(): void {
    if (this.mode !== 'victory') return;
    this.audio.unlock();
    this.audio.sfx('click');
    this.ui.closeVictory();
    const state = this.state;
    const freshBloom = !state.flags.bloom;
    if (freshBloom) this.applyBloom();
    this.mode = 'playing';
    this.audio.setMusic('bloom');
    this.setChromaState(true);
    this.input.reset();
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.autosaveTimer = 0;
    this.saveGame(false);
    if (freshBloom) {
      this.ui.toast('The Bloom sweeps the Verdant Expanse. Blossoms rise, and Bloomlings stir in the wilds.', 'bloom', 5200);
      this.ui.showAreaBanner('THE BLOOM', 'THE EXPANSE REMEMBERS', 'Blossoms glow, Bloomlings roam, the sky turns warm', true);
    }
  }

  private applyBloom(): void {
    const state = this.state;
    if (state.flags.bloom) return;
    state.flags.bloom = true;
    this.world.setBloom(true);
    this.background.setMood(true);
    this.applyAltarVisual();
    // New Bloomlings appear in the wilds (columns clear of tree trunks and existing Mosslings).
    for (const col of BLOOM_SPAWN_COLS) {
      const row = this.world.surfaceRows[col] ?? 22;
      const x = col + 0.5, y = rowTopY(row);
      this.spawnEnemy('bloomling', x, y);
      this.fx.ring(x, y + 0.5, '#ff8fd6', 2.4, 0.6, 0.85);
      this.fx.burst(x, y + 0.5, { count: 16, colors: ['#ff8fd6', '#ffe38c', '#ffffff'], speed: 4.5, life: 0.7, size: 0.2, gravity: -1.2 });
    }
    const p = this.player;
    this.fx.ring(p.x, p.y + 0.6, '#ff8fd6', 4.5, 0.9, 0.9);
    this.fx.ring(p.x, p.y + 0.6, '#ffe38c', 3.0, 0.65, 0.85);
    this.fx.burst(p.x, p.y + 0.8, { count: 44, colors: ['#ff8fd6', '#ffe38c', '#7ff7ff', '#ffffff'], speed: 8, life: 1.2, size: 0.24, gravity: -1.4, drag: 1.1 });
    this.ui.flashPhase(2);
    this.audio.sfx('phase');
    this.audio.sfx('victory');
  }

  // ---------- Death & respawn ----------

  private handlePlayerDeath(): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    const state = this.state;
    const p = this.player;
    // GDD 9.5: drop all carried currency orbs plus half of the carried gold.
    const goldLoss = Math.floor(state.resources.gold * 0.5);
    const droppedOrbs: OrbCounts = { ...state.orbs };
    const orbTotal = this.orbCount(droppedOrbs);
    const hasLoot = goldLoss > 0 || orbTotal > 0;
    // A new death replaces any older tombstone: the first pile is lost forever.
    this.clearTombstone();
    state.resources.gold -= goldLoss;
    for (const key of ORB_ORDER) state.orbs[key] = 0;
    if (hasLoot) {
      const floor = this.world.floorBelow(p.x, p.y + 0.2, 6) ?? Math.max(p.y, ARENA_GROUND_Y);
      this.spawnTombstone(p.x, floor, goldLoss, droppedOrbs);
    }
    // Persist the pile at once. The next life starts at camp, so a reload during the death screen is safe.
    const fullHp = 100 + computeSwordStats(state.sword, state.mastery).lifeBonus;
    state.player = { x: SPAWN_X, y: SPAWN_Y, hp: fullHp };
    this.saveGame(false);
    this.deaths += 1;
    this.mode = 'dead';
    this.respawnTimer = 2.0;
    this.respawnQueued = false;
    this.input.reset();
    this.audio.setMusic('none');
    this.audio.sfx('death');
    this.ui.pulseHurt();
    this.ui.hideAreaBanner();
    this.ui.showDeath(true, hasLoot
      ? `You dropped ${lootLabel(goldLoss, orbTotal)}. A tombstone now holds it all where you fell.`
      : 'Your gear is safe. You wake beside the campfire.');
  }

  private updateDead(dt: number): void {
    this.world.update(this.time);
    this.fx.update(dt);
    if (this.respawnTimer > 0) this.respawnTimer = Math.max(0, this.respawnTimer - dt);
    if (this.respawnTimer <= 0 && !this.respawnQueued) {
      this.respawnQueued = true;
      this.ui.fadeThrough(() => this.respawnAtCamp(), 420, 220);
    }
  }

  private respawnAtCamp(): void {
    this.clearDrones();
    this.projectiles.clear(true);
    this.boss.resetDormant();
    this.fx.clear();
    const p = this.player;
    p.revive(SPAWN_X, SPAWN_Y);
    this.refreshPlayerStats(false);
    p.hp = p.maxHp;
    this.swiftTimer = 0;
    this.wellFedTimer = 0;
    this.useCooldown = 0;
    this.hitstopTimer = 0;
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.mode = 'playing';
    this.lastZone = 'sanctuary';
    this.camX = clamp(SPAWN_X + 0.9, Math.min(this.halfW, WORLD_W / 2), Math.max(WORLD_W - this.halfW, WORLD_W / 2));
    this.camY = SPAWN_Y + 2.0;
    this.snapCameraNext = true;
    this.ui.showDeath(false);
    this.setChromaState(this.state.flags.bloom);
    this.audio.setMusic(this.state.flags.bloom ? 'bloom' : 'explore');
    this.ui.showAreaBanner('THE AETHER PULLS YOU BACK', 'SANCTUARY', 'Your gear is safe. Rise, Wayfarer.');
    this.ui.toast('You wake at the campfire. Your gear is intact.', 'info', 2800);
    this.input.reset();
    this.saveGame(false);
  }

  // ---------- Overlays ----------

  openPause(): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    this.mode = 'paused';
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openPause();
    this.input.reset();
  }

  closePause(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.ui.closePause();
    this.audio.sfx('close');
    this.input.reset();
  }

  openHelp(): void {
    if (this.mode !== 'playing' && this.mode !== 'paused') return;
    this.helpReturnMode = this.mode;
    this.mode = 'help';
    this.audio.sfx('open');
    this.ui.openHelp();
    this.input.reset();
  }

  closeHelp(): void {
    if (this.mode !== 'help') return;
    this.ui.closeHelp();
    this.audio.sfx('close');
    if (this.helpReturnMode === 'paused') {
      this.mode = 'paused';
      this.ui.openPause();
    } else {
      this.mode = 'playing';
    }
    this.input.reset();
  }

  openWorkshop(tab: WorkshopTab = 'refine', item: 'sword' | 'pickaxe' = 'sword'): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    if (this.boss.isFightActive()) {
      this.audio.sfx('click');
      this.ui.toast('No time to forge — survive the Warden first!', 'danger', 2400);
      return;
    }
    this.workshopDirty = false;
    this.mode = 'workshop';
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openWorkshop(tab, item);
    this.input.reset();
  }

  closeWorkshop(): void {
    if (this.mode !== 'workshop') return;
    this.ui.closeWorkshop();
    this.mode = 'playing';
    this.audio.sfx('close');
    if (this.workshopDirty) {
      this.workshopDirty = false;
      this.saveGame(false);
    }
    this.input.reset();
  }

  questAction(): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    if (this.boss.isFightActive()) {
      this.ui.toast('No time to forge — survive the Warden first!', 'danger', 2200);
      return;
    }
    const s = this.state;
    const r = s.resources;
    const canForge = r.gears >= RECIPE.gears && r.wood >= RECIPE.wood && r.fallenStars >= RECIPE.fallenStars;
    if (!s.hasAwakening && !s.flags.wardenDefeated && canForge) this.openWorkshop('craft', 'sword');
    else this.openWorkshop('refine', 'sword');
  }

  handleUIAction(action: string): void {
    switch (action) {
      case 'resume':
        this.closePause();
        break;
      case 'save':
        this.audio.sfx('click');
        this.saveGame(true);
        if (this.mode === 'paused') this.ui.openPause('Progress saved just now. The wilds wait.');
        break;
      case 'help':
        this.openHelp();
        break;
      case 'title':
        this.returnToTitle();
        break;
      case 'reset':
        this.resetJourney();
        break;
      case 'close-help':
        this.closeHelp();
        break;
      case 'victory-continue':
        this.continueAfterVictory();
        break;
      default:
        break;
    }
  }

  // ---------- Workshop logic ----------

  private afterWorkshopChange(): void {
    this.refreshPlayerStats();
    this.workshopDirty = true;
  }

  refineItem(itemId: 'sword' | 'pickaxe'): WorkshopResult {
    const state = this.state;
    const item = itemId === 'sword' ? state.sword : state.pickaxe;
    const name = itemId === 'sword' ? 'Astral Greatsword' : 'Astral Pickaxe';
    const lvl = item.upgradeLevel;
    if (lvl >= 9) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'Already at peak refinement — +9 Awakened.' };
    }
    const step = REFINE_STEPS[lvl];
    const res = state.resources;
    if (res.stones < step.stones || res.gold < step.gold) {
      this.audio.sfx('upgradeFail');
      const lackStone = res.stones < step.stones;
      return { tone: 'fail', text: `Not enough ${lackStone ? 'Refinement Stones' : 'gold'} for a +${lvl + 1} attempt.` };
    }
    res.stones -= step.stones;
    res.gold -= step.gold;
    const success = step.rate >= 1 || Math.random() < step.rate;
    let result: WorkshopResult;
    if (success) {
      item.upgradeLevel = lvl + 1;
      const awakened = item.upgradeLevel >= 9;
      this.audio.sfx('upgradeSuccess');
      if (awakened) {
        this.audio.sfx('victory');
        this.audio.sfx('star');
        result = {
          tone: 'gold',
          text: `<b>AWAKENED!</b> ${name} reaches +9 and bursts into golden light. It gains +80% damage${itemId === 'sword' ? ' and a golden aura' : ', mines a 2×2 area, and doubles ore drops'}.`,
        };
      } else {
        const bonus = Math.round(UPGRADE_BONUS[item.upgradeLevel] * 100);
        result = { tone: 'success', text: `Refinement succeeded! ${name} is now <b>+${item.upgradeLevel}</b> (+${bonus}% stat bonus).` };
      }
    } else {
      item.upgradeLevel = 5;
      this.audio.sfx('upgradeFail');
      result = { tone: 'fail', text: `Refinement failed. The ${itemId === 'sword' ? 'blade' : 'pickaxe'} fractures — downgraded to <b>+5</b>. Refinement Stones and gold were spent.` };
    }
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    return result;
  }

  buyStone(): WorkshopResult {
    const res = this.state.resources;
    if (res.gold < STONE_PRICE) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough gold. A Refinement Stone costs ${STONE_PRICE} gold.` };
    }
    res.gold -= STONE_PRICE;
    res.stones += 1;
    this.audio.sfx('buy');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: `Bought 1 Refinement Stone for ${STONE_PRICE} gold.` };
  }

  applyOrb(orb: OrbType): WorkshopResult {
    const state = this.state;
    const info = ORB_INFO[orb];
    if (state.orbs[orb] <= 0) {
      this.audio.sfx('orbFail');
      return { tone: 'fail', text: `No ${info.name} left. More drop from forest creatures and the Warden.` };
    }
    const res: OrbResult = applyOrbToItem(state.sword, orb);
    if (!res.ok) {
      this.audio.sfx('orbFail');
      return { tone: 'fail', text: res.message };
    }
    state.orbs[orb] -= 1;
    this.audio.sfx('orb');
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: orb === 'exalted' ? 'gold' : 'success', text: res.message };
  }

  craftAwakening(): WorkshopResult {
    const state = this.state;
    const res = state.resources;
    if (state.flags.wardenDefeated) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'The Overgrown Warden has already fallen. The Awakening is no longer needed.' };
    }
    if (state.hasAwakening) {
      this.audio.sfx('click');
      return { tone: 'info', text: "You already carry the Warden's Awakening. Offer it at the eastern altar." };
    }
    const lack: string[] = [];
    if (res.gears < RECIPE.gears) lack.push(`${RECIPE.gears - res.gears} more Ancient Gear${RECIPE.gears - res.gears === 1 ? '' : 's'}`);
    if (res.wood < RECIPE.wood) lack.push(`${RECIPE.wood - res.wood} more Wood`);
    if (res.fallenStars < RECIPE.fallenStars) lack.push(`${RECIPE.fallenStars - res.fallenStars} more Fallen Star`);
    if (lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you still need ${lack.join(', ')}.` };
    }
    res.gears -= RECIPE.gears;
    res.wood -= RECIPE.wood;
    res.fallenStars -= RECIPE.fallenStars;
    state.hasAwakening = true;
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('star'); }, 180);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: "<b>Warden's Awakening forged!</b> Travel to the altar in the eastern arena and press E to summon the Overgrown Warden." };
  }

  craftPlanks(): WorkshopResult {
    const res = this.state.resources;
    if (res.wood < 4) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough wood. Felling a single tree yields plenty.' };
    }
    res.wood -= 4;
    res.planks += 8;
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: 'Crafted 8 Wooden Platforms. Right-click to place them.' };
  }

  craftCampfire(): WorkshopResult {
    const res = this.state.resources;
    if (res.wood < 3) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough wood. Felling a single tree yields plenty.' };
    }
    res.wood -= 3;
    res.campfires += 1;
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: 'Crafted a Campfire. Place it with right-click, then press E to rest.' };
  }

  // ---------- Saving ----------

  saveGame(showToast: boolean): void {
    if (!this.hasStarted && !this.hasSave) return;
    const state = this.state;
    if (this.hasStarted) {
      // While dead, keep the queued camp respawn written by handlePlayerDeath.
      if (!this.player.dead) {
        state.player = {
          x: Math.round(this.player.x * 100) / 100,
          y: Math.round(this.player.y * 100) / 100,
          hp: Math.max(1, Math.round(this.player.hp)),
        };
      }
      state.tileDiff = Array.from(this.world.diff.entries()) as [number, number][];
    }
    const ok = writeSave(state);
    if (ok) {
      this.hasSave = true;
      this.loadedSave = loadSave();
      this.ui.flashSaved();
      if (showToast) this.ui.toast('Progress saved.', 'good', 1800);
    } else if (showToast) {
      this.ui.toast('Could not save — browser storage is unavailable.', 'danger', 2600);
    }
  }
}
