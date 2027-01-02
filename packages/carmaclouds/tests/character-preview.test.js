/**
 * The popup's character summary: its level matches the sheet's.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

globalThis.window ??= { location: { href: 'https://dicecloud.com/character/a' } };
const { parseCharacterData } = await load('src/content/dicecloud-extraction.js');

const preview = (variables, properties = []) => parseCharacterData({
  creatures: [{ _id: 'a', name: 'Ash' }],
  creatureVariables: [variables],
  creatureProperties: properties,
}, 'a').preview;

test('preview: the level is DiceCloud\'s total level when it has one', () => {
  assert.equal(preview({ level: { value: 6 } }).level, 6);
});

test('preview: without a total level, class levels are counted', () => {
  const levels = [1, 2, 3].map((n) => ({ _id: `l${n}`, type: 'classLevel', name: 'Wizard', level: n }));
  assert.equal(preview({}, levels).level, 3);
});
