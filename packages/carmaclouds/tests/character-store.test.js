import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createQueue, findCharacter, mergeCloudRows, normalizeEntry, pickActive, staleCloudIds, storeCharacter,
} from '../src/common/character-store.js';

const raw = { creature: { name: 'Mira' }, variables: {}, properties: [] };
const sheet = (hp) => ({ name: 'Mira', hitPoints: { current: hp, max: 30 }, spells: [], actions: [] });

test('an older flat entry keeps its current HP when it is moved to the new shape', () => {
  const entry = normalizeEntry({ id: 'a', ...sheet(7), raw, preview: { level: 3 } });
  assert.equal(entry.rollcloud.hitPoints.current, 7);
  assert.equal(entry.raw, raw);
  assert.equal(entry.level, 3);
  assert.equal(entry.rollcloud.raw, undefined);
  assert.equal(normalizeEntry(entry), entry);
});

test('saving the sheet keeps the DiceCloud copy and the other characters', () => {
  const before = [{ id: 'a', raw, rollcloud: sheet(30) }, { id: 'b', raw, rollcloud: sheet(20) }];
  const after = storeCharacter(before, { ...sheet(5), id: 'a' }, 'slot-2');
  assert.equal(after[0].rollcloud.hitPoints.current, 5);
  assert.equal(after[0].raw, raw);
  assert.equal(after[1].rollcloud.hitPoints.current, 20);
  assert.equal(before[0].rollcloud.hitPoints.current, 30);
});

test('a sheet without an id is saved to the character in its slot', () => {
  const after = storeCharacter([{ id: 'a', raw }, { id: 'b', raw }], sheet(5), 'slot-2');
  assert.equal(after.length, 2);
  assert.equal(after[1].id, 'b');
  assert.equal(after[1].rollcloud.hitPoints.current, 5);
});

test('a push replaces both the sheet and the DiceCloud copy', () => {
  const newer = { ...raw, creature: { name: 'Mira II' } };
  const [entry] = storeCharacter([{ id: 'a', raw, rollcloud: sheet(1) }], { id: 'a', raw: newer, rollcloud: sheet(30) });
  assert.equal(entry.rollcloud.hitPoints.current, 30);
  assert.equal(entry.raw, newer);
});

test('finds characters by id and by slot, and never swaps in another one', () => {
  const list = [{ id: 'a' }, { id: 'b' }];
  assert.equal(findCharacter(list, 'b').id, 'b');
  assert.equal(findCharacter(list, 'slot-2').id, 'b');
  assert.equal(findCharacter(list, 'slot-9'), null);
  assert.equal(findCharacter(list, 'gone'), null);
});

test('the active character wins, then the newest, never just the first', () => {
  const list = [{ id: 'a', syncedAt: '2026-01-01' }, { id: 'b', syncedAt: '2026-03-01' }, { id: 'c', syncedAt: '2026-02-01' }];
  assert.equal(pickActive(list, 'c').id, 'c');
  assert.equal(pickActive(list, 'slot-1').id, 'a');
  assert.equal(pickActive(list, 'gone').id, 'b');
  assert.equal(pickActive(list, undefined).id, 'b');
  assert.equal(pickActive([], 'a'), null);
});

test('a newer cloud copy never resets a sheet that is being played', () => {
  const rows = [{ dicecloud_character_id: 'a', character_name: 'Mira', level: 4, updated_at: '2026-05-01', raw_dicecloud_data: JSON.stringify(raw) }];
  const [entry] = mergeCloudRows([{ id: 'a', ...sheet(7), raw, syncedAt: '2026-01-01' }], rows);
  assert.equal(entry.rollcloud.hitPoints.current, 7);
  assert.equal(entry.level, 4);
});

test('cloud characters missing here are added; ones without usable data are not', () => {
  const merged = mergeCloudRows([], [
    { dicecloud_character_id: 'a', character_name: 'Mira', raw_dicecloud_data: raw },
    { dicecloud_character_id: 'b', character_name: 'Broken', raw_dicecloud_data: {} },
  ]);
  assert.deepEqual(merged.map((c) => c.id), ['a']);
  assert.equal(merged[0].rollcloud, null);
});

test('only new or newer cloud characters are downloaded, and removed ones stay removed', () => {
  const local = [{ id: 'same', raw, syncedAt: '2026-02-01' }, { id: 'old', raw, syncedAt: '2026-01-01' }];
  const row = (id, updated_at) => ({ dicecloud_character_id: id, updated_at });
  const ids = staleCloudIds(local, [row('same', '2026-02-01'), row('old', '2026-03-01'), row('new', '2026-01-01'), row('gone', '2026-09-01')], ['gone']);
  assert.deepEqual(ids, ['old', 'new']);
});

test('overlapping saves all survive, and one failing does not block the next', async () => {
  let stored = 0;
  const inTurn = createQueue();
  const add = () => inTurn(async () => {
    const value = stored;
    await new Promise((r) => setTimeout(r, 1));
    stored = value + 1;
  });
  const failed = inTurn(async () => { throw new Error('no'); });
  await Promise.all([add(), add(), add(), assert.rejects(failed)]);
  assert.equal(stored, 3);
});
