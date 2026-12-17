import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPlay, capturePlay, mergePlay, playBase, samePlay, stampPlay } from '../src/common/play-state.js';

const sheet = (more = {}) => ({
  id: 'a', name: 'Mira', level: 5, hitPoints: { current: 30, max: 30 }, hitDice: { current: 5, max: 5 },
  spellSlots: { level1: { current: 4, max: 4 }, pactMagicSlots: 2, pactMagicSlotsMax: 2 },
  resources: [{ name: 'Ki', current: 5, max: 5 }],
  actions: [{ name: 'Flash', uses: 2, usesLeft: 2 }, { name: 'Sword' }],
  otherVariables: { ki: 5, kiMax: 5, strength: 14 },
  ...more,
});
const played = () => {
  const s = applyPlay(sheet(), capturePlay(sheet()));
  s.hitPoints.current = 9; s.temporaryHP = 3; s.spellSlots.level1SpellSlots = 1; s.resources[0].current = 2;
  s.otherVariables.ki = 2; s.actions[0].usesLeft = 0; s.actions[0].usesUsed = 2; s.deathSaves = { successes: 1, failures: 2 };
  s.concentrationSpell = 'Bless'; s.inspiration = true;
  return s;
};

test('opening a sheet, which only rewrites its slots, is not play', () => {
  const opened = sheet();
  opened.spellSlots.level1SpellSlots = 4; opened.spellSlots.level1SpellSlotsMax = 4;
  assert.equal(samePlay(sheet(), opened), true);
  assert.equal(playBase(sheet()), playBase(opened));
  const { record } = stampPlay([{ id: 'a', rollcloud: sheet() }], [{ id: 'a', rollcloud: opened }], 'a', 10);
  assert.equal(record, null);
});

test('a sheet just read from DiceCloud takes over the state of another device', () => {
  const before = [{ id: 'a', rollcloud: sheet() }];
  const { characters, record } = stampPlay(before, [{ id: 'a', rollcloud: played() }], 'a', 1000);
  assert.equal(characters[0].playSavedAt, 1000);

  const merged = mergePlay({ id: 'a', rollcloud: sheet() }, JSON.parse(JSON.stringify(record)));
  assert.deepEqual(capturePlay(merged.rollcloud), capturePlay(played()));
  assert.equal(merged.playSavedAt, 1000);
  assert.equal(merged.rollcloud.otherVariables.strength, 14);
});

test('this device keeps its own newer state, and a level-up its new maximums', () => {
  const { record } = stampPlay([{ id: 'a', rollcloud: sheet() }], [{ id: 'a', rollcloud: played() }], 'a', 1000);
  const newer = { id: 'a', rollcloud: sheet(), playSavedAt: 2000 };
  assert.equal(mergePlay(newer, record), newer);
  const levelled = { id: 'a', rollcloud: sheet({ level: 6, hitPoints: { current: 36, max: 36 } }) };
  assert.equal(mergePlay(levelled, record), levelled);
  assert.equal(mergePlay(newer, null), newer);
});

test('odd records cannot put a sheet out of range', () => {
  const entry = { id: 'a', rollcloud: sheet() };
  const state = { hp: 999, hitDice: -4, slots: [50], pact: 'x', resources: [['Ki', 70], ['Nope', 1]], deathSaves: [9, 'x'], counters: [['strength', 1]] };
  const s = mergePlay(entry, { base: playBase(entry.rollcloud), state, savedAt: 1 }).rollcloud;
  assert.deepEqual([s.hitPoints.current, s.hitDice.current, s.spellSlots.level1SpellSlots, s.spellSlots.pactMagicSlots], [30, 0, 4, 2]);
  assert.deepEqual([s.resources[0].current, s.deathSaves.successes, s.deathSaves.failures, s.otherVariables.strength], [5, 3, 0, 14]);
});
