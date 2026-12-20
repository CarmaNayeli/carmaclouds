/**
 * What the old sheet layouts show of an item, and the rolls they make, in every
 * version of the dnd5e system: attacks and damage are "activities" since 4.0, and
 * the actor's roll methods changed their names and arguments in 4.1.
 */

const activitiesOf = (item) => [...(item.system.activities?.values?.() || [])];
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

export function itemFacts(item) {
  const { system } = item;
  const activities = activitiesOf(item);
  const attack = activities.find((a) => a.type === 'attack');
  const parts = system.activities
    ? activities.flatMap((a) => [...(a.damage?.parts || []), ...(a.type === 'heal' && a.healing ? [a.healing] : [])]).map((p) => p.formula || p.custom?.formula)
    : (system.damage?.parts || []).map((p) => p[0]);
  const damage = parts.filter(Boolean).join(' + ');
  const heals = system.activities ? activities.some((a) => a.type === 'heal') && !activities.some((a) => a.damage?.parts?.length) : system.actionType === 'heal';
  const bonus = Number(attack ? attack.attack.bonus : system.attack?.bonus || system.attackBonus);
  const start = system.activities ? activities[0]?.activation?.type || system.activation?.type : system.activation?.type;
  // A Set once Foundry has read the item; a list in what was sent to it.
  const has = (name) => (system.properties ? [...system.properties].includes(name) : !!system.components?.[name]);
  return {
    hasAttack: system.activities ? !!attack : ['mwak', 'rwak', 'msak', 'rsak'].includes(system.actionType),
    attackBonus: bonus ? signed(bonus) : 'Attack',
    hasDamage: !!damage,
    damage,
    category: heals ? 'healing' : damage ? 'damage' : 'utility',
    actionType: start === 'bonus' || start === 'reaction' ? start : start && start !== 'none' && start !== 'special' ? 'action' : 'free',
    concentration: has('concentration'),
    ritual: has('ritual'),
    weight: typeof system.weight === 'object' ? system.weight?.value || 0 : system.weight || 0,
    attuned: system.attuned ?? system.attunement === 2,
    requiresAttunement: system.attuned === undefined ? system.attunement === 1 : !!system.attunement && !system.attuned,
  };
}

/** Roll an item's attack or damage. `mode`: { advantage } or { disadvantage }. */
export function rollItem(item, what, mode = {}) {
  if (!item.system.activities) return what === 'attack' ? item.rollAttack(mode) : item.rollDamage();
  const activities = activitiesOf(item);
  return what === 'attack'
    ? activities.find((a) => a.type === 'attack')?.rollAttack(mode)
    : activities.find((a) => a.damage?.parts?.length || a.type === 'heal')?.rollDamage();
}

/** A check, save or skill. */
export function rollActor(actor, what, key, mode = {}) {
  if (actor.rollAbilityCheck) {
    if (what === 'skill') return actor.rollSkill({ skill: key, ...mode });
    return actor[what === 'save' ? 'rollSavingThrow' : 'rollAbilityCheck']({ ability: key, ...mode });
  }
  if (what === 'skill') return actor.rollSkill(key, mode);
  return actor[what === 'save' ? 'rollAbilitySave' : 'rollAbilityTest'](key, mode);
}

/** A save's total: a number in version 3, an object since 4. */
export function saveTotal(ability) {
  const { save } = ability;
  return Number(typeof save === 'object' ? save?.value : save) || 0;
}
