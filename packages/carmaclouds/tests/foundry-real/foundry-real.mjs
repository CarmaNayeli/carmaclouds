/**
 * FoundCloud in a real Foundry: starts the Foundry installed on this machine as
 * a second server, with its own data folder in the temp directory (your worlds
 * are not touched), puts in the D&D system and this repo's built module, makes
 * a world, joins it as the Gamemaster in a headless browser, imports the test
 * character and plays it.
 *
 *   npm run test:foundry                       the D&D versions each Foundry runs
 *   DND5E=5.3.3 npm run test:foundry           just this one
 *
 * Needs Foundry installed and activated here (it copies Config/license.json into
 * the temp folder, and deletes that folder after). FOUNDRY_DATA says where the
 * activated Foundry keeps its data, when not in the usual place.
 *
 * Other Foundry versions: download their Node.js builds from your account on
 * foundryvtt.com and unzip each into its own folder in ~/FoundryVTT-versions
 * (or FOUNDRY_VERSIONS). FOUNDRY_APPS adds installs anywhere else (";" between).
 * Foundry runs on the Node running the test; FOUNDRY_NODE names another, for an
 * older Foundry that wants an older Node.
 *
 * Run `npm run build` first. Not part of CI: Foundry is licensed software.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, launchOptions } from '../browser/browser.js';
import { load } from '../load.js';
import { raw } from '../foundry-fixture.js';

const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const INSTALLED = path.join(LOCAL, 'Programs', 'Foundry Virtual Tabletop', 'resources', 'app');
// Other versions: each unzipped in a folder of its own in ~/FoundryVTT-versions.
const VERSIONS_DIR = process.env.FOUNDRY_VERSIONS || path.join(os.homedir(), 'FoundryVTT-versions');
const found = fs.existsSync(VERSIONS_DIR) ? fs.readdirSync(VERSIONS_DIR).flatMap((name) => {
  const top = path.join(VERSIONS_DIR, name);
  return [top, path.join(top, 'resources', 'app')];
}) : [];
const APPS = [INSTALLED, ...found, ...(process.env.FOUNDRY_APPS || '').split(';').map((p) => p.trim()).filter(Boolean)]
  .filter((app, i, all) => all.indexOf(app) === i && fs.existsSync(path.join(app, 'main.mjs')) && fs.existsSync(path.join(app, 'package.json')));
const USER_DATA = process.env.FOUNDRY_DATA || path.join(LOCAL, 'FoundryVTT');
const LICENSE = path.join(USER_DATA, 'Config', 'license.json');
// Windows' own tar unpacks zips; Git's does not.
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const CACHE = path.join(os.tmpdir(), 'foundcloud-dnd5e');
// The D&D versions that run on each Foundry. Older ones stop while loading on
// newer Foundry (4.4.4 on Foundry 14: "EnchantmentData must define a changes field").
const RUNS_ON = { 11: ['3.3.1'], 12: ['3.3.1', '4.4.4'], 13: ['4.4.4', '5.3.3'], 14: ['5.3.3', '6.1.2'] };
const ONLY = process.env.DND5E ? process.env.DND5E.split(',').map((v) => v.trim()) : null;

const skip = !APPS.length ? 'no Foundry installed here'
  : !fs.existsSync(LICENSE) ? `Foundry is not activated (no ${LICENSE})` : false;

const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');
const ROW = { character_name: 'Mira', dicecloud_character_id: 'abc', id: 'row', foundcloud_parsed_data: parseForFoundCloud(raw(), 'abc') };
const releaseOf = (app) => JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).release || {};
const RUNS = APPS.flatMap((app) => {
  const release = releaseOf(app);
  return (ONLY || RUNS_ON[release.generation] || []).map((version) => ({ app, release, version }));
});

/** The D&D system's zip for this version, downloaded once. */
function systemZip(version) {
  fs.mkdirSync(CACHE, { recursive: true });
  const zip = path.join(CACHE, `dnd5e-${version}.zip`);
  if (!fs.existsSync(zip)) {
    execFileSync('curl', ['-sfL', '--max-time', '120', '-o', zip, `https://github.com/foundryvtt/dnd5e/releases/download/release-${version}/dnd5e-release-${version}.zip`]);
  }
  return zip;
}

/** A data folder with the license, the system, the module and a world. */
function dataFolder({ release: FOUNDRY, version }, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `foundcloud-real-${version}-`));
  try {
    fill(dir, FOUNDRY, version, port);
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true }); // it has a copy of the license
    throw error;
  }
  return dir;
}

function fill(dir, FOUNDRY, version, port) {
  for (const sub of ['Config', 'Data/systems/dnd5e', 'Data/modules', 'Data/worlds/fc-test']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.copyFileSync(LICENSE, path.join(dir, 'Config', 'license.json'));
  fs.writeFileSync(path.join(dir, 'Config', 'options.json'), JSON.stringify({
    dataPath: dir, port, upnp: false, updateChannel: 'stable', telemetry: false, compressStatic: true, hostname: null, world: null,
  }));
  execFileSync(TAR, ['-xf', systemZip(version), '-C', path.join(dir, 'Data', 'systems', 'dnd5e')]);
  fs.cpSync(path.join(PACKAGE_DIR, 'foundry-module'), path.join(dir, 'Data', 'modules', 'foundcloud'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Data', 'worlds', 'fc-test', 'world.json'), JSON.stringify({
    id: 'fc-test', title: 'FoundCloud test', system: 'dnd5e', version: '1.0.0',
    coreVersion: `${FOUNDRY.generation}.${FOUNDRY.build}`, compatibility: { minimum: String(FOUNDRY.generation), verified: String(FOUNDRY.generation) },
  }));
}

/** Start Foundry on that folder; resolves once it answers. */
async function startFoundry(app, dir, port, log) {
  const child = spawn(process.env.FOUNDRY_NODE || process.execPath, [path.join(app, 'main.mjs'), `--dataPath=${dir}`, `--port=${port}`, '--noupnp', '--noupdate'], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => log.push(String(d)));
  child.stderr.on('data', (d) => log.push(String(d)));
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`Foundry stopped:\n${log.join('')}`);
    try {
      await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' });
      return child;
    } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  child.kill();
  throw new Error(`Foundry did not start:\n${log.join('')}`);
}

const ready = (page) => page.waitForFunction(() => window.game?.ready === true, { timeout: 90000 });

// Each in its own Foundry on its own port, all at once.
describe('FoundCloud in a real Foundry', { concurrency: true }, () => RUNS.forEach((run, i) => {
  const { version } = run;
  test(`Foundry ${run.release.generation}.${run.release.build} with dnd5e ${version}`, { skip, timeout: 300000 }, async (t) => {
    const port = (Number(process.env.FOUNDRY_PORT) || 30113) + i;
    const dir = dataFolder(run, port);
    const log = [];
    let foundry = null;
    let browser = null;
    t.after(async () => {
      await browser?.close().catch(() => {});
      foundry?.kill();
      await new Promise((r) => setTimeout(r, 1000));
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); // it has a copy of the license
    });
    foundry = await startFoundry(run.app, dir, port, log);
    browser = await puppeteer.launch(launchOptions({ defaultViewport: { width: 1400, height: 1000 } }));
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    const base = `http://127.0.0.1:${port}`;

    // Launch the world and join as the Gamemaster.
    await page.goto(`${base}/setup`, { waitUntil: 'domcontentloaded' });
    const launched = await page.evaluate(async () => {
      const r = await fetch('/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'launchWorld', world: 'fc-test' }) });
      return [r.status, (await r.text()).slice(0, 300)];
    });
    assert.ok(launched[0] < 400, `launch: ${launched}\n${log.join('').slice(-2000)}`);
    await page.goto(`${base}/join`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('select[name="userId"], select[name="userid"]', { timeout: 60000 }).catch(async () => {
      throw new Error(`no join form at ${page.url()}: ${await page.evaluate(() => document.body?.innerHTML.slice(0, 1500))}\n${log.join('').slice(-1500)}`);
    });
    await page.evaluate(() => {
      const select = document.querySelector('select[name="userId"], select[name="userid"]');
      select.value = [...select.options].find((o) => /gamemaster/i.test(o.textContent))?.value || select.options[1]?.value;
      document.querySelector('button[name="join"]').click();
    });
    await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await ready(page);

    // Turn the module on.
    await page.evaluate(async () => {
      const key = 'core.moduleConfiguration';
      const now = game.settings.get('core', 'moduleConfiguration') || {};
      await game.settings.set('core', 'moduleConfiguration', { ...now, foundcloud: true });
      return key;
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    const facts = await page.evaluate(() => ({ core: game.version, system: game.system.version, module: game.modules.get('foundcloud')?.active }));
    assert.equal(facts.module, true, 'the module is on');
    assert.equal(facts.system, version);

    // Import the test character.
    const imported = await page.evaluate(async (row) => {
      const { DiceCloudImporter } = await import('/modules/foundcloud/scripts/dicecloud-importer.js');
      const actor = await new DiceCloudImporter({ getCharacter: async () => row }).importCharacter('abc');
      const items = actor.items.contents;
      return {
        name: actor.name, hp: actor.system.attributes.hp.value, max: actor.system.attributes.hp.max,
        items: items.length, types: [...new Set(items.map((x) => x.type))].sort(), names: items.map((x) => `${x.type}:${x.name}`),
        activities: items.reduce((n, x) => n + (x.system.activities?.size ?? x.system.activities?.contents?.length ?? 0), 0),
      };
    }, ROW);
    t.diagnostic(`imported: ${JSON.stringify(imported)}`);
    if (process.env.FOUNDRY_ERRORS) t.diagnostic(`errors so far: ${errors.slice(0, 8).join(' || ').slice(0, 3000)}`);
    assert.equal(imported.name, 'Mira');
    assert.equal(imported.max, 38);
    for (const name of ['class:Sorcerer', 'class:Paladin', 'spell:Fire Bolt', 'consumable:Potion of Healing']) assert.ok(imported.names.includes(name), `${name} in ${imported.names}`);
    for (const name of ['Rapier', 'Dragon Wings', 'Rope']) assert.ok(imported.names.some((n) => n.endsWith(`:${name}`)), `${name} in ${imported.names}`);
    assert.ok(!imported.names.some((n) => /Gold/.test(n)), 'coins are currency, not an item');

    // The standard view shows the character.
    await page.evaluate(() => game.actors.getName('Mira').sheet.render(true));
    await page.waitForSelector('.foundcloud-view .cc-sheet, .foundcloud-view [class*="cc-"]', { timeout: 30000 });
    const shown = await page.evaluate(() => document.querySelector('.foundcloud-view')?.textContent.replace(/\s+/g, ' ').slice(0, 200));
    assert.match(shown, /Mira/);
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, `foundry-${version}.png`) });

    // Play it, as a player does, and see it land on the actor and in the chat.
    const state = () => page.evaluate(() => {
      const actor = game.actors.getName('Mira');
      return {
        hp: actor.system.attributes.hp.value, slot: actor.system.spells.spell1.value,
        death: [actor.system.attributes.death.success, actor.system.attributes.death.failure],
        pools: JSON.parse(actor.getFlag('foundcloud', 'pools') || '{}'),
        chat: game.messages.contents.map((m) => `${m.flavor || ''} ${m.content || ''}`.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()),
      };
    });
    const settle = () => page.evaluate(() => game.actors.getName('Mira').sheet.view?.saved);
    const click = async (selector, text) => {
      await page.evaluate((selector, text) => {
        const el = [...document.querySelectorAll(selector)].find((e) => !text || e.textContent.trim().startsWith(text));
        if (!el) throw new Error(`no ${selector} ${text || ''}`);
        el.click();
      }, selector, text);
      await settle();
      await new Promise((r) => setTimeout(r, 300));
    };
    const bar = await page.evaluate(() => document.querySelector('.foundcloud-view .cc-play')?.textContent.replace(/\s+/g, ''));
    assert.match(bar, /HP20\/38/);

    // Damage through the HP dialog.
    await click('.cc-stat-button', 'HP');
    await page.type('.cc-modal input', '5');
    await click('.cc-modal-choice', 'Take damage');
    assert.equal((await state()).hp, 15);

    // A skill roll goes to Foundry's chat.
    const before = (await state()).chat.length;
    await page.evaluate(() => [...document.querySelectorAll('.foundcloud-view .cc-skill, .foundcloud-view [data-skill], .foundcloud-view .skill-row')].find((e) => /Stealth/.test(e.textContent))?.click());
    await page.waitForFunction((n) => game.messages.size > n, { timeout: 10000 }, before).catch(() => {});
    const afterRoll = await state();
    assert.ok(afterRoll.chat.length > before, 'a roll in the chat');

    // Fire Bolt with the level 1 slot.
    await page.evaluate(() => [...document.querySelectorAll('.foundcloud-view .cc-action')].find((a) => /Fire Bolt/.test(a.textContent)).querySelector('.cc-btn-do').click());
    await page.waitForSelector('.cc-modal select', { timeout: 10000 });
    await click('.cc-modal-choice', 'Cast');
    assert.equal((await state()).slot, 0);
    await click('.cc-modal-cancel');
    assert.ok((await state()).chat.some((line) => /Fire Bolt/.test(line)), 'the cast is in the chat');

    // A long rest brings the slot back.
    await click('.foundcloud-view .cc-rests .cc-btn', 'Long Rest');
    // The D&D system asks first, in its own window.
    const confirmed = await page.waitForFunction(() => {
      const windows = [...document.querySelectorAll('.application, .app, dialog')].filter((w) => !w.closest('.foundcloud-simple') && /rest/i.test(w.textContent));
      const button = windows.flatMap((w) => [...w.querySelectorAll('button')]).find((b) => /^\s*(long )?rest\s*$/i.test(b.textContent) || b.dataset.action === 'rest' || (b.type === 'submit' && /rest/i.test(b.textContent)));
      if (button) { button.click(); return button.textContent.trim() || 'clicked'; }
      return false;
    }, { timeout: 10000 }).then((h) => h.jsonValue()).catch(async () => {
      throw new Error(`no rest dialog: ${await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | '))}`);
    });
    t.diagnostic(`rest dialog: ${confirmed}`);
    await page.waitForFunction(() => game.actors.getName('Mira').system.spells.spell1.value > 0, { timeout: 15000 }).catch(() => {});
    assert.ok((await state()).slot > 0, 'the slot is back');

    // Importing again keeps what was played.
    await page.evaluate(() => game.actors.getName('Mira').update({ 'system.attributes.hp.value': 9 }));
    await page.evaluate(async (row) => {
      const { DiceCloudImporter } = await import('/modules/foundcloud/scripts/dicecloud-importer.js');
      await new DiceCloudImporter({ getCharacter: async () => row }).importCharacter('abc');
    }, ROW);
    assert.equal((await state()).hp, 9, 'importing again keeps the HP played here');
    assert.equal(await page.evaluate(() => game.actors.filter((a) => a.name === 'Mira').length), 1, 'still one Mira');

    // The other sheets show the same character: the old layout, the legacy
    // sheet, and the D&D system's own (which also shows the import is valid data).
    const sheets = await page.evaluate(async () => {
      const actor = game.actors.getName('Mira');
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // ApplicationV2 gives the element; the older Application gives it wrapped (jQuery).
      const textOf = (app) => (app.element instanceof HTMLElement ? app.element : app.element?.[0])?.textContent?.replace(/\s+/g, ' ') || '';
      const out = {};
      await actor.sheet.close();
      await game.settings.set('foundcloud', 'oldLayout', true);
      await actor.sheet.render(true);
      await wait(1500);
      out.oldLayout = textOf(actor.sheet);
      await actor.sheet.close();
      await game.settings.set('foundcloud', 'oldLayout', false);
      const classes = CONFIG.Actor.sheetClasses.character;
      for (const [name, key] of [['legacy', 'foundcloud.FoundCloudSheet'], ['dnd5e', Object.keys(classes).find((k) => k.startsWith('dnd5e.') && classes[k].default) || Object.keys(classes).find((k) => k.startsWith('dnd5e.'))]]) {
        const sheet = new classes[key].cls(classes[key].cls.prototype instanceof foundry.applications?.api?.ApplicationV2 ? { document: actor } : actor);
        try { await sheet.render(true); } catch (error) { out[`${name}Error`] = `${key}: ${error.message}`; }
        await wait(1500);
        out[name] = textOf(sheet) || `(nothing shown by ${key})`;
        await sheet.close();
      }
      return out;
    });
    for (const [name, text] of Object.entries(sheets)) {
      assert.match(text, /Mira/, `the ${name} sheet shows the character`);
      assert.match(text, /Fire Bolt|Rapier/, `the ${name} sheet shows what Mira can do`);
    }

    assert.deepEqual(errors.filter((e) => !/favicon|Failed to load resource/.test(e)), []);
  });
}));
