/**
 * Gives the Roll20 sheet's own data the numbers the shared reading of DiceCloud
 * (the IR, from @carmaclouds/core) has for the same spells and actions: attack
 * rolls, damage, free casts and pools such as Lay on Hands. The sheet shows the
 * IR and rolls from its own data, so both have to say the same.
 *
 * Pure functions, no browser APIs.
 */
import { isPool } from '@carmaclouds/core/ir';

const d20 = (bonus) => `1d20${bonus >= 0 ? '+' : ''}${bonus}`;
const modeOf = ({ advantage, fail }) => (advantage || fail ? { advantage: advantage || 0, fail: !!fail } : null);
/** One dice roll in the names both the sheet and the chat card read. */
const rollOf = ({ formula, type, scaling }) => ({
  formula, damage: formula, type: type || '', damageType: type || '', name: '', ...(scaling ? { scaling } : {}),
});

const isHealing = (roll) => /heal/i.test(roll.damageType);

export function alignSpell(spell, entry, spellAttackBonus) {
  // No attack in DiceCloud, but the text says "make a spell attack".
  const told = spell.attackRoll === 'use_spell_attack_bonus';
  const attackRoll = entry.attack ? d20(entry.attack.bonus)
    : told && typeof spellAttackBonus === 'number' ? d20(spellAttackBonus) : told ? spell.attackRoll : '';
  const damageRolls = entry.damage.map(rollOf);
  return {
    ...spell,
    attackRoll,
    attackMode: entry.attack ? modeOf(entry.attack) : null,
    damageRolls,
    damage: damageRolls[0]?.damage || '',
    damageType: damageRolls[0]?.damageType || '',
    isLifesteal: !!spell.isLifesteal && damageRolls.some(isHealing) && !damageRolls.every(isHealing),
    castWithoutSpellSlots: entry.spell?.castWithoutSpellSlots === true,
  };
}

export function alignAction(action, entry) {
  const [first, ...more] = entry.damage.map(rollOf);
  return {
    ...action,
    attackRoll: entry.attack ? d20(entry.attack.bonus) : '',
    attackMode: entry.attack ? modeOf(entry.attack) : null,
    ...(first ? { damage: first.damage, damageType: first.damageType } : {}),
    // Rolled together with the first: a flaming sword's fire, say.
    ...(more.length ? { moreDamage: more } : {}),
  };
}

/** Pools DiceCloud keeps as health bars (Lay on Hands), as resources. */
export function barResources(ir) {
  return ir.attributes.filter((a) => a.type === 'healthBar' && isPool(a)).map((a) => ({
    id: a.id,
    name: a.name,
    current: a.total - a.damage,
    max: a.total,
    reset: a.reset || '',
    variableName: a.variableName,
  }));
}

export function align(ir, { spells, actions, spellAttackBonus }) {
  const byId = new Map(ir.actions.map((a) => [a.id, a]));
  const each = (items, change) => items.map((item) => (byId.has(item.id) ? change(item, byId.get(item.id)) : item));
  return {
    spells: each(spells, (spell, entry) => alignSpell(spell, entry, spellAttackBonus)),
    actions: each(actions, alignAction),
  };
}
