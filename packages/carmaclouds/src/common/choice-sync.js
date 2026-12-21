/**
 * Keeping switches and prepared spells the same on the Roll20, Owlbear and Foundry
 * sheets. Foundry has only the spells.
 *
 * Each sheet notes what the player last chose there, and when, in its own play
 * record in the cloud (live_state):
 *
 *   chosen = [['switch' | 'prepare', property id, on, time], ...]   one per id
 *   sync   = [on, time]   the setting; the latest word on any sheet counts
 *
 * With the setting on, a sheet takes what another chose later than it did, and
 * notes it with the same time, so they settle instead of echoing each other.
 * Pure functions, no browser APIs.
 */
export const MAX_CHOSEN = 150; // the whole record may be 32 KB

const OPS = ['switch', 'prepare'];
const isChosen = (c) => Array.isArray(c) && c.length === 4 && OPS.includes(c[0]) && typeof c[1] === 'string'
  && typeof c[2] === 'boolean' && Number.isFinite(c[3]);
const clean = (chosen) => (Array.isArray(chosen) ? chosen.filter(isChosen) : []);
const sameKey = (a, b) => a[0] === b[0] && a[1] === b[1];

/** The list with these choices in, each with its own time. Oldest first; the oldest go when it's full. */
export function keepChosen(chosen, choices) {
  let next = clean(chosen);
  for (const c of clean(choices)) next = [...next.filter((other) => !sameKey(other, c)), c];
  return next.sort((a, b) => a[3] - b[3]).slice(-MAX_CHOSEN);
}

/** The player chose this now. Always later than what it replaces, whatever the clock says. */
export function noteChosen(chosen, op, id, on, now = Date.now()) {
  const before = clean(chosen).find((c) => sameKey(c, [op, id]));
  return keepChosen(chosen, [[op, id, !!on, Math.max(now, (before?.[3] || 0) + 1)]]);
}

/** Choices from before times were kept: older than any other. */
export function seedChosen(chosen, choices) {
  const known = clean(chosen);
  return keepChosen(known, choices.map(([op, id, on]) => [op, id, !!on, 1]).filter((c) => !known.some((k) => sameKey(k, c))));
}

/** What the other sheet chose later than this one. */
export function newerChosen(mine, theirs) {
  const known = clean(mine);
  // A full list has forgotten its oldest; anything older than it is old news.
  const floor = known.length >= MAX_CHOSEN ? Math.min(...known.map((c) => c[3])) : -1;
  return clean(theirs).filter((c) => c[3] > floor && c[3] > (known.find((k) => sameKey(k, c))?.[3] ?? -1));
}

const isSetting = (s) => Array.isArray(s) && s.length === 2 && typeof s[0] === 'boolean' && Number.isFinite(s[1]);

/** The setting as last changed on either sheet, or null when never touched. */
export function latestSync(mine, theirs) {
  if (!isSetting(theirs)) return isSetting(mine) ? mine : null;
  return isSetting(mine) && mine[1] >= theirs[1] ? mine : theirs;
}

/**
 * What this sheet should take from the others, [{ name, chosen, sync }]: the
 * setting as last changed anywhere, with it on the latest choices, and the names
 * of the sheets they came from.
 */
export function fromOthers(chosen, sync, others) {
  const setting = others.reduce((latest, other) => latestSync(latest, other.sync), isSetting(sync) ? sync : null);
  const latest = new Map();
  for (const { name, chosen: theirs } of setting?.[0] ? others : []) {
    for (const c of newerChosen(chosen, theirs)) {
      const key = `${c[0]} ${c[1]}`;
      if (!(latest.get(key)?.c[3] >= c[3])) latest.set(key, { c, name });
    }
  }
  const found = [...latest.values()].sort((a, b) => a.c[3] - b.c[3]);
  return { sync: setting, choices: found.map(({ c }) => c), from: [...new Set(found.map(({ name }) => name))].join(' and ') };
}

/** Turn the setting on or off now. */
export const setSync = (before, on, now = Date.now()) => [!!on, Math.max(now, (isSetting(before) ? before[1] : 0) + 1)];

/** The switches and prepared spells a set of patches (sheet-edits.js) changes: [[op, id, on]]. */
export function choicesIn(edits) {
  const found = [];
  const look = (id, fields) => {
    if (fields && 'enabled' in fields) found.push(['switch', id, !!fields.enabled]);
    if (fields && 'prepared' in fields) found.push(['prepare', id, !!fields.prepared]);
  };
  for (const [id, edit] of Object.entries(edits?.props || {})) look(id, edit.set);
  for (const p of edits?.added || []) if (p.type === 'spell' || p.type === 'toggle') look(p._id, p);
  return found;
}

/** Note the choices one edit made, however it was made (a switch, the spell's form, undoing it). */
export function noteEdit(chosen, raw, before, after, now = Date.now()) {
  const was = choicesIn(before);
  const is = choicesIn(after);
  const inDiceCloud = ([op, id]) => {
    const p = (raw?.properties || []).find((x) => x._id === id);
    return p ? !!(op === 'switch' ? p.enabled : p.prepared) : null;
  };
  const stateIn = (list, c) => list.find((other) => sameKey(other, c))?.[2] ?? inDiceCloud(c);
  let next = chosen;
  for (const c of [...is, ...was.filter((w) => !is.some((i) => sameKey(i, w)))]) {
    const on = stateIn(is, c);
    if (on !== null && on !== stateIn(was, c)) next = noteChosen(next, c[0], c[1], on, now);
  }
  return next;
}

/** "Barkskin on, Shield prepared", for telling the player. */
export function describeChosen(choices, nameOf) {
  const words = { switch: ['off', 'on'], prepare: ['not prepared', 'prepared'] };
  const said = choices.map(([op, id, on]) => [nameOf(id), words[op][Number(on)]]).filter(([name]) => name).map((x) => x.join(' '));
  return said.slice(0, 4).join(', ') + (said.length > 4 ? ` and ${said.length - 4} more` : '');
}
