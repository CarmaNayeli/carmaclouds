/** Switches and prepared spells kept the same on the Roll20 and Owlbear sheets. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHOSEN, describeChosen, fromOthers, keepChosen, latestSync, newerChosen, noteChosen, noteEdit, seedChosen, setSync,
} from '../src/common/choice-sync.js';
import { applyOp } from '../src/common/sheet-ops.js';
import { emptyEdits } from '../src/common/sheet-edits.js';
import { applyLists, listsOf } from '../src/common/sheet-lists.js';

const raw = {
  properties: [
    { _id: 'bark', type: 'toggle', name: 'Barkskin', disabled: true, ancestors: [] },
    { _id: 'bane', type: 'spell', name: 'Bane', prepared: false, ancestors: [] },
  ],
};

test('the later choice counts, and taking it ends the exchange', () => {
  const here = noteChosen([], 'switch', 'bark', true, 100);
  const there = noteChosen([], 'switch', 'bark', false, 200);
  assert.deepEqual(newerChosen(there, here), []);
  const taken = newerChosen(here, there);
  assert.deepEqual(taken, [['switch', 'bark', false, 200]]);
  const now = keepChosen(here, taken);
  assert.deepEqual([newerChosen(now, there), newerChosen(there, now)], [[], []]);
});

test('a choice made after taking one is later, even by a slow clock', () => {
  const taken = keepChosen([], [['switch', 'bark', true, 5000]]);
  const next = noteChosen(taken, 'switch', 'bark', false, 100);
  assert.deepEqual(newerChosen(taken, next), [['switch', 'bark', false, 5001]]);
});

test('the setting is the one last changed, on either sheet', () => {
  assert.equal(latestSync(null, undefined), null);
  const on = setSync(null, true, 100);
  const off = setSync(on, false, 50);
  assert.deepEqual(latestSync(on, off), [false, 101]);
  assert.deepEqual(latestSync(off, on), off);
  assert.deepEqual(latestSync(null, on), on);
});

test('choices from before times were kept lose to any other', () => {
  const old = seedChosen(noteChosen([], 'switch', 'bark', true, 50), [['switch', 'bark', false], ['prepare', 'bane', true]]);
  assert.deepEqual(old, [['prepare', 'bane', true, 1], ['switch', 'bark', true, 50]]);
});

test('what does not look like a choice is left out, and the list stays small', () => {
  assert.deepEqual(newerChosen([], [null, ['equip', 'a', true, 1], ['switch', 'a', true], ['switch', 'a', 'yes', 1], 'x']), []);
  assert.deepEqual(newerChosen(undefined, undefined), []);
  let many = [];
  for (let i = 0; i < MAX_CHOSEN + 5; i += 1) many = noteChosen(many, 'switch', `t${i}`, true, 1000 + i);
  assert.equal(many.length, MAX_CHOSEN);
  assert.deepEqual(newerChosen(many, [['switch', 't0', false, 1000]]), [], 'forgotten, so old news');
  assert.ok(JSON.stringify(many).length < 12000);
});

test('an edit notes what it chose, however it was made', () => {
  const start = emptyEdits();
  const on = applyOp(start, raw, { op: 'switch', id: 'bark', on: true });
  const chosen = noteEdit([], raw, start, on, 10);
  assert.deepEqual(chosen, [['switch', 'bark', true, 10]]);
  const back = applyOp(on, raw, { op: 'undo', id: 'bark' });
  assert.deepEqual(noteEdit(chosen, raw, on, back, 20), [['switch', 'bark', false, 20]]);
  const prepared = applyOp(on, raw, { op: 'prepare', id: 'bane', on: true });
  assert.deepEqual(noteEdit(chosen, raw, on, prepared, 30), [...chosen, ['prepare', 'bane', true, 30]]);
  const renamed = applyOp(on, raw, { op: 'set', id: 'bane', fields: { name: 'Bane!' } });
  assert.deepEqual(noteEdit(chosen, raw, on, renamed, 40), chosen);
});

test('choices and the setting travel with the Roll20 sheet', () => {
  const sheet = { chosen: [['switch', 'bark', true, 10]], switchSync: [true, 5] };
  const other = applyLists({ chosen: [['switch', 'x', true, 1]] }, listsOf(sheet));
  assert.deepEqual([other.chosen, other.switchSync], [sheet.chosen, sheet.switchSync]);
  const bare = applyLists(sheet, listsOf({}));
  assert.deepEqual([bare.chosen, bare.switchSync], [undefined, undefined]);
});

test('saying what changed', () => {
  const names = { bark: 'Barkskin', bane: 'Bane' };
  assert.equal(describeChosen([['switch', 'bark', false, 1], ['prepare', 'bane', true, 2], ['switch', 'gone', true, 3]], (id) => names[id]), 'Barkskin off, Bane prepared');
});

test('three sheets: the latest choice and setting anywhere count, with where they came from', () => {
  const roll20 = { name: 'Roll20', chosen: [['prepare', 'bane', true, 200], ['switch', 'bark', true, 50]], sync: [true, 10] };
  const foundry = { name: 'Foundry', chosen: [['prepare', 'bane', false, 300], ['prepare', 'bless', true, 5]], sync: undefined };
  const mine = [['prepare', 'bless', false, 40]];
  assert.deepEqual(fromOthers(mine, null, [roll20, foundry]), {
    sync: [true, 10], choices: [['switch', 'bark', true, 50], ['prepare', 'bane', false, 300]], from: 'Roll20 and Foundry',
  });
  assert.deepEqual(fromOthers(mine, [false, 20], [roll20, foundry]), { sync: [false, 20], choices: [], from: '' });
});
