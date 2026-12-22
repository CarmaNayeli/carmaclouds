/**
 * What the 2.8.44 audit against DiceCloud's own engine fixed: how a switch marks
 * what it switches off, a stat's base and rounding, duplicates DiceCloud overrides,
 * damage under a switch that is off, which armor class counts, and events.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const {
  normalize, deriveDnd, applyEdits, applyOp, emptyEdits, compareWithDiceCloud, parseForRollCloud,
} = await load('tests/core-entry.js', 'src/common/sheet-edits.js', 'src/common/sheet-ops.js', 'src/common/sheet-stats.js', 'src/content/dicecloud-extraction.js');
const { isQuick } = await load('../core/src/ir/quick.ts');

const prop = (_id, type, name, more = {}) => ({ _id, type, name, ancestors: [], ...more });
const under = (...ids) => ({ parent: { id: ids.at(-1) }, ancestors: ids.map((id) => ({ id })) });
const flip = (raw, id, on) => {
  const out = applyEdits(raw, applyOp(emptyEdits(), raw, { op: 'switch', id, label: id, on }));
  return (pid) => out.raw.properties.find((p) => p._id === pid);
};

test('a switch turned off by hand: what is under it is off because of its ancestor, as in DiceCloud', () => {
  const raw = {
    creature: { _id: 'c', name: 'Ash' }, variables: {},
    properties: [
      prop('rage', 'toggle', 'Rage', { showUI: true, enabled: true, variableName: 'rage' }),
      prop('feat', 'feature', 'Angry', under('rage')),
      prop('deep', 'effect', 'Strong', { operation: 'add', stats: ['strength'], amount: { value: 2 }, ...under('rage', 'feat') }),
    ],
  };
  const at = flip(raw, 'rage', false);
  assert.ok(at('rage').deactivatedBySelf);
  for (const id of ['feat', 'deep']) {
    assert.ok(at(id).inactive && at(id).deactivatedByAncestor, id);
    assert.ok(!at(id).deactivatedByToggle, `${id} is not marked by the toggle`);
  }
});

test('a switch that aims by tag turns off what it aims at and everything under that', () => {
  const raw = {
    creature: { _id: 'c', name: 'Ash' }, variables: {},
    properties: [
      prop('hide', 'toggle', 'Hide Armor', { showUI: true, enabled: true, targetByTags: true, targetTags: ['armor'] }),
      prop('plate', 'item', 'Plate', { tags: ['armor'], equipped: true, quantity: 1 }),
      prop('ac', 'effect', 'Plate AC', { operation: 'base', stats: ['armor'], amount: { value: 18 }, ...under('plate') }),
      prop('cloak', 'item', 'Cloak', { tags: ['cloak'], equipped: true, quantity: 1 }),
    ],
  };
  const at = flip(raw, 'hide', false);
  for (const id of ['plate', 'ac']) assert.ok(at(id).inactive && at(id).deactivatedByToggle && at(id).deactivatingToggleId === 'hide', id);
  assert.ok(!at('cloak').inactive);
  const back = flip({ ...raw, properties: raw.properties.map((p) => at(p._id)) }, 'hide', true);
  for (const id of ['plate', 'ac']) assert.ok(!back(id).inactive && !back(id).deactivatedByToggle, `${id} back on`);
});

test('a base below zero stays below zero, and only a stat with effects on it is rounded down', () => {
  const raw = {
    creature: { _id: 'c', name: 'Ash' },
    variables: { jump: { value: 9, total: 9 }, halfJump: { value: 4.5 }, hitPoints: { value: -2, total: -2 }, bump: { value: 3 } },
    properties: [
      prop('j', 'attribute', 'Jump', { variableName: 'jump', attributeType: 'utility', baseValue: { calculation: '9', value: 9 } }),
      prop('h', 'attribute', 'Half Jump', { variableName: 'halfJump', attributeType: 'utility', baseValue: { calculation: 'jump/2', value: 4.5 } }),
      prop('hp', 'attribute', 'Hit Points', { variableName: 'hitPoints', attributeType: 'healthBar', baseValue: { calculation: '0-4', value: -4 } }),
      prop('b', 'attribute', 'Bump', { variableName: 'bump', attributeType: 'stat', baseValue: { calculation: 'jump/2', value: 4.5 } }),
      prop('hpUp', 'effect', 'Tough', { operation: 'add', stats: ['hitPoints'], amount: { value: 2 } }),
      prop('bDown', 'effect', 'Tired', { operation: 'add', stats: ['bump'], amount: { value: -1 } }),
    ],
  };
  const here = Object.fromEntries(compareWithDiceCloud(raw).map((c) => [c.name, c.here]));
  assert.equal(here.halfJump, 4.5);
  assert.equal(here.hitPoints, -2);
  assert.equal(here.bump, 3);
});

test('a skill or attribute DiceCloud overrides is left out, so its number is not shown', () => {
  const raw = {
    creature: { _id: 'c', name: 'Ash' }, variables: {},
    properties: [
      prop('t1', 'skill', "Thieves' Tools", { variableName: 'thieveryTool', skillType: 'tool', value: 2, overridden: true }),
      prop('t2', 'skill', "Thieves' Tools", { variableName: 'thieveryTool', skillType: 'tool', value: 5 }),
    ],
  };
  const tools = normalize(raw).skills.filter((s) => s.variableName === 'thieveryTool');
  assert.deepEqual(tools.map((s) => s.value), [5]);
});

test('damage under a switch inside an attack counts only while the switch is on', () => {
  const raw = (disabled) => ({
    creature: { _id: 'c', name: 'Ash' }, variables: {},
    properties: [
      prop('hit', 'action', 'Longsword', { actionType: 'action', attackRoll: { calculation: '5', value: 5 } }),
      prop('base', 'damage', '', { amount: { calculation: '1d8', value: '1d8' }, damageType: 'slashing', ...under('hit') }),
      prop('smite', 'toggle', 'Smite', { disabled, deactivatedBySelf: disabled || undefined, ...under('hit') }),
      prop('extra', 'damage', '', { amount: { calculation: '2d8', value: '2d8' }, damageType: 'radiant', ...under('hit', 'smite') }),
    ],
  });
  const types = (r) => normalize(r).actions.find((a) => a.name === 'Longsword').damage.map((d) => d.type);
  assert.deepEqual(types(raw(true)), ['slashing']);
  assert.deepEqual(types(raw(false)).sort(), ['radiant', 'slashing']);
});

test('armor class: an armorClass DiceCloud has switched off gives way to armor', () => {
  const raw = {
    creature: { _id: 'c', name: 'Ash' },
    variables: { armor: { value: 14, total: 14 }, armorClass: { value: 13, total: 13 } },
    properties: [
      prop('a', 'attribute', 'Armor', { variableName: 'armor', attributeType: 'stat', value: 14, total: 14 }),
      prop('ac', 'attribute', 'Old AC', { variableName: 'armorClass', attributeType: 'stat', value: 13, total: 13, inactive: true, deactivatedByAncestor: true }),
    ],
  };
  assert.equal(parseForRollCloud(raw).armorClass, 14);
  assert.equal(deriveDnd(normalize(raw)).armorClass, 14);
  const active = { ...raw, properties: raw.properties.map((p) => (p._id === 'ac' ? { ...p, inactive: false, deactivatedByAncestor: false } : p)) };
  assert.equal(parseForRollCloud(active).armorClass, 13);
  assert.equal(deriveDnd(normalize(active)).armorClass, 13);
});

test('events are not quick actions', () => {
  const ir = { actions: [], items: [], attributes: [], skills: [] };
  const event = { name: 'Short Rest', kind: 'action', actionType: 'event', damage: [], attack: { bonus: 0 } };
  assert.equal(isQuick(ir, event), false);
  assert.equal(isQuick(ir, { ...event, actionType: 'action' }), true);
});
