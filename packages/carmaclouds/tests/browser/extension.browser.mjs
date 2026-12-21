/**
 * The built Chrome extension against a fake Supabase server: RollCloud's cloud
 * character cards, the Roll20 sheet, kept HP, HP from another device, removing
 * characters, deleting all data, and the forgot-password link.
 *
 * Run with `npm run test:browser` after `npm run build`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {
  closeBrowser, copyExtension, launchOptions, removeDir, skipReason, stopServer, tempDir, wait, waitFor,
} from './browser.js';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'bob', role: 'authenticated', exp: 9999999999 })}.sig`;
const EVIL_NAME = 'Bea <img src=x id=injected>';

const v = (value, total) => ({ value, total: total ?? value });
const rawCharacter = (id, name, cls, hp) => ({
  creature: { _id: id, name },
  variables: {
    strength: v(14), dexterity: v(12), constitution: v(13), intelligence: v(10), wisdom: v(10), charisma: v(16),
    hitPoints: v(hp, hp), armor: v(15), proficiencyBonus: v(3), speed: v(30), level: v(5), stealth: v(1),
  },
  properties: [
    { _id: `${id}c`, type: 'class', name: cls, level: 5 },
    { _id: `${id}r`, type: 'folder', name: 'Race', tags: ['race'] },
    { _id: `${id}h`, type: 'attribute', attributeType: 'healthBar', variableName: 'hitPoints', name: 'Hit Points', value: hp, total: hp },
    { _id: `${id}s`, type: 'attribute', attributeType: 'spellSlot', name: '1st', variableName: 'slotLevel1', spellSlotLevel: { value: 1 }, value: 4, total: 4 },
    { _id: `${id}sl`, type: 'spellList', name: 'Spells', ability: 'charisma', dc: { value: 14 }, attackRollBonus: { value: 6 }, maxPrepared: { value: 4 } },
    {
      _id: `${id}m`, type: 'spell', name: 'Magic Missile', level: 1, prepared: true, school: 'evocation', castingTime: 'action', range: '120 feet',
      duration: 'Instantaneous', verbal: true, somatic: true, material: '', parent: { id: `${id}sl` }, ancestors: [{ id: `${id}sl` }],
      description: { text: 'Three darts.' },
    },
    { _id: `${id}p`, type: 'item', name: 'Potion of Healing', quantity: 3, weight: 0.5 },
    { _id: `${id}a`, type: 'item', name: 'Shield', quantity: 1, equipped: false },
    {
      _id: `${id}ae`, type: 'effect', operation: 'add', stats: ['armor'], amount: { calculation: '2', value: 2 },
      ancestors: [{ id: `${id}a` }], inactive: true, deactivatedByAncestor: true,
    },
    { _id: `${id}st`, type: 'skill', skillType: 'skill', variableName: 'stealth', name: 'Stealth', ability: 'dexterity', value: 1, proficiency: 0 },
    {
      _id: `${id}ad`, type: 'effect', operation: 'disadvantage', stats: ['stealth'],
      ancestors: [{ id: `${id}a` }], inactive: true, deactivatedByAncestor: true,
    },
    // What actions give, a switch, a spell to prepare and a note
    { _id: `${id}sp`, type: 'attribute', attributeType: 'resource', variableName: 'sorceryPoints', name: 'Sorcery Points', value: 5, total: 5, reset: 'longRest' },
    { _id: `${id}fm`, type: 'attribute', attributeType: 'spellSlot', variableName: 'fontOfMagic1', name: 'Made', spellSlotLevel: { value: 1 }, value: 0, total: 0 },
    {
      _id: `${id}ms`, type: 'action', name: 'Make Slot', actionType: 'bonus',
      resources: { attributesConsumed: [{ _id: `${id}msc`, variableName: 'sorceryPoints', quantity: { calculation: '[2, 3][pick]', value: 3 } }] },
    },
    { _id: `${id}mb`, type: 'branch', branchType: 'index', condition: { calculation: 'pick', value: 2 }, inactive: true, deactivatedByAncestor: true, parent: { id: `${id}ms` }, ancestors: [{ id: `${id}ms` }] },
    {
      _id: `${id}mg`, type: 'adjustment', target: 'self', operation: 'increment', stat: 'fontOfMagic1', amount: { calculation: '-1', value: -1 },
      inactive: true, deactivatedByAncestor: true, parent: { id: `${id}mb` }, ancestors: [{ id: `${id}ms` }, { id: `${id}mb` }],
    },
    { _id: `${id}sw`, type: 'action', name: 'Second Wind', actionType: 'bonus', uses: { calculation: '1', value: 1 }, usesUsed: 0, reset: 'shortRest' },
    {
      _id: `${id}sd`, type: 'damage', target: 'self', damageType: 'healing', amount: { calculation: '1d4 + 2', value: '1d4 + 2' },
      inactive: true, deactivatedByAncestor: true, parent: { id: `${id}sw` }, ancestors: [{ id: `${id}sw` }],
    },
    { _id: `${id}tg`, type: 'toggle', name: 'Barkskin', showUI: true, disabled: true, deactivatedBySelf: true, inactive: true },
    {
      _id: `${id}te`, type: 'effect', operation: 'add', stats: ['armor'], amount: { calculation: '1', value: 1 },
      inactive: true, deactivatedByToggle: true, deactivatingToggleId: `${id}tg`, parent: { id: `${id}tg` }, ancestors: [{ id: `${id}tg` }],
    },
    { _id: `${id}bn`, type: 'spell', name: 'Bane', level: 1, prepared: false, deactivatedBySelf: true, inactive: true, parent: { id: `${id}sl` }, ancestors: [{ id: `${id}sl` }] },
    { _id: `${id}nt`, type: 'note', name: 'Ideals', summary: { text: 'Ring every bell.', value: 'Ring every bell.' } },
    // For the house rules: ammunition, coins and spent hit dice
    { _id: `${id}ar`, type: 'item', name: 'Arrows', quantity: 20, weight: 0.05 },
    { _id: `${id}gp`, type: 'item', name: 'Gold Pieces', quantity: 100, weight: 0.02 },
    {
      _id: `${id}lb`, type: 'action', name: 'Longbow', actionType: 'action', attackRoll: { calculation: '5', value: 5 },
      resources: { attributesConsumed: [], itemsConsumed: [{ _id: `${id}lbu`, itemId: `${id}ar`, itemName: 'Arrows', quantity: { value: 1 }, available: 20 }] },
    },
    { _id: `${id}hd`, type: 'attribute', attributeType: 'hitDice', variableName: 'd8HitDice', name: 'Hit Dice', hitDiceSize: 'd8', total: 5, value: 2, damage: 3 },
    { _id: `${id}ab`, type: 'action', name: 'Shield Bash', actionType: 'action', attackRoll: { calculation: '5', value: 5 }, ancestors: [{ id: `${id}a` }], inactive: true, deactivatedByAncestor: true },
  ],
});

function fakeSupabase() {
  const state = {
    rows: [['b1', 'Bram', 'Bard', 30], ['b2', EVIL_NAME, 'Monk', 22]].map(([id, name, cls, hp], i) => ({
      dicecloud_character_id: id, character_name: name, level: 5, class: cls, race: 'Elf',
      updated_at: `2026-01-0${i + 1}T00:00:00Z`, raw_dicecloud_data: rawCharacter(id, name, cls, hp), supabase_user_id: 'bob',
    })),
    deleted: false,
    published: [],
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => {
      const headers = {
        'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
        'access-control-allow-methods': '*', 'content-type': 'application/json',
      };
      if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
      const signedIn = (req.headers.authorization || '').includes(JWT);
      let out = [];
      if (req.url.includes('/auth/v1/')) {
        out = {
          access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 1e6, expires_at: 9999999999,
          user: { id: 'bob', is_anonymous: true, aud: 'authenticated' }, id: 'bob',
        };
      } else if (req.url.includes('delete-my-data')) {
        state.rows = []; state.deleted = true; out = { success: true };
      } else if (req.url.includes('/rpc/save_live_state')) {
        const { p_dicecloud_character_id: id, p_app: app, p_state: record } = JSON.parse(body);
        const row = signedIn && state.rows.find((r) => r.dicecloud_character_id === id);
        if (row) row.live_state = { ...row.live_state, [app]: record };
        out = !!row;
      } else if (req.url.includes('clouds_characters') && req.method === 'GET' && req.url.includes('dicecloud_character_id=eq.')) {
        out = signedIn ? state.rows.filter((r) => req.url.includes(`dicecloud_character_id=eq.${r.dicecloud_character_id}&`)) : [];
        if (req.url.includes('select=chosen:')) {
          const owl = (r) => r.live_state?.owlcloud?.state;
          out = out.map((r) => ({
            chosen: owl(r)?.chosen ?? null, sync: owl(r)?.sync ?? null, foundryChosen: r.live_state?.foundcloud?.state?.chosen ?? null, foundrySync: null, sharedAt: r.live_state?.shared?.at ?? null,
            savedAt: r.live_state?.rollcloud?.savedAt ?? null, offered: r.live_state?.rollcloud?.play?.hp ?? null,
          }));
        }
      } else if (req.url.includes('clouds_characters?') && req.method === 'PATCH') {
        if (signedIn) state.published.push(JSON.parse(body));
      } else if (req.url.includes('clouds_characters') && req.method === 'GET') {
        out = signedIn ? state.rows : [];
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify(out));
    });
  });
  return { server, state };
}

test('extension: RollCloud cards, sheet, kept HP, remove, delete all', { skip: skipReason() ?? false, timeout: 120000 }, async (t) => {
  const { server, state } = fakeSupabase();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const extDir = tempDir('ext');
  const profile = tempDir('profile');
  const ext = copyExtension(path.join(extDir, 'ext'), base);
  const browser = await puppeteer.launch(launchOptions({ pipe: true, enableExtensions: [ext], userDataDir: profile }));
  // One clean-up, in order: browser first, then the server and the folders it used.
  t.after(async () => {
    await closeBrowser(browser);
    stopServer(server);
    removeDir(profile);
    removeDir(extDir);
  });

  const pageErrors = [];
  const swTarget = await browser.waitForTarget((target) => target.type() === 'service_worker');
  const extensionId = new URL(swTarget.url()).host;
  const sw = await swTarget.worker();
  await sw.evaluate(() => chrome.storage.local.set({ diceCloudToken: 'x' }));

  const open = async (page) => {
    const tab = await browser.newPage();
    tab.on('pageerror', (e) => pageErrors.push(`${page}: ${e.message}`));
    tab.on('dialog', (d) => d.accept());
    await tab.goto(`chrome-extension://${extensionId}/${page}`);
    return tab;
  };
  const stored = () => sw.evaluate(async () => {
    const r = await chrome.storage.local.get(['carmaclouds_characters', 'activeCharacterId']);
    return { active: r.activeCharacterId, characters: (r.carmaclouds_characters || []).map((c) => ({ id: c.id, hp: c.rollcloud?.hitPoints?.current })) };
  });

  const popup = await open('src/popup/popup.html');
  const showTab = async (name) => {
    await waitFor(() => popup.evaluate((n) => !!document.querySelector(`[data-tab="${n}"]`), name), { what: `${name} tab` });
    await popup.evaluate((n) => document.querySelector(`[data-tab="${n}"]`).click(), name);
  };
  const cards = () => popup.evaluate(() => [...document.querySelectorAll('#pushedCharactersList > div')]
    .map((c) => c.querySelector('h4')?.textContent || ''));

  // A guest session, as the service worker makes before anyone signs in.
  await popup.evaluate(() => window.supabaseClient.auth.signInAnonymously());
  assert.equal(await popup.evaluate(async () => (await window.supabaseClient.auth.getSession()).data.session?.user?.is_anonymous), true);
  // The guest session the extension keeps (no email) is not being signed in: the
  // account screen offers the sign-in form, not "Signed in as" and Sign Out.
  await waitFor(() => popup.evaluate(() => document.getElementById('supabase-logged-in-view')?.classList.contains('hidden')
    && !document.getElementById('supabase-login-view')?.classList.contains('hidden')), { what: 'sign-in form for a guest' });

  // The sign-in form offers a way back in.
  const forgot = await popup.evaluate(() => document.getElementById('forgot-password-link')?.getAttribute('href'));
  assert.equal(forgot, 'https://carmaclouds.com/reset-password');

  await showTab('rollcloud');
  const names = await waitFor(async () => { const c = await cards(); return c.length === 2 && c; }, { what: 'two cloud characters' });
  assert.ok(names.some((n) => n.includes('Bram')));
  assert.ok(names.some((n) => n.includes(EVIL_NAME)), 'the odd name is shown as text');
  assert.equal(await popup.evaluate(() => document.querySelectorAll('#injected').length), 0);

  // The Roll20 sheet opens on the active character.
  const sheetName = async () => {
    const sheet = await open('src/popup-sheet.html');
    // The header says "Character Sheet" until the character has loaded.
    const name = await waitFor(() => sheet.evaluate(() => {
      const text = document.getElementById('char-name')?.textContent?.trim();
      return text && !/Character Sheet$/.test(text) && text;
    }), { what: 'sheet name' });
    const injected = await sheet.evaluate(() => document.querySelectorAll('#injected').length);
    await sheet.close();
    return { name, injected };
  };
  const first = await sheetName();
  assert.ok(first.name, 'sheet shows a character');
  assert.equal(first.injected, 0, 'character names are not HTML on the sheet');

  // Switch to the other character.
  await popup.bringToFront();
  const before = (await stored()).active;
  await popup.evaluate(() => {
    const buttons = [...document.querySelectorAll('#pushedCharactersList .use-char-btn')];
    buttons.find((b) => !b.disabled)?.click();
  });
  const after = await waitFor(async () => { const s = await stored(); return s.active && s.active !== before && s.active; }, { what: 'switch' });
  const second = await sheetName();
  assert.notEqual(second.name, first.name);
  assert.equal(second.injected, 0);

  // Hurt the active character, then let a newer cloud copy arrive: HP stays.
  await sw.evaluate(async () => {
    const r = await chrome.storage.local.get(['carmaclouds_characters', 'activeCharacterId']);
    r.carmaclouds_characters.find((c) => c.id === r.activeCharacterId).rollcloud.hitPoints.current = 7;
    await chrome.storage.local.set(r);
  });
  state.rows.forEach((row) => { row.updated_at = '2026-02-02T00:00:00Z'; });
  await popup.reload();
  await showTab('rollcloud');
  await waitFor(async () => (await cards()).length === 2, { what: 'cards after reload' });
  await wait(1000);
  const kept = (await stored()).characters.find((c) => c.id === after);
  assert.equal(kept?.hp, 7, 'HP survives a newer cloud copy');

  // Play on: the sheet saves 12 HP and a spent slot, and the cloud gets them.
  const played = await popup.evaluate(async (id) => {
    const { data } = await chrome.runtime.sendMessage({ action: 'getCharacterData', characterId: id });
    data.hitPoints.current = 12;
    data.spellSlots = { ...data.spellSlots, level1SpellSlots: 1, level1SpellSlotsMax: 4 };
    await chrome.runtime.sendMessage({ action: 'storeCharacterData', data });
    return data.spellSlots;
  }, after);
  assert.ok(played);
  const row = state.rows.find((r) => r.dicecloud_character_id === after);
  await waitFor(() => row.live_state?.rollcloud, { what: 'HP in the cloud' });

  // Another device has only the DiceCloud copy; its sheet opens where we left off.
  await sw.evaluate(async (id) => {
    const r = await chrome.storage.local.get('carmaclouds_characters');
    const entry = r.carmaclouds_characters.find((c) => c.id === id);
    entry.rollcloud = null;
    delete entry.playSavedAt;
    await chrome.storage.local.set(r);
  }, after);
  await sheetName();
  const carried = (await stored()).characters.find((c) => c.id === after);
  assert.equal(carried?.hp, 12, 'HP carries over to another device');

  // The sheet opens on the standard view: the DiceCloud layout, with this device's numbers.
  const sheet = await open('src/popup-sheet.html');
  const slotText = () => sheet.evaluate(() => {
    const row = [...document.querySelectorAll('#ir-sheet-host .cc-resource')].find((r) => /1st/.test(r.textContent));
    return row?.querySelector('.cc-pool-current')?.textContent;
  });
  assert.equal(await waitFor(slotText, { what: 'IR spell slots' }), '1', 'the spent slot shows');
  const look = () => sheet.evaluate(() => ({
    ir: !!document.getElementById('ir-sheet-host')?.offsetParent,
    legacySlots: document.getElementById('spell-slots-container').offsetParent !== null,
  }));
  assert.deepEqual(await look(), { ir: true, legacySlots: false });
  // + gives a slot back, and the sheet saves it.
  await sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-resource')]
    .find((r) => /1st/.test(r.textContent)).querySelector('.cc-btn-adjust[title="Get one back"]').click());
  await waitFor(async () => (await slotText()) === '2', { what: 'slot back' });
  assert.equal(await sheet.evaluate(() => characterData.spellSlots.level1SpellSlots), 2);
  // Cast hands the spell to the legacy sheet. With nothing to roll it takes one of its slots right away.
  const sheetErrors = [];
  sheet.on('pageerror', (e) => sheetErrors.push(e.message));
  await sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action')]
    .find((a) => /Magic Missile/.test(a.textContent)).querySelector('.cc-btn-do').click());
  await waitFor(async () => (await slotText()) === '1', { what: 'the slot the cast took' });
  assert.equal(await sheet.evaluate(() => characterData.spellSlots.level1SpellSlots), 1);
  // Short of slots of its level, it asks how to cast it.
  await sheet.evaluate(() => { characterData.spellSlots.level1SpellSlots = 0; });
  const bodyCount = () => sheet.evaluate(() => document.body.children.length);
  const beforeCast = await bodyCount();
  await sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action')]
    .find((a) => /Magic Missile/.test(a.textContent)).querySelector('.cc-btn-do').click());
  await waitFor(async () => (await bodyCount()) > beforeCast, { what: 'cast dialog' });
  await sheet.evaluate(() => { document.body.lastElementChild.remove(); characterData.spellSlots.level1SpellSlots = 1; });
  assert.deepEqual(sheetErrors, []);

  // Lists: drink a potion's worth back, add a rope, an owl and a note.
  const add = (list, values) => sheet.evaluate((name, vals) => {
    const editor = document.querySelector(`[data-list="${name}"]`);
    editor.querySelector('.cc-btn-add').click();
    const form = document.querySelector(`[data-list="${name}"] .cc-add-form`);
    const inputs = form.querySelectorAll('input, textarea');
    vals.forEach((v, i) => { if (v !== null) inputs[i].value = v; });
    form.requestSubmit();
  }, list, values);
  await waitFor(() => sheet.evaluate(() => !!document.querySelector('[data-list="inventory"] .cc-item-edit')), { what: 'inventory list' });
  await sheet.evaluate(() => [...document.querySelectorAll('[data-list="inventory"] .cc-item-edit')]
    .find((r) => /Potion/.test(r.textContent)).querySelector('button[title="Less quantity"]').click());
  await add('inventory', ['Rope', '2', null, 'Fifty feet']);
  await add('companions', ['Owl', '11', '5', null, 'Talons', '3', '1']);
  await sheet.evaluate(() => [...document.querySelectorAll('[data-list="companions"] .cc-companion')]
    .find((c) => /Owl/.test(c.textContent)).querySelector('button[title="Less hit points"]').click());
  await sheet.evaluate(() => {
    document.querySelector('[data-list="notes"] .cc-btn-add').click();
    const box = document.querySelector('[data-list="notes"] .cc-note textarea');
    box.value = 'Find the bell.';
    box.dispatchEvent(new Event('change'));
  });
  const saved = await waitFor(() => sw.evaluate(async (id) => {
    const { carmaclouds_characters: list } = await chrome.storage.local.get('carmaclouds_characters');
    const s = list.find((c) => c.id === id)?.rollcloud;
    const potion = s?.inventory?.find((i) => i.name === 'Potion of Healing');
    const rope = s?.inventory?.find((i) => i.name === 'Rope');
    const owl = s?.companions?.find((c) => c.name === 'Owl');
    const note = s?.playerNotes?.[0]?.text;
    return potion?.quantity === 2 && rope && owl && note && { potion: [potion.quantity, s.edits.props[potion.id]?.dc.quantity], rope: rope.quantity, owl: owl.hpCurrent, note };
  }, after), { what: 'lists saved' });
  assert.deepEqual(saved, { potion: [2, 3], rope: 2, owl: 4, note: 'Find the bell.' });

  // Equip the shield: AC and its attack follow.
  const ac = () => sheet.evaluate(() => document.getElementById('char-ac').textContent.trim());
  const actionNames = () => sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action-action .cc-action-name')].map((n) => n.textContent));
  const equip = () => sheet.evaluate(() => [...document.querySelectorAll('[data-list="inventory"] .cc-item-edit')]
    .find((r) => /Shield/.test(r.textContent)).querySelector('.cc-toggle').click());
  assert.equal(await ac(), '15');
  await equip();
  await waitFor(async () => (await ac()) === '17' && (await actionNames()).includes('Shield Bash'), { what: 'AC and attack from the shield' });
  assert.equal(await sheet.evaluate(() => characterData.hitPoints.current), 12, 'HP is untouched');
  // It also gives disadvantage on Stealth, which the sheet marks and the roll uses.
  const stealthMark = () => sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-mode-dis')]
    .some((m) => /Stealth/.test(m.closest('.cc-skill, li, div')?.textContent || '')));
  await waitFor(stealthMark, { what: 'Stealth marked Dis' });
  // Owlbear and Foundry get the change from the cloud a moment later.
  await waitFor(() => state.published.some((p) => p.owlcloud_parsed_data?.rollModes?.stealth?.advantage === -1
    && p.foundcloud_parsed_data?.roll_modes?.stealth?.advantage === -1 && p.owlcloud_parsed_data.armorClass === 17), { what: 'sheet changes sent for Owlbear and Foundry', timeout: 15000 });
  // Settings can keep this sheet's changes to Roll20: they get DiceCloud's character again.
  await sheet.evaluate(() => window.showSettingsModal());
  const shareBox = () => sheet.evaluate(() => document.querySelector('#share-changes-setting')?.checked);
  assert.equal(await shareBox(), true, 'on to begin with');
  if (process.env.CC_SHOT) { await sheet.evaluate(() => document.querySelector('#share-changes-setting').scrollIntoView({ block: 'center' })); await sheet.screenshot({ path: `${process.env.CC_SHOT}/settings.png` }); }
  await sheet.evaluate(() => document.querySelector('#share-changes-setting').click());
  state.published.length = 0;
  await waitFor(() => state.published.some((p) => p.owlcloud_parsed_data?.armorClass === 15
    && !p.owlcloud_parsed_data.rollModes?.stealth), { what: 'DiceCloud character sent when sharing is off', timeout: 15000 });
  assert.equal(await sheet.evaluate(() => characterData.shareChanges), false);
  assert.equal(await sw.evaluate(async (id) => {
    const { carmaclouds_characters: list } = await chrome.storage.local.get('carmaclouds_characters');
    return list.find((c) => c.id === id).rollcloud.shareChanges;
  }, after), false, 'kept on this device');
  await sheet.evaluate(() => document.querySelector('#share-changes-setting').click());
  await waitFor(() => state.published.some((p) => p.owlcloud_parsed_data?.armorClass === 17), { what: 'changes sent again when back on', timeout: 15000 });
  // The rules as written first: the bow uses an arrow.
  await sheet.evaluate(() => document.querySelector('#settings-close-btn').click());
  await sheet.evaluate(() => {
    window.sentRolls = [];
    const send = window.sendToRoll20;
    window.sendToRoll20 = (message) => { window.sentRolls.push(message); return send(message); };
  });
  const arrows = () => sheet.evaluate(() => characterData.inventory.find((i) => i.name === 'Arrows').quantity);
  const carriedLb = () => sheet.evaluate(() => Number((document.querySelector('[data-list="inventory"] .cc-list-summary')?.textContent.match(/([\d.]+) lb/) || [])[1]));
  const shoot = async () => {
    await sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action')]
      .find((a) => /Longbow/.test(a.textContent)).querySelector('.cc-btn-do').click());
    // An attack may ask what to roll: the attack.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await sheet.evaluate(() => {
      const button = [...document.querySelectorAll('body > div button')].find((b) => /^(roll )?attack/i.test(b.textContent.trim()));
      if (button) button.click();
    });
  };
  assert.equal(await arrows(), 20);
  await shoot();
  await waitFor(async () => (await arrows()) === 19, { what: 'an arrow used' });
  await sheet.evaluate(() => window.showSettingsModal());
  // House rules: their own tab, kept for this character on this device.
  await sheet.evaluate(() => document.querySelector('.settings-tab[data-tab="house"]').click());
  if (process.env.CC_SHOT) await sheet.screenshot({ path: `${process.env.CC_SHOT}/house-rules.png` });
  assert.equal(await sheet.evaluate(() => document.querySelector('.house-rule-setting[data-rule="ammo"]').checked), true, 'ammunition tracked to begin with');
  await sheet.evaluate(() => {
    document.querySelector('.house-rule-setting[data-rule="ammo"]').click();
    const crit = document.querySelector('.house-rule-setting[data-rule="crit"]');
    crit.value = 'max';
    crit.dispatchEvent(new Event('change'));
  });
  const storedRules = () => sw.evaluate(async (id) => {
    const { carmaclouds_characters: list } = await chrome.storage.local.get('carmaclouds_characters');
    return JSON.stringify(list.find((c) => c.id === id).rollcloud.houseRules || null);
  }, after);
  await waitFor(async () => (await storedRules()) === JSON.stringify({ ammo: false, crit: 'max' }), { what: 'house rules kept on this device' });
  assert.equal(await sheet.evaluate(() => window.HouseRules.get(characterData, 'crit')), 'max');
  await waitFor(() => state.published.some((p) => p.owlcloud_parsed_data?.houseRules?.crit === 'max'), { what: 'house rules sent for Owlbear', timeout: 15000 });
  // And the sheet keeps to them: the bow leaves the arrows alone, and its attack carries the critical hit rule.
  await sheet.evaluate(() => document.querySelector('#settings-close-btn').click());
  await shoot();
  await waitFor(() => sheet.evaluate(() => window.sentRolls.some((m) => /attack/i.test(m.name || '') && m.critRule === 'max')), { what: 'attack with the critical hit rule' });
  assert.equal(await arrows(), 19, 'no arrow used with ammunition off');
  // Coins weigh nothing, and a long rest brings back every hit die.
  const weightBefore = await carriedLb();
  await sheet.evaluate(() => window.showSettingsModal());
  await sheet.evaluate(() => document.querySelector('.settings-tab[data-tab="house"]').click());
  await sheet.evaluate(() => {
    document.querySelector('.house-rule-setting[data-rule="coinWeight"]').click();
    const rest = document.querySelector('.house-rule-setting[data-rule="longRestHitDice"]');
    rest.value = 'all';
    rest.dispatchEvent(new Event('change'));
  });
  await waitFor(async () => /longRestHitDice/.test(await storedRules()), { what: 'more house rules kept' });
  await waitFor(async () => Math.abs(weightBefore - (await carriedLb()) - 2) < 0.11, { what: 'coins weigh nothing' });
  await sheet.evaluate(() => window.takeLongRest());
  await waitFor(() => sheet.evaluate(() => characterData.hitDice.current === characterData.hitDice.max), { what: 'every hit die back' });
  // It offers to choose the spells next.
  assert.equal(await sheet.evaluate(() => document.querySelector('.cc-offer-prepare .cc-modal-title')?.textContent), 'Prepare spells?');
  await sheet.evaluate(() => document.querySelector('.cc-offer-prepare .cc-modal-cancel').click());
  await sheet.evaluate(() => {
    document.querySelector('.house-rule-setting[data-rule="coinWeight"]').click();
    const rest = document.querySelector('.house-rule-setting[data-rule="longRestHitDice"]');
    rest.value = 'half';
    rest.dispatchEvent(new Event('change'));
  });
  await sheet.evaluate(() => document.querySelector('.house-rule-setting[data-rule="ammo"]').click());
  await sheet.evaluate(() => {
    const crit = document.querySelector('.house-rule-setting[data-rule="crit"]');
    crit.value = 'double';
    crit.dispatchEvent(new Event('change'));
  });
  await waitFor(async () => (await storedRules()) === 'null', { what: 'house rules back to the rules as written' });
  await sheet.evaluate(() => document.querySelector('#settings-close-btn').click());

  // An action puts what it gives on the sheet: a made slot (after asking which, with its own cost)...
  const useAction = (name) => sheet.evaluate((n) => [...document.querySelectorAll('#ir-sheet-host .cc-action')]
    .find((a) => a.textContent.startsWith(n)).querySelector('.cc-btn-do').click(), name);
  assert.equal(await slotText(), '4', 'slots full after the rest');
  await useAction('Make Slot');
  const offered = await waitFor(() => sheet.evaluate(() => document.querySelector('.cc-modal .cc-modal-choice')?.textContent), { what: 'which slot to make' });
  assert.equal(offered, 'Level 1 spell slot (4/4), costs 2 Sorcery Points');
  await sheet.evaluate(() => document.querySelector('.cc-modal .cc-modal-choice').click());
  await waitFor(async () => (await slotText()) === '5', { what: 'the made slot, above the maximum' });
  assert.equal(await sheet.evaluate(() => characterData.resources.find((r) => r.name === 'Sorcery Points').current), 3);
  await waitFor(() => sheet.evaluate(() => window.sentRolls.some((m) => /Make Slot.*Level 1 slots 5\/4/.test(m.message || ''))), { what: 'the made slot in chat' });
  // ...and its own healing, rolled here and shown in chat.
  await sheet.evaluate(() => { characterData.hitPoints.current = 10; });
  await useAction('Second Wind');
  const healed = await waitFor(() => sheet.evaluate(() => window.sentRolls.find((m) => /Second Wind Healing/.test(m.name || ''))), { what: 'the healing roll' });
  assert.equal(await sheet.evaluate(() => characterData.hitPoints.current), 10 + Number(healed.prerolledResult));

  // DiceCloud's switches, spells to prepare, and notes.
  const tick = (name) => sheet.evaluate((n) => [...document.querySelectorAll('#ir-sheet-host .cc-switch')]
    .find((row) => row.textContent.startsWith(n)).querySelector('input').click(), name);
  await tick('Barkskin');
  await waitFor(async () => (await ac()) === '18', { what: 'AC from the switch' });
  const preparedText = () => sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-count').textContent);
  assert.equal(await preparedText(), 'Spells: 1 of 4 prepared');
  // Quick Actions: closed until asked for.
  const quick = () => sheet.evaluate(() => !!document.querySelector('#ir-sheet-host .cc-quick-list')?.offsetParent);
  assert.equal(await quick(), false);
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-quick-toggle').click());
  assert.equal(await quick(), true);
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-start').click());
  await tick('Bane');
  await waitFor(async () => (await preparedText()) === 'Spells: 2 of 4 prepared', { what: 'a prepared spell' });
  assert.ok(await sheet.evaluate(() => !!document.querySelector('#ir-sheet-host .cc-preparing .cc-switch')), 'the list stays open');
  const castable = () => sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action-spell .cc-action-name')].map((n) => n.textContent));
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-done').click());
  await waitFor(async () => (await castable()).includes('Bane'), { what: 'the prepared spell among those to cast' });
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-start').click());
  // All of them at once, off and on again.
  const everything = (text) => sheet.evaluate((t) => [...document.querySelectorAll('#ir-sheet-host .cc-prepare-head .cc-btn')].find((b) => b.textContent === t).click(), text);
  await everything('Uncheck all');
  await waitFor(() => sheet.evaluate(() => characterData.edits?.props && Object.values(characterData.edits.props).some((e) => e.set?.prepared === false)), { what: 'all unprepared' });
  assert.equal(await preparedText(), 'Spells: 0 of 4 prepared');
  await waitFor(() => sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-change')].some((c) => c.textContent.startsWith('Magic Missile: changed: prepared'))), { what: 'the change by its name' });
  await everything('Check all');
  await waitFor(() => sheet.evaluate(() => !Object.values(characterData.edits.props).some((e) => e.set?.prepared === false)), { what: 'all prepared' });
  assert.equal(await preparedText(), 'Spells: 2 of 4 prepared');
  if (process.env.CC_SHOT) {
    await sheet.setViewport({ width: 560, height: 1500 });
    await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-switch-list').scrollIntoView({ block: 'start' }));
    await sheet.screenshot({ path: `${process.env.CC_SHOT}/switches.png` });
    await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare').scrollIntoView({ block: 'start' }));
    await sheet.screenshot({ path: `${process.env.CC_SHOT}/prepare.png` });
  }
  await tick('Bane');
  await tick('Barkskin');
  await waitFor(async () => (await ac()) === '17' && (await preparedText()) === 'Spells: 1 of 4 prepared', { what: 'both put back' });

  // The same switches on the Owlbear sheet: only once the setting is on, in both directions.
  const fromOwlbear = (changes) => { row.live_state = { ...row.live_state, owlcloud: { state: { ...row.live_state?.owlcloud?.state, ...changes } } }; };
  const bark = `${row.dicecloud_character_id}tg`;
  const later = () => Date.now() + 1000;
  const roll20Lists = () => row.live_state?.rollcloud?.state?.lists;
  const openTheme = () => sheet.evaluate(() => window.showSettingsModal());
  const lookNow = async () => { await sheet.evaluate(() => { const now = Date.now; window.ahead = (window.ahead || 0) + 60000; Date.now = () => now() + window.ahead; window.dispatchEvent(new Event('focus')); Date.now = now; }); };
  fromOwlbear({ chosen: [['switch', bark, true, later()]] });
  await lookNow();
  await wait(600);
  assert.equal(await ac(), '17', 'off until it is turned on');
  await openTheme();
  await waitFor(() => sheet.evaluate(() => document.querySelector('#switch-sync-setting')), { what: 'the setting' });
  assert.equal(await sheet.evaluate(() => document.querySelector('#switch-sync-setting').checked), false);
  if (process.env.CC_SHOT) { await sheet.evaluate(() => document.querySelector('#switch-sync-setting').scrollIntoView({ block: 'center' })); await sheet.screenshot({ path: `${process.env.CC_SHOT}/switch-sync.png` }); }
  await sheet.evaluate(() => document.querySelector('#switch-sync-setting').click());
  await waitFor(async () => (await ac()) === '18', { what: 'the switch from Owlbear' });
  await sheet.evaluate(() => document.querySelector('#settings-close-btn').click());
  await waitFor(() => roll20Lists()?.switchSync?.[0] === true && roll20Lists().chosen.some((c) => c[1] === bark && c[2]), { what: 'the setting and the choice saved' });
  await waitFor(() => Object.hasOwn(roll20Lists().edits.props, bark), { what: 'the patch saved' });
  // Flipped here: later than Owlbear's, so it stays, and Owlbear can see it.
  await wait(1100);
  await tick('Barkskin');
  await waitFor(async () => (await ac()) === '17', { what: 'the switch flipped here' });
  await lookNow();
  await waitFor(() => roll20Lists().chosen.some((c) => c[1] === bark && !c[2]), { what: 'the later choice saved' });
  assert.equal(await ac(), '17');
  // By itself within the interval, and turned off from Owlbear.
  fromOwlbear({ chosen: [['prepare', `${row.dicecloud_character_id}bn`, true, later()]] });
  await waitFor(async () => (await preparedText()) === 'Spells: 2 of 4 prepared', { what: 'a spell prepared on Owlbear', timeout: 12000 });
  await tick('Bane');
  await waitFor(async () => (await preparedText()) === 'Spells: 1 of 4 prepared', { what: 'the spell put back' });
  fromOwlbear({ sync: [false, later()] });
  await lookNow();
  await waitFor(() => sheet.evaluate(() => window.getSwitchSync().on === false), { what: 'turned off from Owlbear', timeout: 12000 });

  // Sync: HP, slots and resources. Nothing to compare with first, then a choice of which sheet is right.
  const pressSync = () => sheet.evaluate(() => { document.querySelector('#sync-sheets-btn').click(); });
  const dialog = () => sheet.evaluate(() => {
    const box = document.querySelector('.cc-sync');
    return box && {
      from: box.querySelector('input:checked').value,
      columns: box.querySelectorAll('table > thead > tr > *').length,
      rows: [...box.querySelectorAll('table > tbody > tr')].map((tr) => [...tr.children].map((c) => c.textContent)),
      here: !box.querySelector('.cc-sync-here').disabled,
    };
  });
  const said = (text) => waitFor(() => sheet.evaluate((x) => document.body.textContent.includes(x), text), { what: text });
  await pressSync();
  await said('Nothing to sync with yet');
  await waitFor(() => row.live_state.rollcloud.play?.hp, { what: 'this sheet saved for the others' });
  const mine = row.live_state.rollcloud.play;
  const theirs = structuredClone({ ...mine, hp: [7, mine.hp[1]], temp: 3, synced: 0 });
  theirs.pools.find((p) => p[0] === 'slot1')[2] = 1;
  theirs.pools.find((p) => p[1] === 'Sorcery Points')[2] = 2;
  theirs.choices = [['switch', bark, true, 'Barkskin']];
  row.live_state = { ...row.live_state, owlcloud: { savedAt: Date.now(), play: theirs, state: {} } };
  await pressSync();
  const asked = await waitFor(dialog, { what: 'which sheet is right' });
  assert.equal(asked.from, 'owlcloud', 'the one changed last');
  assert.ok(asked.here);
  assert.equal(asked.columns, 3);
  assert.deepEqual(asked.rows.find((r) => r[0] === 'Hit points').slice(2), [`7/${mine.hp[1]}`]);
  assert.deepEqual(asked.rows.find((r) => r[0] === 'Barkskin'), ['Barkskin', 'off', 'on']);
  if (process.env.CC_SHOT) await sheet.screenshot({ path: `${process.env.CC_SHOT}/sync-r20.png` });
  // Only here: nothing goes to the others.
  await sheet.evaluate(() => document.querySelector('.cc-sync-here').click());
  await waitFor(() => sheet.evaluate(() => characterData.hitPoints.current === 7 && characterData.temporaryHP === 3), { what: 'HP from Owlbear' });
  await waitFor(async () => (await ac()) === '18', { what: 'the switch from Owlbear' });
  assert.equal(await slotText(), '1');
  assert.equal(await sheet.evaluate(() => characterData.resources.find((r) => r.name === 'Sorcery Points').current), 2);
  assert.equal(row.live_state.shared, undefined);
  await waitFor(() => row.live_state.rollcloud.play.hp[0] === 7, { what: 'saved' });
  await pressSync();
  await said('is the same on Roll20 and Owlbear Rodeo');
  assert.equal(await dialog(), null);
  // This sheet is right, for all of them.
  await sheet.evaluate(() => { characterData.hitPoints.current = 9; window.saveCharacterData(); });
  await pressSync();
  await waitFor(dialog, { what: 'the question again' });
  await sheet.evaluate(() => { document.querySelector('.cc-sync input[value="rollcloud"]').click(); });
  assert.equal((await dialog()).here, false, 'this sheet has its own already');
  await sheet.evaluate(() => document.querySelector('.cc-sync-all').click());
  const shared = await waitFor(() => row.live_state.shared, { what: 'sent to every sheet' });
  assert.deepEqual([shared.from, shared.play.hp[0], shared.play.synced], ['rollcloud', 9, undefined]);
  // Sent from another sheet: this one takes it by itself, once.
  await waitFor(() => row.live_state.rollcloud.play.synced === shared.at, { what: 'noted here' });
  row.live_state = { ...row.live_state, shared: { at: shared.at + 5, from: 'foundcloud', play: { ...shared.play, hp: [11, mine.hp[1]], choices: null } } };
  await waitFor(() => sheet.evaluate(() => characterData.hitPoints.current === 11), { what: 'HP sent from Foundry', timeout: 12000 });
  await sheet.evaluate(() => { characterData.hitPoints.current = 10; window.saveCharacterData(); });
  await lookNow();
  await wait(600);
  assert.equal(await sheet.evaluate(() => characterData.hitPoints.current), 10, 'played on since');
  await tick('Barkskin');
  await waitFor(async () => (await ac()) === '17', { what: 'the switch put back' });
  assert.match(await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-action-note').textContent), /Ideals.*Ring every bell/);

  // Edit a spell in the dialog, add a language, then undo the spell.
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-done').click());
  const spellNames = () => sheet.evaluate(() => [...document.querySelectorAll('#ir-sheet-host .cc-action-spell .cc-action-name')].map((n) => n.textContent));
  await sheet.evaluate(() => {
    document.querySelector('#ir-sheet-host .cc-action-spell .cc-btn-edit').click();
    const form = document.querySelector('.cc-editor');
    form.querySelector('input[required]').value = 'Arcane Dart';
    form.requestSubmit();
  });
  await waitFor(async () => (await spellNames()).includes('Arcane Dart'), { what: 'renamed spell' });
  await sheet.evaluate(() => {
    const form = document.querySelector('[data-add="language"]');
    form.querySelector('input').value = 'Draconic';
    form.requestSubmit();
  });
  await waitFor(() => sheet.evaluate(() => /Draconic/.test(document.querySelector('[data-list="proficiencies"]').textContent)), { what: 'language' });
  await sheet.evaluate(() => [...document.querySelectorAll('[data-list="changes"] .cc-change')]
    .find((c) => /Arcane Dart/.test(c.textContent)).querySelector('button').click());
  await waitFor(async () => (await spellNames()).includes('Magic Missile'), { what: 'spell put back' });
  // Quick clicks all count.
  await sheet.evaluate(() => {
    const more = () => [...document.querySelectorAll('[data-list="inventory"] .cc-item-edit')]
      .find((r) => /Rope/.test(r.textContent)).querySelector('button[title="More quantity"]').click();
    more(); more(); more();
  });
  await waitFor(() => sw.evaluate(async (id) => {
    const { carmaclouds_characters: list } = await chrome.storage.local.get('carmaclouds_characters');
    return list.find((c) => c.id === id).rollcloud.inventory.find((i) => i.name === 'Rope')?.quantity === 5;
  }, after), { what: 'three quick clicks' });
  if (process.env.CC_SHOT) {
    await sheet.setViewport({ width: 560, height: 2000 });
    await sheet.evaluate(() => document.querySelector('#ir-sheet-host').scrollIntoView());
    await wait(300);
    await sheet.screenshot({ path: `${process.env.CC_SHOT}/sheet.png` });
    await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-action-spell .cc-btn-edit').click());
    await wait(200);
    await sheet.screenshot({ path: `${process.env.CC_SHOT}/editor.png` });
    await sheet.evaluate(() => document.querySelector('.cc-modal-overlay').remove());
  }
  // Settings switches to the legacy sheet, and it stays switched.
  await sheet.evaluate(() => window.setSheetView('legacy'));
  assert.deepEqual(await look(), { ir: false, legacySlots: true });
  if (process.env.CC_SHOT) await sheet.screenshot({ path: `${process.env.CC_SHOT}/legacy.png` });
  await sheet.evaluate(() => document.querySelector('[data-type="inventory-filter"][data-filter="all"]').click());
  assert.match(await sheet.evaluate(() => document.getElementById('inventory-container').textContent), /Rope/, 'the legacy sheet shows added items');
  await sheet.reload();
  await waitFor(() => sheet.evaluate(() => document.body.classList.contains('ir-mode') === false && typeof characterData !== 'undefined' && !!characterData), { what: 'legacy after reload' });
  assert.deepEqual(await look(), { ir: false, legacySlots: true });
  if (process.env.CC_SHOT) await sheet.screenshot({ path: `${process.env.CC_SHOT}/legacy.png` });
  await sheet.evaluate(() => window.setSheetView('ir'));
  await sheet.close();

  // DiceCloud changes the potion: its number wins, the rest stays, and the sheet says so.
  row.raw_dicecloud_data.properties.find((p) => p.name === 'Potion of Healing').quantity = 9;
  row.updated_at = '2026-03-03T00:00:00Z';
  await popup.bringToFront();
  await popup.reload();
  await showTab('rollcloud');
  await waitFor(() => sw.evaluate(async (id) => {
    const { carmaclouds_characters: list } = await chrome.storage.local.get('carmaclouds_characters');
    return list.find((c) => c.id === id).raw.properties.some((p) => p.quantity === 9);
  }, after), { what: 'newer DiceCloud copy' });
  const reopened = await open('src/popup-sheet.html');
  await waitFor(() => reopened.evaluate(() => /DiceCloud has changed Potion of Healing/.test(document.body.textContent)), { what: 'overwrite notification' });
  const counts = await reopened.evaluate(() => Object.fromEntries(characterData.inventory.map((i) => [i.name, i.quantity])));
  assert.deepEqual(counts, { 'Potion of Healing': 9, Shield: 1, Arrows: 19, 'Gold Pieces': 100, Rope: 5 });
  assert.equal(await reopened.evaluate(() => document.getElementById('char-ac').textContent.trim()), '17');
  await reopened.close();
  await popup.bringToFront();

  // Remove one character.
  await popup.evaluate(() => document.querySelector('#pushedCharactersList .delete-char-btn').click());
  await waitFor(async () => (await cards()).length === 1, { what: 'one card left' });

  // Delete everything.
  const result = await popup.evaluate(() => chrome.runtime.sendMessage({ action: 'deleteAllMyData' }));
  assert.equal(result?.success, true);
  assert.equal(state.deleted, true);

  assert.deepEqual(pageErrors, []);
});
