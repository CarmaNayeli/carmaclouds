import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLists, listsOf } from '../src/common/sheet-lists.js';
import { storeCharacter } from '../src/common/character-store.js';
import { mergePlay, stampPlay } from '../src/common/play-state.js';

const fromDiceCloud = (overrides = {}) => ({
  id: 'a',
  name: 'Ash',
  hitPoints: { current: 20, max: 20 },
  inventory: [
    { id: 'i1', name: 'Potion of Healing', quantity: 3, equipped: false, attuned: false },
    { id: 'i2', name: 'Longsword', quantity: 1, equipped: true, attuned: false },
    { id: 'i3', name: 'Torch', quantity: 10, equipped: false, attuned: false },
  ],
  companions: [{ id: 'dc-wolf', name: 'Wolf', hp: '11 (2d8+2)', hpMax: 11, ac: 13 }],
  ...overrides,
});

/** The sheet after a session: a potion drunk, the torches dropped, a rope and a hawk added, a note. */
function played() {
  const sheet = fromDiceCloud();
  const potion = sheet.inventory[0];
  potion.dc = { quantity: 3, equipped: false, attuned: false };
  potion.quantity = 2;
  const torch = sheet.inventory[2];
  torch.dc = { quantity: 10, equipped: false, attuned: false };
  torch.removed = true;
  sheet.inventory.push({ id: 'custom-1', custom: true, name: 'Rope', quantity: 1, equipped: false, attuned: false });
  sheet.companions[0].hpCurrent = 4;
  sheet.companions.push({ id: 'custom-hawk', custom: true, name: 'Hawk', ac: 13, hpMax: 5, hpCurrent: 5 });
  sheet.playerNotes = [{ id: 'n1', title: 'Quest', text: 'Find the bell.' }];
  return sheet;
}

const names = (sheet) => sheet.inventory.filter((i) => !i.removed).map((i) => `${i.name} x${i.quantity}`);

test('edits come off one copy and go onto another', () => {
  const next = applyLists(fromDiceCloud(), listsOf(played()));
  assert.deepEqual(names(next), ['Potion of Healing x2', 'Longsword x1', 'Rope x1']);
  assert.equal(next.companions.find((c) => c.id === 'dc-wolf').hpCurrent, 4);
  assert.ok(next.companions.some((c) => c.name === 'Hawk'));
  assert.equal(next.playerNotes[0].text, 'Find the bell.');
});

test('putting edits on replaces the copy\'s own', () => {
  const back = applyLists(played(), listsOf(fromDiceCloud()));
  assert.deepEqual(names(back), ['Potion of Healing x3', 'Longsword x1', 'Torch x10']);
  assert.equal(back.companions.length, 1);
  assert.equal(back.companions[0].hpCurrent, undefined);
  assert.equal(back.playerNotes, undefined);
});

test('DiceCloud wins for an item it changed since', () => {
  const fresh = fromDiceCloud();
  fresh.inventory[0].quantity = 5; // bought more potions in DiceCloud
  fresh.companions[0].hpMax = 15; // the wolf levelled up
  const next = applyLists(fresh, listsOf(played()));
  assert.deepEqual(names(next), ['Potion of Healing x5', 'Longsword x1', 'Rope x1']);
  assert.equal(next.companions.find((c) => c.id === 'dc-wolf').hpCurrent, undefined);
});

test('a fresh sync from DiceCloud keeps what the player added', () => {
  const list = [{ id: 'a', name: 'Ash', raw: {}, rollcloud: played() }];
  const [entry] = storeCharacter(list, { id: 'a', name: 'Ash', raw: {}, rollcloud: fromDiceCloud() });
  assert.deepEqual(names(entry.rollcloud), ['Potion of Healing x2', 'Longsword x1', 'Rope x1']);
  assert.equal(entry.rollcloud.playerNotes.length, 1);
});

test('another device gets the lists, even after a level-up', () => {
  const { record } = stampPlay([{ id: 'a', rollcloud: fromDiceCloud() }], [{ id: 'a', rollcloud: played() }], 'a', 1000);
  assert.ok(record, 'editing a list counts as a change');
  const other = mergePlay({ id: 'a', rollcloud: fromDiceCloud() }, record);
  assert.deepEqual(names(other.rollcloud), ['Potion of Healing x2', 'Longsword x1', 'Rope x1']);
  const levelled = mergePlay({ id: 'a', rollcloud: fromDiceCloud({ level: 6, hitPoints: { current: 30, max: 30 } }) }, record);
  assert.equal(levelled.rollcloud.hitPoints.current, 30, 'the new maximums stay');
  assert.equal(levelled.rollcloud.playerNotes[0].title, 'Quest');
});
