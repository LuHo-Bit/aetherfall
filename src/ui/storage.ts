// Backpack & storage chest overlay.
import type { Game } from '../game';
import type { ItemStack } from '../core/types';
import { formatNumber } from '../core/types';
import { ORB_INFO, ORB_ORDER } from '../systems/items';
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

function bagGridHTML(game: Game, clickable: boolean): string {
  const state = game.state;
  const cap = bagCapacity(state.bag);
  const slots = bagSlots(state.resources, cap);
  return slots.map((s, i) => {
    if (!s) return '<span class="inv-slot empty" aria-hidden="true"></span>';
    const def = ITEM_DEFS[s.key];
    const over = i >= cap;
    const title = `${def.name} ×${s.count} — ${def.desc}${clickable ? ' Click to store it in the chest.' : ''}`;
    const inner = `${ICONS[def.icon] ?? ICONS.orb}<span class="inv-name">${def.name}</span><span class="inv-count">${s.count}</span>`;
    if (clickable) {
      return `<button class="inv-slot filled clickable ${over ? 'over' : ''}" type="button" data-action="bag-to-chest" data-item="${s.key}" title="${title}">${inner}</button>`;
    }
    return `<div class="inv-slot filled ${over ? 'over' : ''}" title="${title}">${inner}</div>`;
  }).join('');
}

function chestGridHTML(slots: (ItemStack | null)[]): string {
  let html = '';
  for (let i = 0; i < CHEST_SLOTS; i++) {
    const s = slots[i];
    if (!s) {
      html += '<span class="inv-slot empty" aria-hidden="true"></span>';
      continue;
    }
    const def = ITEM_DEFS[s.key];
    const title = `${def.name} ×${s.count} — ${def.desc} Click to take it.`;
    html += `<button class="inv-slot filled clickable" type="button" data-action="chest-to-bag" data-slot="${i}" title="${title}">${ICONS[def.icon] ?? ICONS.orb}<span class="inv-name">${def.name}</span><span class="inv-count">${s.count}</span></button>`;
  }
  return html;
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
    <div class="storage-body">
      <div class="pack-summary">
        <div class="pack-meter">
          <div class="pack-meter-head"><span>Backpack stacks</span><b class="${over ? 'over' : ''}">${used} / ${cap}</b></div>
          <div class="pack-meter-bar ${over ? 'over' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>
        ${walletHTML(game)}
      </div>
      <div class="inv-grid bag-grid">${bagGridHTML(game, false)}</div>
      <div class="pack-upgrade">${upgrade}</div>
      <div class="storage-hint">Each slot holds a stack of up to ${STACK_MAX} items. When the pack is full, store surplus in a Storage Chest or craft the next upgrade. Press <span class="key">I</span> or <span class="key">Tab</span> to open this pack. Keys 1–9 and 0 select hotbar slots.</div>
    </div>`;
}

function chestPanel(game: Game, view: StorageView): string {
  const state = game.state;
  const chest = findChest(state.chests, game.openChestKey);
  if (!chest) {
    return '<div class="storage-body"><div class="result-banner fail show">This chest is no longer here.</div></div>';
  }
  const chestCount = chestUsed(chest.slots);
  const cap = bagCapacity(state.bag);
  const used = bagSlotsUsed(state.resources);
  const note = view.note
    ? `<div class="result-banner ${view.tone === 'ok' ? 'success' : view.tone === 'fail' ? 'fail' : 'info'} show storage-note">${view.note}</div>`
    : '';
  return `
    <div class="storage-body">
      ${note}
      <div class="chest-layout">
        <section class="storage-col">
          <div class="storage-col-head"><span>${ICONS.chest} Chest</span><small>${chestCount} / ${CHEST_SLOTS} stacks</small></div>
          <div class="inv-grid chest-grid">${chestGridHTML(chest.slots)}</div>
          <div class="storage-actions">
            <button class="btn btn-ghost btn-small" type="button" data-action="deposit-all" ${used > 0 ? '' : 'disabled'}>Deposit All</button>
            <button class="btn btn-ghost btn-small" type="button" data-action="take-all" ${chestCount > 0 ? '' : 'disabled'}>Take All</button>
          </div>
        </section>
        <section class="storage-col">
          <div class="storage-col-head"><span>${ICONS.satchel} Backpack</span><small class="${used > cap ? 'over' : ''}">${used} / ${cap} stacks</small></div>
          <div class="inv-grid bag-grid">${bagGridHTML(game, true)}</div>
          ${walletHTML(game)}
        </section>
      </div>
      <div class="storage-hint">Click a stack to move it between the chest and your backpack. A stack holds up to ${STACK_MAX} items. Currencies stay in your wallet. Press <span class="key">Esc</span> or <span class="key">E</span> to close the chest.</div>
    </div>`;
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
            : 'Everything you carry in stacks: wood, ore, gear, herbs, meals and elixirs. Upgrade your pack to hold more.'}</div>
        </div>
        <button class="modal-close" type="button" data-action="close-storage" aria-label="Close">${ICONS.close}</button>
      </div>
      ${isChest ? chestPanel(game, view) : bagPanel(game)}
    </div>`;
}
