/**
 * Rules for rolls sent to Roll20: what counts as an attack or damage, when an
 * attack is a critical hit, and what a critical hit does to the damage.
 * Pure functions, no browser APIs.
 */

const hasDice = (formula) => /\d*d\d+/i.test(formula || '');
const hasD20 = (formula) => /d20(?!\d)/i.test(formula || '');

/** A weapon or spell attack roll (not a check, save or damage). */
export function isAttackRoll({ name = '', formula = '' }) {
  return hasD20(formula) && /attack/i.test(name) && !/damage|check|save|saving throw/i.test(name);
}

/** Damage dice, which a critical hit doubles. Healing and temporary HP don't count. */
export function isDamageRoll({ name = '', formula = '' }) {
  if (!hasDice(formula) || hasD20(formula)) return false;
  return !/heal|temp(orary)? hp|hit di(c)?e/i.test(name);
}

/** "2d6+1d8+3" -> "4d6+2d8+3" */
export function doubleDice(formula) {
  return (formula || '').replace(/(\d*)d(\d+)/gi, (_, count, sides) => `${(Number(count) || 1) * 2}d${sides}`);
}

/**
 * The d20 that counts, read from the tooltip Roll20 puts on a result, such as
 * 'Rolling 2d20kh1+5 = (<span class="basicdiceroll">7</span>+<span ...>19</span>)+5'.
 */
export function keptD20(tooltip) {
  const text = (tooltip || '').replace(/<[^>]*>/g, '');
  const match = /Rolling\s+(\d*)d20(kh1?|kl1?)?(?!\d)[^=]*=\s*\(([^)]*)\)/i.exec(text);
  if (!match) return null;
  const dice = match[3].split('+').map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= 20);
  if (dice.length === 0) return null;
  const keep = (match[2] || '').toLowerCase();
  if (keep.startsWith('kh')) return Math.max(...dice);
  if (keep.startsWith('kl')) return Math.min(...dice);
  return dice.length === 1 ? dice[0] : null;
}

/** `critMinimum` is the lowest d20 that is a critical hit for this attack. */
export function isCriticalHit(roll, d20) {
  return isAttackRoll(roll) && d20 >= (roll.critMinimum || 20);
}

export const CRIT_LASTS_MS = 30000;

/** Double the dice if this damage follows a critical hit. Returns the roll to make. */
export function applyPendingCrit(roll, pending, now = Date.now()) {
  if (!pending || now - pending.timestamp >= CRIT_LASTS_MS || !isDamageRoll(roll)) return roll;
  return { ...roll, name: `💥 CRITICAL HIT! ${roll.name}`, formula: doubleDice(roll.formula) };
}
