/**
 * What changes on a Roll20 sheet during play: HP, hit dice, spell slots,
 * resources, limited uses, death saves, inspiration and concentration, and the
 * lists the player edits (inventory, companions, notes; see sheet-lists.js).
 *
 * RollCloud saves it with the character in the cloud (live_state.rollcloud) as
 * { base, state, savedAt }, so the sheet on another device carries on from there.
 * The last saved record wins, but only for a sheet with the same maximums
 * (`base`): after a level-up, older values no longer fit.
 *
 * Pure functions, no browser APIs.
 */

import { applyLists, listsOf } from './sheet-lists.js';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** Slots come as level1SpellSlots, or as level1: { current, max } until the sheet has been opened. */
const slotNow = (slots, level) => slots?.[`level${level}SpellSlots`] ?? slots?.[`level${level}`]?.current;
const slotMax = (slots, level) => slots?.[`level${level}SpellSlotsMax`] ?? slots?.[`level${level}`]?.max;

/** [name, value] for each item that has one. The first of a repeated name counts. */
function byName(items, read) {
  const found = [];
  for (const item of items || []) {
    const value = item?.name ? read(item) : undefined;
    if (value !== undefined && !found.some(([name]) => name === item.name)) found.push([item.name, value]);
  }
  return found;
}

/** DiceCloud counters such as ki, which have a kiMax next to them. */
const counters = (sheet) => Object.entries(sheet.otherVariables || {})
  .filter(([key, value]) => isNumber(value) && isNumber(sheet.otherVariables[`${key}Max`]))
  .sort(([a], [b]) => (a < b ? -1 : 1));

/** Spells with uses of their own, by id: the same spell can be there twice. Left out when there are none. */
function spellUses(sheet) {
  const used = (sheet.spells || []).filter((s) => s.id && s.uses && s.usesUsed !== undefined).map((s) => [s.id, s.usesUsed || 0]);
  return used.length ? { spellUses: used } : {};
}

export function capturePlay(sheet) {
  const slots = sheet.spellSlots;
  const saves = sheet.deathSaves;
  return {
    hp: sheet.hitPoints?.current ?? null,
    tempHP: sheet.temporaryHP || 0,
    hitDice: sheet.hitDice?.current ?? null,
    slots: LEVELS.map((level) => slotNow(slots, level) ?? null),
    pact: slots?.pactMagicSlots ?? null,
    resources: byName(sheet.resources, (item) => item.current),
    uses: byName(sheet.actions, (item) => (item.uses
      ? { used: item.usesUsed || 0, left: item.usesLeft ?? null } : undefined)),
    ...spellUses(sheet),
    counters: counters(sheet),
    deathSaves: [saves?.successes || 0, saves?.failures || 0],
    inspiration: !!sheet.inspiration,
    concentration: sheet.concentrationSpell || null,
    lists: listsOf(sheet),
    // Pools without a field of their own; left out when there are none, as before.
    pools: sheet.sheetPools,
  };
}

/** The maximums the values belong to. */
export function playBase(sheet) {
  return JSON.stringify([
    sheet.level ?? null, sheet.hitPoints?.max ?? null, sheet.hitDice?.max ?? null,
    LEVELS.map((level) => slotMax(sheet.spellSlots, level) || 0), sheet.spellSlots?.pactMagicSlotsMax || 0,
    byName(sheet.resources, (item) => item.max),
  ]);
}

export const samePlay = (a, b) => JSON.stringify(capturePlay(a)) === JSON.stringify(capturePlay(b));

/** A copy of the sheet with the saved values put in. */
export function applyPlay(sheet, state) {
  const next = state.lists ? applyLists(sheet, state.lists) : structuredClone(sheet);
  // Font of Magic makes slots above the maximum, but never this many.
  const slotCount = (value, max) => limit(value, value > max + 10 ? max : undefined);
  const limit = (value, max) => Math.max(0, isNumber(max) ? Math.min(value, max) : value);

  if (next.hitPoints && isNumber(state.hp)) next.hitPoints.current = limit(state.hp, next.hitPoints.max);
  if (isNumber(state.tempHP)) next.temporaryHP = Math.max(0, state.tempHP);
  if (next.hitDice && isNumber(state.hitDice)) next.hitDice.current = limit(state.hitDice, next.hitDice.max);

  if (state.pools) next.sheetPools = structuredClone(state.pools);

  const slots = next.spellSlots;
  if (slots) {
    LEVELS.forEach((level, index) => {
      const max = slotMax(slots, level);
      if (!isNumber(state.slots?.[index]) || max === undefined) return;
      slots[`level${level}SpellSlots`] = slotCount(state.slots[index], max);
      slots[`level${level}SpellSlotsMax`] = max;
    });
    if (isNumber(state.pact)) slots.pactMagicSlots = limit(state.pact, slots.pactMagicSlotsMax);
  }

  const each = (items, saved, write) => {
    for (const [name, value] of saved || []) {
      const item = (items || []).find((other) => other?.name === name);
      if (item) write(item, value);
    }
  };
  each(next.resources, state.resources, (item, value) => {
    if (isNumber(value)) item.current = limit(value, item.max);
  });
  each(next.actions, state.uses, (item, value) => {
    if (!item.uses || !value) return;
    if (isNumber(value.used)) item.usesUsed = Math.max(0, value.used);
    if (isNumber(value.left) && item.usesLeft !== undefined) item.usesLeft = Math.max(0, value.left);
  });
  for (const [id, used] of state.spellUses || []) {
    const spell = (next.spells || []).find((s) => s.id === id);
    if (spell?.uses && isNumber(used)) spell.usesUsed = limit(used, Number(spell.uses) || undefined);
  }
  // Lay on Hands was kept with the pools before it became a resource.
  for (const item of next.resources || []) {
    const pool = next.sheetPools?.[item.id];
    if (!pool) continue;
    if (!(state.resources || []).some(([name]) => name === item.name) && isNumber(pool.left)) item.current = limit(pool.left, item.max);
    delete next.sheetPools[item.id];
  }
  for (const [key, value] of state.counters || []) {
    const max = next.otherVariables?.[`${key}Max`];
    if (isNumber(value) && isNumber(max) && isNumber(next.otherVariables[key])) next.otherVariables[key] = limit(value, max);
  }

  if (Array.isArray(state.deathSaves)) {
    const [successes, failures] = state.deathSaves.map((n) => (isNumber(n) ? limit(n, 3) : 0));
    next.deathSaves = { ...next.deathSaves, successes, failures };
  }
  if (typeof state.inspiration === 'boolean') next.inspiration = state.inspiration;
  if (state.concentration === null || typeof state.concentration === 'string') next.concentrationSpell = state.concentration;
  return next;
}

/** What is saved in the cloud for a sheet, without the time. */
export const playRecord = (sheet) => ({ base: playBase(sheet), state: capturePlay(sheet) });

/** Note when the sheet of entry `id` last changed. Saves that change nothing don't count. */
export function stampPlay(before, after, id, now = Date.now()) {
  const old = before.find((c) => c.id === id);
  const entry = after.find((c) => c.id === id);
  if (!old?.rollcloud || !entry?.rollcloud || samePlay(old.rollcloud, entry.rollcloud)) return { characters: after, record: null };
  const record = { ...playRecord(entry.rollcloud), savedAt: now };
  return { characters: after.map((c) => (c === entry ? { ...entry, playSavedAt: now } : c)), record };
}

/**
 * The entry with another device's record put in, or the same entry if ours is
 * newer or it doesn't fit. `rebuild(entry)` works the sheet out again after its
 * lists changed: equipment can change maximums, so they're compared after that.
 */
export function mergePlay(entry, record, rebuild = null) {
  const savedAt = Number(record?.savedAt) || 0;
  if (!entry?.rollcloud || !record?.state || savedAt <= (entry.playSavedAt || 0)) return entry;
  if (rebuild && record.state.lists && JSON.stringify(record.state.lists) !== JSON.stringify(listsOf(entry.rollcloud))) {
    const listed = rebuild({ ...entry, rollcloud: applyLists(entry.rollcloud, record.state.lists) });
    return record.base === playBase(listed.rollcloud)
      ? { ...listed, rollcloud: applyPlay(listed.rollcloud, record.state), playSavedAt: savedAt }
      : { ...listed, playSavedAt: savedAt };
  }
  // After a level-up the numbers no longer fit, but the lists still do.
  if (record.base !== playBase(entry.rollcloud)) {
    if (!record.state.lists || JSON.stringify(record.state.lists) === JSON.stringify(listsOf(entry.rollcloud))) return entry;
    return { ...entry, rollcloud: applyLists(entry.rollcloud, record.state.lists), playSavedAt: savedAt };
  }
  return { ...entry, rollcloud: applyPlay(entry.rollcloud, record.state), playSavedAt: savedAt };
}
