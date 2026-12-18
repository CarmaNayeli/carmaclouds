import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from './load.js';

const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');

// The module ships as plain .js for Foundry, so load its source as a module here.
const source = await readFile(new URL('../foundry-module/scripts/dicecloud-importer.js', import.meta.url), 'utf8');
const { DiceCloudImporter } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const computed = (value) => ({ calculation: String(value), value });
const child = (type, parent, more) => ({ _id: `${parent}-${type}-${more.name || ''}`, type, ancestors: [{ id: parent }], ...more });
const raw = () => ({
  creature: { _id: 'abc', name: 'Mira', picture: 'https://example.com/mira.png' },
  variables: {
    strength: { total: 8 }, dexterity: { total: 16 }, constitution: { total: 14 },
    intelligence: { total: 6 }, wisdom: { total: 10 }, charisma: { total: 18 },
    charismaSave: { total: 7 }, strengthSave: { total: -1 },
    stealth: { total: 9 }, perception: { total: 3 }, arcana: { total: -2 },
    proficiencyBonus: { total: 3 }, armorClass: { total: 17 }, initiative: { total: 5 },
    hitPoints: { total: 38, value: 20 }, speed: { total: 30 }, flySpeed: { value: 60 }, level: { value: 5 },
  },
  properties: [
    { _id: 'slot1', type: 'attribute', attributeType: 'spellSlot', name: '1st', variableName: 'slotLevel1', total: 4, value: 1 },
    { _id: 'res', type: 'attribute', attributeType: 'resource', name: 'Sorcery Points', total: 5, value: 2, reset: 'longRest' },
    { _id: 'fire', type: 'spell', name: 'Fire Bolt', level: 1, school: 'evocation', range: '120 feet', castingTime: 'action', components: 'V, S, M (a bit of ash)' },
    child('damage', 'fire', { amount: computed('2d10+4'), damageType: 'fire' }),
    { _id: 'rapier', type: 'action', name: 'Rapier', actionType: 'attack', attackRoll: computed(6), uses: computed(3), usesUsed: 1, reset: 'shortRest', tags: [] },
    child('damage', 'rapier', { amount: computed('1d8+3'), damageType: 'piercing' }),
    { _id: 'rope', type: 'item', name: 'Rope', quantity: 2, weight: 10 },
  ],
});
const row = () => ({ character_name: 'Mira', dicecloud_character_id: 'abc', id: 'row', foundcloud_parsed_data: parseForFoundCloud(raw(), 'abc') });

/** Just enough of Foundry for the importer. */
function fakeFoundry() {
  let nextId = 1;
  const newItem = (data) => {
    const item = {
      ...data, id: String(nextId++), updates: [],
      async update(changes) { item.updates.push(changes); },
    };
    return item;
  };
  const actors = [];
  globalThis.game = { actors, settings: { get: () => true } };
  globalThis.Actor = {
    async create(data) {
      const flags = {};
      const actor = {
        ...data, items: [], updates: [],
        getFlag: (scope, key) => flags[`${scope}.${key}`],
        async setFlag(scope, key, value) { flags[`${scope}.${key}`] = value; },
        async update(changes) { actor.updates.push(changes); },
        async createEmbeddedDocuments(_, list) { actor.items.push(...list.map(newItem)); },
        async deleteEmbeddedDocuments(_, ids) { actor.items = actor.items.filter((item) => !ids.includes(item.id)); },
      };
      actors.push(actor);
      return actor;
    },
  };
  return actors;
}
console.log = () => {};

test('FoundCloud: DiceCloud stats become a Foundry character', () => {
  const { name, system } = new DiceCloudImporter().mapSupabaseToFoundryActor(row());
  assert.equal(name, 'Mira');
  assert.equal(system.abilities.cha.value, 18);
  assert.equal(system.abilities.cha.proficient, 1);
  assert.equal(system.abilities.str.proficient, 0);
  assert.equal(system.abilities.int.proficient, 0, 'a save DiceCloud does not list is not a proficiency');
  assert.deepEqual([system.attributes.hp.value, system.attributes.hp.max], [20, 38]);
  assert.deepEqual([system.attributes.ac.flat, system.attributes.ac.calc], [17, 'flat']);
  assert.equal(system.attributes.init.bonus, 2, 'Foundry adds Dexterity (+3) itself');
  assert.equal(system.attributes.movement.fly, 60);
  assert.deepEqual([system.skills.ste.value, system.skills.prc.value, system.skills.arc.value, system.skills.inv.value], [2, 1, 0, 0]);
  assert.deepEqual(system.spells.spell1, { value: 1, max: 4, override: 4 });
  assert.equal(system.spells.spell2.override, null);
  assert.deepEqual([system.resources.primary.value, system.resources.primary.label, system.resources.primary.lr], [2, 'Sorcery Points', true]);
});

test('FoundCloud: spells and attacks keep their damage, components and uses', () => {
  const importer = new DiceCloudImporter();
  const { spells, actions } = row().foundcloud_parsed_data;
  const spell = importer.mapToFoundryItem(spells[0], 'spell').system;
  assert.deepEqual(spell.damage.parts.map(([f, t]) => [f.replace(/\s/g, ''), t]), [['2d10+4', 'fire']]);
  assert.deepEqual([spell.components.vocal, spell.components.somatic, spell.components.material], [true, true, true]);
  assert.equal(spell.materials.value, 'a bit of ash');
  assert.deepEqual([spell.range.value, spell.range.units, spell.school], [120, 'ft', 'evo']);

  const rapier = importer.mapToFoundryItem(actions.find((a) => a.name === 'Rapier'), 'feat').system;
  assert.equal(rapier.damage.parts.length, 1);
  assert.match(rapier.damage.parts[0][0], /^1d8\s*\+\s*3/);
  assert.equal(rapier.damage.parts[0][1], 'piercing');
  assert.equal(rapier.attackBonus, 6);
  assert.deepEqual([rapier.uses.value, rapier.uses.max, rapier.uses.per], [2, '3', 'sr']);
  assert.deepEqual([importer.parseAttackBonus('1d20-1'), importer.parseAttackBonus('1d20+7'), importer.parseAttackBonus('')], [-1, 7, 0]);
});

test('FoundCloud: importing twice updates the same character without duplicates', async () => {
  const actors = fakeFoundry();
  const importer = new DiceCloudImporter({ getCharacter: async () => row() });
  const actor = await importer.importCharacter('abc');
  const names = () => actor.items.map((item) => `${item.type}:${item.name}`).sort();
  const first = names();
  assert.ok(first.includes('spell:Fire Bolt') && first.includes('feat:Rapier') && first.includes('equipment:Rope'));

  // As an older version left it: no damage.
  const bolt = actor.items.find((item) => item.name === 'Fire Bolt');
  bolt.system.damage.parts = [];
  await importer.importCharacter('abc');
  assert.equal(actors.length, 1);
  assert.equal(actor.updates.length, 1);
  assert.deepEqual(names(), first);
  assert.deepEqual(bolt.updates[0]['system.damage.parts'].map(([f, t]) => [f.replace(/\s/g, ''), t]), [['2d10+4', 'fire']]);
  const rapier = actor.items.find((item) => item.name === 'Rapier');
  assert.equal('system.damage.parts' in rapier.updates[0], false);
});

test('FoundCloud: a character that is not there is an error', async () => {
  fakeFoundry();
  console.error = () => {};
  await assert.rejects(new DiceCloudImporter({ getCharacter: async () => null }).importCharacter('zzz'), /not found/i);
});
