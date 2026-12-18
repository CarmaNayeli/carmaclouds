/**
 * The one place that decides what a stored character looks like.
 *
 * `carmaclouds_characters` is an array of entries:
 *   { id, name, level, class, race, preview, raw, syncedAt, rollcloud, ... }
 *
 * - `raw` is the DiceCloud copy. Syncing replaces it.
 * - `rollcloud` is the sheet as it is being played: current HP, spell slots,
 *   used resources. It exists nowhere else, so only the sheet itself or an
 *   explicit "Push to Roll20" may replace it.
 *
 * Everything here is pure (no browser APIs), so it can be tested directly. The
 * background script owns reading and writing storage.
 */

/** Fields that belong to the entry, not to the sheet being played. */
import { applyLists, listsOf } from './sheet-lists.js';

const ENTRY_ONLY = ['raw', 'preview', 'syncedAt', 'lastSynced', 'platforms', 'rollcloud', 'owlcloud', 'foundcloud'];

function withoutEntryFields(data) {
  const sheet = { ...data };
  for (const key of ENTRY_ONLY) delete sheet[key];
  return sheet;
}

const isSheet = (data) => !!(data && data.hitPoints);

/**
 * Older versions saved the sheet's fields directly on the entry. Move them under
 * `rollcloud` instead of re-reading `raw`, which would reset HP and resources.
 */
export function normalizeEntry(entry) {
  if (!entry || entry.rollcloud || !isSheet(entry)) return entry;
  return {
    id: entry.id,
    name: entry.name,
    level: entry.level ?? entry.preview?.level,
    class: entry.class ?? entry.preview?.class,
    race: entry.race ?? entry.preview?.race,
    preview: entry.preview,
    syncedAt: entry.syncedAt,
    lastSynced: entry.lastSynced,
    platforms: entry.platforms,
    raw: entry.raw,
    rollcloud: { ...withoutEntryFields(entry), id: entry.id },
    owlcloud: entry.owlcloud ?? null,
    foundcloud: entry.foundcloud ?? null,
  };
}

/** Find a character by DiceCloud id, or by the older "slot-N" position. */
export function findCharacter(characters, idOrSlot) {
  if (!idOrSlot || !characters) return null;
  const byId = characters.find((c) => c.id === idOrSlot);
  if (byId) return byId;
  const slot = /^slot-(\d+)$/.exec(idOrSlot);
  return slot ? characters[Number(slot[1]) - 1] || null : null;
}

/** The character to use when none was asked for by name. */
export function pickActive(characters, activeId) {
  if (!characters || characters.length === 0) return null;
  const time = (c) => Date.parse(c.syncedAt || c.lastSynced || '') || 0;
  return findCharacter(characters, activeId)
    || characters.reduce((best, c) => (time(c) > time(best) ? c : best));
}

/**
 * Save what the sheet (or a push) sent. `data` is either a bare sheet, or a full
 * entry carrying its own `rollcloud`.
 */
export function storeCharacter(characters, data, slotId) {
  const id = data?.id || data?.dicecloud_character_id || findCharacter(characters, slotId)?.id || slotId;
  if (!id) throw new Error('Character data missing ID and no slotId provided');

  const index = characters.findIndex((c) => c.id === id);
  const existing = index >= 0 ? normalizeEntry(characters[index]) : null;

  let next;
  if (data.rollcloud || !isSheet(data)) {
    next = { ...existing, ...data, id, raw: data.raw || existing?.raw };
    // A fresh copy from DiceCloud keeps the player's items, companions and notes.
    if (data.rollcloud && existing?.rollcloud) next.rollcloud = applyLists(data.rollcloud, listsOf(existing.rollcloud));
    if (!data.rollcloud && existing?.rollcloud) next.rollcloud = existing.rollcloud;
  } else {
    next = {
      ...(existing || normalizeEntry({ ...data, id })),
      id,
      rollcloud: { ...withoutEntryFields(data), id },
    };
    next.raw = existing?.raw || data.raw;
  }

  const result = characters.slice();
  if (index >= 0) result[index] = next;
  else result.push(next);
  return result;
}

/** Ids of cloud rows we don't have, or have an older copy of. */
export function staleCloudIds(characters, rows, removedIds = []) {
  return rows
    .filter((row) => {
      const id = row.dicecloud_character_id;
      if (!id || removedIds.includes(id)) return false;
      const local = characters.find((c) => c.id === id);
      if (!local || !local.raw) return true;
      const seen = Math.max(...[local.cloudUpdatedAt, local.syncedAt, local.lastSynced].map((t) => Date.parse(t || '') || 0));
      return (Date.parse(row.updated_at || '') || 0) > seen;
    })
    .map((row) => row.dicecloud_character_id);
}

/** Merge full cloud rows in, leaving any sheet that is being played alone. */
export function mergeCloudRows(characters, rows) {
  const result = characters.slice();
  for (const row of rows) {
    let raw = row.raw_dicecloud_data;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    const usable = raw && raw.creature && raw.variables && raw.properties ? raw : null;
    const id = row.dicecloud_character_id;
    const index = result.findIndex((c) => c.id === id);
    const existing = index >= 0 ? normalizeEntry(result[index]) : null;
    if (!usable && !existing) continue; // nothing we could show

    const entry = {
      ...existing,
      id,
      name: row.character_name || existing?.name || 'Unknown',
      level: row.level ?? existing?.level ?? '?',
      class: row.class || existing?.class || 'No Class',
      race: row.race || existing?.race || 'Unknown',
      raw: usable || existing?.raw,
      lastSynced: row.updated_at || existing?.lastSynced,
      cloudUpdatedAt: row.updated_at,
      rollcloud: existing?.rollcloud ?? null,
    };
    entry.preview = { level: entry.level, class: entry.class, race: entry.race };
    if (index >= 0) result[index] = entry;
    else result.push(entry);
  }
  return result;
}

/**
 * Runs storage updates one at a time. Each update reads the whole list, changes
 * one character and writes the list back, so two overlapping saves would
 * otherwise drop one of them.
 */
export function createQueue() {
  let last = Promise.resolve();
  return (task) => {
    const run = last.then(task, task);
    last = run.catch(() => {});
    return run;
  };
}
