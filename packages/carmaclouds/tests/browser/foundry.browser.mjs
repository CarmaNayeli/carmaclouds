/**
 * FoundCloud's standard view in Foundry, on a stand-in for Foundry: the module's
 * own scripts import a character, show it and play it (HP, casting with a slot,
 * a resource, a rest, a death save), and what is done ends up on the actor.
 *
 * Run with `npm run test:browser` after `npm run build`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, closeBrowser, findBrowser, launchOptions, stopServer } from './browser.js';
import { load } from '../load.js';
import { raw } from '../foundry-fixture.js';

const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');
const ROW = { character_name: 'Mira', dicecloud_character_id: 'abc', id: 'row', foundcloud_parsed_data: parseForFoundCloud(raw(), 'abc') };

const PAGE = `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="/foundry-module/styles/cc-sheet.css">
<link rel="stylesheet" href="/foundry-module/styles/foundcloud-view.css">
</head><body style="margin:0; background:#111;">
<div class="app foundcloud-simple" style="width: 800px; height: 900px;"><div class="window-content" style="height: 100%;"><form class="foundcloud-view" data-theme="dark"></form></div></div>
<script>
  window.errors = []; window.chat = []; window.notes = [];
  addEventListener('error', (e) => errors.push(e.message));
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
  window.dice = [];
  window.foundry = { utils: { escapeHTML: (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';') } };
  window.ui = { notifications: Object.fromEntries(['info', 'warn', 'error'].map((k) => [k, (text) => notes.push(k + ': ' + text)])) };
  window.ChatMessage = { getSpeaker: () => ({}), create: async (m) => chat.push(m.content) };
  window.Roll = class {
    constructor(formula) { this.formula = formula; }
    async evaluate() { this.total = dice.length ? dice.shift() : 10; return this; }
    async toMessage(m) { chat.push(this.formula + ' = ' + this.total + ' ' + m.flavor); }
  };
</script>
<script type="module">
  import { fakeFoundry } from '/tests/fake-foundry.js';
  import { DiceCloudImporter } from '/foundry-module/scripts/dicecloud-importer.js';
  import { StandardView } from '/foundry-module/scripts/standard-view.js';
  fakeFoundry({ version: 4 });
  CONFIG.statusEffects = [{ id: 'prone', name: 'Prone' }];
  const core = await import('/foundry-module/scripts/cc-core.js');
  const actor = await new DiceCloudImporter({ getCharacter: async () => window.ROW }).importCharacter('abc');
  Object.assign(actor, { uuid: 'Actor.' + actor.id, img: 'data:,', statuses: new Set(['prone']), rests: [] });
  actor.shortRest = async () => { actor.rests.push('short'); return {}; };
  actor.longRest = async () => { actor.rests.push('long'); return {}; };
  const view = new StandardView(actor, core);
  view.refresh();
  document.querySelector('.foundcloud-view').append(view.el);
  Object.assign(window, { actor, view });
</script></body></html>`;

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x').pathname;
    if (url === '/') return res.end(PAGE.replace('<script>', `<script>window.ROW = ${JSON.stringify(ROW)};`));
    const file = path.join(PACKAGE_DIR, path.normalize(decodeURIComponent(url)).replace(/^([/\\])+/, ''));
    if (!file.startsWith(PACKAGE_DIR) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'text/plain');
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// It needs the module's cc-core.js, which the build makes. On CI a missing browser is a failure.
const reason = process.env.CI ? false : !findBrowser() ? 'no Chrome or Edge found (set CHROME_PATH)'
  : !fs.existsSync(path.join(PACKAGE_DIR, 'foundry-module/scripts/cc-core.js')) ? 'no build (run npm run build first)' : false;

test('FoundCloud: the standard view plays a character in Foundry', { skip: reason }, async () => {
  const server = await serve();
  const browser = await puppeteer.launch(launchOptions());
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 820, height: 920 });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => window.view || window.errors.length, { timeout: 15000 });
    const state = () => page.evaluate(() => ({
      hp: actor.system.attributes.hp.value, temp: actor.system.attributes.hp.temp, slot: actor.system.spells.spell1.value,
      points: actor.system.resources.primary.value, pools: JSON.parse(actor.flags.foundcloud.pools || '{}'),
      death: [actor.system.attributes.death.success, actor.system.attributes.death.failure], errors, notes, chat,
    }));
    const settle = () => page.evaluate(() => view.saved);
    const click = async (selector, text) => {
      await page.evaluate((selector, text) => {
        const el = [...document.querySelectorAll(selector)].find((e) => !text || e.textContent.trim().startsWith(text));
        if (!el) throw new Error(`no ${selector} ${text || ''}`);
        el.click();
      }, selector, text);
      await settle();
    };

    assert.deepEqual(await page.evaluate(() => errors), []);
    const shown = await page.evaluate(() => ({
      bar: document.querySelector('.cc-play').textContent,
      sections: [...document.querySelectorAll('.cc-sheet .section-header')].map((e) => e.textContent),
      header: document.querySelector('.cc-view-header').textContent,
    }));
    assert.match(shown.bar, /HP20\/38/);
    assert.match(shown.bar, /AC17/);
    assert.match(shown.bar, /Prone/);
    assert.match(shown.header, /Sorcerer 3 \/ Paladin 2/);
    assert.ok(['Spells', 'Inventory'].every((s) => shown.sections.includes(s)), shown.sections.join());
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, 'foundry-view.png'), fullPage: true });

    // A feature and its action of the same name show once, with the feature's text in the action's details.
    const lists = (edit) => page.evaluate((edit) => {
      const action = (id, name, description) => ({ id, name, description, kind: 'action', active: true, consumes: [], damage: [] });
      const feature = (id, name, description) => ({ id, name, description, active: true });
      const sheet = window.CarmaCloudsCore.renderCharacterSheet({
        ...view.character.ir, inventory: [],
        actions: [action('a1', 'Feline Agility', 'Double your speed.'), action('a2', 'Heal', 'Same text.')],
        features: [feature('f1', 'Feline agility ', 'You are quick.'), feature('f2', 'Heal', 'Same text.'), feature('f3', 'Darkvision', 'You see.')],
      }, edit ? { onEdit: () => {}, onAdd: () => {} } : {});
      const of = (kind) => [...sheet.querySelectorAll(`.cc-action-${kind} > .cc-action-row .cc-action-name`)].map((e) => e.textContent);
      return {
        actions: of('action'), features: of('feature'),
        texts: [...sheet.querySelectorAll('.cc-action-action')].map((e) => [...e.querySelectorAll('.cc-detail-desc')].map((d) => d.textContent)),
      };
    }, edit);
    assert.deepEqual(await lists(false), {
      actions: ['Feline Agility', 'Heal'], features: ['Darkvision'], texts: [['Double your speed.', 'You are quick.'], ['Same text.']],
    });
    assert.deepEqual((await lists(true)).texts, [['Double your speed.', 'You are quick.Edit feature'], ['Same text.', 'Edit feature']]);

    // Quick Actions: closed at first; an unarmed strike with no dice in it can still be rolled.
    const quick = () => page.evaluate(() => [document.querySelector('.cc-quick-toggle').getAttribute('aria-expanded'), !!document.querySelector('.cc-quick-list').offsetParent]);
    assert.deepEqual(await quick(), ['false', false]);
    await click('.cc-quick-toggle');
    assert.deepEqual(await quick(), ['true', true]);
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, 'foundry-quick.png'), fullPage: true });
    if (await page.$('[data-id="quick-unarmed"]')) {
      await click('[data-id="quick-unarmed"] .cc-btn-do');
      await click('.cc-modal-damage');
      assert.match((await state()).chat.at(-1), /Unarmed Strike Bludgeoning Damage/);
      await click('.cc-modal-cancel');
      await click('[data-id="quick-grapple"] .cc-btn-do');
      assert.match((await state()).chat.at(-1), /Grapple \(Athletics\)/);
      await page.evaluate(() => { chat.length = 0; });
    }

    // Damage through the HP dialog.
    await click('.cc-stat-button', 'HP');
    await page.type('.cc-modal input', '5');
    await click('.cc-modal-choice', 'Take damage');
    assert.equal((await state()).hp, 15);

    // Fire Bolt with the level 1 slot.
    await page.evaluate(() => [...document.querySelectorAll('.cc-action')].find((a) => /Fire Bolt/.test(a.textContent)).querySelector('.cc-btn-do').click());
    await page.waitForSelector('.cc-modal select');
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, 'foundry-cast.png') });
    await click('.cc-modal-choice', 'Cast');
    assert.equal((await state()).slot, 0);
    await click('.cc-modal-cancel');

    // A resource Foundry has a place for (it has three), and one it hasn't.
    const spend = (name) => page.evaluate((name) => [...document.querySelectorAll('.cc-resource')].find((r) => r.textContent.includes(name)).querySelector('.cc-btn-adjust').click(), name);
    const placed = await page.evaluate(() => Object.values(actor.system.resources).map((r) => r.label));
    const outside = ['Luck Points', 'Fey Step', 'Lay on Hands'].find((name) => !placed.includes(name));
    const id = { 'Luck Points': 'luck', 'Fey Step': 'fey', 'Lay on Hands': 'loh' }[outside];
    assert.ok(placed.includes('Sorcery Points') && outside, placed.join());
    await spend('Sorcery Points'); await settle();
    await spend(outside); await settle();
    let now = await state();
    const max = { luck: 3, fey: 2, loh: 10 }[id];
    assert.deepEqual([now.points, now.pools[id]?.left], [1, max - 1]);

    // A long rest: Foundry's own, then what only DiceCloud knows about.
    await click('.cc-rests .cc-btn', 'Long Rest');
    now = await state();
    assert.equal(now.pools[id].left, max);
    assert.deepEqual(await page.evaluate(() => actor.rests), ['long']);
    assert.ok(now.chat.some((line) => line.includes(outside)), 'says what came back');

    // ...and it offers to choose the spells next.
    await click('.cc-offer-prepare .cc-modal-choice', 'Prepare spells');
    const spells = () => page.evaluate(() => ({
      count: document.querySelector('.cc-prepare-count').textContent,
      warning: document.querySelector('.cc-prepare-warning')?.textContent,
      items: actor.items.filter((i) => i.system.preparation?.prepared && i.system.preparation.mode === 'prepared').map((i) => i.name),
      castable: [...document.querySelectorAll('.cc-action-spell .cc-action-name')].map((e) => e.textContent),
    }));
    const tick = async (name) => { await page.evaluate((name) => [...document.querySelectorAll('.cc-preparing .cc-switch')].find((r) => r.textContent.startsWith(name)).querySelector('input').click(), name); await settle(); };
    assert.deepEqual([(await spells()).count, (await spells()).warning], ['Paladin Spells: 1 of 1 prepared', '']);
    const top = await page.evaluate(() => { const box = document.querySelector('.foundcloud-view'); return box.scrollTop; });
    assert.ok(top > 0, 'went to the spells');
    await tick('Bane');
    assert.equal((await spells()).count, 'Paladin Spells: 2 of 1 prepared');
    assert.match((await spells()).warning, /^That is 1 more than you can normally prepare/);
    assert.equal(await page.evaluate(() => document.querySelector('.foundcloud-view').scrollTop), top, 'stays where it was');
    assert.equal(await page.evaluate(() => document.activeElement.closest('.cc-switch')?.textContent), 'Bane', 'so does the keyboard');
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, 'foundry-prepare.png') });
    await click('.cc-prepare-head .cc-btn', 'Uncheck all');
    assert.deepEqual((await spells()).items, []);
    await click('.cc-prepare-head .cc-btn', 'Check all');
    assert.deepEqual((await spells()).items, ['Bless', 'Bane', 'Aid']);
    // Only what the search shows.
    await page.type('.cc-preparing .cc-search', 'bless');
    await click('.cc-prepare-head .cc-btn', 'Uncheck shown');
    await click('.cc-prepare-done');
    const chosen = await spells();
    assert.deepEqual([chosen.items, chosen.castable.includes('Bless'), chosen.castable.includes('Aid'), chosen.count], [['Bane', 'Aid'], false, true, 'Paladin Spells: 2 of 1 prepared']);

    // Down: death saves count.
    await page.evaluate(() => actor.update({ 'system.attributes.hp.value': 0 }));
    await page.evaluate(() => view.refresh());
    await page.evaluate(() => { window.dice = [4]; });
    await click('.cc-btn', 'Roll Death Save');
    assert.deepEqual((await state()).death, [0, 1]);

    assert.deepEqual(now.errors, []);
    assert.ok((await state()).chat.some((line) => /Casts Fire Bolt/.test(line)));
  } finally {
    await closeBrowser(browser);
    stopServer(server);
  }
});
