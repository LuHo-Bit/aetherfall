import type { Game } from '../game';
import {
  HOTBAR_SIZE, WORLD_W, WORLD_H, Tile, ENGINE_RECIPE,
  formatNumber, clamp, hotbarKeyLabel, type InvKey, type InvStack, type PickaxeId, type RefineTarget, type RelicId, type WeaponClass, type WeaponId,
} from '../core/types';
import { PHASE_LABELS as KING_PHASE_LABELS } from '../entities/desertKing';
import { ENGINE_PHASE_LABELS } from '../entities/worldEngine';
import {
  computeSwordStats, computePickaxeStats, sumAffix,
} from '../systems/items';
import type { ConsumableKey, HomeRecipeId } from '../systems/provisions';
import { OUTER_RELICS, equippedRelics, hasRelic } from '../systems/relics';
import { renderCheatHTML, type CheatKey, type CheatQuick, type CheatSel } from './cheat';
import { DEEPSTONE_VAULT_CHEST } from '../world/world';
import { randomSeed } from '../world/mapgen';
import { ICONS } from './icons';
import {
  renderWorkshopHTML, type WorkshopTab, type WorkshopResult, type WorkshopViewState,
} from './workshop';
import { renderStorageHTML, slotMeta, cursorHTML, detailHTML, type StorageView, type StorageNote } from './storage';
import {
  MapRenderer, MINIMAP_ZOOM_LEVELS, MINIMAP_ZOOM_LABELS, MAP_MAX_ZOOM,
  fitWorldZoom, locationLabel, playerMapPos, type MapView,
} from './map';
import { invKeyDef, isPickaxeKey } from '../systems/storage';
import { isWeaponId } from '../systems/weapons';
import { PICKAXE_DEFS, PICKAXE_IDS, breakSeconds, isPickaxeId } from '../systems/tools';
import type { SlotKind } from '../systems/inventory';

function escapeHTML(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export interface VictoryData {
  boss: 'warden' | 'king' | 'engine';
  timeText: string;
  kills: number;
  masteryLevel: number;
  swordLevel: number;
  deaths: number;
  bloomPending: boolean;
  glassPending: boolean;
}

interface BuffChip { id: string; label: string; timeText: string; kind: 'warm' | 'food' | 'ward' | 'elixir'; }
interface PromptInfo { key?: string; text: string; locked?: boolean; }
interface TileTipInfo { x: number; y: number; text: string; hard?: string; blocked?: boolean; }
interface MapDragState { pointerId: number; lastX: number; lastY: number; }

const HELP_HTML = `
  <div class="overlay-panel help-panel">
    <div class="modal-head">
      <div>
        <div class="modal-kicker">Field Manual</div>
        <h2 class="modal-title">How to Survive Aetherfall</h2>
        <div class="modal-sub">A one-sitting vertical slice: gather, forge, wake the Warden, and watch the forest change.</div>
      </div>
      <button class="modal-close" type="button" data-action="close-help" aria-label="Close help">${ICONS.close}</button>
    </div>
    <div class="help-body">
      <div class="help-section">
        <h4>Controls</h4>
        <div class="help-row"><span>Move</span><span class="keys"><span class="key">A</span><span class="key">D</span><span>or</span><span class="key">←</span><span class="key">→</span></span></div>
        <div class="help-row"><span>Jump / Double Jump (hold for a higher jump)</span><span class="keys"><span class="key">Space</span><span class="key">W</span><span class="key">↑</span></span></div>
        <div class="help-row"><span>Drop through platforms</span><span class="keys"><span class="key">S</span><span>+</span><span class="key">Space</span></span></div>
        <div class="help-row"><span>Aether Dash (i-frames)</span><span class="keys"><span class="key">Shift</span></span></div>
        <div class="help-row"><span>Use held item / attack</span><span class="keys"><span class="key">LMB</span></span></div>
        <div class="help-row"><span>Place block / platform</span><span class="keys"><span class="key">RMB</span></span></div>
        <div class="help-row"><span>Swap sword / pickaxe</span><span class="keys"><span class="key">Q</span></span></div>
        <div class="help-row"><span>Pick a hotbar slot</span><span class="keys"><span class="key">1</span>–<span class="key">9</span><span class="key">0</span><span>or wheel</span></span></div>
        <div class="help-row"><span>Open inventory</span><span class="keys"><span class="key">I</span><span>or</span><span class="key">Tab</span></span></div>
        <div class="help-row"><span>Move items in the inventory</span><span class="keys"><span>Click</span><span>·</span><span>Right-click</span><span>·</span><span>Shift-click</span></span></div>
        <div class="help-row"><span>World Map</span><span class="keys"><span class="key">N</span><span>or click the minimap</span></span></div>
        <div class="help-row"><span>Interact / chests / treasure / stations / rest</span><span class="keys"><span class="key">E</span></span></div>
        <div class="help-row"><span>Pause / mute</span><span class="keys"><span class="key">Esc</span><span class="key">M</span></span></div>
      </div>
      <div class="help-section">
        <h4>The Loop</h4>
        <p><b>1. Gear up.</b> Mine copper, iron and astral ore, fell whole trees by breaking any log or leaf block, and collect the golden <b>Gear Nodes</b> in the wilds. Each Gear Node gives two Ancient Gears.</p>
        <p><b>2. Forge.</b> Forging and refining happen only at the sanctuary. Press <b>E</b> at <b>Kaelen, the Ashen Smith</b> to refine gear from +0 to +9: +1→+5 are safe, +6→+9 can downgrade to +5, and +9 awakens the item. Press <b>E</b> at the <b>Crafting Table</b> to craft weapons and pickaxes, at <b>Elara</b> to rewrite weapon affixes with orbs, and at <b>The Nameless Medium</b> to move Mastery levels between weapon classes (Soul Transference, 25% XP toll).</p>
        <p><b>3. Awaken the Warden.</b> Forge <b>Warden's Awakening</b> (10 gears, 50 wood, 1 Fallen Star, 1 Warden's Seal), put it on the hotbar, select it and press <b>LMB</b> anywhere in the world to summon the Overgrown Warden. The Seal lies in the Deepstone Vault chest, and the chest opens only after you fell the Deepstone Golem. Gear nodes and Fallen Stars stay well away from the sanctuary, out in the Verdant wilds.</p>
        <p><b>4. Read the fight.</b> Every attack is telegraphed: red pillar = Root Slam, red lane = dash, red sightline = laser lock. <b>Shift-dash through bullets and beams</b> — you are invulnerable for 0.24s. Hit the glowing eye for double damage.</p>
        <p><b>5. The Bloom.</b> Victory reshapes the Verdant Expanse and grants the Overgrown Thrusters (double jump). Bloomlings now drop Refinement Stones for the optional +9 chase. The World Thread card then points to the Deepstone Golem, the outer-biome relics and the Desert King.</p>
        <p><b>6. The Desert King.</b> Forge all four outer-biome relics, then wake the King at the <b>Sun Throne</b> in the Sunken Court of Scorched Sands (press <b>E</b>). Jump to strike the <b>sun disc</b> on his chest for double damage. Victory brings <b>the Glassification</b>: the desert sand turns to living glass, Prismatic Shards rise from the dunes, and glass-touched creatures answer sword hits with a glass shard. Mine the Living Glass and Prismatic Shards to forge the <b>Prismatic Crown</b> at the Forge, a relic that halves glass shard damage.</p>
        <p><b>7. The World Engine.</b> After the Glassification, forge the <b>Engine Sigil</b> at the Crafting Table (6 Ignis Ore, 4 Abyssal Ore, 2 Prismatic Shards and 2,000 gold). Put it on the hotbar, select it and press <b>LMB</b> anywhere in the world to summon <b>The World Engine</b>. It has three phases: missile fans and ground shock, then sweeping charges and radial rings, then a locked sweeping beam. Strike the glowing <b>core</b> for double damage. Its fall breaks the seal: the open sky turns to the cosmic nebula for good, and the hardmode ores wake &mdash; <b>Void-Iron</b> in the Caverns (Star Metal pickaxe) and <b>Star-Metal</b> in the Core (Ignis pickaxe). Forge the <b>Shatterheart</b> at the Forge from 8 Void-Iron and 6 Star-Metal.</p>
      </div>
      <div class="help-section">
        <h4>Survival Notes</h4>
        <ul>
          <li>Stand near a campfire for <b>Warmth</b> (regeneration). Press <b>E</b> at one to heal fully, gain <b>Well Fed</b>, and save.</li>
          <li>Meals and elixirs are used from the hotbar with <b>LMB</b>. Active buffs show under your health bar with their timers.</li>
          <li>When your inventory is full (pack and hotbar), pickups stay in the world and a warning appears. Store items in a chest or upgrade your pack.</li>
          <li>Right-click places the chosen block. Wooden platforms are one-way: jump up through them, hold <b>S + Space</b> to drop.</li>
          <li><b>Ropes:</b> cut the green vines that hang from cave ceilings to gather <b>Vines</b>, then craft <b>Rope</b> at the Crafting Table (1 vine = 1 rope). A rope hangs from a block face or from another rope. Stand on it and hold <b>W</b> or <b>↑</b> to climb, hold <b>S</b> to slide down, and press <b>Space</b> to hop off. Right-click a rope you already placed to add the next piece below it. Cut vines grow back on cave ceilings over time, so rope farming never runs dry.</li>
          <li><b>Caves under the valley:</b> a glowing cave mouth in the western wilds drops into the Valley Caverns. Climb the zig-zag ledges inside the mouth (or build steps) to get back out. Inside are cave patches of Glowherb and Ember Cap, extra Astral Ore, three treasure chests and the Deepstone Golem. The Deepstone Vault chest holds the <b>Warden's Seal</b> and stays shut while the Golem lives. Press <b>E</b> at a chest to open it and take the items inside; when a chest is empty, break it with your pickaxe to keep it as a Storage Chest.</li>
          <li><b>Pickaxe tiers:</b> you start with a <b>Copper Pickaxe</b>. Mine <b>Copper Ore</b> in the hills east of camp and forge better pickaxes at the <b>Crafting Table</b>: Copper → Iron → Astral → Star Metal → Ignis. Each tier mines faster and breaks harder blocks: Iron breaks Deepstone, Obsidian and Corestone; Astral breaks Star Metal and Abyssal Ore; Star Metal breaks Ignis Ore; Ignis breaks Demon Brick. Every pickaxe you forge stays in your inventory and keeps its own +0→+9 refinement. Refinement adds break speed only, never break power. Hold LMB on a block until the cracks fill; harder blocks take longer.</li>
          <li><b>Five surface biomes:</b> leave the Verdant Expanse on either side to reach the <b>Scorched Sands</b>, <b>Frostbound Peaks</b>, <b>Fungal Mire</b> and <b>Astral Scar</b>. The four outer biomes swap sides with every new world seed. Each has its own blocks, ore (Fire Ore, Frost Ore, Jungle Ore, Corruption Shards) and biome-coloured creatures that drop bonus materials. Ice is slick; mire ponds and deep cavern lakes float you at the surface (hold jump to swim up, hold <b>S</b> to dive, and press jump at the surface to leap out). The biome ores forge permanent relics at the Forge. Defeating the <b>Desert King</b> turns the Scorched Sands to living glass.</li>
          <li><b>Weather:</b> the outer biomes raise hazards on the surface: Glass Storm, Blizzard (shoves you sideways), Toxic Spores and Gravity Wells. Storms and spores do no harm under a solid roof — dig into a hill, stand under a floating rock, or build cover.</li>
          <li><b>Strata:</b> every biome has five layers: the <b>Zenith</b> sky islands, the Surface, the Underground, the <b>Caverns</b> (lakes, Abyssal Ore and hidden vaults) and the <b>Core</b> (magma pools, Ignis Ore and five Demon Brick halls).</li>
          <li><b>Sky Gates:</b> each biome has one Sky Gate on the surface; press <b>E</b> to rise to its island in the Zenith (low gravity, Star Metal, and a treasure chest on two islands that you can loot and then take). Stand on the Descent Rune and press <b>E</b> to come back down.</li>
          <li><b>Forge Relics:</b> Forge → Crafting has nine relics made from the new ores, Living Glass and Prismatic Shards. A forged relic goes into an accessory slot on the right of your inventory. A relic is active only while it sits in a slot; you have three slots, so pick the three that suit you. <b>Cinder Band</b> (Fire Ore): Glass Storms and magma deal half damage, +8% sword damage. <b>Rimeglass Charm</b> (Frost Ore): ice never slips and Blizzards shove 70% less. <b>Sporeward Crown</b> (Jungle Ore): Toxic Spores do no harm, +10 max HP and +1 HP/s regeneration. <b>Voidpulse Lens</b> (Corruption Shards): Gravity Wells pull 70% less, +8% crit. <b>Star-Forged Signet</b> (Star Metal): +12% sword damage, +10% crit. <b>Abyssal Lodestone</b> (Abyssal Ore): +25% mining speed and +1 ore from every ore or shard block. <b>Emberheart</b> (Ignis Ore): +25% sword damage, +30 max HP and +10% move speed. <b>Prismatic Crown</b> (Living Glass and Prismatic Shards from the Glassified desert): +20% sword damage, +12% crit, +25 max HP, and living glass shards deal half damage to you.</li>
          <li><b>Magma:</b> magma in the Core is thick — you move and sink slowly in it, and it burns for 10 damage (5 with the Cinder Band). Holding jump claws slowly upward; press jump again for a heavy leap (a little over one tile above the surface). Magma cannot be mined: bridge it with Dirt, or dig or build your way out of a Core vault.</li>
          <li>Death is forgiving: respawn at camp and recover your dropped gold and orbs from a tombstone where you fell. If you die again first, that pile is lost.</li>
          <li>Progress auto-saves after key moments. <b>Esc</b> opens the menu to save or return to title.</li>
        </ul>
      </div>
      <div class="help-section">
        <h4>Provisions &amp; Pack</h4>
        <ul>
          <li><b>Inventory:</b> press <b>I</b> or <b>Tab</b> to open the Terraria-style inventory: 10 hotbar slots plus a pack of 20 slots, upgraded to 30 with a <b>Leather Satchel</b> and 50 with an <b>Aether-Weave Backpack</b> (Forge → Provisions). Every material, meal, chest and pickaxe lives in real slots; a stack holds up to 99 items and each tool uses one slot.</li>
          <li><b>Moving items:</b> <b>left-click</b> picks up a stack, then click a slot to place, swap or merge it; <b>right-click</b> picks up half or places one item. With a chest open, <b>Shift-click</b> quick-moves a stack. <b>Sort Pack</b> merges and sorts the pack; the hotbar stays as you arranged it. Closing the inventory returns a carried stack safely. Gold, stones and orbs sit in your wallet and never take slots.</li>
          <li><b>Hotbar:</b> all 10 positions are always visible; keys <b>1</b>–<b>9</b> and <b>0</b> or the mouse wheel select them. Put a stack in a hotbar slot to use it (right-click places blocks, <b>LMB</b> uses meals and tools). Pickups fill the pack from the bottom-right, then use empty hotbar slots.</li>
          <li><b>Storage Chests:</b> craft a Storage Chest, put it on the hotbar, select it and right-click to place it, then press <b>E</b> to open 24 slots. Click or Shift-click to move stacks; Sort Chest, Deposit All and Take All tidy up. Breaking a chest returns its contents. <b>Treasure chests</b> found on the map (caves, sky islands, cavern vaults and Core halls) open the same 24-slot chest: gold, stones and orbs go to your wallet on the first open, and the items stay inside for you to take out. When a treasure chest is empty, break it with your pickaxe to collect it as a Storage Chest.</li>
          <li><b>Map &amp; minimap:</b> the player-centred minimap stays at the bottom-right (also on small screens); click it or press <b>N</b> (or the map icon) to open the World Map. Drag to pan, wheel or +/− to zoom, Center on Me and Fit World recentre it, and hover for biome, stratum, column and row. Markers show you, the Sanctuary, Sky Gates, summoned bosses, the Sun Throne, gear nodes and treasure chests once their area is revealed. The map stays black where you have not been; it fills in as you explore and your discoveries are saved.</li>
          <li><b>Cooking Pot &amp; Alchemy Table</b> at the sanctuary (or Forge → Provisions): <b>Swiftness Soup</b> (+15% speed, 60s), <b>Hearty Stew</b> (+30 max HP and +1.5 HP/s, 120s), <b>Aegis Flask</b> (absorbs the next hit, then recharges every 30s, 120s), <b>Tesla Elixir</b> (melee hits chain lightning to 3 nearby foes, 60s).</li>
          <li><b>Ingredients &amp; farming:</b> Glowherb and Ember Cap regrow in the wilds and on cave floors under the valley; Aether Dust drops from creatures. Turn one herb or cap into 2 seeds at the Crafting Table's Field Supplies, put the seeds on the hotbar and right-click <b>Grass, Dirt or Mycelium</b> to plant. Glowherb ripens in about 60 seconds and Ember Cap in about 75; walk over the grown crop to harvest 2. If you mine the soil or build in the crop's cell, the crop is lost. Put meals and elixirs on the hotbar, then use them with <b>LMB</b>.</li>
        </ul>
      </div>
      <div class="help-section">
        <h4>Fishing &amp; Old Brine</h4>
        <ul>
          <li><b>Where:</b> the <b>Sanctuary Pond</b> lies on the flat ground just west of the camp. <b>Old Brine, the Tidecaller</b> stands on its east bank — press <b>E</b> at him to open his fishing post.</li>
          <li><b>Cast:</b> put a rod on the hotbar (you start with a <b>Driftwood Rod</b> on slot 9) and select it. Hover water to check the reach, then press <b>LMB</b> to cast. Wait for the bobber to dip, then press <b>LMB</b> or <b>Space</b> within about 1.6 seconds to hook the fish. Moving away or changing slots reels the line back in.</li>
          <li><b>Reel minigame:</b> hold <b>LMB</b> or <b>Space</b> to lift the gold zone. Keep the fish inside the zone until the bar fills. If the bar empties, the fish slips off the hook. Press <b>Esc</b> to let it go. You need a free inventory slot to land a fish.</li>
          <li><b>Pools and fish:</b> the Sanctuary Pond, the <b>Fungal Mire ponds</b>, the <b>cavern lakes</b> (below row 110) and the <b>Endless Ocean</b> at both ends of the world hold 8 fish in 4 rarities: Common, Uncommon, Rare and Legendary.</li>
          <li><b>Rods:</b> Old Brine crafts the <b>Copper Rod</b> (8 Copper Ore, 4 Wood, 120 gold), the <b>Astral Rod</b> (8 Astral Ore, 4 Iron Ore, 320 gold; needs 2 trials claimed; hooks Cave Catfish and Astral Rays) and the <b>Abyssal Rod</b> (8 Abyssal Ore, 4 Star Metal, 700 gold; needs 4 trials claimed; the only rod that hooks a Moonfin). Better rods bite faster, cast further and have a wider catch zone.</li>
          <li><b>Trials and selling:</b> Old Brine sets five trials in order: any 2 fish; 2 Verdant Perch and 1 Glow Koi; 2 Mire Eels and 2 Silverfin; 2 Cave Catfish and 1 Astral Ray; 1 Moonfin and 2 Astral Rays. Claim each reward in his tab. He also buys every fish in your pack and hotbar at full value.</li>
        </ul>
      </div>
      <div class="help-section">
        <h4>Creatures of the Expanse</h4>
        <ul>
          <li><b>Mossling</b> — hops at you. Easy gold and good practice.</li>
          <li><b>Thornspitter</b> — spits thorns in an arc. Close the gap or dash through them.</li>
          <li><b>Wisp</b> — floats out of reach and fires slow bolts. Keeps its distance, so dash in and strike.</li>
          <li><b>Brambleback</b> — winds up, then charges. Jump over it or dash aside; it hits hard and always drops Aether Dust.</li>
          <li><b>Zombie</b> — shambles after you and hops over steps. Spawns in caves and on the surface at night. Sunlight burns surface zombies until they die; cave zombies do not burn.</li>
          <li><b>Skeleton</b> — keeps its distance and lobs bones in an arc. Spawns in caves and on the surface at night. Sunlight burns surface skeletons until they die; cave skeletons do not burn.</li>
          <li><b>Day and night</b> — 15 minutes of day and 10 minutes of night (25 minutes in total); the clock beside the region name shows the time. At night the open sky darkens, more creatures spawn and zombies and skeletons join the surface. No creature spawns within 72 tiles of the sanctuary camp.</li>
          <li>After the <b>Bloom</b>, Bloomlings join the wilds and drop Refinement Stones.</li>
          <li><b>Deepstone Golem</b> — the cave mini-boss that guards the Deepstone Vault and never leaves it. It raises both arms before a quake slam and lobs crystal shards in an arc. Dash through the shards, punish the slam recovery, and open the treasure chest it guards to claim the Warden's Seal.</li>
          <li><b>Glass-touched creatures</b> — after the Glassification, desert creatures in the Scorched Sands reflect a glass shard back at you when your sword hits them (about once every two seconds). Watch for the REFLECT flash and dash aside. The Prismatic Crown relic halves the damage of every glass shard.</li>
        </ul>
      </div>
      <div class="help-section">
        <h4>Boss Cheat Sheets</h4>
        <ul>
          <li><b>Warden, Phase I</b> — Spore volleys and Root Slam. Jump, strafe, and punish the recovery.</li>
          <li><b>Warden, Phase II</b> — Radial bursts, summoned Drones, and lane dashes. Clear drones or dash through their shots.</li>
          <li><b>Warden, Phase III</b> — Locking laser sweep and bouncing Despair orbs. Dash through the beam or stand between sweeps.</li>
          <li><b>Desert King, Phase I</b> — Glass fan volleys (follow the gold aim line) and triple shockwave columns (stand in a gap, jump or dash). Jump to hit the sun disc on his chest for double damage.</li>
          <li><b>Desert King, Phase II</b> — Sweeping charges (jump over or dash through), falling glass paths (step off the beams) and double volleys.</li>
          <li><b>Desert King, Phase III</b> — Radial ring bursts, double glass rain and faster charges. Dash through the rings and stay between the beams.</li>
        </ul>
        <div style="margin-top:10px"><button class="btn btn-primary" type="button" data-action="close-help" style="width:100%">Back to the Journey</button></div>
      </div>
    </div>
  </div>`;

function setText(el: HTMLElement | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

// World Thread step labels: stepLabel(1) → 'I / VI', …, stepLabel(6) → 'VI / VI'.
const JOURNEY_STEPS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const stepLabel = (n: number): string => `${JOURNEY_STEPS[n - 1]} / ${JOURNEY_STEPS[JOURNEY_STEPS.length - 1]}`;

export class UI {
  private game: Game;
  private els: Record<string, HTMLElement> = {};
  private titleEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private workshopEl!: HTMLElement;
  private storageEl!: HTMLElement;
  private mapEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private cheatEl!: HTMLElement;
  private chatEl!: HTMLElement;
  private chatLogEl!: HTMLElement;
  private chatInputEl!: HTMLInputElement;
  private chatOpen = false;
  private chatLog: { who: 'you' | 'system'; text: string }[] = [];
  private cheatSel: CheatSel = { mob: 'mossling', variant: '', item: 'wood', qty: 10, tp: 'sanctuary' };
  private helpEl!: HTMLElement;
  private victoryEl!: HTMLElement;
  private deathEl!: HTMLElement;
  private fadeEl!: HTMLElement;
  private hotbarEl!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  // Fishing reel minigame elements (queried when the overlay opens).
  private fishZoneEl: HTMLElement | null = null;
  private fishMarkerEl: HTMLElement | null = null;
  private fishFillEl: HTMLElement | null = null;
  private fishTrackEl: HTMLElement | null = null;
  private fishStatusEl: HTMLElement | null = null;
  private fishPanelEl: HTMLElement | null = null;
  private minimapCtx!: CanvasRenderingContext2D;
  private minimapZoom = 1;
  private mapRenderer = new MapRenderer();
  private mapView: MapView = { cx: WORLD_W / 2, cy: WORLD_H / 2, zoom: 4 };
  private mapCanvasEl: HTMLCanvasElement | null = null;
  private mapDrag: MapDragState | null = null;
  private mapCssW = 0;
  private mapCssH = 0;
  private mapDpr = 1;
  private mapHoverText = '';

  private cache = new Map<string, string>();
  private hoverSlot: number | null = null;
  private view: WorkshopViewState = { tab: 'refine', item: 'sword', result: null };
  private workshopScrollKey = '';
  // The Forge tab the World Thread button opens for the step currently shown.
  private questTab: WorkshopTab = 'refine';
  private storageView: StorageView = { kind: 'bag', key: -1, note: '', tone: '' };
  private cursorX = 0;
  private cursorY = 0;
  private mapLastDraw = 0;
  private mapLastFrame = 0;
  private toastTimers: number[] = [];
  private bannerTimer = 0;
  private hurtTimer = 0;
  private savedTimer = 0;
  private titleHideTimer = 0;
  private fadeTimer = 0;
  private fading = false;

  constructor(game: Game) {
    this.game = game;
    for (const id of [
      'title-screen', 'hud', 'workshop', 'storage', 'map', 'pause', 'help', 'cheat', 'victory', 'death-screen', 'fade',
      'chat', 'chat-log', 'chat-input', 'btn-cheat',
      'hotbar', 'item-tooltip', 'minimap', 'sigil', 'btn-map', 'btn-help', 'btn-sound', 'btn-menu', 'minimap-zoom',
      'btn-new', 'btn-new-label', 'btn-new-ico', 'btn-continue', 'title-save-meta',
      'seed-input', 'btn-seed-random',
      'hp-fill', 'hp-text', 'mana-row', 'mana-fill', 'mana-text', 'dash-fill', 'dash-label', 'buff-tray', 'region-chip', 'time-chip',
      'quest-step', 'quest-title', 'quest-list', 'quest-footer', 'quest-btn',
      'boss-bar', 'boss-fill', 'boss-phase', 'boss-hp-text', 'boss-name', 'boss-meta', 'toasts',
      'miniboss-bar', 'miniboss-fill', 'miniboss-hp-text',
      'world-prompt', 'area-banner', 'area-kicker', 'area-title', 'area-sub',
      'minimap-label', 'tile-tip', 'autosave', 'fx-hurt', 'fx-phase', 'fx-chroma',
      'fishing', 'fishing-hint',
    ]) {
      const el = document.getElementById(id);
      if (el) this.els[id] = el;
    }
    this.titleEl = this.els['title-screen'];
    this.hudEl = this.els['hud'];
    this.workshopEl = this.els['workshop'];
    this.storageEl = this.els['storage'];
    this.mapEl = this.els['map'];
    this.pauseEl = this.els['pause'];
    this.helpEl = this.els['help'];
    this.cheatEl = this.els['cheat'];
    this.chatEl = this.els['chat'];
    this.chatLogEl = this.els['chat-log'];
    this.chatInputEl = this.els['chat-input'] as HTMLInputElement;
    this.victoryEl = this.els['victory'];
    this.deathEl = this.els['death-screen'];
    this.fadeEl = this.els['fade'];
    this.hotbarEl = this.els['hotbar'];
    this.tooltipEl = this.els['item-tooltip'];
    this.minimapCanvas = this.els['minimap'] as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.els['sigil'].innerHTML = ICONS.crest;
    this.els['btn-map'].innerHTML = ICONS.map;
    this.els['minimap-zoom'].textContent = MINIMAP_ZOOM_LABELS[this.minimapZoom];
    this.els['btn-help'].innerHTML = ICONS.help;
    this.els['btn-sound'].innerHTML = ICONS.soundOn;
    this.els['btn-menu'].innerHTML = ICONS.menu;
    this.els['btn-cheat'].innerHTML = ICONS.gear;
    this.els['btn-new-ico'].innerHTML = ICONS.arrow;

    this.bindEvents();
  }

  // ---------- Event binding ----------

  private bindEvents(): void {
    const g = this.game;
    this.els['btn-new'].addEventListener('click', () => { g.newGame(); });
    this.els['btn-continue'].addEventListener('click', () => { g.continueGame(); });
    const seedInput = this.els['seed-input'] as HTMLInputElement;
    seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        g.newGame(seedInput.value);
      }
    });
    this.els['btn-seed-random'].addEventListener('click', () => {
      this.setSeedInputValue(String(randomSeed()));
      seedInput.focus();
      seedInput.select();
    });
    this.els['btn-map'].addEventListener('click', () => { g.openMap(); });
    this.mapEl.addEventListener('click', (e) => {
      const close = (e.target as Element).closest('[data-action="close-map"]') as HTMLElement | null;
      if (close) { g.closeMap(); return; }
      const btn = (e.target as Element).closest('[data-map-action]') as HTMLElement | null;
      if (btn) this.onMapAction(btn.dataset.mapAction ?? '');
    });
    window.addEventListener('resize', () => {
      if (g.mode !== 'map') return;
      this.resizeMapCanvas();
      this.clampMapView();
      this.drawWorldMap();
    });
    this.els['minimap-zoom'].addEventListener('click', (e) => {
      e.stopPropagation();
      this.minimapZoom = (this.minimapZoom + 1) % MINIMAP_ZOOM_LEVELS.length;
      this.els['minimap-zoom'].textContent = MINIMAP_ZOOM_LABELS[this.minimapZoom];
      this.mapLastDraw = 0;
      g.audio.sfx('click');
    });
    this.minimapCanvas.addEventListener('click', () => { g.openMap(); });
    this.els['btn-help'].addEventListener('click', () => { g.openHelp(); });
    this.els['btn-sound'].addEventListener('click', () => { g.toggleSound(); });
    this.els['btn-menu'].addEventListener('click', () => { g.openPause(); });
    this.els['btn-cheat'].addEventListener('click', () => { g.openCheat(); });
    this.chatInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const text = this.chatInputEl.value.trim();
        this.chatInputEl.value = '';
        this.closeChat();
        if (text) g.submitChat(text);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeChat();
      }
    });
    this.cheatEl.addEventListener('click', (e) => {
      const btn = (e.target as Element).closest('[data-action]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      this.onCheatAction(btn.dataset.action ?? '', btn.dataset);
    });
    this.cheatEl.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      const sel = el.dataset?.cheatSel;
      if (!sel) return;
      if (sel === 'mob') this.cheatSel.mob = el.value;
      else if (sel === 'variant') this.cheatSel.variant = el.value;
      else if (sel === 'item') this.cheatSel.item = el.value;
      else if (sel === 'qty') this.cheatSel.qty = Number(el.value) || 1;
      else if (sel === 'tp') this.cheatSel.tp = el.value;
      else if (sel === 'flySpeed') {
        const msg = g.cheatSetFlySpeed(Number(el.value));
        const status = this.cheatEl.querySelector<HTMLElement>('#cheat-status');
        if (status) status.textContent = msg;
      }
    });
    this.els['quest-btn'].addEventListener('click', () => { g.questAction(this.questTab); });

    this.hotbarEl.addEventListener('click', (e) => {
      const slot = (e.target as Element).closest('.slot') as HTMLElement | null;
      if (slot) {
        const idx = Number(slot.dataset.index);
        if (!Number.isNaN(idx)) g.selectSlot(idx);
      }
    });
    this.hotbarEl.addEventListener('mouseover', (e) => {
      const slot = (e.target as Element).closest('.slot') as HTMLElement | null;
      if (slot) {
        const idx = Number(slot.dataset.index);
        if (this.hoverSlot !== idx) {
          this.hoverSlot = idx;
          this.refreshTooltip(idx);
        }
      }
    });
    this.hotbarEl.addEventListener('mouseleave', () => {
      this.hoverSlot = null;
      this.refreshTooltip();
    });

    this.workshopEl.addEventListener('click', (e) => {
      const btn = (e.target as Element).closest('[data-action]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      this.onWorkshopAction(btn.dataset.action ?? '', btn.dataset);
    });
    this.storageEl.addEventListener('click', (e) => {
      const slotEl = (e.target as Element).closest('[data-slot-kind]') as HTMLElement | null;
      if (slotEl) {
        this.onStorageSlot(slotEl.dataset.slotKind as SlotKind, Number(slotEl.dataset.slotIndex), e.shiftKey, false);
        return;
      }
      const btn = (e.target as Element).closest('[data-action]') as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      this.onStorageAction(btn);
    });
    this.storageEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const slotEl = (e.target as Element).closest('[data-slot-kind]') as HTMLElement | null;
      if (!slotEl) return;
      this.onStorageSlot(slotEl.dataset.slotKind as SlotKind, Number(slotEl.dataset.slotIndex), false, true);
    });
    this.storageEl.addEventListener('mousemove', (e) => this.onStorageMouseMove(e));
    this.storageEl.addEventListener('mouseleave', () => this.resetStorageDetail());
    const overlayDelegate = (root: HTMLElement) => {
      root.addEventListener('click', (e) => {
        const btn = (e.target as Element).closest('[data-action]') as HTMLElement | null;
        if (!btn) return;
        g.handleUIAction(btn.dataset.action ?? '');
      });
    };
    overlayDelegate(this.pauseEl);
    this.pauseEl.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      const kind = el.dataset.sound;
      if (kind !== 'music' && kind !== 'sfx') return;
      const value = clamp(Number(el.value) / 100, 0, 1);
      if (kind === 'music') g.audio.setMusicVolume(value);
      else g.audio.setSfxVolume(value);
      const out = el.parentElement?.querySelector('b');
      if (out) out.textContent = `${Math.round(value * 100)}%`;
    });
    this.pauseEl.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.sound !== 'sfx') return;
      g.audio.unlock();
      g.audio.sfx('click');
    });
    overlayDelegate(this.helpEl);
    overlayDelegate(this.victoryEl);
    window.addEventListener('wheel', (e) => {
      if (g.mode !== 'playing' || document.activeElement?.closest('.overlay')) return;
      if (Math.abs(e.deltaY) < 8) return;
      g.cycleSlot(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });
  }

  // ---------- Chat ----------

  get isChatOpen(): boolean { return this.chatOpen; }

  openChat(): void {
    if (this.game.mode !== 'playing' || this.chatOpen) return;
    this.chatOpen = true;
    this.chatEl.classList.remove('hidden');
    this.renderChat();
    this.chatInputEl.value = '';
    this.chatInputEl.focus();
  }

  closeChat(): void {
    if (!this.chatOpen) return;
    this.chatOpen = false;
    this.chatEl.classList.add('hidden');
    this.chatInputEl.blur();
  }

  // Adds a line to the local chat log. Chat is local to this browser; it never leaves the page.
  chatPush(who: 'you' | 'system', text: string): void {
    this.chatLog.push({ who, text });
    if (this.chatLog.length > 60) this.chatLog.shift();
    this.renderChat();
  }

  private renderChat(): void {
    this.chatLogEl.innerHTML = this.chatLog.map((m) =>
      `<div class="chat-msg ${m.who}"><b>${m.who === 'you' ? 'You' : 'System'}</b> ${escapeHTML(m.text)}</div>`).join('');
    this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
  }

  // ---------- Cheat menu ----------

  openCheat(): void {
    this.cheatEl.innerHTML = renderCheatHTML(this.game, this.cheatSel);
    this.cheatEl.classList.remove('hidden');
  }

  closeCheat(): void {
    this.cheatEl.classList.add('hidden');
    this.cheatEl.innerHTML = '';
  }

  private onCheatAction(action: string, data: DOMStringMap): void {
    const g = this.game;
    if (action === 'close-cheat') { g.closeCheat(); return; }
    let msg = '';
    if (action === 'cheat-toggle') {
      msg = g.cheatToggle(data.cheat as CheatKey);
    } else if (action === 'cheat-spawn-mob') {
      msg = g.cheatSpawnMob(this.cheatSel.mob, this.cheatSel.variant);
    } else if (action === 'cheat-spawn-item') {
      msg = g.cheatSpawnItem(this.cheatSel.item, this.cheatSel.qty);
    } else if (action === 'cheat-teleport') {
      msg = g.cheatTeleport(this.cheatSel.tp);
    } else if (action === 'cheat-quick') {
      msg = g.cheatQuick(data.quick as CheatQuick);
    } else {
      return;
    }
    this.cheatEl.innerHTML = renderCheatHTML(g, this.cheatSel);
    const status = this.cheatEl.querySelector<HTMLElement>('#cheat-status');
    if (status) status.textContent = msg;
  }

  // ---------- Title ----------

  getSeedInputValue(): string {
    const el = this.els['seed-input'] as HTMLInputElement | undefined;
    return el ? el.value.trim() : '';
  }

  setSeedInputValue(value: string): void {
    const el = this.els['seed-input'] as HTMLInputElement | undefined;
    if (el) el.value = value;
  }

  showTitle(hasSave: boolean, metaHtml: string, newLabel: string): void {
    window.clearTimeout(this.titleHideTimer);
    this.titleEl.classList.remove('hidden', 'closing');
    this.els['btn-new-label'].textContent = newLabel;
    this.els['btn-continue'].classList.toggle('hidden', !hasSave);
    this.els['title-save-meta'].innerHTML = metaHtml;
    this.setSeedInputValue('');
    this.hudEl.classList.add('hidden');
    this.workshopEl.classList.add('hidden');
    this.storageEl.classList.add('hidden');
    this.mapEl.classList.add('hidden');
    this.mapEl.innerHTML = '';
    this.mapCanvasEl = null;
    this.pauseEl.classList.add('hidden');
    this.helpEl.classList.add('hidden');
    this.cheatEl.classList.add('hidden');
    this.chatEl.classList.add('hidden');
    this.chatOpen = false;
    this.victoryEl.classList.add('hidden');
    this.deathEl.classList.remove('show');
    this.hotbarEl.innerHTML = '';
    this.tooltipEl.classList.remove('show');
    this.hoverSlot = null;
    this.cache.clear();
    this.setChroma(false);
    this.setSoundState(this.game.audio.muted);
  }

  hideTitle(): void {
    this.titleEl.classList.add('closing');
    window.clearTimeout(this.titleHideTimer);
    this.titleHideTimer = window.setTimeout(() => {
      if (this.titleEl.classList.contains('closing')) this.titleEl.classList.add('hidden');
    }, 560);
  }

  private showTitleImmediate(): void {
    window.clearTimeout(this.titleHideTimer);
    this.titleEl.classList.remove('hidden', 'closing');
  }

  enterGameplay(): void {
    this.hideTitle();
    this.setFishingHint(null);
    this.closeFishingMini();
    this.els['hud'].classList.remove('hidden');
    this.hoverSlot = null;
    this.cache.delete('hotbar');
    this.cache.delete('resources');
    this.cache.delete('quest');
    this.cache.delete('tooltip');
    this.refreshTooltip();
  }

  leaveGameplay(): void {
    this.showTitleImmediate();
    this.hudEl.classList.add('hidden');
    this.workshopEl.classList.add('hidden');
    this.storageEl.classList.add('hidden');
    this.mapEl.classList.add('hidden');
    this.mapEl.innerHTML = '';
    this.mapCanvasEl = null;
    this.pauseEl.classList.add('hidden');
    this.helpEl.classList.add('hidden');
    this.cheatEl.classList.add('hidden');
    this.chatEl.classList.add('hidden');
    this.chatOpen = false;
    this.victoryEl.classList.add('hidden');
    this.setFishingHint(null);
    this.closeFishingMini();
    this.deathEl.classList.remove('show');
    this.tooltipEl.classList.remove('show');
    this.setChroma(false);
  }

  // ---------- HUD ----------

  updateHUD(): void {
    const g = this.game;
    const state = g.state;
    const p = g.player;
    // The cheat menu button appears once Sturfmode is unlocked.
    this.els['btn-cheat'].classList.toggle('hidden', !g.cheats.unlocked);

    // Vitals
    const hpPct = clamp(p.hp / p.maxHp, 0, 1) * 100;
    const hpFill = this.els['hp-fill'];
    hpFill.style.width = `${hpPct.toFixed(1)}%`;
    hpFill.parentElement?.classList.toggle('low', p.hp / p.maxHp < 0.3 && !p.dead);
    setText(this.els['hp-text'], `${Math.ceil(p.hp)} / ${p.maxHp}`);

    // Mana bar: visible only while a Magic weapon (Staff or Tome) is equipped.
    const mana = g.getManaInfo();
    const manaRow = this.els['mana-row'];
    const showMana = mana.active;
    if (manaRow && manaRow.style.display !== (showMana ? '' : 'none')) manaRow.style.display = showMana ? '' : 'none';
    if (manaRow && showMana) {
      const manaPct = clamp(mana.mana / Math.max(1, mana.max), 0, 1) * 100;
      this.els['mana-fill'].style.width = `${manaPct.toFixed(1)}%`;
      setText(this.els['mana-text'], `${Math.floor(mana.mana)} / ${Math.round(mana.max)} MANA`);
    }

    const dashRatio = p.getDashCooldownRatio();
    this.els['dash-fill'].style.width = `${(dashRatio * 100).toFixed(1)}%`;
    const dashLabel = this.els['dash-label'];
    const dashReady = dashRatio >= 0.999;
    if (dashLabel.classList.contains('ready') !== dashReady) dashLabel.classList.toggle('ready', dashReady);
    setText(dashLabel, dashReady ? 'AETHER DASH' : 'RECHARGING');

    setText(this.els['region-chip'], g.getRegionLabel());
    const dayInfo = g.getDayInfo();
    setText(this.els['time-chip'], `${dayInfo.night ? 'NIGHT' : 'DAY'} ${dayInfo.label}`);
    const timeChip = this.els['time-chip'];
    if (timeChip.classList.contains('night') !== dayInfo.night) timeChip.classList.toggle('night', dayInfo.night);
    setText(this.els['minimap-label'], g.getRegionLabel());

    // Buffs
    const buffs = g.getActiveBuffs();
    const buffSig = buffs.map((b) => `${b.id}:${b.label}:${b.timeText}`).join('|');
    if (this.cache.get('buffs') !== buffSig) {
      this.cache.set('buffs', buffSig);
      this.els['buff-tray'].innerHTML = buffs.map((b) =>
        `<span class="buff-chip ${b.kind}"><span class="dot"></span>${b.label}<span class="time">${b.timeText}</span></span>`).join('');
    }

    // Hotbar + tooltip
    const sword = state.sword;
    const pickSig = PICKAXE_IDS.map((id) => state.pickaxes[id].upgradeLevel).join(',');
    const affixSig = `${sword.affixes.prefix?.id ?? ''}${sword.affixes.prefix?.value ?? ''}${sword.affixes.suffix?.id ?? ''}${sword.affixes.suffix?.value ?? ''}`;
    const hotSig = [
      state.selectedSlot, state.hotbar.map((s) => (s ? `${s.key}:${s.count}` : '-')).join(','),
      sword.id, sword.upgradeLevel, pickSig, g.weaponMastery().level, affixSig, state.accessories.map((s) => (s ? s.key : '-')).join(','),
      g.bossFightActive ? 1 : 0,
    ].join('|');
    if (this.cache.get('hotbar') !== hotSig) {
      this.cache.set('hotbar', hotSig);
      this.renderHotbar();
      this.refreshTooltip();
    }

    // Quest card (the engaged cave mini-boss also feeds the mini-boss bar below)
    const mini = g.getEngagedMiniboss();
    this.updateQuest(mini !== null);

    // Boss bar (the Warden or the Desert King, whichever fight is running)
    const bossBar = this.els['boss-bar'];
    const kingOn = g.king.isFightActive();
    const engineOn = g.engine.isFightActive();
    const fightOn = g.boss.isFightActive() || kingOn || engineOn;
    const hudEl = this.els['hud'];
    if (hudEl.classList.contains('boss-active') !== fightOn) hudEl.classList.toggle('boss-active', fightOn);
    const bossShown = !bossBar.classList.contains('hidden');
    if (fightOn !== bossShown) bossBar.classList.toggle('hidden', !fightOn);
    if (fightOn) {
      const boss = kingOn ? g.king : engineOn ? g.engine : g.boss;
      const ratio = clamp(boss.hpRatio(), 0, 1);
      const fill = this.els['boss-fill'];
      fill.style.width = `${(ratio * 100).toFixed(1)}%`;
      fill.classList.toggle('phase-2', boss.phase === 2);
      fill.classList.toggle('phase-3', boss.phase === 3);
      const phaseText = kingOn
        ? KING_PHASE_LABELS[boss.phase] ?? ''
        : engineOn
          ? ENGINE_PHASE_LABELS[boss.phase] ?? ''
          : boss.phase === 1 ? 'PHASE I — THE AWAKENING' : boss.phase === 2 ? 'PHASE II — THE OVERGROWTH' : 'PHASE III — THE RESONANCE LEAK';
      const phaseSig = `${kingOn ? 'k' : engineOn ? 'e' : 'w'}|${boss.phase}|${Math.ceil(boss.hp)}`;
      if (this.cache.get('boss') !== phaseSig) {
        this.cache.set('boss', phaseSig);
        setText(this.els['boss-name'], kingOn ? 'DESERT KING' : engineOn ? 'THE WORLD ENGINE' : 'OVERGROWN WARDEN');
        setText(this.els['boss-meta'], kingOn ? 'Ancient sun king · Lord of the Scorched Sands' : engineOn ? 'Warden of the Core · The seal that breaks' : 'Ancient Zenith core · Warden of the slumber');
        setText(this.els['boss-phase'], phaseText);
        setText(this.els['boss-hp-text'], `${Math.ceil(boss.hp)} / ${boss.maxHp}`);
      }
    }

    // Cave mini-boss bar
    const miniBar = this.els['miniboss-bar'];
    const miniShown = !miniBar.classList.contains('hidden');
    if (!!mini !== miniShown) miniBar.classList.toggle('hidden', !mini);
    if (mini) {
      const ratio = clamp(mini.hp / mini.maxHp, 0, 1);
      this.els['miniboss-fill'].style.width = `${(ratio * 100).toFixed(1)}%`;
      const miniSig = `${Math.ceil(mini.hp)}|${mini.maxHp}`;
      if (this.cache.get('miniboss') !== miniSig) {
        this.cache.set('miniboss', miniSig);
        setText(this.els['miniboss-hp-text'], `${Math.ceil(mini.hp)} / ${mini.maxHp}`);
      }
    }

    // World prompt
    const prompt = g.getPrompt();
    const promptEl = this.els['world-prompt'];
    if (prompt && !g.overlayOpen) {
      const psig = `${prompt.key ?? ''}|${prompt.text}|${prompt.locked ? 1 : 0}`;
      if (this.cache.get('prompt') !== psig) {
        this.cache.set('prompt', psig);
        promptEl.innerHTML = `${prompt.key ? `<span class="prompt-key">${prompt.key}</span>` : ''}<span>${prompt.text}</span>`;
      }
      if (promptEl.classList.contains('hidden')) promptEl.classList.remove('hidden');
      promptEl.classList.toggle('locked', !!prompt.locked);
    } else if (!promptEl.classList.contains('hidden')) {
      promptEl.classList.add('hidden');
    }

    // Tile hover tip
    const tip = g.getTileTip();
    const tipEl = this.els['tile-tip'];
    if (tip && !g.overlayOpen) {
      const tsig = `${tip.text}|${tip.hard ?? ''}|${tip.blocked ? 1 : 0}|${tip.x}|${tip.y}`;
      if (this.cache.get('tiletip') !== tsig) {
        this.cache.set('tiletip', tsig);
        tipEl.innerHTML = `${tip.text}${tip.hard ? `<span class="hard">${tip.hard}</span>` : ''}`;
        tipEl.classList.toggle('blocked', !!tip.blocked);
        const px = clamp(tip.x + 18, 8, window.innerWidth - 190);
        const py = clamp(tip.y + 20, 8, window.innerHeight - 32);
        tipEl.style.left = `${px}px`;
        tipEl.style.top = `${py}px`;
      }
      if (tipEl.classList.contains('hidden')) tipEl.classList.remove('hidden');
    } else if (!tipEl.classList.contains('hidden')) {
      tipEl.classList.add('hidden');
    }

    // Minimap (player-centred local view) + World Map animation while open
    const now = performance.now();
    if (now - this.mapLastDraw > 170) {
      this.mapLastDraw = now;
      this.mapRenderer.drawMinimap(this.minimapCtx, this.minimapCanvas.width, this.minimapCanvas.height, g, MINIMAP_ZOOM_LEVELS[this.minimapZoom], now / 1000);
    }
    if (g.mode === 'map' && now - this.mapLastFrame > 50) {
      this.mapLastFrame = now;
      this.drawWorldMap();
    }
  }

  private renderHotbar(): void {
    const state = this.game.state;
    const html = state.hotbar.map((stack, i) => {
      const selected = i === state.selectedSlot ? 'selected' : '';
      const keyLabel = hotbarKeyLabel(i);
      if (!stack) {
        return `<button class="slot empty ${selected}" type="button" data-index="${i}" title="Hotbar slot ${keyLabel} — empty" aria-label="Hotbar slot ${keyLabel} (empty)"><span class="slot-key">${keyLabel}</span></button>`;
      }
      const meta = slotMeta(state, stack);
      const badgeHtml = meta.badge
        ? `<span class="slot-badge ${meta.awake ? 'awake' : ''}">${meta.awake ? '✦' : ''}${meta.badge}</span>`
        : '';
      return `<button class="slot ${selected}" type="button" data-index="${i}" title="${meta.title}" aria-label="${meta.title}">
        <span class="slot-key">${keyLabel}</span>${meta.icon}${badgeHtml}${meta.count ? `<span class="slot-count">${meta.count}</span>` : ''}
      </button>`;
    }).join('');
    this.hotbarEl.innerHTML = html;
  }

  private refreshTooltip(slotOverride?: number): void {
    const state = this.game.state;
    const idx = clamp(slotOverride ?? state.selectedSlot, 0, HOTBAR_SIZE - 1);
    const stack: InvStack | null = state.hotbar[idx] ?? null;
    if (!stack) {
      this.tooltipEl.classList.remove('show');
      return;
    }
    let html = '';
    if (isPickaxeKey(stack.key)) {
      const pick = state.pickaxes[stack.key];
      const s = computePickaxeStats(pick, equippedRelics(state.accessories));
      const mineInterval = breakSeconds(s, 1) / (1 + sumAffix(state.sword, 'miningPct') / 100);
      const def = PICKAXE_DEFS[stack.key];
      html = `<span class="tip-name">${pick.name}</span><span class="tip-level ${s.isAwakened ? 'awake' : ''}">+${pick.upgradeLevel}${s.isAwakened ? ' AWAKENED' : ''}</span><span class="tip-sep"></span><span class="tip-stat">Tier ${def.tier} · Power ${s.power} · ${mineInterval.toFixed(2)}s/stone${s.isAwakened ? ' · 2×2 digs, ×2 ore' : ''}</span>`;
    } else if (isWeaponId(stack.key)) {
      const wid = stack.key;
      const w = state.weapons?.[wid] ?? state.sword;
      const st = this.game.weaponStatsFor(wid);
      html = `<span class="tip-name">${w.name}</span><span class="tip-level ${st.isAwakened ? 'awake' : ''}">+${w.upgradeLevel}${st.isAwakened ? ' AWAKENED' : ''}</span><span class="tip-sep"></span><span class="tip-stat">DMG ${Math.round(st.damage)} · ${st.displaySpeed.toFixed(2)}s · Crit ${Math.round(st.critChance * 100)}%</span>`;
    } else {
      const meta = slotMeta(state, stack);
      const shorts: Partial<Record<InvKey, string>> = {
        dirt: 'Right-click to place',
        planks: 'one-way, right-click to place',
        campfires: 'warmth aura, rest with E',
        chests: 'right-click to place, E to open (24 slots)',
        soup: 'LMB: +15% speed for 60s',
        stew: 'LMB: +30 max HP and +1.5 HP/s for 120s',
        flask: 'LMB: absorbs the next hit (recharges 30s, lasts 120s)',
        elixir: 'LMB: melee hits chain lightning for 60s',
        fishSkewer: 'LMB: +20 max HP and +1 HP/s for 90s',
        fishChowder: 'LMB: faster bites and longer hook window for 120s',
        driftwoodRod: 'Select, aim at water, LMB to cast',
        copperRod: 'Select, aim at water, LMB to cast',
        astralRod: 'Select, aim at water, LMB to cast',
        abyssalRod: 'Select, aim at water, LMB to cast',
      };
      const def = invKeyDef(stack.key);
      const first = def.desc.split('. ')[0];
      const line = shorts[stack.key] ?? (first.endsWith('.') ? first : `${first}.`);
      html = `<span class="tip-name">${meta.name}</span><span class="tip-sep"></span><span class="tip-stat">×${stack.count} · ${line}</span>`;
    }
    if (this.cache.get('tooltip') !== html) {
      this.cache.set('tooltip', html);
      this.tooltipEl.innerHTML = html;
    }
    this.tooltipEl.classList.add('show');
  }

  private updateQuest(engagedMiniboss: boolean): void {
    const g = this.game;
    const state = g.state;
    const r = state.resources;
    const flags = state.flags;
    const swordLvl = state.sword.upgradeLevel;
    const optionalAwakened = (stonesHint: boolean) => ({
      text: `Optional: reforge your blade to +9 Awakened <span class="q-count">+${swordLvl}/+9</span>${stonesHint ? ' — Bloomlings drop Refinement Stones' : ''}`,
      done: swordLvl >= 9,
      ready: swordLvl < 9,
    });
    let step: string;
    let title: string;
    let items: { text: string; done: boolean; ready?: boolean }[];
    let footer: string;
    let btn: string;
    let tab: WorkshopTab;

    if (flags.worldEngineDefeated) {
      step = stepLabel(7);
      title = 'The Shattering';
      const shatterheart = hasRelic(state.relics, 'shatterheart');
      items = [
        { text: 'The World Engine falls and the seal in the Core breaks', done: true },
        { text: 'The open sky turns to the cosmic nebula — and stays that way', done: true },
        { text: `<span class="q-count">${r.voidIron}/8</span> Void-Iron — mine it in the Caverns (needs the Star Metal pickaxe)`, done: r.voidIron >= 8 },
        { text: `<span class="q-count">${r.starMetalHard}/6</span> Star-Metal — mine it in the Core (needs the Ignis pickaxe)`, done: r.starMetalHard >= 6 },
        { text: 'Forge the Shatterheart at the Forge — 500 gold', done: shatterheart, ready: r.voidIron >= 8 && r.starMetalHard >= 6 && !shatterheart },
      ];
      footer = shatterheart
        ? 'The Shatterheart is forged. The hardmode ores keep growing in the deep — gather more whenever you need.'
        : 'Void-Iron grows in the Caverns and Star-Metal in the Core. Both are on the World Thread card; the Forge makes the Shatterheart from them.';
      btn = 'Go to the Crafting Table';
      tab = 'craft';
    } else if (flags.glassification) {
      step = stepLabel(7);
      title = 'The World Engine';
      const sigil = r.engineSigil > 0;
      const engineFight = g.engine.isFightActive();
      items = [
        { text: `Forge the Engine Sigil at the Crafting Table (${ENGINE_RECIPE.ignisOre} Ignis Ore, ${ENGINE_RECIPE.abyssalOre} Abyssal Ore, ${ENGINE_RECIPE.prismShards} Prismatic Shards, ${formatNumber(ENGINE_RECIPE.gold)} gold)`, done: sigil, ready: !sigil },
        { text: 'Select the Sigil on the hotbar and press LMB anywhere to summon The World Engine', done: engineFight, ready: sigil },
        { text: 'Defeat The World Engine — strike the glowing core for double damage', done: false, ready: engineFight },
      ];
      footer = engineFight
        ? 'Dash through the beam and the charges. The core in its chest takes double damage.'
        : 'The Engine sleeps beneath the Core. Its Sigil wakes it anywhere in the world.';
      btn = 'Go to the Crafting Table';
      tab = 'craft';
    } else if (!flags.wardenDefeated) {
      if (r.awakening < 1) {
        const gOk = r.gears >= 10;
        const wOk = r.wood >= 50;
        const sOk = r.fallenStars >= 1;
        const sealOk = r.wardenSeal >= 1;
        const all = gOk && wOk && sOk && sealOk;
        step = stepLabel(1);
        title = 'Awaken the Warden';
        items = [
          { text: `<span class="q-count">${r.gears}/10</span> Ancient Gears — strike the gold-veined nodes out in the wilds`, done: gOk },
          { text: `<span class="q-count">${r.wood}/50</span> Wood — fell trees in the wilds`, done: wOk },
          { text: `<span class="q-count">${r.fallenStars}/1</span> Fallen Star — collect a golden star far out on the Verdant surface`, done: sOk },
          { text: `<span class="q-count">${r.wardenSeal}/1</span> Warden's Seal — fell the Deepstone Golem and open the Deepstone Vault chest`, done: sealOk },
        ];
        footer = all
          ? 'Everything is ready. The Crafting Table in the sanctuary makes the Warden\'s Awakening.'
          : !sealOk
            ? 'Go down the glowing cave mouth in the western wilds to reach the Deepstone Vault. The Golem, its chest and a Warden\'s Seal are inside.'
            : 'Kaelen, the Ashen Smith, waits in the sanctuary — press E at him to refine gear.';
        btn = all ? 'Go to the Crafting Table' : 'Find Kaelen';
        tab = all ? 'craft' : 'refine';
      } else {
        step = stepLabel(2);
        title = 'The Overgrown Warden';
        items = [
          { text: 'Select Warden\'s Awakening on the hotbar and press LMB anywhere to summon the Warden', done: false, ready: g.boss.isFightActive() },
          { text: 'Optional: refine gear toward +9 and attune affixes', done: swordLvl >= 9, ready: false },
          { text: 'Optional: place campfires and platforms before the fight', done: false, ready: false },
        ];
        footer = 'The Warden appears where you stand, wherever that is in the world. Use the Awakening from the hotbar with LMB.';
        btn = 'Find Kaelen';
        tab = 'refine';
      }
    } else if (!flags.bloom) {
      // The Warden is down. The Bloom itself opens from the victory screen.
      step = stepLabel(3);
      title = 'Witness the Bloom';
      items = [
        { text: 'The Verdant Expanse changes — Bloomlings then roam the wilds and drop Refinement Stones', done: flags.bloom, ready: !flags.bloom },
        optionalAwakened(false),
        { text: 'Overgrown Thrusters unlocked — press Space in mid-air to double jump', done: state.hasThrusters },
      ];
      footer = 'The Deepstone Golem waits in the vault below the valley — fell it if you have not yet.';
      btn = 'Find Kaelen';
      tab = 'refine';
    } else if (flags.desertKingDefeated) {
      // The World Thread's ending, shown ahead of any optional step: the King is down and the Glassification remakes Scorched Sands.
      step = stepLabel(6);
      title = flags.glassification ? 'The Glassification' : 'The Desert King Falls';
      const crownForged = hasRelic(state.relics, 'prismaticCrown');
      items = [
        { text: 'The Desert King is felled in the Sunken Court', done: true },
        { text: 'The Glassification — the sands of Scorched Sands turn to living glass', done: flags.glassification, ready: !flags.glassification },
        { text: 'Prismatic Shards rise from the glass dunes', done: flags.glassification },
        { text: 'Optional: Forge the Prismatic Crown at the Forge from Living Glass and Prismatic Shards', done: crownForged, ready: flags.glassification && !crownForged },
      ];
      footer = flags.glassification
        ? (crownForged
          ? 'The World Thread is complete. The Prismatic Crown is forged — the Glass Court has a new sovereign.'
          : 'The World Thread is complete. Optional hunt: forge the Prismatic Crown at the Forge.')
        : 'Claim your victory at the court — the Glassification is about to begin.';
      btn = 'Go to the Crafting Table';
      tab = 'craft';
    } else {
      // The Deepstone Vault chest counts as opened once its store exists (empty or broken).
      const vaultOpen = g.treasureOpened(DEEPSTONE_VAULT_CHEST.col, DEEPSTONE_VAULT_CHEST.row);
      if (!flags.caveBossDefeated || !vaultOpen) {
        step = stepLabel(4);
        title = 'The Deepstone Golem';
        items = [
          { text: 'Fell the Deepstone Golem in the Deepstone Vault', done: flags.caveBossDefeated, ready: engagedMiniboss },
          { text: 'Open the vault\'s treasure chest', done: vaultOpen, ready: flags.caveBossDefeated && !vaultOpen },
          optionalAwakened(true),
        ];
        footer = 'Go down the glowing cave mouth in the western wilds to reach the vault. The Golem and its chest appear on the World Map once you travel there.';
        btn = 'Find Kaelen';
        tab = 'refine';
      } else {
        const outerForged = OUTER_RELICS.filter((relic) => hasRelic(state.relics, relic.id)).length;
        if (outerForged < OUTER_RELICS.length) {
          step = stepLabel(5);
          title = 'Relics of the Outer Biomes';
          items = OUTER_RELICS.map((relic) => ({
            text: `${relic.name} — ${relic.source}`,
            done: hasRelic(state.relics, relic.id),
          }));
          footer = `${outerForged}/${OUTER_RELICS.length} forged. The Forge\'s Crafting tab makes them; three deeper relics wait in the Zenith, the Caverns and the Core.`;
          btn = 'Go to the Crafting Table';
          tab = 'craft';
        } else {
          step = stepLabel(6);
          title = 'The Desert King';
          const kingFight = g.king.isFightActive();
          items = [
            { text: `All ${OUTER_RELICS.length} outer-biome relics forged — the Sun Throne's seal is broken`, done: true },
            { text: 'Travel to the Sunken Court in Scorched Sands and wake the Desert King at the Sun Throne', done: kingFight, ready: !kingFight },
            { text: 'Defeat the Desert King — victory brings the Glassification', done: false, ready: kingFight },
          ];
          footer = kingFight
            ? 'The court is sealed. Jump to strike the sun disc for double damage, and dash through glass shards.'
            : 'Scorched Sands lies on the left or the right of the Verdant Expanse, whichever side this seed gave it. The Sunken Court and its Sun Throne appear on the World Map once you travel there.';
          btn = 'Refine Gear';
          tab = 'refine';
        }
      }
    }

    this.questTab = tab;
    const sig = `${step}|${title}|${items.map((i) => `${i.text}|${i.done}|${i.ready ?? ''}`).join(';')}|${footer}|${btn}`;
    if (this.cache.get('quest') === sig) return;
    this.cache.set('quest', sig);
    setText(this.els['quest-step'], step);
    setText(this.els['quest-title'], title);
    setText(this.els['quest-footer'], footer);
    const btnEl = this.els['quest-btn'] as HTMLButtonElement;
    btnEl.innerHTML = btn;
    this.els['quest-list'].innerHTML = items.map((it) => {
      const cls = [it.done ? 'done' : '', it.ready && !it.done ? 'ready' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}"><span class="tick">${ICONS.check}</span><span>${it.text}</span></li>`;
    }).join('');
  }

  // ---------- World Map overlay ----------

  openMap(): void {
    const g = this.game;
    this.mapEl.innerHTML = `
      <div class="overlay-panel map-panel">
        <div class="modal-head">
          <div>
            <div class="modal-kicker">World Atlas · ${g.getRegionLabel()}</div>
            <h2 class="modal-title">World Map</h2>
            <div class="modal-sub">Drag to pan and use the wheel or buttons to zoom. Unexplored ground stays black until you travel there. Live markers show you, the Sanctuary, Sky Gates, the summoned Warden, the Desert King, the Sun Throne, treasure chests, remaining gear nodes and placed chests once their area is revealed.</div>
          </div>
          <button class="modal-close" type="button" data-action="close-map" aria-label="Close map">${ICONS.close}</button>
        </div>
        <div class="map-toolbar">
          <div class="map-tools">
            <button class="map-tool" type="button" data-map-action="zoom-out" title="Zoom out">−</button>
            <span class="map-zoom-label" id="map-zoom-label">6.0×</span>
            <button class="map-tool" type="button" data-map-action="zoom-in" title="Zoom in">+</button>
            <button class="map-tool wide" type="button" data-map-action="center">Center on Me</button>
            <button class="map-tool wide" type="button" data-map-action="fit">Fit World</button>
          </div>
          <div class="map-hover" id="map-hover">Hover the map for a location readout</div>
        </div>
        <div class="map-stage"><canvas id="world-map" aria-label="World map"></canvas></div>
        <div class="map-legend">
          <span><i class="legend-dot" style="background:#f6cf7a"></i>Gear</span>
          <span><i class="legend-dot" style="background:#ffd24a"></i>Treasure</span>
          <span><i class="legend-dot" style="background:#ffb65c"></i>Sanctuary</span>
          <span><i class="legend-dot" style="background:#ff6ee7"></i>Warden</span>
          <span><i class="legend-dot" style="background:#ffc45c"></i>Sun Throne</span>
          <span><i class="legend-dot" style="background:#ffb15c"></i>World Engine</span>
          <span><i class="legend-dot" style="background:#ffb347"></i>Golem</span>
          <span><i class="legend-dot" style="background:#8ff7ff"></i>Sky Gate</span>
          <span><i class="legend-dot" style="background:#f0b56a"></i>Storage</span>
          <span><i class="legend-dot" style="background:#7ff7ff"></i>You</span>
          <span><i class="legend-dot legend-unexplored"></i>Unexplored</span>
        </div>
      </div>`;
    this.mapEl.classList.remove('hidden');
    const p = playerMapPos(g);
    this.mapView = { cx: p.x, cy: p.y, zoom: 6 };
    this.mapDrag = null;
    this.mapHoverText = '';
    this.resizeMapCanvas();
    const fit = fitWorldZoom(this.mapCssW, this.mapCssH);
    this.mapView.zoom = clamp(Math.max(fit * 2.4, 5), 2.5, 10);
    this.clampMapView();
    this.bindMapCanvas();
    this.updateMapReadouts();
    this.drawWorldMap();
    this.mapLastFrame = performance.now();
  }

  closeMap(): void {
    this.mapEl.classList.add('hidden');
    this.mapEl.innerHTML = '';
    this.mapCanvasEl = null;
    this.mapDrag = null;
    this.mapHoverText = '';
  }

  private resizeMapCanvas(): void {
    const canvas = this.mapEl.querySelector<HTMLCanvasElement>('#world-map');
    if (!canvas) return;
    // clientWidth/clientHeight ignore the panel's scale-in transform, so the backing store is
    // sized to the final layout instead of being ~1.5% blurry until the next resize.
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 10 || h < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.mapCssW = w;
    this.mapCssH = h;
    this.mapDpr = dpr;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }

  private minMapZoom(): number {
    // Always allow the exact Fit World zoom on narrow screens, plus a little room to zoom out further.
    return Math.max(0.05, fitWorldZoom(this.mapCssW, this.mapCssH) * 0.82);
  }

  private clampMapView(): void {
    const cw = this.mapCssW, ch = this.mapCssH;
    if (!cw || !ch) return;
    this.mapView.zoom = clamp(this.mapView.zoom, this.minMapZoom(), MAP_MAX_ZOOM);
    const halfW = cw / (2 * this.mapView.zoom);
    const halfH = ch / (2 * this.mapView.zoom);
    const margin = 12;
    const minX = -margin + halfW, maxX = WORLD_W + margin - halfW;
    this.mapView.cx = minX > maxX ? WORLD_W / 2 : clamp(this.mapView.cx, minX, maxX);
    const minY = -margin + halfH, maxY = WORLD_H + margin - halfH;
    this.mapView.cy = minY > maxY ? WORLD_H / 2 : clamp(this.mapView.cy, minY, maxY);
  }

  private bindMapCanvas(): void {
    const canvas = this.mapEl.querySelector<HTMLCanvasElement>('#world-map');
    if (!canvas) return;
    this.mapCanvasEl = canvas;
    const local = (e: MouseEvent): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer capture can fail on some browsers */ }
      this.mapDrag = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', (e) => {
      const { x, y } = local(e);
      const drag = this.mapDrag;
      if (drag && drag.pointerId === e.pointerId) {
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        if (dx !== 0 || dy !== 0) {
          this.mapView.cx -= dx / this.mapView.zoom;
          this.mapView.cy -= dy / this.mapView.zoom;
          this.clampMapView();
          this.drawWorldMap();
        }
      }
      this.updateMapHover(x, y);
    });
    const end = (e: PointerEvent): void => {
      if (!this.mapDrag || this.mapDrag.pointerId !== e.pointerId) return;
      this.mapDrag = null;
      canvas.classList.remove('dragging');
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => {
      this.mapHoverText = '';
      this.updateMapReadouts();
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.deltaY === 0) return;
      const { x, y } = local(e);
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      this.zoomMapAt(x, y, this.mapView.zoom * factor);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private zoomMapAt(mx: number, my: number, targetZoom: number): void {
    if (!this.mapCssW || !this.mapCssH) return;
    const z = clamp(targetZoom, this.minMapZoom(), MAP_MAX_ZOOM);
    const beforeX = this.mapView.cx + (mx - this.mapCssW / 2) / this.mapView.zoom;
    const beforeY = this.mapView.cy + (my - this.mapCssH / 2) / this.mapView.zoom;
    this.mapView.zoom = z;
    this.mapView.cx = beforeX - (mx - this.mapCssW / 2) / z;
    this.mapView.cy = beforeY - (my - this.mapCssH / 2) / z;
    this.clampMapView();
    this.updateMapHover(mx, my);
    this.drawWorldMap();
  }

  private onMapAction(action: string): void {
    const g = this.game;
    if (!this.mapCssW || !this.mapCssH) return;
    if (action === 'zoom-in' || action === 'zoom-out') {
      const factor = action === 'zoom-in' ? 1.3 : 1 / 1.3;
      this.zoomMapAt(this.mapCssW / 2, this.mapCssH / 2, this.mapView.zoom * factor);
      g.audio.sfx('click');
    } else if (action === 'center') {
      const p = playerMapPos(g);
      this.mapView.cx = p.x;
      this.mapView.cy = p.y;
      this.clampMapView();
      this.mapHoverText = '';
      this.updateMapReadouts();
      this.drawWorldMap();
      g.audio.sfx('click');
    } else if (action === 'fit') {
      this.mapView.zoom = fitWorldZoom(this.mapCssW, this.mapCssH);
      this.mapView.cx = WORLD_W / 2;
      this.mapView.cy = WORLD_H / 2;
      this.clampMapView();
      this.mapHoverText = '';
      this.updateMapReadouts();
      this.drawWorldMap();
      g.audio.sfx('click');
    }
  }

  private drawWorldMap(): void {
    const canvas = this.mapCanvasEl ?? this.mapEl.querySelector<HTMLCanvasElement>('#world-map');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx || !this.mapCssW || !this.mapCssH) return;
    this.mapCanvasEl = canvas;
    ctx.setTransform(this.mapDpr, 0, 0, this.mapDpr, 0, 0);
    this.mapRenderer.drawWorldMap(ctx, this.mapCssW, this.mapCssH, this.game, this.mapView, performance.now() / 1000);
    this.updateMapReadouts();
  }

  private updateMapReadouts(): void {
    const zoomEl = this.mapEl.querySelector<HTMLElement>('#map-zoom-label');
    if (zoomEl) zoomEl.textContent = `${this.mapView.zoom.toFixed(1)}×`;
    const hoverEl = this.mapEl.querySelector<HTMLElement>('#map-hover');
    if (hoverEl) hoverEl.textContent = this.mapHoverText || 'Hover the map for a location readout';
  }

  private updateMapHover(mx: number, my: number): void {
    if (!this.mapCssW || !this.mapCssH) return;
    const z = this.mapView.zoom;
    const tx = this.mapView.cx + (mx - this.mapCssW / 2) / z;
    const ty = this.mapView.cy + (my - this.mapCssH / 2) / z;
    this.mapHoverText = locationLabel(this.game, tx, ty);
    this.updateMapReadouts();
  }

  // ---------- Banners, toasts and screen FX ----------

  toast(text: string, tone: 'info' | 'gold' | 'danger' | 'good' | 'bloom' = 'info', duration = 3200): void {
    const host = this.els['toasts'];
    const el = document.createElement('div');
    el.className = `toast ${tone === 'info' ? '' : tone}`;
    el.innerHTML = '<span class="toast-dot"></span>';
    const span = document.createElement('span');
    span.textContent = text;
    el.appendChild(span);
    while (host.children.length >= 4) host.removeChild(host.firstElementChild!);
    host.appendChild(el);
    const t1 = window.setTimeout(() => {
      el.classList.add('out');
      const t2 = window.setTimeout(() => el.remove(), 340);
      this.toastTimers.push(t2);
    }, duration);
    this.toastTimers.push(t1);
    if (this.toastTimers.length > 40) this.toastTimers.splice(0, 20);
  }

  clearToasts(): void {
    for (const t of this.toastTimers) window.clearTimeout(t);
    this.toastTimers = [];
    this.els['toasts'].innerHTML = '';
  }

  showAreaBanner(kicker: string, title: string, sub: string, bloom = false): void {
    const el = this.els['area-banner'];
    setText(this.els['area-kicker'], kicker);
    setText(this.els['area-title'], title);
    setText(this.els['area-sub'], sub);
    el.classList.remove('hidden', 'play', 'bloom');
    if (bloom) el.classList.add('bloom');
    void el.offsetWidth;
    el.classList.add('play');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('play');
    }, 3950);
  }

  hideAreaBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.els['area-banner'].classList.add('hidden');
    this.els['area-banner'].classList.remove('play');
  }

  flashSaved(): void {
    const el = this.els['autosave'];
    el.classList.add('show');
    window.clearTimeout(this.savedTimer);
    this.savedTimer = window.setTimeout(() => el.classList.remove('show'), 1700);
  }

  pulseHurt(): void {
    const el = this.els['fx-hurt'];
    el.style.transition = 'none';
    el.style.opacity = '0.95';
    window.clearTimeout(this.hurtTimer);
    this.hurtTimer = window.setTimeout(() => {
      el.style.transition = 'opacity 0.38s ease-out';
      el.style.opacity = '0';
    }, 65);
  }

  setChroma(on: boolean): void {
    this.els['fx-chroma'].classList.toggle('active', on);
    const canvas = document.getElementById('game');
    canvas?.classList.toggle('chroma', on);
  }

  flashPhase(phase: number): void {
    const el = this.els['fx-phase'];
    const colors = ['#b9fbff', '#b6ffd9', '#ff9ee6'];
    const c = colors[clamp(phase - 1, 0, 2)];
    el.style.background = `radial-gradient(circle at 50% 44%, #ffffff 0%, ${c} 28%, rgba(255, 110, 231, 0.55) 55%, transparent 82%)`;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = 'phaseFlash 0.9s ease-out';
  }

  setSoundState(muted: boolean): void {
    this.els['btn-sound'].innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
    this.els['btn-sound'].title = muted ? 'Unmute (M)' : 'Toggle sound (M)';
  }

  showDeath(show: boolean, sub?: string): void {
    if (sub) setText(document.getElementById('death-sub'), sub);
    this.deathEl.classList.toggle('show', show);
    if (show) this.deathEl.style.pointerEvents = 'auto';
    else this.deathEl.style.pointerEvents = 'none';
  }

  fadeThrough(action: () => void, holdMs = 380, leadMs = 140): void {
    if (this.fading) return;
    this.fading = true;
    this.fadeEl.classList.add('active');
    window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      action();
      this.fadeTimer = window.setTimeout(() => {
        this.fadeEl.classList.remove('active');
        this.fading = false;
      }, leadMs);
    }, holdMs);
  }

  get isFading(): boolean { return this.fading; }

  // ---------- Overlays ----------

  openPause(note = 'The wilds wait. Your progress auto-saves at key moments.'): void {
    this.pauseEl.innerHTML = `
      <div class="overlay-panel small-panel">
        <div class="modal-head">
          <div>
            <div class="modal-kicker">Journey Paused</div>
            <h2 class="modal-title">Take a Breath</h2>
            <div class="modal-sub">${note}</div>
          </div>
          <button class="modal-close" type="button" data-action="resume" aria-label="Resume">${ICONS.close}</button>
        </div>
        <div class="pause-body">
          <button class="btn btn-primary" type="button" data-action="resume">Resume Journey</button>
          ${this.soundSettingsHTML()}
          <button class="btn" type="button" data-action="save">Save Progress</button>
          <button class="btn" type="button" data-action="help">How to Play</button>
          <button class="btn" type="button" data-action="title">Return to Title</button>
          <button class="btn btn-danger" type="button" data-action="reset">Reset Journey</button>
          <div class="pause-note">${ICONS.crest ? '' : ''}Aetherfall prototype · Verdant Expanse<br/>World seed ${this.game.state.seed}</div>
        </div>
      </div>`;
    this.pauseEl.classList.remove('hidden');
    this.pauseEl.querySelector<HTMLElement>('[data-action="resume"]')?.focus({ preventScroll: true });
  }

  private soundSettingsHTML(): string {
    const a = this.game.audio;
    const music = Math.round(a.settings.music * 100);
    const sfx = Math.round(a.settings.sfx * 100);
    const row = (kind: 'music' | 'sfx', label: string, value: number): string => `
      <label class="sound-row">
        <span class="sound-name">${label}</span>
        <input type="range" min="0" max="100" step="1" value="${value}" data-sound="${kind}" aria-label="${label} volume" />
        <b class="sound-val">${value}%</b>
      </label>`;
    return `
        <div class="sound-box">
          <div class="sound-head">
            <span class="sound-title">Sound</span>
            <button class="btn btn-ghost btn-small" type="button" data-action="toggle-sound">${a.muted ? ICONS.soundOff : ICONS.soundOn} ${a.muted ? 'Muted' : 'On'}</button>
          </div>
          ${row('music', 'Music', music)}
          ${row('sfx', 'Effects', sfx)}
        </div>`;
  }

  /** Re-draw the pause panel so the sound button matches the muted state. */
  refreshPauseSound(): void {
    if (this.pauseEl.classList.contains('hidden')) return;
    const box = this.pauseEl.querySelector('.sound-box');
    if (box) box.outerHTML = this.soundSettingsHTML();
  }

  closePause(): void {
    this.pauseEl.classList.add('hidden');
    this.pauseEl.innerHTML = '';
  }

  openHelp(): void {
    this.helpEl.innerHTML = HELP_HTML;
    this.helpEl.classList.remove('hidden');
  }

  closeHelp(): void {
    this.helpEl.classList.add('hidden');
    this.helpEl.innerHTML = '';
  }

  openWorkshop(tab: WorkshopTab, item: RefineTarget = 'sword', fromTable = false, fromAngler = false): void {
    this.view = { tab, item, result: null, fromTable, fromAngler };
    this.workshopScrollKey = '';
    this.renderWorkshop();
    this.workshopEl.classList.remove('hidden');
  }

  // ---------- Fishing hint and reel minigame overlay ----------

  setFishingHint(text: string | null): void {
    const el = this.els['fishing-hint'];
    if (!el) return;
    if (!text) {
      if (!el.classList.contains('hidden')) el.classList.add('hidden');
      return;
    }
    if (el.textContent !== text) el.textContent = text;
    el.classList.remove('hidden');
  }

  openFishingMini(rodName: string, rarityLabel = '', rarityColor = '#cfe9e6'): void {
    const el = this.els['fishing'];
    if (!el) return;
    el.innerHTML = `
      <div class="fishing-panel">
        <div class="fishing-kicker">FISH ON THE LINE</div>
        <div class="fishing-panel-title">Reel it in!</div>
        <div class="fishing-panel-sub">${rodName}${rarityLabel ? ` · <span class="fish-rarity" style="color:${rarityColor}">${rarityLabel} bite</span>` : ''}</div>
        <div class="fishing-game">
          <div class="fish-track">
            <div class="fish-zone"></div>
            <div class="fish-marker" style="--rarity:${rarityColor}">${ICONS.fish}</div>
          </div>
          <div class="fish-progress"><div class="fish-progress-fill"></div></div>
        </div>
        <div class="fish-status">Keep the fish in the gold zone</div>
        <div class="fishing-instruction">Hold <span class="key">LMB</span> or <span class="key">Space</span> to lift the zone.<br>Fill the bar to land the fish. <span class="key">Esc</span> lets it go.</div>
      </div>`;
    this.fishZoneEl = el.querySelector<HTMLElement>('.fish-zone');
    this.fishMarkerEl = el.querySelector<HTMLElement>('.fish-marker');
    this.fishFillEl = el.querySelector<HTMLElement>('.fish-progress-fill');
    this.fishTrackEl = el.querySelector<HTMLElement>('.fish-track');
    this.fishStatusEl = el.querySelector<HTMLElement>('.fish-status');
    this.fishPanelEl = el.querySelector<HTMLElement>('.fishing-panel');
    el.classList.remove('hidden');
  }

  updateFishingMini(fishPos: number, zoneBottom: number, zoneSize: number, progress: number, inZone: boolean, status = '', tired = false): void {
    if (this.fishZoneEl) {
      this.fishZoneEl.style.bottom = `${(zoneBottom * 100).toFixed(2)}%`;
      this.fishZoneEl.style.height = `${(zoneSize * 100).toFixed(2)}%`;
      this.fishZoneEl.classList.toggle('on', inZone);
    }
    if (this.fishMarkerEl) {
      this.fishMarkerEl.style.bottom = `${(fishPos * 100).toFixed(2)}%`;
      this.fishMarkerEl.classList.toggle('on', inZone);
    }
    if (this.fishFillEl) {
      this.fishFillEl.style.height = `${(clamp(progress, 0, 1) * 100).toFixed(1)}%`;
      this.fishFillEl.classList.toggle('drain', !inZone);
    }
    if (this.fishTrackEl) this.fishTrackEl.classList.toggle('off', !inZone);
    if (this.fishPanelEl) this.fishPanelEl.classList.toggle('tired', tired);
    if (this.fishStatusEl && status && this.fishStatusEl.textContent !== status) this.fishStatusEl.textContent = status;
  }

  // A short full-screen flash when a fish is landed, in the fish's rarity colour.
  flashFishingCatch(color: string): void {
    const el = document.createElement('div');
    el.className = 'fishing-flash';
    el.style.setProperty('--flash', color);
    document.body.appendChild(el);
    window.setTimeout(() => { el.remove(); }, 640);
  }

  closeFishingMini(): void {
    const el = this.els['fishing'];
    this.fishZoneEl = null;
    this.fishMarkerEl = null;
    this.fishFillEl = null;
    this.fishTrackEl = null;
    this.fishStatusEl = null;
    this.fishPanelEl = null;
    if (!el) return;
    el.classList.add('hidden');
    el.innerHTML = '';
  }

  closeWorkshop(): void {
    this.workshopEl.classList.add('hidden');
    this.workshopEl.innerHTML = '';
    this.workshopScrollKey = '';
    this.view.result = null;
  }

  private renderWorkshop(): void {
    // Keep the player's scroll position across actions on the same tab and item.
    const oldBody = this.workshopEl.querySelector('.workshop-body');
    const prevTop = oldBody ? oldBody.scrollTop : 0;
    const key = `${this.view.tab}|${this.view.item}`;
    this.workshopEl.innerHTML = renderWorkshopHTML(this.game, this.view);
    const body = this.workshopEl.querySelector('.workshop-body');
    if (body) body.scrollTop = key === this.workshopScrollKey ? prevTop : 0;
    this.workshopScrollKey = key;
    // A relic result shows at the top of the relic box; if the Forge button was further down the
    // list, bring the banner into view so the text is not missed.
    if (this.view.relicResult) {
      this.workshopEl.querySelector<HTMLElement>('.relic-box .result-banner')?.scrollIntoView({ block: 'nearest' });
    }
    // Table results (weapon or pickaxe forging) show at the top of the table; bring them into view
    // when the clicked Forge button sits lower down the page.
    if (this.view.tab === 'table' && this.view.result) {
      this.workshopEl.querySelector<HTMLElement>('.table-wrap > .result-banner')?.scrollIntoView({ block: 'nearest' });
    }
  }

  private onWorkshopAction(action: string, data: DOMStringMap): void {
    const g = this.game;
    // A relic result shows in the relic box; any other action clears it.
    if (action !== 'forge-relic') this.view.relicResult = null;
    switch (action) {
      case 'close-workshop':
        g.closeWorkshop();
        break;
      case 'tab': {
        const tab = data.tab as WorkshopTab;
        if (tab !== this.view.tab) {
          this.view.tab = tab;
          this.view.result = null;
          g.audio.sfx('click');
          this.renderWorkshop();
        }
        break;
      }
      case 'pick-item': {
        const raw = data.item ?? '';
        const item: RefineTarget = isPickaxeId(raw) || isWeaponId(raw) ? raw : 'sword';
        if (item !== this.view.item) {
          this.view.item = item;
          this.view.result = null;
          g.audio.sfx('click');
          this.renderWorkshop();
        }
        break;
      }
      case 'refine': {
        const res = g.refineItem(this.view.item);
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'buy-stone': {
        const res = g.buyStone();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'orb': {
        const res = g.applyOrb(data.orb as 'transmutation' | 'augmentation' | 'scouring' | 'exalted' | 'corrupted');
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'buy-corrupted': {
        const res = g.buyCorruptedOrb();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-awakening': {
        const res = g.craftAwakening();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-engine-sigil': {
        const res = g.craftEngineSigil();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-planks': {
        const res = g.craftPlanks();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-campfire': {
        const res = g.craftCampfire();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-ropes': {
        const res = g.craftRopes();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-seeds': {
        const res = g.craftSeeds(data.seed === 'embercap' ? 'embercap' : 'glowherb');
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'forge-relic': {
        const res = g.forgeRelic(data.relic as RelicId);
        this.view.result = null;
        this.view.relicResult = res ?? null;
        this.renderWorkshop();
        break;
      }
      case 'cook': {
        const res = g.cookRecipe(data.recipe as ConsumableKey);
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'home-craft': {
        const res = g.craftHome(data.recipe as HomeRecipeId);
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'angler-claim': {
        const res = g.claimFishingQuest();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'angler-craft-rod': {
        const res = g.craftRod(data.rod ?? '');
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'angler-sell': {
        const res = g.sellFish();
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'angler-bait': {
        const res = g.setFishingBait(data.bait ?? 'none');
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-weapon': {
        const res = g.craftWeapon(data.weapon as WeaponId);
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'craft-pickaxe': {
        const res = g.craftPickaxe(data.pickaxe as PickaxeId);
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
      case 'skill-class': {
        this.view.skillClass = data.class as WeaponClass;
        this.view.result = null;
        g.audio.sfx('click');
        this.renderWorkshop();
        break;
      }
      case 'soul-source': {
        const cls = data.class as WeaponClass;
        this.view.soulSource = cls;
        if ((this.view.soulTarget ?? (cls === 'ranged' ? 'magic' : 'ranged')) === cls) this.view.soulTarget = cls === 'ranged' ? 'magic' : 'ranged';
        this.view.result = null;
        g.audio.sfx('click');
        this.renderWorkshop();
        break;
      }
      case 'soul-target': {
        const cls = data.class as WeaponClass;
        this.view.soulTarget = cls;
        if ((this.view.soulSource ?? 'melee') === cls) this.view.soulSource = cls === 'melee' ? 'ranged' : 'melee';
        this.view.result = null;
        g.audio.sfx('click');
        this.renderWorkshop();
        break;
      }
      case 'soul-amount': {
        this.view.soulLevels = data.levels === 'max' ? 0 : Math.max(1, Number(data.levels) || 1);
        this.view.result = null;
        g.audio.sfx('click');
        this.renderWorkshop();
        break;
      }
      case 'soul-transfer': {
        const res = g.transferSouls(this.view.soulSource ?? 'melee', this.view.soulTarget ?? 'ranged', this.view.soulLevels ?? 1);
        if (res) this.view.result = res;
        // After a transfer, keep the level picker on a valid option ("1 level" when the old pick no longer exists).
        const pick = this.view.soulLevels ?? 1;
        const max = Math.max(0, g.getClassMastery(this.view.soulSource ?? 'melee').level - 1);
        if (pick > 0 && pick > max) this.view.soulLevels = 1;
        this.renderWorkshop();
        break;
      }
      case 'allocate-skill': {
        const res = g.allocateSkill(data.class as WeaponClass, data.node ?? '');
        if (res) this.view.result = res;
        this.renderWorkshop();
        break;
      }
    }
  }

  // ---------- Inventory & chest overlay ----------

  openStorage(view: StorageView): void {
    this.storageView = { ...view };
    this.storageEl.classList.remove('hidden');
    this.renderStorage();
    this.cursorX = window.innerWidth / 2;
    this.cursorY = window.innerHeight / 2;
    this.positionCursor();
  }

  closeStorage(): void {
    this.storageEl.classList.add('hidden');
    this.storageEl.innerHTML = '';
    this.storageView = { kind: 'bag', key: -1, note: '', tone: '' };
  }

  private renderStorage(keepScroll = false): void {
    const oldBody = this.storageEl.querySelector('.storage-body');
    const prevTop = keepScroll && oldBody ? oldBody.scrollTop : 0;
    const prevPack = keepScroll ? this.storageEl.querySelector<HTMLElement>('.pack-grid')?.scrollTop ?? 0 : 0;
    const prevChest = keepScroll ? this.storageEl.querySelector<HTMLElement>('.chest-grid')?.scrollTop ?? 0 : 0;
    this.storageEl.innerHTML = renderStorageHTML(this.game, this.storageView);
    if (keepScroll) {
      const body = this.storageEl.querySelector('.storage-body');
      if (body) body.scrollTop = prevTop;
      const pack = this.storageEl.querySelector<HTMLElement>('.pack-grid');
      if (pack) pack.scrollTop = prevPack;
      const chest = this.storageEl.querySelector<HTMLElement>('.chest-grid');
      if (chest) chest.scrollTop = prevChest;
      // Re-renders after a click must not replay the panel entrance animation.
      const panel = this.storageEl.querySelector<HTMLElement>('.overlay-panel');
      if (panel) panel.style.animation = 'none';
    }
    this.positionCursor();
  }

  private positionCursor(): void {
    const el = this.storageEl.querySelector<HTMLElement>('#inv-cursor');
    if (!el) return;
    const cur = this.game.cursor;
    if (!cur || cur.count <= 0) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.innerHTML = cursorHTML(this.game.state, cur);
    el.classList.remove('hidden');
    el.style.left = `${this.cursorX}px`;
    el.style.top = `${this.cursorY}px`;
  }

  private resetStorageDetail(): void {
    const detailEl = this.storageEl.querySelector<HTMLElement>('#inv-detail');
    if (!detailEl) return;
    detailEl.textContent = 'Hover a slot to see item details. Click to pick up a stack; click again to place it.';
  }

  private onStorageMouseMove(e: MouseEvent): void {
    this.cursorX = e.clientX;
    this.cursorY = e.clientY;
    this.positionCursor();
    const slotEl = (e.target as Element).closest('[data-slot-kind]') as HTMLElement | null;
    if (!slotEl) {
      this.resetStorageDetail();
      return;
    }
    const detailEl = this.storageEl.querySelector<HTMLElement>('#inv-detail');
    if (!detailEl) return;
    const kind = slotEl.dataset.slotKind as SlotKind;
    const index = Number(slotEl.dataset.slotIndex);
    if (Number.isNaN(index)) return;
    const stack = this.game.slotAt(kind, index);
    detailEl.innerHTML = detailHTML(this.game.state, kind, index, stack, false);
  }

  private onStorageSlot(kind: SlotKind, index: number, shift: boolean, right: boolean): void {
    if (Number.isNaN(index)) return;
    const note = this.game.invSlotClick(kind, index, { shift, right });
    this.storageView = { ...this.storageView, note: note.text, tone: note.tone };
    this.renderStorage(true);
  }

  private onStorageAction(btn: HTMLElement): void {
    const g = this.game;
    const action = btn.dataset.action ?? '';
    if (action === 'close-storage') {
      g.closeStorage();
      return;
    }
    let note: StorageNote | null = null;
    if (action === 'sort-pack') note = g.sortPack();
    else if (action === 'sort-chest') note = g.sortChest();
    else if (action === 'deposit-all') note = g.storageDepositAll();
    else if (action === 'take-all') note = g.storageTakeAll();
    if (!note) return;
    this.storageView = { ...this.storageView, note: note.text, tone: note.tone };
    this.renderStorage(true);
  }

  showVictory(data: VictoryData): void {
    const king = data.boss === 'king';
    const engine = data.boss === 'engine';
    const btnLabel = engine
      ? 'Continue Journey'
      : king
        ? (data.glassPending ? 'Witness the Glassification' : 'Continue Journey')
        : (data.bloomPending ? 'Witness the Bloom' : 'Continue Journey');
    const loot = (engine
      ? [
        ['core', 'The World Engine', 'The seal in the Core is broken'],
        ['stone', 'Refinement Stones ×5', 'Fuel for the final refinements'],
        ['mastery', '+1,200 Melee XP', "The Engine's Epiphany"],
        ['gold', '+1,500 Gold', 'Tribute of the Core'],
      ]
      : king
      ? [
        ['crest', 'The Glassification', 'Scorched Sands turns to living glass'],
        ['prism', 'Prismatic Shards ×∞', 'New crystal nodes rise across the glass dunes'],
        ['stone', 'Refinement Stones ×4', 'Fuel for the final refinements'],
        ['mastery', '+800 Melee XP', 'The Sun King\'s Epiphany'],
        ['gold', '+1,000 Gold', 'Tribute of the Sunken Court'],
      ]
      : [
        ['core', "Warden's Core", 'Trophy of the Verdant Expanse'],
        ['thruster', 'Overgrown Thrusters', 'Double jump in mid-air'],
        ['stone', 'Refinement Stones ×3', 'Fuel for the final refinements'],
        ['mastery', '+500 Melee XP', 'The Warden\'s Epiphany'],
        ['crest', data.bloomPending ? 'The Bloom' : 'The Bloom (Active)', 'The world changes with you'],
      ]).map(([icon, name, desc]) =>
      `<div class="loot-card">${ICONS[icon]}<div class="loot-name">${name}</div><div class="loot-desc">${desc}</div></div>`).join('');
    this.victoryEl.innerHTML = `
      <div class="overlay-panel victory-panel">
        <div class="victory-body">
          <div class="victory-kicker">Victory · ${engine ? 'The Core' : king ? 'Scorched Sands' : 'Verdant Expanse'}</div>
          <h2 class="victory-title">${engine ? 'THE WORLD ENGINE FALLS' : king ? 'DESERT KING FELLED' : 'WARDEN FELLED'}</h2>
          <p class="victory-quote">${engine
            ? 'The World Engine grinds to a halt, and the seal it kept shatters. The sky above Aetherfall cracks &mdash; and something on the other side looks back.'
            : king
              ? 'The Desert King shatters into a thousand sunlit shards. Where his crown fell, the dunes begin to shine &mdash; and the glass begins to sing.'
              : 'The Overgrown Warden collapses into luminous petals. Its core still hums in your hands &mdash; and beneath the roots, something older begins to bloom.'}</p>
          <div class="loot-grid">${loot}</div>
          <div class="victory-stats">
            <div><b>${data.timeText}</b>Time in the Wilds</div>
            <div><b>${data.kills}</b>Creatures Felled</div>
            <div><b>Lv ${data.masteryLevel}</b>Melee Mastery</div>
            <div><b>+${data.swordLevel}</b>Astral Greatsword</div>
            <div><b>${data.deaths}</b>Deaths</div>
          </div>
          <button class="btn btn-primary btn-lg" type="button" data-action="victory-continue">${btnLabel}</button>
        </div>
      </div>`;
    this.victoryEl.classList.remove('hidden');
    this.victoryEl.querySelector<HTMLElement>('[data-action="victory-continue"]')?.focus({ preventScroll: true });
  }

  closeVictory(): void {
    this.victoryEl.classList.add('hidden');
    this.victoryEl.innerHTML = '';
  }

  // Helpers used by Game for title metadata
  buildTitleMeta(hasSave: boolean, info: { label: string; bloom: boolean } | null): string {
    if (!hasSave || !info) return '';
    return `<b>Saved journey:</b> ${info.label}${info.bloom ? ' · <b style="color:#ff9be0">The Bloom</b>' : ''}`;
  }

  damageChipPulse(): void {
    // Reserved for future resource pulse feedback.
  }
}
