import type { Game } from '../game';
import type { ItemInstance, OrbType, PickaxeId, RefineTarget, RelicId, WeaponClass, WeaponId } from '../core/types';
import { RECIPE, ENGINE_RECIPE, formatNumber } from '../core/types';
import { PICKAXE_DEFS, PICKAXE_IDS, breakSeconds, hardnessGateLabel, isPickaxeId, nextHardnessGate } from '../systems/tools';
import {
  REFINE_STEPS, STONE_PRICE, ORB_INFO, ORB_ORDER, UPGRADE_BONUS,
  computeSwordStats, computePickaxeStats, describeAffix, masteryXpForLevel, masteryBonusFor,
  SOUL_TRANSFER_TAX, masteryAtXp, masteryTotalXp, masteryXpForLevels, soulTransferCost,
  CORRUPTED_ORB_PRICE, CORRUPTED_DESTROY_CHANCE,
  type RefineStep,
} from '../systems/items';
import {
  PROVISION_RECIPES, HOME_RECIPES, type ProvisionRecipe, type HomeRecipe,
} from '../systems/provisions';
import { ITEM_DEFS, bagCapacity, CHEST_SLOTS } from '../systems/storage';
import { packUsed, packOverflow } from '../systems/inventory';
import { RELICS, equippedRelics, hasRelic } from '../systems/relics';
import {
  BAIT_DEFS, BAIT_IDS, FISH_DEFS, FISH_IDS, FISHING_QUESTS, ROD_DEFS, ROD_IDS,
  FISH_RARITY_COLOR, FISH_RARITY_LABEL, fishingQuestMet, formatWeight, isBigCatch,
} from '../systems/fishing';
import { ICONS } from './icons';
import {
  WEAPON_CLASSES, WEAPON_CLASS_BY_ID, WEAPON_DEFS, WEAPON_ICONS, WEAPON_IDS, SKILL_TREES,
  availablePoints, isNodeUnlocked, isWeaponId, rankOf, trimSkillRanks,
} from '../systems/weapons';

export type WorkshopTab = 'refine' | 'attune' | 'craft' | 'provisions' | 'table' | 'souls' | 'fishing';
export type WorkshopTone = 'success' | 'fail' | 'info' | 'gold';
export interface WorkshopResult { tone: WorkshopTone; text: string; }
export interface WorkshopViewState {
  tab: WorkshopTab;
  item: RefineTarget;
  result: WorkshopResult | null;
  // Relic forging shows its result next to the relic list, which sits below the other craft cards.
  relicResult?: WorkshopResult | null;
  // Crafting Table tab: opened at the table, shows weapons and skill trees.
  fromTable?: boolean;
  // Fishing tab: opened at Old Brine, shows the fishing tab button.
  fromAngler?: boolean;
  skillClass?: WeaponClass;
  // Soul Transference tab: source class, target class, and levels to give up (0 = all spare).
  soulSource?: WeaponClass;
  soulTarget?: WeaponClass;
  soulLevels?: number;
}

function banner(result: WorkshopResult | null): string {
  if (!result) return '';
  return `<div class="result-banner ${result.tone} show">${result.text}</div>`;
}

function pips(level: number): string {
  let html = '<div class="pips">';
  for (let i = 1; i <= 9; i++) html += `<span class="pip ${i <= level ? 'on' : ''}"></span>`;
  html += '</div>';
  return html;
}

function affixChips(item: ItemInstance): string {
  const chips: string[] = [];
  for (const key of ['prefix', 'suffix'] as const) {
    const a = item.affixes[key];
    if (a) {
      const cls = a.cosmic ? 'cosmic' : a.god ? 'god' : key;
      chips.push(`<span class="affix-chip ${cls}"><small>${key === 'prefix' ? 'Prefix' : 'Suffix'}</small>${a.name} · ${describeAffix(a)}</span>`);
    }
  }
  if (chips.length === 0) return '<div class="affix-row"><span class="affix-empty">No affixes yet — attune with Elara to add power</span></div>';
  return `<div class="affix-row">${chips.join('')}</div>`;
}

function swordShowcase(game: Game, weaponId?: WeaponId): string {
  const state = game.state;
  const wid: WeaponId = weaponId ?? (state.sword.id as WeaponId);
  const sword = game.weaponItem(wid);
  const stats = game.weaponStatsFor(wid);
  const wdef = WEAPON_DEFS[wid];
  const lvl = sword.upgradeLevel;
  const awake = stats.isAwakened;
  const bonusBits: string[] = [];
  if (stats.damageBonus > 0) bonusBits.push(`+${stats.damageBonus}% affix`);
  if (stats.relicDamagePct > 0) bonusBits.push(`+${stats.relicDamagePct}% relic`);
  if (stats.masteryBonus > 0) bonusBits.push(`+${Math.round(stats.masteryBonus * 100)}% mastery`);
  return `
    <div class="showcase ${awake ? 'awake' : ''}">
      <div class="showcase-icon">${ICONS[WEAPON_ICONS[wid]] ?? ICONS.sword}</div>
      <div class="showcase-name">${sword.name}</div>
      <div class="showcase-level">
        <span class="lvl-pill ${awake ? 'awake' : ''}">${awake ? 'AWAKENED' : `REFINEMENT`} +${lvl}</span>
        ${awake ? '<span class="lvl-pill awake">Peak Form</span>' : ''}
      </div>
      ${pips(lvl)}
      <div class="stat-grid">
        <div class="stat-cell">
          <div class="stat-label">Final Damage</div>
          <div class="stat-val ${awake ? 'gold' : ''}">${Math.round(stats.damage)} <small>${bonusBits.join(' · ') || `base ${wdef.baseDamage}`}</small></div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Attack Speed</div>
          <div class="stat-val">${stats.displaySpeed.toFixed(2)}s <small>${stats.speedBonus > 0 ? `+${stats.speedBonus}%` : 'per swing'}</small></div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Crit Chance</div>
          <div class="stat-val">${Math.round(stats.critChance * 100)}%</div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Bonus Health</div>
          <div class="stat-val">${stats.lifeBonus > 0 ? `+${stats.lifeBonus}` : '—'} <small>${stats.moveBonus > 0 ? `+${Math.round(stats.moveBonus * 100)}% speed` : 'affixes & relics'}</small></div>
        </div>
      </div>
      ${affixChips(sword)}
    </div>`;
}

function pickShowcase(game: Game, pickId: PickaxeId): string {
  const state = game.state;
  const def = PICKAXE_DEFS[pickId];
  const pick = game.pickaxeItem(pickId);
  const stats = computePickaxeStats(pick, equippedRelics(state.accessories));
  const lvl = pick.upgradeLevel;
  const awake = stats.isAwakened;
  const owned = game.ownsPickaxe(pickId);
  const lodestone = hasRelic(equippedRelics(state.accessories), 'abyssalLodestone');
  const gate = hardnessGateLabel(stats.power);
  const next = nextHardnessGate(stats.power);
  return `
    <div class="showcase ${awake ? 'awake' : ''}">
      <div class="showcase-icon">${ICONS[def.icon] ?? ICONS.pickaxe}</div>
      <div class="showcase-name">${pick.name}</div>
      <div class="showcase-level">
        <span class="lvl-pill ${awake ? 'awake' : ''}">${awake ? 'AWAKENED' : 'REFINEMENT'} +${lvl}</span>
        <span class="lvl-pill">TIER ${def.tier}</span>
        ${owned ? '' : '<span class="lvl-pill locked-pill">NOT FORGED</span>'}
        ${awake ? '<span class="lvl-pill awake">Peak Form</span>' : ''}
      </div>
      ${pips(lvl)}
      <div class="stat-grid">
        <div class="stat-cell">
          <div class="stat-label">Mining Power</div>
          <div class="stat-val ${awake ? 'gold' : ''}">${stats.power} <small>tier ${def.tier}</small></div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Break Time</div>
          <div class="stat-val">${breakSeconds(stats, 1).toFixed(2)}s <small>stone block</small></div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Ore Yield</div>
          <div class="stat-val ${awake || lodestone ? 'gold' : ''}">${awake ? '×2' : '×1'}${lodestone ? ' +1' : ''} <small>${awake && lodestone ? 'awakened + lodestone' : awake ? 'awakened' : lodestone ? 'Abyssal Lodestone' : 'standard'}</small></div>
        </div>
        <div class="stat-cell">
          <div class="stat-label">Hardness Gate</div>
          <div class="stat-val">${gate} <small>${next ? `next at Power ${next.power}: ${next.label}` : 'top gate'}</small></div>
        </div>
      </div>
      <div class="affix-row"><span class="affix-empty">${awake ? 'Awakened: 2×2 digs and double ore.' : 'Refinement adds break speed only (+6% per level); +9 awakens (2×2 digs, double ore).'}</span></div>
    </div>`;
}

function refineTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const requested = isWeaponId(view.item) ? view.item : null;
  // The equipped weapon is always owned; fall back to it when the view points at an unowned weapon.
  const weaponId: WeaponId | null = requested && game.ownsWeapon(requested) ? requested : (requested ? state.sword.id as WeaponId : null);
  const pickId: PickaxeId | null = isPickaxeId(view.item) ? view.item : null;
  const isSword = pickId === null;
  const item = isSword ? game.weaponItem(weaponId ?? state.sword.id as WeaponId) : game.pickaxeItem(pickId!);
  const swordStats = isSword ? game.weaponStatsFor(weaponId ?? state.sword.id as WeaponId) : game.weaponStats();
  const owned = isSword || game.ownsPickaxe(pickId!);
  const activeItem = weaponId ? game.weaponItem(weaponId) : state.sword;
  const lvl = item.upgradeLevel;
  const maxed = lvl >= 9;
  const step: RefineStep | null = maxed ? null : REFINE_STEPS[lvl];
  const res = state.resources;
  const free = game.cheats.freeCraft;
  const canAfford = !!step && (free || (res.stones >= step.stones && res.gold >= step.gold));
  const ratePct = step ? Math.round(step.rate * 100) : 100;
  const risky = !!step && step.rate < 1;
  const failureText = step && step.rate < 1
    ? `Failure: <b>downgrades to +5</b>. Refinement Stones and gold are spent.`
    : `Failure: <b>none</b> — refinement is guaranteed up to +5.`;
  const nextBonus = maxed ? 0 : Math.round(UPGRADE_BONUS[lvl + 1] * 100);
  const curBonus = Math.round(UPGRADE_BONUS[lvl] * 100);
  const quote = state.flags.glassification
    ? 'The anvil is singing a glass note. The Desert King is gone, and every shard of his dunes hums. Bring me what you mine.'
    : state.flags.bloom
      ? 'The anvil is singing again. The Bloom changed the forest — and Bloomlings now carry Refinement Stones. Bring them to me.'
      : 'You want +9? Bring me Refinement Stones and pray to whatever gods are left.';

  // Left column: every forged weapon, then one card for every pickaxe tier.
  const weaponCards = WEAPON_IDS.filter((id) => game.ownsWeapon(id)).map((id) => {
    const def = WEAPON_DEFS[id];
    const w = game.weaponItem(id);
    const ws = game.weaponStatsFor(id);
    const active = isSword && (weaponId ?? state.sword.id) === id;
    return `
      <button class="pick-card compact ${active ? 'active' : ''}" type="button" data-action="pick-item" data-item="${id}">
        ${ICONS[WEAPON_ICONS[id]] ?? ICONS.sword}
        <span><span class="pick-name">${w.name}${id === state.sword.id ? ' · Equipped' : ''}</span><span class="pick-sub">DMG ${Math.round(ws.damage)}${ws.isAwakened ? ' · Awakened' : ` · +${w.upgradeLevel}`}</span></span>
        <span class="pick-lvl">+${w.upgradeLevel}</span>
      </button>`;
  }).join('');
  const pickCards = PICKAXE_IDS.map((id) => {
    const def = PICKAXE_DEFS[id];
    const p = game.pickaxeItem(id);
    const ps = computePickaxeStats(p, equippedRelics(state.accessories));
    const has = game.ownsPickaxe(id);
    return `
      <button class="pick-card compact ${view.item === id ? 'active' : ''} ${has ? '' : 'unowned'}" type="button" data-action="pick-item" data-item="${id}">
        ${ICONS[def.icon] ?? ICONS.pickaxe}
        <span><span class="pick-name">${def.name}</span><span class="pick-sub">Tier ${def.tier} · PWR ${ps.power}${has ? ` · +${p.upgradeLevel}` : ' · Not forged'}</span></span>
        <span class="pick-lvl">${has ? `+${p.upgradeLevel}` : '—'}</span>
      </button>`;
  }).join('');

  let action: string;
  if (!owned && !isSword) {
    const def = PICKAXE_DEFS[view.item as PickaxeId];
    action = `
      <div class="action-title">Not Forged Yet</div>
      <div class="next-level">${def.name} <span class="arrow">Tier ${def.tier}</span></div>
      ${banner(view.result)}
      <div class="failure-note">This pickaxe is not in your inventory yet. Forge it at the <b>Crafting Table</b> in the sanctuary (press <b>E</b> at the table), then bring it here to refine.</div>
      <button class="btn-refine" type="button" disabled>Not forged — visit the Crafting Table</button>
      <div class="sub-action">Cost: ${formatNumber(def.gold)} gold and ${def.recipe.map(([k, n]) => `${n} ${ITEM_DEFS[k]?.name ?? k}`).join(', ')}.</div>`;
  } else if (maxed) {
    action = `
      <div class="action-title">Refinement Complete</div>
      <div class="next-level">Peak Form <span class="arrow">awakened</span></div>
      <div class="rate-header"><span>Awakened state</span><span class="rate-big safe">+9</span></div>
      ${banner(view.result)}
      <div class="failure-note">This ${isSword ? 'blade' : 'pickaxe'} glows with awakened light. ${isSword ? 'Slashes leave a golden trail and hit harder than ever.' : 'Swings mine a 2×2 area and double ore drops.'}</div>
      <button class="btn-refine awake-btn" type="button" disabled>Awakened — Peak Refinement</button>
      <div class="sub-action">Spend your gold on attunement at Elara's orb bench.</div>`;
  } else {
    // Pickaxes gain mining speed every level, never break power; weapons gain the damage curve.
    let nextText: string;
    if (isSword) {
      nextText = `Stat bonus: +${curBonus}% → <b style="color:#ffe1a3">+${nextBonus}%</b>${lvl + 1 === 9 ? ' and the weapon awakens.' : lvl + 1 === 6 ? ' (steep curve begins).' : '.'}`;
    } else {
      const def = PICKAXE_DEFS[pickId!];
      const curPwr = def.power + Math.floor(lvl / 3);
      const nextPwr = def.power + Math.floor((lvl + 1) / 3);
      nextText = `Mining speed: +${lvl * 6}% → <b style="color:#ffe1a3">+${(lvl + 1) * 6}%</b>${nextPwr > curPwr ? ` · Power ${curPwr} → <b style="color:#ffe1a3">${nextPwr}</b>` : ''}${lvl + 1 === 9 ? ' and the pickaxe awakens (2×2 digs, ×2 ore).' : '.'}`;
    }
    action = `
      <div class="action-title">Next Refinement</div>
      <div class="next-level">+${lvl} <span class="arrow">→</span> +${lvl + 1} ${lvl + 1 === 9 ? '<span class="lvl-pill awake">AWAKENING</span>' : ''}</div>
      <div class="rate-header">
        <span>Success rate</span>
        <span class="rate-big ${risky ? 'risky' : 'safe'}">${ratePct}%</span>
      </div>
      <div class="mini-progress ${risky ? 'risky' : ''}"><i style="width:${ratePct}%"></i></div>
      <div class="cost-list">
        <div class="cost-row">
          <span class="cost-name">${ICONS.stone} Refinement Stones</span>
          <span class="${res.stones >= step!.stones ? 'ok' : 'lack'}">${res.stones} / ${step!.stones}</span>
        </div>
        <div class="cost-row">
          <span class="cost-name">${ICONS.gold} Gold</span>
          <span class="${res.gold >= step!.gold ? 'ok' : 'lack'}">${formatNumber(res.gold)} / ${formatNumber(step!.gold)}</span>
        </div>
      </div>
      <div class="failure-note">${failureText}<br/><span style="color:#86a3ae">${nextText}</span></div>
      ${banner(view.result)}
      <button class="btn-refine ${lvl + 1 === 9 && canAfford ? 'awake-btn' : ''}" type="button" data-action="refine" ${canAfford ? '' : 'disabled'}>${canAfford ? `Refine to +${lvl + 1}` : 'Not enough materials'}</button>
      <div class="sub-action">
        <button class="link-btn" type="button" data-action="buy-stone" ${res.gold >= STONE_PRICE ? '' : 'disabled'}>Buy Refinement Stone — ${STONE_PRICE} gold</button>
        <br/>Bloomlings in the wilds drop Refinement Stones. Kaelen always keeps a few behind the anvil.
      </div>`;
  }

  return `
    <div class="refine-grid">
      <div class="item-pick">
        <div class="pick-group-title">Weapons</div>
        ${weaponCards}
        <div class="pick-group-title">Pickaxe Tiers</div>
        ${pickCards}
        <div class="quote-card">
          <b>Kaelen, the Ashen Smith</b>
          &ldquo;${quote}&rdquo;
        </div>
      </div>
      ${isSword ? swordShowcase(game, weaponId ?? activeItem.id as WeaponId) : pickShowcase(game, pickId!)}
      <div class="action-card">${action}</div>
    </div>`;
}

function attuneTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const sword = state.sword;
  const prefix = sword.affixes.prefix;
  const suffix = sword.affixes.suffix;
  const bothFull = !!prefix && !!suffix;
  const empty = !prefix && !suffix;

  // The Corrupted Orb wakes only after The Shattering (GDD §7.3).
  const benchOrbs = state.flags.shattering ? ORB_ORDER : ORB_ORDER.filter((o) => o !== 'corrupted');
  const orbCards = benchOrbs.map((orb) => {
    const info = ORB_INFO[orb];
    const count = state.orbs[orb];
    let blocked = false;
    if (count <= 0) blocked = true;
    if (orb === 'augmentation' && bothFull) blocked = true;
    if (orb === 'scouring' && empty) blocked = true;
    if (orb === 'exalted' && prefix?.god) blocked = true;
    if (orb === 'corrupted' && prefix?.cosmic && suffix?.cosmic) blocked = true;
    return `
      <div class="orb-card ${orb === 'corrupted' ? 'corrupt-card' : ''}">
        ${ICONS[`orb${orb.charAt(0).toUpperCase() + orb.slice(1)}`] ?? ICONS.orb}
        <div>
          <div class="orb-name">${info.name} <span class="orb-count">×${count}</span></div>
          <div class="orb-effect">${info.effect}</div>
        </div>
        <button class="btn btn-ghost btn-small" type="button" data-action="orb" data-orb="${orb}" ${blocked ? 'disabled' : ''}>Apply</button>
      </div>`;
  }).join('');

  return `
    <div class="attune-grid">
      ${swordShowcase(game)}
      <div class="orb-panel">
        <div>
          <div class="box-title">${ICONS.orb} Elara's Orb Bench</div>
          <div class="box-sub" style="margin-bottom:0">Spend currency orbs to rewrite the affixes on your equipped weapon (${sword.name}). Select another weapon on the hotbar to attune that one. Prefixes lean offensive, suffixes grant utility. Orbs drop from forest creatures and the Warden.</div>
        </div>
        ${banner(view.result)}
        <div class="orb-list">${orbCards}</div>
        ${state.flags.shattering ? `
        <div class="corrupt-row">
          <button class="btn ${state.resources.gold >= CORRUPTED_ORB_PRICE ? 'btn-gold' : 'btn-ghost'} btn-small" type="button" data-action="buy-corrupted" ${state.resources.gold >= CORRUPTED_ORB_PRICE ? '' : 'disabled'}>${ICONS.gold} Buy Corrupted Orb — ${formatNumber(CORRUPTED_ORB_PRICE)} gold</button>
          <span class="corrupt-note">Elara's corruption has advanced since The Shattering. Each Corrupted Orb grants a cosmic God Stat, and has a ${Math.round(CORRUPTED_DESTROY_CHANCE * 100)}% chance to destroy the weapon.</span>
        </div>` : ''}
        <div class="failure-note" style="margin-top:2px">
          <b>Elara, the Void-Weaver:</b> &ldquo;${state.flags.shattering ? 'The seal is open. The Cosmos leaks into every thread I weave — and it wants a price. Give it your blade, or give it your gold.' : 'I stared into the Astral Scar so your blade would not have to. Choose an orb.'}&rdquo;
        </div>
      </div>
    </div>`;
}

function soulsTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const res = state.resources;
  const srcCls: WeaponClass = view.soulSource ?? 'melee';
  let dstCls: WeaponClass = view.soulTarget ?? (srcCls === 'ranged' ? 'magic' : 'ranged');
  if (dstCls === srcCls) dstCls = srcCls === 'ranged' ? 'magic' : 'ranged';
  const src = game.getClassMastery(srcCls);
  const dst = game.getClassMastery(dstCls);
  const srcName = WEAPON_CLASS_BY_ID[srcCls].name;
  const dstName = WEAPON_CLASS_BY_ID[dstCls].name;
  const maxLevels = Math.max(0, src.level - 1);
  const rawPick = view.soulLevels ?? 1;
  // A chosen amount larger than the spare levels (for example after a transfer) acts as "all spare",
  // so the buttons always show exactly one selected amount.
  const allSpare = rawPick === 0 || (maxLevels > 0 && rawPick > maxLevels);
  const levels = maxLevels <= 0 ? 0 : allSpare ? maxLevels : Math.max(1, Math.min(rawPick, maxLevels));

  const classBtn = (c: WeaponClass, role: 'source' | 'target'): string => {
    const cm = game.getClassMastery(c);
    const active = role === 'source' ? c === srcCls : c === dstCls;
    const disabled = role === 'source' && cm.level <= 1;
    return `<button class="soul-class-btn ${active ? 'active' : ''}" type="button" data-action="soul-${role}" data-class="${c}" ${disabled ? 'disabled' : ''}>
      <span>${WEAPON_CLASS_BY_ID[c].name}</span><small>Lv ${cm.level} · ${availablePoints(cm)} pts</small></button>`;
  };

  const xp = levels > 0 ? masteryXpForLevels(src.level - levels, src.level) : 0;
  const cost = soulTransferCost(Math.max(1, xp));
  const gained = Math.floor(xp * (1 - SOUL_TRANSFER_TAX));
  const dstNext = masteryAtXp(masteryTotalXp(dst) + gained);
  // Preview the source after the transfer: the bar is re-normalized and over-spent ranks are unlearned.
  const preview = { ...src, ranks: { ...src.ranks } };
  const keptXp = src.xp;
  const nextSrc = masteryAtXp(masteryXpForLevels(1, src.level - levels) + keptXp);
  const srcNextLevel = levels > 0 ? nextSrc.level : src.level;
  preview.level = srcNextLevel;
  const refunded = levels > 0 ? trimSkillRanks(srcCls, preview) : 0;
  const canAfford = levels > 0 && state.orbs.soulPrism >= cost.prisms && res.aetherDust >= cost.dust && res.gold >= cost.gold;
  const amountBtn = (label: string, value: number, active: boolean, disabled: boolean): string =>
    `<button class="soul-amount ${active ? 'active' : ''}" type="button" data-action="soul-amount" data-levels="${value === 0 ? 'max' : value}" ${disabled ? 'disabled' : ''}>${label}</button>`;

  return `
    <div class="souls-panel">
      <div class="card-box">
        <div class="box-title">${ICONS.soul} Soul Transference <span class="station-tag">The Nameless Medium</span></div>
        <div class="box-sub">The Medium moves Mastery levels from one weapon class to another and keeps <b>25%</b> of the XP as a toll. The source class loses the chosen levels, and any skill ranks that no longer fit are unlearned (their points are refunded). The target class gains 75% of that XP. A class never gives away its last level (Lv 1 stays).</div>
        ${banner(view.result)}
        <div class="souls-cols">
          <div>
            <div class="souls-col-title">Take from (source)</div>
            <div class="souls-classes">${WEAPON_CLASSES.map((c) => classBtn(c.id, 'source')).join('')}</div>
          </div>
          <div>
            <div class="souls-col-title">Give to (target)</div>
            <div class="souls-classes">${WEAPON_CLASSES.map((c) => classBtn(c.id, 'target')).join('')}</div>
          </div>
        </div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.mastery} The Transfer</div>
        ${maxLevels <= 0 ? `<div class="failure-note">${srcName} Mastery is Lv 1. It has no levels to give — earn ${srcName} XP with a ${srcName} weapon first, or pick another source.</div>` : `
        <div class="soul-amounts">
          <span class="souls-col-title" style="margin:0 4px 0 0">Give up:</span>
          ${amountBtn('1 level', 1, !allSpare && levels === 1, false)}
          ${amountBtn('5 levels', 5, !allSpare && levels === 5, maxLevels < 5)}
          ${amountBtn(`All spare (${maxLevels})`, 0, allSpare, false)}
        </div>
        <div class="soul-summary">
          <b>${srcName}</b> Lv ${src.level} → <b>Lv ${srcNextLevel}</b>${refunded > 0 ? ` · ${refunded} skill rank${refunded === 1 ? '' : 's'} unlearned` : ''}<br/>
          <b>${dstName}</b> Lv ${dst.level} → <b>Lv ${dstNext.level}</b> (+${formatNumber(gained)} XP; ${formatNumber(xp)} moved, 25% toll)<br/>
          <span style="color:#8fa9b5">${refunded > 0 ? `${srcName} points are refunded to spend at the Crafting Table. ` : ''}${dstNext.level > dst.level ? `${dstName} gains ${dstNext.level - dst.level} level${dstNext.level - dst.level === 1 ? '' : 's'} and skill point${dstNext.level - dst.level === 1 ? '' : 's'}.` : `${dstName} does not gain a full level yet.`}</span>
        </div>
        <div class="cost-list">
          <div class="cost-row"><span class="cost-name">${ICONS.soul} Prisms of Souls</span><span class="${state.orbs.soulPrism >= cost.prisms ? 'ok' : 'lack'}">${state.orbs.soulPrism} / ${cost.prisms}</span></div>
          <div class="cost-row"><span class="cost-name">${ITEM_DEFS.aetherDust ? (ICONS[ITEM_DEFS.aetherDust.icon] ?? ICONS.orb) : ICONS.orb} Aether Dust</span><span class="${res.aetherDust >= cost.dust ? 'ok' : 'lack'}">${res.aetherDust} / ${cost.dust}</span></div>
          <div class="cost-row"><span class="cost-name">${ICONS.gold} Gold</span><span class="${res.gold >= cost.gold ? 'ok' : 'lack'}">${formatNumber(res.gold)} / ${formatNumber(cost.gold)}</span></div>
        </div>
        <button class="btn ${canAfford ? 'btn-gold' : 'btn-ghost'}" type="button" data-action="soul-transfer" ${canAfford ? '' : 'disabled'}>${canAfford ? `Transfer ${levels} level${levels === 1 ? '' : 's'}` : 'Not enough materials'}</button>
        <div class="sub-action">Costs scale with the XP moved: 1 Prism of Souls, 4 Aether Dust and 50 gold per 1,000 XP (rounded up). Prisms of Souls drop rarely from creatures and are guaranteed from the Deepstone Golem, the Warden, the Desert King and the World Engine.</div>`}
        <div class="failure-note" style="margin-top:9px">
          <b>The Nameless Medium:</b> &ldquo;${state.flags.shattering ? 'The sky is open now. Your memories still carry weight — give me some, and I will give them a new shape.' : 'You have learned many ways to fight. Give me the weight of one, and I will bind it to another.'}&rdquo;
        </div>
      </div>
    </div>`;
}

const CLASS_ICONS: Record<WeaponClass, string> = {
  melee: ICONS.sword,
  ranged: ICONS.arrow,
  magic: ICONS.orb,
  summoner: ICONS.herb,
  rogue: ICONS.thruster,
  tinkerer: ICONS.gear,
};

function tableTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const res = state.resources;
  const activeCls = game.weaponClass();
  const free = game.cheats.freeCraft;
  const selCls: WeaponClass = view.skillClass ?? activeCls;
  const classCards = WEAPON_CLASSES.map((c) => {
    const defs = WEAPON_IDS.map((id) => WEAPON_DEFS[id]).filter((d) => d.class === c.id);
    const cards = defs.map((def) => {
      const equipped = state.sword.id === def.id;
      const forged = game.ownsWeapon(def.id);
      const canAfford = free || (res.gold >= def.gold && def.recipe.every(([k, n]) => res[k] >= n));
      const chips = def.recipe.map(([k, n]) => {
        const idef = ITEM_DEFS[k];
        const have = res[k] ?? 0;
        return `<span class="ing ${have >= n ? 'ok' : 'lack'}" title="${idef.desc}">${ICONS[idef.icon] ?? ICONS.orb}<span>${idef.name} <small>${have}/${n}</small></span></span>`;
      }).join('');
      const goldChip = `<span class="ing ${res.gold >= def.gold ? 'ok' : 'lack'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${def.gold}</small></span></span>`;
      const kindLabel = def.kind === 'shot' ? 'Shot' : def.kind === 'minion' ? 'Minion' : def.kind === 'turret' ? 'Turret' : 'Swing';
      return `
        <div class="wt-card ${equipped ? 'equipped' : ''}">
          <div class="wt-card-head">
            <span class="wt-sub">${def.subtype}</span>
            <span class="wt-dmg">${kindLabel} ${Math.round(def.baseDamage)} · ${def.baseSpeed.toFixed(2)}s</span>
          </div>
          <div class="wt-name">${def.name}${equipped ? ' <span class="tag">Equipped</span>' : forged ? ' <span class="tag">Forged</span>' : ''}</div>
          <div class="wt-desc">${def.description}</div>
          <div class="wt-mech">${def.mechanic}</div>
          <div class="recipe-costs">${chips}${goldChip}</div>
          <button class="btn ${forged || !canAfford ? 'btn-ghost' : 'btn-gold'} btn-small wt-btn" type="button" data-action="craft-weapon" data-weapon="${def.id}" ${forged || !canAfford ? 'disabled' : ''}>${forged ? (equipped ? 'Equipped' : 'Forged') : 'Forge'}</button>
        </div>`;
    }).join('');
    return `
      <div class="wt-class">
        <div class="wt-class-head">${CLASS_ICONS[c.id]}<b>${c.name}</b><small>${c.fantasy}</small></div>
        <div class="wt-cards">${cards}</div>
      </div>`;
  }).join('');

  // Pickaxe tiers: each forged pickaxe becomes a real tool item and keeps its own refinement.
  const pickaxeCards = PICKAXE_IDS.map((id) => {
    const def = PICKAXE_DEFS[id];
    const owned = game.ownsPickaxe(id);
    const canAfford = free || (res.gold >= def.gold && def.recipe.every(([k, n]) => res[k] >= n));
    const chips = def.recipe.map(([k, n]) => {
      const idef = ITEM_DEFS[k];
      const have = res[k] ?? 0;
      return `<span class="ing ${have >= n ? 'ok' : 'lack'}" title="${idef.desc}">${ICONS[idef.icon] ?? ICONS.orb}<span>${idef.name} <small>${have}/${n}</small></span></span>`;
    }).join('');
    const goldChip = `<span class="ing ${res.gold >= def.gold ? 'ok' : 'lack'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${def.gold}</small></span></span>`;
    return `
      <div class="tool-card ${owned ? 'owned' : ''}">
        <div class="tool-head">
          <span class="tool-icon">${ICONS[def.icon] ?? ICONS.pickaxe}</span>
          <div class="tool-head-text">
            <div class="tool-tier">Tier ${def.tier} Pickaxe</div>
            <div class="tool-name">${def.name}${owned ? ' <span class="tag">Forged</span>' : ''}</div>
          </div>
        </div>
        <div class="tool-stats">PWR ${def.power} · ${def.time.toFixed(2)}s per block</div>
        <div class="tool-desc">Mines: ${def.mines}.</div>
        ${owned ? '' : `<div class="recipe-costs">${chips}${goldChip}</div>`}
        <button class="btn ${owned || !canAfford ? 'btn-ghost' : 'btn-gold'} btn-small wt-btn" type="button" data-action="craft-pickaxe" data-pickaxe="${def.id}" ${owned || !canAfford ? 'disabled' : ''}>${owned ? 'Forged' : 'Forge'}</button>
      </div>`;
  }).join('');

  const m = game.getClassMastery(selCls);
  const need = masteryXpForLevel(m.level);
  const xpPct = Math.min(100, (m.xp / need) * 100);
  const avail = availablePoints(m);
  const tree = SKILL_TREES[selCls];
  const clsDef = WEAPON_CLASS_BY_ID[selCls];
  const classTabs = WEAPON_CLASSES.map((c) => {
    const cm = game.getClassMastery(c.id);
    const active = c.id === selCls;
    return `<button class="skill-class-btn ${active ? 'active' : ''}" type="button" data-action="skill-class" data-class="${c.id}">${c.name}<small>Lv ${cm.level} · ${availablePoints(cm)} pts</small></button>`;
  }).join('');
  const nodes = tree.map((n) => {
    const rank = rankOf(m, n.id);
    const unlocked = isNodeUnlocked(selCls, m, n);
    const maxed = rank >= n.maxRank;
    const canBuy = unlocked && !maxed && avail > 0;
    const stateCls = maxed ? 'maxed' : rank > 0 ? 'owned' : unlocked ? (avail > 0 ? 'ready' : 'open') : 'locked';
    const reqName = tree.find((s) => s.id === n.req)?.name ?? 'earlier node';
    const label = maxed ? 'Maxed' : !unlocked ? `Needs ${reqName}` : rank > 0 ? `Rank up · 1 pt` : 'Learn · 1 pt';
    return `
      <div class="skill-node ${stateCls} ${n.keystone ? 'keystone' : ''}" style="grid-row:${n.tier};grid-column:${n.col + 1}">
        <div class="skill-node-top">
          <span class="skill-tier">Tier ${n.tier}${n.keystone ? ' · Keystone' : ''}</span>
          <span class="skill-rank">${rank}/${n.maxRank}</span>
        </div>
        <div class="skill-name">${n.name}</div>
        <div class="skill-desc">${n.desc}</div>
        <button class="btn ${canBuy ? 'btn-gold' : 'btn-ghost'} btn-small" type="button" data-action="allocate-skill" data-class="${selCls}" data-node="${n.id}" ${canBuy ? '' : 'disabled'}>${label}</button>
      </div>`;
  }).join('');

  return `
    <div class="table-wrap">
      ${banner(view.result)}
      <div class="card-box">
        <div class="box-title">${ICONS.anvil} Forge Weapons <span class="station-tag">Crafting Table</span></div>
        <div class="box-sub">All 13 weapon types of the six GDD classes. Forging a weapon equips it as your active weapon (hotbar "sword" slot) at +0 with empty affix slots. Refine it at Kaelen's anvil and attune it at Elara's loom.</div>
        <div class="wt-grid">${classCards}</div>
      </div>
      <div class="card-box" style="margin-top:11px">
        <div class="box-title">${ICONS.pickaxe} Forge Pickaxes <span class="station-tag">Crafting Table</span></div>
        <div class="box-sub">Five pickaxe tiers, from Copper to Ignis. You keep every pickaxe you forge, and each one keeps its own +0→+9 refinement at Kaelen's anvil. A pickaxe breaks blocks up to its Power: Copper (2) breaks surface ores, Iron (3) Deepstone, Obsidian and Corestone, Astral (4) Star Metal and Abyssal Ore, Star Metal (5) Ignis Ore, and Ignis (6) Demon Brick. Each new pickaxe goes to the first empty hotbar slot.</div>
        <div class="tool-grid">${pickaxeCards}</div>
      </div>
      <div class="card-box" style="margin-top:11px">
        <div class="box-title">${ICONS.mastery} Weapon Skill Trees <span class="station-tag">Passive · 6 classes</span></div>
        <div class="box-sub">Every weapon class has its own mastery level and passive tree. You earn 1 skill point for each mastery level above 1. Equip a weapon of the class to earn XP for it.</div>
        <div class="skill-class-row">${classTabs}</div>
        <div class="skill-head">
          <div>
            <span class="mastery-level">${clsDef.name} Mastery · Lv ${m.level}</span>
            <div class="box-sub" style="margin:2px 0 0">${clsDef.playstyle}</div>
          </div>
          <span class="skill-points">${avail} skill point${avail === 1 ? '' : 's'} available</span>
        </div>
        <div class="xp-bar"><i style="width:${xpPct}%"></i></div>
        <div class="xp-meta">
          <span>${m.xp} / ${need} XP</span>
          <span>+${Math.round(masteryBonusFor(m.level) * 100)}% class damage</span>
        </div>
        <div class="skill-tree">${nodes}</div>
      </div>
    </div>`;
}

function craftTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const res = state.resources;
  const flags = state.flags;
  const free = game.cheats.freeCraft;
  const haveGears = res.gears >= RECIPE.gears;
  const haveWood = res.wood >= RECIPE.wood;
  const haveStar = res.fallenStars >= RECIPE.fallenStars;
  const haveSeal = res.wardenSeal >= RECIPE.wardenSeal;
  const canForge = (free || (haveGears && haveWood && haveStar && haveSeal)) && res.awakening < 1 && !flags.wardenDefeated;
  const mastery = game.weaponMastery();
  const need = masteryXpForLevel(mastery.level);
  const xpPct = Math.min(100, (mastery.xp / need) * 100);
  const minutes = Math.floor(state.playTime / 60);
  const seconds = Math.floor(state.playTime % 60);

  const forgeLabel = flags.wardenDefeated
    ? 'The Warden has already fallen'
    : res.awakening > 0
      ? 'Forged — use it from the hotbar (LMB)'
      : canForge ? 'Forge Warden\'s Awakening' : 'Not enough materials';
  const forgeDisabled = flags.wardenDefeated || res.awakening > 0 || !canForge;

  // Engine Sigil: the endgame summon for The World Engine, open once the Desert King has fallen.
  const engineItemsOk = free || (res.ignisOre >= ENGINE_RECIPE.ignisOre
    && res.abyssalOre >= ENGINE_RECIPE.abyssalOre
    && res.prismShards >= ENGINE_RECIPE.prismShards
    && res.gold >= ENGINE_RECIPE.gold);
  const engineCanForge = flags.desertKingDefeated && !flags.worldEngineDefeated
    && res.engineSigil < 1 && engineItemsOk;
  const engineLabel = !flags.desertKingDefeated
    ? 'Fell the Desert King first'
    : flags.worldEngineDefeated
      ? 'The World Engine is silent'
      : res.engineSigil > 0
        ? 'Forged — use it from the hotbar (LMB)'
        : engineCanForge ? 'Forge Engine Sigil' : 'Not enough materials';
  const engineDisabled = !flags.desertKingDefeated || flags.worldEngineDefeated || res.engineSigil > 0 || !engineItemsOk;
  const engineCard = flags.desertKingDefeated ? `
        <div class="card-box">
          <div class="box-title">${ICONS.engine} Engine Sigil</div>
          <div class="box-sub">The key to the Core. Put it on the hotbar, select it and press <b>LMB</b> anywhere in the world to summon <b>The World Engine</b>. Its fall breaks the seal that holds the sky together.</div>
          <div class="recipe-result">
            ${ICONS.engine}
            <div>
              <b>Engine Sigil</b>
              <span>${res.engineSigil > 0 ? 'In your inventory — select it on the hotbar and press LMB to summon the Engine.' : 'Summons The World Engine anywhere in the world. Used up when it summons.'}</span>
            </div>
          </div>
          <div class="recipe-row">
            <span class="ing ${res.ignisOre >= ENGINE_RECIPE.ignisOre ? 'ok' : 'lack'}">${ICONS.ignis}<span>Ignis Ore <small>${res.ignisOre}/${ENGINE_RECIPE.ignisOre}</small></span></span>
            <span class="ing ${res.abyssalOre >= ENGINE_RECIPE.abyssalOre ? 'ok' : 'lack'}">${ICONS.abyssal}<span>Abyssal Ore <small>${res.abyssalOre}/${ENGINE_RECIPE.abyssalOre}</small></span></span>
            <span class="ing ${res.prismShards >= ENGINE_RECIPE.prismShards ? 'ok' : 'lack'}">${ICONS.prism}<span>Prismatic Shard <small>${res.prismShards}/${ENGINE_RECIPE.prismShards}</small></span></span>
            <span class="ing ${res.gold >= ENGINE_RECIPE.gold ? 'ok' : 'lack'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${formatNumber(ENGINE_RECIPE.gold)}</small></span></span>
          </div>
          ${banner(view.result)}
          <button class="btn-refine ${engineCanForge ? 'awake-btn' : ''}" type="button" data-action="craft-engine-sigil" ${engineDisabled ? 'disabled' : ''}>${engineLabel}</button>
          <div class="sub-action" style="margin-top:10px">Ignis Ore lies in the Core, Abyssal Ore in the Caverns, and Prismatic Shards in the Glassified dunes.</div>
        </div>` : '';

  // Forge Relics: permanent gear made from the new ores (one relic per material).
  const relicCards = RELICS.map((relic) => {
    const owned = hasRelic(state.relics, relic.id);
    const lackGold = res.gold < relic.gold;
    const lackItems = relic.cost.some(([k, n]) => res[k] < n);
    const disabled = owned || (!free && (lackGold || lackItems));
    const goldChip = `<span class="ing ${lackGold ? 'lack' : 'ok'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${formatNumber(relic.gold)}</small></span></span>`;
    const chips = relic.cost.map(([key, need]) => {
      const def = ITEM_DEFS[key];
      return `<span class="ing ${res[key] >= need ? 'ok' : 'lack'}" title="${def.desc}">${ICONS[def.icon] ?? ICONS.orb}<span>${def.name} <small>${res[key]}/${need}</small></span></span>`;
    }).join('');
    return `
      <div class="relic-card ${owned ? 'owned' : ''}">
        <div class="relic-icon">${ICONS[relic.icon] ?? ICONS.orb}</div>
        <div class="relic-main">
          <div class="relic-name">${relic.name} <span class="relic-source">${relic.source}</span></div>
          <div class="relic-effect">${relic.effect}</div>
          <div class="relic-flavor">${relic.flavor}</div>
          ${owned ? '' : `<div class="recipe-costs">${chips}${goldChip}</div>`}
        </div>
        <button class="btn ${owned || disabled ? 'btn-ghost' : 'btn-gold'} btn-small" type="button" data-action="forge-relic" data-relic="${relic.id}" ${disabled ? 'disabled' : ''}>${owned ? 'Forged' : 'Forge'}</button>
      </div>`;
  }).join('');

  return `
    <div class="craft-grid">
      <div>
        <div class="card-box">
          <div class="box-title">${ICONS.awakening} Warden's Awakening</div>
          <div class="box-sub">An ancient signal that wakes the machine beneath the roots. Put it on the hotbar, select it and press LMB anywhere in the world to summon the Overgrown Warden.</div>
          <div class="recipe-result">
            ${ICONS.awakening}
            <div>
              <b>Warden's Awakening</b>
              <span>${res.awakening > 0 ? 'In your inventory — select it on the hotbar and press LMB to summon the Warden.' : 'Summons the Overgrown Warden anywhere in the world. Used up when it summons.'}</span>
            </div>
          </div>
          <div class="recipe-row">
            <span class="ing ${haveGears ? 'ok' : 'lack'}">${ICONS.gear}<span>Ancient Gears <small>${res.gears}/${RECIPE.gears}</small></span></span>
            <span class="ing ${haveWood ? 'ok' : 'lack'}">${ICONS.wood}<span>Wood <small>${res.wood}/${RECIPE.wood}</small></span></span>
            <span class="ing ${haveStar ? 'ok' : 'lack'}">${ICONS.star}<span>Fallen Star <small>${res.fallenStars}/${RECIPE.fallenStars}</small></span></span>
            <span class="ing ${haveSeal ? 'ok' : 'lack'}">${ICONS.seal}<span>Warden's Seal <small>${res.wardenSeal}/${RECIPE.wardenSeal}</small></span></span>
          </div>
          ${banner(view.result)}
          <button class="btn-refine ${canForge ? 'awake-btn' : ''}" type="button" data-action="craft-awakening" ${forgeDisabled ? 'disabled' : ''}>${forgeLabel}</button>
          <div class="sub-action" style="margin-top:10px">Fell trees for wood and dig out gold-veined gear nodes. Fallen Stars lie far out in the Verdant wilds. The Warden's Seal waits in the Deepstone Vault chest, which opens when the Deepstone Golem falls.</div>
        </div>

        ${engineCard}

        <div class="card-box">
          <div class="box-title">${ICONS.plank} Field Supplies</div>
          <div class="box-sub">Turn spare wood into wooden platforms and campfires, vines into rope, and herbs into seeds for a home farm. Place with right-click; campfires heal you when you stand nearby and let you rest with <b>E</b>. Hang a rope on a block face, then hold <b>W</b> to climb and <b>S</b> to slide down. Seeds plant on Grass, Dirt or Mycelium (right-click); walk over a grown crop to harvest it.</div>
          <div class="quick-craft-row">
            <button class="btn btn-ghost btn-small" type="button" data-action="craft-planks" ${free || res.wood >= 4 ? '' : 'disabled'}>${ICONS.plank} Planks +8 <span style="color:var(--muted)">· 4 wood</span></button>
            <button class="btn btn-ghost btn-small" type="button" data-action="craft-campfire" ${free || res.wood >= 3 ? '' : 'disabled'}>${ICONS.campfire} Campfire +1 <span style="color:var(--muted)">· 3 wood</span></button>
            <button class="btn btn-ghost btn-small" type="button" data-action="craft-ropes" ${free || res.vines >= 1 ? '' : 'disabled'}>${ICONS.rope} Rope +1 <span style="color:var(--muted)">· 1 vine</span></button>
            <button class="btn btn-ghost btn-small" type="button" data-action="craft-seeds" data-seed="glowherb" ${free || res.glowherb >= 1 ? '' : 'disabled'}>${ICONS.seeds} Glowherb Seeds +2 <span style="color:var(--muted)">· 1 glowherb</span></button>
            <button class="btn btn-ghost btn-small" type="button" data-action="craft-seeds" data-seed="embercap" ${free || res.embercap >= 1 ? '' : 'disabled'}>${ICONS.spores} Ember Cap Spores +2 <span style="color:var(--muted)">· 1 ember cap</span></button>
          </div>
          <div class="sub-action" style="margin-top:10px;text-align:left">You carry ${res.planks} planks, ${res.campfires} campfire${res.campfires === 1 ? '' : 's'}, ${res.ropes} rope, ${res.vines} vine${res.vines === 1 ? '' : 's'}, ${res.glowherbSeeds} Glowherb Seed${res.glowherbSeeds === 1 ? '' : 's'} and ${res.embercapSpores} Ember Cap Spore${res.embercapSpores === 1 ? '' : 's'}.</div>
        </div>

      </div>

      <div>
        <div class="card-box">
          <div class="box-title">${ICONS.thruster} Mobility &amp; Gear</div>
          <div class="slot-mini-list">
            <div class="slot-mini">
              ${ICONS.boots}
              <div><b>Hermes Boots</b><span>Shift to dash. 0.24s of invulnerability — dash through bullets and lasers.</span></div>
              <span class="tag">Equipped</span>
            </div>
            <div class="slot-mini">
              ${ICONS.thruster}
              <div><b>Overgrown Thrusters</b><span>${state.hasThrusters ? 'Press Space in mid-air to double jump. Reaching the high platforms is now easy.' : 'Warden reward. Adds a second jump in mid-air.'}</span></div>
              <span class="tag ${state.hasThrusters ? '' : 'locked'}">${state.hasThrusters ? 'Equipped' : 'Locked'}</span>
            </div>
            <div class="slot-mini">
              ${ICONS.core}
              <div><b>Warden's Core</b><span>Trophy of the Verdant Expanse. Proof that the old seal is broken.</span></div>
              <span class="tag ${state.flags.wardenDefeated || res.cores > 0 ? '' : 'locked'}">${res.cores > 0 ? `×${res.cores}` : state.flags.wardenDefeated ? 'Claimed' : 'Locked'}</span>
            </div>
          </div>
        </div>

        <div class="card-box">
          <div class="mastery-head">
            <div class="box-title" style="margin-bottom:0">${ICONS.mastery} ${WEAPON_CLASS_BY_ID[game.weaponClass()].name} Mastery</div>
            <span class="mastery-level">Lv ${mastery.level}</span>
          </div>
          <div class="xp-bar"><i style="width:${xpPct}%"></i></div>
          <div class="xp-meta">
            <span>${mastery.xp} / ${need} XP</span>
            <span>+${Math.round(masteryBonusFor(mastery.level) * 100)}% class damage</span>
          </div>
          <div class="box-sub" style="margin:9px 0 0">Kills with the equipped weapon class grant its Mastery XP; the Warden grants +500 XP and the Desert King +800 XP to the equipped class. Each level adds +2% class damage and 1 skill point for the Crafting Table skill trees. ${state.enemiesKilled} creature${state.enemiesKilled === 1 ? '' : 's'} felled · ${minutes}m ${seconds.toString().padStart(2, '0')}s in the wilds.</div>
        </div>

        <div class="card-box">
          <div class="box-title">${ICONS.crest} World Thread</div>
          <div class="box-sub" style="margin-bottom:6px"><b style="color:${flags.glassification ? '#9ff4ff' : flags.bloom ? '#ff9be0' : '#ffe2a0'}">${flags.glassification ? 'The Glassification' : flags.bloom ? 'The Bloom' : 'The Slumber'}</b></div>
          <div class="box-sub" style="margin-bottom:0">${flags.glassification
            ? 'Scorched Sands has turned to living glass. Prismatic Shards rise from the dunes, sandstone veins shine under the surface, and glass-touched creatures answer sword hits with a glass shard. Forge the Prismatic Crown from Living Glass and Prismatic Shards — the World Thread is complete.'
            : flags.bloom
              ? 'The Verdant Expanse has mutated. Blossoms glow on every hill, new Bloomling creatures roam the wilds, and the sky is warmer. Forge the four outer-biome relics, then wake the Desert King at the Sun Throne in Scorched Sands.'
              : 'The Overgrown Warden sleeps in its ancient seal, waiting to be summoned by Warden\'s Awakening. Waking it will change the forest forever.'}</div>
        </div>
      </div>
    </div>

    <div class="card-box relic-box">
      <div class="box-title">${ICONS.starMetal} Forge Relics <span class="station-tag">${state.relics.length}/${RELICS.length} forged</span></div>
      <div class="box-sub">Relic accessories forged from the ores of the four outer biomes, the Zenith, the Caverns, the Core and the Glassified Scorched Sands. A new relic goes into a free accessory slot on the right of your inventory; a relic gives its bonus only while it sits in a slot. Click a relic in your pack, then click a slot to wear it.</div>
      ${banner(view.relicResult ?? null)}
      <div class="relic-list">${relicCards}</div>
    </div>`;
}

function provisionsTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const res = state.resources;
  const cap = bagCapacity(state.bag);
  const used = packUsed(state.pack, cap);
  const overflow = packOverflow(state.pack, cap);
  const packLabel = `${used}/${cap} slots${overflow > 0 ? ` (+${overflow} over)` : ''}`;

  const recipeCard = (recipe: ProvisionRecipe): string => {
    const free = game.cheats.freeCraft;
    const lacking = !free && recipe.cost.some(([k, n]) => res[k] < n);
    const costChips = recipe.cost.map(([key, need]) => {
      const def = ITEM_DEFS[key];
      const ok = res[key] >= need;
      return `<span class="ing ${ok ? 'ok' : 'lack'}" title="${def.desc}">${ICONS[def.icon] ?? ICONS.orb}<span>${def.name} <small>${res[key]}/${need}</small></span></span>`;
    }).join('');
    const verb = recipe.kind === 'cook' ? 'Cook' : 'Brew';
    const stationIcon = recipe.kind === 'cook' ? ICONS.pot : ICONS.alembic;
    return `
      <div class="recipe-card">
        <div class="recipe-icon">${ICONS[recipe.icon] ?? ICONS.orb}</div>
        <div class="recipe-main">
          <div class="recipe-name">${recipe.name} <span class="orb-count">×${res[recipe.id]}</span></div>
          <div class="recipe-effect">${recipe.effect}</div>
          <div class="recipe-flavor">${recipe.flavor}</div>
          <div class="recipe-costs">${costChips}</div>
        </div>
        <button class="btn ${lacking ? 'btn-ghost' : 'btn-gold'} btn-small" type="button" data-action="cook" data-recipe="${recipe.id}" ${lacking ? 'disabled' : ''}>${stationIcon}${verb}</button>
      </div>`;
  };
  const cook = PROVISION_RECIPES.filter((r) => r.kind === 'cook').map(recipeCard).join('');
  const brew = PROVISION_RECIPES.filter((r) => r.kind === 'brew').map(recipeCard).join('');

  const homeCard = (recipe: HomeRecipe): string => {
    let owned = false;
    let blocked = '';
    if (recipe.id === 'satchel') owned = state.bag.satchel;
    if (recipe.id === 'backpack') {
      owned = state.bag.backpack;
      if (!state.bag.satchel) blocked = 'Craft the Leather Satchel first.';
    }
    const lackGold = res.gold < recipe.gold;
    const lackItems = recipe.cost.some(([k, n]) => res[k] < n);
    const disabled = owned || !!blocked || (!game.cheats.freeCraft && (lackGold || lackItems));
    const goldChip = recipe.gold > 0
      ? `<span class="ing ${lackGold ? 'lack' : 'ok'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${formatNumber(recipe.gold)}</small></span></span>`
      : '';
    const chips = recipe.cost.map(([key, need]) => {
      const def = ITEM_DEFS[key];
      return `<span class="ing ${res[key] >= need ? 'ok' : 'lack'}" title="${def.desc}">${ICONS[def.icon] ?? ICONS.orb}<span>${def.name} <small>${res[key]}/${need}</small></span></span>`;
    }).join('');
    const label = recipe.id === 'chest' ? 'Craft' : 'Upgrade';
    const canCraft = !owned && !disabled;
    return `
      <div class="home-card ${owned ? 'owned' : ''}">
        <div class="home-top">
          <div class="recipe-icon">${ICONS[recipe.icon] ?? ICONS.orb}</div>
          <div class="recipe-main">
            <div class="recipe-name">${recipe.name}</div>
            <div class="recipe-effect">${recipe.desc}</div>
            ${blocked ? `<div class="recipe-flavor warn">${blocked}</div>` : ''}
          </div>
        </div>
        ${owned ? '' : `<div class="recipe-costs">${chips}${goldChip}</div>`}
        <button class="btn ${canCraft ? 'btn-gold' : 'btn-ghost'} btn-small" type="button" data-action="home-craft" data-recipe="${recipe.id}" ${disabled ? 'disabled' : ''}>${owned ? 'Owned' : label}</button>
      </div>`;
  };
  const home = HOME_RECIPES.map(homeCard).join('');

  return `
    <div class="provisions-wrap">
      ${banner(view.result)}
      <div class="provisions-grid">
        <div class="card-box">
          <div class="box-title">${ICONS.pot} Cooking Pot <span class="station-tag">Cook</span></div>
          <div class="box-sub">Glowherb and Ember Cap regrow in the wilds and can be farmed at home from seeds (Crafting Table); Aether Dust drops from creatures. Put meals and elixirs on the hotbar from your inventory (I), then use them with LMB.</div>
          <div class="recipe-list">${cook}</div>
        </div>
        <div class="card-box">
          <div class="box-title">${ICONS.alembic} Alchemy Table <span class="station-tag">Brew</span></div>
          <div class="box-sub">Elixirs are short combat buffs. Active buffs show under your health bar with their timers.</div>
          <div class="recipe-list">${brew}</div>
        </div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.chest} Pack &amp; Storage <span class="station-tag">Pack ${packLabel}</span></div>
        <div class="box-sub">Each pack slot holds up to 99 items; tools use one slot each. Storage chests hold ${CHEST_SLOTS} slots and open with E. The hotbar adds 10 more slots.</div>
        <div class="home-list">${home}</div>
      </div>
    </div>`;
}

// Old Brine's fishing post: the angling trials, rod crafting, the fish buyer and fishing tips.
function fishingTab(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  const res = state.resources;
  const f = state.fishing;
  const free = game.cheats.freeCraft;
  const done = f.quest;
  const total = FISHING_QUESTS.length;

  // Quest card: the current trial, its targets and reward, or a note when all trials are done.
  let questCard = '';
  if (done >= total) {
    questCard = `
      <div class="card-box">
        <div class="box-title">${ICONS.fish} Angler's Trials <span class="station-tag">All ${total} done</span></div>
        <div class="box-sub">Old Brine tips his hat: "You have passed every trial. Keep fishing for gold, or chase a Moonfin for the story." You have landed ${formatNumber(f.totalCaught)} fish so far.</div>
      </div>`;
  } else {
    const q = FISHING_QUESTS[done];
    const met = fishingQuestMet(f);
    const targets = q.targets.map((t, i) => {
      const have = f.progress[i] ?? 0;
      const ok = have >= t.need;
      const def = t.kind === 'any' ? null : FISH_DEFS[t.kind];
      const label = def ? def.name : 'Any fish';
      const icon = def ? (ICONS[def.icon] ?? ICONS.fish) : ICONS.fish;
      return `<span class="fishing-target ${ok ? 'ok' : ''}">${icon}<span>${label} <small>${have}/${t.need}</small></span></span>`;
    }).join('');
    const orbText = q.orbs
      ? Object.entries(q.orbs).filter(([, n]) => (n ?? 0) > 0)
        .map(([k, n]) => `${n} ${k === 'soulPrism' ? 'Prism of Souls' : `${k} orb`}`).join(', ')
      : '';
    const reward = [
      `${formatNumber(q.gold)} gold`,
      q.stones > 0 ? `${q.stones} Refinement Stone${q.stones === 1 ? '' : 's'}` : '',
      orbText,
    ].filter(Boolean).join(' · ');
    questCard = `
      <div class="card-box">
        <div class="box-title">${ICONS.fish} Angler's Trials <span class="station-tag">Trial ${done + 1} / ${total}</span></div>
        <div class="fishing-quest-name">${q.title}</div>
        <div class="box-sub">${q.ask}</div>
        <div class="fishing-targets">${targets}</div>
        <div class="box-sub" style="margin-bottom:8px"><b>Reward:</b> ${reward}</div>
        <button class="btn ${met ? 'btn-gold' : 'btn-ghost'} btn-small" type="button" data-action="angler-claim" ${met ? '' : 'disabled'} style="width:100%;justify-content:center">${met ? 'Claim reward' : 'Catch the fish listed above'}</button>
      </div>`;
  }

  // Rods: the starter rod is already owned; better rods cost materials and need trials claimed.
  const rodCards = ROD_IDS.map((id) => {
    const def = ROD_DEFS[id];
    if (id === 'driftwoodRod') return '';
    const owned = res[def.id] > 0;
    const locked = done < def.questsNeeded;
    const lackGold = res.gold < def.gold;
    const lackItems = def.cost.some(([k, n]) => res[k] < n);
    const disabled = owned || locked || (!free && (lackGold || lackItems));
    const goldChip = `<span class="ing ${lackGold ? 'lack' : 'ok'}">${ICONS.gold}<span>Gold <small>${formatNumber(res.gold)}/${formatNumber(def.gold)}</small></span></span>`;
    const chips = def.cost.map(([key, need]) => {
      const d = ITEM_DEFS[key];
      return `<span class="ing ${res[key] >= need ? 'ok' : 'lack'}" title="${d.desc}">${ICONS[d.icon] ?? ICONS.orb}<span>${d.name} <small>${res[key]}/${need}</small></span></span>`;
    }).join('');
    const label = owned ? 'Owned' : locked ? `Needs ${def.questsNeeded} trials` : 'Craft';
    return `
      <div class="recipe-card">
        <div class="recipe-icon">${ICONS[def.icon] ?? ICONS.fish}</div>
        <div class="recipe-main">
          <div class="recipe-name">${def.name} <span class="orb-count">Tier ${def.tier}</span></div>
          <div class="recipe-effect">${def.desc}</div>
          ${locked && !owned ? `<div class="recipe-flavor fishing-rod-locked">Claim ${def.questsNeeded} angling trials first (${done}/${def.questsNeeded}).</div>` : `<div class="recipe-costs">${chips}${def.gold > 0 ? goldChip : ''}</div>`}
        </div>
        <button class="btn ${disabled ? 'btn-ghost' : 'btn-gold'} btn-small" type="button" data-action="angler-craft-rod" data-rod="${def.id}" ${disabled ? 'disabled' : ''}>${label}</button>
      </div>`;
  }).join('');
  const rodsOwned = ROD_IDS.filter((id) => res[id] > 0).length;

  // Fish carried in the pack and hotbar, with the gold Old Brine pays for them.
  let fishCount = 0;
  let fishGold = 0;
  const fishChips = FISH_IDS.map((id) => {
    const n = res[id];
    if (n <= 0) return '';
    const def = FISH_DEFS[id];
    fishCount += n;
    fishGold += def.value * n;
    return `<span class="ing" title="${def.desc}">${ICONS[def.icon] ?? ICONS.fish}<span>${def.name} ×${n} <small>${formatNumber(def.value * n)}g</small></span></span>`;
  }).join('');
  const fishList = fishCount > 0
    ? `<div class="fishing-sell-row">${fishChips}</div>`
    : '<div class="box-sub">You carry no fish right now. The Sanctuary Pond is right beside Old Brine.</div>';

  // Bait: one pack item of the chosen kind is spent on every cast.
  const bait = f.bait ?? 'none';
  const baitCards = BAIT_IDS.map((id) => {
    const def = BAIT_DEFS[id];
    const have = def.item ? res[def.item] : 0;
    const active = bait === id;
    const disabled = !active && !!def.item && have <= 0;
    const count = def.item ? ` <small>(${formatNumber(have)} in pack)</small>` : '';
    return `<button class="bait-card ${active ? 'active' : ''}" type="button" data-action="angler-bait" data-bait="${id}" ${disabled ? 'disabled' : ''}>
      <span class="bait-name">${def.name}${count}</span>
      <span class="bait-desc">${def.desc}</span>
    </button>`;
  }).join('');

  // Catch log: every species with its catch count and best weight.
  const logCards = FISH_IDS.map((id) => {
    const def = FISH_DEFS[id];
    const e = f.log?.[id];
    const caught = e?.caught ?? 0;
    const best = e?.best ?? 0;
    const color = FISH_RARITY_COLOR[def.rarity];
    const meta = caught > 0
      ? `Caught ×${formatNumber(caught)}${best > 0 ? ` · Best ${formatWeight(best)}${isBigCatch(def, best) ? ' ★' : ''}` : ''}`
      : 'Not caught yet';
    return `<div class="fish-log-card ${caught > 0 ? '' : 'unseen'}">
      <div class="fish-log-icon">${ICONS[def.icon] ?? ICONS.fish}</div>
      <div class="fish-log-main">
        <div class="fish-log-name" style="color:${color}">${def.name} <small>${FISH_RARITY_LABEL[def.rarity]}</small></div>
        <div class="fish-log-meta">${meta}</div>
      </div>
    </div>`;
  }).join('');
  const species = FISH_IDS.filter((id) => (f.log?.[id]?.caught ?? 0) > 0).length;

  return `
    <div class="fishing-wrap">
      ${banner(view.result)}
      <div class="provisions-grid">
        ${questCard}
        <div class="card-box">
          <div class="box-title">${ICONS.gold} Fish Buyer <span class="station-tag">${fishCount} fish · ${formatNumber(fishGold)}g</span></div>
          <div class="box-sub">Old Brine buys every fish in your pack and hotbar for its full value. Fish stored in chests stay in the chest.</div>
          ${fishList}
          <button class="btn ${fishCount > 0 ? 'btn-gold' : 'btn-ghost'} btn-small" type="button" data-action="angler-sell" ${fishCount > 0 ? '' : 'disabled'} style="width:100%;justify-content:center">${fishCount > 0 ? `Sell all fish (+${formatNumber(fishGold)} gold)` : 'Nothing to sell'}</button>
        </div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.herb ?? ICONS.fish} Bait <span class="station-tag">${bait === 'none' ? 'No bait' : BAIT_DEFS[bait].name}</span></div>
        <div class="box-sub">Pick a bait for your next casts. One item is taken from your pack each time you cast. When the bait runs out, casts go out without bait.</div>
        <div class="bait-list">${baitCards}</div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.fish} Catch Log <span class="station-tag">${species} / ${FISH_IDS.length} species</span></div>
        <div class="box-sub">Every species you have landed, with your best weight. Big catches sit near the top of a fish's weight range and are marked ★.</div>
        <div class="fish-log-grid">${logCards}</div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.rodWood} Rods <span class="station-tag">${rodsOwned} / ${ROD_IDS.length} owned</span></div>
        <div class="box-sub">Better rods bite faster, cast further, have a wider catch zone and hook rarer fish. You always keep your old rods.</div>
        <div class="recipe-list">${rodCards}</div>
      </div>
      <div class="card-box">
        <div class="box-title">${ICONS.fish} How to Fish</div>
        <ul class="fishing-how sub-action" style="text-align:left;margin:0;padding-left:18px">
          <li>Put a rod on the hotbar and select it. You start with a <b>Driftwood Rod</b> on slot 9.</li>
          <li>Hover water to check its reach, then press <b>LMB</b> to cast. The line flies to the bobber. Small nibbles dip the bobber before the real bite; when it plunges, press <b>LMB</b> or <b>Space</b> within about 1.6 seconds to hook the fish.</li>
          <li>In the reel minigame, hold <b>LMB</b> or <b>Space</b> to lift the gold zone and keep the fish inside it until the bar fills. Rare fish dart across the track. Legendary fish tire if you hold them in the zone. If the bar empties, the fish escapes. <b>Esc</b> lets it go.</li>
          <li>Bait helps: Glowherb speeds up bites, Ember Cap brings rarer fish, and Aether Dust does both and finds bigger fish. Fish also cook into Grilled Fish Skewer and Angler's Chowder at the Cooking Pot.</li>
          <li>Pools: the Sanctuary Pond, the Mire ponds (Fungal Mire), cavern lakes (below row 110) and the Endless Ocean at both ends of the world. You need a free inventory slot to land a fish.</li>
        </ul>
      </div>
    </div>`;
}

export function renderWorkshopHTML(game: Game, view: WorkshopViewState): string {
  const state = game.state;
  // Attunement always targets the equipped weapon, so the showcase reads the equipped weapon id.
  const attuneView: WorkshopViewState = view.tab === 'attune' ? { ...view, item: state.sword.id as WeaponId } : view;
  const body = view.tab === 'table' ? tableTab(game, view)
    : view.tab === 'refine' ? refineTab(game, view)
    : view.tab === 'attune' ? attuneTab(game, attuneView)
    : view.tab === 'craft' ? craftTab(game, view)
    : view.tab === 'souls' ? soulsTab(game, view)
    : view.tab === 'fishing' ? fishingTab(game, view)
    : provisionsTab(game, view);
  const title = view.tab === 'table' ? 'The Crafting Table'
    : view.tab === 'refine' ? 'The Ashen Anvil'
    : view.tab === 'attune' ? 'The Void Loom'
    : view.tab === 'craft' ? 'Forge &amp; Reckoning'
    : view.tab === 'souls' ? 'The Nameless Medium'
    : view.tab === 'fishing' ? 'Old Brine&#39;s Fishing Post'
    : 'Camp Provisions';
  const kicker = view.tab === 'fishing' ? 'Sanctuary Pond · Angler&#39;s Trials'
    : view.tab === 'provisions' ? 'Sanctuary Forge · Hearth & Pack'
    : view.tab === 'table' ? 'Sanctuary · Workbench'
    : view.tab === 'souls' ? 'Sanctuary · The Leyline'
    : 'Sanctuary Forge · Kaelen &amp; Elara';
  const sub = view.tab === 'fishing'
    ? 'Old Brine sets five angling trials, crafts better rods and buys every fish you catch. Better rods reach further, bite faster and hook rarer fish.'
    : view.tab === 'table'
    ? 'Forge any of the 13 weapon types or a pickaxe tier, and spend skill points in the six weapon-class skill trees. Every weapon and pickaxe you forge stays in your pack: a new weapon never replaces an old one.'
    : view.tab === 'refine'
    ? 'Refine your weapon or any pickaxe tier from +0 to +9. Levels +1 to +5 are safe; the last four steps risk a downgrade to +5. At +9, a weapon or pickaxe awakens.'
    : view.tab === 'attune'
      ? 'Rewrite your weapon\'s affixes with currency orbs. Prefixes are offensive; suffixes grant utility. Tiers are capped by item level.'
      : view.tab === 'craft'
        ? 'Craft the Warden\'s Awakening, forge relics from the new ores, review your mobility gear, and track your Melee Mastery and the state of the world.'
      : view.tab === 'souls'
        ? 'Soul Transference moves Mastery levels from one weapon class to another. The Nameless Medium keeps 25% of the XP as its toll.'
        : 'Cook meals at the Cooking Pot, brew elixirs at the Alchemy Table, and craft storage chests and pack upgrades.';
  return `
    <div class="overlay-panel workshop-panel">
      <div class="modal-head">
        <div>
          <div class="modal-kicker">${kicker}</div>
          <h2 class="modal-title">${title}</h2>
          <div class="modal-sub">${sub}</div>
        </div>
        <button class="modal-close" type="button" data-action="close-workshop" aria-label="Close workshop">${ICONS.close}</button>
      </div>
      <div class="tabs">
        ${view.fromAngler ? `<button class="tab ${view.tab === 'fishing' ? 'active' : ''}" type="button" data-action="tab" data-tab="fishing">${ICONS.fish} Fishing</button>` : ''}
        ${view.fromTable ? `<button class="tab ${view.tab === 'table' ? 'active' : ''}" type="button" data-action="tab" data-tab="table">${ICONS.anvil} Crafting Table</button>` : ''}
        <button class="tab ${view.tab === 'refine' ? 'active' : ''}" type="button" data-action="tab" data-tab="refine">${ICONS.anvil} Refinement</button>
        <button class="tab ${view.tab === 'attune' ? 'active' : ''}" type="button" data-action="tab" data-tab="attune">${ICONS.orb} Attunement</button>
        <button class="tab ${view.tab === 'craft' ? 'active' : ''}" type="button" data-action="tab" data-tab="craft">${ICONS.awakening} Crafting &amp; Mastery</button>
        <button class="tab ${view.tab === 'souls' ? 'active' : ''}" type="button" data-action="tab" data-tab="souls">${ICONS.soul} Souls</button>
        <button class="tab ${view.tab === 'provisions' ? 'active' : ''}" type="button" data-action="tab" data-tab="provisions">${ICONS.soup} Provisions</button>
        <span style="margin-left:auto;display:flex;align-items:center;gap:12px;font-size:11px;color:var(--muted);font-weight:700;padding-bottom:7px;white-space:nowrap">
          <span class="tab-currency">${ICONS.gold} ${formatNumber(state.resources.gold)}</span>
          <span class="tab-currency">${ICONS.stone} ${state.resources.stones}</span>
        </span>
      </div>
      <div class="workshop-body">${body}</div>
    </div>`;
}
