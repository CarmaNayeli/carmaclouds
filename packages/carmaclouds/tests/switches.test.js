/**
 * DiceCloud's switches (toggles) and prepared spells, changed from the sheet:
 * what they govern follows, and the numbers with it. Also notes and death saves.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { normalize, applyEdits, applyOp, emptyEdits } = await load('tests/core-entry.js', 'src/common/sheet-edits.js', 'src/common/sheet-ops.js');

const prop = (_id, type, name, more = {}) => ({ _id, type, name, ancestors: [], ...more });
const under = (...ids) => ({ parent: { id: ids.at(-1) }, ancestors: ids.map((id) => ({ id })) });
const off = (id) => ({ inactive: true, deactivatedByToggle: true, deactivatingToggleId: id });
const raw = {
  creature: { _id: 'c', name: 'Vex' },
  variables: { speed: { value: 30, total: 30 }, wild: {}, deathSave: {} },
  properties: [
    prop('speed', 'attribute', 'Speed', { variableName: 'speed', attributeType: 'stat', value: 30, total: 30, baseValue: { calculation: '30', value: 30 } }),
    prop('str', 'attribute', 'Strength', { variableName: 'strength', attributeType: 'ability', value: 10, total: 10 }),
    prop('wild', 'toggle', 'Wild', { variableName: 'wild', showUI: true, disabled: true, deactivatedBySelf: true, inactive: true }),
    prop('fast', 'effect', 'Fast', { operation: 'add', stats: ['speed'], amount: { calculation: '10', value: 10 }, ...under('wild'), ...off('wild') }),
    prop('inner', 'toggle', 'Inner', { showUI: true, disabled: true, deactivatedBySelf: true, ...under('wild'), ...off('wild') }),
    prop('slow', 'effect', 'Slow', { operation: 'add', stats: ['speed'], amount: { calculation: '-5', value: -5 }, ...under('wild', 'inner'), ...off('wild') }),
    // Follows the first one by its condition, and hides by tag.
    prop('tame', 'toggle', 'Tame', { condition: { calculation: '!wild', value: true }, variableName: 'tame', targetByTags: true, targetTags: ['calm'], }),
    prop('nap', 'action', 'Nap', { tags: ['calm'] }),
    prop('load', 'toggle', 'Load Cleric Spells', { variableName: 'loadClericSpells', showUI: true, enabled: true }),
    prop('slot', 'propertySlot', 'Cleric Spells', { slotCondition: { calculation: 'loadClericSpells', value: true }, ...under('load') }),
    prop('list', 'spellList', 'Cleric Spells', { maxPrepared: { value: 2 }, dc: { value: 13 } }),
    prop('bless', 'spell', 'Bless', { level: 1, prepared: true, ...under('list') }),
    prop('bane', 'spell', 'Bane', { level: 1, prepared: false, deactivatedBySelf: true, inactive: true, ...under('list') }),
    prop('cure', 'spell', 'Cure', { level: 1, alwaysPrepared: true, ...under('list') }),
    prop('note', 'note', 'Ideals', { summary: { text: 'Be kind.', value: 'Be kind.' } }),
    prop('empty', 'note', 'Flaws', {}),
    prop('lucky', 'effect', '', { operation: 'advantage', stats: ['deathSave'] }),
    prop('hint', 'effect', '', { operation: 'conditional', stats: ['strength'], text: 'Advantage when raging' }),
  ],
};
const after = (...requests) => {
  const edits = requests.reduce((e, r) => applyOp(e, raw, { label: r.id, ...r }), emptyEdits());
  const out = applyEdits(raw, edits);
  return { ...out, ir: normalize(out.raw), at: (id) => out.raw.properties.find((p) => p._id === id) };
};

test('flipping a toggle switches on what is under it, and the numbers follow', () => {
  const on = after({ op: 'switch', id: 'wild', on: true });
  assert.equal(on.ir.byVar.speed.value, 40);
  assert.ok(!on.at('fast').inactive);
  assert.ok(on.at('slow').inactive, 'still under a toggle that is off');
  assert.deepEqual(on.ir.conditions.filter((c) => c.isSwitch).map((c) => [c.name, c.active]), [['Wild', true], ['Inner', false]]);
  assert.equal(after({ op: 'switch', id: 'wild', on: true }, { op: 'switch', id: 'inner', on: true }).ir.byVar.speed.value, 35);
});

test('a toggle whose condition reads it follows, also by tag', () => {
  assert.equal(normalize(raw).actions.find((a) => a.name === 'Nap').active, true);
  const on = after({ op: 'switch', id: 'wild', on: true });
  assert.equal(on.at('tame').condition.value, false);
  assert.equal(on.ir.actions.find((a) => a.name === 'Nap').active, false);
});

test('flipping it back leaves no change', () => {
  const back = after({ op: 'switch', id: 'wild', on: true }, { op: 'switch', id: 'wild', on: false });
  assert.deepEqual(back.edits, emptyEdits());
  assert.equal(back.ir.byVar.speed.value, 30);
});

test('switches: not the ones that only load spells into DiceCloud', () => {
  assert.deepEqual(normalize(raw).conditions.filter((c) => c.isSwitch).map((c) => c.name), ['Wild']);
});

test('spells can be prepared and unprepared, and are counted', () => {
  const of = (ir) => [ir.spellLists[0].prepared, ir.spellLists[0].maxPrepared, ir.actions.filter((a) => a.kind === 'spell' && a.active).map((a) => a.name)];
  assert.deepEqual(of(normalize(raw)), [1, 2, ['Bless', 'Cure']]);
  assert.deepEqual(normalize(raw).actions.filter((a) => a.spell).map((a) => a.spell.prepared), [true, false, 'always']);
  const swapped = after({ op: 'prepare', id: 'bane', on: true }, { op: 'prepare', id: 'bless', on: false });
  assert.deepEqual(of(swapped.ir), [1, 2, ['Bane', 'Cure']]);
  const back = after({ op: 'prepare', id: 'bane', on: true }, { op: 'prepare', id: 'bane', on: false });
  assert.deepEqual(back.edits, emptyEdits());
});

test('notes, death saves and notes on ability checks', () => {
  const ir = normalize(raw);
  assert.deepEqual(ir.notes, [{ id: 'note', name: 'Ideals', text: 'Be kind.' }]);
  assert.equal(ir.deathSave.advantage, 1);
  assert.deepEqual(ir.byVar.strength.notes, ['Advantage when raging']);
});

test('more spells at once, and each back as DiceCloud has it', () => {
  const none = after({ op: 'prepare', ids: ['bless', 'bane', 'gone'], on: false });
  assert.deepEqual(Object.keys(none.edits.props), ['bless']);
  assert.equal(none.ir.spellLists[0].prepared, 0);
  assert.deepEqual(none.ir.actions.filter((a) => a.spell).map((a) => a.spell.dicePrepared), [true, undefined, undefined]);
  const back = after({ op: 'prepare', ids: ['bless', 'bane'], on: false }, { op: 'prepare', id: 'bless', on: true });
  assert.deepEqual(back.edits, emptyEdits());
});

test('on a list without a maximum, what is prepared can be unprepared too', () => {
  const open = structuredClone(raw);
  delete open.properties.find((p) => p._id === 'list').maxPrepared;
  assert.deepEqual(normalize(open).actions.filter((a) => a.spell).map((a) => a.spell.prepared), [true, false, 'always']);
  open.properties = open.properties.filter((p) => p._id !== 'bane');
  assert.deepEqual(normalize(open).actions.filter((a) => a.spell).map((a) => a.spell.prepared), [undefined, 'always'], 'nothing to choose');
});
