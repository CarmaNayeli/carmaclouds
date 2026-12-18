/**
 * Work out a Roll20 sheet again from the DiceCloud copy and the player's patches
 * (sheet-edits.js), keeping play values (HP, slots, uses), companions, notes and
 * anything else only the sheet has.
 */
import { parseForRollCloud } from '../content/dicecloud-extraction.js';
import { applyPlay, capturePlay } from './play-state.js';
import { applyEdits, armorClassChange, editsKey } from './sheet-edits.js';
import { editsOf } from './sheet-lists.js';

/**
 * Whether a sheet was worked out from different patches than it carries, or
 * DiceCloud has since overruled one of them.
 */
export function needsBuild(sheet, raw) {
  if (!sheet) return false;
  const edits = editsOf(sheet);
  if (editsKey(edits) !== (sheet.editsBuilt ?? editsKey(undefined))) return true;
  return Object.keys(edits.props).length > 0 && applyEdits(raw, edits).overwritten.length > 0;
}

/** The DiceCloud copy with this sheet's patches in. */
export const patchedRaw = (raw, sheet) => applyEdits(raw, editsOf(sheet)).raw;

/**
 * The sheet worked out again. `overwrittenNotice` lists edits DiceCloud has
 * overruled since, for the sheet to tell the player.
 */
export function buildSheet(raw, current, id) {
  const { raw: patched, edits, overwritten } = applyEdits(raw, editsOf(current));
  const fresh = { ...parseForRollCloud(patched, id), id };
  fresh.armorClass = (Number(fresh.armorClass) || 0) + armorClassChange(raw, patched);

  const next = applyPlay(fresh, capturePlay(current));
  // What only the sheet has (effects, colours, the last notice...), kept as it was.
  for (const [key, value] of Object.entries(current || {})) {
    if (!(key in fresh) && !(key in next)) next[key] = value;
  }
  delete next.edits;
  if (Object.keys(edits.props).length || edits.added.length) next.edits = edits;
  next.editsBuilt = editsKey(next.edits);
  const notice = new Set([...(current?.overwrittenNotice || []), ...(next.overwrittenNotice || []), ...overwritten]);
  if (notice.size) next.overwrittenNotice = [...notice];
  return next;
}
