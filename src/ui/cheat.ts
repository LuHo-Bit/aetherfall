// Cheat menu markup and option lists. The menu unlocks when the player types "Sturfmode" in chat.
import type { Game } from '../game';
import type { EnemyKind } from '../entities/enemies';
import { ITEM_DEFS, ITEM_ORDER, TOOL_KEYS, invKeyDef } from '../systems/storage';
import { ICONS } from './icons';

export type CheatKey = 'god' | 'fly' | 'noclip' | 'freeCraft' | 'oneHit' | 'alwaysRefine';

export interface CheatState {
  unlocked: boolean;
  god: boolean;
  fly: boolean;
  noclip: boolean;
  flySpeed: number;
  freeCraft: boolean;
  oneHit: boolean;
  alwaysRefine: boolean;
}

export type CheatQuick = 'heal' | 'gold' | 'stones' | 'orbs' | 'prisms' | 'relics' | 'gear' | 'mastery' | 'kill' | 'reveal';

export interface CheatSel {
  mob: string;
  variant: string;
  item: string;
  qty: number;
  tp: string;
}

export const CHEAT_MOBS: { id: EnemyKind; name: string }[] = [
  { id: 'mossling', name: 'Mossling' },
  { id: 'bloomling', name: 'Bloomling' },
  { id: 'thornspitter', name: 'Thornspitter' },
  { id: 'wisp', name: 'Wisp' },
  { id: 'brambleback', name: 'Brambleback' },
  { id: 'drone', name: 'Drone' },
  { id: 'golem', name: 'Deepstone Golem (mini-boss)' },
  { id: 'zombie', name: 'Zombie' },
  { id: 'skeleton', name: 'Skeleton' },
];

export const CHEAT_VARIANTS: { id: string; name: string }[] = [
  { id: '', name: 'Default look' },
  { id: 'desert', name: 'Desert' },
  { id: 'snow', name: 'Snow' },
  { id: 'mire', name: 'Mire' },
  { id: 'astral', name: 'Astral' },
];

export const CHEAT_TELEPORTS: { id: string; name: string }[] = [
  { id: 'sanctuary', name: 'Sanctuary camp' },
  { id: 'desert', name: 'Scorched Sands' },
  { id: 'snow', name: 'Frostbound Peaks' },
  { id: 'mire', name: 'Fungal Mire' },
  { id: 'astral', name: 'Astral Scar' },
  { id: 'zenith', name: 'Zenith sky island' },
  { id: 'caverns', name: 'Caverns' },
  { id: 'core', name: 'The Core' },
];

export const CHEAT_TOGGLES: { key: CheatKey; name: string; desc: string }[] = [
  { key: 'god', name: 'God Mode', desc: 'You take no damage from anything.' },
  { key: 'fly', name: 'Flight', desc: 'Space or W rises, S sinks. No gravity.' },
  { key: 'noclip', name: 'Noclip', desc: 'Move through walls and ground. Space or W rises, S sinks.' },
  { key: 'freeCraft', name: 'No Crafting Cost', desc: 'Forging, refining, cooking and home crafts are free.' },
  { key: 'oneHit', name: 'One-Hit Kill', desc: 'Your weapon damage is multiplied by 50.' },
  { key: 'alwaysRefine', name: 'Refine Never Fails', desc: 'Refinement always succeeds.' },
];

export const CHEAT_FLY_SPEEDS: number[] = [6, 11, 20, 35, 60];

export const CHEAT_QUICKS: { id: CheatQuick; name: string }[] = [
  { id: 'heal', name: 'Heal to Full' },
  { id: 'gold', name: '+1,000 Gold' },
  { id: 'stones', name: '+100 Refinement Stones' },
  { id: 'orbs', name: '+10 of Every Orb' },
  { id: 'prisms', name: '+10 Prisms of Souls' },
  { id: 'relics', name: 'Give All Relics' },
  { id: 'gear', name: 'Give All Weapons & Pickaxes' },
  { id: 'mastery', name: 'Max All Mastery (Lv 20)' },
  { id: 'kill', name: 'Kill All Creatures' },
  { id: 'reveal', name: 'Reveal Whole Map' },
];

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function options(list: { id: string; name: string }[], current: string): string {
  return list.map((o) => `<option value="${o.id}" ${o.id === current ? 'selected' : ''}>${esc(o.name)}</option>`).join('');
}

function itemOptions(current: string): string {
  const items = ITEM_ORDER.map((k) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(ITEM_DEFS[k].name)}</option>`).join('');
  const tools = TOOL_KEYS.map((k) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(invKeyDef(k).name)}</option>`).join('');
  return `<optgroup label="Materials & supplies">${items}</optgroup><optgroup label="Tools & relics">${tools}</optgroup>`;
}

export function renderCheatHTML(game: Game, sel: CheatSel): string {
  const c = game.cheats;
  const toggles = CHEAT_TOGGLES.map((t) => {
    const on = c[t.key];
    return `<button class="cheat-toggle ${on ? 'on' : ''}" type="button" data-action="cheat-toggle" data-cheat="${t.key}" aria-pressed="${on}">
        <span class="cheat-toggle-name">${t.name}</span>
        <span class="cheat-toggle-desc">${t.desc}</span>
        <em>${on ? 'ON' : 'OFF'}</em>
      </button>`;
  }).join('');
  const quicks = CHEAT_QUICKS.map((q) =>
    `<button class="btn btn-ghost btn-small" type="button" data-action="cheat-quick" data-quick="${q.id}">${q.name}</button>`).join('');
  const qty = [1, 10, 50, 99].map((n) =>
    `<option value="${n}" ${n === sel.qty ? 'selected' : ''}>×${n}</option>`).join('');
  return `
    <div class="overlay-panel cheat-panel">
      <div class="modal-head">
        <div>
          <div class="modal-kicker">Sturfmode · Testing Only</div>
          <h2 class="modal-title">Cheat Menu</h2>
          <div class="modal-sub">Open this menu at any time from the gear button in the top right, or type Sturfmode in chat again.</div>
        </div>
        <button class="modal-close" type="button" data-action="close-cheat" aria-label="Close">${ICONS.close}</button>
      </div>
      <div class="cheat-body">
        <div class="cheat-toggles">${toggles}</div>
        <div class="cheat-grid">
          <section class="cheat-box">
            <div class="box-title">${ICONS.orb} Mob Spawn</div>
            <div class="cheat-row">
              <select data-cheat-sel="mob" aria-label="Creature">${options(CHEAT_MOBS, sel.mob)}</select>
              <select data-cheat-sel="variant" aria-label="Creature look">${options(CHEAT_VARIANTS, sel.variant)}</select>
            </div>
            <button class="btn btn-gold btn-small" type="button" data-action="cheat-spawn-mob">Spawn Mob</button>
          </section>
          <section class="cheat-box">
            <div class="box-title">${ICONS.satchel} Item Spawn</div>
            <div class="cheat-row">
              <select data-cheat-sel="item" aria-label="Item">${itemOptions(sel.item)}</select>
              <select data-cheat-sel="qty" aria-label="Amount">${qty}</select>
            </div>
            <button class="btn btn-gold btn-small" type="button" data-action="cheat-spawn-item">Give Item</button>
          </section>
          <section class="cheat-box">
            <div class="box-title">${ICONS.gear} Flight Speed</div>
            <div class="cheat-row">
              <select data-cheat-sel="flySpeed" aria-label="Flight speed">${CHEAT_FLY_SPEEDS.map((n) => `<option value="${n}" ${n === c.flySpeed ? 'selected' : ''}>${n} tiles/s</option>`).join('')}</select>
            </div>
            <div class="cheat-toggle-desc">Speed of Flight and Noclip.</div>
          </section>
          <section class="cheat-box">
            <div class="box-title">${ICONS.map} Teleport</div>
            <div class="cheat-row">
              <select data-cheat-sel="tp" aria-label="Place">${options(CHEAT_TELEPORTS, sel.tp)}</select>
            </div>
            <button class="btn btn-gold btn-small" type="button" data-action="cheat-teleport">Teleport</button>
          </section>
          <section class="cheat-box">
            <div class="box-title">${ICONS.star} Quick Actions</div>
            <div class="cheat-quick">${quicks}</div>
          </section>
        </div>
        <div class="cheat-status" id="cheat-status" role="status">Pick a cheat.</div>
      </div>
    </div>`;
}

// Shown in the chat log when the menu unlocks.
export const CHEAT_UNLOCK_LINE = 'Sturfmode accepted. Cheat menu unlocked.';
