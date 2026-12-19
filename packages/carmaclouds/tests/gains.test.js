/**
 * What using an action gives its user: read from DiceCloud's adjustments by
 * normalize(), put on the sheet by applyGains() for Roll20 and Owlbear alike.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { normalize, applyGains, currentOf, shortOf, healSelf, adjustPool } = await load('tests/core-entry.js');

const prop = (_id, type, name, more = {}) => ({ _id, type, name, ancestors: [], ...more });
const attribute = (variableName, attributeType, total, more = {}) => prop(variableName, 'attribute', more.name || variableName, { variableName, attributeType, total, value: total, ...more });
const slot = (variableName, level, total) => attribute(variableName, 'spellSlot', total, { spellSlotLevel: { value: level } });
const under = (...ids) => ({ parent: { id: ids.at(-1) }, ancestors: ids.map((id) => ({ id })), inactive: true, deactivatedByAncestor: true });
const gives = (_id, stat, amount, at, more = {}) => prop(_id, 'adjustment', '', { stat, operation: 'increment', target: 'self', amount: { calculation: String(amount), value: amount }, ...under(...at), ...more });
const ir = (...properties) => normalize({
  creature: { _id: 'c', name: 'Vex' }, variables: {},
  properties: [slot('slotLevel1', 1, 4), slot('slotLevel2', 2, 3), attribute('sorceryPoints', 'resource', 5, { name: 'Sorcery Points' }), ...properties],
});
const action = (character, name) => character.actions.find((a) => a.name === name);
const sheet = (more = {}) => ({
  hitPoints: { current: 10, max: 20 }, temporaryHP: 0,
  spellSlots: { level1SpellSlots: 4, level1SpellSlotsMax: 4, level2SpellSlots: 1, level2SpellSlotsMax: 3 },
  resources: [{ name: 'Sorcery Points', variableName: 'sorceryPoints', current: 1, max: 5 }], ...more,
});
const noRoll = () => assert.fail('nothing to roll');

test('a spell slot turned into sorcery points gives as many as its level', async () => {
  const c = ir(prop('s', 'spell', 'Convert', { level: 1 }), gives('g', 'sorceryPoints', '-slotLevel', ['s']));
  const data = sheet();
  assert.deepEqual(await applyGains(data, c, action(c, 'Convert').gains, { slotLevel: 3, roll: noRoll }), ['Sorcery Points 4/5']);
  await applyGains(data, c, action(c, 'Convert').gains, { slotLevel: 2, roll: noRoll });
  assert.equal(data.resources[0].current, 5, 'never above the maximum');
});

test('a list to pick from becomes choices, each with its own cost', async () => {
  const c = ir(
    slot('fontOfMagic1', 1, 0), slot('fontOfMagic2', 2, 0), slot('fontOfMagic5', 5, 0), attribute('pick', 'healthBar', 3),
    prop('a', 'action', 'Make Slot', { resources: { attributesConsumed: [{ variableName: 'sorceryPoints', quantity: { calculation: '["N/A",2,3,7][pick+1]', value: 7 } }] } }),
    prop('b', 'branch', '', { branchType: 'index', condition: { calculation: 'pick', value: 3 }, ...under('a') }),
    ...[1, 2, 5].map((n) => gives(`g${n}`, `fontOfMagic${n}`, -1, ['a', 'b'], { left: n })),
  );
  const { choices, gains } = action(c, 'Make Slot');
  assert.equal(gains, undefined);
  // No level 5 slots on this character, so that isn't offered.
  assert.deepEqual(choices.map((x) => [x.label, x.consumes[0].amount]), [['Level 1 spell slot', 2], ['Level 2 spell slot', 3]]);
  const data = sheet();
  assert.deepEqual(await applyGains(data, c, choices[0].gains, { roll: noRoll }), ['Level 1 slots 5/4'], 'a made slot goes above the maximum');
  adjustPool(data, c, 'slotLevel1', -1);
  assert.equal(data.spellSlots.level1SpellSlots, 4);
});

test('recovering a slot stops at the maximum', async () => {
  const c = ir(prop('a', 'action', 'Recover'), gives('g', 'slotLevel1', -1, ['a']));
  const data = sheet();
  assert.deepEqual(await applyGains(data, c, action(c, 'Recover').gains, { roll: noRoll }), ['Level 1 slots 4/4 (already full)']);
});

test('temporary HP is rolled and the higher one counts; a pool can be filled', async () => {
  const c = ir(
    attribute('focusPoint', 'resource', 6, { name: 'Focus' }), prop('a', 'action', 'Defend'),
    gives('g', 'tempHP', '2d6', ['a'], { operation: 'set' }), gives('h', 'focusPoint', 6, ['a'], { operation: 'set' }),
  );
  const data = sheet({ temporaryHP: 5, otherVariables: { focusPoint: 1 } });
  const rolled = [];
  const roll = (label, formula) => { rolled.push(formula); return 9; };
  assert.deepEqual(await applyGains(data, c, action(c, 'Defend').gains, { roll }), ['9 temporary HP', 'Focus 6/6']);
  assert.deepEqual(rolled, ['2d6']);
  assert.equal(data.temporaryHP, 9);
  await applyGains(data, c, action(c, 'Defend').gains.slice(0, 1), { roll: () => 3 });
  assert.equal(data.temporaryHP, 9);
  // Dice that didn't come back give nothing.
  assert.deepEqual(await applyGains(data, c, action(c, 'Defend').gains.slice(0, 1), { roll: () => null }), []);
});

test('only what happens to the user on use counts', () => {
  const c = ir(
    prop('a', 'action', 'Thing'),
    prop('buff', 'buff', 'Ward', under('a')), gives('g1', 'hitPoints', 1, ['a', 'buff'], { operation: 'set' }),
    prop('no', 'branch', '', { branchType: 'if', condition: { calculation: 'monk.level >= 10', value: false }, ...under('a') }), gives('g2', 'tempHP', 5, ['a', 'no']),
    prop('hit', 'branch', '', { branchType: 'hit', ...under('a') }), gives('g3', 'sorceryPoints', -1, ['a', 'hit']),
    gives('g4', 'sorceryPoints', -1, ['a'], { target: 'target' }),
    gives('g5', 'libraryCounter', -1, ['a']),
  );
  assert.equal(action(c, 'Thing').gains, undefined);
});

test('an adjustment that spends is a cost, and needs to be there', () => {
  const c = ir(prop('a', 'action', 'Spend'), gives('g', 'sorceryPoints', 2, ['a']));
  const { gains } = action(c, 'Spend');
  assert.equal(shortOf(sheet(), c, gains), 'Sorcery Points');
  const rich = sheet();
  rich.resources[0].current = 3;
  assert.equal(shortOf(rich, c, gains), null);
  assert.equal(currentOf(rich, c, c.byVar.sorceryPoints), 3);
});

test('healing itself is marked, and healing from 0 ends death saves', () => {
  const c = ir(
    prop('a', 'action', 'Second Wind'), prop('d', 'damage', '', { target: 'self', damageType: 'healing', amount: { value: '1d10 + 3' }, ...under('a') }),
    prop('b', 'action', 'Cure'), prop('e', 'damage', '', { target: 'target', damageType: 'healing', amount: { value: '1d8' }, ...under('b') }),
  );
  assert.equal(action(c, 'Second Wind').damage[0].self, true);
  assert.equal(action(c, 'Cure').damage[0].self, undefined);
  const data = { hitPoints: { current: 0, max: 8 }, deathSaves: { successes: 1, failures: 2 } };
  assert.equal(healSelf(data, 12), 'HP 8/8');
  assert.deepEqual(data.deathSaves, { successes: 0, failures: 0 });
});
