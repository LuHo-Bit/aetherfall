// Backpack & storage chest overlay, with drag-and-drop for the backpack, chest and hotbar.
import type { Game } from '../game';
import type { HotbarSlot, ItemStack, SaveData } from '../core/types';
import { formatNumber, HOTBAR_RESOURCE, HOTBAR_SIZE, hotbarKeyLabel } from '../core/types';
import { computePickaxeStats, computeSwordStats, ORB_INFO, ORB_ORDER } from '../systems/items';
import {
  ITEM_DEFS, bagSlots, bagSlotsUsed, bagCapacity, CHEST_SLOTS, chestUsed, findChest, STACK_MAX,
} from '../systems/storage';
import { ICONS } from './icons';

export interface StorageNote { text: string; tone: 'ok' | 'fail' | 'info' | ''; }
export interface StorageView {
  kind: 'bag' | 'chest';
  key: number;
  note: string;
  tone: StorageNote['tone'];
}

export interface HotbarSlotMeta {
  icon: string;
  title: string;
  count: string;
  badge: string;
  awake: boolean;
  dim: boolean;
}

// Shared by the HUD hotbar and the backpack hotbar strip so both show the same icon, count, badge and title.
export function hotbarSlotMeta(state: SaveData, slot: HotbarSlot): HotbarSlotMeta {
  const resKey = HOTBAR_RESOURCE[slot];
  const count = resKey ? state.resources[resKey] : 0;
  const meta: HotbarSlotMeta = {
    icon: ICONS[slot] ?? ICONS.orb,
    title: resKey ? ITEM_DEFS[resKey].name : slot,
    count: resKey ? `${count}` : '',
    badge: '',
    awake: false,
    dim: !!resKey && count <= 0,
  };
  if (slot === 'pickaxe') {
    const st = computePickaxeStats(state.pickaxe, state.relics);
    meta.badge = `+${state.pickaxe.upgradeLevel}`;
    meta.awake = st.isAwakened;
    meta.title = `Astral Pickaxe +${state.pickaxe.upgradeLevel}${st.isAwakened ? ' · Awakened' : ''}`;
  } else if (slot === 'sword') {
    const st = computeSwordStats(state.sword, state.mastery, state.relics);
    meta.badge = `+${state.sword.upgradeLevel}`;
    meta.awake = st.isAwakened;
    meta.title = `Astral Greatsword +${state.sword.upgradeLevel}${st.isAwakened ? ' · Awakened' : ''}`;
  }
  return meta;
}

function orbIcon(orb: string): string {
  return ICONS[`orb${orb.charAt(0).toUpperCase() + orb.slice(1)}`] ?? ICONS.orb;
}

function walletHTML(game: Game): string {
  const state = game.state;
  const chips = [
    `<span class="wallet-chip" title="Gold">${ICONS.gold}<b>${formatNumber(state.resources.gold)}</b><small>Gold</small></span>`,
    `<span class="wallet-chip" title="Refinement Stones">${ICONS.stone}<b>${state.resources.stones}</b><small>Stones</small></span>`,
    ...ORB_ORDER.map((orb) =>
      `<span class="wallet-chip" title="${ORB_INFO[orb].name} — ${ORB_INFO[orb].effect}">${orbIcon(orb)}<b>${state.orbs[orb]}</b><small>${ORB_INFO[orb].short}</small></span>`),
  ];
  return `<div class="wallet-row">${chips.join('')}<span class="wallet-note">Currencies live in your wallet and never use backpack slots.</span></div>`;
}

function noteHTML(view: StorageView): string {
  if (!view.note) return '';
  const cls = view.tone === 'ok' ? 'success' : view.tone === 'fail' ? 'fail' : 'info';
  // Pinned over the bottom of the panel (out of the layout flow), so a new note never shifts or resizes the slots under the cursor.
  return `<div class="result-banner ${cls} show storage-note" role="status">${view.note}</div>`;
}

function hotbarSlotHTML(state: SaveData, slot: HotbarSlot | null, index: number): string {
  const keyLabel = hotbarKeyLabel(index);
  if (!slot) {
    return `<span class="hs-slot empty" data-drop="hotbar" data-index="${index}" title="Empty hotbar position ${keyLabel} — drop a backpack item here"><span class="hs-key">${keyLabel}</span><span class="hs-plus">+</span></span>`;
  }
  const meta = hotbarSlotMeta(state, slot);
  const resKey = HOTBAR_RESOURCE[slot];
  const title = `${meta.title} — drag to move${resKey ? ', or drag it off the hotbar to return it to the pack' : ''}`;
  return `<button class="hs-slot filled ${index === state.selectedSlot ? 'selected' : ''}" type="button" draggable="true" data-drag-kind="hotbar" data-index="${index}" data-drop="hotbar" title="${title}">${meta.icon}<span class="hs-key">${keyLabel}</span>${meta.badge ? `<span class="hs-badge">${meta.badge}</span>` : ''}${meta.count ? `<span class="hs-count">${meta.count}</span>` : ''}</button>`;
}

function hotbarStripHTML(game: Game): string {
  const state = game.state;
  const cells: string[] = [];
  for (let i = 0; i < HOTBAR_SIZE; i++) cells.push(hotbarSlotHTML(state, state.hotbar[i] ?? null, i));
  return `<div class="hotbar-strip" data-drop="hotbar-area">${cells.join('')}</div>`;
}

function bagGridHTML(game: Game, clickable: boolean): string {
  const state = game.state;
  const cap = bagCapacity(state.bag);
  const slots = bagSlots(state.resources, cap, state.bagLayout);
  return slots.map((s, i) => {
    if (!s) {
      return `<span class="inv-slot empty" data-drop="bag-slot" data-index="${i}" title="Empty backpack slot — drop a stack here" aria-hidden="true"></span>`;
    }
    const def = ITEM_DEFS[s.key];
    const over = i >= cap;
    const title = `${def.name} ×${s.count} — ${def.desc} Drag to move it to another slot or onto the hotbar.${clickable ? ' Click to store it in the chest.' : ''}`;
    const inner = `${ICONS[def.icon] ?? ICONS.orb}<span class="inv-name">${def.name}</span><span class="inv-count">${s.count}</span>`;
    const dragAttrs = `draggable="true" data-drag-kind="bag" data-item="${s.key}" data-count="${s.count}" data-index="${i}" data-drop="bag-slot"`;
    if (clickable) {
      return `<button class="inv-slot filled clickable draggable ${over ? 'over' : ''}" type="button" ${dragAttrs} data-action="bag-to-chest" title="${title}">${inner}</button>`;
    }
    return `<div class="inv-slot filled draggable ${over ? 'over' : ''}" ${dragAttrs} title="${title}">${inner}</div>`;
  }).join('');
}

function chestGridHTML(slots: (ItemStack | null)[]): string {
  let html = '';
  for (let i = 0; i < CHEST_SLOTS; i++) {
    const s = slots[i];
    if (!s) {
      html += `<span class="inv-slot empty" data-drop="chest" data-slot="${i}" title="Empty chest slot — drop a backpack stack here" aria-hidden="true"></span>`;
      continue;
    }
    const def = ITEM_DEFS[s.key];
    const title = `${def.name} ×${s.count} — ${def.desc} Click to take it, or drag to swap it with another chest stack.`;
    html += `<button class="inv-slot filled clickable draggable" type="button" draggable="true" data-action="chest-to-bag" data-drag-kind="chest" data-slot="${i}" data-drop="chest" title="${title}">${ICONS[def.icon] ?? ICONS.orb}<span class="inv-name">${def.name}</span><span class="inv-count">${s.count}</span></button>`;
  }
  return html;
}

function hotbarPanelHTML(game: Game): string {
  return `
    <section class="storage-col hotbar-panel">
      <div class="storage-col-head"><span>Hotbar</span><small>Drag to arrange · keys 1–9, 0</small></div>
      ${hotbarStripHTML(game)}
      <div class="hotbar-hint">Only items on the hotbar show in the HUD. Drag a backpack item onto a position, drag items to swap them, or drag a hotbar item off the strip to return it to the pack. The pickaxe and sword always stay on the hotbar.</div>
    </section>`;
}

function bagPanel(game: Game): string {
  const state = game.state;
  const cap = bagCapacity(state.bag);
  const used = bagSlotsUsed(state.resources);
  const over = used > cap;
  const pct = Math.min(100, (used / Math.max(1, cap)) * 100);
  const upgrade = !state.bag.satchel
    ? `<b>Next upgrade: Leather Satchel</b> — +10 slots (to 30). Craft it in the Forge (<span class="key">B</span>) → Provisions: 15 Wood, 4 Glowherb, 80 gold.`
    : !state.bag.backpack
      ? `<b>Next upgrade: Aether-Weave Backpack</b> — +20 slots (to 50). Needs 6 Astral Ore, 8 Aether Dust and 250 gold.`
      : `<b>Pack fully upgraded.</b> 50 stacks is the largest pack in the Verdant Expanse.`;
  return `
      <div class="pack-summary">
        <div class="pack-meter">
          <div class="pack-meter-head"><span>Backpack stacks</span><b class="${over ? 'over' : ''}">${used} / ${cap}</b></div>
          <div class="pack-meter-bar ${over ? 'over' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>
        ${walletHTML(game)}
      </div>
      ${hotbarPanelHTML(game)}
      <div class="inv-grid bag-grid" data-drop="bag-area">${bagGridHTML(game, false)}</div>
      <div class="pack-upgrade">${upgrade}</div>
      <div class="storage-hint">Each backpack slot holds a stack of up to ${STACK_MAX} items. Drag stacks to any backpack slot (swap or move into an empty slot), or onto the hotbar strip. When the pack is full, store surplus in a Storage Chest or craft the next upgrade. Press <span class="key">I</span> or <span class="key">Tab</span> to open this pack. Keys 1–9 and 0 select hotbar positions.</div>`;
}

function chestPanel(game: Game): string {
  const state = game.state;
  const chest = findChest(state.chests, game.openChestKey);
  if (!chest) {
    return '<div class="result-banner fail show">This chest is no longer here.</div>';
  }
  const chestCount = chestUsed(chest.slots);
  const cap = bagCapacity(state.bag);
  const used = bagSlotsUsed(state.resources);
  return `
      <div class="chest-layout">
        <section class="storage-col" data-drop="chest-area">
          <div class="storage-col-head"><span>${ICONS.chest} Chest</span><small>${chestCount} / ${CHEST_SLOTS} stacks</small></div>
          <div class="inv-grid chest-grid">${chestGridHTML(chest.slots)}</div>
          <div class="storage-actions">
            <button class="btn btn-ghost btn-small" type="button" data-action="deposit-all" ${used > 0 ? '' : 'disabled'}>Deposit All</button>
            <button class="btn btn-ghost btn-small" type="button" data-action="take-all" ${chestCount > 0 ? '' : 'disabled'}>Take All</button>
          </div>
        </section>
        <section class="storage-col">
          <div class="storage-col-head"><span>${ICONS.satchel} Backpack</span><small class="${used > cap ? 'over' : ''}">${used} / ${cap} stacks</small></div>
          <div class="inv-grid bag-grid" data-drop="bag-area">${bagGridHTML(game, true)}</div>
          <div class="hotbar-mini">
            <div class="storage-col-head"><span>Hotbar</span><small>Drag to arrange</small></div>
            ${hotbarStripHTML(game)}
          </div>
          ${walletHTML(game)}
        </section>
      </div>
      <div class="storage-hint">Click a stack to move it between the chest and your backpack, or drag stacks to move and swap them. Drag backpack stacks onto the hotbar to equip them there. A stack holds up to ${STACK_MAX} items. Currencies stay in your wallet. Press <span class="key">Esc</span> or <span class="key">E</span> to close the chest.</div>`;
}

export function renderStorageHTML(game: Game, view: StorageView): string {
  const isChest = view.kind === 'chest';
  return `
    <div class="overlay-panel storage-panel">
      <div class="modal-head">
        <div>
          <div class="modal-kicker">${isChest ? 'Base Storage' : 'Backpack & Wallet'}</div>
          <h2 class="modal-title">${isChest ? 'Storage Chest' : "Wayfarer's Pack"}</h2>
          <div class="modal-sub">${isChest
            ? `Move stacks between this chest and your backpack. Chests hold ${CHEST_SLOTS} stacks and keep their contents when you close them.`
            : 'Everything you carry in stacks: wood, ore, gear, herbs, meals and elixirs. Drag stacks to any slot in your pack or onto the hotbar.'}</div>
        </div>
        <button class="modal-close" type="button" data-action="close-storage" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="storage-body">
        ${isChest ? chestPanel(game) : bagPanel(game)}
      </div>
      ${noteHTML(view)}
    </div>`;
}
