import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const window = {};
const context = { window, console: { ...console, warn() {} }, setTimeout, clearTimeout };
for (const file of ['dice.js', 'room-chat.js', 'live-state.js']) {
  vm.runInNewContext(fs.readFileSync(new URL(`../owlbear-extension/${file}`, import.meta.url), 'utf8'), context);
}
const { OwlDice: dice, OwlRoomChat: chat, OwlLiveState: live } = window;
const plain = (value) => JSON.parse(JSON.stringify(value));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Owlbear as the windows see it; `dicePlus(channel, data, emit)` answers broadcasts. */
function owlbear(dicePlus = () => {}) {
  const listeners = [];
  const emit = (channel, data) => listeners.filter((l) => l[0] === channel).forEach((l) => l[1]({ data }));
  return {
    emit,
    player: { getId: async () => 'p', getName: async () => 'P' },
    broadcast: {
      onMessage: (channel, f) => { listeners.push([channel, f]); return () => {}; },
      sendMessage: async (channel, data) => { emit(channel, data); dicePlus(channel, data, emit); },
    },
  };
}

test('formulas become dice notation', () => {
  const notation = (text) => dice.parse(text)?.notation;
  assert.equal(notation('d8'), '1d8');
  assert.equal(notation('2d20kh1 + 5'), '2d20kh1+5');
  assert.equal(notation('1d8 + 1d6 + (4) - 1'), '1d8+1d6+3');
  assert.equal(notation('(Math.floor((7 + 1) / 6) + 1)d6'), '2d6');
  assert.equal(notation('3 + d4'), '1d4+3');
  assert.equal(notation('2d6 - 1d4'), '2d6-1d4');
  for (const bad of ['', 'fire', '2d6 nope', '~target.2d6', '1d6 +', '(1d6', '500d6', '1d0', '1d20kh2', '1/0']) {
    assert.equal(dice.parse(bad), null, bad);
  }
});

test('dice are rolled here when only we can work the formula out', () => {
  const roll = (text, random) => dice.rollHere(dice.parse(text), random);
  assert.equal(dice.parse('floor(2d6 / 2)').notation, null);
  assert.equal(roll('floor(2d6 / 2)', () => 0.99).total, 6);
  assert.equal(roll('2 * 1d8', () => 0).total, 2);
  assert.equal(roll('5').total, 5);
  const values = [0.1, 0.9];
  const advantage = roll('2d20kh1 + 5', () => values.shift());
  assert.equal(advantage.total, 24);
  assert.equal(dice.describe(advantage.groups), '2d20: (3), 19');
  assert.equal(dice.keptD20(advantage.groups), 19);
  for (let i = 0; i < 200; i++) {
    const { total } = roll('2d6 + 3');
    assert.ok(total >= 5 && total <= 15);
  }
});

test('names DiceCloud leaves in a formula are filled in', () => {
  const fill = (text, values) => dice.parse(dice.fillIn(text, values))?.notation;
  assert.equal(fill('2d8 + (#spellList.abilityMod)', { abilityMod: 4 }), '2d8+4');
  assert.equal(fill('1d8 + #spellList.abilityMod', { abilityMod: -1 }), '1d8-1');
  assert.equal(fill('(2 + slotLevel)d6', { slotLevel: 3 }), '5d6');
  assert.equal(fill('((1) * (~criticalHit + 1))d10'), '1d10');
  assert.equal(fill('(floor2)d8'), '2d8');
  assert.equal(fill('~target.d8'), undefined);
});

test('attack bonuses are read in every form they were saved in', () => {
  for (const [text, bonus] of [['7', 7], ['+7', 7], ['-1', -1], ['1d20+7', 7], ['1d20 + 4 + 3', 7], ['d20-2', -2], ['1d20', 0], ['use_spell_attack_bonus', 6], ['', null], [undefined, null]]) {
    assert.equal(dice.attackBonus(text, 6), bonus, String(text));
  }
});

test('our own ready question coming back is not Dice+', async () => {
  const roller = dice.createRoller(owlbear(), 'owl');
  await roller.askReady();
  assert.equal(roller.isReady(), false);
  assert.equal((await roller.roll('1d1+4')).total, 5);
});

test('Dice+ rolls, and its answer is matched to the roll', async () => {
  const asked = [];
  const obr = owlbear((channel, data, emit) => {
    if (channel === 'dice-plus/isReady') emit(channel, { requestId: data.requestId, ready: true });
    if (channel !== 'dice-plus/roll-request') return;
    asked.push(data.diceNotation);
    emit('owl/roll-error', { rollId: data.rollId, warning: true, error: 'a dice look was ignored' });
    emit('owl/roll-result', { rollId: 'someone-else', result: { totalValue: 1 } });
    emit('owl/roll-result', { rollId: data.rollId, result: { totalValue: 42, groups: [] } });
  });
  const roller = dice.createRoller(obr, 'owl');
  await roller.askReady();
  assert.equal(roller.isReady(), true);
  const result = await roller.roll('1d20 + 2');
  assert.equal(result.total, 42);
  assert.equal(result.source, 'dice+');
  assert.deepEqual(asked, ['1d20+2']);
});

test('a roll Dice+ refuses or never answers is rolled here', async () => {
  for (const refuse of [true, false]) {
    const obr = owlbear((channel, data, emit) => {
      if (channel === 'dice-plus/roll-request' && refuse) emit('owl/roll-error', { rollId: data.rollId, error: 'no' });
    });
    const roller = dice.createRoller(obr, 'owl', { timeoutMs: 20 });
    obr.emit('dice-plus/isReady', { ready: true });
    const result = await roller.roll('1d1 + 2');
    assert.equal(result.total, 3);
    assert.equal(result.source, 'here');
    assert.equal(roller.isReady(), refuse, 'a silent Dice+ is not waited for again');
  }
});

test('chat messages survive another player writing at the same time', async () => {
  const KEY = 'com.owlcloud.chat/messages';
  let room = {};
  const obr = { room: { getMetadata: async () => structuredClone(room), setMetadata: async (m) => { room = { ...room, ...m }; } } };
  const send = chat.createSender(obr, { checkAfterMs: 10 });
  await Promise.all([send({ text: 'attack' }), send({ text: 'damage' })]);
  assert.deepEqual(plain(room[KEY].map((m) => m.text)), ['attack', 'damage']);
  room = { [KEY]: [{ id: 'other', text: 'hello', timestamp: Date.now() }] }; // overwritten
  await wait(120);
  assert.deepEqual(plain(room[KEY].map((m) => m.text)).sort(), ['attack', 'damage', 'hello']);
  for (let i = 0; i < 12; i++) await send({ text: 'x'.repeat(900) });
  assert.equal(room[KEY].length, 10);
  assert.equal(room[KEY][0].text.length, 500);
});

test('messages are shown once each, whatever the sender\'s clock says', () => {
  const unseen = chat.createReader();
  const room = (...ids) => ({ 'com.owlcloud.chat/messages': ids.map((id) => ({ id })) });
  assert.deepEqual(plain(unseen(room(5, 9)).map((m) => m.id)), [5, 9]);
  assert.deepEqual(plain(unseen(room(5, 9, 2)).map((m) => m.id)), [2]);
  assert.deepEqual(plain(unseen({})), []);
  assert.deepEqual(plain(unseen({ 'com.owlcloud.chat/messages': 'junk' })), []);
  assert.deepEqual(plain(unseen(room(9, 2))), []);
});

test('temporary HP, death saves and spell slots', () => {
  const c = { hitPoints: { current: 10, max: 20 }, temporaryHP: 4 };
  assert.equal(live.changeHP(c, -6), 4);
  assert.deepEqual(plain([c.hitPoints.current, c.temporaryHP]), [8, 0]);
  live.changeHP(c, -50);
  assert.equal(c.hitPoints.current, 0);
  live.deathSave(c, 12);
  assert.match(live.deathSave(c, 1), /two failures/);
  assert.deepEqual(plain(c.deathSaves), { successes: 1, failures: 2 });
  assert.match(live.deathSave(c, 5), /dead/);
  live.deathSave(c, 20);
  assert.equal(c.hitPoints.current, 1);
  assert.equal(c.deathSaves, undefined);

  const slots = { level1SpellSlots: 0, level2SpellSlots: 1, pactMagicSlots: 1, pactMagicSlotLevel: 3 };
  assert.equal(live.slotFor({ spellSlots: slots }, 2).key, 'level2SpellSlots');
  assert.equal(live.slotFor({ spellSlots: slots }, 1).key, 'pactMagicSlots');
  slots.pactMagicSlots = 0;
  assert.equal(live.slotFor({ spellSlots: slots }, 1).key, 'level2SpellSlots');
  assert.equal(live.slotFor({ spellSlots: slots }, 3), null);
  assert.equal(live.slotFor({}, 1), null);
});

test('counting death saves does not make saved play state out of date', () => {
  const map = new Map();
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const fresh = () => ({ id: 'c', level: 3, hitPoints: { current: 12, max: 12 } });
  const c = live.restore(store, 'u', fresh());
  live.changeHP(c, -12);
  live.deathSave(c, 15);
  live.save(store, 'u', c);
  const back = live.restore(store, 'u', fresh());
  assert.equal(back.hitPoints.current, 0);
  assert.deepEqual(plain(back.deathSaves), { successes: 1, failures: 0 });
});
