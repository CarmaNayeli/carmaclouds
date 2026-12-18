/**
 * Companion stat blocks in a DiceCloud feature: the shapes found in real
 * characters (quoted lists, "Armor Class:", formulas, ranged and spell attacks).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { parseForRollCloud } = await load('src/content/dicecloud-extraction.js');

const companionsOf = (...features) => parseForRollCloud({
  creature: { _id: 'a', name: 'Ash' },
  variables: {},
  properties: features.map(([name, text], i) => ({ _id: `f${i}`, type: 'feature', name, description: { text } })),
}, 'a').companions;

test('a quoted stat block with the words written out', () => {
  const [wolf] = companionsOf(['Wolf Companion', [
    '> - **Armor Class** 13 (natural armor)',
    '> - **Hit Points** 11 (2d8 + 2)',
    '> - **Speed** 40 ft.',
    '>|STR|DEX|CON|INT|WIS|CHA|',
    '>|:---:|:---:|:---:|:---:|:---:|:---:|',
    '>|12 (+1)|15 (+2)|12 (+1)|3 (\u22124)|12 (+1)|6 (-2)|',
    '> ***Keen Hearing and Smell.*** The wolf has advantage on Wisdom (Perception) checks.',
    '> ***Bite.*** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 7 (2d4 + 2) piercing damage.',
  ].join('\n')]);
  assert.deepEqual([wolf.ac, wolf.hpMax, wolf.hp, wolf.speed], [13, 11, '11 (2d4 + 2)'.replace('2d4 + 2', '2d8 + 2'), '40 ft.']);
  assert.deepEqual(wolf.abilities.int, { score: 3, modifier: -4 });
  assert.deepEqual(wolf.abilities.cha, { score: 6, modifier: -2 });
  assert.deepEqual(wolf.features.map((f) => f.name), ['Keen Hearing and Smell']);
  assert.deepEqual(wolf.actions, [{
    name: 'Bite', type: 'attack', kind: 'Melee Weapon Attack', attackBonus: 4, reach: 'reach 5 ft.',
    damage: '2d4 + 2', damageType: 'piercing', hitText: '7 (2d4 + 2) piercing damage.',
  }]);
});

test('a summon with formulas, and ranged attacks with a bold bonus', () => {
  const [spirit] = companionsOf(['Summon Celestial', [
    '**Armor Class:** 11 + the level of the spell (natural armor) + 2 (Defender only)',
    '**Hit Points:** 40 + 10 for each spell level above 4th',
    '| STR | DEX | CON | INT | WIS | CHA |',
    '| :-: | :-: | :-: | :-: | :-: | :-: |',
    '| 16 (+3) | 14 (+2) | 16 (+3) | 10 (0) | 14 (+2) | 16 (+3) |',
    '***Radiant Bow (Avenger Only).*** *Ranged Weapon Attack:* +**7** to hit, range 150/600ft., one target. *Hit:* 2d6 + 2 + the spell\'s level radiant damage.',
    '***Radiant Mace (Defender Only):*** *Melee Weapon Attack:* **+7** to hit, reach 5 ft., one target. *Hit:* **1d10 + 3** radiant damage.',
  ].join('\n')]);
  assert.deepEqual([spirit.ac, spirit.hpMax], [11, 40]);
  assert.equal(spirit.abilities.int.modifier, 0);
  assert.deepEqual(spirit.actions.map((a) => [a.name, a.kind, a.attackBonus, a.reach, a.damage, a.damageType]), [
    ['Radiant Bow (Avenger Only)', 'Ranged Weapon Attack', 7, 'range 150/600ft.', '2d6 + 2', 'radiant'],
    ['Radiant Mace (Defender Only)', 'Melee Weapon Attack', 7, 'reach 5 ft.', '1d10 + 3', 'radiant'],
  ]);
});

test('the short form still works, and a flat hit or a negative bonus reads right', () => {
  const [owl] = companionsOf(['Familiar', [
    'Tiny beast, unaligned',
    '**AC** 11',
    '**HP** 1 (1d4 - 1)',
    '***Talons.*** *Melee Weapon Attack:* -1 to hit, reach 5 ft., one target. *Hit:* 1 slashing damage.',
  ].join('\n')]);
  assert.deepEqual([owl.size, owl.type, owl.ac, owl.hpMax], ['Tiny', 'beast', 11, 1]);
  assert.deepEqual([owl.actions[0].attackBonus, owl.actions[0].damage, owl.actions[0].damageType], [-1, '1', 'slashing']);
});

test('text without stats is not a companion', () => {
  assert.deepEqual(companionsOf(['Find Familiar', 'You gain the service of a familiar.']), []);
});
