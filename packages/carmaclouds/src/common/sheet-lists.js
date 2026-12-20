/**
 * What a player changes on the Roll20 sheet beyond play values: their patches to
 * the DiceCloud copy (sheet-edits.js: items, spells, actions, features,
 * proficiencies), their companions, and their notes.
 *
 * All of it is kept on the sheet, so it saves, and carries to other devices,
 * with HP. Companions found in DiceCloud keep their HP only while DiceCloud gives
 * them the same maximum. Things the player added are always kept.
 *
 * listsOf() takes them off a sheet; applyLists() puts them on another copy,
 * replacing whatever that copy had. Pure functions, no browser APIs.
 */
import { emptyEdits } from './sheet-edits.js';

const pick = (from, keys) => Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));

/** Whether a DiceCloud companion has been changed on the sheet. */
const companionEdited = (c) => c.removed || c.notes || (c.hpCurrent !== undefined && c.hpCurrent !== c.hpMax);

/**
 * The sheet's patches. Sheets from 2.8.11 kept inventory changes on the items
 * themselves (item.dc, custom items); those become patches here.
 */
export function editsOf(sheet) {
  const edits = structuredClone(sheet?.edits || emptyEdits());
  edits.props = edits.props || {};
  edits.added = edits.added || [];
  for (const item of sheet?.inventory || []) {
    if (item.custom && !edits.added.some((p) => p._id === item.id)) {
      edits.added.push({
        _id: item.id, type: 'item', name: item.name, quantity: item.quantity, weight: item.weight || 0,
        equipped: !!item.equipped, attuned: !!item.attuned, description: { text: item.description || '' },
      });
    } else if (item.dc && item.id && !edits.props[item.id]) {
      const fields = ['quantity', 'equipped', 'attuned'].filter((key) => item[key] !== item.dc[key]);
      if (fields.length || item.removed) {
        edits.props[item.id] = {
          label: item.name,
          ...(fields.length ? { set: pick(item, fields), dc: pick(item.dc, fields) } : {}),
          ...(item.removed ? { removed: true } : {}),
        };
      }
    }
  }
  return edits;
}

/** The player's changes on a sheet. */
export function listsOf(sheet) {
  const companions = sheet?.companions || [];
  return {
    edits: editsOf(sheet),
    companions: companions.filter((c) => !c.custom && c.id && companionEdited(c))
      .map((c) => [c.id, pick(c, ['name', 'hpCurrent', 'hpMax', 'removed', 'notes'])]),
    customCompanions: companions.filter((c) => c.custom),
    notes: sheet?.playerNotes || [],
    // Off: Owlbear Rodeo and Foundry get the character as DiceCloud has it.
    ...(sheet?.shareChanges === false ? { share: false } : {}),
    // The table's house rules (core/src/modules/house-rules.js), where they differ
    ...(sheet?.houseRules && Object.keys(sheet.houseRules).length ? { houseRules: { ...sheet.houseRules } } : {}),
    // Switches and prepared spells shared with the Owlbear sheet (choice-sync.js)
    ...(sheet?.chosen?.length ? { chosen: sheet.chosen } : {}),
    ...(sheet?.switchSync ? { switchSync: sheet.switchSync } : {}),
    // The last press of Sync this sheet took (sheet-sync.js)
    ...(sheet?.takenSyncAt ? { takenSyncAt: sheet.takenSyncAt } : {}),
  };
}

/** Lists saved by 2.8.11 kept inventory changes as items/custom. */
function upgrade(lists) {
  if (lists.edits || !(lists.items || lists.custom)) return lists;
  const inventory = [
    ...(lists.items || []).map(([id, edit]) => ({ id, name: id, ...edit })),
    ...(lists.custom || []),
  ];
  return { ...lists, edits: editsOf({ inventory }) };
}

/** The sheet as DiceCloud has it: no companion changes, nothing added. */
function withoutLists(sheet) {
  const next = structuredClone(sheet);
  if (Array.isArray(next.companions)) {
    next.companions = next.companions.filter((c) => !c.custom);
    for (const c of next.companions) {
      delete c.hpCurrent;
      delete c.removed;
      delete c.notes;
    }
  }
  delete next.playerNotes;
  delete next.edits;
  delete next.shareChanges;
  delete next.houseRules;
  delete next.chosen;
  delete next.switchSync;
  delete next.takenSyncAt;
  return next;
}

/**
 * A copy of the sheet carrying these changes instead of its own. The patches are
 * only stored here; the background works the sheet out again from them
 * (sheet-build.js) when they differ from what it was built with.
 */
export function applyLists(sheet, saved) {
  if (!sheet || !saved) return sheet;
  const lists = upgrade(saved);
  const next = withoutLists(sheet);

  if (Array.isArray(next.companions) || lists.customCompanions?.length) {
    next.companions = next.companions || [];
    for (const [id, edit] of lists.companions || []) {
      const c = next.companions.find((other) => other.id === id);
      if (!c) continue;
      if (typeof edit.hpCurrent === 'number' && edit.hpMax !== c.hpMax) {
        next.overwrittenNotice = [...(next.overwrittenNotice || []), `${c.name}'s HP`];
      }
      if (typeof edit.hpCurrent === 'number' && edit.hpMax === c.hpMax) c.hpCurrent = Math.max(0, Math.min(edit.hpCurrent, c.hpMax ?? edit.hpCurrent));
      if (edit.removed) c.removed = true;
      if (edit.notes) c.notes = edit.notes;
    }
    next.companions.push(...structuredClone(lists.customCompanions || []));
  }

  if (lists.notes?.length) next.playerNotes = structuredClone(lists.notes);
  if (lists.share === false) next.shareChanges = false;
  if (lists.houseRules && typeof lists.houseRules === 'object' && Object.keys(lists.houseRules).length) next.houseRules = { ...lists.houseRules };
  if (Array.isArray(lists.chosen) && lists.chosen.length) next.chosen = structuredClone(lists.chosen);
  if (Array.isArray(lists.switchSync)) next.switchSync = [...lists.switchSync];
  if (lists.takenSyncAt > 0) next.takenSyncAt = lists.takenSyncAt;
  const edits = lists.edits || emptyEdits();
  if (Object.keys(edits.props || {}).length || edits.added?.length) next.edits = structuredClone(edits);
  return next;
}
