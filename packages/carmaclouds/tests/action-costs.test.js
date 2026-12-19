/**
 * Costs an action on the Roll20 sheet pays (core/src/modules/resource-manager.js):
 * besides resources, Pact Magic slots, hit dice of one size, values formulas read,
 * and items it uses up. Nothing is spent unless all of it is there.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../core/src/modules/resource-manager.js', import.meta.url), 'utf8');

function sheet(characterData, more = {}) {
  const notes = [];
  const context = {
    characterData,
    debug: { log() {}, warn() {}, error() {} },
    showNotification: (text, kind) => notes.push([text, kind]),
    saveCharacterData() {},
    ...more,
  };
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(source, context);
  return { pay: context.decrementActionResources, notes };
}

const costs = (...list) => ({
  name: 'Thing',
  resources: {
    attributesConsumed: list.filter((c) => c.variableName).map(({ variableName, n }) => ({ variableName, quantity: { value: n } })),
    itemsConsumed: list.filter((c) => c.itemId).map(({ itemId, n }) => ({ itemId, quantity: { value: n } })),
  },
});

test('a Pact Magic slot cost takes a pact slot', () => {
  const data = { resources: [], spellSlots: { pactMagicSlots: 2, pactMagicSlotsMax: 2 }, otherVariables: { pactSlot: 2, pactMagicSlots: 2 } };
  const { pay } = sheet(data);
  assert.equal(pay(costs({ variableName: 'pactSlot', n: 1 })), true);
  assert.equal(data.spellSlots.pactMagicSlots, 1);
  assert.equal(data.otherVariables.pactMagicSlots, 1);
  assert.equal(data.otherVariables.pactSlot, 1);
});

test('a hit dice cost takes dice of its size', () => {
  const data = {
    resources: [], otherVariables: { d8HitDice: 3, d8HitDiceMax: 3 },
    hitDice: { current: 5, max: 5, type: 'd10', pools: [{ type: 'd10', current: 2, max: 2 }, { type: 'd8', current: 3, max: 3 }] },
  };
  const { pay } = sheet(data);
  assert.equal(pay(costs({ variableName: 'D8HitDice', n: 2 })), true);
  assert.equal(data.hitDice.pools[1].current, 1);
  assert.equal(data.hitDice.pools[0].current, 2);
  assert.equal(data.hitDice.current, 3);
});

test('the standard view spends hit dice through its own pools', () => {
  let left = 3;
  const data = { resources: [], otherVariables: {}, hitDice: { current: 3, max: 3, type: 'd8' } };
  const { pay } = sheet(data, { sheetHitDice: () => [{ die: 'd8', left, spend: () => { left -= 1; } }] });
  assert.equal(pay(costs({ variableName: 'D8HitDice', n: 1 })), true);
  assert.equal(left, 2);
});

test('items an action uses up are taken, through the view when it is there', () => {
  const data = { resources: [], otherVariables: {}, inventory: [{ id: 'arrows', name: 'Arrows', quantity: 20 }] };
  const { pay } = sheet(data);
  assert.equal(pay(costs({ itemId: 'arrows', n: 1 })), true);
  assert.equal(data.inventory[0].quantity, 19);

  const saved = [];
  const view = sheet(data, { setItemQuantity: (id, quantity) => saved.push([id, quantity]) });
  assert.equal(view.pay(costs({ itemId: 'arrows', n: 2 })), true);
  assert.deepEqual(saved, [['arrows', 17]]);
});

test('nothing is spent when part of the cost is missing', () => {
  const data = {
    resources: [{ name: 'Ki Points', variableName: 'kiPoints', current: 3, max: 3 }],
    otherVariables: { kiPoints: 3 }, inventory: [{ id: 'arrows', name: 'Arrows', quantity: 0 }],
  };
  const { pay, notes } = sheet(data);
  assert.equal(pay(costs({ variableName: 'kiPoints', n: 1 }, { itemId: 'arrows', n: 1 })), false);
  assert.equal(data.resources[0].current, 3);
  assert.match(notes.at(-1)[0], /Not enough Arrows/);
});

test('a value formulas read is spent where there is no resource for it', () => {
  const data = { resources: [], otherVariables: { superiorityDice: 4, superiorityDiceMax: 4 } };
  const { pay } = sheet(data);
  assert.equal(pay(costs({ variableName: 'superiorityDice', n: 1 })), true);
  assert.equal(data.otherVariables.superiorityDice, 3);
});

test('a cost naming something the character does not have is skipped', () => {
  const data = { resources: [], otherVariables: {} };
  const { pay } = sheet(data);
  assert.equal(pay(costs({ variableName: 'robeOfScintillatingColorsCharges', n: 1 })), true);
});
