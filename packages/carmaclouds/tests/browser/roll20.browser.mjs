/**
 * The Roll20 script of the built extension, running on a stand-in for a Roll20
 * game page: rolls reach the chat, a critical hit doubles the next damage roll,
 * and the GM's hidden rolls stay hidden until they're revealed.
 *
 * Run with `npm run test:browser` after `npm run build`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { closeBrowser, copyExtension, launchOptions, removeDir, skipReason, tempDir, wait, waitFor } from './browser.js';

const GAME = 'https://app.roll20.net/editor/';

// The parts of Roll20 the script uses: a chat box, its Send button and the log.
// Each sent message shows up with its rolls worked out; `nextD20` fixes the die.
const PAGE = `<!DOCTYPE html><html><body>
<div id="textchat"><div class="content"></div></div>
<div id="textchat-input"><textarea></textarea><button class="btn">Send</button></div>
<script>
  window.sent = []; window.nextD20 = [10];
  window.addMessage = (text, d20s) => {
    const message = document.createElement('div');
    message.className = 'message';
    message.append(text.replace(/\\[\\[.*?\\]\\]/g, ' '));
    const formula = /\\[\\[(.*?)\\]\\]/.exec(text);
    if (formula) {
      const roll = document.createElement('span');
      roll.className = 'inlinerollresult';
      roll.title = /d20/.test(formula[1]) ? 'Rolling ' + formula[1] + ' = (' + d20s.join('+') + ')+5' : 'Rolling ' + formula[1] + ' = (3)';
      roll.textContent = '12';
      message.append(roll);
    }
    document.querySelector('#textchat .content').append(message);
  };
  document.querySelector('#textchat-input .btn').addEventListener('click', () => {
    const box = document.querySelector('#textchat-input textarea');
    if (!box.value) return;
    window.sent.push(box.value);
    const text = box.value;
    box.value = '';
    const d20s = window.nextD20;
    setTimeout(() => { // the result comes back from Roll20's server
      if (window.before) { window.before(); window.before = null; }
      window.addMessage(text, d20s);
    }, 50);
  });
</script></body></html>`;

test('Roll20: rolls, critical hits and hidden rolls', { skip: skipReason() ?? false, timeout: 120000 }, async (t) => {
  const extDir = tempDir('roll20-ext');
  const profile = tempDir('roll20-profile');
  const ext = copyExtension(path.join(extDir, 'ext'), 'http://127.0.0.1:9'); // nothing answers there
  const browser = await puppeteer.launch(launchOptions({ pipe: true, enableExtensions: [ext], userDataDir: profile }));
  t.after(async () => {
    await closeBrowser(browser);
    removeDir(profile);
    removeDir(extDir);
  });

  const swTarget = await browser.waitForTarget((target) => target.type() === 'service_worker');
  const sw = await swTarget.worker();

  const game = await browser.newPage();
  const pageErrors = [];
  game.on('pageerror', (e) => pageErrors.push(e.message));
  game.on('dialog', (d) => d.accept());
  await game.setRequestInterception(true);
  game.on('request', (request) => (request.url().startsWith('https://app.roll20.net/')
    ? request.respond({ status: 200, contentType: 'text/html', body: request.url() === GAME ? PAGE : '' })
    : request.continue()));
  await game.goto(GAME);

  const send = (message) => sw.evaluate(async (m) => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.roll20.net/*' });
    return chrome.tabs.sendMessage(tab.id, m);
  }, message);
  const roll = (name, formula, more = {}) => send({ action: 'rollFromPopout', name, formula, characterName: 'Mira', ...more });
  const sent = () => game.evaluate(() => window.sent);
  const last = async () => (await sent()).at(-1);
  const critPending = () => sw.evaluate(async () => (await chrome.storage.local.get('criticalHitPending')).criticalHitPending || null);
  const setD20 = (...dice) => game.evaluate((d) => { window.nextD20 = d; }, dice);

  await waitFor(() => roll('Stealth Check', '1d20+3').then((r) => r?.success, () => false), { what: 'the Roll20 script' });
  assert.match(await last(), /Mira - Stealth Check/);
  assert.match(await last(), /\[\[1d20\+3\]\]/);
  // The card: what changed the roll, an attack's damage, and initiative for the Turn Tracker.
  await roll('Mira rolls Longsword attack', '2d20kh1+7', { notes: ['[Advantage]', '[Bless: 1d4]'], onHit: '1d8 + 4 slashing', critMinimum: 19 });
  assert.equal(await last(), '&{template:default} {{name=Mira rolls Longsword attack}} {{Roll=[[2d20kh1+7]]}} {{Mode=Advantage}} {{Crits on=19-20}} {{On hit=1d8 + 4 slashing}} {{Effects=Bless: 1d4}}');
  await roll('Mira rolls Initiative', '1d20+2', { tracker: true });
  assert.match(await last(), /\[\[1d20\+2 &\{tracker\}\]\]/);
  await wait(300); // its result (a 10) is in, and isn't a critical hit

  // An ordinary hit leaves the damage alone.
  await roll('Greataxe Attack', '1d20+7', { critExtraDice: 1 });
  await wait(300);
  await roll('Greataxe Damage', '1d12+4');
  assert.match(await last(), /\[\[1d12\+4\]\]/);

  // Natural 20: double dice, plus Brutal Critical's, on one damage roll.
  await setD20(20);
  await roll('Greataxe Attack', '1d20+7', { critExtraDice: 1 });
  await waitFor(critPending, { what: 'the critical hit' });
  await roll('Greataxe Damage', '1d12+4');
  assert.match(await last(), /CRITICAL HIT/);
  assert.match(await last(), /\[\[2d12\+4\+1d12\]\]/);
  await roll('Greataxe Damage', '1d12+4');
  assert.match(await last(), /\[\[1d12\+4\]\]/);

  // 19 counts for a Champion; with disadvantage the lower die does.
  await setD20(19);
  await roll('Longsword Attack', '1d20+7', { critMinimum: 19 });
  await waitFor(critPending, { what: 'a critical hit on 19' });
  await roll('Longsword Damage', '1d8+4');
  await setD20(20, 6);
  await roll('Longsword Attack', '2d20kl1+7');
  await wait(400);
  assert.equal(await critPending(), null);

  // Someone else's natural 20 arriving first isn't ours.
  await setD20(8);
  await game.evaluate(() => { window.before = () => window.addMessage('Borin - Warhammer Attack [[1d20+5]]', [20]); });
  await roll('Longsword Attack', '1d20+7');
  await wait(400);
  assert.equal(await critPending(), null);

  // Anything else on the page, a frame or a site that opened the tab, can't post as the player.
  const sentBefore = (await sent()).length;
  await game.evaluate(() => {
    window.postMessage({ action: 'postChat', message: 'spoofed' }, '*');
    window.postMessage({ action: 'postChatMessageFromPopup', message: 'spoofed' }, '*');
    window.postMessage({ action: 'rollFromPopout', name: 'spoofed', formula: '1d20' }, '*');
    window.postMessage({ action: 'toggleGMMode', enabled: true }, '*');
  });
  await wait(400);
  assert.equal((await sent()).length, sentBefore, 'nothing posted');
  assert.equal(await game.evaluate(() => !!document.getElementById('silent-rolls-toggle')), false, 'no GM panel');
  // A description over several lines stays one message.
  await roll('Mira rolls Perception', '1d20+5', { conditions: ['Line one.\n!script\n/w gm two'] });
  assert.equal(await last(), '&{template:default} {{name=Mira rolls Perception}} {{Roll=[[1d20+5]]}} {{Note=Line one. !script /w gm two}}');

  // The Character Sheet button and the status bar are on the page; the sheet's Status button toggles the bar.
  await waitFor(() => game.evaluate(() => !!document.getElementById('rollcloud-status-bar') && !!document.getElementById('rollcloud-sheet-toggle-container')), { what: 'the overlay' });
  const barShown = () => game.evaluate(() => document.getElementById('rollcloud-status-bar').style.display !== 'none');
  assert.equal(await barShown(), true);
  if (process.env.CC_SHOT) await game.screenshot({ path: `${process.env.CC_SHOT}/roll20.png` });
  await send({ action: 'toggleStatusBar' });
  assert.equal(await barShown(), false);
  await send({ action: 'toggleStatusBar' });
  assert.equal(await barShown(), true);

  // Hidden rolls: nothing in chat until the GM reveals them.
  await send({ action: 'toggleGMMode', enabled: true });
  await waitFor(() => game.evaluate(() => !!document.getElementById('silent-rolls-toggle')), { what: 'the GM panel' });
  await waitFor(async () => /GM Panel is now active/.test(await last()), { what: 'the GM announcement' });
  await game.evaluate(() => {
    const toggle = document.getElementById('silent-rolls-toggle');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // A player shares their character: the card shows it, whatever letters the name has.
  await game.evaluate(() => {
    const summary = { name: 'Zoë “Ash”', class: 'Bard', level: 3, hp: 7, maxHp: 20, ac: 15, initiative: 2, conditions: ['Poisoned'] };
    const json = JSON.stringify({ type: 'ROLLCLOUD_CHARACTER_BROADCAST', character: summary });
    window.addMessage(`[ROLLCLOUD:CHARACTER:${btoa(unescape(encodeURIComponent(json)))}]`, []);
  });
  await waitFor(() => game.evaluate(() => document.getElementById('player-overview-list')?.textContent.includes('Zoë “Ash”')), { what: 'the shared character' });
  const card = await game.evaluate(() => document.getElementById('player-overview-list').textContent.replace(/\s+/g, ' '));
  assert.match(card, /HP: 7\/20/);
  assert.match(card, /AC: 15/);
  assert.match(card, /Init: \+2/);
  await game.evaluate(() => document.querySelector('.player-header-btn').click());
  assert.equal(await game.evaluate(() => document.getElementById('player-0-details').style.maxHeight), '1000px');

  const before = (await sent()).length;
  const hidden = await roll('Secret <b id="injected">Check</b>', '1d20+1');
  assert.equal(hidden.hidden, true);
  assert.equal((await sent()).length, before);
  await waitFor(() => game.evaluate(() => !!document.querySelector('.reveal-roll-btn')), { what: 'the hidden roll' });
  assert.equal(await game.evaluate(() => document.querySelectorAll('#injected').length), 0);
  await game.evaluate(() => document.querySelector('.reveal-roll-btn').click());
  await waitFor(async () => (await sent()).length === before + 1, { what: 'the revealed roll' });
  assert.match(await last(), /\[\[1d20\+1\]\]/);
  assert.match(await last(), /\{\{name=Mira - GM roll: Secret /);
  assert.equal(await game.evaluate(() => document.querySelectorAll('.reveal-roll-btn').length), 0);

  await roll('Secret Check', '1d20+1');
  await waitFor(() => game.evaluate(() => !!document.querySelector('.delete-roll-btn')), { what: 'the second hidden roll' });
  await game.evaluate(() => document.querySelector('.delete-roll-btn').click());
  assert.equal(await game.evaluate(() => document.querySelectorAll('.delete-roll-btn').length), 0);
  assert.equal((await sent()).length, before + 1);

  assert.deepEqual(pageErrors, []);
});
