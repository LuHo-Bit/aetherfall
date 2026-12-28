import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Tile, TILE_NAMES, TILE_HARDNESS, BG_TILES, WORLD_W, WORLD_H, PLAYER_MAX_Y,
  SPAWN_X, SPAWN_Y, RECIPE, ENGINE_RECIPE, FISHING_NPC_X,
  CROP_GROW_SECONDS, CROP_YIELD,
  HOTBAR_SIZE, POT_X, ALEMBIC_X, MEDIUM_X, tileKey, CAMP_SURFACE_ROW, CAVERN_TOP_ROW, CORE_TOP_ROW, ZENITH_ROWS, SOLID_TILES, HOME_X0,
  DESERT_ARENA_LEFT, DESERT_ARENA_RIGHT, DESERT_ARENA_GROUND_Y, DESERT_THRONE_X, BIOME_LAYOUT_FIXED,
  clamp, damp, rowTopY, rowCenterY, yToRow, formatNumber, isUnbreakableTile,
  type SaveData, type InvKey, type InvStack, type OrbCounts, type ItemKey, type ChestSave, type RelicId, type CropKind, type BaitKey,
} from './core/types';
import {
  BIOMES, biomeAtCol, biomeById, isZenithPosition, type BiomeId, type DepthBand, type EnemyVariantId, type HazardKind,
} from './world/biomes';
import {
  createDefaultSave, normalizeLoadedSave, computeSwordStats, computePickaxeStats, createWeapon, createDefaultPickaxe, ensurePickaxe,
  addMasteryXp, applyOrb as applyOrbToItem,
  masteryXpForLevels, masteryTotalXp, masteryAtXp, soulTransferCost, SOUL_TRANSFER_TAX,
  REFINE_STEPS, STONE_PRICE, ORB_INFO, ORB_WALLET, UPGRADE_BONUS, sumAffix,
  CORRUPTED_ORB_PRICE, CORRUPTED_DESTROY_CHANCE,
  type OrbResult,
} from './systems/items';
import { loadSave, writeSave, clearSave } from './systems/save';
import {
  createExploredMask, decodeExplored, encodeExplored, exploredBoundsInRect as maskExploredBoundsInRect,
  isMapCellRevealed, REVEAL_RADIUS, revealCircle as revealMaskCircle, type ExploredBounds,
} from './systems/exploration';
import { World, CAVE_BOSS_SPAWN, CAVE_SHAFT_COLS, DEEPSTONE_VAULT_CHEST, MUSHROOM_REGROW, type TreasureDef, type MushroomNode } from './world/world';
import {
  DEFAULT_MAP_SEED, parseSeedInput, randomSeed, VERDANT_INITIAL_SPAWNS, VERDANT_BLOOM_SPAWN_COLS,
} from './world/mapgen';
import { Background } from './world/background';
import { Effects } from './fx/effects';
import { AudioEngine } from './core/audio';
import { Input } from './core/input';
import { Player } from './entities/player';
import { Enemy, type EnemyKind, type EnemyContext } from './entities/enemies';
import { Arsenal, type ExtraTarget } from './entities/arsenal';
import { ProjectileSystem, type ProjectileHooks } from './entities/projectiles';
import { Boss, type BossHooks } from './entities/boss';
import { DesertKing, type KingHooks } from './entities/desertKing';
import { WorldEngine, type EngineHooks } from './entities/worldEngine';
import {
  createStarPickups, updateStarPickups, removeStarPickups, createSanctuaryProps, createSunThroneProp,
  createTombstone, createGatherNodes, createCropProp, updateGatherNodeVisuals, createWorkstations, CRAFTING_TABLE_X,
  createSkyGateProps, updateSkyGateVisuals, disposePropGroup,
  type StarPickup, type SunThroneProp, type GatherNode, type Workstations, type SkyGateProp,
} from './world/props';
import { getCrackTextures, makeTextSprite } from './world/textures';
import { UI, type VictoryData } from './ui/ui';
import type { WorkshopTab, WorkshopResult } from './ui/workshop';
import type { StorageNote } from './ui/storage';
import type { SwordStats, PickaxeStats, OrbType, WeaponId, WeaponClass, ClassMastery, PickaxeId, RefineTarget, ItemInstance } from './core/types';
import {
  ITEM_DEFS, ITEM_ORDER, STACK_MAX, CHEST_SLOTS, createChestSlots, findChest, chestAdd, chestTotals, chestUsed,
  bagCapacity as computeBagCapacity, invKeyName, isInvKey, isPickaxeKey, stackMaxFor,
} from './systems/storage';
import { PICKAXE_DEFS, PICKAXE_IDS, breakSeconds, isPickaxeId, pickaxeForHardness } from './systems/tools';
import {
  PACK_MAX, invAdd, invCanFit, invTransaction, packOverflow, packUsed, sortSlots, syncInventoryResources,
  takeFromSlot, isConsumableKey,
  type InvSlots, type SlotKind, type SlotRef,
} from './systems/inventory';
import {
  PROVISION_BY_ID, HOME_BY_ID, CONSUMABLE_META, type ConsumableKey, type HomeRecipeId,
} from './systems/provisions';
import { ACCESSORY_SLOTS, RELICS, RELIC_BY_ID, equippedRelics, hasRelic, isRelicKey, OUTER_RELICS } from './systems/relics';
import {
  FISH_DEFS, FISH_DIFFICULTY, FISH_PATTERNS, FISH_RARITY_COLOR, FISH_RARITY_LABEL, FISHING_POOL_LABEL, FISHING_QUESTS,
  baitDefFor, fishingQuestMet, formatWeight, isBigCatch, isFishKey, isRodKey, pickFish, poolForCell, rodDefFor, rollFishWeight,
  type FishId, type RodDef,
} from './systems/fishing';
import { CHEAT_UNLOCK_LINE, type CheatKey, type CheatQuick, type CheatState } from './ui/cheat';
import {
  WEAPON_DEFS, WEAPON_IDS, SKILL_TREES, WEAPON_CLASS_BY_ID, weaponDef, weaponClassOf, isWeaponId,
  allocateSkillNode, rankOf, isNodeUnlocked, trimSkillRanks, createDefaultClassMastery, createDefaultClassMasteries,
} from './systems/weapons';

export type GameMode = 'title' | 'playing' | 'workshop' | 'paused' | 'help' | 'victory' | 'dead' | 'transition' | 'inventory' | 'chest' | 'map' | 'cheat' | 'fishing';
type Zone = 'sanctuary' | 'wilds';

interface PromptInfo { key?: string; text: string; locked?: boolean; }
interface TileTipInfo { x: number; y: number; text: string; hard?: string; blocked?: boolean; }
interface BuffInfo { id: string; label: string; timeText: string; kind: 'warm' | 'food' | 'ward' | 'elixir'; }
// A planted farm crop in the game world (grows over time, then gives herbs when walked over).
interface PlantedCrop {
  kind: CropKind;
  col: number;
  row: number;
  t: number;
  x: number;
  y: number;
  baseY: number;
  phase: number;
  group: THREE.Group;
  glow: THREE.Sprite;
  head: THREE.Group;
}
const SEED_CROP: Partial<Record<InvKey, CropKind>> = { glowherbSeeds: 'glowherb', embercapSpores: 'embercap' };

// A cast line in the water: the bobber flies out, waits for a bite, then a short window hooks the fish.
interface FishCastState {
  col: number;
  row: number;
  x: number;
  y: number;
  fromX: number;
  // Where the cast starts: the rod tip when the line goes out.
  startX: number;
  startY: number;
  startZ: number;
  rod: RodDef;
  // Bait spent on this cast, if any.
  bait: BaitKey;
  wait: number;
  window: number;
  // Time left in the flight from the rod tip to the water.
  flight: number;
  // Next nibble timer and the dip left on the current nibble.
  nibbleT: number;
  nibble: number;
}
// The reel minigame: lift the gold zone to keep the fish inside it until the bar fills.
interface FishMiniState {
  fish: FishId;
  fishPos: number;
  fishTarget: number;
  retarget: number;
  retargetBase: number;
  zoneBottom: number;
  zoneSize: number;
  zoneSpeed: number;
  progress: number;
  speed: number;
  inZone: boolean;
  // Bait size bonus carried from the cast to the catch roll.
  sizeBoost: number;
  // Rare and legendary fish dash; legendary fish also tire after time in the zone.
  dashT: number;
  dashCooldown: number;
  inZoneTime: number;
  tiredT: number;
  tiredCooldown: number;
  reelTick: number;
}

const KAELEN_X = HOME_X0 + 18.0;
const ELARA_X = HOME_X0 + 21.75;
const AUTOSAVE_INTERVAL = 30;
const GATHER_RESPAWN = 42;
// Cut cave vines grow back: one tile every few seconds, only on ceilings near the player.
const VINE_GROW_TICK = 2.2;
const VINE_GROW_RANGE = 64;
const STEW_HP_BONUS = 30;
const AEGIS_DURATION = 120;
const AEGIS_RECHARGE = 30;
const STEW_DURATION = 120;
const SOUP_DURATION = 60;
const SKEWER_HP_BONUS = 20;
const SKEWER_DURATION = 90;
const CHOWDER_DURATION = 120;
// How long the bobber flies from the rod tip to the water, and the hook window on a bite.
const FISH_CAST_FLIGHT = 0.26;
const HOOK_WINDOW = 1.6;
const HOOK_WINDOW_CHOWDER = 2.0;
const NIBBLE_DIP_TIME = 0.26;
const FISH_LINE_POINTS = 18;
const TESLA_DURATION = 60;
const WILD_KINDS: EnemyKind[] = ['mossling', 'bloomling', 'thornspitter', 'wisp', 'brambleback'];
const UNDEAD_KINDS: EnemyKind[] = ['zombie', 'skeleton'];
// Day/night cycle: 15 minutes of day and 10 minutes of night (25 minutes in total).
// dayClock 0 is dawn; NIGHT_START (0.6 of the cycle) is sunset.
const DAY_LENGTH = 1500;
const NIGHT_START = 0.6;
// The open surface is darker and safer by day: at night two extra rolls join the spawn table.
const NIGHT_EXTRA_SPAWNS = 120;
const WILD_RESPAWN_TICK = 3.2;
const NIGHT_RESPAWN_TICK = 1.6;
// Sunlight burns surface undead slowly, so they die a few seconds after dawn.
const SUN_BURN_DPS = 18;
const SUN_BURN_FX_TICK = 0.22;
// No creature spawns within this many tiles of the sanctuary camp, so home stays safe.
const SANCTUARY_SAFE_RADIUS = 72;
// Cave undead: how many may stalk the player below ground, and how far away they appear.
const CAVE_UNDEAD_TARGET = 5;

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
  readonly king: DesertKing;
  readonly engine: WorldEngine;
  readonly enemies: Enemy[] = [];
  readonly ui: UI;

  // State
  state: SaveData = createDefaultSave();
  mode: GameMode = 'title';
  // Cheat menu state (Sturfmode). Only `unlocked` is persisted, in localStorage.
  cheats: CheatState = { unlocked: false, god: false, fly: false, noclip: false, flySpeed: 11, freeCraft: false, oneHit: false, alwaysRefine: false };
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
  private camY = SPAWN_Y + 2;
  currentCamX = SPAWN_X;
  currentCamY = SPAWN_Y + 2;
  private snapCameraNext = false;
  private shakeAmount = 0;

  // Runtime
  private hitstopTimer = 0;
  private useCooldown = 0;
  // Hold-to-mine state: the block under the cursor, how far the break has gone, and the crack sprite.
  private mining: { col: number; row: number; progress: number; total: number; shroom?: boolean } | null = null;
  private mineCrack: THREE.Sprite | null = null;
  private swiftTimer = 0;
  private wellFedTimer = 0;
  private stewTimer = 0;
  private skewerTimer = 0;
  private anglerTimer = 0;
  private teslaTimer = 0;
  private aegisTimer = 0;
  private aegisCooldown = 0;
  private bagFullWarnAt = 0;
  private warmthActive = false;
  private autosaveTimer = 0;
  private wildRespawnTimer = 3;
  private vineGrowTimer = 2;
  private vineCursor = 0;
  private gatherNodes: GatherNode[] = [];
  private crops: PlantedCrop[] = [];
  private fishPhase: 'idle' | 'wait' | 'bite' | 'game' = 'idle';
  private fishCast: FishCastState | null = null;
  private fishMini: FishMiniState | null = null;
  private fishBobber: THREE.Mesh | null = null;
  private fishShadow: THREE.Mesh | null = null;
  private fishLine: THREE.Line | null = null;
  private fishLinePositions = new Float32Array(FISH_LINE_POINTS * 3);
  private tipVec = new THREE.Vector3();
  private workstations: Workstations;
  private storageDirty = false;
  private storageChestKey = -1;
  // Stack held by the inventory cursor (Terraria-style click-to-carry). Never saved; returned on close.
  cursor: InvStack | null = null;
  cursorOrigin: SlotRef | null = null;
  private respawnTimer = 0;
  private respawnQueued = false;
  private pendingVictory = false;
  private victoryTimer = 0;
  private victoryBoss: 'warden' | 'king' | 'engine' = 'warden';
  private helpReturnMode: GameMode = 'playing';
  private workshopDirty = false;
  // The pickaxe Q swaps back to when the sword is held.
  private lastPickaxeKey: PickaxeId = 'copperPickaxe';
  private chromaOn = false;
  private lastZone: Zone = 'sanctuary';
  // Fog of war: runtime explored bitmask, saved as a base64 string in state.explored.
  private exploredMask: Uint8Array = createExploredMask();
  private explorationVersion = 0;
  private lastRevealCol = -1;
  private lastRevealRow = -1;

  // Bumped on every new reveal so the map renderer can reuse its fog-masked terrain image.
  get exploredVersion(): number { return this.explorationVersion; }
  // Area tracking (band x biome), area banners, Sky Gate props and surface hazards.
  private areaBiome: BiomeId = 'verdant';
  private areaBand: DepthBand = 'surface';
  private bannerKey = '';
  private bannerPending = '';
  private bannerTime = 0;
  private skyGateProps: SkyGateProp[] = [];
  private hazardKind: HazardKind | null = null;
  private hazardCooldown = 12;
  private hazardTimeLeft = 0;
  private hazardWindDir = 1;
  private hazardDamageTimer = 0;
  private hazardFxTimer = 0;
  private gravityWell: { x: number; y: number } | null = null;
  private titleHintTimer = 0;
  private tombstone: { group: THREE.Group; x: number; y: number; gold: number; orbs: OrbCounts } | null = null;
  private throneProp: SunThroneProp;
  private elaraOrbs: THREE.Mesh[];
  private enemyCtx: EnemyContext;
  private bossHooks: BossHooks;
  private kingHooks: KingHooks;
  private engineHooks: EngineHooks;
  private projectileHooks: ProjectileHooks;
  private lastFrame = 0;
  // Lights dim at night on the open surface.
  private ambientLight!: THREE.AmbientLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  // Day/night clock: 0 = dawn (06:00), NIGHT_START = sunset.
  private dayClock = 0.2;
  private nightAmount = 0;
  private wasNight = false;
  private caveSpawnTimer = 2;
  private burnFxTimer = 0;
  private arsenal: Arsenal;
  // Runtime mana for Magic weapons (refills at the start of every journey).
  private mana = 100;
  // Shadow Dance keystone: the next attack before this time is a guaranteed critical.
  private shadowUntil = -1;
  private wasDashing = false;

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
    try { this.cheats.unlocked = localStorage.getItem('aetherfall-cheat-unlocked') === '1'; } catch { /* storage can be blocked */ }

    // Lights (stylised diorama lighting; they dim at night)
    this.ambientLight = new THREE.AmbientLight('#8fa9c9', 0.42);
    this.scene.add(this.ambientLight);
    this.hemiLight = new THREE.HemisphereLight('#cfeaff', '#2b2447', 1.05);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight('#fff1d6', 1.35);
    this.sunLight.position.set(36, 60, 42);
    this.scene.add(this.sunLight);
    const campLight = new THREE.PointLight('#ffab5a', 34, 15, 2);
    campLight.position.set(HOME_X0 + 14.5, SPAWN_Y + 1.4, 3.4);
    this.scene.add(campLight);
    const sanctuaryLight = new THREE.PointLight('#68dcff', 16, 14, 2);
    sanctuaryLight.position.set(HOME_X0 + 12.2, SPAWN_Y + 3.4, 4);
    this.scene.add(sanctuaryLight);

    // Core systems
    this.audio = new AudioEngine();
    this.input = new Input(this.canvas);
    this.fx = new Effects(this.scene);
    this.background = new Background(this.scene);
    const loadedBloom = !!loaded && (loaded.flags.bloom || loaded.flags.wardenDefeated);
    const loadedGlass = !!loaded && !!loaded.flags.glassification;
    this.world = new World(this.scene, loaded?.seed ?? DEFAULT_MAP_SEED, loaded?.tileDiff ?? [], loadedBloom, loadedGlass, !!loaded?.flags.shattering,
      !!loaded && loaded.biomeLayout === BIOME_LAYOUT_FIXED);
    this.background.setBiome(loaded?.flags.shattering ? 'shattering' : loadedBloom ? 'verdantBloom' : 'verdant', 0, true);
    this.background.setMood(loadedBloom);
    this.player = new Player(this.scene, this.audio, this.fx);
    this.player.bindWorld(this.world);
    this.projectiles = new ProjectileSystem(this.scene);
    this.arsenal = new Arsenal(this.scene);
    this.boss = new Boss(this.scene, this.audio, this.fx, this.projectiles);
    if (loaded?.flags.wardenDefeated) this.boss.setDefeated();
    this.king = new DesertKing(this.scene, this.audio, this.fx, this.projectiles);
    if (loaded?.flags.desertKingDefeated) this.king.setDefeated();
    this.engine = new WorldEngine(this.scene, this.audio, this.fx, this.projectiles);
    if (loaded?.flags.worldEngineDefeated) this.engine.setDefeated();

    const sanctuary = createSanctuaryProps(this.scene);
    this.elaraOrbs = sanctuary.elaraOrbs;
    this.throneProp = createSunThroneProp(this.scene, loadedGlass);
    this.gatherNodes = createGatherNodes(this.scene, this.world);
    this.skyGateProps = createSkyGateProps(this.scene, this.world);
    this.workstations = createWorkstations(this.scene);

    // Fishing bobber: sits on the water surface while a line is cast.
    const bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ff6a4a' }),
    );
    bobber.visible = false;
    this.scene.add(bobber);
    this.fishBobber = bobber;

    // Fish shadow under the bobber: a dark oval that circles the bait while the fish decides.
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 20),
      new THREE.MeshBasicMaterial({ color: '#061820', transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }),
    );
    shadow.scale.set(1.5, 0.5, 1);
    shadow.position.z = 1.02;
    shadow.visible = false;
    shadow.renderOrder = 1;
    this.scene.add(shadow);
    this.fishShadow = shadow;

    // Fishing line: a thin curve from the rod tip to the bobber.
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.fishLinePositions, 3));
    const line = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: '#e6fbff', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
    );
    line.frustumCulled = false;
    line.visible = false;
    this.scene.add(line);
    this.fishLine = line;

    // Aegis Flask shield hook: absorbs one hit, then recharges.
    this.player.hitAbsorber = () => this.tryAegisAbsorb();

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
      onEnemyKilled: (kind, x, y, crit, variant) => this.onEnemyKilled(kind, x, y, crit, variant),
      spawnProjectile: (kind, x, y, vx, vy) => this.projectiles.spawn(kind, x, y, vx, vy),
      glassified: loadedGlass,
    };

    this.bossHooks = {
      onIntroStart: () => this.onBossIntro(),
      onPhaseChange: (phase) => this.onBossPhase(phase),
      onDefeated: () => this.onBossDefeated(),
      spawnDrones: (x, y, count) => this.spawnDrones(x, y, count),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
    };

    this.kingHooks = {
      onIntroStart: () => this.onKingIntro(),
      onPhaseChange: (phase) => this.onKingPhase(phase),
      onDefeated: () => this.onKingDefeated(),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
    };

    this.engineHooks = {
      onIntroStart: () => this.onEngineIntro(),
      onPhaseChange: (phase) => this.onEnginePhase(phase),
      onDefeated: () => this.onEngineDefeated(),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
    };

    this.projectileHooks = {
      onPlayerHit: (res) => { if (res === 'hit' || res === 'dead') this.addShake(0.24); },
      onDespairExplode: () => this.addShake(0.32),
      shake: (amount) => this.addShake(amount),
      hitstop: (sec) => this.addHitstop(sec),
      glassWard: () => hasRelic(equippedRelics(this.state.accessories), 'prismaticCrown'),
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
    const status = save.flags.worldEngineDefeated ? 'The World Engine is silent'
      : save.flags.glassification ? 'The Glassification shines'
      : save.flags.desertKingDefeated ? 'Desert King felled'
        : save.flags.bloom ? 'The Bloom has begun'
          : save.flags.wardenDefeated ? 'Warden felled' : 'Warden slumbers';
    return {
      label: `Seed ${save.seed} · Melee Lv ${save.mastery.level} · Sword +${save.sword.upgradeLevel} · ${formatNumber(save.resources.gold)} gold · ${status}`,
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
    if (x < HOME_X0 + 29.5) return 'sanctuary';
    return 'wilds';
  }

  getRegionLabel(): string {
    const p = this.player;
    const band = this.areaBand;
    if (band === 'zenith') return 'The Zenith';
    if (band === 'core') return 'The Core';
    const b = biomeById(this.areaBiome);
    if (band === 'caverns') return b.cavernName;
    if (band === 'underground') {
      if (this.areaBiome === 'verdant' && p.x > HOME_X0 + 29.5 && p.x < HOME_X0 + 69.5) {
        return this.state.flags.bloom ? 'Glimmering Caverns' : 'Valley Caverns';
      }
      if (this.areaBiome === 'verdant') return this.state.flags.bloom ? 'Glimmering Wilds Caverns' : 'Verdant Wilds Caverns';
      return b.undergroundName;
    }
    // Surface band.
    if (this.areaBiome === 'verdant') {
      const z = this.zoneFor(p.x);
      if (z === 'wilds') return this.state.flags.bloom ? 'Blooming Wilds' : 'Verdant Wilds';
      return 'Sanctuary';
    }
    if (this.areaBiome === 'desert') {
      const glass = this.state.flags.glassification;
      if (p.x > DESERT_ARENA_LEFT && p.x < DESERT_ARENA_RIGHT) return glass ? 'The Glass Court' : 'The Sunken Court';
      return glass ? 'The Glass Dunes' : b.name;
    }
    return b.name;
  }

  getDayInfo(): { label: string; night: boolean } {
    // The day part runs 06:00 to 18:00, the night part 18:00 to 06:00.
    const night = this.isNightTime();
    const hours = night
      ? 18 + ((this.dayClock - NIGHT_START) / (1 - NIGHT_START)) * 12
      : 6 + (this.dayClock / NIGHT_START) * 12;
    const totalMin = Math.floor((hours % 24) * 60);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    return {
      label: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      night,
    };
  }

  isNightTime(): boolean {
    return this.dayClock >= NIGHT_START;
  }

  // Depth band and biome of a world position. The Zenith starts above the low-gravity line,
  // rows at CORE_TOP_ROW and below are the Core, rows at CAVERN_TOP_ROW the Caverns, rows below the local surface row + 4 the
  // Underground, and everything else is the Surface.
  private computeArea(x: number, y: number): { biome: BiomeId; band: DepthBand } {
    const col = clamp(Math.floor(x), 0, WORLD_W - 1);
    const biome = biomeAtCol(col).id;
    const row = yToRow(clamp(y, 0, WORLD_H - 0.01));
    const surfRow = this.world.surfaceRows[col] ?? CAMP_SURFACE_ROW;
    let band: DepthBand;
    if (isZenithPosition(x, y)) band = 'zenith';
    else if (row >= CORE_TOP_ROW) band = 'core';
    else if (row >= CAVERN_TOP_ROW) band = 'caverns';
    else if (row > surfRow + 4) band = 'underground';
    else band = 'surface';
    return { biome, band };
  }

  // Verdant's surface keeps its old zone banners; every other area has its own key.
  private areaBannerKey(band: DepthBand, biome: BiomeId, x: number): string {
    if (band === 'surface' && biome === 'verdant') return `zone:${this.zoneFor(x)}`;
    if (band === 'surface' && biome === 'desert' && x > DESERT_ARENA_LEFT && x < DESERT_ARENA_RIGHT) return 'zone:desertCourt';
    return `${band}:${biome}`;
  }

  private applyAreaEnvironment(): void {
    const bloom = this.state.flags.bloom;
    const shattered = this.state.flags.shattering;
    if (this.areaBand === 'zenith') {
      this.background.setBiome(shattered ? 'shattering' : 'zenith', 0);
      this.background.setMood(false);
      return;
    }
    // The Shattering owns the open sky: the surface keeps the cosmic nebula in every biome.
    if (shattered && this.areaBand === 'surface') {
      this.background.setBiome('shattering', 0);
      this.background.setMood(false);
      return;
    }
    if (this.areaBand === 'core') {
      this.background.setBiome('core', 1);
      this.background.setMood(false);
      return;
    }
    const depth = this.areaBand === 'surface' ? 0 : this.areaBand === 'underground' ? 0.4 : 0.8;
    if (this.areaBiome === 'verdant') {
      this.background.setBiome(bloom ? 'verdantBloom' : 'verdant', depth);
      this.background.setMood(bloom);
    } else if (this.areaBiome === 'desert' && this.state.flags.glassification) {
      this.background.setBiome('desertGlass', depth);
      this.background.setMood(false);
    } else {
      this.background.setBiome(this.areaBiome, depth);
      this.background.setMood(false);
    }
  }

  private showAreaBannerForArea(band: DepthBand, biome: BiomeId): void {
    const b = biomeById(biome);
    if (band === 'zenith') {
      this.ui.showAreaBanner('THE ZENITH', 'ABOVE THE CLOUDS', `Floating islands over ${b.name} — low gravity; the Descent Rune returns you to the surface`);
    } else if (band === 'core') {
      this.ui.showAreaBanner('THE CORE', 'HEART OF THE WORLD', 'Ignis Ore, magma pools and Demon Brick halls guard the deepest vaults');
    } else if (band === 'caverns') {
      this.ui.showAreaBanner(b.cavernKicker, b.cavernName.toUpperCase(), 'Abyssal Ore and underground lakes fill the deep caverns — lost vaults hold treasure');
    } else if (band === 'underground') {
      this.ui.showAreaBanner(`${b.name.toUpperCase()} UNDERGROUND`, b.undergroundName.toUpperCase(), b.undergroundSub);
    } else if (biome === 'desert' && this.state.flags.glassification) {
      this.ui.showAreaBanner('SCORCHED SANDS', 'THE GLASSIFICATION', 'The dunes shine as living glass — Prismatic Shards rise where the Desert King fell');
    } else {
      this.ui.showAreaBanner(b.banner.kicker, b.banner.title, b.banner.sub);
    }
  }

  private showDesertCourtBanner(): void {
    if (this.state.flags.glassification) {
      this.ui.showAreaBanner('THE SUNKEN COURT', 'THE GLASS COURT', 'Living glass covers the court where the Desert King fell');
    } else if (this.state.flags.desertKingDefeated) {
      this.ui.showAreaBanner('THE SUNKEN COURT', 'THE SILENT THRONE', 'The Desert King is gone. The throne waits for what comes next');
    } else if (!this.throneSealReason()) {
      this.ui.showAreaBanner('THE SUNKEN COURT', 'THE DESERT KING WAKES', 'Press E at the Sun Throne to wake the Desert King');
    } else {
      this.ui.showAreaBanner('THE SUNKEN COURT', 'THE SEALED THRONE', 'The Sun Throne sleeps. The Bloom and the four outer-biome relics wake it');
    }
  }

  // Tracks the area every frame (for the region label and background palette) and debounces banner
  // changes so a jump or a short fall does not flash a new area title.
  private updateArea(dt: number, force = false): void {
    const p = this.player;
    const area = this.computeArea(p.x, p.y);
    this.areaBiome = area.biome;
    this.areaBand = area.band;
    const key = this.areaBannerKey(area.band, area.biome, p.x);
    const court = key === 'zone:desertCourt';
    const zoneKey = key.startsWith('zone:') && !court ? this.zoneFor(p.x) : null;
    if (zoneKey) this.lastZone = zoneKey;
    if (key === this.bannerKey) {
      this.bannerPending = '';
      this.bannerTime = 0;
      return;
    }
    const canBanner = !this.pendingVictory && !this.bossFightActive && !p.dead && this.mode === 'playing';
    if (!force) {
      if (!canBanner) return;
      if (this.bannerPending !== key) {
        this.bannerPending = key;
        this.bannerTime = 0;
      }
      this.bannerTime += dt;
      if (this.bannerTime < 0.35) return;
    }
    this.bannerKey = key;
    this.bannerPending = '';
    this.bannerTime = 0;
    this.applyAreaEnvironment();
    if (canBanner || force) {
      if (court) this.showDesertCourtBanner();
      else if (zoneKey) this.showZoneBanner(this.lastZone);
      else this.showAreaBannerForArea(area.band, area.biome);
    }
  }

  // True while either three-phase boss fight runs: the summoned Warden or the Desert King.
  get bossFightActive(): boolean {
    return this.boss.isFightActive() || this.king.isFightActive() || this.engine.isFightActive();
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
    updateGatherNodeVisuals(this.gatherNodes, this.time);
    this.world.update(this.time);
    this.fx.update(dt);
  }

  // Starts a new journey. The title seed box can hold a number or any word; an empty box picks a random seed.
  newGame(seedInput?: string): void {
    this.audio.unlock();
    this.audio.sfx('click');
    if (this.ui.isFading || this.mode !== 'title') return;
    const raw = seedInput ?? this.ui.getSeedInputValue();
    const seed = parseSeedInput(raw) ?? randomSeed();
    this.ui.setSeedInputValue('');
    this.ui.fadeThrough(() => {
      this.state = createDefaultSave(seed);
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
    // Likewise, a save taken on the Desert King's victory screen still owes the Glassification.
    if (state.flags.desertKingDefeated && !state.flags.glassification) state.flags.glassification = true;
    this.hasStarted = true;
    this.clearRuntime();
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.deaths = 0;
    this.swiftTimer = 0;
    this.wellFedTimer = 0;
    this.stewTimer = 0;
    this.skewerTimer = 0;
    this.anglerTimer = 0;
    this.teslaTimer = 0;
    this.aegisTimer = 0;
    this.aegisCooldown = 0;
    this.storageDirty = false;
    this.storageChestKey = -1;
    this.warmthActive = false;
    this.useCooldown = 0;
    this.stopMining();
    this.respawnTimer = 0;
    this.respawnQueued = false;
    this.autosaveTimer = 0;
    this.wildRespawnTimer = 3;
    this.dayClock = 0.2;
    this.nightAmount = 0;
    this.wasNight = false;
    this.caveSpawnTimer = 2;
    this.burnFxTimer = 0;
    this.vineGrowTimer = 2;
    this.vineCursor = 0;
    this.resetHazards();
    this.hitstopTimer = 0;
    this.shakeAmount = 0;
    this.helpReturnMode = 'playing';
    this.workshopDirty = false;

    this.ensureInventory();
    this.lastPickaxeKey = this.hotbarPickaxe() ?? 'copperPickaxe';
    state.collectedStars = Array.isArray(state.collectedStars) ? state.collectedStars : [];
    this.initExploration();

    this.world.reset(state.seed, state.tileDiff, state.flags.bloom, state.flags.glassification, state.flags.shattering,
      state.biomeLayout === BIOME_LAYOUT_FIXED);
    this.player.bindWorld(this.world);
    this.rebuildWorldProps();
    this.enemyCtx.glassified = state.flags.glassification;
    this.updateDayNight(0);
    this.background.setMood(state.flags.bloom);
    this.syncChests();
    // Chest sync can drop stale stores; re-check so the player always keeps at least one pickaxe.
    ensurePickaxe(state.hotbar, state.pack, computeBagCapacity(state.bag), state.chests);
    for (const n of this.gatherNodes) {
      n.active = true;
      n.respawn = 0;
      n.group.visible = true;
    }
    this.rebuildStars();
    this.spawnInitialEnemies();
    if (state.flags.wardenDefeated) this.boss.setDefeated(); else this.boss.resetDormant();
    if (state.flags.desertKingDefeated) this.king.setDefeated(); else this.king.resetDormant();
    if (state.flags.worldEngineDefeated) this.engine.setDefeated(); else this.engine.resetDormant();
    this.applyThroneVisual();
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
      const py = clamp(state.player.y, 2, PLAYER_MAX_Y);
      this.player.reset(px, py, Math.max(1, state.player.hp));
    }
    this.revealAtPlayer(true);
    this.refreshPlayerStats(false);
    if (isNew) this.player.hp = this.player.maxHp;
    this.mana = this.weaponStats().manaMax;
    this.shadowUntil = -1;
    this.wasDashing = false;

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
    this.ui.closeStorage();
    this.ui.clearToasts();
    this.ui.hideAreaBanner();
    this.ui.showDeath(false);
    this.ui.enterGameplay();
    this.ui.setSoundState(this.audio.muted);
    this.setChromaState(state.flags.bloom);
    this.audio.setMusic(state.flags.bloom ? 'bloom' : 'explore');
    this.input.reset();

    window.clearTimeout(this.titleHintTimer);
    // Set the area, background palette and the first banner for wherever the save resumes.
    this.bannerKey = '';
    this.updateArea(0, true);
    if (isNew) {
      this.ui.showAreaBanner('VERDANT EXPANSE', 'TWILIGHT OF THE SLUMBER', 'Where ancient machinery sleeps beneath the roots');
      this.titleHintTimer = window.setTimeout(() => {
        if (this.mode === 'playing' && this.hasStarted) {
          this.ui.toast(`World seed ${state.seed}. Kaelen and Elara wait in the sanctuary — press E at them to interact.`, 'info', 4400);
        }
      }, 1500);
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
    this.ui.closeStorage();
    this.ui.hideAreaBanner();
    this.ui.showDeath(false);
    this.clearRuntime();
    this.fx.clear();
    this.world.reset(this.state.seed, this.state.tileDiff, this.state.flags.bloom, this.state.flags.glassification, this.state.flags.shattering,
      this.state.biomeLayout === BIOME_LAYOUT_FIXED);
    this.player.bindWorld(this.world);
    this.rebuildWorldProps();
    this.enemyCtx.glassified = this.state.flags.glassification;
    this.areaBiome = 'verdant';
    this.areaBand = 'surface';
    this.bannerKey = '';
    this.background.setBiome(this.state.flags.bloom ? 'verdantBloom' : 'verdant', 0, true);
    this.background.setMood(this.state.flags.bloom);
    if (this.state.flags.wardenDefeated) this.boss.setDefeated(); else this.boss.resetDormant();
    if (this.state.flags.desertKingDefeated) this.king.setDefeated(); else this.king.resetDormant();
    if (this.state.flags.worldEngineDefeated) this.engine.setDefeated(); else this.engine.resetDormant();
    this.applyThroneVisual();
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
    const ok = window.confirm('Reset your journey? All progress, gear, and the current world will be erased. A fresh random seed will grow a new world.');
    if (!ok) return;
    clearSave();
    this.loadedSave = null;
    this.hasSave = false;
    this.ui.closePause();
    this.ui.closeHelp();
    this.mode = 'transition';
    this.audio.sfx('click');
    this.ui.fadeThrough(() => {
      this.state = createDefaultSave(randomSeed());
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
        if (inp.wasPressed('Enter') || inp.wasPressed('NumpadEnter')) { this.ui.openChat(); break; }
        if (inp.wasPressed('Escape')) { this.openPause(); break; }
        if (inp.wasPressed('KeyI') || inp.wasPressed('Tab')) { this.openInventory(); break; }
        if (inp.wasPressed('KeyN')) { this.openMap(); break; }
        if (inp.wasPressed('KeyM')) { this.toggleSound(); break; }
        break;
      case 'cheat':
        if (inp.wasPressed('Escape')) this.closeCheat();
        break;
      case 'fishing':
        if (inp.wasPressed('Escape')) this.finishFishingMini(false, true);
        break;
      case 'workshop':
        if (inp.wasPressed('Escape')) this.closeWorkshop();
        break;
      case 'inventory':
      case 'chest':
        if (
          inp.wasPressed('Escape') || inp.wasPressed('KeyI') || inp.wasPressed('Tab')
          || (this.mode === 'chest' && inp.wasPressed('KeyE'))
        ) this.closeStorage();
        break;
      case 'map':
        if (inp.wasPressed('Escape') || inp.wasPressed('KeyN')) this.closeMap();
        else if (inp.wasPressed('KeyM')) this.toggleSound();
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

    // Opening any other screen while a cast or the reel game is open puts the rod away.
    if (this.mode !== 'playing' && this.mode !== 'fishing' && (this.fishPhase !== 'idle' || this.fishMini)) {
      this.cancelFishing(true);
    }

    switch (this.mode) {
      case 'title':
        this.updateTitle(dt);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'fishing':
        this.updateFishingMini(dt);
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
      // The title screen looks at the sanctuary camp; no boss waits in the world until it is summoned.
      const tx = SPAWN_X + 2.0 + Math.sin(this.titleTime * 0.06) * 1.8;
      const ty = SPAWN_Y + 4.2 + Math.sin(this.titleTime * 0.1) * 0.3;
      this.camX = tx;
      this.camY = ty;
      this.currentCamX = tx;
      this.currentCamY = ty;
      this.camera.position.set(tx, ty, 40);
      this.background.update(tx, ty, this.titleTime, dt);
      this.world.updateVisibility(tx, this.halfW);
      this.shakeAmount = 0;
      return;
    }

    this.setCameraView(15.2);
    const p = this.player;
    const kingFightOn = this.king.isFightActive();
    // Look ahead toward an active boss, but cap the shift at 45% of the half view: a boss far across
    // the arena still nudges the view, but never pushes the hero to the edge or off the screen.
    const bossBiasCap = Math.max(1.0, this.halfW * 0.45);
    const bossBias = clamp((this.boss.isFightActive() ? (this.boss.x - p.x) * 0.13 : 0)
      + (kingFightOn ? (this.king.x - p.x) * 0.13 : 0), -bossBiasCap, bossBiasCap);
    const lookX = p.x + p.facing * 0.85 + bossBias;
    let targetX: number;
    if (this.halfW * 2 >= WORLD_W) targetX = WORLD_W / 2;
    else targetX = clamp(lookX, this.halfW, WORLD_W - this.halfW);
    // The Sunken Court camera keeps its floor, the King and all platform rows in view;
    // the summoned Warden follows the player, so every other place uses the normal follow camera.
    // It holds while the hero is in the court's vertical zone: just below the arena floor (dug down
    // hands over to the normal camera) up to the sky above the arena (the Zenith islands use the
    // normal camera). A jump off the top platform rises past the low-gravity line, so the sky cut
    // sits above it; otherwise the camera would jump with every top-platform hop.
    const inCourt = p.x > DESERT_ARENA_LEFT && p.x < DESERT_ARENA_RIGHT
      && p.y >= DESERT_ARENA_GROUND_Y - 1.5
      && p.y <= DESERT_ARENA_GROUND_Y + 18;
    const fightOn = this.boss.isFightActive() || kingFightOn;
    let targetY = p.y + 2.0;
    if (inCourt) {
      targetY = Math.max(DESERT_ARENA_GROUND_Y + 4.7, Math.min(p.y + (kingFightOn ? 3.0 : 2.5), DESERT_ARENA_GROUND_Y + 5.3));
      // A jump off the top platform rises above the court frame: lift the camera just enough to keep
      // the hero's head well below the top edge (2 tiles of lead, since the damped camera trails a
      // fast rise), then let it settle back to the court framing.
      targetY = Math.max(targetY, p.y + 3.45 - this.halfH);
    }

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
    this.world.updateVisibility(this.camX, this.halfW);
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
    updateSkyGateVisuals(this.skyGateProps, this.time);
    this.throneProp.glowMat.opacity = 0.36 + 0.12 * Math.sin(this.time * 2.6);
    this.throneProp.label.visible = !this.bossFightActive;
    for (let i = 0; i < this.elaraOrbs.length; i++) {
      const orb = this.elaraOrbs[i];
      const ph = orb.userData.phase as number;
      orb.position.set(ELARA_X + Math.cos(this.time * 1.05 + ph) * 0.72, SPAWN_Y + 1.9 + Math.sin(this.time * 1.6 + ph) * 0.2, 0.94);
      orb.rotation.y += dt * 2.2;
      orb.rotation.x += dt * 0.9;
    }
    // Workstation ambience: steam drifting off the cooking pot and pulsing glows.
    const ws = this.workstations;
    if (ws) {
      for (let i = 0; i < ws.potSteam.length; i++) {
        const steam = ws.potSteam[i];
        const ph = (this.time * 0.42 + i / ws.potSteam.length) % 1;
        steam.position.y = 1.02 + ph * 0.9;
        steam.position.x = Math.sin(this.time * 1.3 + i * 2.1) * 0.12;
        (steam.material as THREE.SpriteMaterial).opacity = 0.34 * Math.sin(ph * Math.PI);
      }
      ws.potGlow.opacity = 0.3 + 0.08 * Math.sin(this.time * 4.2);
      ws.alembicGlow.opacity = 0.3 + 0.1 * Math.sin(this.time * 2.6 + 1);
    }
  }

  private applyThroneVisual(): void {
    const glass = this.state.flags.glassification;
    const t = this.throneProp;
    // The Sunken Court moves with Scorched Sands, so keep the throne on its current arena spot.
    t.group.position.set(DESERT_THRONE_X, DESERT_ARENA_GROUND_Y, 0);
    t.crownMat.color.set(glass ? '#9ff4ff' : '#ffd36b');
    t.crownMat.emissive.set(glass ? '#4fd8f2' : '#ff9a2a');
    t.glowMat.color.set(glass ? '#8fefff' : '#ffb347');
    const oldLabel = t.label;
    const label = makeTextSprite('THE SUN THRONE', glass ? 'THE GLASS COURT RESTS' : 'WAKE THE DESERT KING', glass ? '#9ff4ff' : '#ffd36b', 0.32);
    label.position.copy(oldLabel.position);
    t.group.remove(oldLabel);
    t.group.add(label);
    t.label = label;
  }

  // The Sun Throne wakes only after the Bloom has begun and the four outer-biome relics are forged.
  private throneSealReason(): string | null {
    if (!this.state.flags.bloom) return 'Sun Throne — sealed; witness the Bloom first';
    if (!OUTER_RELICS.every((relic) => hasRelic(this.state.relics, relic.id))) {
      return `Sun Throne — sealed; forge all ${OUTER_RELICS.length} outer-biome relics first`;
    }
    return null;
  }

  private atSunThrone(): boolean {
    const p = this.player;
    return Math.abs(p.x - DESERT_THRONE_X) < 2.6 && Math.abs(p.y - DESERT_ARENA_GROUND_Y) < 4.0;
  }

  // ---------- Stars, enemies, tombstone ----------

  private rebuildStars(): void {
    removeStarPickups(this.scene, this.starPickups);
    this.starPickups = createStarPickups(this.scene, this.world, this.state.collectedStars);
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number, variant: EnemyVariantId | null = null): Enemy {
    const e = new Enemy(this.scene, kind, x, y, variant);
    this.enemies.push(e);
    return e;
  }

  private spawnInitialEnemies(): void {
    // Initial wilds creatures share their column list with the map generator, so trees stay clear of them.
    for (const group of VERDANT_INITIAL_SPAWNS) {
      if (group.kind === 'bloomling' && !this.state.flags.bloom) continue;
      for (const col of group.cols) {
        if (Math.abs(col + 0.5 - SPAWN_X) < SANCTUARY_SAFE_RADIUS) continue;
        const row = this.world.surfaceRows[col] ?? 22;
        this.spawnEnemy(group.kind, col + 0.5, rowTopY(row) + (group.kind === 'wisp' ? 2.0 : 0));
      }
    }
    // One patrol of biome-coloured creatures in each of the four outer biomes.
    const biomeKinds: EnemyKind[] = ['mossling', 'mossling', 'thornspitter', 'mossling', 'wisp', 'mossling', 'thornspitter', 'brambleback', 'mossling', 'wisp', 'mossling'];
    for (const b of BIOMES) {
      if (b.id === 'verdant') continue;
      this.world.layout.biomes[b.id].spawnCols.forEach((off, i) => {
        const col = b.c0 + off;
        const row = this.world.surfaceRows[col] ?? 22;
        const kind = biomeKinds[i % biomeKinds.length];
        this.spawnEnemy(kind, col + 0.5, rowTopY(row) + (kind === 'wisp' ? 2.0 : 0), b.id as EnemyVariantId);
      });
    }
    // Cave mini-boss: waits in the Deepstone Vault until defeated once.
    if (!this.state.flags.caveBossDefeated) {
      this.spawnEnemy('golem', CAVE_BOSS_SPAWN.x, rowTopY(CAVE_BOSS_SPAWN.floorRow));
    }
  }

  // Wild creatures trickle back over time so gold, stones, ingredients and orbs can be farmed.
  private updateWildRespawns(dt: number): void {
    const night = this.isNightTime();
    // At night the surface undead count toward the population and the cap rises, so the night
    // holds more creatures than the day. Respawns also come faster after dark.
    const wild = this.enemies.filter((e) => e.alive
      && (WILD_KINDS.includes(e.kind) || (night && UNDEAD_KINDS.includes(e.kind))));
    const bloom = this.state.flags.bloom;
    // The wide world holds many more creatures: the Verdant wilds plus the four outer biomes.
    // The four outer biomes start with 68 creatures each (272), so the cap must sit above that
    // or no wild creature ever respawns.
    const target = (bloom ? 304 : 300) + (night ? NIGHT_EXTRA_SPAWNS : 0);
    const tick = night ? NIGHT_RESPAWN_TICK : WILD_RESPAWN_TICK;
    if (wild.length >= target) {
      this.wildRespawnTimer = night ? 1.2 : 5;
      return;
    }
    this.wildRespawnTimer -= dt;
    if (this.wildRespawnTimer > 0) return;
    this.wildRespawnTimer = tick;

    // Respawns appear in the biome the player is standing in, wearing that biome's colours.
    // No land creatures respawn while the player swims in an end ocean.
    const biome = biomeAtCol(this.player.x);
    if (biome.id === 'ocean') {
      this.wildRespawnTimer = tick;
      return;
    }
    const variant: EnemyVariantId | null = biome.id === 'verdant' ? null : (biome.id as EnemyVariantId);
    const cols = biome.id === 'verdant' ? this.world.layout.wildHerbCols : this.world.layout.biomes[biome.id].spawnCols.map((o) => biome.c0 + o);
    const open = cols.filter((col) => {
      // The Verdant candidates are wild herb columns, which the layout keeps clear of trees and the cave mouth.
      const row = this.world.surfaceRows[col] ?? 22;
      const t = this.world.getTile(col, row);
      if (t === Tile.Air || t === Tile.Campfire || t === Tile.Chest || t === Tile.Water) return false;
      const above = this.world.getTile(col, row - 1);
      if (above !== Tile.Air && above !== Tile.Plank) return false;
      const x = col + 0.5;
      if (Math.abs(x - SPAWN_X) < SANCTUARY_SAFE_RADIUS) return false;
      if (Math.abs(x - this.player.x) < 8) return false;
      if (this.world.skyGates.some((g) => Math.abs(g.col - col) <= 2)) return false;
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
    const roll = Math.random();
    let kind: EnemyKind;
    if (night) {
      // Night surface: undead join the wild creatures.
      kind = roll < 0.32 ? 'zombie' : roll < 0.56 ? 'skeleton' : roll < 0.70 ? 'mossling'
        : roll < 0.82 ? 'thornspitter' : roll < 0.92 ? 'wisp' : 'brambleback';
    } else if (bloom && biome.id === 'verdant') {
      kind = roll < 0.42 ? 'bloomling' : roll < 0.66 ? 'mossling' : roll < 0.79 ? 'thornspitter' : roll < 0.88 ? 'wisp' : 'brambleback';
    } else {
      kind = roll < 0.55 ? 'mossling' : roll < 0.75 ? 'thornspitter' : roll < 0.9 ? 'wisp' : 'brambleback';
    }
    const spawnY = kind === 'wisp' ? y + 2.1 : y + 0.02;
    this.spawnEnemy(kind, x, spawnY, UNDEAD_KINDS.includes(kind) ? null : variant);
    const palette: Record<string, { colors: string[]; ring: string }> = {
      mossling: { colors: ['#8df2bc', '#d6ffe6', '#ffffff'], ring: '#8df2bc' },
      bloomling: { colors: ['#ff8fd8', '#ffd0f0', '#ffffff'], ring: '#ff8fd6' },
      thornspitter: { colors: ['#9bd46a', '#ffd36b', '#ffffff'], ring: '#9bd46a' },
      wisp: { colors: ['#c3a4ff', '#8ff7ff', '#ffffff'], ring: '#b28cff' },
      brambleback: { colors: ['#b0764a', '#9bd46a', '#ffffff'], ring: '#c98a5a' },
      zombie: { colors: ['#6fae72', '#2f4a34', '#d6ffb0', '#ffffff'], ring: '#7fd48a' },
      skeleton: { colors: ['#e8e4d2', '#b8b29a', '#ff8a6a', '#ffffff'], ring: '#e8e4d2' },
    };
    const variantGlow: Record<string, string> = { desert: '#ffb056', snow: '#8fd8ff', mire: '#c08cff', astral: '#ff8ed8' };
    const pal = palette[kind];
    const ring = variant ? variantGlow[variant] : pal.ring;
    const colors = variant ? [variantGlow[variant], '#ffffff', '#dff6ff'] : pal.colors;
    this.fx.ring(x, spawnY + 0.5, ring, 1.5, 0.4, 0.75);
    this.fx.burst(x, spawnY + 0.5, { count: 8, colors, speed: 3, life: 0.4, size: 0.16, gravity: 2 });
  }

  // ---------- Day/night cycle ----------

  // Advances the day/night clock, dims the open sky and lights at night, and announces dusk and dawn.
  private updateDayNight(dt: number): void {
    this.dayClock = (this.dayClock + dt / DAY_LENGTH) % 1;
    const night = this.isNightTime();
    if (night !== this.wasNight) {
      this.wasNight = night;
      if (night) {
        this.ui.toast('Night falls. More creatures roam the surface, and zombies and skeletons rise.', 'info', 3600);
      } else {
        this.ui.toast('Dawn breaks. Sunlight burns the surface undead.', 'info', 3600);
      }
    }
    const openSky = this.areaBand === 'surface' || this.areaBand === 'zenith';
    const dark = night && openSky;
    this.nightAmount += ((dark ? 1 : 0) - this.nightAmount) * Math.min(1, dt * 0.9);
    const n = this.nightAmount;
    this.background.setNight(dark ? 1 : 0);
    this.ambientLight.intensity = 0.42 * (1 - 0.42 * n);
    this.hemiLight.intensity = 1.05 * (1 - 0.45 * n);
    this.sunLight.intensity = 1.35 * (1 - 0.78 * n);
  }

  // By day, undead caught in the open surface burn over a few seconds and die.
  // Undead in caves and the Core are out of the sun and do not burn.
  private updateSunBurn(dt: number): void {
    const daytime = !this.isNightTime();
    this.burnFxTimer -= dt;
    const fxNow = this.burnFxTimer <= 0;
    if (fxNow) this.burnFxTimer = SUN_BURN_FX_TICK;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (!UNDEAD_KINDS.includes(e.kind)) continue;
      let exposed = false;
      if (daytime) {
        const area = this.computeArea(e.x, e.y);
        exposed = area.band === 'surface' || area.band === 'zenith';
      }
      if (exposed && !e.burning) {
        this.fx.ring(e.x, e.y + 0.5, '#ffb14a', 1.3, 0.4, 0.8);
      }
      e.burning = exposed;
      if (!exposed) continue;
      if (fxNow) {
        this.fx.burst(e.x, e.y + 0.5, { count: 4, colors: ['#ffd27a', '#ff8a3c', '#ff5a2a'], speed: 2.4, life: 0.38, size: 0.16, gravity: -3 });
      }
      e.burn(SUN_BURN_DPS * dt, this.enemyCtx);
    }
  }

  // ---------- Cave monsters ----------

  // Zombies and skeletons crawl out of the dark around the player below ground.
  private updateCaveSpawns(dt: number): void {
    const band = this.areaBand;
    if (band !== 'underground' && band !== 'caverns' && band !== 'core') return;
    this.caveSpawnTimer -= dt;
    if (this.caveSpawnTimer > 0) return;
    this.caveSpawnTimer = 2.4;
    const p = this.player;
    // Count the creatures already near the player: undead never pile up in one cave room, and a
    // crowded cave room stops new arrivals.
    let near = 0;
    let nearby = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.abs(e.x - p.x) < 40 && Math.abs(e.y - p.y) < 30) {
        nearby++;
        if (UNDEAD_KINDS.includes(e.kind) && Math.abs(e.x - p.x) < 30 && Math.abs(e.y - p.y) < 22) near++;
      }
    }
    if (near >= CAVE_UNDEAD_TARGET || nearby >= 24) return;
    const w = this.world;
    const pRow = yToRow(clamp(p.y, 0, WORLD_H - 0.01));
    for (let attempt = 0; attempt < 24; attempt++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const col = Math.floor(p.x + side * (9 + Math.random() * 17));
      if (col < 3 || col > WORLD_W - 4) continue;
      const row = clamp(pRow + Math.floor((Math.random() * 2 - 1) * 8), 1, WORLD_H - 3);
      // Find a solid floor near that row with two open cells above it.
      let floorRow = -1;
      for (let r = row - 3; r <= row + 3; r++) {
        if (r < 1 || r > WORLD_H - 3) continue;
        if (!w.isSolid(col, r)) continue;
        if (w.getTile(col, r - 1) !== Tile.Air || w.getTile(col, r - 2) !== Tile.Air) continue;
        if (w.isReservedCell(col, r - 2) || w.isReservedCell(col, r - 1)) continue;
        floorRow = r;
        break;
      }
      if (floorRow < 0) continue;
      const x = col + 0.5;
      const y = rowTopY(floorRow) + 0.02;
      if (Math.abs(x - p.x) < 7 || Math.abs(y - p.y) > 12) continue;
      const kind: EnemyKind = Math.random() < 0.55 ? 'zombie' : 'skeleton';
      this.spawnEnemy(kind, x, y);
      this.fx.ring(x, y + 0.5, kind === 'zombie' ? '#8fe08a' : '#efe6c4', 1.4, 0.4, 0.7);
      this.fx.burst(x, y + 0.5, { count: 8, colors: [kind === 'zombie' ? '#6fae72' : '#ece7d6', '#ffffff', '#2a3a4a'], speed: 3, life: 0.4, size: 0.16, gravity: 2 });
      return;
    }
  }

  // ---------- Wild gathering nodes (Glowherb & Ember Cap) ----------

  private updateGatherPickups(): void {
    const p = this.player;
    const cy = p.y + 0.45;
    // Grown farm crops: walking over one harvests it and clears the spot.
    for (let i = this.crops.length - 1; i >= 0; i--) {
      const c = this.crops[i];
      if (c.t < CROP_GROW_SECONDS[c.kind]) continue;
      if (Math.abs(c.x - p.x) > 0.95 || Math.abs(c.y - cy) > 1.45) continue;
      const def = ITEM_DEFS[c.kind];
      const yieldN = CROP_YIELD[c.kind];
      if (!this.inventoryFits([[c.kind, yieldN]])) {
        this.notifyBagFull();
        continue;
      }
      this.addItem(c.kind, yieldN);
      const ringCol = c.kind === 'glowherb' ? '#6ff2e0' : '#ff9a5a';
      this.fx.ring(c.x, c.y, ringCol, 1.4, 0.4, 0.8);
      this.fx.burst(c.x, c.y, { count: 10, colors: [ringCol, '#ffffff', def.color], speed: 3.2, life: 0.5, size: 0.16, gravity: -1.2 });
      this.fx.number(c.x, c.y + 0.8, `+${yieldN} ${def.name}`, def.color, 0.4);
      this.removeCrop(c);
      this.saveGame(false);
      this.audio.sfx('pickup');
    }
    for (const n of this.gatherNodes) {
      if (!n.active) continue;
      if (Math.abs(n.x - p.x) > 0.95 || Math.abs(n.y - cy) > 1.45) continue;
      const def = ITEM_DEFS[n.kind];
      if (this.addItem(n.kind, 1) < 1) {
        this.notifyBagFull();
        continue;
      }
      n.active = false;
      n.respawn = GATHER_RESPAWN;
      n.group.visible = false;
      const ringCol = n.kind === 'glowherb' ? '#6ff2e0' : '#ff9a5a';
      this.fx.ring(n.x, n.y, ringCol, 1.4, 0.4, 0.8);
      this.fx.burst(n.x, n.y, { count: 10, colors: [ringCol, '#ffffff', def.color], speed: 3.2, life: 0.5, size: 0.16, gravity: -1.2 });
      this.fx.number(n.x, n.y + 0.8, `+1 ${def.name}`, def.color, 0.4);
      this.audio.sfx('pickup');
    }
  }

  private updateGatherRespawns(dt: number): void {
    for (const n of this.gatherNodes) {
      if (n.active) continue;
      n.respawn -= dt;
      if (n.respawn <= 0) {
        n.active = true;
        n.group.visible = true;
        this.fx.ring(n.x, n.y, n.kind === 'glowherb' ? '#6ff2e0' : '#ff9a5a', 1.1, 0.45, 0.6);
      }
    }
  }

  // ---------- Farm crops (planted seeds) ----------

  private isSoilTile(tile: Tile): boolean {
    return tile === Tile.Grass || tile === Tile.Dirt || tile === Tile.Mycelium;
  }

  private cropAt(col: number, row: number): PlantedCrop | undefined {
    return this.crops.find((c) => c.col === col && c.row === row);
  }

  private addCrop(kind: CropKind, col: number, row: number, t: number): void {
    const prop = createCropProp(this.scene, kind, col, row);
    const crop: PlantedCrop = {
      kind, col, row, t, x: col + 0.5, baseY: prop.baseY, y: prop.baseY + 0.45,
      phase: col * 0.7 + row * 0.3, group: prop.group, glow: prop.glow, head: prop.head,
    };
    this.crops.push(crop);
    this.applyCropVisual(crop);
  }

  private applyCropVisual(c: PlantedCrop): void {
    const grow = clamp(c.t / CROP_GROW_SECONDS[c.kind], 0, 1);
    c.head.scale.setScalar(0.45 + 0.55 * grow);
    (c.glow.material as THREE.SpriteMaterial).opacity = 0.2 + 0.28 * grow;
  }

  private removeCrop(c: PlantedCrop): void {
    const i = this.crops.indexOf(c);
    if (i >= 0) this.crops.splice(i, 1);
    this.scene.remove(c.group);
    disposePropGroup(c.group);
  }

  private clearCrops(): void {
    for (const c of this.crops) {
      this.scene.remove(c.group);
      disposePropGroup(c.group);
    }
    this.crops = [];
  }

  // Rebuilds planted crops from save state; crops whose soil or open space is gone are dropped.
  private rebuildCrops(): void {
    this.clearCrops();
    const w = this.world;
    for (const s of this.state.crops) {
      if (!w.isInside(s.col, s.row) || !w.isInside(s.col, s.row + 1)) continue;
      if (w.getTile(s.col, s.row) !== Tile.Air || !this.isSoilTile(w.getTile(s.col, s.row + 1))) continue;
      this.addCrop(s.kind, s.col, s.row, clamp(s.t, 0, CROP_GROW_SECONDS[s.kind]));
    }
  }

  private updateCrops(dt: number): void {
    if (this.crops.length === 0) return;
    const w = this.world;
    let changed = false;
    for (let i = this.crops.length - 1; i >= 0; i--) {
      const c = this.crops[i];
      // A crop dies when its soil is mined or something is placed in its cell.
      if (!w.isInside(c.col, c.row + 1) || w.getTile(c.col, c.row) !== Tile.Air || !this.isSoilTile(w.getTile(c.col, c.row + 1))) {
        this.removeCrop(c);
        changed = true;
        continue;
      }
      const grow = CROP_GROW_SECONDS[c.kind];
      if (c.t < grow) {
        c.t = Math.min(grow, c.t + dt);
        this.applyCropVisual(c);
        // A small ring marks the moment the crop ripens.
        if (c.t >= grow) this.fx.ring(c.x, c.baseY + 0.35, c.kind === 'glowherb' ? '#6ff2e0' : '#ff9a5a', 1.1, 0.35, 0.55);
      }
      c.head.position.y = Math.sin(this.time * 1.8 + c.phase) * 0.02;
      c.glow.position.y = (c.kind === 'glowherb' ? 0.42 : 0.35) + Math.sin(this.time * 2.6 + c.phase) * 0.04;
      (c.glow.material as THREE.SpriteMaterial).opacity = 0.2 + 0.28 * clamp(c.t / grow, 0, 1) + 0.06 * Math.sin(this.time * 3.4 + c.phase);
    }
    if (changed) this.saveGame(false);
  }

  private tryPlant(kind: CropKind): void {
    const p = this.player;
    const w = this.world;
    const mouse = this.mouseCell();
    let { col, row } = mouse;
    // Right-click the soil block to plant on top of it, or right-click the empty cell above soil.
    if (this.isSoilTile(w.getTile(col, row))) row -= 1;
    if (!w.isInside(col, row)) return;
    const cx = col + 0.5, cy = rowCenterY(row);
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 7.6) return;
    if (w.getTile(col, row) !== Tile.Air) {
      this.audio.sfx('click');
      this.ui.toast('Seeds need an empty block above soil.', 'info', 2000);
      return;
    }
    if (!this.isSoilTile(w.getTile(col, row + 1))) {
      this.audio.sfx('click');
      this.ui.toast('Seeds only grow on Grass, Dirt or Mycelium.', 'info', 2200);
      return;
    }
    if (w.isReservedCell(col, row)) {
      this.ui.toast('That ground is reserved for the sanctuary and Sky Gates.', 'info', 1800);
      return;
    }
    if (this.cropAt(col, row)) return;
    this.consumeHeld(1);
    this.addCrop(kind, col, row, 0);
    this.fx.burst(cx, cy, { count: 6, colors: ['#6fd48a', '#e0b48a', '#fff6d8'], speed: 2.2, life: 0.3, size: 0.14, gravity: 3 });
    this.audio.sfx('place');
    this.saveGame(false);
    const plant = kind === 'glowherb' ? 'Glowherb' : 'Ember Cap';
    this.ui.toast(`Seeds planted. The ${plant} ripens in about ${CROP_GROW_SECONDS[kind]} seconds — walk over the grown crop to harvest ${CROP_YIELD[kind]}.`, 'good', 2800);
  }

  // Cut cave vines grow back over time, one tile at a time, on cave ceilings near the player.
  private updateVineGrowth(dt: number): void {
    this.vineGrowTimer -= dt;
    if (this.vineGrowTimer > 0) return;
    this.vineGrowTimer = VINE_GROW_TICK;
    const w = this.world;
    const spots = w.vineSpots;
    if (spots.length === 0) return;
    const pCol = Math.floor(this.player.centerX);
    // Walk the list in order so every bare ceiling near the player gets its turn.
    for (let step = 0; step < 400; step++) {
      const s = spots[this.vineCursor % spots.length];
      this.vineCursor = (this.vineCursor + 1) % spots.length;
      if (Math.abs(s.col - pCol) > VINE_GROW_RANGE) continue;
      // How much of this strand is still there, counting from the ceiling down.
      let n = 0;
      while (n < s.len && w.getTile(s.col, s.row + n) === Tile.Vine) n++;
      if (n >= s.len) continue;
      if (n === 0 && !w.isSolid(s.col, s.row - 1)) continue;
      const r = s.row + n;
      if (w.getTile(s.col, r) !== Tile.Air) continue;
      if (w.isReservedCell(s.col, r)) continue;
      w.setTile(s.col, r, Tile.Vine, true);
      return;
    }
  }

  private spawnDrones(x: number, y: number, count: number): void {
    const baseY = clamp(y + 1.3, 1.0, WORLD_H + 6);
    for (let i = 0; i < count; i++) {
      const dx = (i - (count - 1) / 2) * 2.1;
      const sx = clamp(x + dx, 3, WORLD_W - 3);
      const sy = clamp(baseY + (i % 2 === 0 ? 0 : 0.8), 0.6, WORLD_H + 8);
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
    return ORB_WALLET.reduce((n, key) => n + orbs[key], 0);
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

  // Rebuilds surface props after a world reset so gather nodes and Sky Gates follow the seeded layout.
  private rebuildWorldProps(): void {
    for (const n of this.gatherNodes) {
      this.scene.remove(n.group);
      disposePropGroup(n.group);
    }
    for (const p of this.skyGateProps) {
      this.scene.remove(p.group);
      disposePropGroup(p.group);
    }
    this.gatherNodes = createGatherNodes(this.scene, this.world);
    this.skyGateProps = createSkyGateProps(this.scene, this.world);
    this.rebuildCrops();
  }

  private clearRuntime(): void {
    this.cancelFishing(true);
    this.clearEnemies();
    this.clearDrones();
    this.projectiles.clear(true);
    this.arsenal.clear();
    this.removeTombstone();
    removeStarPickups(this.scene, this.starPickups);
    this.starPickups = [];
    window.clearTimeout(this.titleHintTimer);
  }

  // ---------- Player stats & inventory ----------

  bagCapacity(): number {
    return computeBagCapacity(this.state.bag);
  }

  // Adds as many as fit in the carried inventory (pack first, hotbar fallback) and returns how many.
  addItem(key: InvKey, n: number, allowOverflow = false): number {
    const added = invAdd(this.state.hotbar, this.state.pack, this.bagCapacity(), key, n, allowOverflow);
    if (added > 0) syncInventoryResources(this.state);
    return added;
  }

  // True when every listed gain fits at once (before breaking tiles or felling trees).
  inventoryFits(gains: [InvKey, number][], allowOverflow = false): boolean {
    return invCanFit(this.state.hotbar, this.state.pack, this.bagCapacity(), gains, allowOverflow);
  }

  // Atomically spends materials and adds crafted items. Nothing changes when the cost is short or
  // the result will not fit in the pack/hotbar.
  private inventoryTx(spend: [ItemKey, number][], gains: [InvKey, number][] = []): boolean {
    // No Crafting Cost cheat: the ingredients are never taken, but the result still needs room.
    const result = invTransaction(this.state.hotbar, this.state.pack, this.bagCapacity(), this.cheats.freeCraft ? [] : spend, gains);
    if (!result) return false;
    this.state.hotbar = result.hotbar;
    this.state.pack = result.pack;
    syncInventoryResources(this.state);
    return true;
  }

  private notifyBagFull(): void {
    const now = performance.now();
    if (now - this.bagFullWarnAt < 1600) return;
    this.bagFullWarnAt = now;
    this.audio.sfx('click');
    this.ui.toast(`Inventory full (${packUsed(this.state.pack, this.bagCapacity())}/${this.bagCapacity()} pack slots and every hotbar slot filled). Store items in a Storage Chest (E) or craft a Leather Satchel at the Forge → Provisions.`, 'danger', 4200);
  }

  // Mastery of the weapon class that is currently equipped. Older saves and code read state.mastery,
  // so the melee entry is mirrored there.
  getClassMastery(cls: WeaponClass): ClassMastery {
    const state = this.state;
    if (!state.classMastery) state.classMastery = createDefaultClassMasteries();
    const m = state.classMastery[cls] ?? (state.classMastery[cls] = createDefaultClassMastery());
    if (cls === 'melee') {
      state.mastery.level = m.level;
      state.mastery.xp = m.xp;
    }
    return m;
  }

  weaponClass(): WeaponClass {
    return weaponClassOf(this.state.sword.id);
  }

  weaponMastery(): ClassMastery {
    return this.getClassMastery(this.weaponClass());
  }

  // Stats of the equipped weapon, including its class mastery and allocated skill nodes.
  weaponStats(): SwordStats {
    const st = computeSwordStats(this.state.sword, this.weaponMastery(), equippedRelics(this.state.accessories));
    if (this.cheats.oneHit) st.damage *= 50;
    return st;
  }

  // The saved refinement record for one weapon type (rebuilt fresh if a save is missing it).
  weaponItem(id: WeaponId): ItemInstance {
    if (!this.state.weapons) this.state.weapons = {} as SaveData['weapons'];
    const item = this.state.weapons[id];
    if (item) return item;
    this.state.weapons[id] = createWeapon(id);
    return this.state.weapons[id];
  }

  // True while the weapon is carried or stored in any chest.
  ownsWeapon(id: WeaponId): boolean {
    const has = (slots: readonly (InvStack | null)[]): boolean => slots.some((s) => s?.key === id);
    if (has(this.state.hotbar) || has(this.state.pack)) return true;
    return this.state.chests.some((c) => has(c.slots));
  }

  // Stats of any owned weapon, used by the Forge cards.
  weaponStatsFor(id: WeaponId): SwordStats {
    return computeSwordStats(this.weaponItem(id), this.getClassMastery(weaponClassOf(id)), equippedRelics(this.state.accessories));
  }

  getManaInfo(): { mana: number; max: number; regen: number; active: boolean; color: string } {
    const st = this.weaponStats();
    const def = weaponDef(this.state.sword.id);
    return { mana: this.mana, max: st.manaMax, regen: st.manaRegen, active: st.weaponClass === 'magic', color: def.color };
  }

  // Copies the equipped weapon's stats and hand model to the player.
  private applyWeaponStats(keepRatio = true): void {
    const swordStats = this.weaponStats();
    const maxHp = Math.round((100 + swordStats.lifeBonus) * swordStats.maxHpMult) + (this.stewTimer > 0 ? STEW_HP_BONUS : 0) + (this.skewerTimer > 0 ? SKEWER_HP_BONUS : 0);
    this.player.setMaxHp(Math.max(10, maxHp), keepRatio && !this.player.dead);
    this.player.damageTakenMult = swordStats.damageTakenMult;
    this.mana = Math.min(this.mana, swordStats.manaMax);
  }

  private refreshPlayerStats(keepRatio = true): void {
    this.applyWeaponStats(keepRatio);
    this.syncHeldVisual();
  }

  // The held slot decides the held model: a pickaxe tier, a fishing rod, or the weapon in hand.
  // Holding a weapon slot equips that weapon, so every forged weapon stays usable from its own hotbar slot.
  private syncHeldVisual(): void {
    const key = this.heldSlot?.key ?? null;
    const isPick = key !== null && isPickaxeKey(key);
    const isWeapon = key !== null && isWeaponId(key);
    const rod = key !== null ? rodDefFor(key) : null;
    if (isWeapon && this.state.sword !== this.weaponItem(key)) {
      this.state.sword = this.weaponItem(key);
      this.applyWeaponStats();
    }
    this.player.setHeldKind(isPick ? 'pickaxe' : rod ? 'rod' : 'weapon');
    if (isPick) {
      this.lastPickaxeKey = key;
      const stats = this.pickaxeStats(key);
      this.player.setPickaxeTier(this.pickaxeItem(key).upgradeLevel, stats.isAwakened, PICKAXE_DEFS[key].color);
      return;
    }
    if (rod) {
      this.player.setRodModel(rod.id, rod.color);
      return;
    }
    const wid = isWeapon ? key : (this.state.sword.id as WeaponId);
    const stats = this.weaponStats();
    this.player.setWeaponModel(wid, this.state.sword.upgradeLevel, stats.isAwakened, weaponDef(wid).color);
  }

  // ---------- Pickaxe tiers ----------

  pickaxeItem(id: PickaxeId): ItemInstance {
    const item = this.state.pickaxes[id];
    if (item) return item;
    // A hand-edited or damaged save can miss a pickaxe record; rebuild a fresh +0 one.
    this.state.pickaxes[id] = createDefaultPickaxe(id);
    return this.state.pickaxes[id];
  }

  pickaxeStats(id: PickaxeId): PickaxeStats {
    return computePickaxeStats(this.pickaxeItem(id), equippedRelics(this.state.accessories));
  }

  // True while the pickaxe tier is carried or stored in any chest.
  ownsPickaxe(id: PickaxeId): boolean {
    const has = (slots: readonly (InvStack | null)[]): boolean => slots.some((s) => s?.key === id);
    if (has(this.state.hotbar) || has(this.state.pack)) return true;
    return this.state.chests.some((c) => has(c.slots));
  }

  // First pickaxe in the hotbar (the fallback for Q when the last pickaxe is not on the hotbar).
  private hotbarPickaxe(): PickaxeId | null {
    for (const s of this.state.hotbar) {
      if (s && isPickaxeKey(s.key)) return s.key;
    }
    return null;
  }

  // Makes sure the save has a full-size hotbar (10) and pack (50) and rebuilds resource totals.
  private ensureInventory(): void {
    const hb = Array.isArray(this.state.hotbar) ? this.state.hotbar : [];
    while (hb.length < HOTBAR_SIZE) hb.push(null);
    if (hb.length > HOTBAR_SIZE) hb.length = HOTBAR_SIZE;
    this.state.hotbar = hb;
    const pk = Array.isArray(this.state.pack) ? this.state.pack : [];
    while (pk.length < PACK_MAX) pk.push(null);
    if (pk.length > PACK_MAX) pk.length = PACK_MAX;
    this.state.pack = pk;
    this.ensureSelectedSlot();
    syncInventoryResources(this.state);
    this.cursor = null;
    this.cursorOrigin = null;
  }

  private ensureSelectedSlot(): void {
    this.state.selectedSlot = clamp(Math.round(this.state.selectedSlot ?? 0), 0, HOTBAR_SIZE - 1);
  }

  // Selecting an empty slot is allowed (like Terraria); the held item is simply nothing.
  selectSlot(index: number): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    const i = clamp(Math.round(index), 0, HOTBAR_SIZE - 1);
    if (i === this.state.selectedSlot) return;
    this.state.selectedSlot = i;
    this.syncHeldVisual();
    this.audio.sfx('click');
  }

  // Mouse wheel cycles the highlight through every hotbar slot, empty ones included.
  cycleSlot(dir: 1 | -1): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    const i = (this.state.selectedSlot + dir + HOTBAR_SIZE) % HOTBAR_SIZE;
    this.selectSlot(i);
  }

  // Boss fights seal the arena and lock the inventory, so a weapon must be on the hotbar first.
  // Moves the equipped weapon (or any carried weapon) out of the pack when needed.
  private ensureSwordOnHotbar(): boolean {
    const activeId = this.state.sword.id as WeaponId;
    if (this.state.hotbar.some((s) => s?.key === activeId)) return true;
    let pi = this.state.pack.findIndex((s) => s?.key === activeId);
    if (pi < 0) {
      // The equipped weapon is in a chest: fall back to any weapon on the hotbar or in the pack.
      const hotIdx = this.state.hotbar.findIndex((s) => s !== null && isWeaponId(s.key));
      if (hotIdx >= 0) {
        this.state.sword = this.weaponItem(this.state.hotbar[hotIdx]!.key as WeaponId);
        this.syncHeldVisual();
        return true;
      }
      pi = this.state.pack.findIndex((s) => s !== null && isWeaponId(s.key));
      if (pi < 0) return false;
    }
    const weapon = this.state.pack[pi]!;
    let target = !this.state.hotbar[1] ? 1 : this.state.hotbar.findIndex((s) => !s);
    if (target < 0) {
      target = 1;
      const displaced = this.state.hotbar[target];
      this.state.hotbar[target] = weapon;
      this.state.pack[pi] = displaced ?? null;
    } else {
      this.state.hotbar[target] = weapon;
      this.state.pack[pi] = null;
    }
    syncInventoryResources(this.state);
    if (isWeaponId(weapon.key)) this.state.sword = this.weaponItem(weapon.key);
    this.syncHeldVisual();
    this.ui.toast(`${weapon ? this.state.sword.name : 'Your weapon'} moves back to the hotbar for the fight.`, 'info', 2400);
    return true;
  }

  // Hotbar index of the equipped weapon (or any weapon on the hotbar when it sits in the pack).
  private activeWeaponHotbarIndex(): number {
    const activeId = this.state.sword.id;
    let i = this.state.hotbar.findIndex((s) => s?.key === activeId);
    if (i < 0) i = this.state.hotbar.findIndex((s) => s !== null && isWeaponId(s.key));
    return i;
  }

  // Equips a weapon and selects it on the hotbar when it sits there.
  private equipWeapon(id: WeaponId): void {
    this.state.sword = this.weaponItem(id);
    const idx = this.state.hotbar.findIndex((s) => s?.key === id);
    if (idx >= 0) this.state.selectedSlot = idx;
    this.refreshPlayerStats();
  }

  private get heldSlot(): InvStack | null {
    return this.state.hotbar[clamp(this.state.selectedSlot, 0, HOTBAR_SIZE - 1)] ?? null;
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
    if (this.stewTimer > 0) {
      this.stewTimer = Math.max(0, this.stewTimer - dt);
      if (this.stewTimer === 0) {
        this.refreshPlayerStats(false);
        this.ui.toast('Hearty Stew fades — max HP returns to normal.', 'info', 1900);
      }
    }
    if (this.skewerTimer > 0) {
      this.skewerTimer = Math.max(0, this.skewerTimer - dt);
      if (this.skewerTimer === 0) {
        this.refreshPlayerStats(false);
        this.ui.toast('Grilled Fish Skewer fades — max HP returns to normal.', 'info', 1900);
      }
    }
    if (this.anglerTimer > 0) {
      this.anglerTimer = Math.max(0, this.anglerTimer - dt);
      if (this.anglerTimer === 0) this.ui.toast("Angler's Chowder fades.", 'info', 1700);
    }
    if (this.teslaTimer > 0) {
      this.teslaTimer = Math.max(0, this.teslaTimer - dt);
      if (this.teslaTimer === 0) this.ui.toast('Tesla Elixir fades.', 'info', 1700);
    }
    if (this.aegisTimer > 0) {
      this.aegisTimer = Math.max(0, this.aegisTimer - dt);
      if (this.aegisTimer === 0) {
        this.aegisCooldown = 0;
        this.ui.toast('Aegis Flask fades.', 'info', 1700);
      }
    }
    if (this.aegisCooldown > 0) this.aegisCooldown = Math.max(0, this.aegisCooldown - dt);

    const control = !this.pendingVictory && !p.dead;
    if (!control) this.stopMining();

    if (control) {
      // Hotbar hotkeys (1-9 and 0 for the tenth slot) & quick swap
      for (let i = 0; i < HOTBAR_SIZE; i++) {
        const digit = (i + 1) % 10;
        if (this.input.wasPressed(`Digit${digit}`) || this.input.wasPressed(`Numpad${digit}`)) this.selectSlot(i);
      }
      if (this.input.wasPressed('KeyQ')) {
        const held = this.heldSlot?.key ?? null;
        if (held !== null && isPickaxeKey(held)) {
          const swordIdx = this.activeWeaponHotbarIndex();
          if (swordIdx >= 0) this.selectSlot(swordIdx);
        } else {
          // Swap from the sword back to the last pickaxe used (or the first pickaxe on the hotbar).
          let pickIdx = this.state.hotbar.findIndex((s) => s?.key === this.lastPickaxeKey);
          if (pickIdx < 0) {
            const anyPick = this.hotbarPickaxe();
            if (anyPick) pickIdx = this.state.hotbar.findIndex((s) => s?.key === anyPick);
          }
          if (pickIdx >= 0) this.selectSlot(pickIdx);
        }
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
      if (this.stewTimer > 0) regen += 1.5;
      if (this.skewerTimer > 0) regen += 1;
      if (hasRelic(equippedRelics(state.accessories), 'sporewardCrown')) regen += 1;
      if (regen > 0 && p.hp < p.maxHp) p.heal(regen * dt);
    }

    const swordStats = this.weaponStats();
    const speedMult = 1 + swordStats.moveBonus + (this.swiftTimer > 0 ? 0.15 : 0) + (this.wellFedTimer > 0 ? 0.10 : 0);

    // Relics ride along with the physics step: Rimeglass stops ice slipping, Thrusters allow a second jump.
    p.update(dt, this.input, this.world, control, speedMult, state.hasThrusters, hasRelic(equippedRelics(state.accessories), 'rimeglassCharm'));

    // The Sunken Court seals the same way while the Desert King is awake.
    if (this.king.isFightActive()) {
      const lockL = DESERT_ARENA_LEFT + 0.4;
      const lockR = DESERT_ARENA_RIGHT - 0.4;
      if (p.x < lockL) { p.x = lockL; if (p.vx < 0) p.vx = 0; }
      else if (p.x > lockR) { p.x = lockR; if (p.vx > 0) p.vx = 0; }
    }

    // Light the map around the player as they travel.
    this.revealAtPlayer();

    // Magma burns on contact (i-frames set the rate); surface hazards run on their own timers.
    if (!p.dead && control && (this.world.isMagmaAt(p.x, p.y + 0.12) || this.world.isMagmaAt(p.x, p.centerY))) {
      const res = p.takeDamage(hasRelic(equippedRelics(state.accessories), 'cinderBand') ? 5 : 10, p.x);
      if (res === 'hit' || res === 'dead') {
        this.fx.burst(p.x, p.y + 0.4, { count: 10, colors: ['#ffb14a', '#ff6a2a', '#ffffff'], speed: 5, life: 0.5, size: 0.18, gravity: -2 });
        this.ui.toast('The magma sears you! Get out of the pool.', 'danger', 1700);
      }
    }
    this.updateHazards(dt, control);

    if (p.dead && !this.pendingVictory) {
      this.handlePlayerDeath();
      return;
    }

    if (control) {
      const held = this.heldSlot;
      const slot = held?.key ?? null;
      if (slot !== null && isWeaponId(slot)) this.handleWeapon(swordStats);
      else if (slot !== null && isPickaxeKey(slot)) this.handlePickaxe(slot, dt);
      else if (slot === 'awakening') {
        if (this.input.mouse.leftPressed) this.useAwakening();
      } else if (slot === 'engineSigil') {
        if (this.input.mouse.leftPressed) this.useEngineSigil();
      } else if (isConsumableKey(slot)) {
        if (this.input.mouse.leftPressed) this.useConsumable(slot);
      } else if (slot !== null && isRodKey(slot)) {
        if (this.input.mouse.leftPressed) this.tryCastFishing(slot);
      }
      if (slot === null || !isPickaxeKey(slot)) this.stopMining();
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

      // Glowherb & Ember Cap pickups
      this.updateGatherPickups();

      // Tombstone recovery: returns the dropped gold and every carried currency orb.
      if (this.tombstone) {
        const t = this.tombstone;
        if (Math.abs(p.x - t.x) < 1.15 && Math.abs(p.y - t.y) < 2.3) {
          const g = t.gold;
          const orbTotal = this.orbCount(t.orbs);
          state.resources.gold += g;
          for (const key of ORB_WALLET) state.orbs[key] += t.orbs[key];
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

    // Cast line: wait for the bite, then hook the fish in the short window.
    if (this.fishPhase === 'wait' || this.fishPhase === 'bite') this.updateFishingCast(dt);

    // Boss simulation
    this.boss.update(dt, this.time, p, this.world, this.bossHooks);
    this.king.update(dt, this.time, p, this.world, this.kingHooks);
    this.engine.update(dt, this.time, p, this.world, this.engineHooks);

    // Projectiles
    if (this.bossFightActive || this.projectiles.activeCount() > 0) {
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

    // Weapon effects (shots, minion, turrets), mana regeneration and the Shadow Dance window.
    if (!p.dead) {
      const wStats = this.weaponStats();
      if (wStats.weaponClass === 'magic') this.mana = Math.min(wStats.manaMax, this.mana + wStats.manaRegen * dt);
      const dashing = p.isDashing();
      if (wStats.keystones.shadowDance && dashing && !this.wasDashing) this.shadowUntil = this.time + 3;
      this.wasDashing = dashing;
      this.arsenal.update(dt, this.time, this.world, this.enemies, this.enemyCtx, this.fx, this.audio, this.weaponExtras(), p);
    }

    if (p.dead && !this.pendingVictory && this.mode === 'playing') {
      this.handlePlayerDeath();
      return;
    }

    this.updateDayNight(dt);
    this.updateSunBurn(dt);
    if (!p.dead && !this.bossFightActive && !this.pendingVictory) this.updateWildRespawns(dt);
    if (!p.dead && !this.pendingVictory) this.updateCaveSpawns(dt);

    updateStarPickups(this.starPickups, dt, this.time);
    this.updateGatherRespawns(dt);
    this.updateCrops(dt);
    this.updateVineGrowth(dt);
    updateGatherNodeVisuals(this.gatherNodes, this.time);
    this.world.update(this.time);
    this.fx.update(dt);

    // Area tracking: region label, background palette and area banners.
    this.updateArea(dt);

    // Blossom world tint, and the final phase of either boss
    this.setChromaState(state.flags.bloom || (this.boss.isFightActive() && this.boss.phase >= 3) || (this.king.isFightActive() && this.king.phase >= 3) || (this.engine.isFightActive() && this.engine.phase >= 3));

    // Victory countdown (boss death animation plays out first)
    if (this.pendingVictory) {
      this.victoryTimer -= dt;
      if (this.victoryTimer <= 0 && this.mode === 'playing') this.showVictoryOverlay();
      return;
    }

    // Autosave
    if (!this.bossFightActive) {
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
    if (this.stewTimer > 0) out.push({ id: 'stew', label: 'Hearty Stew', timeText: `${Math.ceil(this.stewTimer)}s`, kind: 'food' });
    if (this.skewerTimer > 0) out.push({ id: 'skewer', label: 'Grilled Skewer', timeText: `${Math.ceil(this.skewerTimer)}s`, kind: 'food' });
    if (this.anglerTimer > 0) out.push({ id: 'angler', label: "Angler's Chowder", timeText: `${Math.ceil(this.anglerTimer)}s`, kind: 'food' });
    if (this.aegisTimer > 0) out.push({ id: 'aegis', label: 'Aegis', timeText: this.aegisCooldown > 0 ? `recharging ${Math.ceil(this.aegisCooldown)}s` : 'ready', kind: 'ward' });
    if (this.teslaTimer > 0) out.push({ id: 'tesla', label: 'Tesla Elixir', timeText: `${Math.ceil(this.teslaTimer)}s`, kind: 'elixir' });
    return out;
  }

  // Living cave mini-boss (used by the minimap) and the same boss while engaged (used by the HUD bar).
  getMiniboss(): Enemy | null {
    for (const e of this.enemies) {
      if (e.kind === 'golem' && e.alive) return e;
    }
    return null;
  }

  getEngagedMiniboss(): Enemy | null {
    if (this.mode !== 'playing' || this.player.dead) return null;
    const m = this.getMiniboss();
    if (!m) return null;
    const p = this.player;
    return p.x > HOME_X0 + 59 && p.x < HOME_X0 + 70 && Math.abs(m.x - p.x) < 9.5 && Math.abs(m.y - p.y) < 6 ? m : null;
  }

  get overlayOpen(): boolean {
    return this.mode === 'workshop' || this.mode === 'paused' || this.mode === 'help' || this.mode === 'victory'
      || this.mode === 'inventory' || this.mode === 'chest' || this.mode === 'map' || this.mode === 'cheat';
  }

  getPrompt(): PromptInfo | null {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return null;
    if (this.bossFightActive) return null;
    const candidates = this.interactionCandidates();
    return candidates.length > 0 ? candidates[0].prompt : null;
  }

  // Everything the player can use with E nearby, nearest first (shared by the prompt and the key handler).
  private interactionCandidates(): { d: number; prompt: PromptInfo; run: () => void }[] {
    const p = this.player;
    const out: { d: number; prompt: PromptInfo; run: () => void }[] = [];
    const nearFloor = Math.abs(p.y - SPAWN_Y) < 2.2;
    if (nearFloor && Math.abs(p.x - KAELEN_X) < 1.4) {
      out.push({ d: Math.abs(p.x - KAELEN_X), prompt: { key: 'E', text: 'Kaelen, the Ashen Smith — open Refinement' }, run: () => this.openWorkshop('refine') });
    }
    if (nearFloor && Math.abs(p.x - CRAFTING_TABLE_X) < 1.5) {
      out.push({ d: Math.abs(p.x - CRAFTING_TABLE_X), prompt: { key: 'E', text: 'Crafting Table — forge weapons, pickaxes & skills' }, run: () => this.openWorkshop('table', 'sword', true) });
    }
    if (nearFloor && Math.abs(p.x - ELARA_X) < 1.4) {
      out.push({ d: Math.abs(p.x - ELARA_X), prompt: { key: 'E', text: 'Elara, the Void-Weaver — open Attunement' }, run: () => this.openWorkshop('attune') });
    }
    if (nearFloor && Math.abs(p.x - MEDIUM_X) < 1.4) {
      out.push({ d: Math.abs(p.x - MEDIUM_X), prompt: { key: 'E', text: 'The Nameless Medium — open Soul Transference' }, run: () => this.openWorkshop('souls') });
    }
    if (nearFloor && Math.abs(p.x - POT_X) < 1.5) {
      out.push({ d: Math.abs(p.x - POT_X), prompt: { key: 'E', text: 'Cooking Pot — cook food & brew elixirs' }, run: () => this.openWorkshop('provisions') });
    }
    if (nearFloor && Math.abs(p.x - ALEMBIC_X) < 1.5) {
      out.push({ d: Math.abs(p.x - ALEMBIC_X), prompt: { key: 'E', text: 'Alchemy Table — brew elixirs & cook food' }, run: () => this.openWorkshop('provisions') });
    }
    if (nearFloor && Math.abs(p.x - FISHING_NPC_X) < 1.5) {
      out.push({ d: Math.abs(p.x - FISHING_NPC_X), prompt: { key: 'E', text: 'Old Brine, the Tidecaller — fishing trials & rods' }, run: () => this.openWorkshop('fishing', 'sword', false, true) });
    }
    const fire = this.world.campfireNear(p.x, p.y + 0.4, 1.9);
    if (fire) {
      out.push({ d: Math.hypot(p.x - fire.x, p.y + 0.4 - fire.y), prompt: { key: 'E', text: 'Rest at the Campfire — full heal, Well Fed & save' }, run: () => this.restAtCampfire() });
    }
    const chest = this.world.nearestTile(p.x, p.y + 0.4, 2.0, Tile.Chest);
    if (chest) {
      out.push({ d: Math.hypot(p.x - chest.x, p.y + 0.4 - chest.y), prompt: { key: 'E', text: 'Open Storage Chest' }, run: () => this.openChest(chest.key) });
    }
    const treasure = this.world.nearestTile(p.x, p.y + 0.4, 2.0, Tile.Treasure);
    if (treasure) {
      const d = Math.hypot(p.x - treasure.x, p.y + 0.4 - treasure.y);
      if (this.vaultChestLocked(treasure.key)) {
        out.push({ d, prompt: { text: 'The Deepstone Golem guards this chest', locked: true }, run: () => {} });
      } else {
        out.push({ d, prompt: { key: 'E', text: 'Open Treasure Chest' }, run: () => this.openChest(treasure.key) });
      }
    }
    // Sun Throne: wakes the Desert King once the Bloom has begun and the outer-biome relics are forged.
    if (this.atSunThrone() && !this.king.isFightActive()) {
      const dx = Math.abs(p.x - DESERT_THRONE_X);
      if (this.state.flags.desertKingDefeated) {
        out.push({ d: dx, prompt: { text: 'The Sun Throne rests beneath living glass. Its King is gone.', locked: true }, run: () => {} });
      } else {
        const sealed = this.throneSealReason();
        if (sealed) out.push({ d: dx, prompt: { text: sealed, locked: true }, run: () => {} });
        else out.push({ d: dx, prompt: { key: 'E', text: 'Wake the Desert King — the Sunken Court will seal' }, run: () => this.offerKing() });
      }
    }
    // Sky Gates (surface to Zenith) and Descent Runes (Zenith to surface), one pair per biome.
    const here = this.computeArea(p.x, p.y);
    for (const g of this.world.skyGates) {
      const dx = Math.abs(p.x - (g.col + 0.5));
      if (here.band === 'surface' && dx < 1.6 && Math.abs(p.y - rowTopY(this.world.surfaceRows[g.col])) < 3.2) {
        out.push({
          d: dx + 0.4,
          prompt: { key: 'E', text: `Sky Gate — ascend to the Zenith above ${biomeById(g.biome).name}` },
          run: () => this.useSkyGate(g.col, true),
        });
      }
      const rdx = Math.abs(p.x - (g.landingCol + 0.5));
      if (here.band === 'zenith' && rdx < 1.8 && Math.abs(p.y - rowTopY(g.landingRow)) < 2.6) {
        out.push({
          d: rdx + 0.4,
          prompt: { key: 'E', text: 'Descent Rune — return to the surface' },
          run: () => this.useSkyGate(g.col, false),
        });
      }
    }
    out.sort((a, b) => a.d - b.d);
    return out;
  }

  getTileTip(): TileTipInfo | null {
    if (this.mode !== 'playing' || this.player.dead || this.pendingVictory) return null;
    const p = this.player;
    const { col, row, wx, wy } = this.mouseCell();
    if (!this.world.isInside(col, row) || wy < 0 || wy > WORLD_H) return null;
    const held = this.heldSlot;
    const slot = held?.key ?? null;
    const mx = this.input.mouse.x;
    const my = this.input.mouse.y;
    if (slot !== null && isPickaxeKey(slot)) {
      const tile = this.world.getTile(col, row);
      // Giant mushrooms: hovering the stem or cap shows the mine time.
      if (tile === Tile.Air) {
        const shroom = this.world.mushroomAt(wx, wy);
        if (shroom) {
          const mx = shroom.col + 0.5, my = shroom.baseY + shroom.height * 0.62;
          const distOk = Math.hypot(mx - p.centerX, my - p.centerY) <= 5.7;
          const stats = this.pickaxeStats(slot);
          const secs = breakSeconds(stats, 0.5) / (1 + sumAffix(this.state.sword, 'miningPct') / 100);
          return { x: mx, y: my, text: 'Giant Mushroom', hard: distOk ? `Hold to mine · ${secs.toFixed(2)}s` : 'Out of reach', blocked: !distOk };
        }
        return null;
      }
      if (tile === Tile.Treasure) {
        const tx = col + 0.5, ty = rowCenterY(row);
        const distOk = Math.hypot(tx - p.centerX, ty - p.centerY) <= 5.7;
        const chest = findChest(this.state.chests, tileKey(col, row));
        const empty = chest !== undefined && chestUsed(chest.slots) === 0;
        if (!distOk) return { x: mx, y: my, text: TILE_NAMES[tile], hard: 'Out of reach', blocked: true };
        if (!empty) return { x: mx, y: my, text: TILE_NAMES[tile], hard: 'Open with E and take the items out first', blocked: true };
        return { x: mx, y: my, text: TILE_NAMES[tile], hard: 'Break to pick up the Storage Chest', blocked: false };
      }
      if (isUnbreakableTile(tile)) {
        return { x: mx, y: my, text: TILE_NAMES[tile], hard: tile === Tile.Magma ? 'Too hot to mine' : 'Cannot be mined', blocked: true };
      }
      const stats = this.pickaxeStats(slot);
      const hard = TILE_HARDNESS[tile] ?? 0;
      const tooHard = stats.power < hard;
      const cx = col + 0.5, cy = rowCenterY(row);
      const distOk = Math.hypot(cx - p.centerX, cy - p.centerY) <= 5.7;
      const secs = breakSeconds(stats, hard) / (1 + sumAffix(this.state.sword, 'miningPct') / 100);
      let hardText = '';
      if (tooHard) {
        const better = pickaxeForHardness(hard);
        hardText = better ? `Needs Power ${hard} — forge the ${better.name}` : `Requires Power ${hard}`;
      }
      else if (!distOk) hardText = 'Out of reach';
      else if (BG_TILES[tile]) hardText = `Hold to chop · ${secs.toFixed(2)}s`;
      else hardText = `Power ${hard} · ${secs.toFixed(2)}s to break`;
      return { x: mx, y: my, text: TILE_NAMES[tile], hard: hardText, blocked: tooHard || !distOk };
    }
    const rod = slot ? rodDefFor(slot) : null;
    if (rod) {
      const tile = this.world.getTile(col, row);
      if (tile !== Tile.Water) return { x: mx, y: my, text: rod.name, hard: 'Aim at water to cast', blocked: true };
      const distOk = Math.hypot(col + 0.5 - p.centerX, rowCenterY(row) - p.centerY) <= rod.range;
      const pool = FISHING_POOL_LABEL[poolForCell(col, row)];
      if (!distOk) return { x: mx, y: my, text: rod.name, hard: `Out of cast range (${rod.range} tiles)`, blocked: true };
      if (this.fishPhase === 'bite') return { x: mx, y: my, text: rod.name, hard: 'Press LMB or Space to hook!', blocked: false };
      if (this.fishPhase === 'wait') return { x: mx, y: my, text: rod.name, hard: 'Waiting for a bite…', blocked: false };
      return { x: mx, y: my, text: rod.name, hard: `LMB: cast into ${pool}`, blocked: false };
    }
    const seedKind = slot ? SEED_CROP[slot] : undefined;
    if (seedKind) {
      let pc = col, pr = row;
      if (this.isSoilTile(this.world.getTile(pc, pr))) pr -= 1;
      if (!this.world.isInside(pc, pr)) return null;
      const sx = pc + 0.5, sy = rowCenterY(pr);
      if (Math.hypot(sx - p.centerX, sy - p.centerY) > 7.6) return { x: mx, y: my, text: 'Plant seeds', hard: 'Out of reach', blocked: true };
      if (this.cropAt(pc, pr)) return { x: mx, y: my, text: 'Plant seeds', hard: 'A crop is growing there', blocked: true };
      if (this.world.getTile(pc, pr) !== Tile.Air || !this.isSoilTile(this.world.getTile(pc, pr + 1))) {
        return { x: mx, y: my, text: 'Plant seeds', hard: 'Needs empty space above soil', blocked: true };
      }
      if (this.world.isReservedCell(pc, pr)) return { x: mx, y: my, text: 'Plant seeds', hard: 'Reserved ground', blocked: true };
      const count = held && held.key === slot ? held.count : 0;
      return { x: mx, y: my, text: `Plant ${seedKind === 'glowherb' ? 'Glowherb' : 'Ember Cap'}`, hard: `×${count}` };
    }
    const info = this.buildSlotInfo(slot);
    if (!info) return null;
    const existing = this.world.getTile(col, row);
    if (info.tile === Tile.Rope && existing === Tile.Rope) {
      const dest = this.ropeTarget(col, row);
      if (this.world.getTile(dest.col, dest.row) !== Tile.Air) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'No room below', blocked: true };
      if (Math.hypot(dest.col + 0.5 - p.centerX, rowCenterY(dest.row) - p.centerY) > 7.6) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Out of reach', blocked: true };
      const ropeCount = held && held.key === info.resKey ? held.count : 0;
      if (ropeCount <= 0) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'None left — craft more at the Crafting Table', blocked: true };
      return { x: mx, y: my, text: 'Place Rope', hard: `×${ropeCount}` };
    }
    if (existing !== Tile.Air) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: BG_TILES[existing] ? 'Chop the tree first' : 'Space occupied', blocked: true };
    if (this.world.isReservedCell(col, row)) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Reserved ground', blocked: true };
    const cx = col + 0.5, cy = rowCenterY(row);
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 7.6) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Out of reach', blocked: true };
    const count = held && held.key === info.resKey ? held.count : 0;
    if (count <= 0) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'None left — craft more at the Crafting Table', blocked: true };
    if (info.tile === Tile.Dirt && this.cellBlockedByBody(col, row)) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Blocked by a body', blocked: true };
    if (info.tile === Tile.Rope && !this.ropeAttached(col, row)) return { x: mx, y: my, text: TILE_NAMES[info.tile], hard: 'Must touch a block or rope', blocked: true };
    return { x: mx, y: my, text: `Place ${TILE_NAMES[info.tile]}`, hard: `×${count}` };
  }

  private showZoneBanner(zone: Zone): void {
    const bloom = this.state.flags.bloom;
    if (zone === 'sanctuary') {
      if (bloom) this.ui.showAreaBanner('SANCTUARY', 'EMBER IN THE BLOOM', 'Warmth endures at the edge of the wilds');
      else this.ui.showAreaBanner('SANCTUARY', 'THE LAST CAMPFIRE', 'Kaelen and Elara keep the old forge alive');
    } else if (zone === 'wilds') {
      if (bloom) this.ui.showAreaBanner('VERDANT WILDS', 'THE BLOOMING WILDS', 'Blossoms glow across the wide wilds');
      else this.ui.showAreaBanner('VERDANT WILDS', 'THE OVERGROWN PATH', 'Gear nodes glint beneath the hills — fell trees, mine ore, refine');
    }
  }

  // ---------- Sky Gates & surface hazards ----------

  private resetHazards(): void {
    this.hazardKind = null;
    this.hazardTimeLeft = 0;
    this.hazardCooldown = 12;
    this.hazardDamageTimer = 0;
    this.hazardFxTimer = 0;
    this.gravityWell = null;
    this.fx.hideGravityWell();
  }

  // Teleports between a surface Sky Gate and its Zenith landing island (Descent Rune returns).
  private useSkyGate(col: number, ascend: boolean): void {
    const g = this.world.skyGates.find((s) => s.col === col);
    if (!g) return;
    const p = this.player;
    const fromX = p.x, fromY = p.y + 0.45;
    // Ascend to the Descent Rune on the gate island; descend to the Sky Gate on the surface.
    const toX = ascend ? g.landingCol + 0.5 : g.col + 0.5;
    const toY = ascend ? rowTopY(g.landingRow) + 0.02 : rowTopY(this.world.surfaceRows[g.col]) + 0.02;
    this.fx.ring(fromX, fromY, '#7ff7ff', 2.4, 0.5, 0.9);
    this.fx.burst(fromX, fromY, { count: 18, colors: ['#7ff7ff', '#c7ffff', '#ffffff'], speed: 5, life: 0.55, size: 0.2, gravity: -2 });
    p.x = toX;
    p.y = toY;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    p.invuln = Math.max(p.invuln, 0.9);
    const ring = ascend ? '#bfe0ff' : '#ffd36b';
    this.fx.ring(toX, toY + 0.45, ring, 2.4, 0.55, 0.9);
    this.fx.ring(toX, toY + 0.45, '#ffffff', 1.4, 0.4, 0.8);
    this.fx.burst(toX, toY + 0.5, { count: 20, colors: [ring, '#ffffff', '#dff6ff'], speed: 5.5, life: 0.6, size: 0.2, gravity: -1.6 });
    this.audio.sfx('teleport');
    this.snapCameraNext = true;
    this.bannerKey = '';
    this.updateArea(0, true);
    const name = biomeById(g.biome).name;
    this.ui.toast(ascend
      ? `Sky Gate — you ascend to the Zenith above ${name}. Low gravity; step on the Descent Rune to return.`
      : 'Descent Rune — you return to the surface.', 'info', 3400);
    // Light the arrival point now so the save written below already includes it.
    this.revealAtPlayer(true);
    this.saveGame(false);
  }

  // Outer-biome weather: Glass Storm and Toxic Spores hurt when exposed, the Blizzard shoves,
  // and the Astral Scar opens a Gravity Well that drags the player toward it.
  private updateHazards(dt: number, control: boolean): void {
    const p = this.player;
    // Hidden by default; the gravity branch below shows it again for as long as the well is open.
    this.fx.hideGravityWell();
    const area = this.computeArea(p.x, p.y);
    const b = biomeById(area.biome);
    const eligible = area.band === 'surface' && b.hazard !== null && control && !p.dead && !this.bossFightActive;
    if (!eligible) {
      if (this.hazardTimeLeft > 0) {
        this.hazardTimeLeft = 0;
        this.hazardKind = null;
        this.gravityWell = null;
      }
      // A short rest before the next storm when the player comes back up to the surface.
      this.hazardCooldown = Math.max(this.hazardCooldown, 7);
      return;
    }
    const kind = b.hazard as HazardKind;
    if (this.hazardTimeLeft <= 0) {
      this.hazardCooldown -= dt;
      if (this.hazardCooldown <= 0) {
        this.hazardKind = kind;
        this.hazardTimeLeft = 5.5;
        this.hazardCooldown = 24 + Math.random() * 12;
        this.hazardDamageTimer = 0.7;
        this.hazardFxTimer = 0;
        this.hazardWindDir = Math.random() < 0.5 ? 1 : -1;
        if (kind === 'gravity') {
          const side = p.facing > 0 ? 1 : -1;
          this.gravityWell = { x: p.x + side * (2.6 + Math.random() * 1.8), y: p.y + 3.4 };
          this.fx.ring(this.gravityWell.x, this.gravityWell.y, '#ff8cec', 3.4, 0.75, 0.9);
          this.audio.sfx('teleport');
        } else if (kind === 'blizzard') {
          this.audio.sfx('dash');
        } else {
          this.audio.sfx('hit');
        }
        // Relics that soften a hazard say so when it starts.
        const relic = equippedRelics(this.state.accessories);
        let toastText = b.hazardToast;
        let toastTone: 'danger' | 'good' = 'danger';
        if (kind === 'sandstorm' && hasRelic(relic, 'cinderBand')) toastText = 'Glass Storm! The Cinder Band halves the shards. Solid cover blocks them fully.';
        else if (kind === 'spores' && hasRelic(relic, 'sporewardCrown')) { toastText = 'Toxic Spores wash over you — the Sporeward Crown keeps them out.'; toastTone = 'good'; }
        else if (kind === 'blizzard' && hasRelic(relic, 'rimeglassCharm')) toastText = 'Blizzard! The Rimeglass Charm holds your footing.';
        else if (kind === 'gravity' && hasRelic(relic, 'voidpulseLens')) toastText = 'A gravity well tears open nearby — the Voidpulse Lens dulls its pull.';
        this.ui.toast(toastText, toastTone, 3400);
      }
      return;
    }
    this.hazardTimeLeft -= dt;
    if (this.hazardTimeLeft <= 0) {
      this.hazardKind = null;
      this.gravityWell = null;
    }
    const col = clamp(Math.floor(p.x), 0, WORLD_W - 1);
    const row = yToRow(p.y + 0.9);
    const sheltered = this.world.hasRoof(col, row, 6);
    this.hazardFxTimer -= dt;
    // The gravity well animates itself; only the particle hazards use this emit timer.
    const emit = kind !== 'gravity' && this.hazardFxTimer <= 0;
    if (emit) this.hazardFxTimer = kind === 'blizzard' ? 0.05 : 0.09;
    if (kind === 'sandstorm') {
      if (emit) this.fx.trail(p.x - this.hazardWindDir * (1.5 + Math.random() * 3), p.y + Math.random() * 1.8, '#ffc46b', 0.2, 0.45);
      this.hazardDamageTimer -= dt;
      if (this.hazardDamageTimer <= 0 && !sheltered) {
        this.hazardDamageTimer = 0.6;
        // The Cinder Band relic halves Glass Storm damage.
        const res = p.takeDamage(hasRelic(equippedRelics(this.state.accessories), 'cinderBand') ? 1.5 : 3, p.x + this.hazardWindDir);
        if (res === 'hit') this.fx.number(p.x, p.y + 1.3, 'Glass Storm', '#ffc46b', 0.32);
      }
    } else if (kind === 'spores') {
      if (emit) this.fx.trail(p.x + (Math.random() - 0.5) * 3, p.y + Math.random() * 1.8, '#9fe85a', 0.22, 0.5);
      this.hazardDamageTimer -= dt;
      if (this.hazardDamageTimer <= 0 && !sheltered) {
        this.hazardDamageTimer = 0.6;
        // The Sporeward Crown relic makes the player immune to Toxic Spores.
        if (!hasRelic(equippedRelics(this.state.accessories), 'sporewardCrown')) {
          const res = p.takeDamage(3, p.x);
          if (res === 'hit') this.fx.number(p.x, p.y + 1.3, 'Toxic Spores', '#9fe85a', 0.32);
        }
      }
    } else if (kind === 'blizzard') {
      // The gale slides the player sideways: a light drift on rock, a strong shove on slick ice.
      // A direct slide (not a velocity push) keeps it steady against ground friction; solid walls stop it.
      // The Rimeglass Charm relic removes the ice grip and cuts the shove to 30%.
      const rime = hasRelic(equippedRelics(this.state.accessories), 'rimeglassCharm');
      const ice = !rime && this.world.isSlipperyAt(p.x, p.y);
      const push = (sheltered ? 0.3 : 1) * (rime ? 0.3 : 1);
      const slide = this.hazardWindDir * (ice ? 5.5 : 1.6) * push * dt;
      const nx = p.x + slide;
      if (!this.world.solidRect(nx - p.hw, p.y + 0.05, p.hw * 2, p.h - 0.1)) {
        p.x = clamp(nx, 1.25, WORLD_W - 1.25);
      }
      if (emit) this.fx.trail(p.x - this.hazardWindDir * (2 + Math.random() * 3), p.y + Math.random() * 2, '#dff2ff', 0.18, 0.4);
    } else if (kind === 'gravity' && this.gravityWell) {
      const g = this.gravityWell;
      this.fx.showGravityWell(g.x, g.y, dt);
      const dx = g.x - p.x;
      const dy = g.y - p.centerY;
      const d = Math.hypot(dx, dy);
      if (d > 0.6 && d < 9.5) {
        // Strong enough to overcome ground friction near the well, so it visibly drags and lifts the player.
        // The Voidpulse Lens relic cuts the pull to 30%.
        const pull = (1 - d / 9.5) * (hasRelic(equippedRelics(this.state.accessories), 'voidpulseLens') ? 0.3 : 1);
        p.vx = clamp(p.vx + (dx / d) * 190 * pull * dt, -13, 13);
        p.vy = clamp(p.vy + (dy / d) * 110 * pull * dt, -14, 11);
      }
    }
  }

  // ---------- Interact / services ----------

  private tryInteract(): void {
    if (this.pendingVictory || this.bossFightActive) return;
    const cands = this.interactionCandidates();
    if (cands.length > 0) cands[0].run();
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

  // First open of a world treasure chest: its gold, stones and orbs go to the wallet with a world
  // effect, and the returned line is shown inside the chest overlay so the player sees the gain.
  private grantTreasureWallet(cfg: TreasureDef, col: number, row: number): string {
    const res = this.state.resources;
    const cx = col + 0.5;
    const cy = rowCenterY(row);
    res.gold += cfg.gold;
    res.stones += cfg.stones;
    const orbNames: string[] = [];
    for (const orb of ORB_WALLET) {
      const n = cfg.orbs[orb] ?? 0;
      if (n <= 0) continue;
      this.state.orbs[orb] += n;
      orbNames.push(n > 1 ? `${n} ${ORB_INFO[orb].name}s` : ORB_INFO[orb].name);
    }
    this.fx.ring(cx, cy, '#ffd36b', 2.7, 0.55, 0.95);
    this.fx.ring(cx, cy, '#8ff7ff', 1.7, 0.4, 0.85);
    this.fx.burst(cx, cy, { count: 28, colors: ['#ffd36b', '#fff3c4', '#8ff7ff', '#ffffff'], speed: 6.5, life: 0.7, size: 0.22, gravity: 3 });
    this.fx.number(cx, cy + 0.7, `+${formatNumber(cfg.gold)} gold`, '#ffd36b', 0.5);
    const parts = [`${formatNumber(cfg.gold)} gold`];
    if (cfg.stones > 0) {
      this.fx.number(cx, cy + 1.08, `+${cfg.stones} Refinement Stone${cfg.stones === 1 ? '' : 's'}`, '#bfe9ff', 0.38);
      parts.push(`${cfg.stones} Refinement Stone${cfg.stones === 1 ? '' : 's'}`);
    }
    for (const name of orbNames) parts.push(name);
    this.audio.sfx('star');
    if (orbNames.length > 0) this.audio.sfx('orb');
    this.addShake(0.18);
    return `Added to your wallet: ${parts.join(', ')}. The chest holds the items — take them out.`;
  }

  // True once a world treasure chest has been opened (it may still hold items, or be broken).
  treasureOpened(col: number, row: number): boolean {
    return this.world.getTile(col, row) !== Tile.Treasure
      || findChest(this.state.chests, tileKey(col, row)) !== undefined;
  }

  // Uses Warden's Awakening from the selected hotbar slot: it is consumed and the Overgrown
  // Warden appears at the player's position, anywhere in the world.
  private useAwakening(): void {
    const idx = clamp(this.state.selectedSlot, 0, HOTBAR_SIZE - 1);
    const stack = this.state.hotbar[idx];
    if (!stack || stack.key !== 'awakening' || stack.count <= 0) return;
    if (this.state.flags.wardenDefeated) {
      this.audio.sfx('click');
      this.ui.toast('The Overgrown Warden has already fallen. The Awakening is not needed.', 'info', 2400);
      return;
    }
    if (this.boss.state !== 'dormant') {
      this.audio.sfx('click');
      this.ui.toast('The Overgrown Warden is already awake!', 'info', 2000);
      return;
    }
    if (!this.ensureSwordOnHotbar()) {
      this.audio.sfx('click');
      this.ui.toast('You have no weapon in your pack or on the hotbar. Take one from storage before summoning the Warden.', 'danger', 3600);
      return;
    }
    this.consumeHeld(1);
    const p = this.player;
    const groundY = this.world.floorBelow(p.x, p.y + 0.05, 24) ?? p.y;
    const swordIdx = this.activeWeaponHotbarIndex();
    const heldKey = this.heldSlot?.key ?? null;
    if (!(heldKey !== null && isWeaponId(heldKey)) && !(heldKey !== null && isPickaxeKey(heldKey)) && swordIdx >= 0) this.selectSlot(swordIdx);
    this.audio.sfx('click');
    this.input.reset();
    this.useCooldown = 0;
    this.boss.startFight(this.bossHooks, p.x, groundY);
  }

  // Uses the Engine Sigil from the selected hotbar slot: it is consumed and The World Engine
  // appears at the player's position, anywhere in the world.
  private useEngineSigil(): void {
    const idx = clamp(this.state.selectedSlot, 0, HOTBAR_SIZE - 1);
    const stack = this.state.hotbar[idx];
    if (!stack || stack.key !== 'engineSigil' || stack.count <= 0) return;
    if (this.state.flags.worldEngineDefeated) {
      this.audio.sfx('click');
      this.ui.toast('The World Engine is silent. The Sigil is not needed.', 'info', 2400);
      return;
    }
    if (this.engine.state !== 'dormant') {
      this.audio.sfx('click');
      this.ui.toast('The World Engine is already awake!', 'info', 2000);
      return;
    }
    if (!this.ensureSwordOnHotbar()) {
      this.audio.sfx('click');
      this.ui.toast('You have no weapon in your pack or on the hotbar. Take one from storage before summoning the Engine.', 'danger', 3600);
      return;
    }
    this.consumeHeld(1);
    const p = this.player;
    const groundY = this.world.floorBelow(p.x, p.y + 0.05, 24) ?? p.y;
    const swordIdx = this.activeWeaponHotbarIndex();
    const heldKey = this.heldSlot?.key ?? null;
    if (!(heldKey !== null && isWeaponId(heldKey)) && !(heldKey !== null && isPickaxeKey(heldKey)) && swordIdx >= 0) this.selectSlot(swordIdx);
    this.audio.sfx('click');
    this.input.reset();
    this.useCooldown = 0;
    this.engine.startFight(this.engineHooks, p.x, groundY);
  }

  // ---------- Combat: sword ----------

  private handleWeapon(stats: SwordStats): void {
    const p = this.player;
    const def = weaponDef(this.state.sword.id);
    const shadowReady = !!stats.keystones.shadowDance && this.time <= this.shadowUntil;
    if (def.kind === 'melee') {
      if (this.input.mouse.left) p.tryAttack(stats.interval, this.bossFightActive);
      if (p.consumeSwingHit()) {
        const hit = this.resolveSwordHit(stats, shadowReady);
        if (hit && shadowReady) this.shadowUntil = -1;
      }
      return;
    }
    if (def.kind === 'shot') {
      if (!this.input.mouse.left) return;
      if (!p.tryAttack(stats.interval, false)) return;
      if (this.fireWeaponShot(stats) && shadowReady) this.shadowUntil = -1;
      return;
    }
    if (def.kind === 'minion') {
      if (!this.input.mouse.leftPressed || !p.tryAttack(stats.interval, false)) return;
      this.arsenal.spawnMinion({
        x: p.x - p.facing * 1.2, y: p.y + 1.3, damage: stats.summonDamage, critChance: stats.critChance,
        duration: stats.summonDuration, interval: stats.summonInterval, range: def.summonRange ?? 9,
        color: def.color, pact: !!stats.keystones.sacrificialPact,
      });
      this.audio.sfx('orb');
      this.fx.ring(p.x, p.y + 0.5, def.color, 1.6, 0.4, 0.85);
      this.fx.burst(p.x - p.facing * 1.2, p.y + 1.3, { count: 10, colors: [def.color, '#ffffff'], speed: 4, life: 0.35, size: 0.15 });
      this.fx.number(p.x, p.y + 1.5, 'MINION', def.color, 0.4);
      return;
    }
    if (def.kind === 'turret') {
      if (!this.input.mouse.leftPressed || !p.tryAttack(stats.interval, false)) return;
      const tx = p.x + p.facing * 1.1;
      const gy = this.world.floorBelow(tx, p.y + 0.6, 6) ?? p.y;
      this.arsenal.placeTurret({
        x: tx, y: gy, damage: stats.turretDamage, critChance: stats.critChance,
        duration: stats.turretDuration, interval: stats.turretInterval, range: def.turretRange ?? 12,
        color: def.color, explode: !!stats.keystones.overclock,
      });
      this.audio.sfx('place');
      this.fx.ring(tx, gy + 0.4, def.color, 1.4, 0.35, 0.85);
      this.fx.number(p.x, p.y + 1.5, 'TURRET', def.color, 0.4);
    }
  }

  // Fires the equipped shot weapon (Bow, Gun, Staff, Tome, Throwing) toward the mouse cursor.
  private fireWeaponShot(stats: SwordStats): boolean {
    const p = this.player;
    const def = weaponDef(this.state.sword.id);
    const cost = stats.manaCost;
    if (cost > 0) {
      if (this.mana < cost) {
        if (stats.keystones.manaSiphon && p.hp > cost + 1) {
          p.hp = Math.max(1, p.hp - cost);
          this.fx.number(p.x, p.y + 1.3, `-${cost} HP`, '#ff9ec4', 0.42);
        } else {
          this.fx.number(p.x, p.y + 1.4, 'NO MANA', '#b28cff', 0.4);
          this.audio.sfx('orbFail');
          return false;
        }
      } else {
        this.mana -= cost;
      }
    }
    const { wx, wy } = this.mouseWorld();
    const ox = p.x, oy = p.y + 0.55;
    let dx = wx - ox, dy = wy - oy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    p.face(dx >= 0 ? 1 : -1);
    const count = Math.max(1, Math.round(stats.projectiles));
    const split = !!stats.keystones.splitShot;
    const dmg = stats.damage * (split ? 0.7 : 1);
    const spread = def.spread ?? 0.07;
    const color = def.color;
    for (let i = 0; i < count; i++) {
      const a = count === 1 ? 0 : (i - (count - 1) / 2) * spread;
      const ca = Math.cos(a), sa = Math.sin(a);
      const speed = def.projSpeed ?? 16;
      this.arsenal.fireShot({
        x: ox + dx * 0.45, y: oy + dy * 0.45,
        vx: (dx * ca - dy * sa) * speed, vy: (dx * sa + dy * ca) * speed,
        damage: dmg, critChance: stats.critChance, gravity: def.projGravity ?? 0,
        life: def.projLife ?? 1.2, radius: def.projRadius ?? 0.18, color, rangeMult: stats.range,
      });
    }
    this.audio.sfx('shoot');
    this.fx.burst(ox + dx * 0.6, oy + dy * 0.6, { count: 5, colors: [color, '#ffffff'], speed: 3, life: 0.22, size: 0.12, angle: Math.atan2(dy, dx), spread: 0.5 });
    return true;
  }

  // Bosses and the Desert King as targets for the player's shots, minion and turrets.
  private weaponExtras(): ExtraTarget[] {
    const out: ExtraTarget[] = [];
    if (this.bossFightActive && this.boss.state !== 'dormant' && this.boss.state !== 'dead') {
      out.push({
        x: this.boss.x, y: this.boss.y, r: 1.5,
        hit: (dmg, crit, x, y) => {
          const b = this.boss.tryMelee(x - 0.05, x + 0.05, y - 0.05, y + 0.05);
          if (!b) return 0;
          return this.boss.takeDamage(dmg, b.weak, crit, this.bossHooks).dealt;
        },
      });
    }
    if (this.king.isFightActive()) {
      out.push({
        x: this.king.x, y: DESERT_ARENA_GROUND_Y + 2.4, r: 1.7,
        hit: (dmg, crit, x, y) => {
          const b = this.king.tryMelee(x - 0.05, x + 0.05, y - 0.05, y + 0.05);
          if (!b) return 0;
          return this.king.takeDamage(dmg, b.weak, crit, this.kingHooks).dealt;
        },
      });
    }
    if (this.engine.isFightActive()) {
      out.push({
        x: this.engine.x, y: this.engine.y, r: 1.9,
        hit: (dmg, crit, x, y) => {
          const b = this.engine.tryMelee(x - 0.05, x + 0.05, y - 0.05, y + 0.05);
          if (!b) return 0;
          return this.engine.takeDamage(dmg, b.weak, crit, this.engineHooks).dealt;
        },
      });
    }
    return out;
  }

  private resolveSwordHit(stats: SwordStats, forcedCrit = false): boolean {
    const p = this.player;
    const dir = p.facing;
    const reach = stats.range;
    const x0 = dir > 0 ? p.x - 0.1 : p.x - reach;
    const x1 = dir > 0 ? p.x + reach : p.x + 0.1;
    const y0 = p.y - 0.4;
    const y1 = p.y + 1.95;
    let hitAny = false;
    const struck: Enemy[] = [];

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ex0 = e.x - e.hw, ex1 = e.x + e.hw;
      const ey0 = e.y, ey1 = e.y + e.h;
      if (x1 < ex0 || x0 > ex1 || y1 < ey0 || y0 > ey1) continue;
      const crit = forcedCrit || Math.random() < stats.critChance;
      const dmg = e.previewDamage(stats.damage, crit);
      e.takeDamage(stats.damage, dir, crit, this.enemyCtx);
      this.fx.number(e.x, e.y + e.h + 0.62, crit ? `${dmg}!` : `${dmg}`, crit ? '#ffe08a' : '#ffffff', crit ? 0.7 : 0.56, crit);
      this.fx.burst(e.x, e.y + e.h * 0.6, {
        count: crit ? 12 : 8, colors: crit ? ['#ffffff', '#ffd36b', '#ffe9b8'] : ['#ffffff', '#9ff7ff'],
        speed: 5, life: 0.3, size: 0.17, angle: dir > 0 ? 0 : Math.PI, spread: 1.9,
      });
      this.audio.sfx(crit ? 'crit' : 'hit');
      // Every hit freezes the world for a moment and kicks the camera: this is what makes a hit feel heavy.
      this.addHitstop(crit ? 0.06 : 0.03);
      this.addShake(crit ? 0.3 : 0.17);
      hitAny = true;
      struck.push(e);
    }

    // Tesla Elixir: the first struck foe arcs lightning to up to three nearby creatures.
    if (this.teslaTimer > 0 && struck.length > 0) this.chainLightning(stats, struck);

    const b = this.boss.tryMelee(x0, x1, y0, y1);
    if (b) {
      const crit = forcedCrit || Math.random() < stats.critChance;
      const res = this.boss.takeDamage(stats.damage, b.weak, crit, this.bossHooks);
      if (res.dealt > 0) {
        const strong = b.weak || crit;
        this.fx.number(b.x, b.y + 0.55, strong ? `${res.dealt}!` : `${res.dealt}`, b.weak ? '#ffe08a' : '#ffffff', strong ? 0.76 : 0.62, strong);
        this.fx.burst(b.x, b.y, {
          count: b.weak ? 18 : 10, colors: ['#ffffff', '#7ff7ff', '#ffd36b'], speed: b.weak ? 8 : 6, life: 0.4, size: 0.22, angle: dir > 0 ? 0 : Math.PI, spread: 2.1,
        });
        if (b.weak) this.fx.number(b.x, b.y + 1.25, 'WEAK POINT', '#ffd36b', 0.42);
        this.audio.sfx(strong ? 'crit' : 'hit');
        this.addHitstop(strong ? 0.08 : 0.05);
        this.addShake(strong ? 0.3 : 0.18);
        hitAny = true;
      }
    }

    const kb = this.king.tryMelee(x0, x1, y0, y1);
    if (kb) {
      const crit = forcedCrit || Math.random() < stats.critChance;
      const res = this.king.takeDamage(stats.damage, kb.weak, crit, this.kingHooks);
      if (res.dealt > 0) {
        const strong = kb.weak || crit;
        this.fx.number(kb.x, kb.y + 0.55, strong ? `${res.dealt}!` : `${res.dealt}`, kb.weak ? '#ffe08a' : '#ffffff', strong ? 0.76 : 0.62, strong);
        this.fx.burst(kb.x, kb.y, {
          count: kb.weak ? 18 : 10, colors: ['#ffffff', '#ffd36b', '#9ff4ff'], speed: kb.weak ? 8 : 6, life: 0.4, size: 0.22, angle: dir > 0 ? 0 : Math.PI, spread: 2.1,
        });
        if (kb.weak) this.fx.number(kb.x, kb.y + 1.25, 'SUN DISC', '#ffd36b', 0.42);
        this.audio.sfx(strong ? 'crit' : 'hit');
        this.addHitstop(strong ? 0.08 : 0.05);
        this.addShake(strong ? 0.3 : 0.18);
        hitAny = true;
      }
    }

    const eb = this.engine.tryMelee(x0, x1, y0, y1);
    if (eb) {
      const crit = forcedCrit || Math.random() < stats.critChance;
      const res = this.engine.takeDamage(stats.damage, eb.weak, crit, this.engineHooks);
      if (res.dealt > 0) {
        const strong = eb.weak || crit;
        this.fx.number(eb.x, eb.y + 0.8, strong ? `${res.dealt}!` : `${res.dealt}`, eb.weak ? '#ffe08a' : '#ffffff', strong ? 0.76 : 0.62, strong);
        this.fx.burst(eb.x, eb.y, {
          count: eb.weak ? 18 : 10, colors: ['#ffffff', '#ffb15c', '#ffd36b'], speed: eb.weak ? 8 : 6, life: 0.4, size: 0.22, angle: dir > 0 ? 0 : Math.PI, spread: 2.1,
        });
        if (eb.weak) this.fx.number(eb.x, eb.y + 1.5, 'CORE', '#ffd36b', 0.42);
        this.audio.sfx(strong ? 'crit' : 'hit');
        this.addHitstop(strong ? 0.08 : 0.05);
        this.addShake(strong ? 0.3 : 0.18);
        hitAny = true;
      }
    }
    if (hitAny) {
      // Blood Oath keystone: melee hits heal a share of max HP.
      if (stats.lifestealPct > 0) {
        const heal = p.heal(Math.max(1, Math.round(p.maxHp * stats.lifestealPct / 100)));
        if (heal > 0) this.fx.number(p.x, p.y + 1.3, `+${heal}`, '#7fff9c', 0.42);
      }
    }
    return hitAny;
  }

  // ---------- Sandbox: pickaxe, mining, building ----------

  private tileColors(tile: Tile): string[] {
    switch (tile) {
      case Tile.Grass: return ['#48d7ae', '#2aa98a', '#b7ffd2'];
      case Tile.Dirt: return ['#8a5e46', '#6d4837', '#c99a75'];
      case Tile.Stone: return ['#7b8aa3', '#55627a', '#c6d2e3'];
      case Tile.Deepstone: return ['#4d5a8c', '#333c64', '#9fb0ea'];
      case Tile.CopperOre: return ['#e8945a', '#a85f32', '#ffd0a8'];
      case Tile.IronOre: return ['#d6a48c', '#9a7663', '#ffe0cc'];
      case Tile.AstralOre: return ['#6ff2ff', '#bdfbff', '#ffffff'];
      case Tile.GearOre: return ['#ffd36b', '#e2a13e', '#fff3c4'];
      case Tile.Log: return ['#a27250', '#7c5238', '#e0b48a'];
      case Tile.Leaves: return ['#59dcae', '#b8ffd0', '#2aa98a'];
      case Tile.Plank: return ['#e0b280', '#b8824f', '#ffe0b4'];
      case Tile.Vine: return ['#7fe07a', '#4cae52', '#d8ffc0'];
      case Tile.Rope: return ['#d9b98a', '#a67c4c', '#f6e0bc'];
      case Tile.Campfire: return ['#ffb14a', '#ff8533', '#ffe6a6'];
      case Tile.Chest: return ['#f0b56a', '#8a5a38', '#ffe6a6'];
      case Tile.Treasure: return ['#ffd36b', '#ffb14a', '#fff3c4'];
      case Tile.Sand: return ['#e8c47a', '#c99a52', '#fff0c4'];
      case Tile.Sandstone: return ['#c98f4a', '#9a6a32', '#f0c07a'];
      case Tile.Obsidian: return ['#2a2438', '#17121f', '#6a5a8c'];
      case Tile.Snow: return ['#eef6ff', '#c9dcf0', '#ffffff'];
      case Tile.Ice: return ['#bfeaff', '#7fc8e8', '#ffffff'];
      case Tile.Froststone: return ['#5f7f9c', '#40597a', '#a8c8e0'];
      case Tile.Mycelium: return ['#8a5cc0', '#5f3a8c', '#c9a0ff'];
      case Tile.MireStone: return ['#4f6a4a', '#354a36', '#8aa882'];
      case Tile.Voidstone: return ['#3a2f5c', '#241c40', '#8a78d8'];
      case Tile.CorruptedCrust: return ['#5c2c6a', '#3a1c48', '#b06ad8'];
      case Tile.SkyGrass: return ['#8fe8c8', '#5fc0a8', '#d8fff0'];
      case Tile.SkyStone: return ['#7a9ac0', '#54749c', '#c0dcf5'];
      case Tile.DemonBrick: return ['#5a2a2c', '#3a1a1e', '#a04a3a'];
      case Tile.Magma: return ['#ffb14a', '#ff6a2a', '#fff0b0'];
      case Tile.Water: return ['#5fb8e8', '#8fd8ff', '#ffffff'];
      case Tile.FireOre: return ['#ff8a2a', '#ffb056', '#ffe0a0'];
      case Tile.FrostOre: return ['#7fd0f5', '#b8ecff', '#ffffff'];
      case Tile.JungleOre: return ['#8fe05a', '#c8f590', '#f0ffd0'];
      case Tile.CorruptionShard: return ['#ff6ee0', '#ff9ee8', '#ffe0ff'];
      case Tile.StarMetal: return ['#ffd36b', '#ffe9a8', '#fffbe0'];
      case Tile.AbyssalOre: return ['#7a8cff', '#aab6ff', '#e0e6ff'];
      case Tile.IgnisOre: return ['#ff7e3a', '#ffb06a', '#fff0c0'];
      case Tile.Glass: return ['#9fe9f4', '#6cc4dc', '#ffffff'];
      case Tile.PrismaticShard: return ['#ffd9f2', '#9ff4ff', '#fff0b8'];
      case Tile.VoidIron: return ['#b06aff', '#e0c8ff', '#5a1ca0'];
      case Tile.StarMetalOre: return ['#ffe9a8', '#fffbe6', '#c89a3a'];
      default: return ['#ffffff'];
    }
  }

  // Tesla Elixir chain: arcs from the first struck enemy to up to three more within reach.
  private chainLightning(stats: SwordStats, struck: Enemy[]): void {
    const origin = struck[0];
    const fromX = origin.x, fromY = origin.y + origin.h * 0.6;
    const used = new Set<Enemy>(struck);
    const candidates = this.enemies
      .filter((e) => e.alive && !used.has(e))
      .map((e) => ({ e, d: Math.hypot(e.x - fromX, e.y + e.h * 0.5 - fromY) }))
      .filter((c) => c.d <= 5.0)
      .sort((a, b) => a.d - b.d);
    if (candidates.length === 0) return;
    const targets = candidates.slice(0, 3).map((c) => c.e);
    const dmg = stats.damage * 0.45;
    let px = fromX, py = fromY;
    for (const e of targets) {
      const ty = e.y + e.h * 0.6;
      const dealt = e.previewDamage(dmg, false);
      this.fx.beam(px, py, e.x, ty, '#9fe9ff', 0.2, 0.12);
      this.fx.ring(e.x, ty, '#9fe9ff', 1.3, 0.3, 0.85);
      this.fx.burst(e.x, ty, { count: 7, colors: ['#c8f6ff', '#8fd8ff', '#ffffff'], speed: 4, life: 0.3, size: 0.16 });
      e.takeDamage(dmg, e.x >= px ? 1 : -1, false, this.enemyCtx);
      this.fx.number(e.x, ty + 0.7, `${dealt}`, '#9fe9ff', 0.46);
      px = e.x; py = ty;
    }
    this.audio.sfx('shock');
    this.addShake(0.08);
  }

  // Hold LMB on a giant mushroom to mine it. It drops wood, planks and ember caps, then regrows.
  private mineMushroom(node: MushroomNode, stats: PickaxeStats, dt: number): void {
    const p = this.player;
    const cx = node.col + 0.5;
    const cy = node.baseY + node.height * 0.62;
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 5.8) { this.stopMining(); return; }
    const pct = 1 + sumAffix(this.state.sword, 'miningPct') / 100;
    const total = breakSeconds(stats, 0.5) / pct;
    if (!this.mining || !this.mining.shroom || this.mining.col !== node.col) {
      this.mining = { col: node.col, row: node.groundRow, progress: 0, total, shroom: true };
    } else {
      this.mining.total = total;
    }
    if (this.useCooldown <= 0) {
      p.playToolSwing();
      this.audio.sfx('mine');
      this.useCooldown = clamp(stats.interval * 0.45, 0.16, 0.34);
      this.fx.burst(cx, cy, {
        count: 3, colors: [node.capColor, node.capGlow, '#f6e9d6'], speed: 2.2, life: 0.3, size: 0.12, gravity: 7,
      });
    }
    this.mining.progress += dt;
    this.updateMineCrack();
    if (this.mining.progress < this.mining.total) return;
    this.harvestMushroom(node, stats);
    this.stopMining();
  }

  private harvestMushroom(node: MushroomNode, stats: PickaxeStats): void {
    const mult = stats.isAwakened ? 2 : 1;
    const wood = (3 + Math.round(node.height * 0.9)) * mult;
    const planks = (1 + Math.round(node.capR)) * mult;
    const caps = (node.height >= 4.5 ? 2 : 1) * mult;
    const cx = node.col + 0.5;
    const cy = node.baseY + node.height * 0.62;
    if (!this.inventoryFits([['wood', wood], ['planks', planks], ['embercap', caps]])) {
      this.fx.number(cx, cy + 0.4, 'INVENTORY FULL', '#ffb0b8', 0.4);
      this.notifyBagFull();
      return;
    }
    this.addItem('wood', wood);
    this.addItem('planks', planks);
    this.addItem('embercap', caps);
    node.alive = false;
    node.respawn = MUSHROOM_REGROW;
    node.grow = 1;
    node.group.visible = false;
    this.fx.burst(cx, node.baseY + node.height * 0.8, {
      count: 26, colors: [node.capColor, node.capGlow, '#fff2c4', '#e9dcc8'], speed: 7.5, life: 0.85, size: 0.24, gravity: 6,
    });
    this.fx.ring(cx, cy, node.capGlow, 2.6, 0.5, 0.8);
    this.fx.number(cx, cy + 0.8, `+${wood} Wood`, '#dcffb0', 0.5);
    this.fx.number(cx, cy + 1.35, `+${planks} Planks, +${caps} Ember Cap${caps === 1 ? '' : 's'}`, '#ffd36b', 0.42);
    this.audio.sfx('break');
    this.addShake(0.22);
    this.addHitstop(0.03);
    this.ui.toast(`Giant mushroom mined! +${wood} Wood, +${planks} Planks, +${caps} Ember Caps.`, 'good', 2400);
  }

  private stopMining(): void {
    this.mining = null;
    if (this.mineCrack) this.mineCrack.visible = false;
  }

  // Draws the crack overlay on the block being mined. The five stages show the break progress.
  private updateMineCrack(): void {
    if (!this.mining) { this.stopMining(); return; }
    const texs = getCrackTextures();
    if (!this.mineCrack) {
      const mat = new THREE.SpriteMaterial({
        map: texs[0], transparent: true, alphaTest: 0.05, depthWrite: false, toneMapped: false,
      });
      this.mineCrack = new THREE.Sprite(mat);
      this.mineCrack.scale.set(1, 1, 1);
      this.scene.add(this.mineCrack);
    }
    const ratio = clamp(this.mining.progress / Math.max(0.001, this.mining.total), 0, 0.999);
    const stage = Math.min(4, Math.floor(ratio * 5));
    const mat = this.mineCrack.material as THREE.SpriteMaterial;
    if (mat.map !== texs[stage]) { mat.map = texs[stage]; mat.needsUpdate = true; }
    this.mineCrack.visible = true;
    // Just in front of the tile face (tiles are 0.86 deep from z = -0.44), behind the player.
    if (this.mining.shroom) {
      const m = this.world.mushroomNodes.find((n) => n.col === this.mining!.col);
      const y = m ? m.baseY + m.height * 0.72 : rowCenterY(this.mining.row);
      this.mineCrack.position.set(this.mining.col + 0.5, y, 0.02);
      const sc = m ? Math.max(1, m.capR * 1.1) : 1;
      this.mineCrack.scale.set(sc, sc, 1);
    } else {
      this.mineCrack.position.set(this.mining.col + 0.5, rowCenterY(this.mining.row), 0.02);
      this.mineCrack.scale.set(1, 1, 1);
    }
  }

  // Hold LMB to mine. Each block takes time: harder blocks and lower tiers take longer.
  // Refinement (+0 to +9) only makes the pickaxe faster, never stronger.
  private handlePickaxe(key: PickaxeId, dt: number): void {
    const stats = this.pickaxeStats(key);
    const p = this.player;
    if (!this.input.mouse.left) { this.stopMining(); return; }
    const { col, row, wx, wy } = this.mouseCell();
    p.face(wx >= p.x ? 1 : -1);
    if (!this.world.isInside(col, row)) { this.stopMining(); return; }

    // Giant mushrooms of the Fungal Mire: mine the prop when the cursor is over its stem or cap.
    if (this.world.getTile(col, row) === Tile.Air) {
      const shroom = this.world.mushroomAt(wx, wy);
      if (shroom) { this.mineMushroom(shroom, stats, dt); return; }
    }

    const inReach = (c: number, r: number, maxDist: number): boolean => {
      return Math.hypot(c + 0.5 - p.centerX, rowCenterY(r) - p.centerY) <= maxDist;
    };
    const canBreak = (c: number, r: number, maxDist: number): Tile | null => {
      if (!this.world.isInside(c, r) || !inReach(c, r, maxDist)) return null;
      const t = this.world.getTile(c, r);
      if (t === Tile.Air || isUnbreakableTile(t)) return null;
      if (stats.power < (TILE_HARDNESS[t] ?? 0)) return null;
      return t;
    };

    const tile = canBreak(col, row, 5.8);
    if (!tile) {
      this.stopMining();
      const t = this.world.getTile(col, row);
      if (this.useCooldown <= 0 && t !== Tile.Air && !isUnbreakableTile(t) && inReach(col, row, 5.8)
        && stats.power < (TILE_HARDNESS[t] ?? 0)) {
        this.fx.number(col + 0.5, rowCenterY(row) + 0.2, 'TOO HARD', '#ffb0b8', 0.38);
        this.useCooldown = 0.6;
      }
      return;
    }

    const hardness = TILE_HARDNESS[tile] ?? 0;
    const pct = 1 + sumAffix(this.state.sword, 'miningPct') / 100;
    const total = breakSeconds(stats, hardness) / pct;
    if (!this.mining || this.mining.col !== col || this.mining.row !== row) {
      this.mining = { col, row, progress: 0, total };
    } else {
      this.mining.total = total;
    }

    // Swing the pickaxe on a steady beat while the block is under the cursor.
    if (this.useCooldown <= 0) {
      p.playToolSwing();
      this.audio.sfx('mine');
      this.useCooldown = clamp(stats.interval * 0.45, 0.16, 0.34);
      this.fx.burst(col + 0.5, rowCenterY(row), {
        count: 3, colors: ['#e6d2b0', '#b49a7a', '#8a7460'], speed: 2.2, life: 0.3, size: 0.12, gravity: 7,
      });
    }

    this.mining.progress += dt;
    this.updateMineCrack();
    if (this.mining.progress < this.mining.total) return;

    // The block gives way.
    let brokeAny = this.breakTile(col, row, stats);

    if (stats.isAwakened) {
      // 2x2 dig: anchor on the cursor quadrant.
      const left = wx >= col + 0.5 ? col : col - 1;
      const upper = wy >= rowCenterY(row) ? row - 1 : row;
      for (const [tc, tr] of [[left, upper], [left + 1, upper], [left, upper + 1], [left + 1, upper + 1]] as [number, number][]) {
        if (tc === col && tr === row) continue;
        const t = canBreak(tc, tr, 6.3);
        if (!t) continue;
        brokeAny = this.breakTile(tc, tr, stats) || brokeAny;
      }
    }

    void brokeAny;
    this.stopMining();
  }

  private fellTree(treeId: number, originCol: number, originRow: number): boolean {
    const cells = this.world.treeCells[treeId];
    if (!cells) return false;
    let logs = 0, leaves = 0;
    for (const idx of cells) {
      const c = idx % WORLD_W;
      const r = Math.floor(idx / WORLD_W);
      const t = this.world.getTile(c, r);
      if (t === Tile.Log) logs++;
      else if (t === Tile.Leaves) leaves++;
    }
    if (logs === 0 && leaves === 0) return false;
    const wood = logs * 5 + leaves * 1;
    const planks = logs * 1;
    const cx = originCol + 0.5, cy = rowCenterY(originRow);
    if (!this.inventoryFits([['wood', wood], ['planks', planks]])) {
      this.fx.number(cx, cy + 0.4, 'INVENTORY FULL', '#ffb0b8', 0.4);
      this.notifyBagFull();
      return false;
    }
    for (const idx of cells) {
      const c = idx % WORLD_W;
      const r = Math.floor(idx / WORLD_W);
      const t = this.world.getTile(c, r);
      if (t === Tile.Log || t === Tile.Leaves) this.world.setTile(c, r, Tile.Air, true);
    }
    this.addItem('wood', wood);
    this.addItem('planks', planks);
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

  private breakTile(col: number, row: number, stats: PickaxeStats): boolean {
    const tile = this.world.getTile(col, row);
    if (tile === Tile.Air || isUnbreakableTile(tile)) return false;
    const cx = col + 0.5, cy = rowCenterY(row);
    const res = this.state.resources;
    const mult = stats.isAwakened ? 2 : 1;
    // The Abyssal Lodestone relic adds +1 to every ore and shard block.
    const oreBonus = hasRelic(equippedRelics(this.state.accessories), 'abyssalLodestone') ? 1 : 0;

    const treeId = this.world.treeIdAt(col, row);
    if (treeId !== undefined && BG_TILES[tile]) {
      return this.fellTree(treeId, col, row);
    }

    // World treasure chests: only an opened, empty chest can be picked up as a Storage Chest item.
    if (tile === Tile.Treasure) {
      const cellKey = tileKey(col, row);
      const chest = findChest(this.state.chests, cellKey);
      if (!chest || chestUsed(chest.slots) > 0) {
        this.fx.number(cx, cy + 0.3, 'EMPTY IT FIRST', '#ffd36b', 0.4);
        this.audio.sfx('click');
        this.ui.toast('This treasure chest still holds items. Open it with E and take them out first.', 'info', 2800);
        return false;
      }
      if (!this.inventoryFits([['chests', 1]])) {
        this.fx.number(cx, cy + 0.3, 'INVENTORY FULL', '#ffb0b8', 0.4);
        this.notifyBagFull();
        return false;
      }
      this.addItem('chests', 1);
      this.state.chests = this.state.chests.filter((c) => c.key !== cellKey);
      this.world.setTile(col, row, Tile.Air, true);
      this.fx.ring(cx, cy, '#ffd36b', 1.9, 0.4, 0.8);
      this.fx.burst(cx, cy, { count: 14, colors: ['#f0b56a', '#8a5a38', '#ffe6a6'], speed: 4.2, life: 0.45, size: 0.18, gravity: 6 });
      this.fx.number(cx, cy + 0.2, '+1 Storage Chest', '#f0b56a', 0.42);
      this.audio.sfx('pickup');
      this.addShake(0.08);
      this.ui.toast('Empty chest picked up: Storage Chest. Select it on the hotbar and right-click to place it.', 'good', 3200);
      this.saveGame(false);
      return true;
    }

    // Work out the yield first, then check the backpack can hold it before the tile is removed.
    let key: ItemKey = 'dirt';
    let count = 1;
    let label = 'Dirt';
    let color = '#ffffff';
    let chestCell = -1;
    let chestContents: [InvKey, number][] = [];
    switch (tile) {
      case Tile.Grass:
      case Tile.Dirt:
        key = 'dirt'; count = 1 * mult; label = 'Dirt'; color = '#e0b48a';
        break;
      case Tile.Stone:
        key = 'stoneBlocks'; count = 1 * mult; label = 'Stone'; color = '#c6d2e3';
        break;
      case Tile.Deepstone:
        key = 'stoneBlocks'; count = 1 * mult; label = 'Deepstone'; color = '#9fb0ea';
        break;
      case Tile.CopperOre:
        key = 'copperOre'; count = 1 * mult + oreBonus; label = 'Copper Ore'; color = '#ffb878';
        break;
      case Tile.IronOre:
        key = 'ironOre'; count = 1 * mult + oreBonus; label = 'Iron Ore'; color = '#ffd0bb';
        break;
      case Tile.AstralOre:
        key = 'astralOre'; count = 1 * mult + oreBonus; label = 'Astral Ore'; color = '#8ff7ff';
        break;
      case Tile.GearOre:
        key = 'gears'; count = 2 * mult + oreBonus; label = 'Ancient Gear'; color = '#ffd36b';
        break;
      case Tile.Log:
        key = 'wood'; count = 2 * mult; label = 'Wood'; color = '#e0b48a';
        break;
      case Tile.Leaves:
        key = 'wood'; count = 1 * mult; label = 'Wood'; color = '#b8ffd0';
        break;
      case Tile.Plank:
        key = 'planks'; count = 1; label = 'Plank'; color = '#ffe0b4';
        break;
      case Tile.Rope:
        key = 'ropes'; count = 1; label = 'Rope'; color = '#d9b98a';
        break;
      case Tile.Vine:
        key = 'vines'; count = 1 * mult; label = 'Vine'; color = '#7fe07a';
        break;
      case Tile.Campfire:
        key = 'campfires'; count = 1; label = 'Campfire'; color = '#ffcf6b';
        break;
      case Tile.Chest: {
        key = 'chests'; count = 1; label = 'Storage Chest'; color = '#f0b56a';
        chestCell = tileKey(col, row);
        const chest = findChest(this.state.chests, chestCell);
        chestContents = chest ? chestTotals(chest.slots) : [];
        break;
      }
      // New biomes, strata and sky tiles: earth crumbles to Dirt, masonry to Stone, ores to their own material.
      case Tile.Sand: case Tile.Snow: case Tile.SkyGrass: case Tile.Mycelium: case Tile.CorruptedCrust:
        key = 'dirt'; count = 1 * mult; label = TILE_NAMES[tile]; color = '#e0b48a';
        break;
      case Tile.Sandstone: case Tile.Froststone: case Tile.MireStone: case Tile.Voidstone:
      case Tile.SkyStone: case Tile.Corestone: case Tile.DemonBrick: case Tile.Obsidian: case Tile.Ice:
        key = 'stoneBlocks'; count = 1 * mult; label = TILE_NAMES[tile]; color = '#c6d2e3';
        break;
      case Tile.Glass:
        key = 'glass'; count = 1 * mult; label = 'Living Glass'; color = '#9fe9f4';
        break;
      case Tile.PrismaticShard:
        key = 'prismShards'; count = 1 * mult + oreBonus; label = 'Prismatic Shard'; color = '#ffd9f2';
        break;
      case Tile.FireOre:
        key = 'fireOre'; count = 1 * mult + oreBonus; label = 'Fire Ore'; color = '#ff9a4a';
        break;
      case Tile.FrostOre:
        key = 'frostOre'; count = 1 * mult + oreBonus; label = 'Frost Ore'; color = '#9fe8ff';
        break;
      case Tile.JungleOre:
        key = 'jungleOre'; count = 1 * mult + oreBonus; label = 'Jungle Ore'; color = '#a6f06a';
        break;
      case Tile.CorruptionShard:
        key = 'corruptionShards'; count = 1 * mult + oreBonus; label = 'Corruption Shard'; color = '#ff8cec';
        break;
      case Tile.StarMetal:
        key = 'starMetal'; count = 1 * mult + oreBonus; label = 'Star Metal'; color = '#ffe08a';
        break;
      case Tile.AbyssalOre:
        key = 'abyssalOre'; count = 1 * mult + oreBonus; label = 'Abyssal Ore'; color = '#9aa6ff';
        break;
      case Tile.IgnisOre:
        key = 'ignisOre'; count = 1 * mult + oreBonus; label = 'Ignis Ore'; color = '#ff7e5a';
        break;
      case Tile.VoidIron:
        key = 'voidIron'; count = 1 * mult + oreBonus; label = 'Void-Iron'; color = '#b06aff';
        break;
      case Tile.StarMetalOre:
        key = 'starMetalHard'; count = 1 * mult + oreBonus; label = 'Star-Metal'; color = '#ffe9a8';
        break;
      default:
        break;
    }

    const gains: [InvKey, number][] = [[key, count], ...chestContents];
    if (!this.inventoryFits(gains)) {
      this.fx.number(cx, cy + 0.3, 'INVENTORY FULL', '#ffb0b8', 0.4);
      this.notifyBagFull();
      return false;
    }

    const gearBefore = res.gears;
    for (const [k, n] of gains) this.addItem(k, n);
    if (chestCell >= 0) {
      this.state.chests = this.state.chests.filter((c) => c.key !== chestCell);
      if (chestContents.length > 0) this.ui.toast('The chest breaks open — its contents return to your backpack.', 'info', 2400);
    }

    if (tile === Tile.AstralOre) {
      this.fx.ring(cx, cy, '#62ecf7', 1.9, 0.42, 0.85);
      this.audio.sfx('pickup');
    } else if (tile === Tile.CopperOre || tile === Tile.IronOre || tile === Tile.FireOre || tile === Tile.FrostOre
      || tile === Tile.JungleOre || tile === Tile.CorruptionShard || tile === Tile.StarMetal || tile === Tile.AbyssalOre
      || tile === Tile.IgnisOre || tile === Tile.PrismaticShard || tile === Tile.VoidIron || tile === Tile.StarMetalOre) {
      this.fx.ring(cx, cy, color, 1.9, 0.42, 0.85);
      this.audio.sfx('pickup');
    } else if (tile === Tile.GearOre) {
      this.fx.ring(cx, cy, '#ffd36b', 2.3, 0.5, 0.9);
      this.fx.burst(cx, cy, { count: 16, colors: ['#ffd36b', '#fff3c4', '#ffffff'], speed: 5, life: 0.55, size: 0.2, gravity: 5 });
      this.audio.sfx('pickup');
      this.ui.toast(`Ancient Gear recovered ×${count} (${res.gears}/${RECIPE.gears}).`, 'gold', 2600);
      if (gearBefore < RECIPE.gears && res.gears >= RECIPE.gears) {
        this.ui.toast('All 10 Ancient Gears recovered! Forge the Warden\'s Awakening at the Crafting Table in the sanctuary (press E).', 'gold', 3800);
      }
    }

    this.world.setTile(col, row, Tile.Air, true);
    // A vine is one strand: the tiles below it come down with it, and a cut ceiling drops the lot.
    if (tile === Tile.Vine) this.dropVineStrand(col, row, mult);
    else if (this.world.getTile(col, row + 1) === Tile.Vine) this.dropVineStrand(col, row, 1);
    this.fx.burst(cx, cy, { count: 12, colors: this.tileColors(tile), speed: 4.5, life: 0.42, size: 0.19, gravity: 6 });
    this.fx.number(cx, cy + 0.2, `+${count} ${label}`, color, 0.42);
    this.audio.sfx(tile === Tile.GearOre ? 'star' : 'break');
    this.addShake(tile === Tile.AstralOre || tile === Tile.GearOre ? 0.15 : 0.08);
    return true;
  }

  // Cuts every vine tile under (col, row) and puts the vines in the backpack, Terraria-style.
  private dropVineStrand(col: number, row: number, mult: number): void {
    let n = 0;
    while (this.world.getTile(col, row + 1 + n) === Tile.Vine) n++;
    if (n === 0) return;
    if (!this.inventoryFits([['vines', n * mult]])) {
      this.notifyBagFull();
      return;
    }
    for (let i = 1; i <= n; i++) this.world.setTile(col, row + i, Tile.Air, true);
    this.addItem('vines', n * mult);
    this.fx.number(col + 0.5, rowCenterY(row + n) + 0.3, `+${n * mult} Vine`, '#7fe07a', 0.42);
    this.audio.sfx('break');
  }

  // The cell where a rope click lands: an existing rope sends the new piece to the bottom of that rope.
  private ropeTarget(col: number, row: number): { col: number; row: number } {
    const w = this.world;
    let r = row;
    for (let i = 0; i < 64 && w.getTile(col, r) === Tile.Rope; i++) r++;
    return { col, row: r };
  }

  // Rope hangs from a block or from another rope; it cannot float in open air by itself.
  private ropeAttached(col: number, row: number): boolean {
    const w = this.world;
    if (w.getTile(col, row - 1) === Tile.Rope || w.getTile(col, row + 1) === Tile.Rope) return true;
    if (w.getTile(col - 1, row) === Tile.Rope || w.getTile(col + 1, row) === Tile.Rope) return true;
    if (w.isSolid(col - 1, row) || w.isSolid(col + 1, row)) return true;
    return w.isSolid(col, row - 1) || w.isSolid(col, row + 1);
  }

  private buildSlotInfo(slot: InvKey | null): { tile: Tile; resKey: 'dirt' | 'planks' | 'campfires' | 'chests' | 'ropes' } | null {
    if (slot === 'dirt') return { tile: Tile.Dirt, resKey: 'dirt' };
    if (slot === 'planks') return { tile: Tile.Plank, resKey: 'planks' };
    if (slot === 'campfires') return { tile: Tile.Campfire, resKey: 'campfires' };
    if (slot === 'chests') return { tile: Tile.Chest, resKey: 'chests' };
    if (slot === 'ropes') return { tile: Tile.Rope, resKey: 'ropes' };
    return null;
  }

  // Takes items from the currently selected hotbar slot (placing blocks, eating meals).
  private consumeHeld(n = 1): void {
    const idx = clamp(this.state.selectedSlot, 0, HOTBAR_SIZE - 1);
    takeFromSlot(this.state.hotbar, idx, n);
    syncInventoryResources(this.state);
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
    const held = this.heldSlot;
    const seedKind = held ? SEED_CROP[held.key] : undefined;
    if (held && seedKind) {
      this.tryPlant(seedKind);
      return;
    }
    const info = this.buildSlotInfo(held?.key ?? null);
    if (!held || !info || held.key !== info.resKey) return;
    const p = this.player;
    let { col, row } = this.mouseCell();
    if (held.count <= 0) {
      this.audio.sfx('click');
      const emptyText: Record<'dirt' | 'planks' | 'campfires' | 'chests' | 'ropes', string> = {
        dirt: 'No dirt blocks left — mine some ground.',
        planks: 'No platforms left — craft planks at the Crafting Table, then put them on the hotbar.',
        campfires: 'No campfires left — craft one at the Crafting Table, then put it on the hotbar.',
        chests: 'No chests left — craft a Storage Chest at the Crafting Table, then put it on the hotbar.',
        ropes: 'No rope left — cut vines in the caves and craft rope at the Crafting Table.',
      };
      this.ui.toast(emptyText[info.resKey], 'info', 2600);
      return;
    }
    // Clicking a rope that is already there puts the next piece at the bottom of that rope.
    if (info.tile === Tile.Rope && this.world.getTile(col, row) === Tile.Rope) {
      const dest = this.ropeTarget(col, row);
      if (this.world.getTile(dest.col, dest.row) !== Tile.Air) return;
      col = dest.col;
      row = dest.row;
    }
    if (!this.world.isInside(col, row)) return;
    if (this.world.getTile(col, row) !== Tile.Air) return;
    if (this.cropAt(col, row)) {
      this.audio.sfx('click');
      this.ui.toast('A crop is growing there.', 'info', 1800);
      return;
    }
    if (this.world.isReservedCell(col, row)) {
      this.ui.toast('That ground is reserved for the sanctuary and Sky Gates.', 'info', 1800);
      return;
    }
    const cx = col + 0.5, cy = rowCenterY(row);
    if (Math.hypot(cx - p.centerX, cy - p.centerY) > 7.6) return;
    if (info.tile === Tile.Dirt && this.cellBlockedByBody(col, row)) return;
    if (info.tile === Tile.Rope && !this.ropeAttached(col, row)) {
      this.audio.sfx('click');
      this.ui.toast('Rope must touch a block or another piece of rope.', 'info', 2200);
      return;
    }

    this.consumeHeld(1);
    const cellKey = tileKey(col, row);
    this.world.setTile(col, row, info.tile, true);
    if (info.tile === Tile.Chest) {
      this.state.chests = this.state.chests.filter((c) => c.key !== cellKey);
      this.state.chests.push({ key: cellKey, slots: createChestSlots() });
      this.saveGame(false);
    }
    const colors = this.tileColors(info.tile);
    this.fx.burst(cx, cy, { count: 8, colors, speed: 2.8, life: 0.35, size: 0.16, gravity: 3 });
    this.fx.ring(cx, cy, info.tile === Tile.Campfire ? '#ffb65c' : '#8ff7ff', 1.1, 0.28, 0.55);
    this.audio.sfx('place');
    this.addShake(0.035);
  }

  // ---------- Consumables & elixir buffs ----------

  private useConsumable(kind: ConsumableKey): void {
    const meta = CONSUMABLE_META[kind];
    const active = kind === 'soup' ? this.swiftTimer > 0
      : kind === 'stew' ? this.stewTimer > 0
      : kind === 'flask' ? this.aegisTimer > 0
      : kind === 'elixir' ? this.teslaTimer > 0
      : kind === 'fishSkewer' ? this.skewerTimer > 0
      : this.anglerTimer > 0;
    const idx = clamp(this.state.selectedSlot, 0, HOTBAR_SIZE - 1);
    const stack = this.state.hotbar[idx];
    if (!stack || stack.key !== kind) return;
    if (active) {
      this.audio.sfx('click');
      this.ui.toast(`${meta.name} is already active.`, 'info', 1800);
      return;
    }
    this.consumeHeld(1);
    const p = this.player;
    if (kind === 'soup') this.swiftTimer = SOUP_DURATION;
    else if (kind === 'stew') {
      this.stewTimer = STEW_DURATION;
      this.refreshPlayerStats(false);
    } else if (kind === 'fishSkewer') {
      this.skewerTimer = SKEWER_DURATION;
      this.refreshPlayerStats(false);
    } else if (kind === 'fishChowder') this.anglerTimer = CHOWDER_DURATION;
    else if (kind === 'flask') {
      this.aegisTimer = AEGIS_DURATION;
      this.aegisCooldown = 0;
    } else if (kind === 'elixir') this.teslaTimer = TESLA_DURATION;
    this.fx.ring(p.x, p.y + 0.5, meta.ring, 2.2, 0.5, 0.85);
    this.fx.burst(p.x, p.y + 0.6, { count: 14, colors: meta.colors, speed: 3.4, life: 0.6, size: 0.18, gravity: -1.5 });
    this.fx.number(p.x, p.y + 1.5, meta.pop, meta.ring, 0.44);
    this.audio.sfx(kind === 'soup' || kind === 'stew' || kind === 'fishSkewer' ? 'rest' : 'orb');
    this.ui.toast(`${meta.name}: ${meta.effect}`, 'good', 2900);
  }

  // Called by Player.takeDamage (after dodge frames and hurt invulnerability).
  private tryAegisAbsorb(): boolean {
    if (this.aegisTimer <= 0 || this.aegisCooldown > 0 || this.player.dead) return false;
    this.aegisCooldown = AEGIS_RECHARGE;
    const p = this.player;
    this.fx.ring(p.x, p.y + 0.5, '#ffe08a', 2.5, 0.45, 0.95);
    this.fx.ring(p.x, p.y + 0.5, '#8ff7ff', 1.7, 0.35, 0.9);
    this.fx.burst(p.x, p.y + 0.6, { count: 14, colors: ['#ffe08a', '#8ff7ff', '#ffffff'], speed: 5, life: 0.45, size: 0.18 });
    this.fx.number(p.x, p.y + 1.45, 'AEGIS', '#ffe08a', 0.5);
    this.audio.sfx('shield');
    this.addShake(0.18);
    this.ui.toast('Aegis Flask absorbed the hit. Recharging for 30 seconds.', 'good', 2300);
    return true;
  }

  private collectStar(s: StarPickup): void {
    if (s.collected) return;
    if (!this.inventoryFits([['fallenStars', 1]])) {
      this.fx.number(s.x, s.y + 0.6, 'INVENTORY FULL', '#ffb0b8', 0.4);
      this.notifyBagFull();
      return;
    }
    s.collected = true;
    s.group.visible = false;
    const state = this.state;
    this.addItem('fallenStars', 1);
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
    const rates: [OrbType, number][] = kind === 'golem'
      ? [['transmutation', 0.2], ['augmentation', 0.12], ['scouring', 0.08], ['exalted', 0.05], ['soulPrism', 0.12]]
      : kind === 'bloomling'
      ? [['transmutation', 0.16], ['augmentation', 0.10], ['scouring', 0.06], ['exalted', 0.03], ['soulPrism', 0.07]]
      : kind === 'brambleback'
        ? [['transmutation', 0.15], ['augmentation', 0.09], ['scouring', 0.05], ['exalted', 0.025], ['soulPrism', 0.07]]
        : kind === 'thornspitter' || kind === 'wisp'
          ? [['transmutation', 0.13], ['augmentation', 0.08], ['scouring', 0.05], ['exalted', 0.02], ['soulPrism', 0.05]]
          : kind === 'mossling' || kind === 'zombie' || kind === 'skeleton'
            ? [['transmutation', 0.10], ['augmentation', 0.06], ['scouring', 0.04], ['exalted', 0.02], ['soulPrism', 0.045]]
            : [['transmutation', 0.08], ['augmentation', 0.05], ['scouring', 0.035], ['exalted', 0.015], ['soulPrism', 0.035]];
    // GDD §7.3: Hardmode orbs start to drop once The Shattering breaks the seal.
    if (this.state.flags.shattering) {
      const bonus = kind === 'golem' ? 0.05
        : kind === 'bloomling' || kind === 'brambleback' ? 0.03
          : kind === 'thornspitter' || kind === 'wisp' ? 0.025
            : kind === 'mossling' || kind === 'zombie' || kind === 'skeleton' ? 0.02 : 0.018;
      rates.push(['corrupted', bonus]);
    }
    let acc = 0;
    for (const [orb, p] of rates) {
      acc += p;
      if (r < acc) return orb;
    }
    return null;
  }

  private onEnemyKilled(kind: EnemyKind, x: number, y: number, crit: boolean, variant: EnemyVariantId | null = null): void {
    void crit;
    const state = this.state;
    state.enemiesKilled += 1;
    const table: Record<EnemyKind, { xp: number; goldMin: number; goldSpan: number; stones: number; stoneChance: number; dust: number; dustChance: number }> = {
      mossling: { xp: 14, goldMin: 8, goldSpan: 7, stones: 1, stoneChance: 0.3, dust: 1, dustChance: 0.25 },
      bloomling: { xp: 18, goldMin: 16, goldSpan: 9, stones: 2, stoneChance: 1, dust: 1, dustChance: 0.55 },
      drone: { xp: 10, goldMin: 6, goldSpan: 5, stones: 0, stoneChance: 0, dust: 1, dustChance: 0.2 },
      thornspitter: { xp: 22, goldMin: 12, goldSpan: 8, stones: 1, stoneChance: 0.35, dust: 1, dustChance: 0.5 },
      wisp: { xp: 20, goldMin: 12, goldSpan: 7, stones: 1, stoneChance: 0.25, dust: 1, dustChance: 0.6 },
      brambleback: { xp: 34, goldMin: 20, goldSpan: 11, stones: 1, stoneChance: 1, dust: 2, dustChance: 1 },
      golem: { xp: 240, goldMin: 180, goldSpan: 70, stones: 3, stoneChance: 1, dust: 3, dustChance: 1 },
      zombie: { xp: 24, goldMin: 14, goldSpan: 8, stones: 1, stoneChance: 0.4, dust: 1, dustChance: 0.45 },
      skeleton: { xp: 26, goldMin: 15, goldSpan: 8, stones: 1, stoneChance: 0.4, dust: 1, dustChance: 0.55 },
    };
    const cfg = table[kind];
    // Creatures of the outer biomes are tougher: more XP and gold, and a chance of a biome material.
    const mult = variant ? 1.35 : 1;
    const xp = Math.round(cfg.xp * mult);
    const gold = Math.round((cfg.goldMin + Math.floor(Math.random() * cfg.goldSpan)) * mult);
    state.resources.gold += gold;
    // Refinement Stones fuel the +6→+9 chase: Bloomlings always carry two, other creatures sometimes one.
    const stoneDrop = cfg.stones > 0 && Math.random() < cfg.stoneChance ? cfg.stones : 0;
    if (stoneDrop > 0) state.resources.stones += stoneDrop;
    // Aether Dust is the alchemy ingredient; it travels in the backpack like any other item.
    const dustRoll = cfg.dust > 0 && Math.random() < cfg.dustChance ? cfg.dust : 0;
    const dustGot = dustRoll > 0 ? this.addItem('aetherDust', dustRoll) : 0;
    const cls = this.weaponClass();
    const mastery = this.getClassMastery(cls);
    const levels = addMasteryXp(mastery, xp);
    this.fx.number(x, y + 0.75, `+${gold} gold`, '#ffd36b', 0.42);
    this.fx.number(x, y + 1.12, `+${xp} XP`, '#c9b4ff', 0.36);
    if (stoneDrop > 0) this.fx.number(x, y + 1.92, `+${stoneDrop} Refinement Stone${stoneDrop > 1 ? 's' : ''}`, '#bfe9ff', 0.34);
    if (dustGot > 0) this.fx.number(x, y + 1.54, `+${dustGot} Aether Dust`, '#c9a8ff', 0.36);
    if (dustRoll > dustGot) this.notifyBagFull();
    if (variant) {
      const bonusByVariant: Record<EnemyVariantId, ItemKey> = { desert: 'fireOre', snow: 'frostOre', mire: 'jungleOre', astral: 'corruptionShards' };
      if (Math.random() < 0.35) {
        const bonusKey = bonusByVariant[variant];
        const bonus = this.addItem(bonusKey, 1);
        if (bonus > 0) {
          this.fx.number(x, y + 1.72, `+1 ${ITEM_DEFS[bonusKey].name}`, ITEM_DEFS[bonusKey].color, 0.36);
        } else {
          this.notifyBagFull();
        }
      }
    }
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
      const cname = WEAPON_CLASS_BY_ID[cls].name;
      this.fx.ring(p.x, p.y + 0.5, '#c2a8ff', 2.4, 0.6, 0.85);
      this.fx.number(p.x, p.y + 1.5, `${cname} Mastery Lv ${mastery.level}!`, '#d9ccff', 0.48);
      this.audio.sfx('upgradeSuccess');
      this.ui.toast(`${cname} Mastery Lv ${mastery.level}! +1 skill point — spend it at the Crafting Table.`, 'gold', 3600);
    }

    // Cave mini-boss: a guaranteed orb pair, a big burst and a permanent flag so it stays down.
    if (kind === 'golem') {
      state.flags.caveBossDefeated = true;
      state.orbs.exalted += 1;
      state.orbs.augmentation += 1;
      state.orbs.soulPrism += 1;
      const exalted = ORB_INFO.exalted;
      const aug = ORB_INFO.augmentation;
      this.fx.ring(x, y, '#ffcf6b', 5.2, 0.85, 1);
      this.fx.ring(x, y, '#8ff7ff', 3.2, 0.6, 0.85);
      this.fx.number(x, y + 2.0, exalted.name, exalted.color, 0.4);
      this.fx.number(x, y + 2.38, aug.name, aug.color, 0.38);
      this.audio.sfx('star');
      this.addShake(0.5);
      this.ui.toast('The Deepstone Golem crumbles! Its vault lies open — claim the Warden\'s Seal from the treasure chest.', 'gold', 4600);
      this.saveGame(false);
    }
  }

  // ---------- Boss hooks ----------

  private onBossIntro(): void {
    this.audio.setMusic('boss1');
    this.audio.sfx('bossRoar');
    this.addShake(0.5);
    this.fx.ring(this.boss.x, this.boss.y, '#7ff7ff', 7.5, 0.9, 1);
    this.ui.hideAreaBanner();
    this.ui.showAreaBanner('THE OVERGROWN WARDEN', 'AWAKENING THE SLUMBER', 'Phase I — read the red warnings, then strike the glowing eye');
    this.ui.toast('The Awakening burns away — the Overgrown Warden awakens!', 'danger', 3200);
    this.saveGame(false);
  }

  private onBossPhase(phase: number): void {
    this.audio.setMusic(phase === 2 ? 'boss2' : 'boss3');
    this.ui.flashPhase(phase);
    this.ui.hideAreaBanner();
    if (phase === 2) {
      this.ui.showAreaBanner('PHASE II', 'THE OVERGROWTH', 'Drones join the fight — cut them down or dash through their shots');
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
    this.victoryBoss = 'warden';
    this.victoryTimer = 1.6;
    state.flags.wardenDefeated = true;
    state.hasAwakening = false;
    const coreGot = this.addItem('cores', 1, true);
    if (coreGot < 1) {
      this.ui.toast("Inventory full — the Warden's Core trophy is recorded, but the core item could not fit.", 'danger', 4200);
    }
    state.resources.stones += 3;
    state.resources.gold += 500;
    state.orbs.transmutation += 1;
    state.orbs.augmentation += 1;
    state.orbs.exalted += 1;
    state.orbs.soulPrism += 1;
    state.hasThrusters = true;
    addMasteryXp(this.weaponMastery(), 500);
    if (packOverflow(state.pack, this.bagCapacity()) > 0) {
      this.ui.toast('Inventory over capacity — store items in a chest or craft a Leather Satchel at the Forge → Provisions.', 'danger', 4600);
    }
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
    this.fx.ring(this.boss.x, this.boss.y - 5, '#ffd36b', 8, 0.9, 1);
    this.fx.ring(this.boss.x, this.boss.y - 5, '#7ff7ff', 5, 0.6, 0.9);
    this.ui.flashPhase(3);
  }

  // ---------- The World Engine hooks ----------

  private onEngineIntro(): void {
    this.audio.setMusic('boss3');
    this.audio.sfx('bossRoar');
    this.addShake(0.55);
    this.fx.ring(this.engine.x, this.engine.y, '#ffb15c', 8.5, 0.9, 1);
    this.ui.hideAreaBanner();
    this.ui.showAreaBanner('THE WORLD ENGINE', 'THE SEAL IS BREAKING', 'Phase I — strike the glowing core, and dash through its shots');
    this.ui.toast('The Engine Sigil burns away — The World Engine rises!', 'danger', 3400);
    this.saveGame(false);
  }

  private onEnginePhase(phase: number): void {
    this.audio.setMusic('boss3');
    this.ui.flashPhase(phase);
    this.ui.hideAreaBanner();
    if (phase === 2) {
      this.ui.showAreaBanner('PHASE II', 'THE SEAL CRACKS', 'Sweeping charges and radial rings — keep moving');
      this.ui.toast('Phase II — The seal cracks!', 'danger', 2600);
    } else {
      this.ui.showAreaBanner('PHASE III', 'THE SEAL BREAKS', 'A sweeping beam tracks you — dash through it');
      this.ui.toast('Phase III — The seal breaks! Final stand.', 'danger', 2800);
      this.setChromaState(true);
    }
  }

  private onEngineDefeated(): void {
    const state = this.state;
    if (this.pendingVictory) return;
    this.pendingVictory = true;
    this.victoryBoss = 'engine';
    this.victoryTimer = 1.7;
    state.flags.worldEngineDefeated = true;
    state.flags.shattering = true;
    // Regenerate the world with the hardmode ores. The player's tile edits stay on top of them.
    this.world.reset(state.seed, state.tileDiff, state.flags.bloom, state.flags.glassification, true,
      state.biomeLayout === BIOME_LAYOUT_FIXED);
    this.rebuildWorldProps();
    this.syncChests();
    this.background.setBiome('shattering', 0);
    this.setChromaState(true);
    state.resources.gold += 1500;
    state.resources.stones += 5;
    state.orbs.transmutation += 1;
    state.orbs.augmentation += 1;
    state.orbs.exalted += 1;
    state.orbs.soulPrism += 2;
    addMasteryXp(this.weaponMastery(), 1200);
    if (this.player.dead) {
      this.player.dead = false;
      this.player.hp = Math.max(1, this.player.maxHp);
      this.player.invuln = 1.5;
    }
    this.refreshPlayerStats();
    this.projectiles.clear(true);
    this.input.reset();
    this.audio.setMusic('none');
    this.addShake(0.9);
    this.ui.hideAreaBanner();
    this.ui.toast('The World Engine falls silent. The seal breaks — the sky cracks open, and the hardmode ores wake.', 'gold', 4600);
    this.fx.ring(this.engine.x, this.engine.y, '#ffd36b', 9, 0.9, 1);
    this.fx.ring(this.engine.x, this.engine.y, '#ff4d8f', 5.5, 0.6, 0.9);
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
      boss: this.victoryBoss,
      timeText: formatTime(state.playTime),
      kills: state.enemiesKilled,
      masteryLevel: this.weaponMastery().level,
      swordLevel: state.sword.upgradeLevel,
      deaths: this.deaths,
      bloomPending: !state.flags.bloom,
      glassPending: !state.flags.glassification,
    };
    this.ui.showVictory(data);
  }

  private continueAfterVictory(): void {
    if (this.mode !== 'victory') return;
    this.audio.unlock();
    this.audio.sfx('click');
    this.ui.closeVictory();
    const state = this.state;
    const kingVictory = this.victoryBoss === 'king';
    const freshBloom = !kingVictory && !state.flags.bloom;
    const freshGlass = kingVictory && !state.flags.glassification;
    if (freshBloom) this.applyBloom();
    if (freshGlass) this.applyGlassification();
    const engineVictory = this.victoryBoss === 'engine';
    this.mode = 'playing';
    this.audio.setMusic(kingVictory || engineVictory ? (state.flags.bloom ? 'bloom' : 'explore') : 'bloom');
    this.setChromaState(state.flags.bloom || state.flags.shattering);
    this.input.reset();
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.autosaveTimer = 0;
    this.saveGame(false);
    if (engineVictory) {
      this.applyAreaEnvironment();
      this.ui.toast('The Shattering begins. The sky is broken for good, and Void-Iron and Star-Metal now grow in the Caverns and the Core. Forge the Shatterheart at the Forge.', 'danger', 7000);
      this.ui.showAreaBanner('THE SHATTERING', 'THE SEAL IS BROKEN', 'The cosmos bleeds into Aetherfall — hardmode ores wake in the deep', true);
    } else if (freshBloom) {
      this.ui.toast('The Bloom sweeps the Verdant Expanse. Blossoms rise, and Bloomlings stir in the wilds.', 'bloom', 5200);
      this.ui.showAreaBanner('THE BLOOM', 'THE EXPANSE REMEMBERS', 'Blossoms glow, Bloomlings roam, the sky turns warm', true);
    } else if (freshGlass) {
      this.ui.toast('The Glassification sweeps the Scorched Sands. The dunes turn to living glass, Prismatic Shards rise, and glass-touched creatures answer sword hits with shards. Forge the Prismatic Crown at the Forge.', 'bloom', 6000);
      this.ui.showAreaBanner('THE GLASSIFICATION', 'SCORCHED SANDS REMEMBERS', 'The dunes turn to living glass — Prismatic Shards rise from the shine', true);
    }
  }

  private applyBloom(): void {
    const state = this.state;
    if (state.flags.bloom) return;
    state.flags.bloom = true;
    this.world.setBloom(true);
    // Verdant turns warm and blooming; the outer biomes keep their own palettes.
    this.applyAreaEnvironment();
    // New Bloomlings appear in the wilds (columns clear of tree trunks and existing Mosslings).
    for (const col of VERDANT_BLOOM_SPAWN_COLS) {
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

  // ---------- The Desert King & the Glassification ----------

  private offerKing(): void {
    if (this.king.state !== 'dormant' || this.state.flags.desertKingDefeated) return;
    if (this.throneSealReason()) return;
    this.audio.sfx('click');
    if (!this.ensureSwordOnHotbar()) {
      this.ui.toast('You have no weapon in your pack or on the hotbar. Take one from storage before waking the Desert King.', 'danger', 3600);
      return;
    }
    const swordIdx = this.activeWeaponHotbarIndex();
    const heldKey = this.heldSlot?.key ?? null;
    if (!(heldKey !== null && isWeaponId(heldKey)) && !(heldKey !== null && isPickaxeKey(heldKey)) && swordIdx >= 0) this.selectSlot(swordIdx);
    this.input.reset();
    this.useCooldown = 0;
    this.king.startFight(this.kingHooks);
  }

  private onKingIntro(): void {
    this.audio.setMusic('boss1');
    this.audio.sfx('bossRoar');
    this.addShake(0.5);
    this.resetHazards();
    this.fx.ring(DESERT_THRONE_X, DESERT_ARENA_GROUND_Y + 1.5, '#ffc45c', 7.5, 0.9, 1);
    this.ui.hideAreaBanner();
    this.ui.showAreaBanner('THE DESERT KING', 'THE SUNKEN COURT WAKES', 'Phase I — the court seals. Read the gold warnings, jump for the sun disc and dash through glass');
    this.ui.toast('The Sun Throne ignites — the Desert King rises from the sand!', 'danger', 3200);
    this.saveGame(false);
  }

  private onKingPhase(phase: number): void {
    this.audio.setMusic(phase === 2 ? 'boss2' : 'boss3');
    this.ui.flashPhase(phase);
    this.ui.hideAreaBanner();
    if (phase === 2) {
      this.ui.showAreaBanner('PHASE II', 'THE SHATTERING SANDS', 'Sweeping charges, falling glass and fan volleys — keep moving');
      this.ui.toast('Phase II — The Shattering Sands!', 'danger', 2600);
    } else {
      this.ui.showAreaBanner('PHASE III', "THE SUN'S LAST EDICT", 'Ring bursts, double glass rain and glowing shards — dash through danger');
      this.ui.toast("Phase III — The Sun's Last Edict! Final stand.", 'danger', 2800);
      this.setChromaState(true);
    }
  }

  private onKingDefeated(): void {
    const state = this.state;
    if (this.pendingVictory) return;
    this.pendingVictory = true;
    this.victoryBoss = 'king';
    this.victoryTimer = 1.7;
    state.flags.desertKingDefeated = true;
    state.resources.gold += 1000;
    state.resources.stones += 4;
    state.orbs.transmutation += 1;
    state.orbs.augmentation += 1;
    state.orbs.exalted += 1;
    state.orbs.soulPrism += 1;
    addMasteryXp(this.weaponMastery(), 800);
    if (this.player.dead) {
      // A simultaneous knockout still counts as a victory.
      this.player.dead = false;
      this.player.hp = Math.max(1, this.player.maxHp);
      this.player.invuln = 1.5;
    }
    this.refreshPlayerStats();
    this.projectiles.clear(true);
    this.input.reset();
    this.audio.setMusic('none');
    this.addShake(0.8);
    this.ui.hideAreaBanner();
    this.ui.toast('The Desert King shatters! His crown hums with sunlight.', 'gold', 3400);
    this.fx.ring(this.king.x, DESERT_ARENA_GROUND_Y + 2, '#ffd36b', 8, 0.9, 1);
    this.fx.ring(this.king.x, DESERT_ARENA_GROUND_Y + 2, '#8fefff', 5, 0.6, 0.9);
    this.ui.flashPhase(3);
  }

  // The Glassification: Sand becomes Living Glass across Scorched Sands, Prismatic Shards rise,
  // desert creatures reflect glass shards, and the sky turns to pale, shining glass.
  private applyGlassification(): void {
    const state = this.state;
    if (state.flags.glassification) return;
    state.flags.glassification = true;
    this.enemyCtx.glassified = true;
    this.world.reset(state.seed, state.tileDiff, state.flags.bloom, true, state.flags.shattering,
      state.biomeLayout === BIOME_LAYOUT_FIXED);
    this.player.bindWorld(this.world);
    this.resetHazards();
    this.applyAreaEnvironment();
    this.applyThroneVisual();
    const p = this.player;
    this.fx.ring(p.x, p.y + 0.6, '#9ff4ff', 5.0, 1.0, 0.95);
    this.fx.ring(p.x, p.y + 0.6, '#ffd9a0', 3.4, 0.75, 0.9);
    this.fx.burst(p.x, p.y + 0.8, { count: 60, colors: ['#9ff4ff', '#ffd9f2', '#fff0b8', '#ffffff'], speed: 9, life: 1.3, size: 0.26, gravity: 3, drag: 1.1 });
    this.ui.flashPhase(1);
    this.audio.sfx('phase');
    this.audio.sfx('victory');
  }

  // ---------- Death & respawn ----------

  private handlePlayerDeath(): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    this.cancelFishing(true);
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
    for (const key of ORB_WALLET) state.orbs[key] = 0;
    if (hasLoot) {
      const floor = this.world.floorBelow(p.x, p.y + 0.2, 6) ?? Math.max(p.y, DESERT_ARENA_GROUND_Y);
      this.spawnTombstone(p.x, floor, goldLoss, droppedOrbs);
    }
    // Persist the pile at once. The next life starts at camp, so a reload during the death screen is safe.
    const wStats = this.weaponStats();
    const fullHp = Math.round((100 + wStats.lifeBonus) * wStats.maxHpMult);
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
    if (this.state.flags.wardenDefeated) this.boss.setDefeated(); else this.boss.resetDormant();
    if (this.state.flags.desertKingDefeated) this.king.setDefeated(); else this.king.resetDormant();
    if (this.state.flags.worldEngineDefeated) this.engine.setDefeated(); else this.engine.resetDormant();
    this.fx.clear();
    const p = this.player;
    p.revive(SPAWN_X, SPAWN_Y);
    this.resetBuffs();
    this.refreshPlayerStats(false);
    p.hp = p.maxHp;
    this.useCooldown = 0;
    this.hitstopTimer = 0;
    this.pendingVictory = false;
    this.victoryTimer = 0;
    this.mode = 'playing';
    this.lastZone = 'sanctuary';
    this.camX = clamp(SPAWN_X + 0.9, Math.min(this.halfW, WORLD_W / 2), Math.max(WORLD_W - this.halfW, WORLD_W / 2));
    this.camY = SPAWN_Y + 2.0;
    this.snapCameraNext = true;
    this.resetHazards();
    this.bannerKey = '';
    this.updateArea(0, true);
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
    this.ui.closeChat();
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
    this.ui.closeChat();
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

  // ---------- Chat & cheats (Sturfmode) ----------

  submitChat(raw: string): void {
    const text = raw.trim();
    if (!text) return;
    this.ui.chatPush('you', text);
    if (text.toLowerCase() === 'sturfmode') {
      if (this.cheats.unlocked) this.openCheat();
      else this.unlockCheats();
    }
  }

  unlockCheats(): void {
    this.cheats.unlocked = true;
    try { localStorage.setItem('aetherfall-cheat-unlocked', '1'); } catch { /* storage can be blocked */ }
    this.ui.chatPush('system', CHEAT_UNLOCK_LINE);
    this.ui.toast('Sturfmode accepted — cheat menu unlocked.', 'good', 2600);
    this.openCheat();
  }

  openCheat(): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    this.ui.closeChat();
    this.mode = 'cheat';
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openCheat();
    this.input.reset();
  }

  closeCheat(): void {
    if (this.mode !== 'cheat') return;
    this.mode = 'playing';
    this.ui.closeCheat();
    this.audio.sfx('close');
    this.input.reset();
  }

  // Applies the cheat toggle side effects to the player.
  private applyCheats(): void {
    this.player.godMode = this.cheats.god;
    this.player.flyMode = this.cheats.fly;
    this.player.noclip = this.cheats.noclip;
    this.player.flySpeed = this.cheats.flySpeed;
    this.refreshPlayerStats();
  }

  cheatToggle(key: CheatKey): string {
    this.cheats[key] = !this.cheats[key];
    this.applyCheats();
    const names: Record<CheatKey, string> = {
      god: 'God Mode', fly: 'Flight', noclip: 'Noclip', freeCraft: 'No Crafting Cost', oneHit: 'One-Hit Kill', alwaysRefine: 'Refine Never Fails',
    };
    const flyHint = (key === 'fly' && this.cheats.fly) || (key === 'noclip' && this.cheats.noclip)
      ? '. Close the menu, then use Space/W and S to move up and down.' : '.';
    return `${names[key]}: ${this.cheats[key] ? 'ON' : 'OFF'}${flyHint}`;
  }

  cheatSetFlySpeed(value: number): string {
    const v = clamp(Math.round(Number(value) || 11), 2, 80);
    this.cheats.flySpeed = v;
    this.applyCheats();
    return `Flight speed: ${v} tiles/s.`;
  }

  cheatSpawnMob(kind: string, variant: string): string {
    const allowed: EnemyKind[] = [...WILD_KINDS, 'zombie', 'skeleton', 'drone', 'golem'];
    if (!allowed.includes(kind as EnemyKind)) return 'Unknown creature.';
    const v = (['desert', 'snow', 'mire', 'astral'] as string[]).includes(variant) ? variant as EnemyVariantId : null;
    const p = this.player;
    const x = clamp(p.x + (p.facing >= 0 ? 3.2 : -3.2), 2, WORLD_W - 2);
    this.spawnEnemy(kind as EnemyKind, x, p.y + 0.6, v);
    this.audio.sfx('open');
    return `Spawned a ${kind}${v ? ` (${v} look)` : ''} near you.`;
  }

  cheatSpawnItem(key: string, count: number): string {
    if (!isInvKey(key)) return 'Unknown item.';
    const n = Math.max(1, Math.min(999, Math.round(Number(count) || 1)));
    const added = invAdd(this.state.hotbar, this.state.pack, this.bagCapacity(), key, n, true);
    syncInventoryResources(this.state);
    this.refreshPlayerStats();
    this.saveGame(false);
    if (added <= 0) return 'No room for that item.';
    return `Gave ${added} × ${invKeyName(key)}.`;
  }

  cheatQuick(action: CheatQuick): string {
    const state = this.state;
    const res = state.resources;
    const cap = this.bagCapacity();
    let msg = '';
    if (action === 'heal') {
      this.player.hp = this.player.maxHp;
      msg = 'Healed to full.';
    } else if (action === 'gold') {
      res.gold += 1000;
      msg = '+1,000 gold.';
    } else if (action === 'stones') {
      res.stones += 100;
      msg = '+100 Refinement Stones.';
    } else if (action === 'orbs') {
      for (const orb of ORB_WALLET) state.orbs[orb] += 10;
      msg = '+10 of every orb.';
    } else if (action === 'prisms') {
      state.orbs.soulPrism += 10;
      msg = '+10 Prisms of Souls.';
    } else if (action === 'relics') {
      let n = 0;
      for (const relic of RELICS) {
        if (!hasRelic(state.relics, relic.id)) state.relics.push(relic.id);
        const carried = state.accessories.some((s) => s?.key === relic.id)
          || state.hotbar.some((s) => s?.key === relic.id) || state.pack.some((s) => s?.key === relic.id)
          || state.chests.some((c) => c.slots.some((s) => s?.key === relic.id));
        if (carried) continue;
        const free = state.accessories.indexOf(null);
        if (free >= 0) state.accessories[free] = { key: relic.id, count: 1 };
        else invAdd(state.hotbar, state.pack, cap, relic.id, 1, true);
        n++;
      }
      syncInventoryResources(state);
      msg = n > 0 ? `All relics forged; ${n} new relic item${n === 1 ? '' : 's'} added (worn ones are active).` : 'You already own every relic.';
    } else if (action === 'gear') {
      let n = 0;
      for (const id of WEAPON_IDS) {
        if (this.ownsWeapon(id)) continue;
        state.weapons[id] = createWeapon(id);
        invAdd(state.hotbar, state.pack, cap, id, 1, true);
        n++;
      }
      for (const id of PICKAXE_IDS) {
        if (this.ownsPickaxe(id)) continue;
        state.pickaxes[id] = createDefaultPickaxe(id);
        invAdd(state.hotbar, state.pack, cap, id, 1, true);
        n++;
      }
      syncInventoryResources(state);
      msg = n > 0 ? `Added ${n} weapon/pickaxe item${n === 1 ? '' : 's'} to your inventory.` : 'You already own every weapon and pickaxe.';
    } else if (action === 'mastery') {
      for (const cls of Object.keys(state.classMastery) as WeaponClass[]) {
        const m = state.classMastery[cls];
        m.level = 20;
        m.xp = 0;
      }
      state.mastery.level = state.classMastery.melee.level;
      state.mastery.xp = 0;
      msg = 'All weapon classes set to Mastery Lv 20.';
    } else if (action === 'kill') {
      let n = 0;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        e.takeDamage(999999, 1, false, this.enemyCtx);
        n++;
      }
      msg = n > 0 ? `Struck down ${n} creature${n === 1 ? '' : 's'}.` : 'No creatures nearby.';
    } else if (action === 'reveal') {
      this.exploredMask.fill(0xff);
      this.explorationVersion += 1;
      msg = 'The whole map is revealed.';
    } else {
      return 'Unknown cheat.';
    }
    this.refreshPlayerStats();
    this.saveGame(false);
    return msg;
  }

  // Feet height on the first solid floor at or below fromRow with open air above it.
  private standYFrom(col: number, fromRow: number): number | null {
    const c = clamp(Math.floor(col), 1, WORLD_W - 2);
    for (let row = Math.max(0, fromRow); row < WORLD_H - 1; row++) {
      if (!SOLID_TILES[this.world.getTile(c, row)] && SOLID_TILES[this.world.getTile(c, row + 1)]) return rowTopY(row + 1);
    }
    return null;
  }

  // Nearest sky island column above the low-gravity line, searching outward from the player.
  private skyIslandSpot(): { x: number; y: number } | null {
    const base = clamp(Math.floor(this.player.x), 2, WORLD_W - 3);
    for (let d = 0; d < 900; d++) {
      for (const dir of d === 0 ? [1] : [1, -1]) {
        const col = base + dir * d;
        if (col < 2 || col > WORLD_W - 3) continue;
        for (let row = 0; row <= ZENITH_ROWS; row++) {
          if (SOLID_TILES[this.world.getTile(col, row)]) return { x: col + 0.5, y: rowTopY(row) + 0.05 };
        }
      }
    }
    return null;
  }

  cheatTeleport(id: string): string {
    const p = this.player;
    let x = p.x;
    let y: number | null = null;
    let name = '';
    if (id === 'zenith') {
      const spot = this.skyIslandSpot();
      if (!spot) return 'No sky island found near you. Try from another place.';
      x = spot.x;
      y = spot.y;
      name = 'the Zenith sky islands';
    } else if (id === 'caverns' || id === 'core') {
      const fromRow = id === 'core' ? CORE_TOP_ROW : CAVERN_TOP_ROW;
      x = CAVE_BOSS_SPAWN.x;
      name = id === 'core' ? 'the Core' : 'the Caverns';
      y = this.standYFrom(x, fromRow);
      if (y === null) return `No floor found in ${name}.`;
    } else {
      const biome = id === 'sanctuary' ? null : BIOMES.find((b) => b.id === id);
      if (id !== 'sanctuary' && !biome) return 'Unknown place.';
      x = biome ? biome.c0 + Math.floor((biome.c1 - biome.c0) / 2) : SPAWN_X;
      name = biome ? biome.name : 'the Sanctuary camp';
      // Start the scan just above the local surface so a sky island overhead is never picked,
      // and fall back to the surface top if the first open gap is far underground.
      const sr = this.world.surfaceRows[clamp(Math.floor(x), 0, WORLD_W - 1)] ?? CAMP_SURFACE_ROW;
      const found = this.standYFrom(x, Math.max(0, sr - 1));
      y = found !== null && found >= rowTopY(sr + 6) ? found : rowTopY(sr);
      if (y === null) return `No ground found in ${name}.`;
    }
    p.x = clamp(x, 2, WORLD_W - 2);
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    this.stopMining();
    this.revealAtPlayer(true);
    this.saveGame(false);
    return `Teleported to ${name}.`;
  }

  // ---------- Map exploration (fog of war) ----------

  // Returns a copy so readers cannot change the live mask behind the renderer's back.
  getExploredMask(): Uint8Array {
    return this.exploredMask.slice();
  }

  isExploredMapCell(col: number, row: number): boolean {
    return isMapCellRevealed(this.exploredMask, col, row);
  }

  exploredBoundsInRect(c0: number, r0: number, c1: number, r1: number): ExploredBounds | null {
    return maskExploredBoundsInRect(this.exploredMask, c0, r0, c1, r1);
  }

  private playerMapCell(): { col: number; row: number } {
    return {
      col: clamp(Math.floor(this.player.x), 0, WORLD_W - 1),
      row: clamp(Math.floor(WORLD_H - (this.player.y + 0.45)), 0, WORLD_H - 1),
    };
  }

  // Lights the tiles around the player. It only checks again when the player enters a new map cell.
  private revealAtPlayer(force = false): void {
    const { col, row } = this.playerMapCell();
    if (!force && col === this.lastRevealCol && row === this.lastRevealRow) return;
    this.lastRevealCol = col;
    this.lastRevealRow = row;
    if (revealMaskCircle(this.exploredMask, col, row, REVEAL_RADIUS)) this.explorationVersion++;
  }

  // Loads saved exploration, or seeds the starting camp (and the current spot for older saves)
  // when the save has no exploration record yet.
  private initExploration(): void {
    const saved = decodeExplored(this.state.explored);
    this.exploredMask = saved ?? createExploredMask();
    if (!saved) {
      const spawnCol = clamp(Math.floor(SPAWN_X), 0, WORLD_W - 1);
      const spawnRow = clamp(Math.floor(WORLD_H - (SPAWN_Y + 0.45)), 0, WORLD_H - 1);
      revealMaskCircle(this.exploredMask, spawnCol, spawnRow, REVEAL_RADIUS);
    }
    this.explorationVersion++;
    this.lastRevealCol = -1;
    this.lastRevealRow = -1;
  }

  // World Map: freezes the action like the inventory, with panic-guard during a boss fight.
  openMap(): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    if (this.bossFightActive) {
      this.audio.sfx('click');
      this.ui.toast('No time to read the map — finish the fight first!', 'danger', 2200);
      return;
    }
    this.ui.closeChat();
    this.mode = 'map';
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openMap();
    this.input.reset();
  }

  closeMap(): void {
    if (this.mode !== 'map') return;
    this.mode = 'playing';
    this.ui.closeMap();
    this.audio.sfx('close');
    this.input.reset();
  }

  openWorkshop(tab: WorkshopTab = 'refine', item: RefineTarget = 'sword', fromTable = tab === 'table', fromAngler = tab === 'fishing'): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    if (this.bossFightActive) {
      this.audio.sfx('click');
      this.ui.toast('No time to forge — finish the fight first!', 'danger', 2400);
      return;
    }
    this.stopMining();
    this.ui.closeChat();
    this.workshopDirty = false;
    this.mode = 'workshop';
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openWorkshop(tab, item, fromTable, fromAngler);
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

  // ---------- Backpack, storage chests & chest overlay ----------

  // Keeps the stored chest list in step with the world after it is rebuilt. Placed chests always
  // have a store; world treasure chests get one only after they are opened (their loot is seeded then).
  private syncChests(): void {
    const kept: ChestSave[] = [];
    for (let row = 0; row < WORLD_H; row++) {
      for (let col = 0; col < WORLD_W; col++) {
        const tile = this.world.getTile(col, row);
        if (tile !== Tile.Chest && tile !== Tile.Treasure) continue;
        const key = tileKey(col, row);
        const existing = findChest(this.state.chests, key);
        if (existing) kept.push(existing);
        else if (tile === Tile.Chest) kept.push({ key, slots: createChestSlots() });
      }
    }
    this.state.chests = kept;
  }

  // Finds (or creates) the 24-slot store for a placed chest or a world treasure chest. The first time
  // a world treasure chest opens, its slots are seeded from the loot table and its wallet loot is
  // granted; `note` reports that gain so the chest overlay shows it.
  private openChestStore(key: number): { chest: ChestSave; note: string } | null {
    const existing = findChest(this.state.chests, key);
    if (existing) return { chest: existing, note: '' };
    if (key < 0 || key >= WORLD_W * WORLD_H) return null;
    const col = key % WORLD_W;
    const row = Math.floor(key / WORLD_W);
    const tile = this.world.getTile(col, row);
    const slots = createChestSlots();
    let note = '';
    if (tile === Tile.Treasure) {
      const cfg = this.world.treasureAt(col, row);
      if (!cfg) return null;
      for (const [k, n] of cfg.items) chestAdd(slots, k, n);
      note = this.grantTreasureWallet(cfg, col, row);
    } else if (tile !== Tile.Chest) {
      return null;
    }
    const chest: ChestSave = { key, slots };
    this.state.chests.push(chest);
    return { chest, note };
  }

  openInventory(): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    if (this.bossFightActive) {
      this.audio.sfx('click');
      this.ui.toast('No time to rummage — finish the fight first!', 'danger', 2200);
      return;
    }
    this.ui.closeChat();
    this.mode = 'inventory';
    this.storageDirty = false;
    this.cursor = null;
    this.cursorOrigin = null;
    this.audio.unlock();
    this.audio.sfx('open');
    this.ui.openStorage({ kind: 'bag', key: -1, note: '', tone: '' });
    this.input.reset();
  }

  // The Deepstone Vault chest stays shut while its Golem lives, so the Warden's Seal cannot be
  // taken early. A chest that was already opened (an older save) keeps working.
  private vaultChestLocked(key: number): boolean {
    if (this.state.flags.caveBossDefeated) return false;
    const col = key % WORLD_W;
    const row = Math.floor(key / WORLD_W);
    if (col !== DEEPSTONE_VAULT_CHEST.col || row !== DEEPSTONE_VAULT_CHEST.row) return false;
    return findChest(this.state.chests, key) === undefined;
  }

  openChest(key: number): void {
    if (this.mode !== 'playing' || this.pendingVictory || this.player.dead) return;
    if (this.bossFightActive) return;
    if (this.vaultChestLocked(key)) {
      this.audio.sfx('click');
      this.ui.toast('The Deepstone Golem guards this chest. Fell it first.', 'danger', 2800);
      return;
    }
    const opened = this.openChestStore(key);
    if (!opened) return;
    this.mode = 'chest';
    this.storageChestKey = key;
    this.storageDirty = false;
    this.cursor = null;
    this.cursorOrigin = null;
    this.audio.unlock();
    this.audio.sfx('chest');
    this.ui.openStorage({ kind: 'chest', key, note: opened.note, tone: opened.note ? 'info' : '' });
    this.input.reset();
    // A first-open world chest changes the wallet and adds a new store, so write it now.
    if (opened.note) this.saveGame(false);
  }

  closeStorage(): void {
    if (this.mode !== 'inventory' && this.mode !== 'chest') return;
    // A stack still held by the cursor goes back to its origin, then the pack/chest, before closing.
    this.returnCursor();
    this.mode = 'playing';
    this.storageChestKey = -1;
    this.ui.closeStorage();
    this.audio.sfx('close');
    this.syncHeldVisual();
    if (this.storageDirty) {
      this.storageDirty = false;
      this.saveGame(false);
    }
    this.input.reset();
  }

  // ---------- Cursor-held stacks, quick transfer and sorting ----------

  private storageOpen(): boolean {
    return this.mode === 'inventory' || this.mode === 'chest';
  }

  private openStorageChest(): ChestSave | undefined {
    return this.mode === 'chest' ? findChest(this.state.chests, this.storageChestKey) : undefined;
  }

  private markStorageDirty(): void {
    syncInventoryResources(this.state);
    this.syncHeldVisual();
    this.storageDirty = true;
  }

  // Returns the cursor stack to its origin slot when possible, otherwise merges it into the pack,
  // hotbar or open chest. No item can be lost by closing the inventory while carrying a stack.
  returnCursor(): void {
    const cur = this.cursor;
    if (!cur || cur.count <= 0) {
      this.cursor = null;
      this.cursorOrigin = null;
      return;
    }
    const max = stackMaxFor(cur.key);
    const origin = this.cursorOrigin;
    const finish = (): void => {
      if (this.cursor && this.cursor.count <= 0) {
        this.cursor = null;
        this.cursorOrigin = null;
      }
      this.markStorageDirty();
    };
    if (origin && origin.kind === 'accessory') {
      const at = this.state.accessories[origin.index] ?? null;
      if (!at) {
        this.state.accessories[origin.index] = { key: cur.key, count: cur.count };
        cur.count = 0;
        finish();
        return;
      }
    }
    if (origin && origin.kind !== 'chest') {
      const target = origin.kind === 'hotbar' ? this.state.hotbar : this.state.pack;
      const at = target[origin.index] ?? null;
      const locked = origin.kind === 'pack' && origin.index >= this.bagCapacity() && !at;
      if (!locked) {
        if (!at) {
          target[origin.index] = { key: cur.key, count: cur.count };
          cur.count = 0;
          finish();
          return;
        }
        if (at.key === cur.key && at.count < max) {
          const move = Math.min(max - at.count, cur.count);
          at.count += move;
          cur.count -= move;
          if (cur.count <= 0) { finish(); return; }
        }
      }
    }
    if (origin?.kind === 'chest') {
      const chest = this.openStorageChest();
      const at = chest?.slots[origin.index] ?? null;
      if (chest && !at) {
        chest.slots[origin.index] = { key: cur.key, count: cur.count };
        cur.count = 0;
        finish();
        return;
      }
      if (chest && at && at.key === cur.key && at.count < max) {
        const move = Math.min(max - at.count, cur.count);
        at.count += move;
        cur.count -= move;
        if (cur.count <= 0) { finish(); return; }
      }
    }
    const added = invAdd(this.state.hotbar, this.state.pack, this.bagCapacity(), cur.key, cur.count, true);
    cur.count -= added;
    if (cur.count > 0) {
      const chest = this.openStorageChest();
      if (chest) cur.count -= chestAdd(chest.slots, cur.key, cur.count);
    }
    if (cur.count <= 0) finish();
    else this.markStorageDirty();
  }

  // Moves a whole stack from the open chest into the carried inventory. Tools go to the first empty
  // hotbar slot when possible so the pickaxe and sword return to their quick-access places.
  private addFromChest(key: InvKey, count: number): number {
    if (isPickaxeKey(key) || isWeaponId(key)) {
      const free = this.state.hotbar.indexOf(null);
      if (free >= 0) {
        const take = Math.min(stackMaxFor(key), count);
        this.state.hotbar[free] = { key, count: take };
        return take;
      }
    }
    return invAdd(this.state.hotbar, this.state.pack, this.bagCapacity(), key, count, false);
  }

  private slotStackAt(kind: SlotKind, index: number): InvStack | null {
    if (kind === 'hotbar') return this.state.hotbar[index] ?? null;
    if (kind === 'pack') return this.state.pack[index] ?? null;
    if (kind === 'accessory') return this.state.accessories[index] ?? null;
    return this.openStorageChest()?.slots[index] ?? null;
  }

  // Terraria-style slot click:
  //  - left click picks up / places / swaps / merges a whole stack
  //  - right click picks up half, or places one item
  //  - Shift-click moves a whole stack between the open chest and the inventory
  invSlotClick(kind: SlotKind, index: number, opts: { right?: boolean; shift?: boolean } = {}): StorageNote {
    if (!this.storageOpen()) return { text: 'Open your inventory to move items.', tone: 'fail' };
    const idx = Math.round(index);
    if (kind === 'hotbar') {
      if (idx < 0 || idx >= HOTBAR_SIZE) return { text: '', tone: '' };
    } else if (kind === 'pack') {
      if (idx < 0 || idx >= PACK_MAX) return { text: '', tone: '' };
    } else if (kind === 'accessory') {
      if (idx < 0 || idx >= ACCESSORY_SLOTS) return { text: '', tone: '' };
    } else {
      if (this.mode !== 'chest') return { text: 'Open a chest first.', tone: 'fail' };
      if (idx < 0 || idx >= CHEST_SLOTS) return { text: '', tone: '' };
    }
    const chest = this.openStorageChest();
    if (kind === 'chest' && !chest) return { text: 'This chest is no longer open.', tone: 'fail' };
    const slots = kind === 'hotbar' ? this.state.hotbar : kind === 'pack' ? this.state.pack : kind === 'accessory' ? this.state.accessories : chest!.slots;
    const slot = slots[idx] ?? null;
    const cur = this.cursor;
    const cap = this.bagCapacity();

    // Locked pack slots beyond the current capacity are visible but cannot be used (overflow occupied ones stay usable).
    if (kind === 'pack' && idx >= cap && !slot) {
      this.audio.sfx('click');
      return { text: `Pack slot locked (${idx + 1} of ${PACK_MAX}). Craft a Leather Satchel (+10) and an Aether-Weave Backpack (+20) at the Forge → Provisions.`, tone: 'fail' };
    }

    // Shift-click quick transfer: accessory slots take relics on and off, and an open chest trades stacks.
    if (opts.shift && !cur) {
      if (!slot) return { text: '', tone: '' };
      const name = invKeyName(slot.key);
      if (kind === 'accessory') {
        const added = invAdd(this.state.hotbar, this.state.pack, this.bagCapacity(), slot.key, slot.count, false);
        if (added <= 0) {
          this.audio.sfx('click');
          return { text: `No room in your pack for ${name}.`, tone: 'fail' };
        }
        slots[idx] = null;
        this.markStorageDirty();
        this.audio.sfx('pickup');
        return { text: `Took off ${name}. Its bonus is off until you wear it again.`, tone: 'ok' };
      }
      if (kind !== 'chest' && isRelicKey(slot.key)) {
        const free = this.state.accessories.indexOf(null);
        if (free < 0) {
          this.audio.sfx('click');
          return { text: `All ${ACCESSORY_SLOTS} accessory slots are full. Take one off first.`, tone: 'fail' };
        }
        this.state.accessories[free] = { key: slot.key, count: 1 };
        slots[idx] = null;
        this.markStorageDirty();
        this.audio.sfx('place');
        return { text: `Wore ${name}. Its bonus is active.`, tone: 'ok' };
      }
      if (kind === 'chest') {
        const added = this.addFromChest(slot.key, slot.count);
        if (added <= 0) {
          this.audio.sfx('click');
          return { text: `No room for ${name} in your inventory.`, tone: 'fail' };
        }
        const total = slot.count;
        slot.count -= added;
        if (slot.count <= 0) slots[idx] = null;
        this.markStorageDirty();
        this.audio.sfx('pickup');
        return { text: added < total ? `Took ${added} ${name}; the rest stays in the chest (inventory full).` : `Took ${added} ${name}.`, tone: 'ok' };
      }
      if (!chest) return { text: 'Open a Storage Chest to quick-transfer items.', tone: '' };
      const moved = chestAdd(chest.slots, slot.key, slot.count);
      if (moved <= 0) {
        this.audio.sfx('click');
        return { text: `The chest is full — ${name} stays in your inventory.`, tone: 'fail' };
      }
      const total = slot.count;
      slot.count -= moved;
      if (slot.count <= 0) slots[idx] = null;
      this.markStorageDirty();
      this.audio.sfx('place');
      return { text: moved < total ? `Stored ${moved} ${name}; the rest stays in your inventory (chest full).` : `Stored ${moved} ${name} in the chest.`, tone: 'ok' };
    }

    // Cursor is empty: pick up a stack (or half on right-click).
    if (!cur) {
      if (!slot) return { text: '', tone: '' };
      const take = opts.right ? Math.ceil(slot.count / 2) : slot.count;
      slots[idx] = slot.count - take > 0 ? { key: slot.key, count: slot.count - take } : null;
      this.cursor = { key: slot.key, count: take };
      this.cursorOrigin = { kind, index: idx };
      this.markStorageDirty();
      this.audio.sfx('click');
      return { text: '', tone: '' };
    }

    // Only relic items fit in the accessory slots.
    if (kind === 'accessory' && !isRelicKey(cur.key)) {
      this.audio.sfx('click');
      return { text: 'Only relics fit in accessory slots. Forge a relic, then put it here.', tone: 'fail' };
    }

    // Cursor holds a stack, right-click: place exactly one item.
    if (opts.right) {
      if (slot && slot.key !== cur.key) return { text: '', tone: '' };
      const max = stackMaxFor(cur.key);
      if (slot && slot.count >= max) return { text: '', tone: '' };
      if (!slot) slots[idx] = { key: cur.key, count: 1 };
      else slot.count += 1;
      cur.count -= 1;
      if (cur.count <= 0) {
        this.cursor = null;
        this.cursorOrigin = null;
      }
      this.markStorageDirty();
      this.audio.sfx('place');
      return { text: '', tone: '' };
    }

    // Cursor holds a stack, left-click: place on empty, merge into a partial stack, or swap.
    const name = invKeyName(cur.key);
    if (!slot) {
      slots[idx] = { key: cur.key, count: cur.count };
      this.cursor = null;
      this.cursorOrigin = null;
      this.markStorageDirty();
      this.audio.sfx('place');
      return { text: `Placed ${cur.count} ${name}.`, tone: 'ok' };
    }
    const max = stackMaxFor(slot.key);
    if (slot.key === cur.key && slot.count < max) {
      const move = Math.min(max - slot.count, cur.count);
      slot.count += move;
      cur.count -= move;
      if (cur.count <= 0) {
        this.cursor = null;
        this.cursorOrigin = null;
      }
      this.markStorageDirty();
      this.audio.sfx('place');
      return { text: '', tone: '' };
    }
    if (slot.key === cur.key) return { text: '', tone: '' };
    const old = slot;
    slots[idx] = { key: cur.key, count: cur.count };
    this.cursor = old;
    this.cursorOrigin = { kind, index: idx };
    this.markStorageDirty();
    this.audio.sfx('place');
    return { text: `Swapped ${name} and ${invKeyName(old.key)}.`, tone: 'ok' };
  }

  // Moves every carried stack (pack first, then hotbar) into the open chest as far as it fits.
  storageDepositAll(): StorageNote {
    const chest = this.openStorageChest();
    if (!chest) return { text: 'This chest is no longer open.', tone: 'fail' };
    if (this.cursor) this.returnCursor();
    let movedAny = 0;
    let left = 0;
    for (const arr of [this.state.pack, this.state.hotbar]) {
      for (let i = 0; i < arr.length; i++) {
        const stack = arr[i];
        if (!stack) continue;
        const moved = chestAdd(chest.slots, stack.key, stack.count);
        if (moved > 0) {
          stack.count -= moved;
          movedAny += moved;
          if (stack.count <= 0) arr[i] = null;
        }
        if (stack.count > 0) left += stack.count;
      }
    }
    if (movedAny === 0) {
      this.audio.sfx('click');
      return { text: left > 0 ? 'The chest is full — nothing more fits.' : 'Your inventory has nothing to store.', tone: 'fail' };
    }
    this.markStorageDirty();
    this.audio.sfx('place');
    return {
      text: left > 0 ? `Stored ${movedAny} items; ${left} stayed in your inventory (chest full).` : `Stored all ${movedAny} items in the chest.`,
      tone: 'ok',
    };
  }

  // Takes as many stacks from the open chest as the carried inventory can hold.
  storageTakeAll(): StorageNote {
    const chest = this.openStorageChest();
    if (!chest) return { text: 'This chest is no longer open.', tone: 'fail' };
    const cap = this.bagCapacity();
    let movedAny = 0;
    let left = 0;
    for (let i = 0; i < chest.slots.length; i++) {
      const stack = chest.slots[i];
      if (!stack) continue;
      const added = this.addFromChest(stack.key, stack.count);
      if (added > 0) {
        stack.count -= added;
        movedAny += added;
      }
      if (stack.count <= 0) chest.slots[i] = null;
      else left += stack.count;
    }
    if (movedAny === 0) {
      this.audio.sfx('click');
      return { text: left > 0 ? 'Inventory full — nothing can be taken out.' : 'The chest is empty.', tone: 'fail' };
    }
    this.markStorageDirty();
    this.audio.sfx('pickup');
    return {
      text: left > 0 ? `Took ${movedAny} items; ${left} stayed in the chest (inventory full).` : `Took all ${movedAny} items from the chest.`,
      tone: 'ok',
    };
  }

  // Sorts the unlocked pack (tools first, then materials and supplies); the hotbar stays untouched.
  sortPack(): StorageNote {
    if (!this.storageOpen()) return { text: 'Open your inventory to sort it.', tone: 'fail' };
    if (this.cursor) this.returnCursor();
    const cap = this.bagCapacity();
    const overflow = this.state.pack.slice(cap);
    const sorted = sortSlots(this.state.pack, cap).concat(overflow);
    while (sorted.length < PACK_MAX) sorted.push(null);
    this.state.pack = sorted.slice(0, PACK_MAX);
    this.markStorageDirty();
    this.audio.sfx('place');
    return { text: 'Sorted pack (tools first, then materials and supplies). The hotbar is unchanged.', tone: 'ok' };
  }

  // Sorts the open chest by the same order as the pack.
  sortChest(): StorageNote {
    const chest = this.openStorageChest();
    if (!chest) return { text: 'This chest is no longer open.', tone: 'fail' };
    chest.slots = sortSlots(chest.slots, CHEST_SLOTS);
    if (this.cursor) this.cursorOrigin = null;
    this.markStorageDirty();
    this.audio.sfx('place');
    return { text: 'Sorted chest.', tone: 'ok' };
  }

  // Reads the slot under the cursor; used by the UI for hover info and drag-out.
  slotAt(kind: SlotKind, index: number): InvStack | null {
    return this.slotStackAt(kind, index);
  }

  get openChestKey(): number {
    return this.mode === 'chest' ? this.storageChestKey : -1;
  }

  private resetBuffs(): void {
    this.swiftTimer = 0;
    this.wellFedTimer = 0;
    this.stewTimer = 0;
    this.skewerTimer = 0;
    this.anglerTimer = 0;
    this.teslaTimer = 0;
    this.aegisTimer = 0;
    this.aegisCooldown = 0;
  }

  // The World Thread button asks the UI which Forge tab fits the current step.
  questAction(tab: WorkshopTab = 'refine'): void {
    if (this.mode !== 'playing' || this.pendingVictory) return;
    // Forging and refining only happen at their NPC or station in the sanctuary. Point the way.
    if (tab === 'refine') {
      this.ui.toast('Refinement is Kaelen\'s work. Walk to Kaelen, the Ashen Smith, in the sanctuary and press E.', 'info', 3400);
    } else if (tab === 'attune') {
      this.ui.toast('Elara, the Void-Weaver, rewrites affixes. Walk to her in the sanctuary and press E.', 'info', 3400);
    } else if (tab === 'provisions') {
      this.ui.toast('Cooking and brewing happen at the Cooking Pot or the Alchemy Table in the sanctuary. Press E there.', 'info', 3400);
    } else {
      this.ui.toast('Forging happens at the Crafting Table in the sanctuary. Walk to it and press E.', 'info', 3400);
    }
  }

  handleUIAction(action: string): void {
    switch (action) {
      case 'resume':
        this.closePause();
        break;
      case 'toggle-sound':
        this.toggleSound();
        this.ui.refreshPauseSound();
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
      case 'close-map':
        this.closeMap();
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

  refineItem(itemId: RefineTarget): WorkshopResult {
    const state = this.state;
    const isPick = isPickaxeId(itemId);
    if (isPick && !this.ownsPickaxe(itemId)) {
      this.audio.sfx('click');
      return { tone: 'info', text: `${PICKAXE_DEFS[itemId as PickaxeId].name} is not forged yet. Forge it at the Crafting Table in the sanctuary first.` };
    }
    if (!isPick && !this.ownsWeapon(itemId as WeaponId)) {
      this.audio.sfx('click');
      return { tone: 'info', text: `${WEAPON_DEFS[itemId as WeaponId].name} is not forged yet. Forge it at the Crafting Table in the sanctuary first.` };
    }
    const item = isPick ? this.pickaxeItem(itemId as PickaxeId) : this.weaponItem(itemId as WeaponId);
    const name = item.name;
    const lvl = item.upgradeLevel;
    if (lvl >= 9) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'Already at peak refinement — +9 Awakened.' };
    }
    const step = REFINE_STEPS[lvl];
    const res = state.resources;
    if (!this.cheats.freeCraft && (res.stones < step.stones || res.gold < step.gold)) {
      this.audio.sfx('upgradeFail');
      const lackStone = res.stones < step.stones;
      return { tone: 'fail', text: `Not enough ${lackStone ? 'Refinement Stones' : 'gold'} for a +${lvl + 1} attempt.` };
    }
    if (!this.cheats.freeCraft) {
      res.stones -= step.stones;
      res.gold -= step.gold;
    }
    const success = step.rate >= 1 || this.cheats.alwaysRefine || Math.random() < step.rate;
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
          text: isPick
            ? `<b>AWAKENED!</b> ${name} reaches +9 and bursts into golden light. It mines a 2×2 area and doubles ore drops.`
            : `<b>AWAKENED!</b> ${name} reaches +9 and bursts into golden light. It gains +80% damage and a golden aura.`,
        };
      } else {
        const bonus = Math.round(UPGRADE_BONUS[item.upgradeLevel] * 100);
        result = isPick
          ? { tone: 'success', text: `Refinement succeeded! ${name} is now <b>+${item.upgradeLevel}</b> (+${item.upgradeLevel * 6}% mining speed). Break power stays ${this.pickaxeStats(item.id as PickaxeId).power}.` }
          : { tone: 'success', text: `Refinement succeeded! ${name} is now <b>+${item.upgradeLevel}</b> (+${bonus}% stat bonus).` };
      }
    } else {
      item.upgradeLevel = 5;
      this.audio.sfx('upgradeFail');
      result = { tone: 'fail', text: `Refinement failed. The ${isPick ? 'pickaxe' : 'blade'} fractures — downgraded to <b>+5</b>. Refinement Stones and gold were spent.` };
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

  applyOrb(orb: OrbType, itemId?: WeaponId): WorkshopResult {
    const state = this.state;
    const info = ORB_INFO[orb];
    if (state.orbs[orb] <= 0) {
      this.audio.sfx('orbFail');
      return { tone: 'fail', text: `No ${info.name} left. More drop from forest creatures and the Warden.` };
    }
    const target = itemId && this.ownsWeapon(itemId) ? this.weaponItem(itemId) : state.sword;
    if (orb === 'corrupted') {
      if (!state.flags.shattering) {
        this.audio.sfx('orbFail');
        return { tone: 'fail', text: 'The Corrupted Orb is dormant. Only The Shattering wakes it.' };
      }
      if (target.affixes.prefix?.cosmic && target.affixes.suffix?.cosmic) {
        this.audio.sfx('orbFail');
        return { tone: 'fail', text: 'Both affix slots already hold cosmic power. Nothing is left to corrupt.' };
      }
      // GDD §4.1: a Corrupted Orb has a 20% chance to destroy the weapon before it grants its God Stat.
      if (Math.random() < CORRUPTED_DESTROY_CHANCE) {
        state.orbs.corrupted -= 1;
        const name = target.name;
        const lastWeapon = this.destroyWeapon(target.id as WeaponId);
        this.audio.sfx('upgradeFail');
        this.afterWorkshopChange();
        this.saveGame(false);
        this.workshopDirty = false;
        return {
          tone: 'fail',
          text: lastWeapon
            ? `<b>The Corrupted Orb turns on you!</b> ${name} shatters into dust. It was your last weapon, so a plain +0 copy is left in your pack.`
            : `<b>The Corrupted Orb turns on you!</b> ${name} shatters into dust and is destroyed.`,
        };
      }
    }
    const res: OrbResult = applyOrbToItem(target, orb);
    if (!res.ok) {
      this.audio.sfx('orbFail');
      return { tone: 'fail', text: res.message };
    }
    state.orbs[orb] -= 1;
    this.audio.sfx('orb');
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: orb === 'exalted' || orb === 'corrupted' ? 'gold' : 'success', text: res.message };
  }

  // The Corrupted Orb's 20% backlash: strips the weapon from every slot and forgets its record.
  // Returns true when it was the player's last weapon: a plain +0 copy is left so they stay armed.
  private destroyWeapon(id: WeaponId): boolean {
    const state = this.state;
    const wasEquipped = state.sword.id === id;
    const strip = (slots: (InvStack | null)[]): void => {
      for (let i = 0; i < slots.length; i++) if (slots[i]?.key === id) slots[i] = null;
    };
    strip(state.hotbar);
    strip(state.pack);
    for (const c of state.chests) strip(c.slots);
    const otherId = WEAPON_IDS.find((w) => w !== id && this.ownsWeapon(w));
    if (otherId) {
      delete (state.weapons as Partial<Record<WeaponId, ItemInstance>>)[id];
      syncInventoryResources(state);
      if (wasEquipped) this.equipWeapon(otherId);
      return false;
    }
    state.weapons[id] = createWeapon(id);
    state.sword = state.weapons[id];
    invAdd(state.hotbar, state.pack, this.bagCapacity(), id, 1, true);
    syncInventoryResources(state);
    this.refreshPlayerStats();
    return true;
  }

  // Hardmode shop (GDD §8.4): after The Shattering, Elara sells Corrupted Orbs for gold.
  buyCorruptedOrb(): WorkshopResult {
    const state = this.state;
    if (!state.flags.shattering) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'Elara only sells Corrupted Orbs after The Shattering.' };
    }
    if (state.resources.gold < CORRUPTED_ORB_PRICE) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough gold. A Corrupted Orb costs ${formatNumber(CORRUPTED_ORB_PRICE)} gold.` };
    }
    state.resources.gold -= CORRUPTED_ORB_PRICE;
    state.orbs.corrupted += 1;
    this.audio.sfx('buy');
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: `Bought 1 Corrupted Orb for ${formatNumber(CORRUPTED_ORB_PRICE)} gold. Apply it at the bench: cosmic power, and a 20% chance the weapon is destroyed.` };
  }

  // GDD 5.5: the Nameless Medium moves Mastery levels from one weapon class to another for a 25% XP toll.
  // `levels` <= 0 means "all spare levels" (everything above Lv 1). The source keeps the XP in its current bar.
  transferSouls(source: WeaponClass, target: WeaponClass, levels: number): WorkshopResult {
    const state = this.state;
    const src = this.getClassMastery(source);
    const dst = this.getClassMastery(target);
    const srcName = WEAPON_CLASS_BY_ID[source].name;
    const dstName = WEAPON_CLASS_BY_ID[target].name;
    if (source === target) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'Choose two different classes: one gives the XP, the other receives it.' };
    }
    const maxLevels = src.level - 1;
    if (maxLevels <= 0) {
      this.audio.sfx('click');
      return { tone: 'info', text: `${srcName} Mastery is Lv 1 — it has no levels to give. Earn XP with ${srcName} weapons first.` };
    }
    const move = levels <= 0 ? maxLevels : Math.max(1, Math.min(Math.floor(levels), maxLevels));
    const xp = masteryXpForLevels(src.level - move, src.level);
    const cost = soulTransferCost(xp);
    const res = state.resources;
    const lack: string[] = [];
    const shortPrisms = cost.prisms - state.orbs.soulPrism;
    if (shortPrisms > 0) lack.push(`${shortPrisms} more Prism${shortPrisms === 1 ? '' : 's'} of Souls`);
    if (res.aetherDust < cost.dust) lack.push(`${cost.dust - res.aetherDust} more Aether Dust`);
    if (res.gold < cost.gold) lack.push(`${formatNumber(cost.gold - res.gold)} more gold`);
    if (lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `The Medium needs ${lack.join(', ')}.` };
    }
    if (!this.inventoryTx([['aetherDust', cost.dust]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'The Aether Dust could not be taken from your pack.' };
    }
    state.orbs.soulPrism -= cost.prisms;
    res.gold -= cost.gold;
    const oldSrcLevel = src.level;
    const gained = Math.floor(xp * (1 - SOUL_TRANSFER_TAX));
    const nextDst = masteryAtXp(masteryTotalXp(dst) + gained);
    const dstLevels = nextDst.level - dst.level;
    dst.level = nextDst.level;
    dst.xp = nextDst.xp;
    // The source loses the given levels but keeps the XP in its current bar; the bar is re-normalized.
    const keptXp = src.xp;
    const nextSrc = masteryAtXp(masteryXpForLevels(1, oldSrcLevel - move) + keptXp);
    src.level = nextSrc.level;
    src.xp = nextSrc.xp;
    const refunded = trimSkillRanks(source, src);
    this.audio.sfx('upgradeSuccess');
    if (dstLevels > 0) this.audio.sfx('star');
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    const parts = [
      `<b>Soul Transference complete.</b> ${srcName} Mastery falls from Lv ${oldSrcLevel} to <b>Lv ${src.level}</b>.`,
      `${dstName} Mastery gains ${formatNumber(gained)} XP (the Medium keeps 25%) and ${dstLevels > 0 ? `rises to <b>Lv ${dst.level}</b>.` : `now sits at Lv ${dst.level}.`}`,
    ];
    if (refunded > 0) parts.push(`${refunded} spent skill rank${refunded === 1 ? '' : 's'} in ${srcName} were unlearned to fit the lower level — those points are free to spend at the Crafting Table.`);
    return { tone: 'gold', text: parts.join(' ') };
  }

  craftAwakening(): WorkshopResult {
    const state = this.state;
    const res = state.resources;
    if (state.flags.wardenDefeated) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'The Overgrown Warden has already fallen. The Awakening is no longer needed.' };
    }
    if (res.awakening > 0) {
      this.audio.sfx('click');
      return { tone: 'info', text: "You already carry Warden's Awakening. Select it on the hotbar and press LMB anywhere to summon the Overgrown Warden." };
    }
    const lack: string[] = [];
    if (res.gears < RECIPE.gears) lack.push(`${RECIPE.gears - res.gears} more Ancient Gear${RECIPE.gears - res.gears === 1 ? '' : 's'}`);
    if (res.wood < RECIPE.wood) lack.push(`${RECIPE.wood - res.wood} more Wood`);
    if (res.fallenStars < RECIPE.fallenStars) lack.push(`${RECIPE.fallenStars - res.fallenStars} more Fallen Star`);
    if (res.wardenSeal < RECIPE.wardenSeal) lack.push("1 Warden's Seal (from the Deepstone Vault chest)");
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you still need ${lack.join(', ')}.` };
    }
    if (!this.inventoryTx([['gears', RECIPE.gears], ['wood', RECIPE.wood], ['fallenStars', RECIPE.fallenStars], ['wardenSeal', RECIPE.wardenSeal]], [['awakening', 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — make room before forging the Awakening.' };
    }
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('star'); }, 180);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: "<b>Warden's Awakening forged!</b> Put it on the hotbar, select it and press LMB anywhere in the world to summon the Overgrown Warden." };
  }

  // Crafting Table: forges the Engine Sigil once the Desert King has fallen.
  craftEngineSigil(): WorkshopResult {
    const state = this.state;
    const r = state.resources;
    if (!state.flags.desertKingDefeated) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'The Engine Sigil waits for the Desert King to fall. Wake him at the Sun Throne first.' };
    }
    if (state.flags.worldEngineDefeated) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'The World Engine is already silent. The Sigil is no longer needed.' };
    }
    if (r.engineSigil > 0) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'You already carry the Engine Sigil. Select it on the hotbar and press LMB anywhere to summon The World Engine.' };
    }
    const lack: string[] = [];
    if (r.ignisOre < ENGINE_RECIPE.ignisOre) lack.push(`${ENGINE_RECIPE.ignisOre - r.ignisOre} more Ignis Ore`);
    if (r.abyssalOre < ENGINE_RECIPE.abyssalOre) lack.push(`${ENGINE_RECIPE.abyssalOre - r.abyssalOre} more Abyssal Ore`);
    if (r.prismShards < ENGINE_RECIPE.prismShards) lack.push(`${ENGINE_RECIPE.prismShards - r.prismShards} more Prismatic Shard${ENGINE_RECIPE.prismShards - r.prismShards === 1 ? '' : 's'}`);
    if (r.gold < ENGINE_RECIPE.gold) lack.push(`${formatNumber(ENGINE_RECIPE.gold - r.gold)} more gold`);
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you still need ${lack.join(', ')}.` };
    }
    if (!this.inventoryTx([['ignisOre', ENGINE_RECIPE.ignisOre], ['abyssalOre', ENGINE_RECIPE.abyssalOre], ['prismShards', ENGINE_RECIPE.prismShards]], [['engineSigil', 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — make room before forging the Engine Sigil.' };
    }
    if (!this.cheats.freeCraft) r.gold -= ENGINE_RECIPE.gold;
    this.moveItemToHotbar('engineSigil');
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('star'); }, 180);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: '<b>Engine Sigil forged!</b> Put it on the hotbar, select it and press LMB anywhere in the world to summon The World Engine.' };
  }

  // Moves a freshly forged item from the pack to an empty hotbar slot when one is free.
  private moveItemToHotbar(key: ItemKey): void {
    if (this.state.hotbar.some((s) => s?.key === key)) return;
    const pi = this.state.pack.findIndex((s) => s?.key === key);
    const free = this.state.hotbar.indexOf(null);
    if (pi < 0 || free < 0) return;
    this.state.hotbar[free] = this.state.pack[pi];
    this.state.pack[pi] = null;
    syncInventoryResources(this.state);
  }

  // Crafting Table: forges a weapon of the chosen type as a real tool item. The player keeps every
  // weapon they forge, so a new weapon never replaces an old one.
  craftWeapon(id: WeaponId): WorkshopResult {
    const def = WEAPON_DEFS[id];
    if (!def) return { tone: 'info', text: 'Unknown weapon.' };
    const state = this.state;
    if (this.ownsWeapon(id)) {
      this.audio.sfx('click');
      return { tone: 'info', text: `You already forged the ${def.name}. It is in your pack, hotbar or a storage chest.` };
    }
    const res = state.resources;
    const missing: string[] = [];
    for (const [key, need] of def.recipe) {
      const have = res[key] ?? 0;
      if (have < need) missing.push(`${need - have} more ${ITEM_DEFS[key]?.name ?? key}`);
    }
    if (res.gold < def.gold) missing.push(`${formatNumber(def.gold - res.gold)} more gold`);
    if (!this.cheats.freeCraft && missing.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you still need ${missing.join(', ')}.` };
    }
    if (!this.inventoryTx(def.recipe, [[id, 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — make room in your pack before forging this weapon.' };
    }
    if (!this.cheats.freeCraft) res.gold -= def.gold;
    state.weapons[id] = createWeapon(id);
    // Move the new weapon to the first empty hotbar slot when one is free, like a forged pickaxe.
    const pi = state.pack.findIndex((s) => s?.key === id);
    const free = state.hotbar.indexOf(null);
    if (pi >= 0 && free >= 0) {
      state.hotbar[free] = state.pack[pi];
      state.pack[pi] = null;
      syncInventoryResources(state);
    }
    this.equipWeapon(id);
    this.mana = this.weaponStats().manaMax;
    this.shadowUntil = -1;
    this.arsenal.clear();
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('upgradeSuccess'); }, 160);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    const onHotbar = state.hotbar.some((s) => s?.key === id);
    return {
      tone: 'gold',
      text: `<b>${def.name} forged!</b> ${def.mechanic} You keep every weapon you forge. ${onHotbar ? 'It is on your hotbar and equipped — select its slot to use it.' : 'It is in your pack — put it on the hotbar to equip it.'} Refine and attune it at Kaelen and Elara.`,
    };
  }

  // Moves a freshly forged pickaxe from the pack to an empty hotbar slot when one is free.
  private movePickaxeToHotbar(id: PickaxeId): void {
    if (this.state.hotbar.some((s) => s?.key === id)) return;
    const pi = this.state.pack.findIndex((s) => s?.key === id);
    const free = this.state.hotbar.indexOf(null);
    if (pi < 0 || free < 0) return;
    this.state.hotbar[free] = this.state.pack[pi];
    this.state.pack[pi] = null;
    syncInventoryResources(this.state);
  }

  // Crafting Table: forges a pickaxe tier as a real tool item. A tier already owned cannot be forged twice.
  craftPickaxe(id: PickaxeId): WorkshopResult {
    const def = PICKAXE_DEFS[id];
    if (!def) return { tone: 'info', text: 'Unknown pickaxe.' };
    const state = this.state;
    if (this.ownsPickaxe(id)) {
      this.audio.sfx('click');
      return { tone: 'info', text: `You already forged the ${def.name}. It is in your pack, hotbar or a storage chest.` };
    }
    const res = state.resources;
    const missing: string[] = [];
    for (const [key, need] of def.recipe) {
      const have = res[key] ?? 0;
      if (have < need) missing.push(`${need - have} more ${ITEM_DEFS[key]?.name ?? key}`);
    }
    if (res.gold < def.gold) missing.push(`${formatNumber(def.gold - res.gold)} more gold`);
    if (!this.cheats.freeCraft && missing.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you still need ${missing.join(', ')}.` };
    }
    if (!this.inventoryTx(def.recipe, [[id, 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — make room before forging this pickaxe.' };
    }
    if (!this.cheats.freeCraft) res.gold -= def.gold;
    state.pickaxes[id] = createDefaultPickaxe(id);
    this.movePickaxeToHotbar(id);
    this.refreshPlayerStats();
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('upgradeSuccess'); }, 160);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    const onHotbar = state.hotbar.some((s) => s?.key === id);
    return {
      tone: 'gold',
      text: `<b>${def.name} forged!</b> Tier ${def.tier} pickaxe: Power ${def.power}, ${def.time.toFixed(2)}s per block. ${onHotbar ? 'It is on your hotbar — hold LMB to mine.' : 'It is in your pack — free a hotbar slot to equip it, then hold LMB to mine.'} Refine it at Kaelen's anvil.`,
    };
  }

  // Spends one skill point of a class tree on a node (validates tier requirements and rank cap).
  allocateSkill(cls: WeaponClass, nodeId: string): WorkshopResult {
    const m = this.getClassMastery(cls);
    const n = SKILL_TREES[cls].find((s) => s.id === nodeId);
    if (!n) return { tone: 'info', text: 'Unknown skill.' };
    if (!isNodeUnlocked(cls, m, n)) {
      this.audio.sfx('click');
      const req = SKILL_TREES[cls].find((s) => s.id === n.req);
      return { tone: 'fail', text: `Locked — unlock ${req?.name ?? 'the previous node'} first.` };
    }
    if (rankOf(m, nodeId) >= n.maxRank) {
      this.audio.sfx('click');
      return { tone: 'info', text: `${n.name} is already at maximum rank.` };
    }
    if (!allocateSkillNode(cls, m, nodeId)) {
      this.audio.sfx('click');
      return { tone: 'fail', text: 'No skill points left. Defeat enemies with this weapon class equipped to level it up.' };
    }
    this.refreshPlayerStats();
    this.mana = Math.min(this.mana, this.weaponStats().manaMax);
    this.audio.sfx('upgradeSuccess');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: `${n.name} is now rank ${rankOf(m, nodeId)}/${n.maxRank}.` };
  }

  craftPlanks(): WorkshopResult {
    if (!this.cheats.freeCraft && this.state.resources.wood < 4) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough wood. Felling a single tree yields plenty.' };
    }
    if (!this.inventoryTx([['wood', 4]], [['planks', 8]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before crafting planks.' };
    }
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: 'Crafted 8 Wooden Platforms. Put them on the hotbar, select them and right-click to place.' };
  }

  // Terraria's Vine Rope: one vine becomes one rope at the Crafting Table.
  craftRopes(): WorkshopResult {
    if (!this.cheats.freeCraft && this.state.resources.vines < 1) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'No vines. Cut the green vines that hang from cave ceilings.' };
    }
    if (!this.inventoryTx([['vines', 1]], [['ropes', 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before crafting rope.' };
    }
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: 'Crafted a Rope. Put it on the hotbar, select it and right-click a block face to hang it.' };
  }

  // Farming: one herb or cap becomes two seeds. Planted seeds grow into crops you harvest for the plant.
  craftSeeds(kind: CropKind): WorkshopResult {
    const srcKey: ItemKey = kind === 'glowherb' ? 'glowherb' : 'embercap';
    const outKey: ItemKey = kind === 'glowherb' ? 'glowherbSeeds' : 'embercapSpores';
    const plant = ITEM_DEFS[srcKey].name;
    const seedName = ITEM_DEFS[outKey].name;
    if (!this.cheats.freeCraft && this.state.resources[srcKey] < 1) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `No ${plant}. Gather it in the wilds, or harvest a grown crop.` };
    }
    if (!this.inventoryTx([[srcKey, 1]], [[outKey, 2]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before making seeds.' };
    }
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: `Made 2 ${seedName}. Put them on the hotbar, select them and right-click Grass, Dirt or Mycelium to plant. A grown crop yields ${CROP_YIELD[kind]} ${plant}.` };
  }

  craftCampfire(): WorkshopResult {
    if (!this.cheats.freeCraft && this.state.resources.wood < 3) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough wood. Felling a single tree yields plenty.' };
    }
    if (!this.inventoryTx([['wood', 3]], [['campfires', 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before crafting a campfire.' };
    }
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: 'Crafted a Campfire. Put it on the hotbar, right-click to place it, then press E to rest.' };
  }

  // Forges a relic accessory from the new ores, once each. It goes into a free accessory slot or the pack;
  // its bonus is active only while the relic item is worn in an accessory slot.
  forgeRelic(id: RelicId): WorkshopResult {
    const def = RELIC_BY_ID[id];
    if (!def) return { tone: 'info', text: 'Unknown relic.' };
    const state = this.state;
    const res = state.resources;
    if (hasRelic(state.relics, id)) {
      this.audio.sfx('click');
      return { tone: 'info', text: `You already forged the ${def.name}. Wear it in an accessory slot in your inventory to use its power.` };
    }
    const lack: string[] = [];
    if (res.gold < def.gold) lack.push(`${formatNumber(def.gold - res.gold)} more gold`);
    for (const [key, need] of def.cost) {
      if (res[key] < need) lack.push(`${need - res[key]} more ${ITEM_DEFS[key].name}`);
    }
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you need ${lack.join(', ')}.` };
    }
    // A forged relic goes straight into a free accessory slot; otherwise it needs a pack slot.
    const freeAcc = state.accessories.indexOf(null);
    if (freeAcc < 0 && !invCanFit(state.hotbar, state.pack, this.bagCapacity(), [[id, 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `No room for the ${def.name}. Free a pack slot or an accessory slot first.` };
    }
    if (!this.inventoryTx(def.cost)) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough materials to forge this relic.' };
    }
    if (!this.cheats.freeCraft) res.gold -= def.gold;
    state.relics.push(id);
    if (freeAcc >= 0) state.accessories[freeAcc] = { key: id, count: 1 };
    else invAdd(state.hotbar, state.pack, this.bagCapacity(), id, 1, false);
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('upgradeSuccess'); }, 180);
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    const where = freeAcc >= 0 ? ' It sits in an accessory slot and is active now.' : ' It is in your pack — put it in an accessory slot in your inventory to wear it.';
    return { tone: 'gold', text: `<b>${def.name} forged!</b> ${def.effect}${where}` };
  }

  // ---------- Provisions & home crafting ----------

  cookRecipe(id: ConsumableKey): WorkshopResult {
    const recipe = PROVISION_BY_ID[id];
    if (!recipe) return { tone: 'info', text: 'Unknown recipe.' };
    const res = this.state.resources;
    const lack: string[] = [];
    for (const [key, need] of recipe.cost) {
      if (res[key] < need) lack.push(`${need - res[key]} more ${ITEM_DEFS[key].name}`);
    }
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough ingredients — you need ${lack.join(', ')}.` };
    }
    // The transaction checks ingredients and space together, so ingredients that free the last slot count.
    if (!this.inventoryTx(recipe.cost, [[id, 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before cooking.' };
    }
    this.audio.sfx('cook');
    const verb = recipe.kind === 'cook' ? 'Cooked' : 'Brewed';
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'success', text: `${verb} <b>${recipe.name}</b> (×${res[id]}). Use it from your hotbar with LMB: ${recipe.effect}` };
  }

  craftHome(id: HomeRecipeId): WorkshopResult {
    const recipe = HOME_BY_ID[id];
    if (!recipe) return { tone: 'info', text: 'Unknown recipe.' };
    const state = this.state;
    const res = state.resources;
    if (id === 'satchel' && state.bag.satchel) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'You already carry a Leather Satchel. Your backpack is at ' + this.bagCapacity() + ' stacks.' };
    }
    if (id === 'backpack') {
      if (state.bag.backpack) {
        this.audio.sfx('click');
        return { tone: 'info', text: 'You already carry the Aether-Weave Backpack.' };
      }
      if (!state.bag.satchel) {
        this.audio.sfx('upgradeFail');
        return { tone: 'fail', text: 'Craft the Leather Satchel first — the Aether-Weave Backpack builds on it.' };
      }
    }
    const lack: string[] = [];
    if (res.gold < recipe.gold) lack.push(`${formatNumber(recipe.gold - res.gold)} more gold`);
    for (const [key, need] of recipe.cost) {
      if (res[key] < need) lack.push(`${need - res[key]} more ${ITEM_DEFS[key].name}`);
    }
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you need ${lack.join(', ')}.` };
    }
    if (id === 'chest') {
      if (!this.inventoryTx(recipe.cost, [['chests', 1]])) {
        this.audio.sfx('upgradeFail');
        return { tone: 'fail', text: 'Inventory full — store something in a chest before crafting a Storage Chest.' };
      }
    } else if (!this.inventoryTx(recipe.cost)) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Not enough materials for this upgrade.' };
    }
    if (!this.cheats.freeCraft) res.gold -= recipe.gold;
    this.workshopDirty = true;
    if (id === 'chest') {
      this.audio.sfx('craft');
      this.afterWorkshopChange();
      this.saveGame(false);
      this.workshopDirty = false;
      return { tone: 'success', text: `<b>Storage Chest crafted</b> (×${res.chests}). It joins your pack: open the inventory (I or Tab), put it on the hotbar, then right-click to place it and press E to open it.` };
    }
    if (id === 'satchel') {
      state.bag.satchel = true;
      this.audio.sfx('craft');
      this.afterWorkshopChange();
      this.saveGame(false);
      this.workshopDirty = false;
      return { tone: 'gold', text: `<b>Leather Satchel crafted!</b> Your pack now holds ${this.bagCapacity()} slots (up from 20), with 10 hotbar slots on top. Press I or Tab to open it.` };
    }
    state.bag.backpack = true;
    this.audio.sfx('craft');
    this.afterWorkshopChange();
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: `<b>Aether-Weave Backpack crafted!</b> Your pack now holds ${this.bagCapacity()} slots (up from 30), with 10 hotbar slots on top.` };
  }

  // ---------- Fishing: cast, hook, reel minigame, Old Brine's trials, rods and sales ----------

  // Casts the held rod at the water cell under the mouse, if it is inside the rod's reach.
  private tryCastFishing(key: string): void {
    if (this.fishPhase !== 'idle') return;
    const rod = rodDefFor(key);
    if (!rod) return;
    const p = this.player;
    const { col, row } = this.mouseCell();
    if (!this.world.isInside(col, row) || this.world.getTile(col, row) !== Tile.Water) {
      this.ui.toast('Aim at water to cast your line.', 'info', 1600);
      return;
    }
    const tx = col + 0.5;
    const ty = rowCenterY(row) + 0.35;
    if (Math.hypot(tx - p.centerX, rowCenterY(row) - p.centerY) > rod.range) {
      this.ui.toast(`Too far to cast — the ${rod.name} reaches about ${rod.range} tiles.`, 'info', 1900);
      return;
    }
    // Bait: use one pack item of the chosen bait, if the player has any. No bait is spent when empty.
    const bait = baitDefFor(this.state.fishing.bait);
    let baitUsed: BaitKey = 'none';
    if (bait.item && this.state.resources[bait.item] > 0 && this.inventoryTx([[bait.item, 1]])) {
      baitUsed = bait.id;
    }
    // Angler's Chowder shortens the wait, and bait can shorten it further.
    const biteScale = bait.biteMult * (this.anglerTimer > 0 ? 0.75 : 1);
    const wait = (rod.biteMin + Math.random() * (rod.biteMax - rod.biteMin)) * biteScale;
    const start = this.tipVec;
    start.set(p.x, p.y + 1.3, 1.05);
    this.player.getRodTipWorld(start);
    this.fishPhase = 'wait';
    this.fishCast = {
      col, row, x: tx, y: ty, fromX: p.x,
      startX: start.x, startY: start.y, startZ: start.z,
      rod, bait: baitUsed, wait, window: 0,
      flight: FISH_CAST_FLIGHT, nibbleT: 0.6 + Math.random() * 0.9, nibble: 0,
    };
    this.player.playRodCast();
    if (this.fishBobber) {
      this.fishBobber.position.set(start.x, start.y, start.z);
      this.fishBobber.visible = true;
    }
    if (this.fishShadow) this.fishShadow.visible = false;
    this.audio.sfx('fishCast');
    this.ui.setFishingHint(baitUsed === 'none' ? 'Casting…' : `Casting… (${bait.name})`);
  }

  // The bobber lands on the water: a small splash and ripple mark the start of the wait.
  private landFishingCast(cast: FishCastState): void {
    if (this.fishBobber) this.fishBobber.position.set(cast.x, cast.y, 1.05);
    this.audio.sfx('fishLand');
    this.fx.ring(cast.x, cast.y + 0.05, '#8fd8ff', 1.0, 0.4, 0.5);
    this.fx.burst(cast.x, cast.y + 0.08, { count: 7, colors: ['#bfeaff', '#ffffff', '#8fd8ff'], speed: 2.2, life: 0.35, size: 0.13, gravity: 6 });
    this.ui.setFishingHint('Waiting for a bite…');
  }

  // Draws the fishing line from the rod tip to the bobber. `tight` is 1 on a bite, 0 while waiting.
  private updateFishingLine(bobX: number, bobY: number, tight: number): void {
    const line = this.fishLine;
    if (!line) return;
    const tip = this.tipVec;
    if (!this.player.getRodTipWorld(tip)) { line.visible = false; return; }
    line.visible = true;
    const dx = bobX - tip.x;
    const dy = bobY - tip.y;
    const dist = Math.hypot(dx, dy);
    const sag = tight > 0 ? 0.05 : Math.min(0.55, dist * 0.16);
    const pts = this.fishLinePositions;
    for (let i = 0; i < FISH_LINE_POINTS; i++) {
      const t = i / (FISH_LINE_POINTS - 1);
      const arch = Math.sin(Math.PI * t);
      const wobX = (tight > 0 ? Math.sin(this.time * 46 + t * 11) * 0.035 : Math.sin(this.time * 2.2 + t * 5) * 0.015) * arch;
      const wobY = tight > 0 ? Math.sin(this.time * 38 + t * 7) * 0.03 * arch : 0;
      pts[i * 3] = tip.x + dx * t + wobX;
      pts[i * 3 + 1] = tip.y + dy * t - arch * sag + wobY;
      pts[i * 3 + 2] = tip.z + (1.06 - tip.z) * t;
    }
    (line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  // Runs while a cast is in the water: the bobber flies out, waits for a bite, then opens the hook window.
  private updateFishingCast(dt: number): void {
    const cast = this.fishCast;
    if (!cast) { this.cancelFishing(true); return; }
    const p = this.player;
    const held = this.heldSlot?.key ?? null;
    const onRod = held !== null && isRodKey(held);
    if (!onRod || p.dead || Math.abs(p.x - cast.fromX) > 0.8 || this.world.getTile(cast.col, cast.row) !== Tile.Water) {
      this.cancelFishing(true);
      return;
    }
    // Flight: the bobber arcs from the rod tip to the water with the line trailing behind it.
    if (cast.flight > 0) {
      cast.flight = Math.max(0, cast.flight - dt);
      const k = 1 - cast.flight / FISH_CAST_FLIGHT;
      const bx = cast.startX + (cast.x - cast.startX) * k;
      const by = cast.startY + (cast.y - cast.startY) * k + Math.sin(Math.PI * k) * 1.15;
      if (this.fishBobber) this.fishBobber.position.set(bx, by, 1.05);
      this.updateFishingLine(bx, by, 0);
      if (cast.flight === 0) this.landFishingCast(cast);
      return;
    }
    // Bobber bob, plus a small dip on each nibble before the real bite.
    if (this.fishBobber && this.fishBobber.visible) {
      let bob: number;
      if (this.fishPhase === 'bite') {
        bob = -0.22 + Math.sin(this.time * 24) * 0.05;
      } else {
        bob = Math.sin(this.time * 4.5) * 0.06;
        if (cast.nibble > 0) {
          cast.nibble = Math.max(0, cast.nibble - dt);
          bob -= Math.sin(Math.PI * (1 - cast.nibble / NIBBLE_DIP_TIME)) * 0.18;
        }
      }
      this.fishBobber.position.set(cast.x, cast.y + bob, 1.05);
    }
    // Fish shadow: circles the bobber, closes in just before the bite and thrashes on the bite.
    if (this.fishShadow) {
      const sh = this.fishShadow;
      sh.visible = true;
      if (this.fishPhase === 'bite') {
        sh.position.set(cast.x + Math.sin(this.time * 18) * 0.12, cast.y - 0.18 + Math.cos(this.time * 15) * 0.06, 1.02);
        sh.rotation.z = Math.sin(this.time * 16) * 0.25;
        (sh.material as THREE.MeshBasicMaterial).opacity = 0.6;
      } else {
        const lure = cast.wait < 0.7 ? 1 - cast.wait / 0.7 : 0;
        const ang = this.time * 1.5;
        const radius = 0.62 * (1 - lure) + 0.1;
        sh.position.set(cast.x + Math.cos(ang) * radius, cast.y + Math.sin(ang) * radius * 0.42, 1.02);
        sh.rotation.z = Math.sin(ang) * 0.2;
        (sh.material as THREE.MeshBasicMaterial).opacity = 0.3 + lure * 0.2;
      }
    }
    const bobY = this.fishBobber && this.fishBobber.visible ? this.fishBobber.position.y : cast.y;
    this.updateFishingLine(cast.x, bobY, this.fishPhase === 'bite' ? 1 : 0);
    if (this.fishPhase === 'wait') {
      cast.wait -= dt;
      // Nibbles: small dips and ripples that tease the player before the real bite.
      if (cast.wait > 0.35) {
        cast.nibbleT -= dt;
        if (cast.nibbleT <= 0) {
          cast.nibble = NIBBLE_DIP_TIME;
          cast.nibbleT = 0.7 + Math.random() * 1.0;
          this.audio.sfx('fishNibble');
          this.fx.ring(cast.x, cast.y + 0.05, '#9fe4ff', 0.55, 0.3, 0.38);
        }
      }
      if (cast.wait <= 0) {
        this.fishPhase = 'bite';
        cast.window = this.anglerTimer > 0 ? HOOK_WINDOW_CHOWDER : HOOK_WINDOW;
        cast.nibble = 0;
        this.player.playRodCast();
        this.audio.sfx('fishBite');
        this.fx.ring(cast.x, cast.y + 0.05, '#ffd36b', 1.5, 0.45, 0.6);
        this.fx.burst(cast.x, cast.y + 0.1, { count: 12, colors: ['#bfeaff', '#ffffff', '#8fd8ff'], speed: 3.2, life: 0.45, size: 0.16, gravity: 6 });
        this.ui.toast('A fish is biting! Press LMB or Space to hook it!', 'gold', 1600);
        this.ui.setFishingHint('Bite! Press LMB or Space to hook the fish');
      }
      return;
    }
    if (this.fishPhase === 'bite') {
      cast.window -= dt;
      if (this.input.mouse.leftPressed || this.input.wasPressed('Space')) {
        this.hookFish(cast);
        return;
      }
      if (cast.window <= 0) {
        this.audio.sfx('fishFail');
        this.ui.toast('The fish got away. Cast again and hook it quickly!', 'info', 2200);
        this.cancelFishing(true);
      }
    }
  }

  // Hooks the fish: rolls it from the pool, checks pack room, and starts the reel minigame.
  private hookFish(cast: FishCastState): void {
    const pool = poolForCell(cast.col, cast.row);
    const fishId = pickFish(cast.rod, pool, Math.random, baitDefFor(cast.bait).rarityBoost);
    if (!this.inventoryFits([[fishId, 1]])) {
      this.audio.sfx('upgradeFail');
      this.ui.toast('Your pack is full — the fish slips away. Free a slot before fishing.', 'danger', 2600);
      this.cancelFishing(true);
      return;
    }
    const def = FISH_DEFS[fishId];
    const diff = FISH_DIFFICULTY[def.rarity];
    const pat = FISH_PATTERNS[def.rarity];
    const zoneSize = cast.rod.zone;
    const mini: FishMiniState = {
      fish: fishId,
      fishPos: 0.3,
      fishTarget: 0.65,
      retarget: 0.5,
      retargetBase: diff.retarget,
      zoneBottom: clamp(0.5 - zoneSize / 2, 0, 1 - zoneSize),
      zoneSize,
      zoneSpeed: 0.85,
      progress: 0.35,
      speed: diff.speed,
      inZone: false,
      sizeBoost: baitDefFor(cast.bait).sizeBoost,
      dashT: 0,
      dashCooldown: pat.dashEvery ? pat.dashEvery * (0.6 + Math.random() * 0.5) : 0,
      inZoneTime: 0,
      tiredT: 0,
      tiredCooldown: 0,
      reelTick: 0,
    };
    this.fishPhase = 'game';
    this.fishMini = mini;
    if (this.fishBobber) this.fishBobber.visible = false;
    if (this.fishShadow) this.fishShadow.visible = false;
    if (this.fishLine) this.fishLine.visible = false;
    this.mode = 'fishing';
    this.audio.sfx('fishHook');
    this.ui.setFishingHint(null);
    this.ui.openFishingMini(cast.rod.name, FISH_RARITY_LABEL[def.rarity], FISH_RARITY_COLOR[def.rarity]);
    this.ui.updateFishingMini(mini.fishPos, mini.zoneBottom, mini.zoneSize, mini.progress, false);
    this.input.reset();
  }

  // The reel minigame loop: hold LMB or Space to lift the zone, keep the fish inside it, fill the bar.
  private updateFishingMini(dt: number): void {
    const m = this.fishMini;
    if (!m) { this.mode = 'playing'; this.ui.closeFishingMini(); return; }
    this.updateAmbientProps(dt);
    this.world.update(this.time);
    this.fx.update(dt);
    const inp = this.input;
    const def = FISH_DEFS[m.fish];
    const pat = FISH_PATTERNS[def.rarity];
    const holding = inp.mouse.left || inp.isDown('Space') || inp.isDown('KeyW') || inp.isDown('ArrowUp');
    // Legendary fish tire after staying in the zone for a while; a tired fish slows down and holds still.
    if (pat.tiredAfter) {
      if (m.tiredT > 0) {
        m.tiredT = Math.max(0, m.tiredT - dt);
        if (m.tiredT === 0) { m.tiredCooldown = 2.6; m.inZoneTime = 0; }
      } else {
        if (m.tiredCooldown > 0) m.tiredCooldown = Math.max(0, m.tiredCooldown - dt);
        m.inZoneTime = m.inZone ? m.inZoneTime + dt : Math.max(0, m.inZoneTime - dt * 1.5);
        if (m.tiredCooldown === 0 && m.inZoneTime >= pat.tiredAfter) {
          m.tiredT = pat.tiredDur ?? 1.5;
          m.inZoneTime = 0;
          m.dashT = 0;
        }
      }
    }
    const tired = m.tiredT > 0;
    // Dash move: rare and legendary fish burst to the far side of the track now and then.
    let dash = false;
    if (pat.dashEvery) {
      if (m.dashT > 0) {
        m.dashT = Math.max(0, m.dashT - dt);
        dash = m.dashT > 0;
        if (m.dashT === 0) m.dashCooldown = pat.dashEvery * (0.75 + Math.random() * 0.5);
      } else {
        m.dashCooldown = Math.max(0, m.dashCooldown - dt);
        if (!tired && m.dashCooldown === 0) {
          m.dashT = pat.dashDur ?? 0.35;
          dash = true;
          m.fishTarget = m.fishPos < 0.5 ? 0.72 + Math.random() * 0.22 : 0.06 + Math.random() * 0.22;
          m.retarget = m.dashT + 0.2;
        }
      }
    }
    // The zone control feels heavier while the fish is tired, so landing it takes less frantic tapping.
    m.zoneBottom = clamp(m.zoneBottom + (holding ? m.zoneSpeed : -m.zoneSpeed * 0.85) * dt * (tired ? 0.78 : 1), 0, 1 - m.zoneSize);
    if (!tired) {
      m.retarget -= dt;
      if (m.retarget <= 0) {
        m.fishTarget = 0.06 + Math.random() * 0.88;
        m.retarget = m.retargetBase * (0.7 + Math.random() * 0.7);
      }
    }
    const delta = m.fishTarget - m.fishPos;
    const speed = m.speed * (tired ? 0.4 : dash ? (pat.dashMult ?? 1) : 1);
    m.fishPos = clamp(m.fishPos + Math.sign(delta) * Math.min(Math.abs(delta), speed * dt), 0.04, 0.96);
    m.inZone = m.fishPos >= m.zoneBottom && m.fishPos <= m.zoneBottom + m.zoneSize;
    m.progress = clamp(m.progress + (m.inZone ? 0.46 : tired ? -0.14 : -0.25) * dt, 0, 1);
    // Reel clicks while the fish is in the zone.
    if (m.inZone) {
      m.reelTick -= dt;
      if (m.reelTick <= 0) { this.audio.sfx('fishReel'); m.reelTick = 0.24; }
    } else {
      m.reelTick = 0;
    }
    const status = tired ? 'Tired! Reel now!' : dash ? "It's darting!" : m.inZone ? 'Keep it in the zone!' : 'The fish is pulling away!';
    this.ui.updateFishingMini(m.fishPos, m.zoneBottom, m.zoneSize, m.progress, m.inZone, status, tired);
    if (m.progress >= 1) this.finishFishingMini(true, false);
    else if (m.progress <= 0) this.finishFishingMini(false, false);
  }

  // Lands or loses the hooked fish. `escaped` is true when the player pressed Esc.
  private finishFishingMini(caught: boolean, escaped: boolean): void {
    const m = this.fishMini;
    this.fishMini = null;
    this.fishPhase = 'idle';
    this.fishCast = null;
    this.mode = 'playing';
    this.ui.closeFishingMini();
    this.ui.setFishingHint(null);
    if (this.fishBobber) this.fishBobber.visible = false;
    if (this.fishShadow) this.fishShadow.visible = false;
    if (this.fishLine) this.fishLine.visible = false;
    this.input.reset();
    if (!caught || !m) {
      this.audio.sfx('fishFail');
      this.ui.toast(escaped ? 'You let the fish go.' : 'The fish slipped off the hook. Try again!', 'info', 2200);
      return;
    }
    const def = FISH_DEFS[m.fish];
    const state = this.state;
    if (this.addItem(def.id, 1, true) <= 0) {
      this.ui.toast('Your pack is full — the fish slips back into the water.', 'danger', 2400);
      return;
    }
    const f = state.fishing;
    // Size roll and catch log: count every catch and keep the heaviest fish of each species.
    const weight = rollFishWeight(def, Math.random, m.sizeBoost);
    const big = isBigCatch(def, weight);
    const prev = f.log[def.id];
    const isNew = !prev || prev.caught <= 0;
    const prevBest = prev?.best ?? 0;
    const newBest = weight > prevBest;
    f.log[def.id] = { caught: (prev?.caught ?? 0) + 1, best: Math.max(prevBest, weight) };
    let trialNote = '';
    if (f.quest < FISHING_QUESTS.length) {
      const q = FISHING_QUESTS[f.quest];
      const wasMet = fishingQuestMet(f);
      q.targets.forEach((t, i) => {
        if (t.kind !== 'any' && t.kind !== def.id) return;
        const cur = f.progress[i] ?? 0;
        if (cur < t.need) f.progress[i] = cur + 1;
      });
      if (!wasMet && fishingQuestMet(f)) trialNote = ` Trial ready to claim at Old Brine: ${q.title}.`;
    }
    f.totalCaught += 1;
    const rarity = FISH_RARITY_LABEL[def.rarity];
    const rareCall = def.rarity === 'rare' || def.rarity === 'legendary' || big;
    const tone = rareCall ? 'gold' : 'good';
    const tags = [
      isNew ? 'New species!' : newBest ? 'New record!' : '',
      big ? 'BIG CATCH!' : '',
    ].filter(Boolean).join(' ');
    this.audio.sfx(rareCall ? 'fishRare' : 'fishCatch');
    this.ui.flashFishingCatch(FISH_RARITY_COLOR[def.rarity]);
    this.fx.ring(this.player.x, this.player.y + 0.8, FISH_RARITY_COLOR[def.rarity], 1.4, 0.4, 0.7);
    if (big) this.fx.ring(this.player.x, this.player.y + 0.8, '#ffd36b', 2.2, 0.55, 0.8);
    this.fx.number(this.player.x, this.player.y + 1.5, `${big ? 'BIG ' : ''}${def.name} · ${formatWeight(weight)}`, def.color, 0.42);
    this.ui.toast(`Caught a ${def.name} (${formatWeight(weight)})! ${rarity}${tags ? ` · ${tags}` : ''} · Worth ${formatNumber(def.value)} gold.${trialNote}`, tone, 3400);
    this.saveGame(false);
  }

  // Puts the rod away: clears the cast, the reel game, the bobber, the line and the fishing hint.
  private cancelFishing(closeOverlay: boolean): void {
    this.fishPhase = 'idle';
    this.fishCast = null;
    this.fishMini = null;
    if (this.fishBobber) this.fishBobber.visible = false;
    if (this.fishShadow) this.fishShadow.visible = false;
    if (this.fishLine) this.fishLine.visible = false;
    this.ui.setFishingHint(null);
    if (closeOverlay) this.ui.closeFishingMini();
  }

  // Old Brine's post: picks the bait for the next casts. Bait is only spent when a cast goes out.
  setFishingBait(id: string): WorkshopResult {
    const def = baitDefFor(id);
    if (def.id !== id) return { tone: 'info', text: 'Unknown bait.' };
    const state = this.state;
    if (def.item && state.resources[def.item] <= 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `You have no ${ITEM_DEFS[def.item].name}. Gather some first, or pick No Bait.` };
    }
    state.fishing.bait = def.id;
    this.audio.sfx('click');
    this.saveGame(false);
    if (!def.item) return { tone: 'info', text: 'Bait set to <b>No Bait</b>. Casts use normal bite times and fish odds.' };
    return { tone: 'success', text: `Bait set to <b>${def.name}</b>. Each cast uses 1 ${ITEM_DEFS[def.item].name} from your pack. ${def.desc}` };
  }

  // Old Brine: claims the current angling trial when every target is met.
  claimFishingQuest(): WorkshopResult {
    const f = this.state.fishing;
    if (f.quest >= FISHING_QUESTS.length) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'You finished every angling trial. Old Brine has no more work for you — keep fishing for gold.' };
    }
    const q = FISHING_QUESTS[f.quest];
    if (!fishingQuestMet(f)) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not yet. ${q.title} needs the fish listed above.` };
    }
    const res = this.state.resources;
    res.gold += q.gold;
    res.stones += q.stones;
    if (q.orbs) {
      for (const key of Object.keys(q.orbs) as OrbType[]) this.state.orbs[key] += q.orbs[key] ?? 0;
    }
    f.quest += 1;
    f.progress = f.quest < FISHING_QUESTS.length ? FISHING_QUESTS[f.quest].targets.map(() => 0) : [];
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('upgradeSuccess'); }, 180);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    const parts = [`${formatNumber(q.gold)} gold`];
    if (q.stones > 0) parts.push(`${q.stones} Refinement Stone${q.stones === 1 ? '' : 's'}`);
    if (q.orbs?.soulPrism) parts.push(`${q.orbs.soulPrism} Prism of Souls`);
    const next = f.quest < FISHING_QUESTS.length
      ? ` Next trial: <b>${FISHING_QUESTS[f.quest].title}</b>.`
      : ' All five trials are complete!';
    return { tone: 'gold', text: `<b>${q.title} complete!</b> Old Brine pays ${parts.join(', ')}.${next}` };
  }

  // Old Brine: crafts a better rod from materials and gold, gated by the claimed trials.
  craftRod(id: string): WorkshopResult {
    const def = rodDefFor(id);
    if (!def) return { tone: 'info', text: 'Unknown rod.' };
    const state = this.state;
    const res = state.resources;
    if (state.fishing.quest < def.questsNeeded) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `${def.name} needs ${def.questsNeeded} angling trials claimed first (you have ${state.fishing.quest}).` };
    }
    if (res[def.id] > 0) {
      this.audio.sfx('click');
      return { tone: 'info', text: `You already carry the ${def.name}.` };
    }
    const lack: string[] = [];
    if (res.gold < def.gold) lack.push(`${formatNumber(def.gold - res.gold)} more gold`);
    for (const [key, need] of def.cost) {
      if (res[key] < need) lack.push(`${need - res[key]} more ${ITEM_DEFS[key].name}`);
    }
    if (!this.cheats.freeCraft && lack.length > 0) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: `Not enough materials — you need ${lack.join(', ')}.` };
    }
    if (!this.inventoryTx(def.cost, [[def.id, 1]])) {
      this.audio.sfx('upgradeFail');
      return { tone: 'fail', text: 'Inventory full — store something in a chest before crafting a rod.' };
    }
    if (!this.cheats.freeCraft) res.gold -= def.gold;
    this.audio.sfx('craft');
    window.setTimeout(() => { if (this.audio.ready) this.audio.sfx('upgradeSuccess'); }, 180);
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: `<b>${def.name} crafted!</b> ${def.desc} Put it on the hotbar, select it, aim at water and press LMB to cast.` };
  }

  // Old Brine: buys every fish in the pack and hotbar at full value (fish in chests stay put).
  sellFish(): WorkshopResult {
    const state = this.state;
    let count = 0;
    let gold = 0;
    const clearFish = (slots: (InvStack | null)[]): void => {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s || !isFishKey(s.key)) continue;
        count += s.count;
        gold += FISH_DEFS[s.key].value * s.count;
        slots[i] = null;
      }
    };
    clearFish(state.hotbar);
    clearFish(state.pack);
    if (count === 0) {
      this.audio.sfx('click');
      return { tone: 'info', text: 'You carry no fish to sell. Catch some at the pond, the Mire, the ocean or the cavern lakes first.' };
    }
    syncInventoryResources(state);
    state.resources.gold += gold;
    this.audio.sfx('craft');
    this.workshopDirty = true;
    this.saveGame(false);
    this.workshopDirty = false;
    return { tone: 'gold', text: `Sold <b>${count} fish</b> to Old Brine for ${formatNumber(gold)} gold.` };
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
      state.explored = encodeExplored(this.exploredMask);
      state.crops = this.crops.map((c) => ({ col: c.col, row: c.row, kind: c.kind, t: Math.round(c.t * 10) / 10 }));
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
