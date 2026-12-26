// Terraria-style inventory & storage chest overlay.
// The hotbar (10 slots) and pack (up to 50 slots) are real item slots. Clicks are handled by the Game
// (cursor-held stacks, right-click one, Shift-click quick transfer); this module only renders the view.
import type { Game } from '../game';
import type { InvKey, InvStack, SaveData } from '../core/types';
import { formatNumber, HOTBAR_SIZE, hotbarKeyLabel, Tile, WORLD_W } from '../core/types';
import { computePickaxeStats, computeSwordStats, ORB_INFO, ORB_WALLET } from '../systems/items';
import { WEAPON_DEFS, WEAPON_ICONS, isWeaponId, weaponClassOf } from '../systems/weapons';
import {
  CHEST_SLOTS, STACK_MAX, TOOL_DEFS, bagCapacity, chestUsed, findChest, invKeyDef, isPickaxeKey, isToolKey, stackMaxFor,
} from '../systems/storage';
import { PACK_MAX, inventoryUsed, packOverflow, packUsed } from '../systems/inventory';
import { ACCESSORY_SLOTS, RELICS, equippedRelics } from '../systems/relics';
import { ICONS } from './icons';

export interface StorageNote { text: string; tone: 'ok' | 'fail' | 'info' | ''; }
export interface StorageView {
  kind: 'bag' | 'chest';
  key: number;
  note: string;
  tone: StorageNote['tone'];
}

export interface SlotMeta {
  key: InvKey;
  icon: string;
  name: string;
  desc: string;
  count: string;
  max: number;
  badge: string;
  awake: boolean;
  title: string;
}

// Shared by the HUD hotbar, the inventory hotbar row and the pack grid.
export function slotMeta(state: SaveData, stack: InvStack): SlotMeta {
  const key = stack.key;
  const def = invKeyDef(key);
  const meta: SlotMeta = {
    key,
    icon: ICONS[def.icon] ?? ICONS.orb,
    name: def.name,
    desc: def.desc,
    count: isToolKey(key) ? '' : `${stack.count}`,
    max: stackMaxFor(key),
    badge: '',
    awake: false,
    title: '',
  };
  if (isPickaxeKey(key)) {
    const pick = state.pickaxes[key];
    const st = computePickaxeStats(pick, equippedRelics(state.accessories));
    meta.name = pick.name;
    meta.desc = TOOL_DEFS[key].desc;
    meta.badge = `+${pick.upgradeLevel}`;
    meta.awake = st.isAwakened;
    meta.title = `${meta.name} +${pick.upgradeLevel}${st.isAwakened ? ' · Awakened' : ''}`;
  } else if (isWeaponId(key)) {
    // Effective stats of this weapon with its class mastery (fallback to the melee mirror).
    const weapon = state.weapons?.[key] ?? state.sword;
    const mastery = state.classMastery?.[weaponClassOf(weapon.id)]
      ?? { xp: state.mastery.xp, level: state.mastery.level, ranks: {} };
    const st = computeSwordStats(weapon, mastery, equippedRelics(state.accessories));
    const wdef = WEAPON_DEFS[key];
    meta.name = weapon.name;
    meta.icon = ICONS[WEAPON_ICONS[key]] ?? ICONS.sword;
    meta.desc = wdef ? `${wdef.mechanic} ${wdef.description}` : TOOL_DEFS[key].desc;
    meta.badge = `+${weapon.upgradeLevel}`;
    meta.awake = st.isAwakened;
    meta.title = `${meta.name} +${weapon.upgradeLevel}${st.isAwakened ? ' · Awakened' : ''}`;
  } else {
    meta.title = `${def.name} ×${stack.count} — ${def.desc}`;
  }
  return meta;
}

function orbIcon(orb: string): string {
  if (orb === 'soulPrism') return ICONS.soul;
  return ICONS[`orb${orb.charAt(0).toUpperCase() + orb.slice(1)}`] ?? ICONS.orb;
}

function walletHTML(game: Game): string {
  const state = game.state;
  const chips = [
    `<span class="wallet-chip" title="Gold">${ICONS.gold}<b>${formatNumber(state.resources.gold)}</b><small>Gold</small></span>`,
    `<span class="wallet-chip" title="Refinement Stones">${ICONS.stone}<b>${state.resources.stones}</b><small>Stones</small></span>`,
    // The Corrupted Orb chip appears after The Shattering or once the player holds one.
    ...ORB_WALLET.filter((orb) => orb !== 'corrupted' || state.flags.shattering || state.orbs[orb] > 0).map((orb) =>
      `<span class="wallet-chip" title="${ORB_INFO[orb].name} — ${ORB_INFO[orb].effect}">${orbIcon(orb)}<b>${state.orbs[orb]}</b><small>${ORB_INFO[orb].short}</small></span>`),
  ];
  return `<div class="wallet-row">${chips.join('')}<span class="wallet-note">Gold, stones and orbs live in your wallet and never use inventory slots.</span></div>`;
}

function noteHTML(view: StorageView): string {
  if (!view.note) return '';
  const cls = view.tone === 'ok' ? 'success' : view.tone === 'fail' ? 'fail' : 'info';
  return `<div class="result-banner ${cls} show storage-note" role="status">${view.note}</div>`;
}

function slotButtonHTML(state: SaveData, stack: InvStack | null, kind: 'hotbar' | 'pack' | 'chest' | 'accessory', index: number, opts: { keyLabel?: string; selected?: boolean; over?: boolean; label?: string } = {}): string {
  const keyText = opts.keyLabel ? `<span class="slot-key">${opts.keyLabel}</span>` : '';
  if (!stack) {
    const label = opts.label ?? 'Empty slot';
    return `<button class="inv-slot empty" type="button" data-slot-kind="${kind}" data-slot-index="${index}" title="${label}" aria-label="${label}">${keyText}</button>`;
  }
  const meta = slotMeta(state, stack);
  const cls = ['inv-slot', 'filled'];
  if (opts.selected) cls.push('selected');
  if (opts.over) cls.push('over');
  const badge = meta.badge ? `<span class="inv-badge ${meta.awake ? 'awake' : ''}">${meta.awake ? '✦' : ''}${meta.badge}</span>` : '';
  const count = meta.count ? `<span class="inv-count">${meta.count}</span>` : '';
  return `<button class="${cls.join(' ')}" type="button" data-slot-kind="${kind}" data-slot-index="${index}" title="${meta.title}" aria-label="${meta.title}">${keyText}${meta.icon}${badge}${count}</button>`;
}

function hotbarRowHTML(game: Game): string {
  const state = game.state;
  const cells: string[] = [];
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    const keyLabel = hotbarKeyLabel(i);
    cells.push(slotButtonHTML(state, state.hotbar[i] ?? null, 'hotbar', i, {
      keyLabel,
      selected: i === state.selectedSlot,
      label: `Hotbar slot ${keyLabel} — empty`,
    }));
  }
  return `<div class="inv-grid hotbar-grid">${cells.join('')}</div>`;
}

function packGridHTML(game: Game): string {
  const state = game.state;
  const cap = bagCapacity(state.bag);
  const cells: string[] = [];
  for (let i = 0; i < PACK_MAX; i++) {
    const stack = state.pack[i] ?? null;
    if (i >= cap && !stack) {
      cells.push(`<span class="inv-slot locked" title="Locked pack slot ${i + 1} — craft a Leather Satchel (+10) and an Aether-Weave Backpack (+20) at the Forge → Provisions."></span>`);
      continue;
    }
    cells.push(slotButtonHTML(state, stack, 'pack', i, {
      over: i >= cap,
      label: `Empty pack slot ${i + 1}`,
    }));
  }
  return `<div class="inv-grid pack-grid">${cells.join('')}</div>`;
}

// World treasure chests open in this same overlay; they can be picked up once empty.
function isTreasureChest(game: Game, key: number): boolean {
  if (key < 0) return false;
  const col = key % WORLD_W;
  const row = Math.floor(key / WORLD_W);
  return game.world.getTile(col, row) === Tile.Treasure;
}

function chestHint(treasure: boolean, count: number): string {
  if (!treasure) {
    return `Click a stack to pick it up, then click a slot to place, swap or merge it. <b>Right-click</b> picks up half a stack or places one item. <b>Shift-click</b> quick-moves a whole stack between this chest and your inventory. Chests hold ${CHEST_SLOTS} slots and keep their contents when you close them. Press <span class="key">Esc</span> or <span class="key">E</span> to close the chest; any stack on the cursor returns safely first.`;
  }
  if (count === 0) {
    return `This treasure chest is empty. Close it and break it with your pickaxe to take it as a Storage Chest you can place anywhere. Press <span class="key">Esc</span> or <span class="key">E</span> to close.`;
  }
  return `Take the items out of this treasure chest: click a stack to pick it up, then click a slot in your pack or hotbar to place it. <b>Right-click</b> picks up half a stack, and <b>Shift-click</b> quick-moves a whole stack to your inventory. When the chest is empty, break it with your pickaxe to take it as a Storage Chest.`;
}

function chestGridHTML(game: Game, slots: (InvStack | null)[]): string {
  const state = game.state;
  const cells: string[] = [];
  for (let i = 0; i < CHEST_SLOTS; i++) {
    cells.push(slotButtonHTML(state, slots[i] ?? null, 'chest', i, { label: `Empty chest slot ${i + 1}` }));
  }
  return `<div class="inv-grid chest-grid">${cells.join('')}</div>`;
}

// Small side sector: worn accessory slots plus the built-in mobility gear. Only relic items fit
// in the slots, and a relic is active only while it sits in a slot. Hermes Boots and the Overgrown
// Thrusters are permanent gear, so they are listed below the slots.
function gearPanel(state: SaveData): string {
  const worn = equippedRelics(state.accessories);
  const cells: string[] = [];
  for (let i = 0; i < ACCESSORY_SLOTS; i++) {
    cells.push(slotButtonHTML(state, state.accessories[i] ?? null, 'accessory', i, {
      label: `Accessory slot ${i + 1} — empty · put a relic here`,
    }));
  }
  const thrusters = state.hasThrusters
    ? `<div class="gear-mini" title="Overgrown Thrusters — press Space in mid-air to double jump.">${ICONS.thruster}<div><b>Overgrown Thrusters</b><span class="gear-desc">Space in mid-air: double jump.</span></div><span class="tag">Worn</span></div>`
    : `<div class="gear-mini locked" title="Overgrown Thrusters — Warden reward. Adds a second jump in mid-air.">${ICONS.thruster}<div><b>Overgrown Thrusters</b><span class="gear-desc">Warden reward: double jump.</span></div><span class="tag locked">Locked</span></div>`;
  return `
      <aside class="storage-col gear-col" aria-label="Armor and accessories">
        <div class="storage-col-head">
          <span>${ICONS.crest} Armor &amp; Accessories <small class="head-sub">${worn.length} / ${ACCESSORY_SLOTS} worn</small></span>
        </div>
        <div class="gear-slots">${cells.join('')}</div>
        <div class="gear-mini-list">
          <div class="gear-mini" title="Hermes Boots — Shift to dash with 0.24s of invulnerability.">${ICONS.boots}<div><b>Hermes Boots</b><span class="gear-desc">Shift: dash through danger.</span></div><span class="tag">Worn</span></div>
          ${thrusters}
        </div>
        <div class="gear-note">Click a relic in your pack, then click an empty slot to wear it. Shift-click a relic to wear it fast. Only worn relics give their bonus. Forge more relics at the Forge → Crafting. Armor is not in the game yet.</div>
      </aside>`;
}

function upgradeText(state: SaveData): string {
  if (!state.bag.satchel) {
    return `<b>Next upgrade: Leather Satchel</b> — +10 pack slots (20 → 30). Craft it at the Crafting Table in the sanctuary: 15 Wood, 4 Glowherb, 80 gold.`;
  }
  if (!state.bag.backpack) {
    return `<b>Next upgrade: Aether-Weave Backpack</b> — +20 pack slots (30 → 50). Craft it in the Forge → Provisions: 6 Astral Ore, 8 Aether Dust, 250 gold.`;
  }
  return '<b>Pack fully upgraded.</b> All 50 pack slots are unlocked, with 10 hotbar slots on top.';
}

function inventoryPanel(game: Game): string {
  const state = game.state;
  const cap = bagCapacity(state.bag);
  const used = packUsed(state.pack, cap);
  const overflow = packOverflow(state.pack, cap);
  const over = overflow > 0;
  const pct = Math.min(100, (used / Math.max(1, cap)) * 100);
  return `
      <div class="pack-summary">
        <div class="pack-meter">
          <div class="pack-meter-head"><span>Pack slots</span><b class="${over ? 'over' : ''}">${used} / ${cap}${overflow > 0 ? ` · +${overflow} over capacity` : ''}</b></div>
          <div class="pack-meter-bar ${over ? 'over' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>
        ${walletHTML(game)}
      </div>
      <div class="inv-layout">
        <div class="inv-main">
          <section class="storage-col inventory-col">
            <div class="storage-col-head">
              <span>${ICONS.satchel} Hotbar <small class="head-sub">10 slots · keys 1–9, 0</small></span>
              <button class="btn btn-ghost btn-small" type="button" data-action="sort-pack" title="Sorts the pack only; the hotbar stays as you arranged it">Sort Pack</button>
            </div>
            ${hotbarRowHTML(game)}
            <div class="storage-col-head pack-head"><span>Pack <small class="head-sub">${used} / ${cap} used${overflow > 0 ? ` · ${overflow} over capacity` : ''}</small></span><small>Click to carry · right-click half / one · Shift-click to chest</small></div>
            ${packGridHTML(game)}
          </section>
          <div class="pack-upgrade">${upgradeText(state)}</div>
        </div>
        ${gearPanel(state)}
      </div>
      <div class="storage-hint">Each slot holds a stack of up to ${STACK_MAX} items; tools stack to 1. Pickups join the pack from the bottom-right, then use empty hotbar slots. <b>Left-click</b> picks up, places, swaps or merges a stack. <b>Right-click</b> takes half, or places one item. With a chest open, <b>Shift-click</b> quick-moves a stack. <b>Sort Pack</b> merges and sorts the pack; your hotbar stays untouched. Press <span class="key">I</span>, <span class="key">Tab</span> or <span class="key">Esc</span> to close.</div>`;
}

function chestPanel(game: Game): string {
  const state = game.state;
  const chest = findChest(state.chests, game.openChestKey);
  if (!chest) return '<div class="result-banner fail show">This chest is no longer here.</div>';
  const treasure = isTreasureChest(game, chest.key);
  const chestName = treasure ? 'Treasure Chest' : 'Storage Chest';
  const chestCount = chestUsed(chest.slots);
  const cap = bagCapacity(state.bag);
  const used = packUsed(state.pack, cap);
  const overflow = packOverflow(state.pack, cap);
  const carried = inventoryUsed(state.hotbar, state.pack, cap);
  const over = overflow > 0;
  return `
      <div class="chest-layout">
        <section class="storage-col chest-panel">
          <div class="storage-col-head">
            <span>${ICONS.chest} ${chestName} <small class="head-sub">${chestCount} / ${CHEST_SLOTS} slots</small></span>
            <div class="storage-actions inline">
              <button class="btn btn-ghost btn-small" type="button" data-action="sort-chest">Sort Chest</button>
              <button class="btn btn-ghost btn-small" type="button" data-action="deposit-all" title="Move every carried stack into this chest" ${carried > 0 ? '' : 'disabled'}>Deposit All</button>
              <button class="btn btn-ghost btn-small" type="button" data-action="take-all" title="Move chest items into your inventory; tools return to the hotbar" ${chestCount > 0 ? '' : 'disabled'}>Take All</button>
            </div>
          </div>
          ${chestGridHTML(game, chest.slots)}
        </section>
        <section class="storage-col inventory-col">
          <div class="storage-col-head">
            <span>${ICONS.satchel} Inventory <small class="head-sub">Hotbar 10 · Pack ${used} / ${cap}${overflow > 0 ? ` · +${overflow} over capacity` : ''}</small></span>
            <button class="btn btn-ghost btn-small" type="button" data-action="sort-pack" title="Sorts the pack only; the hotbar stays as you arranged it">Sort Pack</button>
          </div>
          ${hotbarRowHTML(game)}
          <div class="storage-col-head pack-head"><span>Pack</span><small>Shift-click a stack to move it between chest and inventory</small></div>
          ${packGridHTML(game)}
        </section>
      </div>
      ${walletHTML(game)}
      <div class="storage-hint">${chestHint(treasure, chestCount)}</div>`;
}

export function renderStorageHTML(game: Game, view: StorageView): string {
  const isChest = view.kind === 'chest';
  const treasure = isChest && isTreasureChest(game, view.key);
  const kicker = isChest ? (treasure ? 'World Treasure · Inventory' : 'Base Storage · Inventory') : 'Inventory & Wallet';
  const title = isChest ? (treasure ? 'Treasure Chest' : 'Storage Chest') : "Wayfarer's Pack";
  const sub = isChest
    ? (treasure
      ? 'Take items out of the chest into your hotbar and pack. When the chest is empty, break it with your pickaxe to keep it as a Storage Chest.'
      : 'Move stacks between the chest and your hotbar and pack. Click to carry a stack, right-click for half or one, Shift-click to quick-transfer.')
    : 'Click a slot to pick up its stack, click again to place, swap or merge it. Right-click takes half a stack (or places one item). Your hotbar slots are part of your inventory.';
  return `
    <div class="overlay-panel storage-panel">
      <div class="modal-head">
        <div>
          <div class="modal-kicker">${kicker}</div>
          <h2 class="modal-title">${title}</h2>
          <div class="modal-sub">${sub}</div>
        </div>
        <button class="modal-close" type="button" data-action="close-storage" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="storage-body">
        ${isChest ? chestPanel(game) : inventoryPanel(game)}
      </div>
      <div class="inv-detail" id="inv-detail" aria-live="polite">Hover a slot to see item details. Click to pick up a stack; click again to place it.</div>
      <div class="inv-cursor hidden" id="inv-cursor" aria-hidden="true"></div>
      ${noteHTML(view)}
    </div>`;
}

// Cursor-held stack HTML and the hover detail line, used by UI while the inventory is open.
export function cursorHTML(state: SaveData, stack: InvStack | null): string {
  if (!stack) return '';
  const meta = slotMeta(state, stack);
  return `${meta.icon}${meta.count ? `<span class="inv-count">${meta.count}</span>` : ''}`;
}

export function detailHTML(state: SaveData, kind: 'hotbar' | 'pack' | 'chest' | 'accessory', index: number, stack: InvStack | null, locked: boolean): string {
  if (locked) {
    return '<b>Locked pack slot</b> — craft a Leather Satchel (+10 slots) and an Aether-Weave Backpack (+20 slots) at the Forge → Provisions.';
  }
  if (!stack) {
    return kind === 'hotbar'
      ? `<b>Hotbar slot ${hotbarKeyLabel(index)}</b> — empty. Click a stack, then click here to put it on the hotbar.`
      : kind === 'accessory'
        ? `<b>Accessory slot ${index + 1}</b> — empty. Click a relic in your pack, then click here to wear it.`
        : '<b>Empty slot</b> — click a stack you are carrying to place it here.';
  }
  const meta = slotMeta(state, stack);
  const countText = meta.count ? ` ×${stack.count} / ${meta.max}` : '';
  const where = kind === 'hotbar' ? `Hotbar ${hotbarKeyLabel(index)}` : kind === 'chest' ? `Chest slot ${index + 1}` : kind === 'accessory' ? `Accessory slot ${index + 1}` : `Pack slot ${index + 1}`;
  let hint = 'Left-click: pick up / place / swap / merge · Right-click: take half or place one';
  if (kind === 'chest') hint = 'Left-click: pick up / place · Right-click: take half or place one · Shift-click: quick-move to inventory';
  else if (kind === 'accessory') hint = 'Worn here: the relic bonus is active · Click to take it off · Shift-click to move it to your pack';
  else if (kind === 'hotbar' || kind === 'pack') hint = 'Left-click: pick up / place / swap / merge · Right-click: take half or place one' + (kind === 'hotbar' ? ' · select with its number key to use it' : '');
  const toolLevel = isWeaponId(meta.key) ? (state.weapons?.[meta.key] ?? state.sword).upgradeLevel : isPickaxeKey(meta.key) ? state.pickaxes[meta.key].upgradeLevel : 0;
  const extra = isWeaponId(meta.key) || isPickaxeKey(meta.key)
    ? ` <span class="detail-badge ${meta.awake ? 'awake' : ''}">${meta.awake ? '✦ ' : ''}+${toolLevel}${meta.awake ? ' Awakened' : ''}</span>`
    : '';
  return `<b>${meta.name}</b>${extra}${countText} <span class="detail-where">${where}</span><span class="detail-desc">${meta.desc}</span><span class="detail-hint">${hint}</span>`;
}
