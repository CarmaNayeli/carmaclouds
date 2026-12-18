/**
 * The lists a player edits on the Roll20 sheet: inventory, companions and notes.
 *
 * Edits are kept on the sheet itself, so they save, and carry to other devices,
 * with HP. A DiceCloud item that has been changed on the sheet remembers what
 * DiceCloud said (`dc`), and a fresh copy from DiceCloud keeps the edit only
 * while DiceCloud still says the same. Items, companions and notes the player
 * added are always kept.
 *
 * listsOf() takes the edits off a sheet; applyLists() puts them on another copy,
 * replacing whatever edits that copy had. Pure functions, no browser APIs.
 */

const ITEM_FIELDS = ['quantity', 'equipped', 'attuned'];

const sameAsDiceCloud = (item, dc) => ITEM_FIELDS.every((key) => (item[key] ?? null) === (dc?.[key] ?? null));
const pick = (from, keys) => Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));

/** Whether a DiceCloud companion has been changed on the sheet. */
const companionEdited = (c) => c.removed || c.notes || (c.hpCurrent !== undefined && c.hpCurrent !== c.hpMax);

/** The player's edits on a sheet. */
export function listsOf(sheet) {
  const inventory = sheet?.inventory || [];
  const companions = sheet?.companions || [];
  return {
    items: inventory.filter((item) => !item.custom && item.dc && item.id)
      .map((item) => [item.id, pick(item, [...ITEM_FIELDS, 'removed', 'dc'])]),
    custom: inventory.filter((item) => item.custom),
    companions: companions.filter((c) => !c.custom && c.id && companionEdited(c))
      .map((c) => [c.id, pick(c, ['hpCurrent', 'hpMax', 'removed', 'notes'])]),
    customCompanions: companions.filter((c) => c.custom),
    notes: sheet?.playerNotes || [],
  };
}

/** The sheet as DiceCloud has it: no edits, nothing added. */
function withoutLists(sheet) {
  const next = structuredClone(sheet);
  if (Array.isArray(next.inventory)) {
    next.inventory = next.inventory.filter((item) => !item.custom).map((item) => {
      if (!item.dc) return item;
      const restored = { ...item, ...item.dc };
      delete restored.dc;
      delete restored.removed;
      return restored;
    });
  }
  if (Array.isArray(next.companions)) {
    next.companions = next.companions.filter((c) => !c.custom);
    for (const c of next.companions) {
      delete c.hpCurrent;
      delete c.removed;
      delete c.notes;
    }
  }
  delete next.playerNotes;
  return next;
}

/** A copy of the sheet carrying these edits instead of its own. */
export function applyLists(sheet, lists) {
  if (!sheet || !lists) return sheet;
  const next = withoutLists(sheet);

  if (Array.isArray(next.inventory) || lists.custom?.length) {
    next.inventory = next.inventory || [];
    for (const [id, edit] of lists.items || []) {
      const item = next.inventory.find((other) => other.id === id);
      // DiceCloud changed it since: DiceCloud's word stands.
      if (!item || !sameAsDiceCloud(item, edit.dc)) continue;
      Object.assign(item, pick(edit, ITEM_FIELDS), { dc: edit.dc });
      if (edit.removed) item.removed = true;
    }
    next.inventory.push(...structuredClone(lists.custom || []));
  }

  if (Array.isArray(next.companions) || lists.customCompanions?.length) {
    next.companions = next.companions || [];
    for (const [id, edit] of lists.companions || []) {
      const c = next.companions.find((other) => other.id === id);
      if (!c) continue;
      if (typeof edit.hpCurrent === 'number' && edit.hpMax === c.hpMax) c.hpCurrent = Math.max(0, Math.min(edit.hpCurrent, c.hpMax ?? edit.hpCurrent));
      if (edit.removed) c.removed = true;
      if (edit.notes) c.notes = edit.notes;
    }
    next.companions.push(...structuredClone(lists.customCompanions || []));
  }

  if (lists.notes?.length) next.playerNotes = structuredClone(lists.notes);
  return next;
}
