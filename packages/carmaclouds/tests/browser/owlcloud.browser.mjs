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
import { DIST_CHROME, closeBrowser, launchOptions, skipReason, stopServer, wait } from './browser.js';

const POPOVER_DIR = path.join(DIST_CHROME, 'owlbear-extension');

// Runs in the page instead of the module script that loads the real SDKs.
function stubs() {
  window.__errors = [];
  addEventListener('error', (e) => window.__errors.push(e.message));
  addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));
  window.OBR = {
    onReady: (f) => setTimeout(f, 0),
    player: { getId: async () => 'p1', getName: async () => 'n', getMetadata: async () => ({}), setMetadata: async () => {}, onChange() {} },
    room: { getMetadata: async () => ({}), setMetadata: async () => {}, onMetadataChange() {} },
    broadcast: { onMessage: () => () => {}, sendMessage: async () => {} },
    popover: { setHeight: async () => {}, open: async () => {}, close: async () => {} },
    notification: { show: async () => {} },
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
      hitPoints: { current: hp, max: hp }, hitDice: { current: 5, max: 5, type: 'd8' },
      attributes: {}, attributeMods: { constitution: 1 }, savingThrows: {}, skills: {},
      spells: [{ name: 'Bless', level: 1 }],
      actions: [{ name: 'Flash', uses: { value: 1, max: 1 }, reset: 'shortRest' }],
      features: [],
      resources: [{ name: 'Ki', current: 5, max: 5 }, { name: 'Rage', current: 3, max: 3, reset: 'longRest' }],
      spellSlots: { level1SpellSlots: 4, level1SpellSlotsMax: 4, pactMagicSlots: 2, pactMagicSlotsMax: 2, pactMagicSlotLevel: 3 },
      inventory: [],
    },
  });
  const characters = [character('b1', 'Bram', 30, true), character('b2', 'Bea', 22, false)];
  window.fetch = async (url, options = {}) => {
    url = String(url);
    let body;
    if (url.includes('/rpc/save_live_state')) {
      const { p_dicecloud_character_id: id, p_app: app, p_state: state } = JSON.parse(options.body);
      const saved = JSON.parse(sessionStorage.getItem(`cloud_${id}`) || '{}');
      sessionStorage.setItem(`cloud_${id}`, JSON.stringify({ ...saved, [app]: state }));
      return new Response('true', { status: 200 });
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
    if (file.endsWith('popover.html')) {
      text = String(text).replace(/<script type="module">[\s\S]*?<\/script>/,
        `<script>(${stubs})()</script><script src="popover.js"></script>`);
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
  let answers = [];
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(answers.shift() ?? '0') : d.accept()));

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
  answers = ['-12'];
  await page.evaluate(() => adjustHP());
  await page.evaluate(() => castSpell('Bless', 1));
  answers = ['-2'];
  await page.evaluate(() => adjustSpellSlot(3, true));
  answers = ['-3', '-1'];
  await page.evaluate(() => { adjustResource('Ki'); adjustResource('Rage'); });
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
  answers = ['0'];
  await page.evaluate(() => takeShortRest());
  const short = await state();
  assert.equal(short.hp, 18);
  assert.equal(short.flash, 1);
  await page.evaluate(() => takeLongRest());
  const long = await state();
  assert.equal(long.hp, 30);
  assert.equal(long.slot1, 4);
  assert.deepEqual(long.resources, [5, 3]);

  // Levelling up in DiceCloud starts the character fresh.
  answers = ['-5'];
  await page.evaluate(() => adjustHP());
  assert.equal((await state()).hp, 25);
  await page.evaluate(() => { localStorage.testLevel = 6; });
  await page.reload();
  await settle();
  assert.equal((await state()).hp, 30);

  // So does "Fetch".
  answers = ['-5'];
  await page.evaluate(() => adjustHP());
  await page.evaluate(() => handleFetchCharacter());
  await wait(800);
  assert.equal((await state()).hp, 30);

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(await page.evaluate(() => window.__errors), []);
});
