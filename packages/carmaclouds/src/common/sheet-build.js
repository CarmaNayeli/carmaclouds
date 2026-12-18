/**
 * Work out a Roll20 sheet again from the DiceCloud copy and the player's patches
 * (sheet-edits.js), keeping play values (HP, slots, uses), companions, notes and
 * anything else only the sheet has.
 */
import { PARSER_VERSION, parseForRollCloud } from '../content/dicecloud-extraction.js';
import { applyPlay, capturePlay } from './play-state.js';
import { applyEdits, editsKey, emptyEdits } from './sheet-edits.js';
import { editsOf } from './sheet-lists.js';

/**
 * Whether a sheet was worked out from different patches than it carries or by an
 * older version of the parser, or DiceCloud has since overruled a patch.
 */
export function needsBuild(sheet, raw) {
  if (!sheet) return false;
  if ((sheet.parserVersion || 1) < PARSER_VERSION) return true;
  const edits = editsOf(sheet);
  if (editsKey(edits) !== (sheet.editsBuilt ?? editsKey(undefined))) return true;
  return Object.keys(edits.props).length > 0 && applyEdits(raw, edits).overwritten.length > 0;
}

/** Temporary hit points DiceCloud would give, as a total. */
function tempTotal(raw) {
  const v = raw?.variables?.tempHP ?? raw?.variables?.temporaryHitPoints;
  const n = v && typeof v === 'object' ? v.total ?? v.value : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/** The DiceCloud copy with this sheet's patches in. */
export const patchedRaw = (raw, sheet) => applyEdits(raw, editsOf(sheet)).raw;

/**
 * The sheet worked out again. `overwrittenNotice` lists edits DiceCloud has
 * overruled since, for the sheet to tell the player.
 *
 * Temporary hit points are a play value, so they stay as they were, except that
 * equipment that grants some (or took some away) moves them by the same amount,
 * as DiceCloud does.
 */
export function buildSheet(raw, current, id) {
  const { raw: patched, edits, overwritten } = applyEdits(raw, editsOf(current));
  const fresh = { ...parseForRollCloud(patched, id), id };

  const next = applyPlay(fresh, capturePlay(current));
  const builtWith = current?.editsBuilt ? JSON.parse(current.editsBuilt) : emptyEdits();
  if (current && editsKey(builtWith) !== editsKey(edits)) {
    const change = tempTotal(patched) - tempTotal(applyEdits(raw, builtWith).raw);
    if (change) next.temporaryHP = Math.max(0, (next.temporaryHP || 0) + change);
  }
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
