/**
 * A real Foundry for tests: the ones installed on this machine, started as extra
 * servers with their own data folder in the temp directory.
 *
 * It copies the activated Foundry's Config/license.json into that folder, and
 * deletes the folder after. FOUNDRY_DATA says where the activated Foundry keeps
 * its data, when not in the usual place.
 *
 * Other Foundry versions go in ~/FoundryVTT-versions (or FOUNDRY_VERSIONS), each
 * in a folder of its own: the Node.js build unzipped, or on Windows what
 * 7-Zip finds in the installer ($PLUGINSDIR/app-64.7z, its resources/app). An older
 * Foundry that wants an older Node uses a node-v* folder there (nodejs.org's
 * zip). FOUNDRY_APPS adds installs anywhere else (";" between).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, launchOptions } from '../browser/browser.js';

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

export const skip = !APPS.length ? 'no Foundry installed here'
  : !fs.existsSync(LICENSE) ? `Foundry is not activated (no ${LICENSE})` : false;

const releaseOf = (app) => JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).release || {};
export const RUNS = APPS.flatMap((app) => {
  const release = releaseOf(app);
  return (RUNS_ON[release.generation] || []).filter((version) => !ONLY || ONLY.includes(version)).map((version) => ({ app, release, version }));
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

/** The Node this Foundry runs on: the one running the test if that fits, else one in ~/FoundryVTT-versions. */
function nodeFor(app) {
  if (process.env.FOUNDRY_NODE) return process.env.FOUNDRY_NODE;
  const wants = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).engines?.node || '';
  const least = Number(/>=\s*(\d+)/.exec(wants)?.[1] || 0);
  const below = Number(/<\s*(\d+)/.exec(wants)?.[1] || Infinity);
  const fits = (major) => major >= least && major < below;
  if (fits(Number(process.versions.node.split('.')[0]))) return process.execPath;
  const other = fs.readdirSync(VERSIONS_DIR).find((name) => fits(Number(/^node-v(\d+)/.exec(name)?.[1] || NaN)));
  if (!other) throw new Error(`This Foundry wants Node ${wants}: unzip one into ${VERSIONS_DIR}`);
  return path.join(VERSIONS_DIR, other, process.platform === 'win32' ? 'node.exe' : 'bin/node');
}

/** Start Foundry on that folder; resolves once it answers. */
async function startFoundry(app, dir, port, log) {
  const child = spawn(nodeFor(app), [path.join(app, 'main.mjs'), `--dataPath=${dir}`, `--port=${port}`, '--noupnp', '--noupdate'], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'] });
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

/**
 * Start run `i` and join its world as the Gamemaster with the module on. Gives
 * { page, errors }; what it started ends with the test `t`. `prepare(page)` runs
 * before anything is opened.
 */
export async function openWorld(t, run, i, { browserArgs = [], prepare = null } = {}) {
  const { version } = run;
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
  const options = launchOptions({ defaultViewport: { width: 1400, height: 1000 } });
  browser = await puppeteer.launch({ ...options, args: [...options.args, ...browserArgs] });
  const page = await browser.newPage();
  await prepare?.(page);
  const errors = [];
  const own = new Set(); // what Foundry logs by itself, before the module is on
  let note = (text) => own.add(text);
  page.on('pageerror', (e) => note(e.message));
  page.on('console', (m) => { if (m.type() === 'error') note(m.text()); });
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

  // Turn the module on. From here errors count, apart from those Foundry had without it.
  if (own.size) t.diagnostic(`Foundry's own errors: ${[...own].join(' || ').slice(0, 600)}`);
  note = (text) => { if (!own.has(text)) errors.push(text); };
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
  return { page, errors };
}
