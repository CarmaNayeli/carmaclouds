/**
 * Current values during play (slots, resources, hit dice, limited uses) between
 * an IR and the character object a sheet saves. Shared by the Roll20 and Owlbear
 * sheets: they keep most values in their own fields, and what has no field there
 * (Lay on Hands, a feat's extra spell slot, a spell's uses) in `sheetPools`.
 */
import type { IRAction, IRAttribute, IRCharacter, ResetPeriod } from '../ir/types';

/** What is left of a pool with no field of its own. Counts while DiceCloud still says `from`. */
export interface SheetPool {
  left: number;
  from: number;
}

/** The parts of a sheet's character object that hold current values. */
export interface LiveSheet {
  spellSlots?: Record<string, any>;
  hitDice?: { current?: number; max?: number };
  resources?: { name?: string; variableName?: string; current?: number; max?: number }[];
  otherVariables?: Record<string, any>;
  sheetPools?: Record<string, SheetPool>;
}

/** How the host keeps an action's uses, or null when it doesn't have them. */
export type UsesOf = (action: IRAction) => { current: number; max: number } | null | undefined;

export const isPactSlot = (a: IRAttribute): boolean =>
  a.variableName === 'pactSlot' || (a.tags || []).includes('pactSpellSlot');

/** Hit points have their own place on a sheet; other health bars are pools. */
const HIT_POINTS = /^(hitPoints|hp|tempHP|temporaryHitPoints)$/i;

/** Anything with a current and a highest value that is spent and comes back. */
export function isPool(a: IRAttribute): boolean {
  if (!(a.total > 0)) return false;
  if (a.type === 'resource') return !/^spell level$/i.test(a.name.trim());
  if (a.type === 'hitDice') return true;
  // Without a level it isn't a slot for spells: DiceCloud keeps death saves this way.
  if (a.type === 'spellSlot') return (a.spellSlotLevel ?? 0) > 0 || isPactSlot(a);
  // Lay on Hands, a summon's HP. Not the choices some libraries keep in a health bar.
  return a.type === 'healthBar' && a.active && !HIT_POINTS.test(a.variableName) && !/^slot level/i.test(a.name.trim());
}

/** The character's own slots of each level; a feat's extra slot is a pool by itself. */
export function mainSlot(ir: IRCharacter, level: number | undefined): IRAttribute | undefined {
  return ir.attributes
    .filter((a) => a.type === 'spellSlot' && a.active && a.spellSlotLevel === level && !isPactSlot(a))
    .sort((a, b) => Number(/^slotLevel\d$/.test(b.variableName)) - Number(/^slotLevel\d$/.test(a.variableName)) || b.total - a.total)[0];
}

/** Hit dice in the order they're spent: biggest first. */
export function hitDicePools(ir: IRCharacter): IRAttribute[] {
  const size = (a: IRAttribute) => parseInt(String(a.hitDiceSize || '').replace(/\D/g, ''), 10) || 0;
  return ir.attributes
    .filter((a) => a.type === 'hitDice' && a.active && a.total > 0 && !/wildshape/i.test(a.variableName))
    .sort((a, b) => size(b) - size(a));
}

const resourceFor = (data: LiveSheet, a: IRAttribute) => (data.resources || [])
  .find((r) => a.variableName && r.variableName === a.variableName) || (data.resources || []).find((r) => r.name === a.name);

/** The sheet's own field for a pool: what it says now, and how to change it. Null: none. */
function field(data: LiveSheet, ir: IRCharacter, a: IRAttribute): { current: number; set: (next: number) => void } | null {
  const made = (current: unknown, set: (next: number) => void) =>
    (typeof current === 'number' && Number.isFinite(current) ? { current, set } : null);

  if (a.type === 'spellSlot' && a.active) {
    const slots = data.spellSlots;
    if (!slots) return null;
    if (isPactSlot(a)) return made(slots.pactMagicSlots, (next) => { slots.pactMagicSlots = next; });
    const n = a.spellSlotLevel;
    if (mainSlot(ir, n)?.id !== a.id) return null;
    const nested = slots[`level${n}`];
    return made(slots[`level${n}SpellSlots`] ?? nested?.current, (next) => {
      slots[`level${n}SpellSlots`] = next;
      slots[`level${n}SpellSlotsMax`] = slots[`level${n}SpellSlotsMax`] ?? a.total;
      if (nested) nested.current = next;
    });
  }
  if (a.type === 'hitDice' && data.hitDice) {
    // Sheets keep one total. What's left of each size is kept beside it, and counts
    // while it adds up to the total; else the biggest dice were spent first.
    const dice = data.hitDice;
    const max = dice.max ?? 0;
    const pools = hitDicePools(ir);
    let left = pools.map((pool) => data.sheetPools?.[pool.id]?.left ?? NaN);
    if (left.reduce((sum, n) => sum + n, 0) !== (dice.current ?? 0)) {
      let used = Math.max(0, max - (dice.current ?? 0));
      left = pools.map((pool) => {
        const spent = Math.min(used, pool.total);
        used -= spent;
        return pool.total - spent;
      });
    }
    const at = pools.findIndex((pool) => pool.id === a.id);
    return made(left[at], (next) => {
      dice.current = Math.max(0, Math.min(max, (dice.current ?? 0) + next - left[at]));
      if (pools.length > 1) pools.forEach((pool, i) => keep(data, pool.id, pool.total - pool.damage, i === at ? next : left[i]));
    });
  }
  if (a.type === 'resource') {
    const r = resourceFor(data, a);
    const others = data.otherVariables;
    const inOthers = !!others && a.variableName in others;
    return made(r ? r.current : others?.[a.variableName], (next) => {
      if (r) r.current = next;
      if (inOthers) others![a.variableName] = next;
    });
  }
  return null;
}

function kept(data: LiveSheet, id: string, from: number): number {
  const pool = data.sheetPools?.[id];
  return pool && pool.from === from && Number.isFinite(pool.left) ? pool.left : from;
}

function keep(data: LiveSheet, id: string, from: number, left: number): void {
  data.sheetPools = { ...data.sheetPools, [id]: { left, from } };
}

/** What is left of a pool now. `ir` is the one from DiceCloud, without live values. */
export function currentOf(data: LiveSheet, ir: IRCharacter, a: IRAttribute): number {
  return field(data, ir, a)?.current ?? kept(data, a.id, a.total - a.damage);
}

/** Change what is left of a pool by `delta`. Returns what is left. */
export function adjustPool(data: LiveSheet, ir: IRCharacter, id: string, delta: number): number {
  const a = ir.attributes.find((x) => x.id === id);
  if (!a) return 0;
  const own = field(data, ir, a);
  const next = Math.max(0, Math.min(a.total, (own?.current ?? currentOf(data, ir, a)) + delta));
  if (own) own.set(next);
  else keep(data, a.id, a.total - a.damage, next);
  return next;
}

/** An action's uses now, or null when it has no limit. */
export function usesNow(data: LiveSheet, action: IRAction, usesOf: UsesOf): { current: number; max: number } | null {
  if (!action.uses) return null;
  return usesOf(action) || { current: kept(data, action.id, action.uses.current), max: action.uses.max };
}

/** Change the uses left of an action the host has no uses for. */
export function keepUses(data: LiveSheet, action: IRAction, left: number): void {
  if (action.uses) keep(data, action.id, action.uses.current, Math.max(0, Math.min(action.uses.max, left)));
}

/** The IR with the sheet's current values in it. */
export function withLiveValues(ir: IRCharacter, data: LiveSheet, usesOf: UsesOf): IRCharacter {
  return {
    ...ir,
    attributes: ir.attributes.map((a) => {
      if (!isPool(a)) return a;
      const value = currentOf(data, ir, a);
      return { ...a, value, damage: a.total - value };
    }),
    actions: ir.actions.map((action) => {
      const uses = usesNow(data, action, usesOf);
      return uses ? { ...action, uses: { ...action.uses!, ...uses } } : action;
    }),
  };
}

const SHORT = /^short[ _]?rest$|^shortOrLongRest$/i;
const LONG = /^long[ _]?rest$/i;

/**
 * Fill up what a rest brings back of the pools and uses the sheet has no field
 * for (its own rest does the others). Returns their names.
 */
export function restPools(data: LiveSheet, ir: IRCharacter, kind: 'short' | 'long', usesOf: UsesOf): string[] {
  const comesBack = (reset: ResetPeriod) => SHORT.test(reset || '') || (kind === 'long' && LONG.test(reset || ''));
  const filled: string[] = [];
  for (const a of ir.attributes) {
    if (!isPool(a) || !comesBack(a.reset) || field(data, ir, a) || currentOf(data, ir, a) >= a.total) continue;
    keep(data, a.id, a.total - a.damage, a.total);
    if (a.active) filled.push(a.name);
  }
  for (const action of ir.actions) {
    if (!action.uses || !comesBack(action.uses.reset) || usesOf(action)) continue;
    if (kept(data, action.id, action.uses.current) >= action.uses.max) continue;
    keep(data, action.id, action.uses.current, action.uses.max);
    if (action.active) filled.push(action.name);
  }
  return [...new Set(filled)];
}
