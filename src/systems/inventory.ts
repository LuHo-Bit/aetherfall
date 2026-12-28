// Terraria-style slot inventory helpers.
// The hotbar (10 fixed slots) and pack (up to 50 slots) hold real item stacks. `resources` in the
// save mirrors the stack totals so crafting, quests and HUD chips keep reading plain numbers.
import type { InvKey, InvStack, ItemKey, SaveData } from '../core/types';
import {
  ITEM_DEFS, ITEM_ORDER, STACK_MAX, TOOL_KEYS, isToolKey, stackMaxFor,
} from './storage';

export const PACK_MAX = 50;
export type InvSlots = (InvStack | null)[];
export type SlotKind = 'hotbar' | 'pack' | 'chest' | 'accessory';
export interface SlotRef { kind: SlotKind; index: number; }

export function emptySlots(count: number): InvSlots {
  return new Array<InvStack | null>(count).fill(null);
}

export function cloneSlots(slots: readonly (InvStack | null)[]): InvSlots {
  return slots.map((s) => (s ? { key: s.key, count: s.count } : null));
}

export function makeStack(key: InvKey, count: number): InvStack | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return { key, count: Math.min(stackMaxFor(key), Math.max(1, Math.round(count))) };
}

// Item count carried across the hotbar and pack (wallet currencies are not stored in slots).
export function invCount(hotbar: readonly (InvStack | null)[], pack: readonly (InvStack | null)[], key: ItemKey): number {
  let total = 0;
  for (const s of hotbar) if (s?.key === key) total += s.count;
  for (const s of pack) if (s?.key === key) total += s.count;
  return total;
}

// Copies stack totals into Resources. Gold and stones stay as they are (wallet currencies).
export function syncInventoryResources(state: SaveData): void {
  const res = state.resources;
  for (const key of ITEM_ORDER) res[key] = invCount(state.hotbar, state.pack, key);
}

// Occupied pack slots within the unlocked capacity.
export function packUsed(pack: readonly (InvStack | null)[], cap: number): number {
  let n = 0;
  for (let i = 0; i < Math.min(cap, pack.length); i++) if (pack[i]) n++;
  return n;
}

// Occupied pack slots past the unlocked capacity (overflow from guaranteed rewards or old saves).
export function packOverflow(pack: readonly (InvStack | null)[], cap: number): number {
  let n = 0;
  for (let i = Math.max(0, cap); i < pack.length; i++) if (pack[i]) n++;
  return n;
}

export function inventoryUsed(hotbar: readonly (InvStack | null)[], pack: readonly (InvStack | null)[], cap: number): number {
  let n = 0;
  for (const s of hotbar) if (s) n++;
  return n + packUsed(pack, cap) + packOverflow(pack, cap);
}

// Adds up to `n` items and returns how many fit. Partial stacks fill first (hotbar, then pack),
// then empty pack slots from the bottom right, and finally empty hotbar slots from right to left.
// This keeps a tidy hotbar like Terraria: pickups go to the pack unless it has no room.
export function invAdd(
  hotbar: InvSlots, pack: InvSlots, cap: number, key: InvKey, n: number, allowOverflow = false,
): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const max = stackMaxFor(key);
  let left = Math.round(n);

  for (const slots of [hotbar, pack]) {
    for (const s of slots) {
      if (left <= 0) break;
      if (s && s.key === key && s.count < max) {
        const take = Math.min(max - s.count, left);
        s.count += take;
        left -= take;
      }
    }
  }

  const activeCap = Math.max(0, Math.min(cap, pack.length));
  for (let i = activeCap - 1; i >= 0 && left > 0; i--) {
    if (pack[i]) continue;
    const take = Math.min(max, left);
    pack[i] = { key, count: take };
    left -= take;
  }
  if (allowOverflow) {
    for (let i = pack.length - 1; i >= activeCap && left > 0; i--) {
      if (pack[i]) continue;
      const take = Math.min(max, left);
      pack[i] = { key, count: take };
      left -= take;
    }
  }
  for (let i = hotbar.length - 1; i >= 0 && left > 0; i--) {
    if (hotbar[i]) continue;
    const take = Math.min(max, left);
    hotbar[i] = { key, count: take };
    left -= take;
  }
  return Math.round(n) - left;
}

// True when every gain fits at once (used before breaking tiles or opening treasure).
export function invCanFit(
  hotbar: InvSlots, pack: InvSlots, cap: number, gains: [InvKey, number][], allowOverflow = false,
): boolean {
  const h = cloneSlots(hotbar);
  const p = cloneSlots(pack);
  for (const [key, n] of gains) {
    if (invAdd(h, p, cap, key, n, allowOverflow) < n) return false;
  }
  return true;
}

// Removes up to `n` of an item: pack first (bottom right first), then the hotbar, so a tidy hotbar
// survives crafting. Explicit hotbar use (eating, placing) removes from its own slot elsewhere.
export function invRemove(hotbar: InvSlots, pack: InvSlots, key: ItemKey, n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  let left = Math.round(n);
  for (let i = pack.length - 1; i >= 0 && left > 0; i--) {
    const s = pack[i];
    if (!s || s.key !== key) continue;
    const take = Math.min(s.count, left);
    s.count -= take;
    left -= take;
    if (s.count <= 0) pack[i] = null;
  }
  for (let i = hotbar.length - 1; i >= 0 && left > 0; i--) {
    const s = hotbar[i];
    if (!s || s.key !== key) continue;
    const take = Math.min(s.count, left);
    s.count -= take;
    left -= take;
    if (s.count <= 0) hotbar[i] = null;
  }
  return Math.round(n) - left;
}

export interface TransactionResult { hotbar: InvSlots; pack: InvSlots; }

// Atomically spends items and adds gains. Returns null when the spend cannot be paid or the gains
// do not fit, so nothing changes. Used by every crafting recipe.
export function invTransaction(
  hotbar: InvSlots, pack: InvSlots, cap: number,
  spend: [ItemKey, number][], gains: [InvKey, number][], allowOverflow = false,
): TransactionResult | null {
  const h = cloneSlots(hotbar);
  const p = cloneSlots(pack);
  for (const [key, n] of spend) {
    if (invRemove(h, p, key, n) < n) return null;
  }
  for (const [key, n] of gains) {
    if (invAdd(h, p, cap, key, n, allowOverflow) < n) return null;
  }
  return { hotbar: h, pack: p };
}

// Takes up to `amount` items out of one slot (for cursor pickup).
export function takeFromSlot(slots: InvSlots, index: number, amount: number): InvStack | null {
  const s = slots[index];
  if (!s || amount <= 0) return null;
  const take = Math.min(s.count, Math.round(amount));
  if (take <= 0) return null;
  s.count -= take;
  if (s.count <= 0) slots[index] = null;
  return { key: s.key, count: take };
}

// Sorts occupied slots by category (tools first, then ITEM_ORDER), merging partial stacks first.
// Used for the pack (hotbar stays untouched, like Terraria) and for chests.
export function sortSlots(slots: readonly (InvStack | null)[], length: number): InvSlots {
  const totals = new Map<InvKey, number>();
  for (let i = 0; i < Math.min(slots.length, length); i++) {
    const s = slots[i];
    if (s) totals.set(s.key, (totals.get(s.key) ?? 0) + s.count);
  }
  const order: InvKey[] = [...TOOL_KEYS, ...ITEM_ORDER];
  const out = emptySlots(length);
  let at = 0;
  for (const key of order) {
    let left = totals.get(key) ?? 0;
    const max = stackMaxFor(key);
    while (left > 0 && at < length) {
      const take = Math.min(max, left);
      out[at++] = { key, count: take };
      left -= take;
    }
  }
  return out;
}

export function isConsumableKey(key: InvKey | null): key is 'soup' | 'stew' | 'flask' | 'elixir' | 'fishSkewer' | 'fishChowder' {
  return key === 'soup' || key === 'stew' || key === 'flask' || key === 'elixir' || key === 'fishSkewer' || key === 'fishChowder';
}
