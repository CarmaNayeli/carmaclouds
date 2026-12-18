/**
 * What a player edits on the Roll20 sheet: patches to the DiceCloud copy (items,
 * spells, actions, proficiencies), equipment changing AC and attacks,
 * companions and notes, and what a later DiceCloud sync does to them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { storeCharacter } from '../src/common/character-store.js';
import { mergePlay, stampPlay } from '../src/common/play-state.js';
import { buildSheet, needsBuild, patchedRaw } from '../src/common/sheet-build.js';
import { editsOf } from '../src/common/sheet-lists.js';
import { applyOp } from '../src/common/sheet-ops.js';
import { parseForRollCloud } from '../src/content/dicecloud-extraction.js';

const under = (...ids) => ids.map((id) => ({ id, collection: 'creatureProperties' }));
const off = { inactive: true, deactivatedByAncestor: true };
const armor = (id, item, operation, value, rest = {}) => ({
  _id: id, type: 'effect', operation, stats: ['armor'], amount: { calculation: String(value), value }, ancestors: under(item), ...rest,
});
const WOLF = 'Medium beast, neutral\n**AC** 13\n**HP** 11 (2d8+2)\nSpeed 40 ft.';

/** Wearing leather (AC 13), with an unworn chain mail, shield and longsword in the pack. */
function diceCloud(change = () => {}) {
  const raw = {
    creature: { _id: 'a', name: 'Ash' },
    variables: {
      hitPoints: { value: 20, total: 20 }, level: { value: 5 }, strength: { value: 16, total: 16 },
      armor: { value: 13, total: 13, baseValue: { value: 10 } },
    },
    properties: [
      { _id: 'ac', type: 'attribute', attributeType: 'stat', variableName: 'armor', name: 'Armor', baseValue: { calculation: '10', value: 10 }, value: 13, total: 13 },
      { _id: 'potion', type: 'item', name: 'Potion of Healing', quantity: 3, equipped: false },
      { _id: 'torch', type: 'item', name: 'Torch', quantity: 10, equipped: false },
      { _id: 'leather', type: 'item', name: 'Leather', quantity: 1, equipped: true },
      armor('e1', 'leather', 'base', 13),
      { _id: 'chain', type: 'item', name: 'Chain Mail', quantity: 1, equipped: false },
      armor('e2', 'chain', 'base', 16, off),
      { _id: 'shield', type: 'item', name: 'Shield', quantity: 1, equipped: false },
      armor('e3', 'shield', 'add', 2, off),
      { _id: 'sword', type: 'item', name: 'Longsword', quantity: 1, equipped: false },
      { _id: 'slash', type: 'action', name: 'Longsword Attack', actionType: 'action', attackRoll: { calculation: 'strength.modifier + 3', value: 6 }, ancestors: under('sword'), ...off },
      { _id: 'slashdmg', type: 'damage', damageType: 'slashing', amount: { calculation: '1d8 + 3', value: '1d8 + 3' }, parent: { id: 'slash' }, ancestors: under('sword', 'slash'), ...off },
      { _id: 'bolt', type: 'spell', name: 'Fire Bolt', level: 0, range: '120 feet', description: { text: 'A mote of fire.' } },
      { _id: 'boltdmg', type: 'damage', damageType: 'fire', amount: { calculation: '2d10', value: '2d10' }, parent: { id: 'bolt' }, ancestors: under('bolt') },
      { _id: 'elvish', type: 'skill', skillType: 'language', name: 'Elvish', proficiency: 1 },
      { _id: 'companion', type: 'feature', name: 'Wolf Companion', description: { text: WOLF } },
    ],
  };
  change((id) => raw.properties.find((p) => p._id === id), raw);
  return raw;
}

const opened = (raw) => ({ ...parseForRollCloud(raw, 'a'), id: 'a' });
/** The sheet after these edits, one at a time, as the background makes them. */
const edited = (raw, sheet, ...ops) => ops.reduce(
  (now, op) => buildSheet(raw, { ...now, edits: applyOp(editsOf(now), raw, op) }, 'a'), sheet);
const items = (sheet) => Object.fromEntries(sheet.inventory.map((i) => [i.name, i.quantity]));
const named = (list, name) => list.find((x) => x.name === name);

const SESSION = [
  { op: 'set', id: 'potion', fields: { quantity: 2 }, label: 'Potion of Healing' },
  { op: 'remove', id: 'torch', label: 'Torch' },
  { op: 'add', prop: { type: 'item', name: 'Rope', quantity: 1 }, fields: { description: 'Fifty feet' } },
];
function played(raw = diceCloud()) {
  const sheet = edited(raw, opened(raw), ...SESSION);
  sheet.hitPoints.current = 7;
  sheet.companions[0].hpCurrent = 4;
  sheet.companions.push({ id: 'custom-hawk', custom: true, name: 'Hawk', ac: 13, hpMax: 5, hpCurrent: 5 });
  sheet.playerNotes = [{ id: 'n1', title: 'Quest', text: 'Find the bell.' }];
  return sheet;
}
const AFTER = { 'Potion of Healing': 2, Leather: 1, 'Chain Mail': 1, Shield: 1, Longsword: 1, Rope: 1 };

/** What "Push to Roll20" and then opening the sheet does. */
function resync(sheet, raw) {
  const [entry] = storeCharacter([{ id: 'a', name: 'Ash', raw: {}, rollcloud: sheet }], { id: 'a', name: 'Ash', raw, rollcloud: opened(raw) });
  return needsBuild(entry.rollcloud, raw) ? buildSheet(raw, entry.rollcloud, 'a') : entry.rollcloud;
}

test('equipping changes AC and attacks, and unequipping changes them back', () => {
  const raw = diceCloud();
  const start = opened(raw);
  assert.equal(start.armorClass, 13);
  assert.equal(named(start.actions, 'Longsword Attack'), undefined);

  const armed = edited(raw, start, ...['chain', 'shield', 'sword'].map((id) => ({ op: 'set', id, fields: { equipped: true } })));
  assert.equal(armed.armorClass, 18);
  const attack = named(armed.actions, 'Longsword Attack');
  assert.match(attack.attackRoll, /^1d20\s*\+\s*6$/);
  assert.match(attack.damage, /1d8/);

  const back = edited(raw, armed, ...['chain', 'shield', 'sword'].map((id) => ({ op: 'set', id, fields: { equipped: false } })));
  assert.equal(back.armorClass, 13);
  assert.equal(named(back.actions, 'Longsword Attack'), undefined);
  assert.equal(back.edits, undefined, 'back to what DiceCloud says leaves nothing behind');

  const bare = edited(raw, start, { op: 'set', id: 'leather', fields: { equipped: false } });
  assert.equal(bare.armorClass, 10);
});

/** A character whose items do more than armour. */
function adventurer() {
  const stat = (name, value, formula = String(value), attributeType = 'stat') => ({ _id: name, type: 'attribute', attributeType, variableName: name, name, baseValue: { calculation: formula, value }, value, total: value, ...(attributeType === 'ability' ? { modifier: Math.floor((value - 10) / 2) } : {}) });
  const skill = (name, ability, value, proficiency, skillType = 'skill') => ({ _id: name, type: 'skill', skillType, variableName: name, name, ability, value, proficiency, baseProficiency: proficiency });
  const gives = (id, item, operation, stats, value, rest = {}) => ({ _id: id, type: 'effect', operation, stats, amount: { calculation: String(value), value }, ancestors: under(item), ...off, ...rest });
  const item = (id, name, quantity = 1) => ({ _id: id, type: 'item', name, quantity, equipped: false });
  const properties = [
    stat('strength', 10, '10', 'ability'), stat('constitution', 14, '14', 'ability'), stat('wisdom', 16, '16', 'ability'),
    stat('proficiencyBonus', 3), stat('speed', 30), stat('armor', 12, '12'),
    { ...stat('hitPoints', 40, '20 + 10 * constitution.modifier', 'healthBar'), value: 33, damage: 7 },
    skill('strengthSave', 'strength', 0, 0, 'save'), skill('wisdomSave', 'wisdom', 6, 1, 'save'),
    skill('athletics', 'strength', 3, 1), skill('stealth', 'dexterity', 0, 0), skill('perception', 'wisdom', 6, 1),
    { _id: 'list', type: 'spellList', name: 'Cleric', ability: 'wisdom', dc: { calculation: '8 + proficiencyBonus + wisdom.modifier', value: 14 }, attackRollBonus: { calculation: 'proficiencyBonus + wisdom.modifier', value: 6 } },
    item('belt', 'Belt of Giant Strength'), gives('b1', 'belt', 'min', ['strength'], 19),
    item('cloak', 'Cloak of Protection'), gives('c1', 'cloak', 'add', ['armor', 'strengthSave', 'wisdomSave'], 1),
    item('boots', 'Boots'), gives('o1', 'boots', 'mul', ['speed'], 2), gives('o2', 'boots', 'add', ['stealth'], 2),
    { _id: 'o3', type: 'proficiency', stats: ['stealth'], value: 1, ancestors: under('boots'), ...off },
    item('amulet', 'Amulet of Health'), gives('m1', 'amulet', 'min', ['constitution'], 19), gives('m2', 'amulet', 'add', ['wisdom'], 2),
    item('mace', 'Mace +1'),
    { _id: 'hit', type: 'action', name: 'Mace', tags: ['mace'], attackRoll: { calculation: 'strength.modifier + proficiencyBonus', value: 3 }, ancestors: under('mace'), ...off },
    { _id: 'hurt', type: 'damage', tags: ['mace'], damageType: 'bludgeoning', amount: { calculation: '1d6 + strength.modifier', value: '1d6 + 0' }, parent: { id: 'hit' }, ancestors: under('mace', 'hit'), ...off },
    gives('p1', 'mace', 'add', [], 1, { targetByTags: true, targetTags: ['mace'] }),
    { ...gives('p2', 'mace', 'add', ['armor'], 5), ancestors: under('mace', 'hit') }, // only when the action is used
  ];
  return {
    creature: { _id: 'a', name: 'Ash' }, properties,
    variables: { level: { value: 5 }, ...Object.fromEntries(properties.filter((p) => p.variableName).map((p) => [p.variableName, p])) },
  };
}
const equip = (...names) => names.map((id) => ({ op: 'set', id, fields: { equipped: true } }));

test('every other bonus an item gives follows too', () => {
  const raw = adventurer();
  const start = opened(raw);
  const strong = edited(raw, start, ...equip('belt', 'mace'));
  assert.deepEqual([strong.attributes.strength, strong.attributeMods.strength], [19, 4]);
  assert.deepEqual([strong.saves.strength, strong.skills.athletics], [4, 7]);
  const mace = named(strong.actions, 'Mace');
  assert.match(mace.attackRoll, /^1d20\s*\+\s*8$/, 'strength 4, proficiency 3, and the +1');
  assert.equal(mace.damage.replace(/\s/g, ''), '1d6+5');
  assert.equal(strong.armorClass, 12, 'what is under an action waits for the action');

  const cloaked = edited(raw, start, ...equip('cloak', 'boots'));
  assert.deepEqual([cloaked.armorClass, cloaked.saves.strength, cloaked.saves.wisdom], [13, 1, 7]);
  assert.deepEqual([cloaked.speed, cloaked.speeds.walk, cloaked.skills.stealth], [60, 60, 5]);

  const healthy = edited(raw, start, ...equip('amulet'));
  assert.deepEqual(healthy.hitPoints, { current: 33, max: 60 });
  assert.deepEqual([healthy.spellSaveDC, healthy.spellAttackBonus, healthy.passivePerception], [15, 7, 17]);
  const strength = patchedRaw(raw, strong).properties.find((p) => p._id === 'strength');
  assert.deepEqual([strength.value, strength.modifier], [19, 4], 'the standard view reads the same');
});

test('taking everything off again gives DiceCloud\'s numbers back exactly', () => {
  const raw = adventurer();
  const all = ['belt', 'mace', 'cloak', 'boots', 'amulet'];
  const on = edited(raw, opened(raw), ...equip(...all));
  const back = edited(raw, on, ...all.map((id) => ({ op: 'set', id, fields: { equipped: false } })));
  for (const key of ['attributes', 'saves', 'skills', 'speeds', 'armorClass', 'spellSaveDC', 'actions']) assert.deepEqual(back[key], opened(raw)[key], key);
  assert.equal(back.hitPoints.max, 40);
});

test('an equipped item that is used up gives nothing', () => {
  const raw = adventurer();
  const on = edited(raw, opened(raw), ...equip('cloak'));
  assert.equal(edited(raw, on, { op: 'set', id: 'cloak', fields: { quantity: 0 } }).armorClass, 12);
});

test('HP still reaches another device when equipment raised the maximum', () => {
  const raw = adventurer();
  const sheet = edited(raw, opened(raw), ...equip('amulet'));
  sheet.hitPoints.current = 51;
  const { record } = stampPlay([{ id: 'a', rollcloud: opened(raw) }], [{ id: 'a', rollcloud: sheet }], 'a', 1000);
  const merged = mergePlay({ id: 'a', raw, rollcloud: opened(raw) }, record, (e) => ({ ...e, rollcloud: buildSheet(raw, e.rollcloud, 'a') }));
  assert.deepEqual(merged.rollcloud.hitPoints, { current: 51, max: 60 });
});

test('working the sheet out again keeps what happened in play', () => {
  const sheet = edited(diceCloud(), { ...played(), notificationColor: '#123456' }, { op: 'set', id: 'shield', fields: { equipped: true } });
  assert.equal(sheet.hitPoints.current, 7);
  assert.equal(sheet.companions[0].hpCurrent, 4);
  assert.equal(sheet.notificationColor, '#123456');
  assert.deepEqual(items(sheet), AFTER);
});

test('spells and proficiencies can be changed, added, removed and put back', () => {
  const raw = diceCloud();
  let sheet = edited(raw, opened(raw),
    { op: 'set', id: 'bolt', fields: { name: 'Frost Bolt', attack: 9, damage: { formula: '3d10', type: 'cold' } } },
    { op: 'add', prop: { type: 'spell', prepared: true }, fields: { name: 'Spark', level: 1, description: 'Zap.', damage: { formula: '1d4', type: 'lightning' } } },
    { op: 'add', prop: { type: 'skill', skillType: 'language', name: 'Dwarvish', proficiency: 1 } },
    { op: 'add', prop: { type: 'damageMultiplier', damageTypes: ['fire'], value: 0.5 } },
    { op: 'remove', id: 'elvish', label: 'Elvish' });
  const bolt = sheet.spells.find((s) => s.id === 'bolt');
  assert.deepEqual([bolt.name, bolt.damage, bolt.damageType], ['Frost Bolt', '3d10', 'cold']);
  assert.match(bolt.attackRoll, /9$/);
  assert.deepEqual([named(sheet.spells, 'Spark').level, named(sheet.spells, 'Spark').damage], [1, '1d4']);
  assert.deepEqual(sheet.languages, ['Dwarvish']);
  assert.deepEqual(sheet.resistances, ['fire']);
  assert.equal(patchedRaw(raw, sheet).properties.find((p) => p._id === 'bolt').name, 'Frost Bolt', 'the standard view sees the same');

  sheet = edited(raw, sheet, { op: 'undo', id: 'bolt' }, { op: 'undo', id: 'elvish' });
  const restored = sheet.spells.find((s) => s.id === 'bolt');
  assert.deepEqual([restored.name, restored.damage], ['Fire Bolt', '2d10']);
  assert.ok(sheet.languages.includes('Elvish'));
});

test('something added shows even when DiceCloud has one of the same name, and 0 left is 0', () => {
  const raw = diceCloud();
  const sheet = edited(raw, opened(raw), { op: 'add', prop: { type: 'item', name: 'Torch', quantity: 1 } }, { op: 'set', id: 'potion', fields: { quantity: 0 } });
  assert.equal(sheet.inventory.filter((i) => i.name === 'Torch').length, 2);
  assert.equal(named(sheet.inventory, 'Potion of Healing').quantity, 0);
});

test('a DiceCloud sync keeps edits it does not touch, without a word', () => {
  // A level-up recomputes values; nobody rewrote the sword.
  const start = edited(diceCloud(), played(), { op: 'set', id: 'slash', fields: { attack: 10 }, label: 'Longsword Attack' });
  const sheet = resync(start, diceCloud((p) => { p('slash').attackRoll.value = 7; p('bolt').range = '60 feet'; }));
  assert.deepEqual(items(sheet), AFTER);
  assert.ok(sheet.edits.props.slash);
  assert.deepEqual(sheet.companions.map((c) => [c.name, c.hpCurrent]), [['Wolf Companion', 4], ['Hawk', 5]]);
  assert.equal(sheet.playerNotes[0].text, 'Find the bell.');
  assert.equal(sheet.overwrittenNotice, undefined);
});

test('DiceCloud wins where it changed the same thing, and the sheet can say so', () => {
  const sheet = resync(played(), diceCloud((p) => {
    p('potion').quantity = 5;
    p('companion').description.text = WOLF.replace('11 (2d8+2)', '15 (2d8+6)');
  }));
  assert.equal(items(sheet)['Potion of Healing'], 5);
  assert.equal(items(sheet).Rope, 1);
  assert.equal(sheet.companions[0].hpCurrent, undefined);
  assert.deepEqual([...sheet.overwrittenNotice].sort(), ['Potion of Healing', "Wolf Companion's HP"]);
  assert.equal(sheet.edits.props.potion, undefined);
  // Told once: opening it again has nothing new to say.
  delete sheet.overwrittenNotice;
  assert.equal(needsBuild(sheet, diceCloud((p) => { p('potion').quantity = 5; })), false);
});

test('a newer DiceCloud copy arriving on its own is noticed too', () => {
  const sheet = played();
  assert.equal(needsBuild(sheet, diceCloud()), false);
  const newer = diceCloud((p, raw) => { raw.properties = raw.properties.filter((x) => x._id !== 'torch'); });
  assert.equal(needsBuild(sheet, newer), true);
  assert.deepEqual(buildSheet(newer, sheet, 'a').overwrittenNotice, ['Torch (deleted in DiceCloud)']);
});

test('another device gets the edits, even after a level-up', () => {
  const raw = diceCloud();
  const { record } = stampPlay([{ id: 'a', rollcloud: opened(raw) }], [{ id: 'a', rollcloud: played() }], 'a', 1000);
  assert.ok(record, 'editing counts as a change');
  // Postgres gives JSON back with its keys in another order.
  const reordered = JSON.parse(JSON.stringify(record), (key, value) => (value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).reverse()) : value));
  const other = mergePlay({ id: 'a', rollcloud: opened(raw) }, reordered);
  assert.equal(needsBuild(other.rollcloud, raw), true);
  assert.deepEqual(items(buildSheet(raw, other.rollcloud, 'a')), AFTER);

  const levelled = diceCloud((p, r) => { r.variables.level.value = 6; r.variables.hitPoints = { value: 30, total: 30 }; });
  const merged = mergePlay({ id: 'a', rollcloud: opened(levelled) }, record);
  const sheet = buildSheet(levelled, merged.rollcloud, 'a');
  assert.equal(sheet.hitPoints.current, 30, 'the new maximums stay');
  assert.deepEqual(items(sheet), AFTER);
  assert.equal(sheet.playerNotes[0].title, 'Quest');
});

test('inventory changes saved by 2.8.11 carry over', () => {
  const raw = diceCloud();
  const old = opened(raw);
  Object.assign(named(old.inventory, 'Potion of Healing'), { quantity: 2, dc: { quantity: 3, equipped: false, attuned: false } });
  Object.assign(named(old.inventory, 'Torch'), { removed: true, dc: { quantity: 10, equipped: false, attuned: false } });
  old.inventory.push({ id: 'custom-1', custom: true, name: 'Rope', quantity: 1 });
  assert.equal(needsBuild(old, raw), true);
  const sheet = buildSheet(raw, old, 'a');
  assert.deepEqual(items(sheet), AFTER);
  assert.equal(sheet.overwrittenNotice, undefined);
});

test('a character nobody edited is left alone', () => {
  const raw = diceCloud();
  assert.equal(needsBuild(opened(raw), raw), false);
});

/** Items that change how a roll is made, and one that gives temporary HP. */
function charmed() {
  const raw = adventurer();
  const gives = (id, item, operation, stats, rest = {}) => ({ _id: id, type: 'effect', operation, stats, ancestors: under(item), ...off, ...rest });
  raw.properties.push(
    { _id: 'plate', type: 'item', name: 'Plate', quantity: 1, equipped: false },
    gives('d1', 'plate', 'disadvantage', ['stealth']),
    { _id: 'eye', type: 'item', name: 'Eye Charm', quantity: 1, equipped: false },
    gives('a1', 'eye', 'advantage', ['wisdom']),
    gives('n1', 'eye', 'conditional', ['perception'], { text: { value: 'Not in darkness' } }),
    { _id: 'tempHP', type: 'attribute', attributeType: 'healthBar', variableName: 'tempHP', name: 'Temp HP', baseValue: { calculation: '0', value: 0 }, value: 0, total: 0 },
    { _id: 'ward', type: 'item', name: 'Ward Stone', quantity: 1, equipped: false },
    { ...gives('w1', 'ward', 'add', ['tempHP']), amount: { calculation: '5', value: 5 } },
  );
  raw.variables.tempHP = raw.properties.find((p) => p._id === 'tempHP');
  return raw;
}
const modeOf = (sheet, name) => sheet.rollModes?.[name]?.advantage || 0;

test('armour that gives disadvantage, and a charm that gives advantage, change the rolls', () => {
  const raw = charmed();
  const start = opened(raw);
  assert.equal(modeOf(start, 'stealth'), 0);
  const heavy = edited(raw, start, ...equip('plate'));
  assert.equal(modeOf(heavy, 'stealth'), -1);
  const sharp = edited(raw, start, ...equip('eye'));
  assert.equal(modeOf(sharp, 'wisdom'), 1);
  assert.equal(modeOf(sharp, 'perception'), 1, 'a skill takes it from its ability');
  assert.equal(modeOf(sharp, 'wisdomSave'), 0, 'a save does not');
  assert.deepEqual(sharp.rollModes.perception.notes, ['Not in darkness']);
  assert.equal(sharp.passivePerception, start.passivePerception + 5);
  const off = edited(raw, sharp, { op: 'set', id: 'eye', fields: { equipped: false } });
  assert.equal(modeOf(off, 'perception'), 0);
  assert.equal(off.passivePerception, start.passivePerception);
});

test('temporary HP from equipment comes and goes with it, and is never below 0', () => {
  const raw = charmed();
  const start = opened(raw);
  assert.equal(start.temporaryHP, 0);
  const warded = edited(raw, start, ...equip('ward'));
  assert.equal(warded.temporaryHP, 5);
  const hurt = { ...warded, temporaryHP: 2 };
  assert.equal(buildSheet(raw, hurt, 'a').temporaryHP, 2, 'nothing changed, so play stands');
  assert.equal(edited(raw, hurt, { op: 'set', id: 'ward', fields: { equipped: false } }).temporaryHP, 0);
});

test('the setting to keep changes from Owlbear and Foundry goes with the edits, even after a level-up', () => {
  const raw = diceCloud();
  const sheet = { ...edited(raw, opened(raw), ...equip('chain')), shareChanges: false };
  assert.equal(buildSheet(raw, sheet, 'a').shareChanges, false, 'working the sheet out again keeps it');
  const record = stampPlay([{ id: 'a', rollcloud: { ...sheet, shareChanges: undefined } }], [{ id: 'a', rollcloud: sheet }], 'a').record;
  assert.equal(record.state.lists.share, false);
  const levelled = diceCloud((find, r) => { r.variables.level.value = 6; r.variables.hitPoints = { value: 30, total: 30 }; });
  const other = mergePlay({ id: 'a', raw: levelled, rollcloud: opened(levelled) }, record, (e) => ({ ...e, rollcloud: buildSheet(levelled, e.rollcloud, 'a') }));
  assert.equal(other.rollcloud.shareChanges, false);
  assert.equal(edited(raw, { ...sheet, shareChanges: undefined }, ...equip('shield')).shareChanges, undefined, 'on is the default');
});

test('an item that gives advantage on certain attacks gives it when equipped, and takes it back', () => {
  const raw = adventurer();
  raw.properties.push(
    { _id: 'gloves', type: 'item', name: 'Gloves of Swinging', quantity: 1, equipped: false },
    { _id: 'g1', type: 'effect', operation: 'advantage', stats: [], targetByTags: true, targetTags: ['mace'], ancestors: under('gloves'), ...off },
  );
  const start = opened(raw);
  assert.equal(named(edited(raw, start, ...equip('mace')).actions, 'Mace').attackMode, null);
  const both = edited(raw, start, ...equip('mace', 'gloves'));
  assert.deepEqual(named(both.actions, 'Mace').attackMode, { advantage: 1, fail: false });
  const hit = patchedRaw(raw, both).properties.find((p) => p._id === 'hit');
  assert.equal(hit.attackRoll.advantage, 1, 'the standard view reads it from here');
  const off2 = edited(raw, both, { op: 'set', id: 'gloves', fields: { equipped: false } });
  assert.equal(named(off2.actions, 'Mace').attackMode, null);
});
