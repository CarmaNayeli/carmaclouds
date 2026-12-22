/**
 * Text that works something out from a switch ({raging ? "Raging" : "Calm"} in a
 * note) says it again when the switch is flipped on a sheet, as DiceCloud would.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const { evaluate, evaluateText } = await load('src/common/sheet-stats.js');
const { applyEdits } = await load('src/common/sheet-edits.js');

test('formulas in text can give words, pick from a list counting from 1, and keep dice in quotes as words', () => {
  const off = () => 0;
  assert.equal(evaluateText('rage ? "Raging" : "Calm"', () => 1), 'Raging');
  assert.equal(evaluateText('rage ? "Raging" : "Calm"', off), 'Calm');
  assert.equal(evaluateText('["one", a > b ? "two" : "deux", "three"][a + b + 1]', off), 'one');
  assert.equal(evaluateText('["one", "two"][2]', off), 'two');
  assert.equal(evaluateText('["one", "two"][3]', off), null, 'out of range is an error in DiceCloud');
  assert.equal(evaluateText('"Deals 1d8 fire"', off), 'Deals 1d8 fire');
  assert.equal(evaluateText('"Level " + 3', off), 'Level 3');
  // Numbers as before, and words are not a number.
  assert.equal(evaluate('1d8 + 3', off), 3);
  assert.equal(evaluate('"Calm"', off), null);
});

const calc = (calculation, value) => ({ calculation, value });
const raw = () => ({
  creature: { _id: 'c', name: 'Ash' },
  variables: { raging: {}, wild: {}, level: { value: 5 } },
  properties: [
    { _id: 'rage', type: 'toggle', name: 'Raging', variableName: 'raging', showUI: true, disabled: true, deactivatedBySelf: true, inactive: true, ancestors: [] },
    { _id: 'wild', type: 'toggle', name: 'Wild', variableName: 'wild', showUI: true, enabled: true, ancestors: [] },
    {
      _id: 'note', type: 'note', name: 'Stance', ancestors: [],
      summary: {
        text: 'Now {raging ? "raging" : "calm"} at level {level}, {["tame", "wild", "both"][raging + wild + 1]}.',
        value: 'Now calm at level 5, wild.',
        inlineCalculations: [calc('raging ? "raging" : "calm"', 'calm'), calc('level', 5), calc('["tame", "wild", "both"][raging + wild + 1]', 'wild')],
      },
    },
    // DiceCloud worked this one out differently from how we read it: its words stay.
    {
      _id: 'odd', type: 'note', name: 'Odd', ancestors: [],
      summary: { text: '{raging ? "a" : "b"}', value: 'z', inlineCalculations: [calc('raging ? "a" : "b"', 'z')] },
    },
  ],
});
const flip = (data, on) => applyEdits(data, { props: { rage: { set: { enabled: on, disabled: !on }, dc: {} } }, added: [] }).raw;
const summary = (data, id) => data.properties.find((p) => p._id === id).summary.value;

test('flipping a switch says the text again, and flipping it back gives DiceCloud\'s words', () => {
  const on = flip(raw(), true);
  assert.equal(summary(on, 'note'), 'Now raging at level 5, both.');
  assert.equal(summary(on, 'odd'), 'z');
  const back = flip(on, false);
  assert.equal(summary(back, 'note'), 'Now calm at level 5, wild.');
  // No switch flipped: DiceCloud's text as it is.
  assert.equal(summary(applyEdits(raw(), { props: {}, added: [] }).raw, 'note'), 'Now calm at level 5, wild.');
});
