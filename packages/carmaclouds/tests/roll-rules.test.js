import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  applyPendingCrit, doubleDice, isAttackRoll, isCriticalHit, isDamageRoll, keptD20,
} from '../src/common/roll20-rolls.js';

const context = {};
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(new URL('../../core/src/modules/roll-rules.js', import.meta.url), 'utf8'), context);
const { critMinimum, critMinimumFor } = context.RollRules;
// Plain arrays from this realm, so deepEqual compares values.
const spellDamageBonuses = (character) => JSON.parse(JSON.stringify(context.RollRules.spellDamageBonuses(character)));

test('attack and damage rolls are told apart', () => {
  assert.equal(isAttackRoll({ name: 'Longsword Attack', formula: '1d20+5' }), true);
  assert.equal(isAttackRoll({ name: 'Perception check', formula: '1d20+3' }), false);
  assert.equal(isAttackRoll({ name: 'Longsword Damage', formula: '1d8+3' }), false);
  assert.equal(isDamageRoll({ name: 'Longsword Damage', formula: '1d8+3' }), true);
  assert.equal(isDamageRoll({ name: 'Cure Wounds Healing', formula: '1d8+3' }), false);
  assert.equal(isDamageRoll({ name: 'Hit Dice', formula: '1d10+2' }), false);
  assert.equal(isDamageRoll({ name: 'Initiative', formula: '1d20+2' }), false);
});

test('critical damage doubles every die but not the modifier', () => {
  assert.equal(doubleDice('2d6+1d8+3'), '4d6+2d8+3');
  assert.equal(doubleDice('d10'), '2d10');
});

test('the kept d20 is read from the Roll20 tooltip', () => {
  assert.equal(keptD20('Rolling 1d20+5 = (<span class="basicdiceroll">17</span>)+5'), 17);
  assert.equal(keptD20('Rolling 2d20kh1+5 = (<span>7</span>+<span>19</span>)+5'), 19);
  assert.equal(keptD20('Rolling 2d20kl1+5 = (<span>7</span>+<span>19</span>)+5'), 7);
  assert.equal(keptD20('Rolling 1d8+3 = (5)+3'), null);
  assert.equal(keptD20(''), null);
});

test('a Champion crits on 19 with weapons, everyone else on 20', () => {
  const attack = { name: 'Longsword Attack', formula: '1d20+5' };
  assert.equal(isCriticalHit(attack, 19), false);
  assert.equal(isCriticalHit(attack, 20), true);
  assert.equal(isCriticalHit({ ...attack, critMinimum: 19 }, 19), true);
  assert.equal(isCriticalHit({ name: 'Stealth check', formula: '1d20' }, 20), false);
});

test('pending crits double the next damage roll for 30 seconds', () => {
  const damage = { name: 'Longsword Damage', formula: '1d8+3' };
  const pending = { timestamp: 1000 };
  assert.equal(applyPendingCrit(damage, pending, 2000).formula, '2d8+3');
  assert.equal(applyPendingCrit(damage, pending, 40000), damage);
  assert.equal(applyPendingCrit(damage, null, 2000), damage);
  assert.equal(applyPendingCrit({ name: 'Healing', formula: '1d8' }, pending, 2000).formula, '1d8');
});

test('crit range comes from Improved/Superior Critical or a "19-20" trigger', () => {
  assert.equal(critMinimum({ features: [{ name: 'Improved Critical' }] }), 19);
  assert.equal(critMinimum({ features: [{ name: 'Improved Critical' }, { name: 'Superior Critical' }] }), 18);
  assert.equal(critMinimum({ triggers: [{ name: 'Champion Crit Range Set', description: 'Crit on a 19-20' }] }), 19);
  assert.equal(critMinimum({ triggers: [{ name: 'Death Save Expanded Crit Range', description: '19-20' }] }), 20);
  assert.equal(critMinimum({}), 20);
  assert.equal(critMinimumFor({ features: [{ name: 'Improved Critical' }] }, 'Fire Bolt Spell Attack'), 20);
});

test('Arcane Firearm and spelled-out homebrew bonuses add spell damage', () => {
  assert.deepEqual(spellDamageBonuses({ triggers: [{ name: 'Arcane Firearm' }] }).map((b) => b.formula), ['1d8']);
  const homebrew = { name: 'Storm Focus', description: 'Add 1d4 to one damage roll of a spell you cast.' };
  assert.deepEqual(spellDamageBonuses({ triggers: [homebrew] }).map((b) => b.formula), ['1d4']);
  // A feature (not a trigger) that only describes a spell is not a bonus.
  assert.deepEqual(spellDamageBonuses({ features: [homebrew] }), []);
});
