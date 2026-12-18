/**
 * Roll Rules Module
 *
 * Reads from the character what changes its rolls: a wider critical range
 * (Improved and Superior Critical), extra dice on a critical hit (Brutal
 * Critical, Savage Attacks), and extra weapon and spell damage.
 *
 * Loaded as a plain script (no ES6 modules) to export to globalThis.
 */

(function() {
  'use strict';

  const textOf = (item) => `${item.name || ''} ${item.summary || ''} ${item.description || ''}`.toLowerCase();

  const named = (character, pattern) => [...(character?.features || []), ...(character?.triggers || [])]
    .find((item) => pattern.test((item?.name || '').trim()));

  const abilityMod = (character, ability) => {
    const mods = character?.abilityMods || character?.attributeMods || {};
    return Number(mods[`${ability}Mod`] ?? mods[ability]) || 0;
  };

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
        const range = /\b(1[89])\s*(?:-|\u2013|to|or)\s*(?:a\s+)?20\b/.exec(textOf(item));
        if (range) lowest = Math.min(lowest, Number(range[1]));
      }
    }
    return lowest;
  }

  /** The critical range for one roll. Champion features are for weapon attacks only. */
  function critMinimumFor(character, rollName) {
    return /spell attack/i.test(rollName || '') ? 20 : critMinimum(character);
  }

  const RANGED = /\b(bow|shortbow|longbow|crossbow|sling|blowgun|pistol|musket|rifle|revolver|firearm|gun)\b/i;

  /** Whether an attack from the sheet is a melee weapon attack. Thrown weapons count as melee. */
  function isMelee(action) {
    const tags = (Array.isArray(action?.tags) ? action.tags : []).join(' ');
    if (/ranged/i.test(tags)) return /melee/i.test(tags);
    return !/spell/i.test(tags) && !RANGED.test(action?.name || '');
  }

  /** Extra weapon dice for Brutal Critical: 1, 2 from level 13, 3 from level 17. */
  function brutalCriticalDice(character) {
    if (named(character, /^brutal strike/i)) return 0; // 2024 rules: replaced by Brutal Strike
    const level = Number(character?.level) || 0;
    const barbarian = /^\s*barbarian\b[^/,&]*$/i.test(character?.class || '');
    if (!named(character, /^brutal critical/i) && !(barbarian && level >= 9)) return 0;
    return level >= 17 ? 3 : level >= 13 ? 2 : 1;
  }

  /** Extra weapon dice when the attack called `rollName` is a critical hit. */
  function critExtraDice(character, rollName) {
    if (/spell attack/i.test(rollName || '')) return 0;
    const weapon = (rollName || '').replace(/\s+attack$/i, '');
    const action = (character?.actions || []).find((a) => a?.name === weapon);
    if (!action || !isMelee(action)) return 0;
    const savage = named(character, /^savage attacks$/i) || /half[- ]orc/i.test(character?.race || '');
    return brutalCriticalDice(character) + (savage ? 1 : 0);
  }

  /** Dice that are always added to melee weapon damage: [{ name, formula }]. */
  function weaponDamageBonuses(character) {
    const smite = named(character, /^(improved divine smite|radiant strikes)$/i);
    return smite ? [{ name: smite.name, formula: '1d8' }] : [];
  }

  /**
   * What features add to one damage roll of a spell: [{ name, formula, checked }].
   * `formulas` are the spell's damage rolls; a modifier DiceCloud has already put
   * in them is left out. `checked` is false when only the player knows if it applies.
   */
  function spellDamageBonuses(character, spell = null, formulas = []) {
    const found = modifierBonuses(character, spell, formulas);
    for (const item of [...(character?.triggers || []), ...(character?.features || [])]) {
      if (!item?.name || found.some((b) => b.name.toLowerCase() === item.name.toLowerCase())) continue;
      if (/^arcane firearm$/i.test(item.name.trim())) {
        found.push({ name: item.name, formula: '1d8', checked: true });
        continue;
      }
      // Homebrew triggers: only when the text says it's a bonus to a spell's damage roll.
      const text = textOf(item);
      const dice = /\b(\d+d\d+)\b/.exec(text);
      if ((character.triggers || []).includes(item) && dice
        && /spell/.test(text) && /damage roll/.test(text) && /\b(add|bonus|extra|additional)\b/.test(text)) {
        found.push({ name: item.name, formula: dice[1], checked: true });
      }
    }
    return found;
  }

  // Features that add an ability modifier to a spell's damage.
  const SPELL_MODIFIERS = [
    { name: /^potent spellcasting/i, ability: 'wisdom', applies: (spell) => Number(spell.level || 0) === 0 },
    { name: /^empowered evocation/i, ability: 'intelligence', applies: (spell) => /evocation/i.test(spell.school || '') },
    // Only for the damage type of the sorcerer's ancestry, so the player ticks it.
    { name: /^elemental affinity/i, ability: 'charisma', applies: () => true, checked: false },
  ];

  function modifierBonuses(character, spell, formulas) {
    if (!spell) return [];
    const found = [];
    for (const rule of SPELL_MODIFIERS) {
      const feature = named(character, rule.name);
      const modifier = abilityMod(character, rule.ability);
      if (!feature || modifier <= 0 || !rule.applies(spell)) continue;
      const counted = new RegExp(`\\+\\s*${modifier}(?![\\dd])`);
      if (formulas.some((formula) => counted.test(formula || ''))) continue;
      found.push({ name: feature.name, formula: String(modifier), checked: rule.checked !== false });
    }
    return found;
  }

  globalThis.RollRules = {
    critMinimum, critMinimumFor, critExtraDice, brutalCriticalDice, isMelee, weaponDamageBonuses, spellDamageBonuses,
  };
})();
