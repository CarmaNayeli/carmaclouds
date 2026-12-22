/**
 * A Foundry D&D 5e character next to its DiceCloud description (the IR).
 *
 * The actor keeps HP, death saves, spell slots, hit dice, three resources and the
 * uses of its features. DiceCloud has more than that: those pools are kept in the
 * actor's `pools` flag. sheetOf() reads both into one object of the shape the
 * Roll20 and Owlbear sheets save, so all three share the same rules, and
 * updatesFor() puts it back.
 */
import { isPreparable, withPrepared } from '@carmaclouds/core/ir';
import { hitDicePools, isPactSlot } from '@carmaclouds/core/render';
import { parseForFoundCloud } from '../content/dicecloud-extraction.js';
import { choicesIn } from './choice-sync.js';
import { applyEdits, emptyEdits } from './sheet-edits.js';
import { applyOp } from './sheet-ops.js';
import { choicesToTake, diceSpent, foundryPlay, foundryUpdates, owlbearUses, playOf, writePlay } from './sheet-sync.js';

const SCOPE = 'foundcloud';
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const sidesOf = (text) => parseInt(String(text || '').replace(/\D/g, ''), 10) || 0;

function parsed(text) {
  try { return (text && JSON.parse(text)) || {}; } catch { return {}; }
}

const classes = (actor) => [...actor.items].filter((i) => i.type === 'class' && num(i.system?.levels) > 0);
const classDie = (item) => sidesOf(item.system.hd?.denomination ?? item.system.hitDice);

/** Hit dice of each size on both sides, or null where they don't agree on how many there are. */
function diceBySize(actor, ir) {
  const sizes = new Map();
  for (const pool of hitDicePools(ir)) {
    const size = sidesOf(pool.hitDiceSize);
    if (sizes.has(size)) return null;
    sizes.set(size, { pool, items: classes(actor).filter((i) => classDie(i) === size) });
  }
  const agree = [...sizes.values()].every(({ pool, items }) => items.reduce((sum, i) => sum + i.system.levels, 0) === pool.total);
  return agree && sizes.size ? [...sizes.values()] : null;
}

// ---- prepared spells ----

/** The field a version of the system keeps it in; 2 is "always". */
const preparedPath = (item) => (typeof item.system?.prepared === 'number' ? 'prepared' : 'preparation.prepared');
const isPrepared = (item) => (typeof item.system?.prepared === 'number' ? item.system.prepared > 0 : !!item.system?.preparation?.prepared);
const spellItems = (actor) => new Map([...(actor.items || [])].filter((i) => i.type === 'spell' && i.flags?.[SCOPE]?.id).map((i) => [i.flags[SCOPE].id, i]));

const worked = new WeakMap(); // ir -> { key, ir }

/**
 * The character with the spells prepared that are prepared in Foundry: on their
 * items, and for spells that weren't imported as items in the actor's `prepared`
 * flag. The same object as long as nothing changes.
 */
export function preparedIR(actor, ir) {
  if (!ir) return ir;
  const items = spellItems(actor);
  const own = parsed(actor.getFlag(SCOPE, 'prepared'));
  const wanted = new Map(ir.actions.filter(isPreparable).flatMap((a) => {
    const item = items.get(a.id);
    return item ? [[a.id, isPrepared(item)]] : typeof own[a.id] === 'boolean' ? [[a.id, own[a.id]]] : [];
  }));
  const key = JSON.stringify([...wanted]);
  const known = worked.get(ir);
  if (known?.key === key) return known.ir;
  const now = withPrepared(ir, wanted);
  worked.set(ir, { key, ir: now });
  return now;
}

/** The updates that prepare these spells or not, [[id, on]]: { actor: {...}, items: [{ _id, ... }] }. */
export function prepareUpdates(actor, choices) {
  const items = spellItems(actor);
  const own = parsed(actor.getFlag(SCOPE, 'prepared'));
  const updates = [];
  let changed = false;
  for (const [id, on] of choices) {
    const item = items.get(id);
    if (item) {
      const path = preparedPath(item);
      updates.push({ _id: item.id, [`system.${path}`]: path === 'prepared' ? Number(on) : on });
    } else {
      own[id] = on;
      changed = true;
    }
  }
  return { actor: changed ? { [`flags.${SCOPE}.prepared`]: JSON.stringify(own) } : {}, items: updates };
}

/** The spells that aren't as DiceCloud has them, for the other sheets. */
export const preparedChoices = (ir) => ir.actions.filter((a) => isPreparable(a) && a.spell.dicePrepared !== undefined && a.spell.dicePrepared !== a.spell.prepared)
  .map((a) => ['prepare', a.id, a.spell.prepared, a.name]);

// ---- switches ----

/** The player's switches, [[id, on]], kept with the actor where they aren't as DiceCloud has them. */
export const switchesOf = (actor) => {
  const list = parsed(actor.getFlag(SCOPE, 'switches'));
  return Array.isArray(list) ? list.filter((c) => Array.isArray(c) && typeof c[0] === 'string' && typeof c[1] === 'boolean') : [];
};

/**
 * The cloud's row with these switches flipped, worked out the way the Roll20 and
 * Owlbear sheets do it: what they govern follows, and the numbers with it.
 * Gives { row, kept }: kept are the switches not as DiceCloud has them.
 */
export function withSwitches(row, switches) {
  const raw = row?.foundcloud_parsed_data?.raw_dicecloud_data;
  if (!switches?.length || !Array.isArray(raw?.properties)) return { row, kept: [] };
  let edits = emptyEdits();
  for (const [id, on] of switches) {
    try {
      edits = applyOp(edits, raw, { op: 'switch', id, on });
    } catch { /* no longer on the character */ }
  }
  const kept = choicesIn(edits).filter(([op]) => op === 'switch').map(([, id, on]) => [id, on]);
  if (!kept.length) return { row, kept };
  const parsedNow = parseForFoundCloud(applyEdits(raw, edits).raw, row.dicecloud_character_id);
  return { row: { ...row, foundcloud_parsed_data: { ...row.foundcloud_parsed_data, ...parsedNow } }, kept };
}

/** The switches that aren't as DiceCloud has them, for the other sheets. */
const switchChoices = (actor, ir) => {
  const names = new Map((ir.conditions || []).map((c) => [c.id, c.name]));
  return switchesOf(actor).map(([id, on]) => ['switch', id, on, names.get(id) || '']);
};

/** What the actor has now, as a sheet the shared rules can work with. */
export function sheetOf(actor, ir) {
  const { attributes = {}, spells = {} } = actor.system;
  const play = foundryPlay(actor);
  const sheetPools = parsed(actor.getFlag(SCOPE, 'pools'));
  for (const { pool, items } of diceBySize(actor, ir) || []) {
    const left = items.reduce((sum, i) => sum + i.system.levels - diceSpent(i), 0);
    sheetPools[pool.id] = { left, from: pool.total - pool.damage };
  }

  const spellSlots = {};
  for (let n = 1; n <= 9; n++) {
    const slot = spells[`spell${n}`];
    if (!(num(slot?.max) > 0)) continue;
    spellSlots[`level${n}SpellSlots`] = num(slot.value);
    spellSlots[`level${n}SpellSlotsMax`] = slot.max;
  }
  if (num(spells.pact?.max) > 0) {
    spellSlots.pactMagicSlots = num(spells.pact.value);
    spellSlots.pactMagicSlotsMax = spells.pact.max;
    spellSlots.pactMagicSlotLevel = ir.attributes.find((a) => isPactSlot(a) && a.spellSlotLevel)?.spellSlotLevel || spells.pact.level || 1;
  }

  const entries = (kind) => ir.actions.filter((a) => a.uses && a.kind === kind).flatMap((a) => {
    const kept = play.uses.find(([id]) => id === a.id) || play.uses.find(([, name]) => name.toLowerCase() === a.name.toLowerCase());
    return kept ? [{ id: a.id, name: a.name, uses: { value: kept[2], max: kept[3] } }] : [];
  });

  return {
    id: actor.id,
    name: actor.name,
    ir,
    hitPoints: { current: play.hp[0], max: play.hp[1] },
    temporaryHP: play.temp,
    deathSaves: { successes: play.death[0], failures: play.death[1] },
    hitDice: { current: play.hitDice[0], max: play.hitDice[1] },
    spellSlots,
    resources: ['primary', 'secondary', 'tertiary'].map((key) => actor.system.resources?.[key])
      .filter((r) => num(r?.max) > 0 && r.label)
      .map((r) => ({ name: r.label, variableName: ir.attributes.find((a) => a.active && a.name === r.label)?.variableName, current: num(r.value), max: r.max })),
    actions: entries('action'),
    features: entries('feature'),
    sheetPools,
    armorClass: num(attributes.ac?.value) || 10,
    speed: Number(attributes.movement?.walk) || 0,
    proficiencyBonus: num(attributes.prof) || 2,
    initiative: num(ir.byVar.initiative?.value ?? ir.skills.find((s) => s.variableName === 'initiative')?.value) || num(attributes.init?.total),
    ...houseRulesOf(actor),
  };
}

/** The table's house rules, as the last import brought them. */
function houseRulesOf(actor) {
  const rules = parsed(actor.getFlag(SCOPE, 'rules'));
  return Object.keys(rules).length ? { houseRules: rules } : {};
}

/** The updates that put `sheet` back on the actor: { actor: {...}, items: [{ _id, ... }] }. */
export function updatesFor(actor, sheet, ir) {
  const { actor: update, items } = foundryUpdates(actor, playOf(sheet, ir, owlbearUses(sheet)));
  const sizes = diceBySize(actor, ir);
  if (sizes) {
    // Each size by itself, instead of the total spread over the classes.
    const isClass = new Set(classes(actor).map((i) => i.id));
    const others = items.filter((i) => !isClass.has(i._id));
    items.splice(0, items.length, ...others);
    const left = new Map(playOf(sheet, ir, owlbearUses(sheet)).pools.map(([id, , n]) => [id, n]));
    for (const { pool, items: dice } of sizes) {
      let spent = Math.max(0, pool.total - left.get(pool.id));
      for (const item of dice) {
        const here = Math.min(spent, item.system.levels);
        spent -= here;
        if (here !== diceSpent(item)) items.push({ _id: item.id, [item.system.hd ? 'system.hd.spent' : 'system.hitDiceUsed']: here });
      }
    }
  }
  const pools = JSON.stringify(sheet.sheetPools || {});
  if (pools !== (actor.getFlag(SCOPE, 'pools') || '{}')) update[`flags.${SCOPE}.pools`] = pools;
  return { actor: update, items };
}

/** What the actor has now, for the Sync button. Without an IR only what Foundry itself keeps. */
export const actorPlay = (actor, ir, synced = 0) => {
  if (!ir) return foundryPlay(actor, synced);
  const now = preparedIR(actor, ir);
  const sheet = sheetOf(actor, now);
  return { ...playOf(sheet, now, owlbearUses(sheet), { synced }), choices: [...switchChoices(actor, ir), ...preparedChoices(now)] };
};

/** The updates that put another sheet's `play` on the actor. */
export function actorUpdates(actor, ir, play) {
  if (!ir) return foundryUpdates(actor, play);
  const known = new Set(ir.actions.filter(isPreparable).map((a) => a.id));
  const now = preparedIR(actor, ir);
  const choices = choicesToTake({ prepared: preparedChoices(now) }, play).filter(([, id]) => known.has(id)).map(([, id, on]) => [id, on]);
  const spells = prepareUpdates(actor, choices);
  const next = withPrepared(now, new Map(choices));
  const sheet = sheetOf(actor, next);
  writePlay(sheet, next, owlbearUses(sheet), play);
  const { actor: update, items } = updatesFor(actor, sheet, next);
  // One update for each item: a spell may have limited uses, too.
  for (const item of spells.items) {
    const same = items.find((i) => i._id === item._id);
    if (same) Object.assign(same, item);
    else items.push(item);
  }
  return { actor: { ...update, ...spells.actor }, items };
}

/** What DiceCloud says a character has now. `parsedData` is foundcloud_parsed_data. */
export function diceCloudPlay(ir, parsedData) {
  const dice = hitDicePools(ir);
  return playOf({
    hitPoints: parsedData.hit_points,
    temporaryHP: parsedData.temporary_hp,
    deathSaves: parsedData.death_saves,
    hitDice: { current: dice.reduce((sum, a) => sum + a.total - a.damage, 0), max: dice.reduce((sum, a) => sum + a.total, 0) },
  }, ir, { of: () => null });
}

/**
 * What to have after reading DiceCloud again: what the actor had (`now`), except
 * where DiceCloud isn't as it was last time (`was`).
 */
export function keepPlayed(now, was, dice) {
  if (!now || !was) return dice;
  const pick = (n, w, d) => (n !== undefined && w !== undefined && String(w) === String(d) ? n : d);
  const list = (kind) => dice[kind].map((entry) => {
    const find = (play) => (play[kind] || []).find(([id]) => id === entry[0]);
    const amount = (e) => (e ? [e[2], e[3]] : undefined);
    const [left] = pick(amount(find(now)), amount(find(was)), amount(entry));
    return [entry[0], entry[1], left, ...entry.slice(3)];
  });
  return {
    ...dice,
    hp: pick(now.hp, was.hp, dice.hp),
    temp: pick(now.temp, was.temp, dice.temp),
    death: pick(now.death, was.death, dice.death),
    hitDice: pick(now.hitDice, was.hitDice, dice.hitDice),
    pools: list('pools'),
    uses: list('uses'),
  };
}

