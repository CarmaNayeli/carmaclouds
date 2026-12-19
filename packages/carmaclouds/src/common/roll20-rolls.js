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

/** Whether a chat message shows this roll, and not one another player made in between. */
export function isResultOf(roll, chatText) {
  if (roll.message) return true; // written by a spell or action, without the roll's name
  const letters = (text) => (text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return letters(chatText).includes(letters(roll.name));
}

/** `critMinimum` is the lowest d20 that is a critical hit for this attack. */
export function isCriticalHit(roll, d20) {
  return isAttackRoll(roll) && d20 >= (roll.critMinimum || 20);
}

export const CRIT_LASTS_MS = 30000;

/** `extra` more of the weapon's own (first) dice: "2d12+4", 1 -> "2d12+4+1d12". */
function addWeaponDice(formula, extra) {
  const die = /d(\d+)/i.exec(formula || '');
  return die && extra > 0 ? `${formula}+${extra}d${die[1]}` : formula;
}

/** House rule: the damage dice at their maximum, plus a roll of them. "2d6+3" -> "2d6+12+3". */
export function maxPlusDice(formula) {
  return (formula || '').replace(/(\d*)d(\d+)/gi, (_, count, sides) => `${count}d${sides}+${(Number(count) || 1) * Number(sides)}`);
}

/**
 * More dice if this damage follows a critical hit: doubled, or by house rule
 * (pending.critRule 'max') at their maximum plus a roll. Then the dice from
 * Brutal Critical and the like. Returns the roll to make.
 */
export function applyPendingCrit(roll, pending, now = Date.now()) {
  if (!pending || now - pending.timestamp >= CRIT_LASTS_MS || !isDamageRoll(roll)) return roll;
  const more = pending.critRule === 'max' ? maxPlusDice(roll.formula) : doubleDice(roll.formula);
  return { ...roll, name: `CRITICAL HIT! ${roll.name}`, formula: addWeaponDice(more, pending.extraDice) };
}

/** Text that can't break out of a Roll20 template field or start a roll of its own. */
const fieldText = (text) => String(text ?? '').replace(/[{}]{2,}|\[\[|\]\]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Roll20 chat card for a roll from the sheet (the default template):
 *
 *   name        the title; Roll20 chat is matched to the roll by this (isResultOf)
 *   formula     rolled inline; prerolledResult shows a result rolled elsewhere
 *   advantage, disadvantage   from the status bar, which picks it on Roll20
 *   notes       ['[Advantage]', '[Bless: 1d4]', '[Fails automatically]', ...] from the sheet
 *   conditions  DiceCloud's conditions for the roll ("Only in darkness")
 *   onHit       an attack's damage, shown and not rolled: a critical hit doubles
 *               the damage dice, and that is only known once the attack is in
 *   damageType  for damage rolls
 *   critMinimum below 20 for attacks that crit sooner
 *   tracker     initiative: also put the result in Roll20's Turn Tracker for the
 *               token the player has selected (Roll20's own &{tracker})
 */
export function rollCard(roll) {
  const { name, formula, characterName, advantage, disadvantage, prerolledResult } = roll;
  let rolled = formula || '';
  const notes = (roll.notes || []).map((n) => String(n).replace(/^\[|\]$/g, '').trim()).filter(Boolean);
  let mode = notes.find((n) => /^(Advantage|Disadvantage|Advantage and disadvantage cancel out)$/i.test(n)) || '';

  // The status bar's choice, picked on Roll20 itself.
  if (!mode && hasD20(rolled) && !!advantage !== !!disadvantage) {
    rolled = rolled.replace(/1d20/, advantage ? '2d20kh1' : '2d20kl1');
    mode = advantage ? 'Advantage' : 'Disadvantage';
  }

  const title = characterName && !(name || '').includes(characterName) ? `${characterName} - ${name}` : name;
  const fields = [['name', title]];
  const hasResult = prerolledResult !== null && prerolledResult !== undefined;
  const tracker = roll.tracker && /initiative/i.test(name || '') ? ' &{tracker}' : '';
  fields.push(['Roll', hasResult ? fieldText(prerolledResult) : `[[${rolled}${tracker}]]`]);
  if (mode) fields.push(['Mode', mode]);
  if (notes.some((n) => /^Fails automatically$/i.test(n))) fields.push(['Result', 'Fails automatically']);
  if (isAttackRoll(roll) && roll.critMinimum && roll.critMinimum < 20) fields.push(['Crits on', `${roll.critMinimum}-20`]);
  if (roll.onHit) fields.push(['On hit', roll.onHit]);
  if (roll.damageType) fields.push(['Type', roll.damageType]);
  const effects = notes.filter((n) => !/^(Advantage|Disadvantage|Advantage and disadvantage cancel out|Fails automatically)$/i.test(n));
  if (effects.length) fields.push(['Effects', effects.join(', ')]);
  for (const c of (roll.conditions || []).filter(Boolean)) fields.push(['Note', c]);

  return `&{template:default} ${fields.map(([key, value], i) => `{{${key}=${i === 1 && !hasResult ? value : fieldText(value)}}}`).join(' ')}`;
}

/**
 * One line for Roll20 chat. Roll20 can send each line of the chat box as its
 * own message: a card would end at the first line break of a description, and
 * a line starting with / or ! would run as a chat or script command.
 */
export const oneLine = (message) => String(message ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim();
