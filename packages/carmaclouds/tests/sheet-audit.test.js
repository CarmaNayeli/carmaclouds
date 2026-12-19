/**
 * What the audit before 2.8.22 fixed, on both sheets: damage inside a spell's own
 * effect, item spells, when rests bring things back, hit dice of several sizes,
 * and the Roll20 sheet's own data agreeing with the standard view.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const {
  normalize, comesBack, adjustPool, currentOf, hitDicePools, parseForRollCloud, parseForFoundCloud, applyPlay, capturePlay, deriveDnd,
} = await load('src/content/dicecloud-extraction.js', 'src/common/play-state.js', 'tests/core-entry.js');

const v = (value) => ({ value, total: value });
const under = (...ids) => ids.map((id) => ({ id, collection: 'creatureProperties' }));
const attr = (attributeType, more) => ({ type: 'attribute', attributeType, ...more });

const raw = () => ({
  creature: { _id: 'p', name: 'Pell' },
  variables: { level: v(7), charisma: v(16), hitPoints: { value: 30, total: 50 } },
  properties: [
    { _id: 'pal', type: 'class', name: 'Paladin', level: 5 },
    { _id: 'sor', type: 'class', name: 'Sorcerer', level: 2 },
    attr('healthBar', { _id: 'loh', name: 'Lay on Hands', variableName: 'layOnHands', total: 25, value: 25, damage: 0, reset: 'longRest' }),
    attr('hitDice', { _id: 'd10', name: 'Paladin Hit Dice', variableName: 'd10HitDice', hitDiceSize: 'd10', total: 5, value: 5, damage: 0 }),
    attr('hitDice', { _id: 'd6', name: 'Sorcerer Hit Dice', variableName: 'd6HitDice', hitDiceSize: 'd6', total: 2, value: 2, damage: 0 }),
    { _id: 'small', type: 'spellList', name: 'Feat Spells', dc: v(12), attackRollBonus: v(4) },
    { _id: 'big', type: 'spellList', name: 'Paladin Spells', dc: v(14), attackRollBonus: v(6) },
    { _id: 'a', type: 'spell', name: 'Bless', level: 1, ancestors: under('big') },
    { _id: 'b', type: 'spell', name: 'Shield of Faith', level: 1, ancestors: under('big') },
    { _id: 'c', type: 'spell', name: 'Hex', level: 1, ancestors: under('small') },
    // Magic Missile: the damage sits in an action inside the spell's buff, and names a roll.
    { _id: 'mm', type: 'spell', name: 'Magic Missile', level: 1, ancestors: under('big') },
    { _id: 'mmr', type: 'roll', variableName: 'magicMissileDamage', roll: { value: 'd4 + 1' }, inactive: true, ancestors: under('big', 'mm') },
    { _id: 'mmb', type: 'buff', name: 'Missiles', inactive: true, ancestors: under('big', 'mm') },
    { _id: 'mma', type: 'action', name: 'Missile', inactive: true, ancestors: under('big', 'mm', 'mmb') },
    { _id: 'mmd', type: 'damage', damageType: 'force', amount: { value: 'magicMissileDamage' }, inactive: true, ancestors: under('big', 'mm', 'mmb', 'mma') },
    // Toll the Dead: one roll name, two versions.
    { _id: 'tl', type: 'spell', name: 'Toll the Dead', level: 0, ancestors: under('big') },
    { _id: 'tr1', type: 'roll', variableName: 'tollDamage', roll: { value: '(floor((~target.level + 1) / 6) + 1)d8' }, ancestors: under('big', 'tl') },
    { _id: 'tr2', type: 'roll', variableName: 'tollDamage', roll: { value: '(floor((~target.level + 1) / 6) + 1)d12' }, ancestors: under('big', 'tl') },
    { _id: 'td', type: 'damage', damageType: 'necrotic', amount: { value: '~target.tollDamage' }, ancestors: under('big', 'tl') },
    // A wand's spell, and Armorer spells that are no item.
    { _id: 'wand', type: 'item', name: 'Wand of Web' },
    { _id: 'web', type: 'spell', name: 'Web', level: 2, ancestors: under('wand') },
    { _id: 'arm', type: 'spellList', name: 'Armorer Spells' },
    { _id: 'shield', type: 'spell', name: 'Magic Missile', level: 1, ancestors: under('arm') },
  ],
});

test('damage inside a spell\'s own effect, and rolls with versions, are read', () => {
  const ir = normalize(raw());
  const by = (id) => ir.actions.find((a) => a.id === id);
  assert.deepEqual(by('mm').damage.map((d) => [d.formula, d.type]), [['1d4 + 1', 'force']]);
  assert.deepEqual(by('tl').damage.map((d) => d.formula), ['2d8', '2d12']);
});

test('only spells an item gives are cast without slots', () => {
  const ir = normalize(raw());
  assert.equal(ir.actions.find((a) => a.id === 'web').spell.castWithoutSpellSlots, true);
  assert.equal(ir.actions.find((a) => a.id === 'shield').spell.castWithoutSpellSlots, undefined);
  const sheet = parseForRollCloud(raw());
  assert.equal(sheet.spells.find((s) => s.id === 'web').castWithoutSpellSlots, true);
  // Same name, one from an item list: both are on the sheet.
  assert.equal(sheet.spells.filter((s) => s.name === 'Magic Missile').length, 2);
});

test('rests bring back what DiceCloud says, and without a reset only what the rules do', () => {
  assert.equal(comesBack('short', 'shortRest', 'Anything'), true);
  assert.equal(comesBack('short', 'longRest', 'Ki Points'), false);
  assert.equal(comesBack('short', '', 'Ki Points'), true);
  assert.equal(comesBack('short', '', 'Wand Charges'), false);
  assert.equal(comesBack('long', '', 'Wand Charges'), false);
  assert.equal(comesBack('long', '', 'Sorcery Points'), true);
  assert.equal(comesBack('long', '', 'Lucky'), true);
});

test('the Roll20 sheet takes its DC from the list with most spells, and has Lay on Hands', () => {
  const sheet = parseForRollCloud(raw());
  assert.deepEqual([sheet.spellSaveDC, sheet.spellAttackBonus], [14, 6]);
  const loh = sheet.resources.find((r) => r.variableName === 'layOnHands');
  assert.deepEqual([loh.current, loh.max, loh.reset], [25, 25, 'longRest']);
  assert.match(sheet.spells.find((s) => s.id === 'mm').damage, /^1d4\s*\+\s*1$/);
});

test('hit dice of two sizes keep their split, and a rest fills the biggest first', () => {
  const ir = normalize(raw());
  const data = { hitDice: { current: 7, max: 7 } };
  const [d10, d6] = hitDicePools(ir);
  adjustPool(data, ir, d6.id, -2);
  adjustPool(data, ir, d10.id, -1);
  assert.deepEqual([currentOf(data, ir, d10), currentOf(data, ir, d6), data.hitDice.current], [4, 0, 4]);
  data.hitDice.current = 6; // a long rest brings back 2 on the sheet's total
  assert.deepEqual([currentOf(data, ir, d10), currentOf(data, ir, d6)], [5, 1]);
});

test('spells\' own uses are saved, and Lay on Hands kept as a pool before carries over', () => {
  const sheet = parseForRollCloud(raw());
  const spell = { ...sheet.spells[0], uses: 2, usesUsed: 0 };
  const played = { ...sheet, spells: [spell, ...sheet.spells.slice(1)] };
  played.spells[0] = { ...spell, usesUsed: 1 };
  const back = applyPlay({ ...sheet, spells: [spell, ...sheet.spells.slice(1)] }, capturePlay(played));
  assert.equal(back.spells[0].usesUsed, 1);

  const old = { ...capturePlay(sheet), resources: [], pools: { loh: { left: 9, from: 25 } } };
  const moved = applyPlay(sheet, old);
  assert.equal(moved.resources.find((r) => r.id === 'loh').current, 9);
  assert.equal(moved.sheetPools.loh, undefined);
});

test('the sheets take what DiceCloud has: armor class, same-named items, carried weight, speed 0', () => {
  const data = raw();
  data.variables = { ...data.variables, armor: v(17), armorClass: { value: 2 }, speed: v(0), tempHP: v(6) };
  data.properties.push(
    attr('stat', { _id: 'ac', variableName: 'armor', name: 'Armor Class', value: 17, total: 17 }),
    { _id: 'purse', type: 'container', name: 'Purse', carried: true, weight: 1 },
    { _id: 'bag', type: 'container', name: 'Bag of Holding', carried: true, contentsWeightless: true, weight: 15 },
    { _id: 'chest', type: 'container', name: 'Chest at home', weight: 25 },
    { _id: 'g1', type: 'item', name: 'Gold piece', quantity: 20, weight: 0.02, ancestors: under('purse') },
    { _id: 'g2', type: 'item', name: 'Gold piece', quantity: 2581, weight: 0.02, ancestors: under('bag') },
    { _id: 'g3', type: 'item', name: 'Gold piece', quantity: 5, weight: 0.02, ancestors: under('chest') },
    { _id: 'one', type: 'action', name: 'Flurry', resources: { attributesConsumed: [{ variableName: 'ki', quantity: { value: 1 } }] } },
    { _id: 'two', type: 'action', name: 'Flurry', resources: { attributesConsumed: [{ variableName: 'ki', quantity: { value: 2 } }] } },
  );
  const sheet = parseForRollCloud(data);
  assert.deepEqual([sheet.armorClass, sheet.speed], [17, 0]);
  assert.deepEqual(sheet.inventory.filter((i) => i.name === 'Gold piece').map((i) => i.quantity), [20, 2581, 5]);
  assert.deepEqual(sheet.inventory.filter((i) => i.uncounted).map((i) => i.id), ['chest', 'g2', 'g3']);
  assert.equal(sheet.actions.filter((a) => a.name === 'Flurry').length, 2, 'the same action at another cost');
  assert.equal(parseForFoundCloud(data).temporary_hp, 6);
  // Kept as a stat, armorClass is the armor class.
  data.properties.push(attr('stat', { _id: 'ac2', variableName: 'armorClass', name: 'AC', value: 19, total: 19 }));
  data.variables.armorClass = v(19);
  assert.equal(parseForRollCloud(data).armorClass, 19);
});

test('a variable shared by several attributes is read from the one in use', () => {
  const data = raw();
  data.properties.push(
    attr('stat', { _id: 'dv1', name: 'Darkvision', variableName: 'darkvisionRange', value: 60, total: 60 }),
    attr('stat', { _id: 'dv2', name: 'Darkvision', variableName: 'darkvisionRange', value: 30, total: 30, overridden: true }),
    attr('stat', { _id: 'dv3', name: 'Darkvision', variableName: 'darkvisionRange', value: 120, total: 120, inactive: true }),
    { _id: 'init', type: 'skill', skillType: 'check', name: 'Initiative', variableName: 'initiative', value: 4 },
    attr('spellSlot', { _id: 's1', name: '1st', variableName: 'slotLevel1', spellSlotLevel: v(1), value: 3, total: 4, damage: 1 }),
    attr('spellSlot', { _id: 's1b', name: 'Fey Touched', variableName: 'fey1', spellSlotLevel: v(1), value: 1, total: 1 }),
    attr('spellSlot', { _id: 's1c', name: '1st', variableName: 'slotLevel1', spellSlotLevel: v(1), value: 0, total: 0, inactive: true }),
    { _id: 'hit', type: 'action', name: 'Strike' },
    { _id: 'hd1', type: 'damage', amount: { value: '1d8' }, damageType: 'slashing', inactive: true, ancestors: under('hit') },
    { _id: 'hd2', type: 'damage', amount: { value: '2d6' }, damageType: 'fire', inactive: true, deactivatedByToggle: true, ancestors: under('hit') },
  );
  const ir = normalize(data);
  assert.equal(ir.byVar.darkvisionRange.id, 'dv1');
  const dnd = deriveDnd(ir);
  assert.deepEqual([dnd.initiative, dnd.spellSlots[1]], [4, { current: 4, max: 5 }]);
  assert.deepEqual(ir.actions.find((a) => a.id === 'hit').damage.map((d) => d.formula), ['1d8']);
});

test('what returns at dawn comes back with a long rest', () => {
  assert.equal(comesBack('long', 'dawnTrigger', 'Staff'), true);
  assert.equal(comesBack('short', 'dawnTrigger', 'Staff'), false);
  assert.equal(comesBack('long', 'midnightTrigger', 'Staff'), true);
});
