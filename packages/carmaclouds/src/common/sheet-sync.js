/**
 * The Sync button: the same HP, hit dice, spell slots, resources, limited uses,
 * switches and prepared spells on the Roll20, Owlbear Rodeo and Foundry sheets.
 *
 * Each sheet saves what it has now with its play record in the cloud, in one
 * shape that all three understand:
 *
 *   play = {
 *     hp: [now, max], temp, hitDice: [left, max], death: [passed, failed],
 *     pools: [[id, name, left, max, 'hd'?]],   spell slots and resources
 *     uses: [[id, name, left, max]],           limited uses of actions and spells
 *     choices: [['switch' | 'prepare', id, on, name]] | null,   where it differs
 *                                              from DiceCloud; null: has none
 *     prepared: the same list from Foundry, which has only the spells
 *     synced: time of the last sync this sheet took
 *   }
 *
 * Pressing Sync compares them. Where they differ the player picks the sheet that
 * is right, and whether the others follow or only this one. For the others it is
 * saved as live_state.shared = { at, from, play }, which each sheet takes once.
 */
import { adjustPool, currentOf, isPactSlot, isPool, keepUses, mainSlot, usesNow } from '@carmaclouds/core/render';
import { choicesIn } from './choice-sync.js';

export const SHEETS = { rollcloud: 'Roll20', owlcloud: 'Owlbear Rodeo', foundcloud: 'Foundry VTT' };

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// ---- reading a sheet ----

/** [id, the IR's attribute, name, kind] of everything on the sheet that is spent and comes back. */
function poolsIn(ir) {
  const seen = new Set();
  return ir.attributes.filter((a) => a.active && isPool(a)).map((a) => {
    if (a.type === 'hitDice') return [a.id, a, a.name, 'hd'];
    if (a.type === 'spellSlot' && isPactSlot(a)) return ['pact', a, 'Pact Magic slots'];
    if (a.type === 'spellSlot' && mainSlot(ir, a.spellSlotLevel)?.id === a.id) return [`slot${a.spellSlotLevel}`, a, `Level ${a.spellSlotLevel} slots`];
    return [a.id, a, a.name];
  }).filter(([id]) => !seen.has(id) && seen.add(id));
}

/**
 * What a Roll20 or Owlbear sheet has now. `uses` is how that sheet keeps limited
 * uses (roll20Uses, owlbearUses); `ir` is the one without live values.
 */
export function playOf(sheet, ir, uses, { choices = null, synced = 0 } = {}) {
  return {
    hp: [num(sheet.hitPoints?.current), num(sheet.hitPoints?.max)],
    temp: num(sheet.temporaryHP),
    hitDice: [num(sheet.hitDice?.current), num(sheet.hitDice?.max)],
    death: [num(sheet.deathSaves?.successes), num(sheet.deathSaves?.failures)],
    pools: poolsIn(ir).map(([id, a, name, kind]) => [id, name, currentOf(sheet, ir, a), a.total, ...(kind ? [kind] : [])]),
    uses: ir.actions.filter((a) => a.active && a.uses).map((a) => {
      const now = usesNow(sheet, a, uses.of);
      return [a.id, a.name, now.current, now.max];
    }),
    choices,
    synced: synced || 0,
  };
}

const entryOf = (list, action) => (list || []).find((x) => x.id && x.id === action.id) || (list || []).find((x) => sameName(x.name, action.name));

/** Limited uses as the Roll20 sheet keeps them: how many are used, and sometimes how many are left. */
export function roll20Uses(sheet) {
  const find = (action) => {
    const entry = entryOf(action.kind === 'spell' ? sheet.spells : sheet.actions, action);
    const max = Number(entry?.uses?.value ?? entry?.uses) || 0;
    return max > 0 ? [entry, max] : null;
  };
  return {
    of(action) {
      const [entry, max] = find(action) || [];
      return entry ? { current: entry.usesLeft ?? Math.max(0, max - (entry.usesUsed || 0)), max } : null;
    },
    set(action, left) {
      const [entry, max] = find(action) || [];
      if (!entry) return false;
      entry.usesUsed = max - left;
      if (entry.usesLeft !== undefined) entry.usesLeft = left;
      return true;
    },
  };
}

/** Limited uses as the Owlbear sheet keeps them: { value: left, max }. Spells' have no place of their own. */
export function owlbearUses(sheet) {
  const find = (action) => {
    if (action.kind === 'spell') return null;
    const entry = entryOf(action.kind === 'feature' ? sheet.features : sheet.actions, action);
    return entry?.uses?.max > 0 && Number.isFinite(entry.uses.value) ? entry.uses : null;
  };
  return {
    of(action) {
      const uses = find(action);
      return uses && { current: uses.value, max: uses.max };
    },
    set(action, left) {
      const uses = find(action);
      if (uses) uses.value = left;
      return !!uses;
    },
  };
}

/** Switches and prepared spells that aren't as DiceCloud has them: `edits` with a sheet's `own` choices on top. */
export function choicesOf(raw, edits, own = []) {
  const found = new Map();
  for (const [op, id, on] of [...choicesIn(edits), ...own]) found.set(`${op} ${id}`, [op, id, on]);
  const props = new Map([...(raw?.properties || []), ...(edits?.added || [])].map((p) => [p._id, p]));
  return [...found.values()].flatMap(([op, id, on]) => {
    const p = props.get(id);
    return !p || on === !!(op === 'switch' ? p.enabled : p.prepared) ? [] : [[op, id, on, p.name || '']];
  });
}

/** What to flip to get from one sheet's choices to another's: [[op, id, on]]. */
export function choiceChanges(from, to) {
  if (!from || !to) return [];
  const has = (list, c) => list.find((other) => other[0] === c[0] && other[1] === c[1]);
  return [
    ...to.filter((c) => has(from, c)?.[2] !== c[2]).map(([op, id, on]) => [op, id, on]),
    ...from.filter((c) => !has(to, c)).map(([op, id, on]) => [op, id, !on]), // back as DiceCloud has it
  ];
}

/** What a sheet can choose, and what it chose; or null. */
const chosenOn = (play) => (play?.choices ? { ops: ['switch', 'prepare'], list: play.choices }
  : play?.prepared ? { ops: ['prepare'], list: play.prepared } : null);
const only = (list, ops) => list.filter(([op]) => ops.includes(op));

/** The same from what two sheets have, where both can choose it. */
export function choicesToTake(mine, theirs) {
  const [here, there] = [chosenOn(mine), chosenOn(theirs)];
  return here && there ? choiceChanges(only(here.list, there.ops), only(there.list, here.ops)) : [];
}

function overlayChoices(mine, theirs) {
  const [here, there] = [chosenOn(mine), chosenOn(theirs)];
  if (!here || !there) return {};
  const list = [...here.list.filter(([op]) => !there.ops.includes(op)), ...only(there.list, here.ops)];
  return mine.choices ? { choices: list } : { prepared: list };
}

// ---- comparing ----

const match = (list, entry) => list.find((other) => other[0] === entry[0]) || list.find((other) => sameName(other[1], entry[1]));

/** The same, as far as their maximums allow: 43/43 here is 38/38 there. */
const sameAmount = ([a, aMax], [b, bMax]) => (aMax === bMax ? a === b : Math.min(a, bMax) === Math.min(b, aMax));

/** How much of `left` fits a sheet. Font of Magic makes slots above the maximum, but never this many. */
function fitting(left, from, max, isSlot) {
  const over = isSlot && from === max && left <= max + 10;
  return Math.max(0, over ? left : Math.min(left, max));
}
const isSlot = (id) => /^(slot\d|pact)$/.test(id);

/** What a sheet will have once it takes `play`. */
export function overlay(sheet, play) {
  const take = (list, theirs) => list.map((entry) => {
    const from = match(theirs, entry);
    return from ? [entry[0], entry[1], fitting(from[2], from[3], entry[3], isSlot(entry[0])), ...entry.slice(3)] : entry;
  });
  return {
    ...sheet,
    hp: sheet.hp[1] > 0 ? [Math.max(0, Math.min(play.hp[0], sheet.hp[1])), sheet.hp[1]] : sheet.hp,
    temp: play.temp,
    hitDice: [Math.min(play.hitDice[0], sheet.hitDice[1]), sheet.hitDice[1]],
    death: play.death,
    pools: take(sheet.pools, play.pools),
    uses: take(sheet.uses, play.uses),
    ...overlayChoices(sheet, play),
  };
}

/**
 * What isn't the same on every sheet: [{ label, values }], a value per sheet and
 * null where a sheet doesn't have it.
 */
export function differences(sheets) {
  const plays = sheets.map((s) => s.play);
  const rows = [];
  const add = (label, amounts, same, text) => {
    const there = amounts.filter((a) => a !== null);
    if (there.some((a, i) => there.slice(i + 1).some((b) => !same(a, b)))) rows.push({ label, values: amounts.map((a) => (a === null ? null : text(a))) });
  };
  const amount = (a) => `${a[0]}/${a[1]}`;
  const equal = (a, b) => String(a) === String(b);
  const some = (pair) => (pair[1] > 0 ? pair : null);

  add('Hit points', plays.map((p) => some(p.hp)), sameAmount, amount);
  add('Temporary HP', plays.map((p) => p.temp), equal, String);
  add('Death saves', plays.map((p) => p.death), equal, ([passed, failed]) => `${passed} passed, ${failed} failed`);
  add('Hit dice', plays.map((p) => some(p.hitDice)), sameAmount, amount);
  const totalsDiffer = rows.at(-1)?.label === 'Hit dice';

  for (const kind of ['pools', 'uses']) {
    const done = [];
    for (const play of plays) {
      for (const entry of play[kind]) {
        if (match(done, entry)) continue;
        done.push(entry);
        if (entry[4] === 'hd' && totalsDiffer) continue; // said once is enough
        const label = kind === 'uses' ? `${entry[1]} uses` : entry[1];
        add(label, plays.map((p) => { const e = match(p[kind], entry); return e ? [e[2], e[3]] : null; }), sameAmount, amount);
      }
    }
  }

  const words = { switch: ['off', 'on'], prepare: ['not prepared', 'prepared'] };
  const on = plays.map(chosenOn);
  const chosen = new Map(on.flatMap((c) => c?.list || []).map((c) => [`${c[0]} ${c[1]}`, c]));
  for (const [op, id, is, name] of chosen.values()) {
    // A sheet that doesn't list it has it as DiceCloud does: the other way round.
    add(name || id, on.map((has) => (has?.ops.includes(op) ? has.list.find((c) => c[0] === op && c[1] === id)?.[2] ?? !is : null)), equal, (v) => words[op][Number(v)]);
  }
  return rows;
}

const isPlay = (p) => !!p && [p.hp, p.hitDice, p.death, p.pools, p.uses].every(Array.isArray);
const sharedIn = (state) => (isPlay(state?.shared?.play) && num(state.shared.at) > 0 ? state.shared : null);

/** A sync this sheet hasn't taken yet, or null. */
export function waitingSync(state, synced) {
  const shared = sharedIn(state);
  return shared && shared.at > (synced || 0) ? shared : null;
}

/** The sheets that can be compared, this one first: [{ app, play, at }]. */
export function sheetsIn(state, here, play) {
  const sheets = [{ app: here, play, at: num(state?.[here]?.savedAt) }];
  for (const app of Object.keys(SHEETS)) {
    const record = state?.[app];
    if (app === here || !isPlay(record?.play)) continue;
    // It may not have been open since the last sync: that's what it takes first.
    const waiting = waitingSync(state, record.play.synced);
    sheets.push(waiting
      ? { app, play: overlay(record.play, waiting.play), at: Math.max(num(record.savedAt), waiting.at) }
      : { app, play: record.play, at: num(record.savedAt) });
  }
  return sheets;
}

// ---- changing a Roll20 or Owlbear sheet ----

/** Put `play` on the sheet, except its switches and prepared spells (choiceChanges), which come first. */
export function writePlay(sheet, ir, uses, play) {
  if (sheet.hitPoints?.max > 0) sheet.hitPoints.current = Math.max(0, Math.min(play.hp[0], sheet.hitPoints.max));
  sheet.temporaryHP = play.temp;
  sheet.deathSaves = { ...sheet.deathSaves, successes: play.death[0], failures: play.death[1] };

  let bySize = false;
  for (const [id, a, name, kind] of poolsIn(ir)) {
    const from = match(play.pools, [id, name]);
    if (!from) continue;
    if (kind === 'hd') bySize = true;
    const now = currentOf(sheet, ir, a);
    const next = fitting(from[2], from[3], a.total, isSlot(id));
    if (next !== now) adjustPool(sheet, ir, a.id, next - now, true);
  }
  // Foundry only says how many there are in all.
  if (!bySize && sheet.hitDice && play.hitDice[1] > 0) sheet.hitDice.current = Math.min(play.hitDice[0], sheet.hitDice.max ?? play.hitDice[0]);

  for (const action of ir.actions) {
    const from = action.active && action.uses && match(play.uses, [action.id, action.name]);
    if (!from) continue;
    const left = Math.max(0, Math.min(from[2], uses.of(action)?.max ?? action.uses.max));
    if (!uses.set(action, left)) keepUses(sheet, action, left);
  }
}

// ---- Foundry's D&D 5e characters ----

const RESOURCES = ['primary', 'secondary', 'tertiary'];
const classesOf = (actor) => [...(actor.items || [])].filter((i) => i.type === 'class' && num(i.system?.levels) > 0);
/** Newer versions of the system keep a class's spent hit dice in hd.spent. */
export const diceSpent = (item) => num(item.system.hd?.spent ?? item.system.hitDiceUsed);
const featsWithUses = (actor) => [...(actor.items || [])].filter((i) => i.type === 'feat' && Number(i.system?.uses?.max) > 0);

/** The DiceCloud action a feature was imported from; older imports only have its name. */
export const foundryUseId = (item) => item.flags?.foundcloud?.id || `foundry-${item.id}`;

/** What a Foundry actor has now. It has no switches, and only three resources. */
export function foundryPlay(actor, synced = 0) {
  const { attributes = {}, spells = {}, resources = {} } = actor.system;
  const levels = classesOf(actor).reduce((sum, i) => sum + i.system.levels, 0);
  const slots = [...Array(9).keys()].map((i) => [`slot${i + 1}`, `Level ${i + 1} slots`, spells[`spell${i + 1}`]]);
  return {
    hp: [num(attributes.hp?.value), num(attributes.hp?.effectiveMax ?? attributes.hp?.max)],
    temp: num(attributes.hp?.temp),
    hitDice: [levels - classesOf(actor).reduce((sum, i) => sum + diceSpent(i), 0), levels],
    death: [num(attributes.death?.success), num(attributes.death?.failure)],
    pools: [
      ...[...slots, ['pact', 'Pact Magic slots', spells.pact]]
        .filter(([, , slot]) => num(slot?.max) > 0).map(([id, name, slot]) => [id, name, num(slot.value), slot.max]),
      ...RESOURCES.filter((key) => num(resources[key]?.max) > 0 && resources[key].label)
        .map((key) => [`foundry-${key}`, resources[key].label, num(resources[key].value), resources[key].max]),
    ],
    uses: featsWithUses(actor).map((i) => [foundryUseId(i), i.name, num(i.system.uses.value), Number(i.system.uses.max)]),
    choices: null,
    synced: synced || 0,
  };
}

/** The updates that put `play` on a Foundry actor: { actor: {...}, items: [{ _id, ... }] }. */
export function foundryUpdates(actor, play) {
  const now = foundryPlay(actor);
  const next = overlay(now, play);
  const update = {
    'system.attributes.hp.value': next.hp[0],
    'system.attributes.hp.temp': next.temp,
    'system.attributes.death.success': next.death[0],
    'system.attributes.death.failure': next.death[1],
  };
  for (const [id, , left] of next.pools) {
    const slot = /^slot(\d)$/.exec(id);
    const path = slot ? `spells.spell${slot[1]}` : id === 'pact' ? 'spells.pact' : `resources.${id.slice('foundry-'.length)}`;
    update[`system.${path}.value`] = left;
  }
  const items = [];
  if (play.hitDice[1] > 0) {
    let spent = Math.max(0, next.hitDice[1] - next.hitDice[0]);
    for (const item of classesOf(actor)) {
      const here = Math.min(spent, item.system.levels);
      spent -= here;
      if (here !== diceSpent(item)) items.push({ _id: item.id, [item.system.hd ? 'system.hd.spent' : 'system.hitDiceUsed']: here });
    }
  }
  for (const item of featsWithUses(actor)) {
    const [, , left, max] = next.uses.find(([id]) => id === foundryUseId(item));
    if (left === num(item.system.uses.value)) continue;
    items.push({ _id: item.id, ...('spent' in item.system.uses ? { 'system.uses.spent': max - left } : { 'system.uses.value': left }) });
  }
  return { actor: update, items };
}

// ---- the button ----

const SHOWN = 8;

function ago(at) {
  if (!at) return 'as DiceCloud has it';
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return 'changed just now';
  if (minutes < 60) return `changed ${minutes} min ago`;
  if (minutes < 48 * 60) return `changed ${Math.round(minutes / 60)} h ago`;
  return `changed ${Math.round(minutes / 1440)} days ago`;
}

/** Ask which sheet is right and who follows it: { from, all }, or null. `h` makes elements. */
export function askWhich(h, name, here, sheets, rows) {
  return new Promise((resolve) => {
    let from = sheets.reduce((latest, s) => (s.at > latest.at ? s : latest)).app;
    const close = (answer) => {
      overlayEl.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close(null);
    };
    const toAll = h('button', { type: 'button', class: 'cc-modal-choice cc-modal-use cc-sync-all', onClick: () => close({ from, all: true }) });
    const toHere = h('button', { type: 'button', class: 'cc-modal-choice cc-modal-use cc-sync-here', onClick: () => close({ from, all: false }) });
    const show = () => {
      toAll.textContent = `Use ${SHEETS[from]} on every sheet`;
      toHere.textContent = from === here ? 'Only here: nothing to change' : `Use ${SHEETS[from]} only here, on ${SHEETS[here]}`;
      toHere.disabled = from === here;
      for (const cell of table.querySelectorAll('[data-app]')) cell.classList.toggle('cc-sync-picked', cell.dataset.app === from);
    };
    const table = h('table', { class: 'cc-sync-table' },
      h('thead', null, h('tr', null, h('td'), ...sheets.map((s) => h('th', { scope: 'col', dataset: { app: s.app } },
        h('label', null,
          h('input', { type: 'radio', name: 'cc-sync-from', value: s.app, checked: s.app === from ? 'checked' : null, onChange: () => { from = s.app; show(); } }),
          ` ${SHEETS[s.app]}`),
        h('div', { class: 'cc-sync-when', text: `${s.app === here ? 'this sheet, ' : ''}${ago(s.at)}` }))))),
      h('tbody', null, ...rows.slice(0, SHOWN).map((row) => h('tr', null,
        h('th', { scope: 'row', text: row.label }),
        ...row.values.map((value, i) => h('td', { dataset: { app: sheets[i].app }, text: value ?? 'not there' }))))));
    const missing = Object.keys(SHEETS).filter((app) => !sheets.some((s) => s.app === app)).map((app) => SHEETS[app]);
    const notes = [
      rows.length > SHOWN ? `And ${rows.length - SHOWN} more.` : '',
      sheets.some((s) => s.app === 'foundcloud') ? 'Foundry has no switches.' : '',
      missing.length ? `Nothing to compare yet from ${missing.join(' or ')}.` : '',
    ].filter(Boolean).join(' ');
    const box = h('div', { class: 'cc-modal cc-sync', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sync sheets' },
      h('div', { class: 'cc-modal-title', text: 'Sync sheets' }),
      h('div', { class: 'cc-modal-sub', text: `${name} is not the same everywhere. Which sheet is right?` }),
      h('div', { class: 'cc-sync-scroll' }, table),
      notes ? h('div', { class: 'cc-modal-sub cc-sync-notes', text: notes }) : null,
      h('div', { class: 'cc-modal-choices' }, toAll, toHere),
      h('button', { type: 'button', class: 'cc-modal-cancel', text: 'Cancel', onClick: () => close(null) }));
    const overlayEl = h('div', { class: 'cc-modal-overlay', onClick: (event) => { if (event.target === overlayEl) close(null); } }, box);
    document.querySelector('.cc-sync')?.parentElement.remove();
    show();
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlayEl);
    box.querySelector('input:checked')?.focus({ preventScroll: true });
  });
}

let asking = false;

/**
 * The player pressed Sync. `sheet`:
 *   app, name, h       which sheet this is, the character's name, core's h()
 *   playNow()          what this sheet has
 *   read()             the character's live_state from the cloud
 *   share(shared)      save live_state.shared
 *   take(play, at)     put `play` (null: nothing) on this sheet and note the time
 *   notify(text, kind) 'info' | 'success' | 'error'
 */
export async function syncSheets(sheet) {
  if (asking) return;
  asking = true;
  const { app: here, notify } = sheet;
  try {
    const state = await sheet.read();
    const sheets = sheetsIn(state, here, sheet.playNow());
    if (sheets.length < 2) {
      const others = Object.keys(SHEETS).filter((app) => app !== here).map((app) => SHEETS[app]).join(' or ');
      notify(`Nothing to sync with yet. Open ${sheet.name} once on ${others}, signed in to the same account.`, 'info');
      return;
    }
    const rows = differences(sheets);
    if (!rows.length) {
      notify(`${sheet.name} is the same on ${sheets.map((s) => SHEETS[s.app]).join(' and ')}.`, 'success');
      return;
    }
    const answer = await askWhich(sheet.h, sheet.name, here, sheets, rows);
    if (!answer) return;
    const mine = answer.from === here;
    const play = { ...(mine ? sheet.playNow() : sheets.find((s) => s.app === answer.from).play) };
    delete play.synced;
    const last = sharedIn(state)?.at || 0;
    const at = answer.all ? Math.max(Date.now(), last + 1) : last;
    if (answer.all) await sheet.share({ at, from: answer.from, play });
    await sheet.take(mine ? null : play, at);
    notify(answer.all
      ? `Every sheet now follows ${SHEETS[answer.from]}. Open ones change within about ten seconds, the others when they are opened.`
      : `This sheet now has what ${SHEETS[answer.from]} has.`, 'success');
  } catch (error) {
    console.warn('Could not sync the sheets:', error);
    notify(`Could not sync: ${error.message}`, 'error');
  } finally {
    asking = false;
  }
}
