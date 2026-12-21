/**
 * House rules a table can turn on or off for one character on the Roll20 sheet.
 * Each starts as the rules are written. The choice is kept on the sheet
 * (sheet.houseRules, only what differs), so it saves and goes to other devices
 * with the player's edits.
 *
 *   HouseRules.RULES                   what the settings show
 *   HouseRules.get(sheet, key)         the value for this character
 *   HouseRules.isCoin(item)            coins, for the coin weight rule
 *
 * Plain script: sets globalThis.HouseRules. No browser APIs.
 */
(function () {
  'use strict';

  const RULES = [
    {
      key: 'ammo', label: 'Track ammunition', fallback: true,
      help: 'On, attacks use up the arrows, bolts or other items DiceCloud says they use. Off, the count stays as it is.',
    },
    {
      key: 'components', label: 'Use up costly spell components', fallback: true,
      help: 'On, spells use up the components DiceCloud says they consume, such as a diamond for Revivify.',
    },
    {
      key: 'coinWeight', label: 'Coins have weight', fallback: true,
      help: 'On, coins count toward what the character carries (50 coins to the pound). Off, they weigh nothing.',
    },
    {
      key: 'crit', label: 'Critical hits', fallback: 'double',
      choices: [['double', 'Roll the damage dice twice'], ['max', 'Maximum damage dice, plus a roll']],
      help: 'How a critical hit adds to the damage dice of the next damage roll.',
    },
    {
      key: 'longRestHitDice', label: 'Hit dice back on a long rest', fallback: 'half',
      choices: [['half', 'Half of them'], ['all', 'All of them']],
      help: 'How many spent hit dice a long rest brings back.',
    },
    {
      key: 'ownInspiration', label: 'Bards can inspire themselves', fallback: false,
      help: 'On, a bard can spend a use of Bardic Inspiration to add the die to their own attack, check or save. The rules only let them give it to others.',
    },
  ];

  function get(sheet, key) {
    const rule = RULES.find((r) => r.key === key);
    const value = sheet?.houseRules?.[key];
    if (!rule) return undefined;
    if (rule.choices) return rule.choices.some(([v]) => v === value) ? value : rule.fallback;
    return typeof value === 'boolean' ? value : rule.fallback;
  }

  /** The rules as they differ from the defaults; what is kept on the sheet. */
  function changed(values) {
    const out = {};
    for (const rule of RULES) {
      const value = values?.[rule.key];
      if (value === undefined || value === rule.fallback) continue;
      if (rule.choices ? rule.choices.some(([v]) => v === value) : typeof value === 'boolean') out[rule.key] = value;
    }
    return out;
  }

  const COIN = /^(platinum|gold|electrum|silver|copper)(\s+(pieces?|coins?))?$|^(pp|gp|ep|sp|cp)$|^coins?$/i;
  const isCoin = (item) => COIN.test(String(item?.name || '').trim());

  globalThis.HouseRules = { RULES, get, changed, isCoin };
})();
