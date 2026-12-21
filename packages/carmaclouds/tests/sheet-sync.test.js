/** The Sync button: the same HP, slots, resources, uses and switches on every sheet. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.js';

const core = await load('tests/core-entry.js', 'src/common/sheet-sync.js', 'src/common/foundry-sheet.js', 'src/common/sheet-edits.js', 'src/common/sheet-ops.js');
const {
  normalize, applyEdits, applyOp, emptyEdits, currentOf, choiceChanges, choicesOf, differences, foundryPlay, foundryUpdates, overlay,
  owlbearUses, playOf, roll20Uses, sheetsIn, waitingSync, writePlay,
} = core;
const { PlaySync } = await load('foundry-module/scripts/play-sync.js');

const attribute = (id, name, variableName, attributeType, total, more = {}) => ({ _id: id, type: 'attribute', name, variableName, attributeType, total, value: total, ancestors: [], ...more });
const raw = {
  creature: { _id: 'c', name: 'Vex' }, variables: {},
  properties: [
    attribute('s1', '1st', 'slotLevel1', 'spellSlot', 4, { spellSlotLevel: { value: 1 } }),
    attribute('fey', 'Fey Touched', undefined, 'spellSlot', 1, { spellSlotLevel: { value: 1 } }),
    attribute('pact', 'Pact', 'pactSlot', 'spellSlot', 2, { spellSlotLevel: { value: 3 } }),
    attribute('ki', 'Ki', 'ki', 'resource', 5),
    attribute('d8', 'd8 Hit Dice', 'd8HitDice', 'hitDice', 3, { hitDiceSize: 'd8' }),
    attribute('d10', 'd10 Hit Dice', 'd10HitDice', 'hitDice', 2, { hitDiceSize: 'd10' }),
    { _id: 'wind', type: 'action', name: 'Second Wind', uses: { value: 2 }, ancestors: [] },
    { _id: 'misty', type: 'spell', name: 'Misty Step', level: 2, uses: { value: 1 }, ancestors: [] },
    { _id: 'bark', type: 'toggle', name: 'Barkskin', showUI: true, disabled: true, ancestors: [] },
  ],
};
const ir = normalize(raw);
const common = () => ({
  hitPoints: { current: 38, max: 38 }, hitDice: { current: 5, max: 5 },
  spellSlots: { level1SpellSlots: 4, level1SpellSlotsMax: 4, pactMagicSlots: 2, pactMagicSlotsMax: 2 },
  resources: [{ name: 'Ki', variableName: 'ki', current: 5, max: 5 }],
});
const roll20 = () => ({ ...common(), actions: [{ id: 'wind', name: 'Second Wind', uses: 2, usesUsed: 0 }], spells: [{ id: 'misty', name: 'Misty Step', uses: 1, usesUsed: 0 }] });
const owlbear = () => ({ ...common(), actions: [{ name: 'Second Wind', uses: { value: 2, max: 2 } }], features: [] });
const r20Play = (s, choices = []) => playOf(s, ir, roll20Uses(s), { choices });
const owlPlay = (s, choices = []) => playOf(s, ir, owlbearUses(s), { choices });
const labels = (rows) => rows.map((r) => [r.label, ...r.values]);

function actor() {
  const a = {
    id: 'A', name: 'Vex', type: 'character', isOwner: true, flags: { diceCloudId: 'vex' }, log: [],
    system: {
      attributes: { hp: { value: 38, max: 38, temp: null }, death: { success: 0, failure: 0 } },
      spells: { spell1: { value: 4, max: 4 }, spell2: { value: 0, max: 0 }, pact: { value: 2, max: 2 } },
      resources: { primary: { value: 5, max: 5, label: 'Ki' }, secondary: { value: 0, max: 0, label: '' } },
    },
    items: [
      { id: 'c1', type: 'class', name: 'Monk', system: { levels: 3, hitDiceUsed: 0 } },
      { id: 'c2', type: 'class', name: 'Warlock', system: { levels: 2, hitDiceUsed: 0 } },
      { id: 'f1', type: 'feat', name: 'Second Wind', system: { uses: { value: 2, max: '2' } } },
    ],
    getFlag: (_, key) => a.flags[key],
    async setFlag(_, key, value) { a.flags[key] = value; },
    async update(changes) { a.log.push(changes); for (const [p, v] of Object.entries(changes)) put(a, p, v); },
    async updateEmbeddedDocuments(_, list) {
      for (const { _id, ...changes } of list) for (const [p, v] of Object.entries(changes)) put(a.items.find((i) => i.id === _id), p, v);
    },
  };
  return a;
}
function put(to, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], to)[last] = value;
}

/** A fight: everything spent somewhere. */
function hurt(s, uses) {
  s.hitPoints.current = 12; s.temporaryHP = 6; s.deathSaves = { successes: 1, failures: 0 };
  s.spellSlots.level1SpellSlots = 1; s.spellSlots.pactMagicSlots = 0; s.resources[0].current = 2;
  core.adjustPool(s, ir, 'fey', -1);
  core.adjustPool(s, ir, 'd8', -2);
  uses.set({ id: 'wind', name: 'Second Wind', kind: 'action' }, 1);
  return s;
}

test('fresh sheets are the same everywhere', () => {
  const sheets = [r20Play(roll20()), owlPlay(owlbear()), foundryPlay(actor())].map((play) => ({ play }));
  assert.deepEqual(differences(sheets), []);
});

test('what one sheet spent shows as differences, and the others take it', () => {
  const mine = roll20();
  hurt(mine, roll20Uses(mine));
  mine.spells[0].usesUsed = 1;
  const from = r20Play(mine);
  const owl = owlbear();
  const them = actor();
  assert.deepEqual(labels(differences([from, owlPlay(owl), foundryPlay(them)].map((play) => ({ play })))), [
    ['Hit points', '12/38', '38/38', '38/38'],
    ['Temporary HP', '6', '0', '0'],
    ['Death saves', '1 passed, 0 failed', '0 passed, 0 failed', '0 passed, 0 failed'],
    ['Hit dice', '3/5', '5/5', '5/5'],
    ['Level 1 slots', '1/4', '4/4', '4/4'],
    ['Fey Touched', '0/1', '1/1', null],
    ['Pact Magic slots', '0/2', '2/2', '2/2'],
    ['Ki', '2/5', '5/5', '5/5'],
    ['Second Wind uses', '1/2', '2/2', '2/2'],
    ['Misty Step uses', '0/1', '1/1', null],
  ]);

  writePlay(owl, ir, owlbearUses(owl), from);
  assert.deepEqual(differences([{ play: from }, { play: owlPlay(owl) }]), []);
  assert.deepEqual([owl.hitPoints.current, owl.hitDice.current, owl.actions[0].uses.value], [12, 3, 1]);
  assert.equal(currentOf(owl, ir, ir.attributes.find((a) => a.id === 'd8')), 1);
  // And back the other way.
  const again = roll20();
  writePlay(again, ir, roll20Uses(again), owlPlay(owl));
  assert.deepEqual(differences([{ play: from }, { play: r20Play(again) }]), []);

  const { actor: update, items } = foundryUpdates(them, from);
  assert.deepEqual([update['system.attributes.hp.value'], update['system.spells.spell1.value'], update['system.spells.pact.value'], update['system.resources.primary.value']], [12, 1, 0, 2]);
  assert.ok(!('system.spells.spell2.value' in update));
  assert.deepEqual(items, [{ _id: 'c1', 'system.hitDiceUsed': 2 }, { _id: 'f1', 'system.uses.value': 1 }]);
});

test('Foundry as the right one: what it does not have stays', () => {
  const them = actor();
  them.system.attributes.hp.value = 20;
  them.items[1].system.hitDiceUsed = 1;
  const mine = roll20();
  core.adjustPool(mine, ir, 'fey', -1);
  writePlay(mine, ir, roll20Uses(mine), foundryPlay(them));
  assert.deepEqual([mine.hitPoints.current, mine.hitDice.current], [20, 4]);
  assert.equal(currentOf(mine, ir, ir.attributes.find((a) => a.id === 'fey')), 0);
});

test('newer Foundry systems keep what is spent', () => {
  const them = actor();
  them.items[0].system = { levels: 3, hd: { spent: 1 } };
  them.items[1].system = { levels: 2, hd: { spent: 0 } };
  them.items[2].system = { uses: { spent: 0, value: 2, max: '2' } };
  assert.deepEqual(foundryPlay(them).hitDice, [4, 5]);
  const play = { ...foundryPlay(them), hitDice: [1, 5], uses: [['x', 'second wind', 0, 2]] };
  assert.deepEqual(foundryUpdates(them, play).items, [{ _id: 'c1', 'system.hd.spent': 3 }, { _id: 'c2', 'system.hd.spent': 1 }, { _id: 'f1', 'system.uses.spent': 2 }]);
});

test('different maximums: as much as fits, and then it counts as the same', () => {
  const big = { ...r20Play(roll20()), hp: [43, 43] };
  const small = r20Play(roll20());
  assert.deepEqual(differences([{ play: big }, { play: small }]), []);
  assert.deepEqual(overlay(small, big).hp, [38, 38]);
  assert.equal(differences([{ play: { ...big, hp: [30, 43] } }, { play: small }]).length, 1);
  // A slot made with Font of Magic goes along, where the maximum is the same.
  const made = roll20();
  made.spellSlots.level1SpellSlots = 5;
  const other = owlbear();
  writePlay(other, ir, owlbearUses(other), r20Play(made));
  assert.equal(other.spellSlots.level1SpellSlots, 5);
});

test('switches: only where they are not as DiceCloud has them', () => {
  const edits = applyOp(emptyEdits(), raw, { op: 'switch', id: 'bark', on: true });
  const on = choicesOf(raw, edits);
  assert.deepEqual(on, [['switch', 'bark', true, 'Barkskin']]);
  assert.deepEqual(choicesOf(raw, edits, [['switch', 'bark', false]]), [], 'switched back on Owlbear');
  assert.deepEqual(choicesOf(applyEdits(raw, edits).raw, null, [['switch', 'gone', true]]), []);
  assert.deepEqual(choiceChanges([], on), [['switch', 'bark', true]]);
  assert.deepEqual(choiceChanges(on, []), [['switch', 'bark', false]]);
  assert.deepEqual([choiceChanges(on, on), choiceChanges(on, null)], [[], []]);
  assert.deepEqual(labels(differences([r20Play(roll20(), on), owlPlay(owlbear()), foundryPlay(actor())].map((play) => ({ play })))), [['Barkskin', 'on', 'off', null]]);
});

test('a sheet that was closed during a sync counts as having taken it', () => {
  const sent = { ...r20Play(roll20()), hp: [7, 38] };
  const state = {
    owlcloud: { savedAt: 50, play: owlPlay(owlbear()) }, rollcloud: { savedAt: 10, state: {} },
    shared: { at: 100, from: 'foundcloud', play: sent },
  };
  const sheets = sheetsIn(state, 'foundcloud', foundryPlay(actor()));
  assert.deepEqual(sheets.map((s) => [s.app, s.at]), [['foundcloud', 0], ['owlcloud', 100]], 'Roll20 saved by an older version has nothing to compare');
  assert.equal(sheets[1].play.hp[0], 7);
  assert.equal(waitingSync(state, 100), null);
  assert.equal(waitingSync(state, 99).at, 100);
  assert.equal(waitingSync({}, 0), null);
  assert.equal(waitingSync({ shared: { at: 5, play: { hp: 1 } } }, 0), null);
});

test('FoundCloud saves what the actor has, and takes a sync from another sheet once', async () => {
  globalThis.ui = { notifications: { info() {}, error() {} } };
  const state = {};
  const saved = [];
  const bridge = {
    isConnected: () => true, isAuthenticated: async () => true,
    readSyncTimes: async () => ({ sharedAt: state.shared?.at || 0, offered: !!state.foundcloud }),
    readLiveState: async () => state,
    saveLiveState: async (id, app, record) => { saved.push([id, app]); state[app] = record; },
  };
  const sync = new PlaySync({ bridge }, async () => core);
  const them = actor();
  await sync.look(them);
  assert.deepEqual(saved, [['vex', 'foundcloud']]);
  assert.deepEqual([state.foundcloud.savedAt, state.foundcloud.play.hp], [0, [38, 38]]);
  await sync.look(them);
  assert.equal(saved.length, 1);

  const mine = roll20();
  hurt(mine, roll20Uses(mine));
  state.shared = { at: 500, from: 'rollcloud', play: r20Play(mine) };
  await sync.look(them);
  assert.deepEqual([them.system.attributes.hp.value, them.system.spells.spell1.value, them.items[0].system.hitDiceUsed, them.flags.syncedAt], [12, 1, 2, 500]);
  them.system.attributes.hp.value = 30; // played on
  await sync.look(them);
  assert.equal(them.system.attributes.hp.value, 30);

  them.isOwner = false;
  await sync.save(them);
  delete them.flags.diceCloudId;
  await sync.look(them);
  assert.equal(saved.length, 1, "nothing for actors that aren't the player's, or aren't from DiceCloud");
});

test('prepared spells sync with Foundry, which has no switches', () => {
  const { choicesToTake } = core;
  const all = [['switch', 'bark', true, 'Barkskin'], ['prepare', 'bless', true, 'Bless']];
  const there = r20Play(roll20(), all);
  const here = { ...foundryPlay(actor()), prepared: [['prepare', 'bane', true, 'Bane']] };
  assert.deepEqual(choicesToTake(here, there), [['prepare', 'bless', true], ['prepare', 'bane', false]]);
  assert.deepEqual(choicesToTake(there, here), [['prepare', 'bane', true], ['prepare', 'bless', false]], 'the switch stays');
  assert.deepEqual(choicesToTake(foundryPlay(actor()), there), []);
  assert.deepEqual(overlay(here, there).prepared, [all[1]]);
  assert.deepEqual(overlay(there, here).choices, [all[0], here.prepared[0]]);
  const rows = differences([{ play: there }, { play: here }]).map((r) => [r.label, ...r.values]);
  assert.deepEqual(rows.filter(([name]) => ['Barkskin', 'Bless', 'Bane'].includes(name)), [['Bless', 'prepared', 'not prepared'], ['Bane', 'not prepared', 'prepared']]);
});
