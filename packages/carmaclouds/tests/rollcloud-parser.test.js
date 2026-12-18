import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { parseForRollCloud } = await load('src/content/dicecloud-extraction.js');

// Shaped like DiceCloud's own data: variables are computed attributes and skills,
// properties carry their type, and children point at their parents through ancestors.
const attr = (attributeType, more) => ({ type: 'attribute', attributeType, ...more });
const raw = () => ({
  creature: {
    _id: 'mira', name: 'Mira', picture: 'https://example.com/mira.png', alignment: 'Neutral Good',
    deathSave: { pass: 1, fail: 2, stable: false, canDeathSave: true },
    denormalizedStats: { xp: 6500, milestoneLevels: 0 },
  },
  variables: {
    level: { value: 5 },
    strength: { total: 8, value: 8 }, dexterity: { total: 16, value: 16 }, constitution: { total: 14, value: 14 },
    intelligence: { total: 10, value: 10 }, wisdom: { total: 12, value: 12 }, charisma: { total: 18, value: 18 },
    hitPoints: attr('healthBar', { total: 38, value: 20, damage: 18 }),
    tempHP: attr('healthBar', { total: 5, value: 5 }),
    armor: attr('stat', { total: 15, value: 15 }),
    speed: attr('stat', { total: 30, value: 30 }), flySpeed: attr('stat', { total: 60, value: 60 }),
    initiative: { type: 'skill', skillType: 'check', value: 3 },
    perception: { type: 'skill', skillType: 'skill', value: 4, passiveBonus: 5 },
    proficiencyBonus: attr('modifier', { total: 3, value: 3 }),
    sorceryPoints: attr('resource', { total: 5, value: 2, damage: 3 }),
    D6HitDice: attr('hitDice', { total: 5, value: 3 }),
    slotLevel1: attr('spellSlot', { total: 4, value: 1 }),
  },
  properties: [
    { _id: 'c1', type: 'class', name: 'Sorcerer', level: 5 },
    attr('spellSlot', { _id: 's1', name: '1st Level', variableName: 'slotLevel1', spellSlotLevel: { value: 1 }, total: 4, value: 1 }),
    attr('hitDice', { _id: 'hd', name: 'Hit Dice', variableName: 'D6HitDice', hitDiceSize: 'd6', total: 5, value: 3 }),
    attr('hitDice', { _id: 'ws', name: 'Wild Shape', variableName: 'wildShapeD8HitDice', hitDiceSize: 'd8', total: 4, value: 4 }),
    attr('resource', { _id: 'sp', name: 'Sorcery Points', variableName: 'sorceryPoints', total: 5, value: 2, reset: 'longRest' }),
    { _id: 'list', type: 'spellList', name: 'Sorcerer Spells', dc: { value: 15 }, attackRollBonus: { value: 7 }, ability: 'charisma' },
    {
      _id: 'bolt', type: 'spell', name: 'Fire Bolt', level: 0, school: 'evocation', actionType: 'action',
      castingTime: 'action', range: '120 feet', duration: 'Instantaneous', verbal: true, somatic: true,
      attackRoll: { calculation: 'spellList.attackRollBonus', value: 7 }, ancestors: [{ id: 'list' }],
    },
    { _id: 'bolt-d', type: 'damage', amount: { value: '2d10' }, damageType: 'fire', ancestors: [{ id: 'list' }, { id: 'bolt' }] },
    {
      _id: 'step', type: 'spell', name: 'Misty Step', level: 2, school: 'conjuration', actionType: 'bonus',
      castingTime: 'bonus action', verbal: true, castWithoutSpellSlots: true, uses: { value: 1 }, reset: 'longRest',
      ancestors: [{ id: 'list' }],
    },
    {
      _id: 'sand', type: 'spell', name: 'Sleep', level: 1, verbal: true, somatic: true, material: 'a pinch of sand',
      ancestors: [{ id: 'list' }],
    },
    { _id: 'flick', type: 'action', name: 'Quick Flick', actionType: 'bonus', attackRoll: { value: 5 }, tags: [] },
    { _id: 'flick-d', type: 'damage', amount: { value: '1d4+3' }, damageType: 'piercing', ancestors: [{ id: 'flick' }] },
    { _id: 'fire', type: 'damageMultiplier', name: 'Fire resistance', damageTypes: ['fire'], value: 0.5 },
    { _id: 'poison', type: 'damageMultiplier', name: 'Poison immunity', damageTypes: ['poison'], value: 0 },
    { _id: 'elvish', type: 'skill', skillType: 'language', name: 'Elvish', proficiency: 1 },
    { _id: 'thieves', type: 'skill', skillType: 'tool', name: "Thieves' Tools", proficiency: 1 },
    { _id: 'off', type: 'skill', skillType: 'tool', name: 'Not Proficient', proficiency: 0 },
  ],
});

test('RollCloud: stats come from the DiceCloud fields that hold them', () => {
  const sheet = parseForRollCloud(raw());
  assert.equal(sheet.level, 5);
  assert.deepEqual(sheet.hitPoints, { current: 20, max: 38 });
  assert.equal(sheet.temporaryHP, 5, 'DiceCloud calls it tempHP');
  assert.equal(sheet.armorClass, 15);
  assert.equal(sheet.passivePerception, 19, '10 + Perception + passive bonus');
  assert.deepEqual(sheet.deathSaves, { successes: 1, failures: 2, stable: false });
  assert.equal(sheet.xp, 6500);
  assert.equal(sheet.picture, 'https://example.com/mira.png');
  assert.deepEqual([sheet.spellSaveDC, sheet.spellAttackBonus], [15, 7]);
  assert.equal(sheet.speeds.fly, 60);
  assert.deepEqual(sheet.resistances, ['fire']);
  assert.deepEqual(sheet.immunities, ['poison']);
  assert.deepEqual(sheet.languages, ['Elvish']);
  assert.deepEqual(sheet.tools, ["Thieves' Tools"]);
});

test('RollCloud: hit dice leave out Wild Shape forms', () => {
  const { hitDice } = parseForRollCloud(raw());
  assert.deepEqual([hitDice.current, hitDice.max, hitDice.type], [3, 5, 'd6']);
});

test('RollCloud: every variable is there for formulas, with maximums for pools', () => {
  const { otherVariables } = parseForRollCloud(raw());
  assert.equal(otherVariables.sorceryPoints, 2);
  assert.equal(otherVariables.sorceryPointsMax, 5);
  assert.equal(otherVariables.level, 5);
  assert.equal(otherVariables.hitPointsMax, 38);
});

test('RollCloud: spells keep components, attack rolls, free casts and where they come from', () => {
  const { spells, spellSlots } = parseForRollCloud(raw());
  const bolt = spells.find((s) => s.name === 'Fire Bolt');
  assert.equal(bolt.components, 'V, S');
  assert.equal(bolt.attackRoll, '1d20+7');
  assert.equal(bolt.damage, '2d10');
  assert.equal(bolt.source, 'Sorcerer Spells');
  const step = spells.find((s) => s.name === 'Misty Step');
  assert.deepEqual([step.castWithoutSpellSlots, step.uses, step.reset, step.actionType], [true, 1, 'longRest', 'bonus']);
  assert.equal(spells.find((s) => s.name === 'Sleep').components, 'V, S, M (a pinch of sand)');
  assert.deepEqual(spellSlots.level1, { current: 1, max: 4 });
});

test("RollCloud: actions use DiceCloud's timing and a full attack roll", () => {
  const flick = parseForRollCloud(raw()).actions.find((a) => a.name === 'Quick Flick');
  assert.equal(flick.actionType, 'bonus');
  assert.equal(flick.attackRoll, '1d20+5');
  assert.match(flick.damage, /^1d4\s*\+\s*3$/);
});

test("RollCloud: a class's slots win over a feat's extra slot and a switched-off class", () => {
  const data = raw();
  const slot = (more) => ({ _id: `x${more.variableName}${more.total}`, type: 'attribute', attributeType: 'spellSlot', spellSlotLevel: { value: 1 }, value: more.total, ...more });
  const list = data.properties;
  list.push(slot({ name: 'Fey Touched', total: 1 }), slot({ name: 'Off', variableName: 'slotLevel1', total: 0, inactive: true }));
  assert.deepEqual(parseForRollCloud(data).spellSlots.level1, { current: 1, max: 4 });
});
