/**
 * Current values during play (slots, resources, hit dice, limited uses) between
 * an IR and the character object a sheet saves. Shared by the Roll20 and Owlbear
 * sheets: they keep most values in their own fields, and what has no field there
 * (Lay on Hands, a feat's extra spell slot, a spell's uses) in `sheetPools`.
 */
import type { IRAction, IRAttribute, IRCharacter, IRGain, IRItem } from '../ir/types';
import { resolveDamageFormula } from '../ir/normalize';
import { comesBack, isPactSlot, isPool } from '../ir/pools';

export { comesBack, isPactSlot, isPool };

/** What is left of a pool with no field of its own. Counts while DiceCloud still says `from`. */
export interface SheetPool {
  left: number;
  from: number;
}

/** The parts of a sheet's character object that hold current values. */
export interface LiveSheet {
  spellSlots?: Record<string, any>;
  hitDice?: { current?: number; max?: number };
  hitPoints?: { current?: number; max?: number };
  temporaryHP?: number;
  deathSaves?: { successes?: number; failures?: number };
  resources?: { name?: string; variableName?: string; current?: number; max?: number }[];
  otherVariables?: Record<string, any>;
  sheetPools?: Record<string, SheetPool>;
}

/** How the host keeps an action's uses, or null when it doesn't have them. */
export type UsesOf = (action: IRAction) => { current: number; max: number } | null | undefined;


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
  .find((r) => a.variableName && r.variableName === a.variableName)
  || (a.type === 'resource' ? (data.resources || []).find((r) => r.name === a.name) : undefined);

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
    // Sheets keep one total, with what's left of each size beside it. When the total
    // has changed since (a rest), the biggest dice are spent or come back first.
    const dice = data.hitDice;
    const max = dice.max ?? 0;
    const pools = hitDicePools(ir);
    const left = pools.map((pool) => kept(data, pool.id, pool.total - pool.damage));
    let change = (dice.current ?? 0) - left.reduce((sum, n) => sum + n, 0);
    pools.forEach((pool, i) => {
      const step = Math.max(-left[i], Math.min(pool.total - left[i], change));
      left[i] += step;
      change -= step;
    });
    const at = pools.findIndex((pool) => pool.id === a.id);
    return made(left[at], (next) => {
      dice.current = Math.max(0, Math.min(max, (dice.current ?? 0) + next - left[at]));
      if (pools.length > 1) pools.forEach((pool, i) => keep(data, pool.id, pool.total - pool.damage, i === at ? next : left[i]));
    });
  }
  if (a.type === 'resource' || a.type === 'healthBar') {
    const r = resourceFor(data, a);
    if (!r && a.type === 'healthBar') return null;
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
export function adjustPool(data: LiveSheet, ir: IRCharacter, id: string, delta: number, over = false): number {
  const a = ir.attributes.find((x) => x.id === id);
  if (!a) return 0;
  const own = field(data, ir, a);
  const now = own?.current ?? currentOf(data, ir, a);
  // Slots made with Font of Magic can be above the maximum until they're spent.
  const next = Math.max(0, Math.min(Math.max(a.total, now, over ? now + delta : 0), now + delta));
  if (own) own.set(next);
  else keep(data, a.id, a.total - a.damage, next);
  return next;
}

/** Put healing on the sheet. Healing from 0 ends death saves. Returns what it came to. */
export function healSelf(data: LiveSheet, amount: number): string {
  const hp = data.hitPoints ?? (data.hitPoints = { current: 0, max: 0 });
  const before = hp.current ?? 0;
  hp.current = Math.max(0, Math.min(Math.max(hp.max ?? 0, before), before + amount));
  if (before <= 0 && hp.current > 0 && data.deathSaves) data.deathSaves = { successes: 0, failures: 0 };
  return `HP ${hp.current}/${hp.max ?? 0}`;
}

/** Temporary HP doesn't add up: the higher of old and new counts. */
export function giveTempHP(data: LiveSheet, amount: number): string {
  const before = data.temporaryHP || 0;
  data.temporaryHP = Math.max(before, amount);
  return amount < before ? `Kept ${before} temporary HP, more than ${amount}` : `${amount} temporary HP`;
}

const poolOf = (ir: IRCharacter, gain: IRGain): IRAttribute | undefined =>
  (gain.makesSlot ? mainSlot(ir, gain.makesSlot) : ir.byVar[gain.stat]);

/** The pool a use would take more from than there is, by name, or null. */
export function shortOf(data: LiveSheet, ir: IRCharacter, gains: IRGain[] = []): string | null {
  for (const gain of gains) {
    const pool = !gain.set && Number(gain.formula) < 0 ? poolOf(ir, gain) : undefined;
    if (pool && currentOf(data, ir, pool) < -Number(gain.formula)) return pool.name;
  }
  return null;
}

/**
 * Put what a use gives its user on the sheet. `roll` rolls dice and shows them;
 * null from it gives nothing. Returns what came of it, e.g. "Sorcery Points 5/5".
 */
export async function applyGains(
  data: LiveSheet,
  ir: IRCharacter,
  gains: IRGain[],
  { slotLevel = 0, roll }: { slotLevel?: number; roll: (label: string, formula: string) => Promise<number | null> | number | null },
): Promise<string[]> {
  const done: string[] = [];
  for (const gain of gains) {
    const formula = gain.scaling && slotLevel ? resolveDamageFormula(gain.scaling, slotLevel) : gain.formula;
    const amount = /d/.test(formula) ? await roll(gain.name, formula) : Number(formula);
    if (amount == null || !Number.isFinite(amount)) continue;
    if (gain.stat === 'temporaryHP') { done.push(giveTempHP(data, amount)); continue; }
    if (gain.stat === 'hitPoints') {
      done.push(healSelf(data, gain.set ? amount - (data.hitPoints?.current ?? 0) : amount));
      continue;
    }
    const pool = poolOf(ir, gain);
    if (!pool) continue;
    const before = currentOf(data, ir, pool);
    const now = adjustPool(data, ir, pool.id, gain.set ? amount - before : amount, !!gain.makesSlot);
    done.push(`${pool.type === 'spellSlot' && pool.spellSlotLevel ? `Level ${pool.spellSlotLevel} slots` : pool.name} ${now}/${pool.total}${now === before ? ' (already full)' : ''}`);
  }
  return done;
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

/**
 * How many of an item are left in play (arrows shot). Kept beside DiceCloud's count
 * and dropped when that changes, as with pools: DiceCloud's own count then counts.
 */
export function itemLeft(data: LiveSheet, item: IRItem): number {
  return kept(data, `item:${item.id}`, item.quantity);
}

export function setItemLeft(data: LiveSheet, item: IRItem, left: number): number {
  const next = Math.max(0, left);
  keep(data, `item:${item.id}`, item.quantity, next);
  return next;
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
    inventory: ir.inventory.map((item) => {
      const quantity = itemLeft(data, item);
      return quantity === item.quantity ? item : { ...item, quantity };
    }),
  };
}

/**
 * Fill up what a rest brings back of the pools and uses the sheet has no field
 * for (its own rest does the others). Returns their names.
 */
export function restPools(data: LiveSheet, ir: IRCharacter, kind: 'short' | 'long', usesOf: UsesOf): string[] {
  const filled: string[] = [];
  for (const a of ir.attributes) {
    if (!isPool(a) || !comesBack(kind, a.reset, a.name) || field(data, ir, a) || currentOf(data, ir, a) >= a.total) continue;
    keep(data, a.id, a.total - a.damage, a.total);
    if (a.active) filled.push(a.name);
  }
  for (const action of ir.actions) {
    if (!action.uses || !comesBack(kind, action.uses.reset, action.name) || usesOf(action)) continue;
    if (kept(data, action.id, action.uses.current) >= action.uses.max) continue;
    keep(data, action.id, action.uses.current, action.uses.max);
    if (action.active) filled.push(action.name);
  }
  return [...new Set(filled)];
}
