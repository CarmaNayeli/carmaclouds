import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(fs.readFileSync(new URL('../owlbear-extension/live-state.js', import.meta.url), 'utf8'), { window, console });
const live = window.OwlLiveState;

const storage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k), map };
};
const warlock = (changes = {}) => ({
  id: 'w', name: 'Vex', level: 5, hitPoints: { current: 38, max: 38 }, hitDice: { current: 5, max: 5, type: 'd8' },
  spellSlots: { level1SpellSlots: 4, level1SpellSlotsMax: 4, pactMagicSlots: 2, pactMagicSlotsMax: 2 },
  resources: [
    { name: 'Channel Divinity', current: 1, max: 1, reset: 'shortRest' },
    { name: 'Rage', current: 3, max: 3, reset: 'longRest' },
    { name: 'Ki Points', current: 5, max: 5, reset: '' },
    { name: 'Luck', current: 3, max: 3, reset: '' },
  ],
  actions: [
    { name: 'Second Wind', uses: { value: 1 }, usesUsed: 0, reset: 'shortRest' },
    { name: 'Relentless', uses: { value: 2 }, usesUsed: 1, reset: 'longRest' },
    { name: 'Dagger', uses: 0 },
  ],
  features: [{ name: 'Arcane Ward', uses: { current: 1, max: 1 } }],
  ...changes,
});

test('HP, slots, resources and uses survive switching away and back', () => {
  const store = storage();
  const c = live.restore(store, 'u', warlock());
  c.hitPoints.current = 9; c.spellSlots.level1SpellSlots = 1; c.resources[2].current = 0; c.actions[0].uses.value = 0;
  c.hitDice.current = 2; c.temporaryHP = 6;
  assert.ok(live.save(store, 'u', c));
  live.restore(store, 'u', warlock({ id: 'other' }));

  const back = live.restore(store, 'u', warlock());
  assert.equal(back.hitPoints.current, 9);
  assert.equal(back.spellSlots.level1SpellSlots, 1);
  assert.equal(back.resources[2].current, 0);
  assert.equal(back.actions[0].uses.value, 0);
  assert.equal(back.hitDice.current, 2);
  assert.equal(back.temporaryHP, 6);
});

test('another account or character does not see it', () => {
  const store = storage();
  const c = live.restore(store, 'u', warlock()); c.hitPoints.current = 1; live.save(store, 'u', c);
  assert.equal(live.restore(store, 'someone', warlock()).hitPoints.current, 38);
  assert.equal(live.restore(store, 'u', warlock({ id: 'x' })).hitPoints.current, 38);
});

test('DiceCloud wins once its own values change, or when asked to start fresh', () => {
  const store = storage();
  const c = live.restore(store, 'u', warlock()); c.hitPoints.current = 1; live.save(store, 'u', c);
  assert.equal(live.restore(store, 'u', warlock({ level: 6, hitPoints: { current: 45, max: 45 } })).hitPoints.current, 45);

  live.save(store, 'u', c);
  assert.equal(live.restore(store, 'u', warlock(), { fresh: true }).hitPoints.current, 38);
  assert.equal(live.restore(store, 'u', warlock()).hitPoints.current, 38);
});

test('a placeholder shown while loading is never saved', () => {
  const store = storage();
  assert.equal(live.save(store, 'u', { id: 'w', hitPoints: { current: 0, max: 0 } }), null);
  assert.equal(store.map.size, 0);
});

test('the marker is not written into the cached character', () => {
  assert.ok(!JSON.stringify(live.restore(storage(), 'u', warlock())).includes('liveStateBase'));
});

test('a short rest refills short-rest things only', () => {
  const c = live.normalizeUses(warlock());
  c.spellSlots.pactMagicSlots = 0; c.spellSlots.level1SpellSlots = 0; c.hitPoints.current = 3;
  for (const r of c.resources) r.current = 0;
  for (const a of c.actions) if (a.uses) a.uses.value = 0;
  const names = live.rest(c, 'short');
  assert.deepEqual([...names], ['Pact Magic', 'Channel Divinity', 'Ki Points', 'Second Wind']);
  assert.equal(c.spellSlots.pactMagicSlots, 2);
  assert.equal(c.spellSlots.level1SpellSlots, 0);
  assert.equal(c.resources[1].current, 0);
  assert.equal(c.hitPoints.current, 3);
});

test('a long rest refills everything and ends temporary HP', () => {
  const c = live.normalizeUses(warlock({ temporaryHP: 5 }));
  c.spellSlots.level1SpellSlots = 0; c.resources[1].current = 0; c.features[0].uses.value = 0;
  live.rest(c, 'long');
  assert.equal(c.spellSlots.level1SpellSlots, 4);
  assert.equal(c.resources[1].current, 3);
  assert.equal(c.actions[1].uses.value, 2);
  assert.equal(c.features[0].uses.value, 1);
  assert.equal(c.temporaryHP, 0);
});

test('uses already spent on DiceCloud are respected', () => {
  const c = live.normalizeUses(warlock());
  assert.deepEqual([c.actions[1].uses.value, c.actions[1].uses.max], [1, 2]);
  assert.equal(c.actions[2].uses, 0);
});

test('the newer of this device and the cloud wins', () => {
  // Another device played on and saved later.
  const phone = storage();
  const c = live.restore(phone, 'u', warlock()); c.hitPoints.current = 5;
  const cloud = live.save(phone, 'u', c, 2000);

  const laptop = storage();
  const l = live.restore(laptop, 'u', warlock()); l.hitPoints.current = 30;
  live.save(laptop, 'u', l, 1000);
  assert.equal(live.restore(laptop, 'u', warlock(), { cloud }).hitPoints.current, 5);
  // ...and it is now this device's copy too.
  assert.equal(live.restore(laptop, 'u', warlock()).hitPoints.current, 5);

  // This device saved after the cloud copy: it keeps its own.
  l.hitPoints.current = 12;
  live.save(laptop, 'u', l, 3000);
  assert.equal(live.restore(laptop, 'u', warlock(), { cloud }).hitPoints.current, 12);
});

test('a cloud copy from before a level-up, or a fresh start, is not used', () => {
  const phone = storage();
  const c = live.restore(phone, 'u', warlock()); c.hitPoints.current = 5;
  const cloud = live.save(phone, 'u', c, Date.now() + 1000);
  const levelled = warlock({ level: 6, hitPoints: { current: 45, max: 45 } });
  assert.equal(live.restore(storage(), 'u', levelled, { cloud }).hitPoints.current, 45);
  assert.equal(live.restore(storage(), 'u', warlock(), { cloud, fresh: true }).hitPoints.current, 38);
});

test('slots saved as level1: { current, max } count, and older saved HP still fits', () => {
  const s = storage();
  const synced = () => warlock({ spellSlots: { level1: { current: 4, max: 4 }, level2: { current: 0, max: 0 } } });
  const c = live.restore(s, 'u', synced());
  assert.deepEqual([c.spellSlots.level1SpellSlots, c.spellSlots.level1SpellSlotsMax], [4, 4]);
  c.hitPoints.current = 9; c.spellSlots.level1SpellSlots = 2; c.sheetPools = { lay: { left: 3, from: 5 } };
  live.save(s, 'u', c);
  const back = live.restore(s, 'u', synced());
  assert.deepEqual([back.hitPoints.current, back.spellSlots.level1SpellSlots, back.sheetPools.lay.left], [9, 2, 3]);

  // As 2.8.20 saved it: its fingerprint knew no slots.
  const [key, text] = [...s.map][0];
  const record = JSON.parse(text);
  const base = JSON.parse(record.base);
  base[3] = base[3].map(() => 0);
  base[5].slots = {};
  delete record.state.slots;
  s.setItem(key, JSON.stringify({ ...record, base: JSON.stringify(base) }));
  const old = live.restore(s, 'u', synced());
  assert.deepEqual([old.hitPoints.current, old.spellSlots.level1SpellSlots], [9, 4]);
});

const withCopy = (changes, hp = 38, props = []) => {
  const c = warlock(changes);
  Object.defineProperty(c, 'sheetSource', { value: { raw: { properties: [{ _id: 'hp', type: 'attribute', attributeType: 'healthBar', total: hp, value: hp }, ...props] } } });
  return c;
};

test('a maximum raised on the Roll20 sheet keeps what was saved; one raised in DiceCloud does not', () => {
  const store = storage();
  const c = live.restore(store, 'u', withCopy());
  c.hitPoints.current = 9;
  live.save(store, 'u', c);
  const raised = () => ({ hitPoints: { current: 43, max: 43 } });
  assert.equal(live.restore(store, 'u', withCopy(raised())).hitPoints.current, 9);
  assert.equal(live.restore(store, 'u', withCopy(raised(), 43)).hitPoints.current, 43);
});

test('the Roll20 setting outlives a fresh start, the choices do not', () => {
  const store = storage();
  const c = live.restore(store, 'u', withCopy());
  live.setSync(c, { chosen: [['switch', 'bark', true, 10]], sync: [true, 5] });
  live.save(store, 'u', c);
  const back = live.restore(store, 'u', withCopy());
  assert.equal(JSON.stringify([back.sheetChosen, back.sheetSync]), '[[["switch","bark",true,10]],[true,5]]');
  const fresh = live.restore(store, 'u', withCopy(), { fresh: true });
  assert.equal(JSON.stringify([fresh.sheetChosen, fresh.sheetSync]), '[[],[true,5]]');
  const elsewhere = live.restore(storage(), 'u', withCopy({ level: 6 }, 50), { cloud: { base: 'x', savedAt: 1, state: { sync: [false, 9] } } });
  assert.equal(JSON.stringify(elsewhere.sheetSync), '[false,9]');
});
