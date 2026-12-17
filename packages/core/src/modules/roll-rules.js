/**
 * Roll Rules Module
 *
 * Reads from the character what changes its rolls: a wider critical range
 * (Improved and Superior Critical) and extra spell damage (Arcane Firearm).
 *
 * Loaded as a plain script (no ES6 modules) to export to globalThis.
 */

(function() {
  'use strict';

  const textOf = (item) => `${item.name || ''} ${item.summary || ''} ${item.description || ''}`.toLowerCase();

  /** Lowest d20 that is a critical hit with a weapon: 20, or less for a Champion. */
  function critMinimum(character) {
    let lowest = 20;
    for (const item of [...(character?.triggers || []), ...(character?.features || [])]) {
      const name = (item?.name || '').toLowerCase();
      // "Death Save Expanded Crit Range" and the like are about other rolls.
      if (!/\bcrit/.test(name) || /death|save|spell|hex/.test(name)) continue;
      if (/superior critical/.test(name)) lowest = Math.min(lowest, 18);
      else if (/improved critical/.test(name)) lowest = Math.min(lowest, 19);
      else {
        const range = /\b(1[89])\s*(?:-|–|to|or)\s*(?:a\s+)?20\b/.exec(textOf(item));
        if (range) lowest = Math.min(lowest, Number(range[1]));
      }
    }
    return lowest;
  }

  /** The critical range for one roll. Champion features are for weapon attacks only. */
  function critMinimumFor(character, rollName) {
    return /spell attack/i.test(rollName || '') ? 20 : critMinimum(character);
  }

  /** Dice that can be added to one damage roll of a spell: [{ name, formula }]. */
  function spellDamageBonuses(character) {
    const found = [];
    for (const item of [...(character?.triggers || []), ...(character?.features || [])]) {
      if (!item?.name || found.some((b) => b.name.toLowerCase() === item.name.toLowerCase())) continue;
      if (/^arcane firearm$/i.test(item.name.trim())) {
        found.push({ name: item.name, formula: '1d8' });
        continue;
      }
      // Homebrew triggers: only when the text says it's a bonus to a spell's damage roll.
      const text = textOf(item);
      const dice = /\b(\d+d\d+)\b/.exec(text);
      if ((character.triggers || []).includes(item) && dice
        && /spell/.test(text) && /damage roll/.test(text) && /\b(add|bonus|extra|additional)\b/.test(text)) {
        found.push({ name: item.name, formula: dice[1] });
      }
    }
    return found;
  }

  globalThis.RollRules = { critMinimum, critMinimumFor, spellDamageBonuses };
})();
