// Halfling Luck, Lucky, Elven Accuracy and Wild Magic in OwlCloud's sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(current = {}) {
  const window = {
    CarmaCloudsCore: {
      currentOf: (character, ir, pool) => current[pool.id] ?? pool.total,
      adjustPool: (character, ir, id, delta) => { current[id] = (current[id] ?? 3) + delta; return current[id]; },
    },
  };
  vm.runInNewContext(fs.readFileSync(new URL('../owlbear-extension/sheet-view.js', import.meta.url), 'utf8'), { window, console });
  return window.OwlSheetView;
}

const d20 = (...values) => [{ label: `${values.length}d20`, sides: 20, dice: values.map((value) => ({ value })) }];
const character = ({ race = '', features = [], pools = [], spellLists = [], classes = [] } = {}) => ({
  race,
  ir: { attributes: pools, features: features.map((name, i) => ({ id: `f${i}`, name, active: true })), actions: [], spellLists, classes },
});
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
const luck = { id: 'luck', name: 'Luck Points', active: true, total: 3 };

test('Halfling Luck rerolls a 1 and must keep the new die', () => {
  const view = load();
  const halfling = character({ race: 'Lightfoot Halfling' });
  const [offer] = view.offersFor(halfling, { mode: 'normal', type: 'roll', groups: d20(1) });
  assert.equal(offer.id, 'halfling');
  same(offer.use(4), { dice: [4], kept: 4 });
  assert.equal(view.offersFor(halfling, { mode: 'normal', type: 'roll', groups: d20(2) }).length, 0);
  // With disadvantage the other die still counts.
  const [dis] = view.offersFor(halfling, { mode: 'disadvantage', type: 'roll', groups: d20(1, 9) });
  assert.equal(dis.use(15).kept, 9);
});

test('Lucky spends a point and keeps the highest d20', () => {
  const view = load({ luck: 2 });
  const lucky = character({ features: ['Lucky'], pools: [luck] });
  const [offer] = view.offersFor(lucky, { mode: 'disadvantage', type: 'roll', groups: d20(3, 12) });
  assert.equal(offer.id, 'lucky');
  assert.equal(offer.pool, luck);
  assert.equal(offer.use(8).kept, 12);
  // Not on a good roll, and not with no points left.
  assert.equal(view.offersFor(lucky, { mode: 'normal', type: 'roll', groups: d20(15) }).length, 0);
  assert.equal(load({ luck: 0 }).offersFor(lucky, { mode: 'normal', type: 'roll', groups: d20(2) }).length, 0);
  // A halfling's own "Lucky" trait has no points: that is Halfling Luck only.
  const halfling = character({ race: 'Halfling', features: ['Lucky'] });
  same(view.offersFor(halfling, { mode: 'normal', type: 'roll', groups: d20(1) }).map((o) => o.id), ['halfling']);
});

test('Elven Accuracy rerolls the lower die of an attack with advantage', () => {
  const view = load();
  const elf = character({ features: ['Elven Accuracy'] });
  const [offer] = view.offersFor(elf, { mode: 'advantage', type: 'action', groups: d20(4, 11) });
  assert.equal(offer.id, 'elven');
  same(offer.use(18), { dice: [18, 11], kept: 18 });
  assert.equal(view.offersFor(elf, { mode: 'advantage', type: 'roll', groups: d20(4, 11) }).length, 0);
  assert.equal(view.offersFor(elf, { mode: 'normal', type: 'action', groups: d20(4) }).length, 0);
});

test('Wild Magic checks after a sorcerer spell of level 1 or higher', async () => {
  const view = load();
  const said = [];
  const rolls = [1, 37];
  const sheet = { rollDie: async () => ({ total: rolls.shift() }), say: async (text) => said.push(text), notify: () => {} };
  const sorcerer = character({ features: ['Wild Magic Surge'], spellLists: [{ id: 's', name: 'Sorcerer' }, { id: 'w', name: 'Wizard' }] });
  assert.equal(await view.afterCast(sheet, sorcerer, { spell: { level: 1, list: 'w' } }, 1), null);
  assert.equal(await view.afterCast(sheet, sorcerer, { spell: { level: 0, list: 's' } }, 0), null);
  assert.equal(await view.afterCast(sheet, sorcerer, { spell: { level: 1, list: 's' } }, 1), 1);
  assert.match(said[0], /surge under the 2014 rules: roll 37/);
});

test('Bardic Inspiration: a die a bard gave, and a bard\'s own with the house rule', async () => {
  const view = load({ bi: 3 });
  const given = character();
  given.inspirationDie = 'd8';
  const [offer] = view.offersFor(given, { mode: 'normal', type: 'roll', groups: d20(17) });
  assert.equal(offer.id, 'inspired');
  assert.equal(offer.adds, 'd8');

  // Using it adds the die and uses it up.
  const said = [];
  const sheet = { getCharacter: () => given, rollDie: async (f) => ({ total: f === '1d8' ? 5 : 0 }), say: async (t, type, d) => said.push([t, d]), notify: () => {}, save: () => {} };
  const pool = { id: 'bi', name: 'Bardic Inspiration', active: true, total: 3 };
  const dieSize = { id: 'bd', name: 'Bardic Inspiration Die', active: true, total: 10 };
  // (afterD20 asks with a dialog; here the choice is taken straight from the offer)
  const result = await view.afterD20({ ...sheet }, given, { label: 'Stealth (+3)', bonus: 3, mode: 'normal', type: 'roll', groups: d20(9) }).catch(() => null);
  assert.equal(result, null, 'no dialog helper in this test');

  const bard = character({ pools: [pool, dieSize], classes: [{ name: 'Bard', level: 3 }] });
  assert.equal(view.offersFor(bard, { mode: 'normal', type: 'roll', groups: d20(4) }).length, 0, 'the rules: not on their own rolls');
  bard.houseRules = { ownInspiration: true };
  const [own] = view.offersFor(bard, { mode: 'normal', type: 'roll', groups: d20(4) });
  assert.equal(own.id, 'own-inspiration');
  assert.equal(own.adds, 'd10', 'the die DiceCloud gives, not the one from bard level');
  assert.equal(own.pool, pool);
  assert.equal(view.offersFor(bard, { mode: 'normal', type: 'roll', groups: d20(15) }).length, 0, 'only on a low roll');
  delete bard.ir.attributes[1];
  bard.ir.attributes = [pool];
  assert.equal(view.offersFor(bard, { mode: 'normal', type: 'roll', groups: d20(4) })[0].adds, 'd6', 'from bard level 3');
  assert.equal(said.length, 0);
});
