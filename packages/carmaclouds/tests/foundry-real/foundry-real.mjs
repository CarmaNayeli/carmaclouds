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
 * Needs Foundry installed and activated here; host.mjs says how it is found, and
 * how to add other Foundry versions.
 *
 * Run `npm run build` first. Not part of CI: Foundry is licensed software.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { RUNS, openWorld, skip } from './host.mjs';
import { load } from '../load.js';
import { raw } from '../foundry-fixture.js';

const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');
const ROW = { character_name: 'Mira', dicecloud_character_id: 'abc', id: 'row', foundcloud_parsed_data: parseForFoundCloud(raw(), 'abc') };

/**
 * The cloud, in the page: answers what the module asks Supabase, so its own
 * sign-in, reading and saving run without an account or anyone's data.
 */
const cloud = () => {
  window.cloud = { live: {}, unknown: [] };
  const real = window.fetch;
  const user = { id: 'u1', aud: 'authenticated', email: 'mira@example.test' };
  const token = ['{"alg":"none"}', JSON.stringify({ sub: 'u1', exp: 9999999999 }), 'x'].map((x) => btoa(x).replace(/=+$/, '')).join('.');
  window.fetch = async (input, options) => {
    const url = String(input?.url || input);
    if (!/\.supabase\.co\//.test(url)) return real(input, options);
    const answer = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/auth/v1/token')) return answer({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 9999999999, user });
    if (url.includes('/auth/v1/user')) return answer(user);
    const { live } = window.cloud;
    if (url.includes('/rpc/save_live_state')) {
      const { p_app: app, p_state: state, p_dicecloud_character_id: id } = JSON.parse(options.body);
      if (id === 'abc') live[app] = state;
      return answer(id === 'abc');
    }
    if (url.includes('/clouds_characters')) {
      if (url.includes('sharedAt')) return answer([{ sharedAt: live.shared?.at ?? null, offered: live.foundcloud?.play?.hp ?? null, roll20Chosen: live.rollcloud?.state?.lists?.chosen ?? null, roll20Sync: live.rollcloud?.state?.lists?.switchSync ?? null }]);
      if (url.includes('select=live_state')) return answer([{ live_state: live }]);
      // The character, read again to flip a switch.
      if (url.includes('select=*') && window.cloud.row) return answer(window.cloud.row);
      return answer([]);
    }
    window.cloud.unknown.push(url);
    return answer([]);
  };
};

// Each in its own Foundry on its own port, three at a time.
describe('FoundCloud in a real Foundry', { concurrency: 3 }, () => RUNS.forEach((run, i) => {
  const { version } = run;
  test(`Foundry ${run.release.generation}.${run.release.build} with dnd5e ${version}`, { skip, timeout: 300000 }, async (t) => {
    const { page, errors } = await openWorld(t, run, i, { prepare: (page) => page.evaluateOnNewDocument(cloud) });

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

    // Foundry's own attack uses up the arrows picked in DiceCloud.
    const arrows = await page.evaluate(async () => {
      const actor = game.actors.getName('Mira');
      const bow = actor.items.find((i) => i.flags?.foundcloud?.id === 'bow');
      const quiver = actor.items.find((i) => i.flags?.foundcloud?.id === 'arrows');
      const activity = bow.system.activities?.contents?.[0];
      const target = activity ? activity.consumption.targets.find((t) => t.type === 'material')?.target : bow.system.consume?.target;
      const before = quiver.system.quantity;
      if (activity) await activity.use({}, { configure: false }, { create: false });
      else await bow.use({}, { configureDialog: false, createMessage: false });
      return { target, quiver: quiver.id, before, after: actor.items.get(quiver.id).system.quantity };
    });
    t.diagnostic(`arrows: ${JSON.stringify(arrows)}`);
    assert.equal(arrows.target, arrows.quiver, 'the shortbow uses up the arrows');
    assert.equal(arrows.after, arrows.before - 1, 'an arrow is gone');

    // The standard view shows the character.
    await page.evaluate(() => game.actors.getName('Mira').sheet.render(true));
    await page.waitForSelector('.foundcloud-view .cc-sheet, .foundcloud-view [class*="cc-"]', { timeout: 30000 });
    const shown = await page.evaluate(() => document.querySelector('.foundcloud-view')?.textContent.replace(/\s+/g, ' ').slice(0, 200));
    assert.match(shown, /Mira/);
    // The sling has nothing picked in DiceCloud: the card says so.
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.foundcloud-view .cc-action')].find((a) => a.dataset.name === 'sling')?.querySelector('.cc-action-hint')?.textContent), 'Pick ammo');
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
    // Only the sheet dims behind the question, so the chat stays readable.
    assert.deepEqual(await page.evaluate(() => [
      getComputedStyle(document.querySelector('.cc-modal-overlay')).backgroundColor,
      getComputedStyle(document.querySelector('.foundcloud-view')).filter,
    ]), ['rgba(0, 0, 0, 0)', 'brightness(0.45)']);
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, `foundry-${run.release.generation}-${version}-question.png`) });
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

    // Then it offers to choose the spells. More than allowed is fine, with a warning.
    await page.waitForSelector('.cc-offer-prepare', { timeout: 10000 });
    await click('.cc-offer-prepare .cc-modal-choice', 'Prepare spells');
    const inFoundry = () => page.evaluate(() => Object.fromEntries(game.actors.getName('Mira').items.filter((i) => ['Bless', 'Bane', 'Aid'].includes(i.name))
      .map((i) => [i.name, !!(typeof i.system.prepared === 'number' ? i.system.prepared : i.system.preparation.prepared)])));
    assert.deepEqual(await inFoundry(), { Bless: true, Bane: false, Aid: false });
    await page.evaluate(() => [...document.querySelectorAll('.cc-preparing .cc-switch')].find((r) => r.textContent.startsWith('Bane')).querySelector('input').click());
    await settle();
    assert.deepEqual(await inFoundry(), { Bless: true, Bane: true, Aid: false });
    assert.match(await page.evaluate(() => document.querySelector('.cc-preparing').textContent), /2 of 1 prepared.*1 more than you can normally prepare/);
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, `foundry-${run.release.generation}-${version}-prepare.png`) });
    await click('.cc-prepare-done');

    // Importing again keeps what was played.
    await page.evaluate(() => game.actors.getName('Mira').update({ 'system.attributes.hp.value': 9 }));
    await page.evaluate(async (row) => {
      const { DiceCloudImporter } = await import('/modules/foundcloud/scripts/dicecloud-importer.js');
      await new DiceCloudImporter({ getCharacter: async () => row }).importCharacter('abc');
    }, ROW);
    assert.equal((await state()).hp, 9, 'importing again keeps the HP played here');
    assert.deepEqual(await inFoundry(), { Bless: true, Bane: true, Aid: false }, 'and the spells prepared here');
    assert.equal(await page.evaluate(() => game.actors.filter((a) => a.name === 'Mira').length), 1, 'still one Mira');

    // Sync: signed in, what is played here is saved to the cloud.
    await page.evaluate(() => game.foundcloud.bridge.signIn('mira@example.test', 'x'));
    await page.evaluate(() => game.actors.getName('Mira').update({ 'system.attributes.hp.value': 8 }));
    await page.waitForFunction(() => window.cloud.live.foundcloud?.play?.hp?.[0] === 8, { timeout: 15000 });
    // Prepared here, for the other sheets to take; also from the D&D system's own sheet.
    await page.evaluate(() => {
      const item = game.actors.getName('Mira').items.getName('Aid');
      return item.update(typeof item.system.prepared === 'number' ? { 'system.prepared': 1 } : { 'system.preparation.prepared': true });
    });
    await page.waitForFunction(() => ['bane', 'aid'].every((id) => window.cloud.live.foundcloud?.state?.chosen?.some((c) => c[1] === id && c[2])), { timeout: 15000 });
    assert.deepEqual(await page.evaluate(() => window.cloud.live.foundcloud.play.choices.map((c) => c.slice(1, 3))), [['bane', true], ['aid', true]]);
    // Chosen on Roll20 later, with the setting on: this sheet follows by itself.
    await page.evaluate(() => {
      window.cloud.live.rollcloud = { savedAt: Date.now(), state: { lists: { switchSync: [true, Date.now()], chosen: [['prepare', 'bless', false, Date.now() + 1], ['prepare', 'aid', false, 5]] } } };
      return game.foundcloud.playSync.look(game.actors.getName('Mira'));
    });
    assert.deepEqual(await inFoundry(), { Bless: false, Bane: true, Aid: true }, 'only what was chosen later');

    // A switch flipped here: the character is worked out again, keeping what was played, and the others hear of it.
    const ac = () => page.evaluate(() => game.actors.getName('Mira').system.attributes.ac.value);
    const acBefore = await ac();
    const hpBefore = (await state()).hp;
    await page.evaluate((row) => { window.cloud.row = row; }, ROW);
    await page.evaluate(() => [...document.querySelectorAll('.foundcloud-view .cc-switch')].find((r) => r.textContent.startsWith('Barkskin')).querySelector('input').click());
    await page.waitForFunction((n) => game.actors.getName('Mira').system.attributes.ac.value === n, { timeout: 20000 }, acBefore + 2);
    await page.evaluate(() => game.foundcloud.playSync.switching);
    assert.equal((await state()).hp, hpBefore, 'what was played stays');
    await page.waitForFunction(() => window.cloud.live.foundcloud?.state?.chosen?.some((c) => c[0] === 'switch' && c[1] === 'bark' && c[2]), { timeout: 15000 });
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.foundcloud-view .cc-switch')].find((r) => r.textContent.startsWith('Barkskin')).querySelector('input').checked));
    if (process.env.CC_SHOT) await page.screenshot({ path: path.join(process.env.CC_SHOT, `foundry-${run.release.generation}-${version}-switch.png`) });
    assert.equal(await page.evaluate(() => game.foundcloud.playSync.sameSpells(game.actors.getName('Mira'))), true);
    // Roll20 has other HP and one less slot: the button asks which is right.
    await page.evaluate(() => {
      const { play } = structuredClone(window.cloud.live.foundcloud);
      play.hp[0] = 30;
      play.pools.find(([id]) => id === 'slot1')[2] = 0;
      window.cloud.live.rollcloud = { savedAt: Date.now(), play };
    });
    await page.evaluate(() => game.actors.getName('Mira').sheet.render(true));
    await click('.foundcloud-view .cc-rests .cc-btn', 'Sync');
    await page.waitForSelector('.cc-sync', { timeout: 10000 });
    assert.match(await page.evaluate(() => document.querySelector('.cc-sync').textContent), /Roll20/);
    await page.evaluate(() => { const pick = document.querySelector('.cc-sync input[value="rollcloud"]'); pick.checked = true; pick.dispatchEvent(new Event('change', { bubbles: true })); });
    await click('.cc-sync-all', 'Use Roll20 on every sheet');
    await page.waitForFunction(() => game.actors.getName('Mira').getFlag('foundcloud', 'syncedAt') > 0, { timeout: 10000 });
    let now = await state();
    assert.deepEqual([now.hp, now.slot], [30, 0], 'has what Roll20 had');
    assert.equal(await page.evaluate(() => window.cloud.live.shared.from), 'rollcloud');
    // Owlbear pressed Sync: this sheet follows by itself.
    await page.evaluate(() => {
      const { play } = structuredClone(window.cloud.live.rollcloud);
      play.hp[0] = 21;
      window.cloud.live.shared = { at: Date.now() + 1, from: 'owlcloud', play };
    });
    await page.waitForFunction(() => game.actors.getName('Mira').system.attributes.hp.value === 21, { timeout: 25000 });
    assert.deepEqual(await page.evaluate(() => window.cloud.unknown), []);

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
