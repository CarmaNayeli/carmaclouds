/**
 * The OwlCloud popover (owlbear-extension/popover.html) with Owlbear's SDK and
 * the CarmaClouds server stubbed out: HP, slots, resources and uses are kept
 * across switching characters and reopening, rests restore them, a levelled-up
 * character starts fresh, and "Fetch" brings a clean copy.
 *
 * Run with `npm run test:browser` after `npm run build`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, closeBrowser, launchOptions, skipReason, stopServer, wait } from './browser.js';

const POPOVER_DIR = path.join(PACKAGE_DIR, '..', '..', 'website', 'public', 'extension', 'owlbear-extension');

// Runs in the page instead of the module script that loads the real SDKs.
function stubs() {
  window.__errors = [];
  addEventListener('error', (e) => window.__errors.push(e.message));
  addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));
  // Owlbear's room and broadcasts, with Dice+ answering when `dicePlus` is on.
  window.room = {};
  window.notices = [];
  window.dicePlus = false;
  window.heights = {};
  window.viewportHeight = 900;
  const listeners = [];
  const emit = (channel, data) => listeners.filter((l) => l[0] === channel).forEach((l) => l[1]({ data }));
  const broadcast = {
    onMessage: (channel, f) => { listeners.push([channel, f]); return () => {}; },
    sendMessage: async (channel, data) => {
      emit(channel, data); // 'ALL' includes the sender
      if (!window.dicePlus) return;
      if (channel === 'dice-plus/isReady') emit(channel, { requestId: data.requestId, ready: true, timestamp: 1 });
      if (channel === 'dice-plus/roll-request') {
        window.requested = data.diceNotation;
        emit(`${data.source}/roll-result`, {
          rollId: data.rollId,
          result: { rollId: data.rollId, totalValue: 17, groups: [{ diceType: 'd20', dice: [{ value: 12, kept: true }] }] },
        });
      }
    },
  };
  window.OBR = {
    onReady: (f) => setTimeout(f, 0),
    player: { getId: async () => 'p1', getName: async () => 'n', getMetadata: async () => ({}), setMetadata: async () => {}, onChange() {} },
    room: { getMetadata: async () => structuredClone(window.room), setMetadata: async (m) => { Object.assign(window.room, m); }, onMetadataChange() {} },
    broadcast,
    popover: { setHeight: async (id, height) => { window.heights[id] = height; }, open: async (p) => { window.heights[p.id] = p.height; }, close: async () => {} },
    action: { setHeight: async (height) => { window.heights.sheet = height; } },
    viewport: { getHeight: async () => window.viewportHeight },
    notification: { show: async (text) => { window.notices.push(text); } },
    scene: {},
  };
  window.createSupabaseClient = () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'j', user: { id: 'bob', email: 'bob@example.test' } } } }),
      onAuthStateChange() {},
      signOut: async () => ({}),
    },
  });
  const character = (id, name, hp, active) => ({
    dicecloud_character_id: id, character_name: name, level: 5, race: 'Elf', class: 'Warlock', is_active: active,
    // The "cloud" outlives a reload in sessionStorage; localStorage is this device.
    live_state: JSON.parse(sessionStorage.getItem(`cloud_${id}`) || 'null'),
    owlcloud_parsed_data: {
      name, level: Number(localStorage.testLevel || 5), race: 'Elf', class: 'Warlock',
      hitPoints: { current: hp, max: hp }, hitDice: { current: 5, max: 5, type: 'd8' }, armorClass: 10,
      attributes: {}, attributeMods: { constitution: 1, charisma: 4 }, savingThrows: {}, skills: {}, proficiencyBonus: 3,
      spells: [
        { name: 'Bless', level: 1 },
        { name: 'Eldritch "Ray"', level: 0, attackRoll: 'use_spell_attack_bonus', damage: '2d10 + (#spellList.abilityMod)', damageType: 'force', description: '<img src=x onerror="window.__xss = 1">' },
      ],
      actions: [
        { name: 'Flash', uses: { value: 1, max: 1 }, reset: 'shortRest' },
        // As older syncs saved it: the bare bonus.
        { name: "Bram's \"Old\" Axe", attackRoll: '7', attackMode: { advantage: 1 }, damage: '1d12 + 1d6 + 4' },
      ],
      features: [],
      resources: [{ name: 'Ki', current: 5, max: 5 }, { name: 'Rage', current: 3, max: 3, reset: 'longRest' }],
      // As syncs save them.
      spellSlots: { level1: { current: 4, max: 4 }, level2: { current: 0, max: 0 }, pactMagicSlots: 2, pactMagicSlotsMax: 2, pactMagicSlotLevel: 3 },
      inventory: [],
    },
  });
  // DiceCloud's own data for Bram; Bea has none, so she shows on the old tabs.
  const prop = (id, type, name, more = {}) => ({ _id: id, type, name, ancestors: [], ...more });
  const attribute = (id, name, variableName, attributeType, total, more = {}) => prop(id, 'attribute', name, { variableName, attributeType, value: total, total, ...more });
  const under = (id) => ({ parent: { id }, ancestors: [{ id }] });
  const raw = {
    creature: { _id: 'b1', name: 'Bram' }, variables: { armor: { value: 10, total: 10 } },
    properties: [
      ...['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'].map((a) => attribute(a, a, a, 'ability', 14)),
      prop('dexSave', 'skill', 'Dexterity Save', { skillType: 'save', ability: 'dexterity', variableName: 'dexteritySave', value: 5 }),
      prop('stealth', 'skill', 'Stealth', { skillType: 'skill', variableName: 'stealth', value: 6, proficiency: 1, advantage: 1 }),
      attribute('prof', 'Proficiency Bonus', 'proficiencyBonus', 'stat', 2),
      attribute('hd8', 'd8 Hit Dice', 'd8HitDice', 'hitDice', 3, { hitDiceSize: 'd8' }),
      attribute('hd10', 'd10 Hit Dice', 'd10HitDice', 'hitDice', 2, { hitDiceSize: 'd10' }),
      attribute('slot1', 'Level 1', 'slotLevel1', 'spellSlot', 4, { spellSlotLevel: { value: 1 } }),
      attribute('fey', 'Fey Touched', undefined, 'spellSlot', 1, { spellSlotLevel: { value: 1 }, reset: 'longRest' }),
      attribute('pact', 'Pact Slots', 'pactSlot', 'spellSlot', 2, { spellSlotLevel: { value: 3 }, reset: 'shortRest' }),
      attribute('dsave', 'Death Save Successes', 'deathSaveSuccesses', 'spellSlot', 3, { inactive: true }),
      attribute('ki', 'Ki', 'ki', 'resource', 5, { reset: 'shortRest' }),
      attribute('lay', 'Lay on Hands', 'layOnHands', 'healthBar', 25, { reset: 'longRest' }),
      prop('list', 'spellList', 'Warlock Spells', { dc: { value: 15 }, attackRollBonus: { value: 7 } }),
      prop('ball', 'spell', 'Fireball', { level: 1, parent: { id: 'list' }, ancestors: [{ id: 'list' }], description: { text: '<img src=x onerror="window.__xss = 1">' } }),
      prop('ballRoll', 'roll', 'Fireball Damage', { ...under('ball'), variableName: 'fireballDamage', inactive: true, roll: { value: '(slotLevel + 2)d6' } }),
      prop('ballSave', 'savingThrow', 'Dexterity Save', { ...under('ball'), stat: 'dexteritySave', dc: { value: 15 } }),
      prop('ballDamage', 'damage', 'Damage', { ...under('ball'), amount: { value: 'fireballDamage' }, damageType: 'fire' }),
      prop('misty', 'spell', 'Misty Step', { level: 2, parent: { id: 'list' }, ancestors: [{ id: 'list' }], castWithoutSpellSlots: true, uses: { value: 1 }, reset: 'longRest' }),
      prop('axe', 'action', 'Axe', { attackRoll: { value: 7, advantage: 1 } }),
      prop('axeDamage', 'damage', 'Damage', { ...under('axe'), amount: { value: '1d12 + 4' }, damageType: 'slashing' }),
      prop('flurry', 'action', 'Flurry', { actionType: 'bonus', resources: { attributesConsumed: [{ variableName: 'ki', quantity: { value: 2 } }] } }),
      // What actions give: a slot picked from a list, temporary HP, healing itself.
      prop('recover', 'action', 'Recover', { uses: { value: 2 }, usesUsed: 0, reset: 'longRest' }),
      prop('recoverPick', 'branch', '', { ...under('recover'), branchType: 'index', inactive: true, condition: { calculation: 'pick', value: 1 } }),
      ...['slotLevel1', 'pactSlot'].map((stat, i) => prop(`recover${i}`, 'adjustment', '', {
        parent: { id: 'recoverPick' }, ancestors: [{ id: 'recover' }, { id: 'recoverPick' }], order: i, inactive: true,
        target: 'self', operation: 'increment', stat, amount: { value: -1 },
      })),
      prop('brace', 'action', 'Brace'),
      prop('braceHP', 'adjustment', '', { ...under('brace'), inactive: true, target: 'self', operation: 'set', stat: 'tempHP', amount: { value: '2d6' } }),
      prop('wind', 'action', 'Wind'),
      prop('windHP', 'damage', '', { ...under('wind'), target: 'self', damageType: 'healing', amount: { value: '1d10 + 1' } }),
      // A switch and a spell to prepare.
      attribute('armor', 'Armor', 'armor', 'stat', 10, { baseValue: { calculation: '10', value: 10 } }),
      prop('bark', 'toggle', 'Barkskin', { showUI: true, disabled: true, deactivatedBySelf: true, inactive: true }),
      prop('barkAC', 'effect', '', { ...under('bark'), operation: 'add', stats: ['armor'], amount: { calculation: '1', value: 1 }, inactive: true, deactivatedByToggle: true, deactivatingToggleId: 'bark' }),
      prop('shield', 'spell', 'Shield', { level: 1, prepared: false, deactivatedBySelf: true, inactive: true, parent: { id: 'list' }, ancestors: [{ id: 'list' }] }),
      prop('lucky', 'effect', '', { operation: 'advantage', stats: ['deathSave'] }),
      prop('ideal', 'note', 'Ideals', { summary: { text: 'Ring every bell.' } }),
      prop('flash', 'action', 'Flash', { uses: { value: 1 }, reset: 'shortRest' }),
      prop('dark', 'feature', 'Darkvision', { description: { text: 'See in the dark.' } }),
      prop('rope', 'item', 'Rope', { quantity: 2, weight: 10, description: { text: 'Fifty feet.' } }),
    ],
  };
  const characters = [character('b1', 'Bram', 30, true), character('b2', 'Bea', 22, false)];
  characters[0].raw_dicecloud_data = raw;
  window.fetch = async (url, options = {}) => {
    url = String(url);
    let body;
    if (url.includes('clouds_character_ir')) return new Response(JSON.stringify(window.storedIR ? [{ ir: window.storedIR }] : []), { status: 200 });
    if (url.includes('/rpc/save_live_state')) {
      const { p_dicecloud_character_id: id, p_app: app, p_state: state } = JSON.parse(options.body);
      const saved = JSON.parse(sessionStorage.getItem(`cloud_${id}`) || '{}');
      sessionStorage.setItem(`cloud_${id}`, JSON.stringify({ ...saved, [app]: state }));
      return new Response('true', { status: 200 });
    }
    if (url.includes('select=chosen:')) {
      const cloud = JSON.parse(sessionStorage.getItem(`cloud_${url.match(/character_id=eq\.(\w+)/)[1]}`) || 'null');
      const lists = cloud?.rollcloud?.state?.lists;
      return new Response(JSON.stringify([{
        chosen: lists?.chosen ?? null, sync: lists?.switchSync ?? null, sharedAt: cloud?.shared?.at ?? null,
        foundryChosen: cloud?.foundcloud?.state?.chosen ?? null, foundrySync: cloud?.foundcloud?.state?.sync ?? null,
        savedAt: cloud?.owlcloud?.savedAt ?? null, offered: cloud?.owlcloud?.play?.hp ?? null,
      }]), { status: 200 });
    }
    if (url.includes('select=live_state')) {
      return new Response(JSON.stringify([{ live_state: JSON.parse(sessionStorage.getItem(`cloud_${url.match(/character_id=eq\.(\w+)/)[1]}`) || 'null') }]), { status: 200 });
    }
    if (options.method === 'POST') {
      const id = JSON.parse(options.body).characterId;
      body = { success: true, character: characters.find((c) => c.dicecloud_character_id === id) };
    } else {
      const match = url.match(/character_id=(\w+)/);
      body = match
        ? { success: true, character: characters.find((c) => c.dicecloud_character_id === match[1]) }
        : { success: true, characters };
    }
    return new Response(JSON.stringify(body), { status: 200 });
  };
}

function popoverServer() {
  const types = { '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html' };
  return http.createServer((req, res) => {
    const file = path.join(POPOVER_DIR, path.basename(req.url.split('?')[0]));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    let text = fs.readFileSync(file);
    if (file.endsWith('.html')) {
      text = String(text).replace(/<script type="module">[\s\S]*?<\/script>/,
        `<script>(${stubs})()</script><script src="${path.basename(file, '.html')}.js"></script>`);
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(text);
  });
}

test('OwlCloud keeps live state and resets it at the right times', { skip: skipReason() ?? false, timeout: 120000 }, async (t) => {
  const server = popoverServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await puppeteer.launch(launchOptions());
  t.after(async () => {
    await closeBrowser(browser);
    stopServer(server);
  });

  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('dialog', (d) => { pageErrors.push(`browser dialog: ${d.message()}`); d.dismiss(); });

  // Press a button in the panel's own dialog, with a number if it asks for one.
  const answer = async (label, amount) => {
    await page.waitForSelector('.cc-modal', { timeout: 3000 }).catch(async () => { throw new Error(`no dialog for ${label}: ${JSON.stringify(await page.evaluate(() => [window.__errors, window.notices.slice(-3)]))}`); });
    await page.evaluate((x, n) => {
      const input = document.querySelector('.cc-modal input');
      if (n !== undefined) input.value = n;
      [...document.querySelectorAll('.cc-modal button')].find((b) => b.textContent.startsWith(x)).click();
    }, label, amount);
    await wait(80);
  };
  const hp = async (label, amount) => {
    await page.evaluate(() => { adjustHP(); });
    await answer(label, amount);
  };

  const state = () => page.evaluate(() => {
    // A top-level `let` in popover.js, so not on window.
    // eslint-disable-next-line no-undef
    const c = typeof currentCharacter === 'undefined' ? null : currentCharacter;
    return c && {
      name: c.name, hp: c.hitPoints.current, slot1: c.spellSlots?.level1SpellSlots, pact: c.spellSlots?.pactMagicSlots,
      resources: c.resources.map((r) => r.current), flash: c.actions[0]?.uses?.value, hitDice: c.hitDice?.current,
    };
  });
  const settle = () => wait(1500);

  await page.goto(`http://127.0.0.1:${server.address().port}/popover.html`);
  await settle();
  assert.deepEqual(await state(), { name: 'Bram', hp: 30, slot1: 4, pact: 2, resources: [5, 3], flash: 1, hitDice: 5 });

  // Take damage, cast, spend slots, resources and a use.
  await hp('Take damage', 12);
  await page.evaluate(() => castSpell('Bless', 1));
  await page.evaluate(() => { adjustSpellSlot(3, true); });
  await answer('Use', 2);
  await page.evaluate(() => { adjustResource('Ki'); });
  await answer('Use', 3);
  await page.evaluate(() => { adjustResource('Rage'); });
  await answer('Use', 1);
  await page.evaluate(() => useAction('Flash'));
  const hurt = await state();
  assert.equal(hurt.hp, 18);
  assert.equal(hurt.slot1, 3);
  assert.deepEqual(hurt.resources, [2, 2]);
  assert.equal(hurt.flash, 0);

  // Kept when switching away and back, and when the popover is reopened.
  await page.evaluate(() => switchToCharacter('b2'));
  await wait(400);
  assert.equal((await state()).name, 'Bea');
  await page.evaluate(() => switchToCharacter('b1'));
  await wait(400);
  assert.deepEqual(await state(), hurt);
  await page.reload();
  await settle();
  assert.deepEqual(await state(), hurt);

  // Another device (nothing in localStorage) picks up the same state from the cloud.
  await wait(2500); // saves reach the cloud 2 s after the last change
  assert.ok(await page.evaluate(() => JSON.parse(sessionStorage.getItem('cloud_b1') || '{}').owlcloud), 'saved to the cloud');
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('owlcloud_')) localStorage.removeItem(key); });
  await page.reload();
  await settle();
  assert.deepEqual(await state(), hurt);

  // A short rest brings back short-rest things; a long rest brings back the rest.
  await page.evaluate(() => { takeShortRest(); });
  await answer('Rest');
  const short = await state();
  assert.equal(short.hp, 18);
  assert.equal(short.flash, 1);
  await page.evaluate(() => { takeLongRest(); });
  await answer('Rest');
  // It offers to choose the spells next, and goes there.
  assert.equal(await page.evaluate(() => document.querySelector('.cc-offer-prepare .cc-modal-title').textContent), 'Prepare spells?');
  await answer('Prepare spells');
  assert.ok(await page.evaluate(() => !!document.querySelector('#sheet-content .cc-preparing')));
  await page.evaluate(() => document.querySelector('#sheet-content .cc-prepare-done').click());
  const long = await state();
  assert.equal(long.hp, 30);
  assert.equal(long.slot1, 4);
  assert.deepEqual(long.resources, [5, 3]);

  // Levelling up in DiceCloud starts the character fresh.
  await hp('Take damage', 5);
  assert.equal((await state()).hp, 25);
  await page.evaluate(() => { localStorage.testLevel = 6; });
  await page.reload();
  await settle();
  assert.equal((await state()).hp, 30);

  // So does "Fetch".
  await hp('Take damage', 5);
  await page.evaluate(() => { handleFetchCharacter(); });
  await answer('Load it again');
  await wait(800);
  assert.equal((await state()).hp, 30);

  // Rolls from the buttons, without Dice+: worked out here, with the whole bonus once.
  const chat = () => page.evaluate(() => (window.room['com.owlcloud.chat/messages'] || []).at(-1));
  const click = async (tab, text) => {
    await page.evaluate((t, x) => {
      [...document.querySelectorAll(`#${t} button`)].find((b) => b.textContent.startsWith(x)).click();
    }, tab, text);
    await wait(50);
    return chat();
  };
  await page.evaluate(() => { Math.random = () => 0.5; }); // 11 on a d20, 7 on a d12, 4 on a d6
  let said = await click('actions-content', 'Attack +7');
  assert.equal(said.text, `Bram's "Old" Axe Attack (+7): 18`);
  assert.match(said.details, /^2d20kh1\+7 = 18\nRolled with advantage\n2d20: 11, \(11\)$/);
  said = await click('actions-content', 'Damage');
  assert.equal(said.text, `Bram's "Old" Axe Damage: 15`);
  said = await click('spells-content', 'Attack +7');
  assert.equal(said.text, 'Eldritch "Ray" Attack (+7): 18');
  said = await click('spells-content', 'Damage');
  assert.equal(said.text, 'Eldritch "Ray" Damage: 16');
  assert.equal(await page.evaluate(() => window.__xss), undefined, 'descriptions are text');
  if (process.env.CC_SHOT) {
    await page.setViewport({ width: 400, height: 600 });
    await page.evaluate(() => {
      document.querySelector('.tab-button[data-tab="actions"]').click();
      document.querySelectorAll('#actions-content .feature-header').forEach((el) => el.click());
    });
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-actions.png` });
  }

  // With Dice+: its result counts, sent once Dice+ has said it is there.
  await page.evaluate(() => { window.dicePlus = true; roller.askReady(); }); // eslint-disable-line no-undef
  await page.evaluate(() => rollAbilityCheck('STR', 5));
  said = await chat();
  assert.equal(said.text, 'STR Check (+5): 17');
  assert.equal(await page.evaluate(() => window.requested), '1d20+5');
  await page.evaluate(() => { window.dicePlus = false; });

  // Temporary HP goes first; at 0 HP death saves are rolled and counted, and healing ends them.
  await page.evaluate(() => { currentCharacter.temporaryHP = 5; }); // eslint-disable-line no-undef
  await hp('Take damage', 8);
  assert.equal((await state()).hp, 27);
  await hp('Take damage', 27);
  assert.equal((await state()).hp, 0);
  await page.evaluate(() => { roller = OwlDice.createRoller(OBR, 'test'); }); // eslint-disable-line no-undef
  said = await click('stats-content', 'Roll Death Save');
  assert.equal(said.text, 'Death Save: 11. Success (successes 1/3, failures 0/3)');
  assert.match(said.details, /2d20kh1.*\n?.*advantage/, 'with the advantage an effect gives');
  if (process.env.CC_SHOT) {
    await page.evaluate(() => document.querySelector('.tab-button[data-tab="stats"]').click());
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-down.png` });
  }
  await page.reload();
  await settle();
  assert.match(await page.evaluate(() => document.getElementById('stats-content').textContent.replace(/\s+/g, ' ')), /Successes 1 Failures 0/);
  await hp('Heal', 4);
  assert.equal((await state()).hp, 4);
  assert.doesNotMatch(await page.evaluate(() => document.getElementById('stats-content').textContent), /Death Saves/);

  // The standard view: one sheet, with the old tabs behind a setting.
  await page.evaluate(() => { currentCharacter.temporaryHP = 0; takeLongRest(); }); // eslint-disable-line no-undef
  await answer('Rest');
  await answer('Not now');
  const sheetText = (selector) => page.evaluate((s) => [...document.querySelectorAll(`#sheet-content ${s}`)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), selector);
  const press = async (row, button) => {
    await page.evaluate((name, text) => {
      const el = [...document.querySelectorAll('#sheet-content .cc-action, #sheet-content .cc-resource')]
        .find((e) => (e.querySelector('.cc-action-name, .cc-resource-name')?.textContent || '').startsWith(name));
      [...el.querySelectorAll('button')].find((b) => b.textContent === text).click();
    }, row, button);
    await wait(80);
  };
  const resource = async (name) => (await sheetText('.cc-resource')).find((r) => r.startsWith(name))?.match(/(\d+) \/ (\d+)/).slice(1).map(Number);
  assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('sheet-mode'), document.querySelector('.tab-content.active').id]), [true, 'tab-sheet']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.tab-button')].filter((b) => b.offsetParent).map((b) => b.textContent)),
    ['Settings', 'Play', 'Quick Actions', 'Abilities', 'Skills', 'Switches', 'Resources', 'Features', 'Spells', 'Inventory', 'Notes']);
  // Quick Actions: closed at first, opened by its button or its tab.
  const quick = () => page.evaluate(() => [document.querySelector('.cc-quick-toggle').getAttribute('aria-expanded'), !!document.querySelector('.cc-quick-list').offsetParent]);
  assert.deepEqual(await quick(), ['false', false]);
  await page.evaluate(() => document.querySelector('.cc-quick-toggle').click());
  assert.deepEqual(await quick(), ['true', true]);
  await page.evaluate(() => document.querySelector('.cc-quick-toggle').click());
  await page.evaluate(() => [...document.querySelectorAll('.tab-jump')].find((b) => b.textContent === 'Quick Actions').click());
  assert.deepEqual(await quick(), ['true', true]);
  assert.deepEqual(await sheetText('.cc-quick-list .cc-action-name'), ['Axe', 'Unarmed Strike', 'Improvised Weapon', 'Grapple', 'Shove']);
  assert.ok((await sheetText('.cc-stat')).includes('Spell DC15'));
  assert.deepEqual(await sheetText('.cc-item'), ['Ropex2Weight10 lbFifty feet.']);
  assert.deepEqual(await page.evaluate(() => { const r = document.querySelector('#sheet-content .cc-item'); const c = document.querySelector('.container').getBoundingClientRect(); return [r.offsetHeight > 15, r.getBoundingClientRect().bottom < c.bottom]; }), [true, true]);
  assert.ok(!(await sheetText('.cc-resource')).some((r) => /Death Save/.test(r)), 'death saves are no slots');

  // Slots, a feat's own slot and Lay on Hands can all be spent; each is kept apart.
  await press('Fey Touched', '−');
  await press('Lay on Hands', '−');
  assert.deepEqual([await resource('Fey'), await resource('Level 1'), await resource('Lay')], [[0, 1], [4, 4], [24, 25]]);

  // Casting: the slot is picked, the damage grows with it, and the dialog stays for the roll.
  await page.evaluate(() => { Math.random = () => 0.5; });
  await press('Fireball', 'Cast');
  assert.match(await page.evaluate(() => document.querySelector('.cc-modal').textContent), /DEX DC 15 save.*3d6 fire/);
  await page.evaluate(() => { const s = document.querySelector('.cc-modal select'); s.value = '1'; s.dispatchEvent(new Event('change')); });
  if (process.env.CC_SHOT) await page.screenshot({ path: `${process.env.CC_SHOT}/owl-cast.png` });
  await answer('Cast');
  said = await chat();
  assert.equal(said.text, 'Casts Fireball (Level 1 Spell at level 3)');
  assert.match(said.details, /Pact Magic slot used, 1 left[\s\S]*Save: DEX DC 15/);
  await answer('5d6 fire');
  assert.equal((await chat()).text, 'Fireball Fire Damage: 20');
  await answer('Done');
  assert.deepEqual([await resource('Pact'), (await state()).pact], [[1, 2], 1]);

  // A spell with its own uses, and an action that costs ki.
  await press('Misty Step', 'Cast');
  await press('Misty Step', 'Cast');
  assert.match((await page.evaluate(() => window.notices.at(-1))), /No uses of Misty Step left/);
  await press('Flurry', 'Use');
  assert.equal((await chat()).text, 'Uses Flurry (Ki: 3/5 left)');
  await press('Axe', 'Roll');
  await answer('Attack +7 (Adv)');
  assert.equal((await chat()).text, 'Axe Attack (+7): 18');
  await answer('Done');
  await page.evaluate(() => document.querySelector('#sheet-content .cc-skill').click());
  await wait(80);
  assert.match((await chat()).details, /Rolled with advantage/);
  await press('Unarmed Strike', 'Roll');
  await page.evaluate(() => document.querySelector('.cc-modal .cc-modal-attack').click());
  await wait(80);
  assert.match((await chat()).text, /^Unarmed Strike Attack \([+-]\d+\): -?\d+$/);
  await page.evaluate(() => document.querySelector('.cc-modal .cc-modal-damage').click());
  await wait(80);
  assert.match((await chat()).text, /^Unarmed Strike Bludgeoning Damage: \d+$/);
  await answer('Done');
  await page.evaluate(() => document.querySelector('[data-id="quick-grapple"] .cc-btn-do').click());
  await wait(80);
  assert.match((await chat()).text, /^Grapple \(Athletics\) \([+-]\d+\): -?\d+$/);

  // What an action gives goes on the sheet.
  await press('Recover', 'Use');
  assert.match(await page.evaluate(() => document.querySelector('.cc-modal').textContent), /Level 1 spell slot \(4\/4\).*Level 3 spell slot \(1\/2\)/);
  assert.equal(await page.evaluate(() => document.querySelector('.cc-modal-choice').disabled), true, 'nothing to recover there');
  await answer('Level 3');
  await wait(100);
  assert.equal(await page.evaluate(() => window.notices.at(-1)), 'Recover: Level 3 slots 2/2');
  await press('Brace', 'Use');
  await wait(100);
  assert.equal(await page.evaluate(() => currentCharacter.temporaryHP), 8); // eslint-disable-line no-undef
  await page.evaluate(() => { currentCharacter.hitPoints.current = 20; currentCharacter.temporaryHP = 0; }); // eslint-disable-line no-undef
  await press('Wind', 'Roll');
  await wait(100);
  assert.deepEqual([(await state()).hp, await page.evaluate(() => window.notices.at(-1))], [27, 'Wind: HP 27/30']);
  await page.evaluate(() => { currentCharacter.hitPoints.current = 30; currentCharacter.spellSlots.pactMagicSlots = 1; }); // eslint-disable-line no-undef
  assert.ok((await sheetText('.cc-action-note')).includes('IdealsRing every bell.'));
  // The old tabs' Use does the same.
  await page.evaluate(() => { currentCharacter.temporaryHP = 0; return useAction('Brace'); }); // eslint-disable-line no-undef
  assert.equal(await page.evaluate(() => currentCharacter.temporaryHP), 8); // eslint-disable-line no-undef
  await page.evaluate(() => { currentCharacter.temporaryHP = 0; }); // eslint-disable-line no-undef

  // Switches and spells to prepare, flipped here; armor class follows.
  const tick = (name) => page.evaluate((n) => [...document.querySelectorAll('#sheet-content .cc-switch')]
    .find((r) => r.textContent.startsWith(n)).querySelector('input').click(), name);
  const ac = () => page.evaluate(() => currentCharacter.armorClass); // eslint-disable-line no-undef
  const spellNames = () => sheetText('.cc-action-spell .cc-action-name');
  assert.equal(await ac(), 10);
  assert.ok(!(await spellNames()).includes('Shield'));
  await tick('Barkskin');
  await wait(100);
  assert.equal(await ac(), 11);
  assert.ok((await sheetText('.cc-stat')).includes('AC11'));
  await page.evaluate(() => document.querySelector('#sheet-content .cc-prepare-start').click());
  await tick('Shield');
  await wait(100);
  assert.ok(await page.evaluate(() => !!document.querySelector('#sheet-content .cc-preparing')), 'still preparing');
  await page.evaluate(() => document.querySelector('#sheet-content .cc-prepare-done').click());
  assert.ok((await spellNames()).includes('Shield'));
  if (process.env.CC_SHOT) {
    await page.evaluate(() => document.querySelector('#sheet-content .cc-switch-list').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-switches.png` });
  }

  // All of it is there after reopening. Hit dice are spent by size; a rest brings the rest back.
  await hp('Set temporary HP', 6);
  await hp('Take damage', 16);
  await page.reload();
  await settle();
  assert.deepEqual([(await state()).hp, await resource('Fey'), await resource('Lay'), await resource('Ki')], [20, [0, 1], [24, 25], [3, 5]]);
  // The switch and the prepared spell are kept, and go back as DiceCloud has them.
  assert.deepEqual([await ac(), (await spellNames()).includes('Shield')], [11, true]);
  await tick('Barkskin');
  await wait(100);
  await page.evaluate(() => document.querySelector('#sheet-content .cc-prepare-start').click());
  await tick('Shield');
  await wait(100);
  await page.evaluate(() => document.querySelector('#sheet-content .cc-prepare-done').click());
  assert.deepEqual([await ac(), (await spellNames()).includes('Shield'), await page.evaluate(() => currentCharacter.sheetChoices.length)], [10, false, 0]); // eslint-disable-line no-undef

  // The same switches on the Roll20 sheet: only once the setting is on, in both directions.
  const fromRoll20 = (lists) => page.evaluate((l) => {
    const cloud = JSON.parse(sessionStorage.getItem('cloud_b1'));
    sessionStorage.setItem('cloud_b1', JSON.stringify({ ...cloud, rollcloud: { state: { lists: { ...cloud.rollcloud?.state?.lists, ...l } } } }));
  }, lists);
  const look = async () => { await page.evaluate(() => checkOthers()); await wait(150); };
  const syncBox = () => page.evaluate(() => [document.getElementById('switch-sync-row').hidden, document.getElementById('switch-sync').checked, document.getElementById('switch-sync-name').textContent]);
  await fromRoll20({ chosen: [['switch', 'bark', true, Date.now() + 500]] });
  await look();
  assert.equal(await ac(), 10, 'off until it is turned on');
  assert.deepEqual(await syncBox(), [false, false, 'Bram']);
  await page.evaluate(() => document.getElementById('switch-sync').click());
  await wait(200);
  assert.equal(await ac(), 11);
  assert.equal(await page.evaluate(() => window.notices.at(-1)), 'From Roll20: Barkskin on');
  if (process.env.CC_SHOT) {
    await page.evaluate(() => { document.querySelector('.tab-button[data-tab="settings"]').click(); document.getElementById('switch-sync-row').scrollIntoView({ block: 'center' }); });
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-sync.png` });
  }
  // Flipped here: later than Roll20's, so it stays, and is there for Roll20 to take.
  await wait(600);
  await tick('Barkskin');
  await look();
  assert.equal(await ac(), 10);
  await wait(2300);
  const mine = await page.evaluate(() => JSON.parse(sessionStorage.getItem('cloud_b1')).owlcloud.state);
  assert.deepEqual([mine.sync[0], mine.chosen.find((c) => c[1] === 'bark')[2]], [true, false]);
  // Kept over a reload, and taken by itself; then turned off from Roll20.
  await page.reload();
  await settle();
  assert.deepEqual([(await syncBox())[1], await ac()], [true, 10]);
  await fromRoll20({ chosen: [['switch', 'bark', true, Date.now()]] });
  await wait(8500);
  assert.equal(await ac(), 11);
  await fromRoll20({ chosen: [['switch', 'bark', false, Date.now()]] });
  await look();
  assert.equal(await ac(), 10);
  await fromRoll20({ switchSync: [false, Date.now()] });
  await look();
  assert.equal((await syncBox())[1], false);
  assert.equal(await page.evaluate(() => currentCharacter.sheetChoices.length), 0); // eslint-disable-line no-undef

  // Sync: HP, slots and resources, after asking which sheet is right.
  await wait(2300);
  const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('cloud_b1')).owlcloud);
  const play = { ...before.play, hp: [13, 30], temp: 4, synced: 0, choices: [['switch', 'bark', true, 'Barkskin']] };
  play.pools = play.pools.map((p) => (p[0] === 'slot1' ? [p[0], p[1], 2, p[3]] : p[1] === 'Ki' ? [p[0], p[1], 1, p[3]] : p));
  const cloudHas = (records) => page.evaluate((r) => {
    sessionStorage.setItem('cloud_b1', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('cloud_b1')), ...r }));
  }, records);
  const keep = await page.evaluate(() => JSON.parse(sessionStorage.getItem('cloud_b1')).rollcloud);
  await cloudHas({ rollcloud: { ...keep, savedAt: Date.now() + 1000, play }, foundcloud: { savedAt: 5, play: { ...before.play, choices: null } } });
  const pressSync = async () => {
    await page.evaluate(() => [...document.querySelectorAll('#sheet-content .cc-rests button')].find((b) => b.textContent === 'Sync').click());
    await wait(150);
    return page.evaluate(() => {
      const box = document.querySelector('.cc-sync');
      return box && { from: box.querySelector('input:checked').value, rows: [...box.querySelectorAll('table > tbody > tr')].map((tr) => [...tr.children].map((c) => c.textContent)) };
    });
  };
  const asked = await pressSync();
  assert.equal(asked.from, 'rollcloud');
  const hpNow = `${before.play.hp[0]}/30`;
  assert.deepEqual(asked.rows.find((r) => r[0] === 'Hit points'), ['Hit points', hpNow, '13/30', hpNow]);
  assert.deepEqual(asked.rows.find((r) => r[0] === 'Barkskin'), ['Barkskin', 'off', 'on', 'not there']);
  if (process.env.CC_SHOT) await page.screenshot({ path: `${process.env.CC_SHOT}/sync-owl.png` });
  await page.evaluate(() => document.querySelector('.cc-sync-all').click());
  await wait(300);
  assert.deepEqual([(await state()).hp, (await state()).slot1, await resource('Ki'), await ac(), await page.evaluate(() => currentCharacter.temporaryHP)], [13, 2, [1, 5], 11, 4]); // eslint-disable-line no-undef
  const sent = await page.evaluate(() => JSON.parse(sessionStorage.getItem('cloud_b1')).shared);
  assert.deepEqual([sent.from, sent.play.hp[0]], ['rollcloud', 13]);
  assert.equal(await pressSync(), null, 'nothing left to ask: the closed sheets take it when they open');
  assert.match(await page.evaluate(() => window.notices.at(-1)), /is the same on Owlbear Rodeo and Roll20 and Foundry VTT/);
  // Sent from Foundry while this one is open; taken once, also over a reload.
  await cloudHas({ shared: { at: sent.at + 5, from: 'foundcloud', play: { ...before.play, choices: null } } });
  await look();
  assert.deepEqual([(await state()).hp, await ac()], [before.play.hp[0], 11], 'Foundry has no switches');
  await hp('Take damage', 1);
  await page.reload();
  await settle();
  assert.equal((await state()).hp, before.play.hp[0] - 1);
  await hp('Heal', 1);
  await hp('Set temporary HP', before.play.temp);
  await tick('Barkskin');
  await page.evaluate(() => { Math.random = () => 0.5; takeShortRest(); });
  await page.waitForSelector('.cc-modal');
  await page.evaluate(() => { document.querySelectorAll('.cc-modal input')[1].value = '2'; }); // the d8s
  await answer('Rest');
  assert.deepEqual([(await state()).hp, await resource('d8'), await resource('d10'), await resource('Ki'), await resource('Lay')], [30, [1, 3], [2, 2], [5, 5], [24, 25]]);
  await page.evaluate(() => { takeLongRest(); });
  await answer('Rest');
  await answer('Not now');
  assert.deepEqual([await resource('Fey'), await resource('Lay'), (await state()).hitDice], [[1, 1], [25, 25], 5]);
  // The table's house rule from the Roll20 sheet: a long rest brings back every hit die.
  await page.evaluate(() => { Math.random = () => 0.5; takeShortRest(); });
  await page.waitForSelector('.cc-modal');
  await page.evaluate(() => {
    const inputs = document.querySelectorAll('.cc-modal input');
    inputs[0].value = '2'; // the d10s
    inputs[1].value = '2'; // the d8s
  });
  await answer('Rest');
  assert.deepEqual([await resource('d8'), await resource('d10')], [[1, 3], [0, 2]]);
  await page.evaluate(() => { currentCharacter.houseRules = { longRestHitDice: 'all' }; takeLongRest(); }); // eslint-disable-line no-undef
  await page.waitForSelector('.cc-modal');
  assert.match(await page.evaluate(() => document.querySelector('.cc-modal').textContent), /all of the hit dice/);
  await answer('Rest');
  await answer('Not now');
  assert.deepEqual([await resource('d8'), await resource('d10'), (await state()).hitDice], [[3, 3], [2, 2], 5]);
  if (process.env.CC_SHOT) {
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-sheet.png` });
    await page.evaluate(() => [...document.querySelectorAll('.tab-jump')].find((b) => b.textContent === 'Spells').click());
    await wait(200);
    await page.screenshot({ path: `${process.env.CC_SHOT}/owl-spells.png` });
  }

  // The setting brings the tabs back, and it stays so.
  await page.evaluate(() => document.getElementById('use-old-tabs').click());
  assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('sheet-mode'), document.querySelector('.tab-content.active').id]), [false, 'tab-stats']);
  await page.reload();
  await settle();
  assert.equal(await page.evaluate(() => document.body.classList.contains('sheet-mode')), false);
  await page.evaluate(() => document.getElementById('use-old-tabs').click());
  assert.equal(await page.evaluate(() => document.body.classList.contains('sheet-mode')), true);

  // A character DiceCloud's data is missing for shows on the old tabs.
  await page.evaluate(() => switchToCharacter('b2'));
  assert.equal(await page.evaluate(() => document.body.classList.contains('sheet-mode')), false);
  await page.evaluate(() => switchToCharacter('b1'));
  assert.equal(await page.evaluate(() => document.querySelector('.tab-content.active').id), 'tab-sheet');
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  // A spell with no slots of its own level left uses Pact Magic.
  await page.evaluate(() => { currentCharacter.spellSlots.level1SpellSlots = 0; }); // eslint-disable-line no-undef
  await page.evaluate(() => castSpell('Bless', 1));
  assert.equal((await state()).pact, 1);

  // A switch the server refuses goes back to the character that was showing.
  await page.evaluate(() => { const real = window.fetch; window.fetch = async (url, o) => (o?.method === 'POST' ? new Response('{}', { status: 500 }) : real(url, o)); });
  await page.evaluate(() => switchToCharacter('b2'));
  assert.equal((await state()).name, 'Bram');

  // Traits offer to change a d20: here Halfling Luck, over the dialog already open.
  await page.evaluate(() => { currentCharacter.race = 'Halfling'; Math.random = () => 0; adjustHP(); }); // eslint-disable-line no-undef
  await page.waitForSelector('.cc-modal');
  await page.evaluate(() => rollSkillCheck('Stealth', 3));
  await page.waitForFunction(() => document.querySelectorAll('.cc-modal').length === 2, { timeout: 3000 });
  assert.match(await page.evaluate(() => [...document.querySelectorAll('.cc-modal')].at(-1).textContent), /Stealth \(\+3\): the d20 showed 1\..*Halfling Luck: reroll the 1/);
  await page.evaluate(() => { Math.random = () => 0.5; [...document.querySelectorAll('.cc-modal button')].find((b) => b.textContent.startsWith('Halfling Luck')).click(); });
  await page.waitForFunction(() => window.notices.at(-1)?.includes('after Halfling Luck'), { timeout: 3000 });
  assert.equal(await page.evaluate(() => window.notices.at(-1)), 'Stealth (+3): 14 after Halfling Luck');
  assert.match(await page.evaluate(() => document.querySelector('.cc-modal').textContent), /Hit Points/, 'the HP dialog is still open');
  // Escape closes only the dialog on top.
  await page.evaluate(() => rollSkillCheck('Stealth', 3).then(() => {})); // 11: nothing to offer
  await page.evaluate(() => { Math.random = () => 0; return rollSkillCheck('Stealth', 3); });
  await page.waitForFunction(() => document.querySelectorAll('.cc-modal').length === 2, { timeout: 3000 });
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.cc-modal').length), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.cc-modal').length), 0);
  await page.evaluate(() => { currentCharacter.race = 'Elf'; }); // eslint-disable-line no-undef

  // A Bardic Inspiration die a bard gave: noted on the play bar, offered after a roll, then gone.
  await page.evaluate(() => [...document.querySelectorAll('.cc-stat-button')].find((b) => b.textContent.startsWith('Inspired')).click());
  await page.waitForSelector('.cc-modal');
  await page.evaluate(() => [...document.querySelectorAll('.cc-modal button')].find((b) => b.textContent === 'd8').click());
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('owlcloud_state_') && k.endsWith('b1')))).state.inspiration)), 'd8');
  assert.match(await page.evaluate(() => [...document.querySelectorAll('.cc-stat-button')].find((b) => b.textContent.startsWith('Inspired')).textContent), /d8/);
  await page.evaluate(() => { Math.random = () => 0.5; return rollSkillCheck('Stealth', 3); }); // 11, and 5 on the d8
  await page.waitForSelector('.cc-modal');
  await page.evaluate(() => [...document.querySelectorAll('.cc-modal button')].find((b) => b.textContent.startsWith('Bardic Inspiration')).click());
  await page.waitForFunction(() => window.notices.at(-1)?.includes('after Bardic Inspiration'), { timeout: 3000 });
  assert.equal(await page.evaluate(() => window.notices.at(-1)), 'Stealth (+3): 19 after Bardic Inspiration');
  assert.equal(await page.evaluate(() => currentCharacter.inspirationDie), undefined); // eslint-disable-line no-undef

  // The sheet fills Owlbear's window, and shares it with the chat window.
  assert.equal(await page.evaluate(() => window.heights.sheet), 810);
  await page.evaluate(() => { window.viewportHeight = 700; localStorage.setItem('owlcloud-chat-open', '1'); return fitPanels(); }); // eslint-disable-line no-undef
  assert.deepEqual(await page.evaluate(() => [window.heights.sheet, window.heights['com.owlcloud.chat']]), [300, 299]); // the sheet stops at 300
  await page.evaluate(() => { localStorage.removeItem('owlcloud-chat-open'); return fitPanels(); }); // eslint-disable-line no-undef

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(await page.evaluate(() => window.__errors), []);

  // The chat window: rolls with the character's numbers, and shows everyone's messages as text.
  const chatPage = await browser.newPage();
  chatPage.on('pageerror', (e) => pageErrors.push(e.message));
  await chatPage.goto(`http://127.0.0.1:${server.address().port}/chat.html`);
  await wait(300);
  const shown = async (text) => {
    await chatPage.evaluate((t) => { chatInput.value = t; return sendChatMessage(); }, text); // eslint-disable-line no-undef
    await chatPage.evaluate(() => showNewMessages(window.room)); // eslint-disable-line no-undef
    return chatPage.evaluate(() => [...document.querySelectorAll('.chat-message-text')].map((e) => e.textContent));
  };
  await chatPage.evaluate(() => { Math.random = () => 0.5; });
  assert.equal((await shown('!roll 1d20 + {CHA} persuasion')).at(-1), 'persuasion: 1d20+4 = 15');
  assert.deepEqual((await shown('HP <5 & > 3')).at(-1), 'HP <5 & > 3');
  assert.deepEqual((await shown('!r 2d6 *')).at(-1), 'Invalid dice formula: 2d6 *');
  assert.equal(await page.evaluate(() => document.getElementById('open-chat-window-btn').textContent.trim()), 'Close Chat Window');
  assert.deepEqual(pageErrors, []);
});
