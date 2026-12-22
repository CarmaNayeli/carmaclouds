import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';
import { fakeFoundry, models } from './fake-foundry.js';
import { computed, raw } from './foundry-fixture.js';

globalThis.window = globalThis; // the rules of play are plain browser scripts
const core = await load('src/foundry-cc-core-entry.js');
const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');
const { DiceCloudImporter } = await load('foundry-module/scripts/dicecloud-importer.js');
const items = await load('foundry-module/scripts/foundry-items.js');
const { itemFacts } = await load('foundry-module/scripts/item-facts.js');

const row = (change = () => {}) => {
  const data = raw();
  change(data, (id) => data.properties.find((p) => p._id === id));
  return { character_name: 'Mira', dicecloud_character_id: 'abc', id: 'row', foundcloud_parsed_data: parseForFoundCloud(data, 'abc') };
};
const importer = (current) => new DiceCloudImporter({ getCharacter: async () => current.row }, async () => core);
console.log = () => {};
/** The actor item a feat uses up when Foundry rolls it, in either way the system stores it. */
const ammoTarget = (item) => {
  const acts = item?.system.activities;
  if (acts) return (acts instanceof Map ? [...acts.values()] : Object.values(acts)).flatMap((a) => a.consumption?.targets || []).find((t) => t.type === 'material')?.target;
  return item?.system.consume?.type === 'material' ? item.system.consume.target : undefined;
};

test('FoundCloud: DiceCloud stats become a Foundry character', async () => {
  fakeFoundry();
  const maker = importer({});
  const ir = await maker.readIR(row());
  const { name, system } = maker.mapSupabaseToFoundryActor(row(), ir);
  assert.equal(name, 'Mira');
  assert.deepEqual([system.abilities.cha.value, system.abilities.cha.proficient, system.abilities.cha.bonuses.save], [18, 1, '1']);
  assert.equal(system.abilities.str.proficient, 0);
  assert.equal(system.abilities.int.proficient, 0, 'a save DiceCloud does not list is not a proficiency');
  assert.deepEqual([system.attributes.hp.value, system.attributes.hp.max], [20, 38]);
  assert.deepEqual([system.attributes.ac.flat, system.attributes.ac.calc], [17, 'flat']);
  assert.equal(system.attributes.init.bonus, 2, 'Foundry adds Dexterity (+3) itself');
  assert.equal(system.attributes.spellcasting, 'cha');
  assert.equal(system.attributes.movement.fly, 60);
  assert.deepEqual([system.skills.ste.value, system.skills.ste.bonuses.check, system.skills.prc.value, system.skills.arc.value, system.skills.inv.value], [2, '', 0.5, 0, 0]);
  assert.deepEqual(system.spells.spell1, { value: 1, max: 4, override: 4 });
  assert.equal(system.spells.spell2.override, 0, 'no level 2 slots, whatever Foundry makes of the classes');
  assert.deepEqual([system.resources.primary.value, system.resources.primary.label, system.resources.primary.lr], [2, 'Sorcery Points', true]);
  assert.deepEqual(system.traits.languages, { value: ['common'], custom: 'Modron' });
  assert.deepEqual([system.traits.armorProf.value, system.traits.weaponProf.custom], [['lgt'], 'Rapiers']);
  assert.deepEqual(system.tools, { thief: { value: 1, ability: 'dex' } });
  assert.equal(system.details.biography.value, '<p>A <strong>bold</strong> &lt;bard&gt;</p>');
  assert.equal(system.currency.gp, 12);
});

test('FoundCloud: each class has its own levels and hit dice', async () => {
  fakeFoundry();
  const maker = importer({});
  assert.deepEqual(maker.classesOf(row(), await maker.readIR(row())), [{ name: 'Sorcerer', level: 3, die: 6 }, { name: 'Paladin', level: 2, die: 10 }]);
  assert.deepEqual(maker.classesOf({ class: 'Fighter / Wizard', level: 5 }, null), [{ name: 'Fighter', level: 3, die: 10 }, { name: 'Wizard', level: 2, die: 6 }]);
});

test('FoundCloud: spells and attacks keep their damage, saves, components and uses in every version of the system', async () => {
  const ir = await importer({}).readIR(row());
  const spell = ir.actions.find((a) => a.name === 'Fire Bolt');
  const rapier = ir.actions.find((a) => a.name === 'Rapier');
  const rope = ir.inventory.find((i) => i.name === 'Rope');
  const has = (version) => items.systemFeatures(models(version));

  const old = items.spellItem(spell, has(2)).system;
  assert.deepEqual(old.damage.parts.map(([f, t]) => [f.replace(/\s/g, ''), t]), [['2d10+4', 'fire']]);
  assert.deepEqual(old.components, { vocal: true, somatic: true, material: true, ritual: false, concentration: true });
  assert.deepEqual([old.range.value, old.range.units, old.school, old.save.ability, old.save.dc, old.materials.value], [120, 'ft', 'evo', 'dex', 15, 'a bit of ash']);

  const three = items.actionItem(rapier, has(3)).system;
  assert.deepEqual([three.actionType, three.attack, three.uses.value, three.uses.max, three.uses.per], ['mwak', { bonus: '6', flat: true }, 2, '3', 'sr']);
  assert.equal(three.damage.parts[0][1], 'piercing');

  const four = items.spellItem(spell, has(4)).system;
  assert.deepEqual(four.properties, ['vocal', 'somatic', 'material', 'concentration']);
  assert.deepEqual(four.duration, { value: '1', units: 'minute' });
  const [save] = Object.values(four.activities);
  assert.deepEqual([save.type, save.save, save.damage.parts[0].types, save.consumption.spellSlot], ['save', { ability: ['dex'], dc: { calculation: '', formula: '15' } }, ['fire'], true]);
  assert.equal(save._id.length, 16);
  assert.ok(four.preparation && !('method' in four));

  const five = items.spellItem(spell, has(5)).system;
  assert.deepEqual([five.method, five.prepared, 'preparation' in five], ['spell', 2, false]);

  const stab = items.actionItem(rapier, has(4)).system;
  const [attack] = Object.values(stab.activities);
  assert.deepEqual([attack.type, attack.attack.bonus, attack.attack.flat, attack.consumption.targets], ['attack', '6', true, [{ type: 'itemUses', target: '', value: '1' }]]);
  assert.deepEqual(stab.uses, { max: '3', spent: 1, recovery: [{ period: 'sr', type: 'recoverAll' }] });

  assert.equal(items.inventoryItem(rope, has(2)).system.weight, 10);
  assert.deepEqual(items.inventoryItem(rope, has(4)).system.weight, { value: 10, units: 'lb' });
});

test('FoundCloud: DiceCloud\'s words for time, range and area', () => {
  assert.deepEqual(['1 action', 'bonus', '1 reaction, when hit', '10 minutes', 'free', undefined].map(items.activationOf), [['action', 1], ['bonus', 1], ['reaction', 1], ['minute', 10], ['special', 1], null]);
  assert.deepEqual(['Touch', 'Self (15-foot cone)', '60 ft.', '80/320 ft', '1 mile', 'Sight'].map((r) => Object.values(items.rangeOf(r)).filter((v) => v !== null)),
    [['touch'], ['self'], [60, 'ft'], [80, 320, 'ft'], [1, 'mi'], ['spec']]);
  assert.deepEqual([items.areaOf('Self (15-foot cone)'), items.areaOf('Self (10-foot radius)'), items.areaOf('60 feet')], [{ size: 15, type: 'cone' }, { size: 10, type: 'radius' }, null]);
  assert.deepEqual(['Instantaneous', 'Concentration, up to 10 minutes', 'Until dispelled', '8 hours'].map((d) => Object.values(items.durationOf(d))), [[null, 'inst'], [10, 'minute'], [null, 'disp'], [8, 'hour']]);
  assert.equal(items.toHtml('# Title\n\n- one\n- *two*\n\n<script>'), '<h3>Title</h3><ul><li>one</li><li><em>two</em></li></ul><p>&lt;script&gt;</p>');
});

for (const version of [2, 3, 4, 5]) {
  test(`FoundCloud: importing again keeps what was played, version ${version} of the system`, async () => {
    const { actors, settings } = fakeFoundry({ version });
    const current = { row: row() };
    const maker = importer(current);
    const actor = await maker.importCharacter('abc');
    const names = () => actor.items.map((item) => `${item.type}:${item.name}`).sort();
    const all = ['class:Paladin', 'class:Sorcerer', 'consumable:Arrows', 'consumable:Potion of Healing', 'equipment:Rope', 'feat:Dragon Wings', 'feat:Rapier', 'feat:Shortbow', 'feat:Sling', 'spell:Aid', 'spell:Bane', 'spell:Bless', 'spell:Divine Smite', 'spell:Fire Bolt'];
    assert.deepEqual(names(), all);
    const item = (name) => actor.items.find((i) => i.name === name);
    // Foundry's own attack uses up the arrows picked in DiceCloud, made in the same import.
    assert.equal(ammoTarget(item('Shortbow')), item('Arrows').id);
    assert.equal(ammoTarget(item('Sling')), undefined);
    const usesLeft = () => item('Rapier').system.uses.value;
    const dice = () => ['Sorcerer', 'Paladin'].map((name) => item(name).system.hd?.spent ?? item(name).system.hitDiceUsed ?? 0);
    assert.deepEqual([usesLeft(), dice()], [2, [1, 0]]);
    assert.equal(actor.flags.core.sheetClass, 'foundcloud.FoundCloudSheetSimple');
    assert.deepEqual([itemFacts(item('Rapier')).attackBonus, itemFacts(item('Fire Bolt')).concentration, itemFacts(item('Rope')).weight], ['+6', true, 10]);

    // Played in Foundry: hurt, a slot spent, things used, bought and renamed.
    await actor.update({
      'system.attributes.hp.value': 7, 'system.spells.spell1.value': 0, 'system.currency.gp': 3, 'system.details.biography.value': '<p>Mine</p>', img: 'worlds/mira.webp',
    });
    const uses = version >= 4 ? { 'system.uses.spent': 3 } : { 'system.uses.value': 0 };
    await actor.updateEmbeddedDocuments('Item', [{ _id: item('Rapier').id, ...uses }, { _id: item('Rope').id, 'system.equipped': true, 'system.quantity': 1 }]);
    await actor.createEmbeddedDocuments('Item', [{ name: 'Found Sword', type: 'weapon', system: {} }]);

    await maker.importCharacter('abc');
    assert.equal(actors.length, 1);
    assert.deepEqual(names(), [...all, 'weapon:Found Sword'].sort());
    const played = () => [actor.system.attributes.hp.value, actor.system.spells.spell1.value, actor.system.currency.gp, actor.img, actor.system.details.biography.value, usesLeft(), item('Rope').system.equipped, item('Rope').system.quantity];
    assert.deepEqual(played(), [7, 0, 3, 'worlds/mira.webp', '<p>Mine</p>', 0, true, 1]);

    // DiceCloud changed: more HP, the potions gone, another rope, a stronger rapier.
    current.row = row((data, find) => {
      data.variables.hitPoints = { total: 45, value: 45 };
      data.properties = data.properties.filter((p) => p._id !== 'potion');
      find('rope').quantity = 4;
      find('rapier').attackRoll = computed(7);
    });
    await maker.importCharacter('abc');
    assert.ok(!item('Potion of Healing') && item('Found Sword'));
    assert.deepEqual(played(), [45, 0, 3, 'worlds/mira.webp', '<p>Mine</p>', 0, true, 4]);
    assert.equal(itemFacts(item('Rapier')).attackBonus, '+7');

    settings.overrideExisting = true;
    await maker.importCharacter('abc');
    assert.deepEqual(played(), [45, 1, 12, 'https://example.com/mira.png', '<p>A <strong>bold</strong> &lt;bard&gt;</p>', 2, false, 4]);
  });
}

test('FoundCloud: a character from an older import gets its items matched by name', async () => {
  fakeFoundry({ version: 3 });
  const maker = importer({ row: row() });
  const actor = await maker.importCharacter('abc');
  for (const item of actor.items) item.flags = {};
  for (const key of ['ir', 'dc', 'pools']) delete actor.flags.foundcloud[key];
  actor.items.find((i) => i.name === 'Fire Bolt').system.damage.parts = [];
  const before = actor.items.map((i) => i.id);
  await maker.importCharacter('abc');
  assert.deepEqual(actor.items.map((i) => i.id), before);
  assert.equal(actor.items.find((i) => i.name === 'Fire Bolt').system.damage.parts.length, 1);
});

test('FoundCloud: what is chosen in the import window counts instead of the settings', async () => {
  fakeFoundry();
  const actor = await importer({ row: row() }).importCharacter('abc', { spells: false, items: false });
  assert.deepEqual(actor.items.map((i) => i.type).sort(), ['class', 'class', 'feat', 'feat', 'feat', 'feat']);
  // No arrows on the actor: the shortbow uses up nothing.
  assert.equal(ammoTarget(actor.items.find((i) => i.name === 'Shortbow')), undefined);
});

test('FoundCloud: the table\'s house rules come along, and can switch ammunition off', async () => {
  for (const version of [3, 5]) {
    fakeFoundry({ version });
    const actor = await importer({ row: { ...row(), owlcloud_parsed_data: { houseRules: { ammo: false } } } }).importCharacter('abc');
    assert.equal(ammoTarget(actor.items.find((i) => i.name === 'Shortbow')), undefined);
    assert.deepEqual(core.sheetOf(actor, JSON.parse(actor.getFlag('foundcloud', 'ir'))).houseRules, { ammo: false });
  }
  fakeFoundry({ version: 5 });
  const actor = await importer({ row: row() }).importCharacter('abc');
  assert.equal(core.sheetOf(actor, JSON.parse(actor.getFlag('foundcloud', 'ir'))).houseRules, undefined);
});

test('FoundCloud: the actor and the shared sheet say the same, and what Foundry has no place for is kept', async () => {
  fakeFoundry();
  const actor = await importer({ row: row() }).importCharacter('abc');
  const ir = JSON.parse(actor.getFlag('foundcloud', 'ir'));
  const sheet = core.sheetOf(actor, ir);
  assert.deepEqual([sheet.hitPoints, sheet.hitDice, sheet.spellSlots.level1SpellSlots, sheet.armorClass, sheet.initiative], [{ current: 20, max: 38 }, { current: 4, max: 5 }, 1, 17, 5]);

  const { adjustPool, currentOf } = window.CarmaCloudsCore;
  const pool = (id) => ir.attributes.find((a) => a.id === id);
  for (const [id, change] of [['loh', -4], ['res', -1], ['d10', -2], ['slot1', 2]]) adjustPool(sheet, ir, id, change);
  const { actor: update, items: changed } = core.updatesFor(actor, sheet, ir);
  await actor.update(update);
  await actor.updateEmbeddedDocuments('Item', changed);
  const again = core.sheetOf(actor, ir);
  assert.deepEqual(['loh', 'res', 'd6', 'd10', 'slot1'].map((id) => currentOf(again, ir, pool(id))), [6, 1, 2, 0, 3]);
  assert.deepEqual(actor.items.filter((i) => i.type === 'class').map((i) => i.system.hd.spent), [1, 2]);

  const play = core.actorPlay(actor, ir);
  assert.deepEqual(play.pools.find(([id]) => id === 'loh'), ['loh', 'Lay on Hands', 6, 10]);
  play.pools = play.pools.map((p) => (p[0] === 'loh' ? ['loh', 'Lay on Hands', 9, 10] : p));
  const theirs = core.actorUpdates(actor, ir, play);
  await actor.update(theirs.actor);
  assert.equal(currentOf(core.sheetOf(actor, ir), ir, pool('loh')), 9);
});

test('FoundCloud: a character that is not there is an error', async () => {
  fakeFoundry();
  await assert.rejects(new DiceCloudImporter({ getCharacter: async () => null }).importCharacter('zzz'), /not found/i);
});

test('what real Foundry refuses is made acceptable: pictures, speeds, formulas', async () => {
  const { pictureFor } = await load('foundry-module/scripts/dicecloud-importer.js');
  assert.equal(pictureFor('https://i.example/a.png?x=1'), 'https://i.example/a.png?x=1');
  assert.equal(pictureFor('https://i.example/view?id=5#top'), 'https://i.example/view?id=5#portrait.png');
  for (const none of ['', undefined, 'file:///C:/me.png', 'blob:x']) assert.equal(pictureFor(none), 'icons/svg/mystery-man.svg');

  const { actionItem } = await load('foundry-module/scripts/foundry-items.js');
  const heal = (formula) => Object.values(actionItem({ id: 'a', name: 'A', kind: 'action', actionType: 'action', consumes: [], tags: [], damage: [{ formula, type: 'healing' }] }, { activities: true }).system.activities)[0].type;
  for (const good of ['2d4 + 2', 'floor(1d6 / 2)', '(2)d8kh1 + max(1, 3)', 'd6']) assert.equal(heal(good), 'heal', good);
  for (const bad of ['1d6 + 4 + Creature max Hit Dice', '1 + d(monkDamageDie)', '2d4 + @x']) assert.equal(heal(bad), 'utility', bad);
});

for (const [version, now] of [[4, (i) => i.system.preparation.prepared], [5, (i) => !!i.system.prepared]]) {
  test(`FoundCloud: preparing spells in dnd5e ${version}, on the items and for the other sheets`, async () => {
    fakeFoundry({ version });
    const current = { row: row() };
    const actor = await importer(current).importCharacter('abc');
    const base = JSON.parse(actor.getFlag('foundcloud', 'ir'));
    const names = () => core.preparedIR(actor, base).actions.filter((a) => a.spell?.prepared === true).map((a) => a.name);
    const item = (name) => actor.items.find((i) => i.name === name);
    const put = async ({ actor: update, items: list }) => {
      await actor.update(update);
      await actor.updateEmbeddedDocuments('Item', list);
    };
    assert.deepEqual(names(), ['Bless']);
    assert.equal(core.preparedIR(actor, base), base, 'as DiceCloud has it');

    await put(core.prepareUpdates(actor, [['bane', true], ['aid', true]]));
    assert.deepEqual([now(item('Bane')), now(item('Aid')), names()], [true, true, ['Bless', 'Bane', 'Aid']]);
    assert.equal(core.preparedIR(actor, base).spellLists.find((l) => l.name === 'Paladin Spells').prepared, 3, 'more than allowed');
    assert.equal(core.preparedIR(actor, base), core.preparedIR(actor, base));
    assert.deepEqual(core.actorPlay(actor, base).choices, [['prepare', 'bane', true, 'Bane'], ['prepare', 'aid', true, 'Aid']]);

    // Importing again keeps it, and another sheet's choices come over by Sync. Its switches aren't for here.
    await importer(current).importCharacter('abc');
    assert.deepEqual(names(), ['Bless', 'Bane', 'Aid']);
    const { choices: prepared, ...play } = core.actorPlay(actor, base);
    await put(core.actorUpdates(actor, base, { ...play, choices: [['prepare', 'bless', false, 'Bless'], ['switch', 'x', true, 'X'], ['prepare', 'elsewhere', true, 'Y']] }));
    assert.deepEqual([prepared.length, names()], [2, []]);
    // An older sheet says nothing about spells: they stay.
    await put(core.actorUpdates(actor, base, play));
    assert.deepEqual(names(), []);

    // A spell that isn't an item is kept with the actor.
    actor.items = actor.items.filter((i) => i.name !== 'Bane');
    await put(core.prepareUpdates(actor, [['bane', true]]));
    assert.deepEqual(names(), ['Bane']);
  });
}

test('FoundCloud: a switch flipped in Foundry works the character out again, and stays over a new import', async () => {
  fakeFoundry({ version: 5 });
  const current = { row: row() };
  const maker = importer(current);
  const actor = await maker.importCharacter('abc');
  const switchOf = () => JSON.parse(actor.getFlag('foundcloud', 'ir')).conditions.find((c) => c.id === 'bark');
  assert.deepEqual([switchOf().isSwitch, switchOf().active, actor.system.attributes.ac.flat], [true, false, 17]);
  await actor.update({ 'system.attributes.hp.value': 11 });

  const flip = async (on) => {
    const mine = new Map(core.switchesOf(actor));
    mine.set('bark', on);
    await actor.setFlag('foundcloud', 'switches', JSON.stringify([...mine]));
    await maker.updateActor(actor, current.row, { keep: true });
  };
  await flip(true);
  assert.deepEqual([switchOf().active, actor.system.attributes.ac.flat, actor.system.attributes.hp.value], [true, 19, 11], 'what was played stays');
  assert.deepEqual(core.actorPlay(actor, JSON.parse(actor.getFlag('foundcloud', 'ir'))).choices.filter(([op]) => op === 'switch'), [['switch', 'bark', true, 'Barkskin']]);

  // Synced from DiceCloud again: still on. Back as DiceCloud has it: nothing kept.
  await maker.importCharacter('abc');
  assert.deepEqual([switchOf().active, actor.system.attributes.ac.flat], [true, 19]);
  await flip(false);
  assert.deepEqual([switchOf().active, actor.system.attributes.ac.flat, core.switchesOf(actor)], [false, 17, []]);
});
