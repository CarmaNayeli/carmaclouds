/**
 * Ammunition and costly components: the item an action uses up, as picked in
 * DiceCloud, is counted down on the Owlbear and FoundCloud sheets (Roll20's legacy
 * buttons do it in resource-manager.js, see action-costs.test.js).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { load } from './load.js';

const { normalize } = await load('tests/core-entry.js');
const render = await load('../core/src/render/index.ts');

const prop = (_id, type, name, more = {}) => ({ _id, type, name, ancestors: [], ...more });
const raw = {
  creature: { _id: 'c', name: 'Wren' }, variables: {},
  properties: [
    prop('arrows', 'item', 'Arrows', { quantity: 20 }),
    prop('bow', 'action', 'Longbow', {
      actionType: 'action', attackRoll: { calculation: '5', value: 5 },
      resources: { itemsConsumed: [{ _id: 'u1', tag: 'arrow', itemId: 'arrows', quantity: { value: 1 } }] },
    }),
    // A tag but nothing picked: DiceCloud spends nothing either.
    prop('sling', 'action', 'Sling', {
      actionType: 'action', attackRoll: { calculation: '4', value: 4 },
      resources: { itemsConsumed: [{ _id: 'u2', tag: 'bullet', quantity: { value: 1 } }] },
    }),
    prop('diamond', 'item', 'Diamond', { quantity: 1 }),
    prop('rev', 'spell', 'Revivify', { level: 3, resources: { itemsConsumed: [{ _id: 'u3', itemId: 'diamond', quantity: { value: 1 } }] } }),
    prop('flask', 'item', 'Oil Flask', { quantity: 1 }),
    prop('throw', 'action', 'Throw Oil', { actionType: 'action', resources: { itemsConsumed: [{ _id: 'u4', itemId: 'flask', quantity: { value: 1 } }] } }),
  ],
};
const ir = normalize(raw);
const action = (name) => ir.actions.find((a) => a.name === name);

test('the IR has the item an action uses up, only when one is picked in DiceCloud', () => {
  assert.deepEqual(action('Longbow').itemsConsumed, [{ itemId: 'arrows', name: 'Arrows', amount: 1 }]);
  assert.equal(action('Sling').itemsConsumed, undefined);
  assert.deepEqual(action('Sling').itemsUnpicked, [{ tag: 'bullet', amount: 1 }]);
  assert.equal(action('Longbow').itemsUnpicked, undefined);
  assert.deepEqual(action('Revivify').itemsConsumed, [{ itemId: 'diamond', name: 'Diamond', amount: 1 }]);
});

test('what is left is kept in play until DiceCloud\'s count changes', () => {
  const sheet = {};
  const arrows = ir.inventory.find((i) => i.id === 'arrows');
  assert.equal(render.itemLeft(sheet, arrows), 20);
  render.setItemLeft(sheet, arrows, 17);
  assert.equal(render.itemLeft(sheet, arrows), 17);
  assert.equal(render.withLiveValues(ir, sheet, () => null).inventory.find((i) => i.id === 'arrows').quantity, 17);
  // Bought more in DiceCloud: its count counts again.
  assert.equal(render.itemLeft(sheet, { ...arrows, quantity: 40 }), 40);
});

function play(character, host = {}) {
  const window = { CarmaCloudsCore: render };
  vm.runInNewContext(fs.readFileSync(new URL('../owlbear-extension/sheet-view.js', import.meta.url), 'utf8'), { window, console });
  const said = [];
  const rolled = [];
  const sheet = {
    getCharacter: () => character, save: () => said.push('saved'), notify: (text, kind) => said.push(kind ? `${kind}: ${text}` : text),
    rollD20: (label) => { rolled.push(label); return { total: 10 }; }, say: async () => {}, rollAndShow: async () => null, ...host,
  };
  return { view: window.OwlSheetView, play: window.OwlSheetView.createPlay(sheet), said, rolled };
}

test('each attack shoots one arrow, and none are left means no attack', () => {
  const character = { name: 'Wren', ir, actions: [], features: [] };
  const { play: p, said, rolled } = play(character);
  for (let i = 0; i < 2; i++) p.act(action('Longbow'));
  assert.deepEqual(rolled, ['Longbow Attack', 'Longbow Attack']);
  assert.equal(render.itemLeft(character, ir.inventory.find((i) => i.id === 'arrows')), 18);
  assert.ok(said.includes('Longbow: Arrows: 18 left'));
  render.setItemLeft(character, ir.inventory.find((i) => i.id === 'arrows'), 0);
  p.act(action('Longbow'));
  assert.equal(rolled.length, 2);
  assert.equal(said.at(-1), 'ERROR: No Arrows left');
});

test('an action without an attack, and a spell, spend theirs with the other costs', async () => {
  const character = { name: 'Wren', ir, actions: [], features: [] };
  const { view, play: p, said } = play(character);
  assert.equal(await p.use(character, action('Throw Oil')), true);
  assert.equal(render.itemLeft(character, ir.inventory.find((i) => i.id === 'flask')), 0);
  assert.equal(await p.use(character, action('Throw Oil')), false);
  assert.equal(said.at(-1), 'ERROR: No Oil Flask left for Throw Oil');
  const cost = view.costOf(character, action('Revivify'));
  assert.equal(cost.free, false);
  assert.equal(cost.pay(), 'Diamond: 0 left');
  // An attack's ammunition is not taken by Use.
  assert.equal(view.costOf(character, action('Longbow')).free, true);
});

test('the house rules can switch it off, and Foundry counts its own items', () => {
  const character = { name: 'Wren', ir, actions: [], features: [], houseRules: { ammo: false, components: false } };
  const { play: p, rolled } = play(character);
  p.act(action('Longbow'));
  assert.equal(rolled.length, 1);
  assert.equal(render.itemLeft(character, ir.inventory.find((i) => i.id === 'arrows')), 20);
  assert.equal(play(character).view.costOf(character, action('Revivify')).free, true);

  const counts = { arrows: 5 };
  const foundry = { name: 'Wren', ir, actions: [], features: [] };
  const { play: fp } = play(foundry, { items: { left: (item) => counts[item.id], set: (item, n) => { counts[item.id] = n; } } });
  fp.act(action('Longbow'));
  assert.equal(counts.arrows, 4);
  assert.equal(foundry.sheetPools, undefined);
});

test('an action with nothing picked says how to fix it in DiceCloud', async () => {
  const { parseHTML } = await import('linkedom');
  const dom = parseHTML('<!doctype html><html><body></body></html>');
  const names = ['document', 'Node', 'HTMLElement'];
  for (const name of names) globalThis[name] = dom[name];
  try {
    const sheet = render.renderCharacterSheet(ir, {});
    const card = (name) => [...sheet.querySelectorAll('.cc-action')].find((a) => a.dataset.name === name);
    const hint = card('sling').querySelector('.cc-action-hint');
    assert.equal(hint.textContent, 'Pick ammo');
    assert.match(hint.getAttribute('title'), /No item is picked for "bullet" in DiceCloud.*Open Sling in DiceCloud and pick one under Items consumed/);
    assert.match(card('sling').querySelector('.cc-detail-hint').textContent, /Items consumed/);
    assert.equal(card('longbow').querySelector('.cc-action-hint'), null);
  } finally { for (const name of names) delete globalThis[name]; }
});
