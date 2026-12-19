/** What on a character is spent and comes back, and when. */
import type { IRAttribute, ResetPeriod } from './types';

export const isPactSlot = (a: IRAttribute): boolean =>
  a.variableName === 'pactSlot' || (a.tags || []).includes('pactSpellSlot');

/** Hit points have their own place on a sheet; other health bars are pools. */
const HIT_POINTS = /^(hitPoints|hp|tempHP|temporaryHitPoints)$/i;

/** Anything with a current and a highest value that is spent and comes back. */
export function isPool(a: IRAttribute): boolean {
  if (!(a.total > 0)) return false;
  if (a.type === 'resource') return !/^spell level$/i.test(a.name.trim());
  if (a.type === 'hitDice') return true;
  // Without a level it isn't a slot for spells: DiceCloud keeps death saves this way.
  if (a.type === 'spellSlot') return (a.spellSlotLevel ?? 0) > 0 || isPactSlot(a);
  // Lay on Hands, a summon's HP. Not the choices some libraries keep in a health bar.
  return a.type === 'healthBar' && a.active && !HIT_POINTS.test(a.variableName) && !/^slot level/i.test(a.name.trim());
}

const SHORT = /^short[ _]?rest$|^shortOrLongRest$/i;
// Nothing on the sheets tells the time, so what returns at dawn comes with the night's rest.
const LONG = /^long[ _]?rest$|^(dawn|dusk|midnight|sunrise|sunset)/i;
// For sheets that don't say when a resource comes back (2014 rules).
const SHORT_BY_NAME = /\bki\b|channel divinity|action surge|second wind|superiority|wild shape|\bfocus point/i;
const LONG_BY_NAME = /sorcery|\brages?\b|bardic inspiration|lay on hands|\bluck(y)?\b|arcane recovery|hit dice/i;

/** Whether a rest fills this up. Without a reset only what the rules always bring back. */
export function comesBack(kind: 'short' | 'long', reset: ResetPeriod | undefined, name = ''): boolean {
  if (reset) return SHORT.test(reset) || (kind === 'long' && LONG.test(reset));
  return SHORT_BY_NAME.test(name) || (kind === 'long' && LONG_BY_NAME.test(name));
}
