/**
 * The IR (the standard sheet's data) from DiceCloud's own fields: spell
 * components, concentration and rituals, features, damage defences, and
 * arithmetic in formulas worked out without running code.
 *
 * Bundles core's TypeScript with esbuild, so it needs no build first.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'cc-ir-'));
const outfile = path.join(dir, 'ir.mjs');
buildSync({
  entryPoints: [path.join(here, '../../core/src/ir/index.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'silent',
});
const { normalize, resolveDamageFormula } = await import(pathToFileURL(outfile).href);
test.after(() => rmSync(dir, { recursive: true, force: true }));

const v = (value) => ({ value, total: value });
const character = () => normalize({
  creature: { _id: 'c1', name: 'Test' },
  variables: { strength: v(10), dexterity: v(14), proficiencyBonus: v(2), level: v(3) },
  properties: [
    { _id: 's1', type: 'spell', name: 'Shield of Faith', level: 1, verbal: true, somatic: true, material: 'a small parchment', concentration: true, castingTime: 'bonus' },
    { _id: 's2', type: 'spell', name: 'Detect Magic', level: 1, verbal: true, somatic: true, ritual: true },
    { _id: 's3', type: 'spell', name: 'Fire Bolt', level: 0, verbal: true, somatic: true, castWithoutSpellSlots: true },
    { _id: 'f1', type: 'feature', name: 'Darkvision', description: { text: 'See in the dark.' } },
    { _id: 'f2', type: 'feature', name: 'Old Feature', inactive: true },
    { _id: 'd1', type: 'damageMultiplier', damageTypes: ['fire', 'cold'], value: 0.5 },
    { _id: 'd2', type: 'damageMultiplier', damageTypes: ['poison'], value: 0 },
    { _id: 'd3', type: 'damageMultiplier', damageTypes: ['thunder'], value: 2 },
  ],
});

test('spells carry their real components, materials, concentration and rituals', () => {
  const spells = Object.fromEntries(character().actions.filter((a) => a.kind === 'spell').map((s) => [s.name, s.spell]));
  assert.deepEqual(spells['Shield of Faith'].components, { verbal: true, somatic: true, material: true });
  assert.equal(spells['Shield of Faith'].materials, 'a small parchment');
  assert.equal(spells['Shield of Faith'].concentration, true);
  assert.equal(spells['Detect Magic'].ritual, true);
  assert.equal(spells['Detect Magic'].components.material, false);
  assert.equal(spells['Fire Bolt'].castWithoutSpellSlots, true);
});

test('features and damage defences come through', () => {
  const ir = character();
  const features = Object.fromEntries((ir.features || []).map((f) => [f.name, f]));
  assert.equal(features.Darkvision.active, true);
  assert.match(features.Darkvision.description, /dark/);
  assert.equal(features['Old Feature']?.active ?? false, false);
  assert.deepEqual(ir.defenses, { resistances: ['fire', 'cold'], immunities: ['poison'], vulnerabilities: ['thunder'] });
});

test('formula arithmetic is worked out without running code', () => {
  assert.equal(resolveDamageFormula('(1+1)d6 + 7 % 4', 1), '2d6 + 3');
  assert.equal(resolveDamageFormula('(slotLevel + 1)d8', 2), '3d8');
  // Anything that isn't arithmetic stays as written, and is never run.
  globalThis.ran = false;
  assert.match(resolveDamageFormula('1d6 + (globalThis.ran = true)', 1), /globalThis/);
  assert.equal(globalThis.ran, false);
});

test('advantage, disadvantage, failing and conditions reach the standard sheet', () => {
  const ir = normalize({
    creature: { _id: 'c2', name: 'Test' },
    variables: { wisdom: { value: 14, total: 14, advantage: 1 } },
    properties: [
      { _id: 'w', type: 'attribute', attributeType: 'ability', variableName: 'wisdom', name: 'Wisdom', value: 14, total: 14, modifier: 2, advantage: 1 },
      { _id: 'p', type: 'skill', skillType: 'skill', variableName: 'perception', name: 'Perception', ability: 'wisdom', value: 2, advantage: 1, conditionalBenefits: [{ text: 'Not in darkness' }] },
      { _id: 's', type: 'skill', skillType: 'skill', variableName: 'stealth', name: 'Stealth', ability: 'dexterity', value: 0, advantage: -1, fail: 1 },
    ],
  });
  const skill = (name) => (ir.skills || []).find((s) => s.name === name);
  assert.equal(skill('Perception').advantage, 1);
  assert.deepEqual(skill('Perception').notes, ['Not in darkness']);
  assert.deepEqual([skill('Stealth').advantage, skill('Stealth').fail], [-1, true]);
  assert.equal(ir.byVar.wisdom.advantage, 1);
});

test('advantage aimed at an attack reaches the standard sheet', () => {
  const ir = normalize({
    creature: { _id: 'c3', name: 'Test' }, variables: {},
    properties: [
      { _id: 'a1', type: 'action', name: 'Mace', attackRoll: { value: 5, advantage: 1 } },
      { _id: 'a2', type: 'action', name: 'Net', attackRoll: { value: 2, advantage: 1, disadvantage: 1 } },
      { _id: 'a3', type: 'action', name: 'Bow', attackRoll: { value: 4, disadvantage: 2, fail: 1 } },
    ],
  });
  const attack = (name) => ir.actions.find((a) => a.name === name).attack;
  assert.deepEqual(attack('Mace'), { bonus: 5, advantage: 1 });
  assert.deepEqual(attack('Net'), { bonus: 2 });
  assert.deepEqual(attack('Bow'), { bonus: 4, advantage: -1, fail: true });
});

test('damage that names a roll gets its dice, also when upcast', () => {
  const under = { parent: { id: 'fb' }, ancestors: [{ id: 'fb' }] };
  const ir = normalize({
    creature: { _id: 'c1', name: 'Test' }, variables: {},
    properties: [
      { _id: 'list', type: 'spellList', name: 'Wizard Spells', dc: v(15), attackRollBonus: v(7) },
      { _id: 'fb', type: 'spell', name: 'Fireball', level: 3, ancestors: [{ id: 'list' }] },
      { _id: 'r', type: 'roll', name: 'Fireball Damage', variableName: 'fireballDamage', inactive: true, roll: { value: '(slotLevel + 5)d6' }, ...under },
      { _id: 's', type: 'savingThrow', stat: 'dexteritySave', dc: v(15), ...under },
      { _id: 'd', type: 'damage', amount: { value: '~target.fireballDamage' }, damageType: 'fire', ...under },
      { _id: 'other', type: 'damage', amount: { value: 'unknownThing' }, damageType: 'cold', ...under },
    ],
  });
  const [fire, cold] = ir.actions[0].damage;
  assert.equal(fire.formula, '8d6');
  assert.equal(resolveDamageFormula(fire.scaling, 5), '10d6');
  assert.equal(cold.formula, 'unknownThing');
  assert.deepEqual(ir.actions[0].save, { dc: 15, ability: 'dexterity' });
  assert.deepEqual(ir.spellLists, [{ id: 'list', name: 'Wizard Spells', dc: 15, attack: 7, spells: 1 }]);
  assert.ok(ir.version >= 2);
});

test('lists, critical hits and brackets in damage formulas', () => {
  assert.equal(resolveDamageFormula('[2, 3, 4][slotLevel]d8', 2), '3d8');
  assert.equal(resolveDamageFormula('(2 * (~criticalHit + 1))d8', 1), '2d8');
  assert.equal(resolveDamageFormula('1d4 - (2d6 + 3)', 1), '1d4 + -2d6 - 3');
});
