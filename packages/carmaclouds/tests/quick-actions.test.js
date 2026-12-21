/** Quick Actions: which actions are in it, and what everyone can do. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { normalize, quickActions } = await load('../core/src/ir/index.ts');

const ability = (name, value) => ({ _id: name, type: 'attribute', name, variableName: name, attributeType: 'ability', value, total: value, modifier: Math.floor((value - 10) / 2) });
function character({ strength = 14, dexterity = 16, classes = [['Fighter', 1]], properties = [], athletics = 4 } = {}) {
  const abilities = { strength, dexterity, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };
  return normalize({
    creature: { _id: 'a', name: 'Ash' },
    variables: {},
    properties: [
      ...Object.entries(abilities).map(([name, value]) => ability(name, value)),
      { _id: 'prof', type: 'attribute', name: 'Proficiency Bonus', variableName: 'proficiencyBonus', attributeType: 'modifier', value: 2, total: 2 },
      { _id: 'hd', type: 'attribute', name: 'd10 Hit Dice', variableName: 'd10HitDice', attributeType: 'hitDice', hitDiceSize: 'd10', value: 1, total: 1 },
      { _id: 'ath', type: 'skill', name: 'Athletics', variableName: 'athletics', skillType: 'skill', ability: 'strength', value: athletics, proficiency: 1 },
      ...classes.flatMap(([name, level]) => [
        { _id: `c-${name}`, type: 'class', name, variableName: name.toLowerCase(), level },
        ...Array.from({ length: level }, (_, i) => ({ _id: `${name}${i}`, type: 'classLevel', name, variableName: name.toLowerCase(), level: i + 1, ancestors: [{ id: `c-${name}` }] })),
      ]),
      ...properties,
    ].map((p) => ({ ancestors: [], ...p })),
  });
}
const summary = (ir) => {
  const { actions, checks } = quickActions(ir);
  return [...actions.map((a) => [a.name, a.attack?.bonus, ...a.damage.map((d) => d.formula)]), ...checks.map((c) => [c.name, c.bonus])];
};
const weapon = (id, name, equipped = true) => [
  { _id: id, type: 'item', name, equipped, quantity: 1 },
  { _id: `${id}a`, type: 'attack', name, roll: { value: 5 }, parent: { id }, ancestors: [{ id }] },
  { _id: `${id}d`, type: 'damage', amount: { value: '1d8 + 3' }, damageType: 'piercing', parent: { id }, ancestors: [{ id }] },
];

test('everyone can strike unarmed, improvise, grapple and shove', () => {
  assert.deepEqual(summary(character()), [['Unarmed Strike', 4, '3'], ['Improvised Weapon', 2, '1d4+2'], ['Grapple', 4], ['Shove', 4]]);
});

test('a weak character never heals with a punch', () => {
  assert.deepEqual(summary(character({ strength: 6 })).slice(0, 2), [['Unarmed Strike', 0, '0'], ['Improvised Weapon', -2, '1d4-2']]);
});

test('monks use Dexterity and their martial arts die', () => {
  assert.deepEqual(summary(character({ classes: [['Monk', 5]] }))[0], ['Unarmed Strike', 5, '1d6+3']);
});

test('a tavern brawler hits harder with fists and furniture', () => {
  const ir = character({ properties: [{ _id: 'tb', type: 'feature', name: 'Tavern Brawler' }] });
  assert.deepEqual(summary(ir).slice(0, 2), [['Unarmed Strike', 4, '1d4+2'], ['Improvised Weapon', 4, '1d4+2']]);
});

test('equipped weapons come first, unequipped ones stay away, and features stay features', () => {
  const ir = character({ properties: [
    { _id: 'claws', type: 'action', name: "Cat's Claws", attackRoll: { value: 4 }, actionType: 'action' },
    { _id: 'wind', type: 'action', name: 'Second Wind', actionType: 'bonus' },
    ...weapon('rapier', 'Rapier'), ...weapon('bow', 'Longbow', false),
  ] });
  assert.deepEqual(quickActions(ir).actions.map((a) => a.name), ['Rapier', "Cat's Claws", 'Unarmed Strike', 'Improvised Weapon']);
});

test("DiceCloud's own unarmed strike and grapple replace the built-in ones", () => {
  const ir = character({ properties: [
    { _id: 'u', type: 'action', name: 'Unarmed Strike', attackRoll: { value: 9 } },
    { _id: 'g', type: 'action', name: 'Grapple' },
  ] });
  const quick = quickActions(ir);
  assert.deepEqual([...quick.actions, ...quick.checks].map((a) => a.name), ['Unarmed Strike', 'Grapple', 'Improvised Weapon', 'Shove']);
  assert.equal(quick.actions[0].attack.bonus, 9);
});

test('other games have no built-in actions', () => {
  const ir = normalize({ creature: { _id: 'a', name: 'Ash' }, variables: {}, properties: [] });
  assert.deepEqual(summary(ir), []);
});
