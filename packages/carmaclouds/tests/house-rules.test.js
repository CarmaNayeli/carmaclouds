/**
 * House rules on the Roll20 sheet (core/src/modules/house-rules.js): their
 * defaults, what is kept, and what they change: ammunition and components, coin
 * weight, critical hits and hit dice on a long rest.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { applyPendingCrit, maxPlusDice } from '../src/common/roll20-rolls.js';
import { applyLists, listsOf } from '../src/common/sheet-lists.js';

const read = (name) => fs.readFileSync(new URL(`../../core/src/modules/${name}`, import.meta.url), 'utf8');

function context(characterData, more = {}) {
  const ctx = {
    characterData,
    debug: { log() {}, warn() {}, error() {} },
    showNotification() {},
    saveCharacterData() {},
    ...more,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(read('house-rules.js'), ctx);
  return ctx;
}

const { HouseRules } = context({});

test('every rule starts as the rules are written', () => {
  assert.equal(HouseRules.get({}, 'ammo'), true);
  assert.equal(HouseRules.get({}, 'components'), true);
  assert.equal(HouseRules.get({}, 'coinWeight'), true);
  assert.equal(HouseRules.get({}, 'crit'), 'double');
  assert.equal(HouseRules.get({}, 'longRestHitDice'), 'half');
  assert.equal(HouseRules.get({ houseRules: { crit: 'nonsense', ammo: 'no' } }, 'crit'), 'double');
  assert.equal(HouseRules.get({ houseRules: { ammo: 'no' } }, 'ammo'), true);
});

test('only what differs from the defaults is kept', () => {
  const kept = HouseRules.changed({ ammo: false, components: true, coinWeight: true, crit: 'max', longRestHitDice: 'half', junk: 1 });
  assert.deepEqual({ ...kept }, { ammo: false, crit: 'max' });
});

test('coins are told apart from other items', () => {
  for (const name of ['Gold Pieces', 'gold piece', 'Copper', 'sp', 'Platinum coins']) assert.equal(HouseRules.isCoin({ name }), true, name);
  for (const name of ['Golden Idol', 'Silvered Dagger', 'Coin Pouch']) assert.equal(HouseRules.isCoin({ name }), false, name);
});

test('house rules go with the sheet to other devices and through a sync', () => {
  const sheet = { name: 'Pell', houseRules: { ammo: false, crit: 'max' } };
  const lists = listsOf(sheet);
  assert.deepEqual(lists.houseRules, { ammo: false, crit: 'max' });
  const fresh = applyLists({ name: 'Pell' }, lists);
  assert.deepEqual(fresh.houseRules, { ammo: false, crit: 'max' });
  assert.equal(applyLists({ name: 'Pell', houseRules: { ammo: false } }, listsOf({ name: 'Pell' })).houseRules, undefined);
});

test('a critical hit at maximum dice plus a roll', () => {
  assert.equal(maxPlusDice('2d6+3'), '2d6+12+3');
  const pending = { timestamp: Date.now(), extraDice: 0, critRule: 'max' };
  assert.equal(applyPendingCrit({ name: 'Greatsword Damage', formula: '2d6+3' }, pending).formula, '2d6+12+3');
  assert.equal(applyPendingCrit({ name: 'Greatsword Damage', formula: '2d6+3' }, { ...pending, critRule: 'double' }).formula, '4d6+3');
  assert.equal(applyPendingCrit({ name: 'Greatsword Damage', formula: '2d6+3' }, { timestamp: Date.now() }).formula, '4d6+3');
});

test('with ammunition off, attacks leave the arrows alone; components follow their own rule', () => {
  const data = {
    resources: [], otherVariables: {}, houseRules: { ammo: false },
    inventory: [{ id: 'arrows', name: 'Arrows', quantity: 20 }, { id: 'gem', name: 'Diamond', quantity: 1 }],
    spells: [],
  };
  const revivify = { id: 'rev', name: 'Revivify', resources: { itemsConsumed: [{ itemId: 'gem', quantity: { value: 1 } }] } };
  data.spells.push(revivify);
  const ctx = context(data);
  vm.runInNewContext(read('resource-manager.js'), ctx);
  const shot = { name: 'Longbow', resources: { itemsConsumed: [{ itemId: 'arrows', quantity: { value: 1 } }] } };
  assert.equal(ctx.decrementActionResources(shot), true);
  assert.equal(data.inventory[0].quantity, 20);
  assert.equal(ctx.decrementActionResources(revivify), true);
  assert.equal(data.inventory[1].quantity, 0);

  data.houseRules = { components: false };
  data.inventory[1].quantity = 1;
  assert.equal(ctx.decrementActionResources(revivify), true);
  assert.equal(data.inventory[1].quantity, 1);
  assert.equal(ctx.decrementActionResources(shot), true);
  assert.equal(data.inventory[0].quantity, 19);
});
