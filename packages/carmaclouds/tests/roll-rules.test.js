import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  applyPendingCrit, doubleDice, isAttackRoll, isCriticalHit, isDamageRoll, isResultOf, keptD20, oneLine, rollCard,
} from '../src/common/roll20-rolls.js';

const context = {};
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(new URL('../../core/src/modules/roll-rules.js', import.meta.url), 'utf8'), context);
const { critMinimum, critMinimumFor, critExtraDice, isMelee, weaponDamageBonuses } = context.RollRules;
// Plain arrays from this realm, so deepEqual compares values.
const spellDamageBonuses = (...args) => JSON.parse(JSON.stringify(context.RollRules.spellDamageBonuses(...args)));

test('attack and damage rolls are told apart', () => {
  assert.equal(isAttackRoll({ name: 'Longsword Attack', formula: '1d20+5' }), true);
  assert.equal(isAttackRoll({ name: 'Perception check', formula: '1d20+3' }), false);
  assert.equal(isAttackRoll({ name: 'Longsword Damage', formula: '1d8+3' }), false);
  assert.equal(isDamageRoll({ name: 'Longsword Damage', formula: '1d8+3' }), true);
  assert.equal(isDamageRoll({ name: 'Cure Wounds Healing', formula: '1d8+3' }), false);
  assert.equal(isDamageRoll({ name: 'Hit Dice', formula: '1d10+2' }), false);
  assert.equal(isDamageRoll({ name: 'Initiative', formula: '1d20+2' }), false);
});

test('a result belongs to the roll whose name it shows', () => {
  const attack = { name: 'Longsword Attack' };
  assert.equal(isResultOf(attack, 'Mira - Longsword Attack Roll 25'), true);
  assert.equal(isResultOf(attack, 'Borin - Warhammer Attack Roll 25'), false);
  assert.equal(isResultOf({ ...attack, message: '&{template:default}' }, 'Eldritch Blast 25'), true);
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

test('Brutal Critical and Savage Attacks add weapon dice to a melee crit', () => {
  const actions = [{ name: 'Greataxe' }, { name: 'Longbow' }, { name: 'Javelin', tags: ['ranged'] }];
  const barbarian = (level, more = {}) => ({ class: 'Barbarian', level, actions, ...more });
  assert.equal(critExtraDice(barbarian(8), 'Greataxe Attack'), 0);
  assert.equal(critExtraDice(barbarian(9), 'Greataxe Attack'), 1);
  assert.equal(critExtraDice(barbarian(17), 'Greataxe Attack'), 3);
  assert.equal(critExtraDice(barbarian(9, { race: 'Half-Orc' }), 'Greataxe Attack'), 2);
  assert.equal(critExtraDice(barbarian(9), 'Longbow Attack'), 0);
  assert.equal(critExtraDice(barbarian(9), 'Javelin Attack'), 0);
  assert.equal(critExtraDice(barbarian(9, { features: [{ name: 'Brutal Strike' }] }), 'Greataxe Attack'), 0);
  // Multiclass: only when the sheet has the feature.
  assert.equal(critExtraDice({ class: 'Barbarian / Fighter', level: 10, actions }, 'Greataxe Attack'), 0);

  const pending = { timestamp: 0, extraDice: 1 };
  assert.equal(applyPendingCrit({ name: 'Greataxe Damage', formula: '1d12+4' }, pending, 1).formula, '2d12+4+1d12');
});

test('Improved Divine Smite and Radiant Strikes apply to melee weapons', () => {
  assert.equal(weaponDamageBonuses({ features: [{ name: 'Improved Divine Smite' }] })[0].formula, '1d8');
  assert.equal(weaponDamageBonuses({ features: [{ name: 'Divine Smite' }] }).length, 0);
  assert.equal(isMelee({ name: 'Warhammer' }), true);
  assert.equal(isMelee({ name: 'Hand Crossbow' }), false);
});

test('ability modifiers are offered for the right spells, once', () => {
  const cleric = { features: [{ name: 'Potent Spellcasting' }], abilityMods: { wisdomMod: 4 } };
  const flame = { name: 'Sacred Flame', level: 0 };
  assert.deepEqual(spellDamageBonuses(cleric, flame, ['2d8']), [{ name: 'Potent Spellcasting', formula: '4', checked: true }]);
  assert.deepEqual(spellDamageBonuses(cleric, flame, ['2d8 + 4']), [], 'already counted by DiceCloud');
  assert.equal(spellDamageBonuses(cleric, flame, ['2d8 + 4d6']).length, 1, 'other dice are not the modifier');
  assert.deepEqual(spellDamageBonuses(cleric, { name: 'Guiding Bolt', level: 1 }, ['4d6']), []);
  const sorcerer = { features: [{ name: 'Elemental Affinity' }], abilityMods: { charismaMod: 3 } };
  assert.equal(spellDamageBonuses(sorcerer, { name: 'Fireball', level: 3 }, ['8d6'])[0].checked, false);
});

test('the chat card shows what changed the roll on its own lines', () => {
  const fields = (card) => Object.fromEntries([...card.matchAll(/\{\{(\w[\w ]*)=(.*?)\}\}/g)].map((m) => [m[1], m[2]]));
  const attack = fields(rollCard({
    name: 'Ash rolls Longsword attack', characterName: 'Ash', formula: '2d20kh1+7',
    notes: ['[Advantage]', '[Bless: 1d4]'], conditions: ['Only in daylight'], onHit: '1d8 + 4 slashing', critMinimum: 19,
  }));
  assert.deepEqual(attack, {
    name: 'Ash rolls Longsword attack', Roll: '[[2d20kh1+7]]', Mode: 'Advantage', 'Crits on': '19-20',
    'On hit': '1d8 + 4 slashing', Effects: 'Bless: 1d4', Note: 'Only in daylight',
  });
  assert.deepEqual(fields(rollCard({ name: 'Ash rolls Stealth', formula: '1d20+2', notes: ['[Advantage and disadvantage cancel out]', '[Fails automatically]'] })),
    { name: 'Ash rolls Stealth', Roll: '[[1d20+2]]', Mode: 'Advantage and disadvantage cancel out', Result: 'Fails automatically' });
  assert.deepEqual(fields(rollCard({ name: 'Fire Bolt damage', characterName: 'Ash', formula: '2d10', damageType: 'fire' })),
    { name: 'Ash - Fire Bolt damage', Roll: '[[2d10]]', Type: 'fire' });
});

test('the status bar\'s choice still rolls two dice, and a card can\'t start rolls of its own', () => {
  assert.match(rollCard({ name: 'Dex save', formula: '1d20+3', disadvantage: true }), /\{\{Roll=\[\[2d20kl1\+3\]\]\}\} \{\{Mode=Disadvantage\}\}/);
  const sneaky = rollCard({ name: 'x}} {{y=[[1d100]]', formula: '1d4', conditions: ['[[9d9]] {{z=1}}'] });
  assert.equal((sneaky.match(/\[\[/g) || []).length, 1, 'only the roll itself');
  assert.equal((sneaky.match(/\{\{/g) || []).length, 3);
  assert.match(rollCard({ name: 'Death save', formula: '1d20', prerolledResult: 14 }), /\{\{Roll=14\}\}/);
});

test('initiative can go into Roll20\'s Turn Tracker, and nothing else does', () => {
  assert.match(rollCard({ name: 'Ash rolls Initiative', formula: '1d20+2', tracker: true }), /\{\{Roll=\[\[1d20\+2 &\{tracker\}\]\]\}\}/);
  assert.doesNotMatch(rollCard({ name: 'Ash rolls Initiative', formula: '1d20+2' }), /tracker/);
  assert.doesNotMatch(rollCard({ name: 'Ash rolls Stealth', formula: '1d20+2', tracker: true }), /tracker/);
});

test('a chat message is one line, so a description can\'t end the card or start a command', () => {
  assert.equal(oneLine('&{template:default} {{Description=First.\n\n!script do-thing\r\n/w gm hi}}'),
    '&{template:default} {{Description=First. !script do-thing /w gm hi}}');
  assert.equal(oneLine('/w gm one line'), '/w gm one line');
});
