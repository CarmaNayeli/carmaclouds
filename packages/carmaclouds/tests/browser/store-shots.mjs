/**
 * Make the 1280x800 store screenshots (docs/store) from the built Chrome
 * extension and a made-up character. Run `npm run build` first, then
 * `node tests/browser/store-shots.mjs`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, closeBrowser, copyExtension, launchOptions, removeDir, stopServer, tempDir, wait, waitFor } from './browser.js';

const OUT = path.join(PACKAGE_DIR, '..', '..', 'docs', 'store');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'demo', role: 'authenticated', exp: 9999999999 })}.sig`;

const prop = (id, type, name, more = {}) => ({ _id: id, type, name, ancestors: [], ...more });
const attribute = (id, name, variableName, attributeType, total, more = {}) => prop(id, 'attribute', name, { variableName, attributeType, value: total, total, ...more });
const under = (id) => ({ parent: { id }, ancestors: [{ id }] });
const v = (value) => ({ value, total: value });
const ABILITIES = { strength: 8, dexterity: 14, constitution: 14, intelligence: 12, wisdom: 13, charisma: 18 };
const mod = (n) => Math.floor((n - 10) / 2);
const SKILLS = [['Arcana', 'intelligence', 4], ['Deception', 'charisma', 7], ['Insight', 'wisdom', 4], ['Perception', 'wisdom', 1], ['Persuasion', 'charisma', 7], ['Stealth', 'dexterity', 2]];
const spell = (id, name, level, school, range, damage, prepared = true) => [
  prop(id, 'spell', name, { level, prepared, ...(prepared ? {} : { inactive: true, deactivatedBySelf: true }), school, castingTime: 'action', range, duration: 'Instantaneous', verbal: true, somatic: true, ...under('list'), description: { text: `${name}.` } }),
  ...(damage ? [prop(`${id}d`, 'damage', 'Damage', { parent: { id }, ancestors: [{ id: 'list' }, { id }], amount: { value: damage[0] }, damageType: damage[1] })] : []),
];
const raw = (id, name, cls, hp) => ({
  creature: { _id: id, name },
  variables: {
    ...Object.fromEntries(Object.entries(ABILITIES).map(([k, n]) => [k, { ...v(n), modifier: mod(n) }])),
    hitPoints: v(hp), armor: v(15), proficiencyBonus: v(3), speed: v(30), level: v(6), initiative: v(2),
  },
  properties: [
    prop('class', 'class', cls, { level: 6, variableName: cls.toLowerCase() }),
    prop('race', 'folder', 'Half-Elf', { tags: ['race'] }),
    ...Object.entries(ABILITIES).map(([k, n]) => attribute(k, k[0].toUpperCase() + k.slice(1), k, 'ability', n, { modifier: mod(n) })),
    ...Object.entries(ABILITIES).map(([k, n]) => prop(`${k}Save`, 'skill', `${k[0].toUpperCase()}${k.slice(1)} Save`, {
      skillType: 'save', ability: k, variableName: `${k}Save`, value: mod(n) + (/^c/.test(k) ? 3 : 0), proficiency: /^c/.test(k) ? 1 : 0,
    })),
    ...SKILLS.map(([label, ability, value]) => prop(label, 'skill', label, { skillType: 'skill', ability, variableName: label.toLowerCase(), value, proficiency: value > 2 ? 1 : 0 })),
    prop('hp', 'attribute', 'Hit Points', { attributeType: 'healthBar', variableName: 'hitPoints', value: hp - 9, total: hp }),
    attribute('prof', 'Proficiency Bonus', 'proficiencyBonus', 'stat', 3),
    attribute('hd', 'Hit Dice', 'd6HitDice', 'hitDice', 6, { hitDiceSize: 'd6' }),
    ...[4, 3, 3].map((n, i) => attribute(`slot${i}`, ['1st', '2nd', '3rd'][i], `slotLevel${i + 1}`, 'spellSlot', n, { spellSlotLevel: { value: i + 1 } })),
    attribute('ar', 'Arcane Recovery', 'arcaneRecovery', 'resource', 1, { reset: 'longRest' }),
    prop('list', 'spellList', 'Wizard Spells', { ability: 'intelligence', dc: { value: 15 }, attackRollBonus: { value: 7 }, maxPrepared: { value: 5 } }),
    ...spell('bolt', 'Fire Bolt', 0, 'evocation', '120 feet', ['2d10', 'fire']),
    ...spell('missile', 'Magic Missile', 1, 'evocation', '120 feet', ['3d4 + 3', 'force']),
    ...spell('shield', 'Shield', 1, 'abjuration', 'Self'),
    ...spell('misty', 'Misty Step', 2, 'conjuration', 'Self'),
    ...spell('ball', 'Fireball', 3, 'evocation', '150 feet', ['8d6', 'fire']),
    ...spell('sleep', 'Sleep', 1, 'enchantment', '90 feet', null, false),
    ...spell('web', 'Web', 2, 'conjuration', '60 feet', null, false),
    ...spell('counter', 'Counterspell', 3, 'abjuration', '60 feet', null, false),
    ...spell('detect', 'Detect Magic', 1, 'divination', 'Self', null, false),
    prop('dagger', 'action', 'Dagger', { actionType: 'action', attackRoll: { value: 5 } }),
    prop('daggerD', 'damage', 'Damage', { ...under('dagger'), amount: { value: '1d4 + 2' }, damageType: 'piercing' }),
    prop('mage', 'item', 'Ring of Protection', { quantity: 1, equipped: true, attuned: true, requiresAttunement: true }),
    prop('knife', 'item', 'Dagger', { quantity: 2, weight: 1, equipped: true }),
    prop('potion', 'item', 'Potion of Healing', { quantity: 3, weight: 0.5 }),
    prop('rope', 'item', 'Silk Rope', { quantity: 1, weight: 5 }),
    prop('gold', 'item', 'Gold Pieces', { quantity: 85, weight: 0.02 }),
    prop('dark', 'feature', 'Darkvision', { description: { text: 'You can see in dim light within 60 feet.' } }),
    prop('fey', 'feature', 'Fey Ancestry', { description: { text: 'Advantage on saves against being charmed.' } }),
  ],
});
const rows = [['d1', 'Isolde Thorn', 'Wizard', 38], ['d2', 'Borin Stonehand', 'Fighter', 58]].map(([id, name, cls, hp]) => ({
  dicecloud_character_id: id, character_name: name, level: 6, class: cls, race: 'Half-Elf', updated_at: '2026-01-01T00:00:00Z',
  raw_dicecloud_data: raw(id, name, cls, hp), supabase_user_id: 'demo',
}));

const server = http.createServer((req, res) => {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
  let out = [];
  if (req.url.includes('/auth/v1/')) {
    out = { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 1e6, expires_at: 9999999999, user: { id: 'demo', is_anonymous: true, aud: 'authenticated' }, id: 'demo' };
  } else if (req.url.includes('clouds_characters') && req.method === 'GET') {
    const id = /dicecloud_character_id=eq\.(\w+)/.exec(req.url)?.[1];
    out = rows.filter((r) => !id || r.dicecloud_character_id === id);
  }
  res.writeHead(req.method === 'OPTIONS' ? 204 : 200, headers);
  res.end(req.method === 'OPTIONS' ? '' : JSON.stringify(out));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const dir = tempDir('store');
const ext = copyExtension(path.join(dir, 'ext'), `http://127.0.0.1:${server.address().port}`);
const browser = await puppeteer.launch(launchOptions({ pipe: true, enableExtensions: [ext], userDataDir: path.join(dir, 'profile') }));
try {
  const target = await browser.waitForTarget((x) => x.type() === 'service_worker');
  const sw = await target.worker();
  await sw.evaluate(() => chrome.storage.local.set({ diceCloudToken: 'x' }));
  const open = async (page, width, height) => {
    const tab = await browser.newPage();
    await tab.setViewport({ width, height, deviceScaleFactor: 1 });
    await tab.goto(`chrome-extension://${new URL(target.url()).host}/${page}`);
    return tab;
  };
  const shot = async (tab) => `data:image/png;base64,${await tab.screenshot({ encoding: 'base64' })}`;

  const popup = await open('src/popup/popup.html', 400, 660);
  await popup.evaluate(() => window.supabaseClient.auth.signInAnonymously());
  await waitFor(() => popup.evaluate(() => !!document.querySelector('[data-tab="rollcloud"]')));
  await popup.evaluate(() => document.querySelector('[data-tab="rollcloud"]').click());
  await waitFor(() => popup.evaluate(() => document.querySelectorAll('#pushedCharactersList > div').length === 2));
  await wait(800);
  await popup.evaluate(() => document.querySelector('#pushedCharactersList')?.scrollIntoView({ block: 'center' }));
  const popupShot = await shot(popup);

  const sheet = await open('src/popup-sheet.html', 580, 680);
  await waitFor(() => sheet.evaluate(() => !!document.querySelector('#ir-sheet-host .cc-action')));
  await wait(3500); // notifications go away
  const at = async (heading) => {
    await sheet.evaluate((x) => {
      if (!x) return scrollTo(0, 0);
      return [...document.querySelectorAll('#ir-sheet-host *')].find((e) => !e.children.length && e.textContent.trim().toLowerCase() === x)?.scrollIntoView();
    }, heading);
    await wait(200);
    return shot(sheet);
  };
  const top = await at(null);
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-quick-toggle').click());
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-quick').scrollIntoView());
  await wait(200);
  const quick = await shot(sheet);
  const features = await at('features');
  const resources = await at('resources');
  const spells = await at('spells');
  const inventory = await at('inventory');
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-start').click());
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-preparing').scrollIntoView());
  await wait(200);
  const preparing = await shot(sheet);
  await sheet.evaluate(() => document.querySelector('#ir-sheet-host .cc-prepare-done').click());
  await sheet.evaluate(() => { document.getElementById('settings-btn')?.click(); });
  await wait(300);
  await sheet.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'House Rules')?.click(); });
  await wait(300);
  const rules = await shot(sheet);

  fs.mkdirSync(OUT, { recursive: true });
  const frame = await browser.newPage();
  await frame.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  const pictures = [
    ['1-sheet', 'Your DiceCloud character, ready to play on Roll20', [top, quick]],
    ['2-spells', 'Cast spells, track slots and manage your gear', [spells, inventory]],
    ['3-prepare', 'Choose your prepared spells, as many as you like', [preparing, resources]],
    ['4-sync', 'Pick a character and open its sheet', [popupShot, top]],
    ['5-house-rules', 'Play by your table\'s rules', [rules, features]],
  ];
  for (const [file, title, images] of pictures) {
    await frame.setContent(`<body style="margin:0;width:1280px;height:800px;background:#17121f;color:#fff;font-family:Segoe UI,Arial,sans-serif;display:flex;flex-direction:column;align-items:center">
      <h1 style="font-size:32px;font-weight:600;margin:26px 0 22px">${title}</h1>
      <div style="display:flex;gap:40px;align-items:flex-start">${images.map((src) => `<img src="${src}" style="border-radius:10px;box-shadow:0 8px 30px #000a;border:1px solid #ffffff22">`).join('')}</div></body>`);
    await wait(100);
    await frame.screenshot({ path: path.join(OUT, `${file}.png`) });
  }
  console.log(`Saved ${pictures.length} screenshots in ${OUT}`);
} finally {
  await closeBrowser(browser);
  stopServer(server);
  removeDir(dir);
}
