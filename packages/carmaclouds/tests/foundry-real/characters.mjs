/**
 * Many characters through a real Foundry: each is imported, compared with what
 * DiceCloud says, shown in our sheet and the D&D system's own, played, imported
 * again and deleted. Reads one {"raw": <DiceCloud data>} per line from stdin and
 * prints counts, with a few short samples of what went wrong.
 *
 *   <lines> | node tests/foundry-real/characters.mjs
 *
 * DND5E picks the D&D versions, as in foundry-real.mjs. The world is in the temp
 * directory and is deleted after; the browser reaches nothing but that Foundry.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RUNS, openWorld, skip } from './host.mjs';
import { load } from '../load.js';

const { parseForFoundCloud } = await load('src/content/dicecloud-extraction.js');
const { differences } = await load('src/common/sheet-sync.js');
const ROWS = fs.readFileSync(0, 'utf8').split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line).raw)
  .filter((raw) => raw?.properties?.length)
  .map((raw, i) => ({ character_name: `Character ${i}`, dicecloud_character_id: `c${i}`, id: `r${i}`, foundcloud_parsed_data: parseForFoundCloud(raw, `c${i}`) }));

describe(`${ROWS.length} characters in a real Foundry`, { concurrency: 3 }, () => RUNS.forEach((run, i) => {
  test(`Foundry ${run.release.generation}.${run.release.build} with dnd5e ${run.version}`, { skip, timeout: 900000 }, async (t) => {
    const { page, errors } = await openWorld(t, run, i, { browserArgs: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
    const bad = {};
    const seen = {};
    const note = (what, sample) => { (bad[what] ||= { times: 0, samples: [] }).times += 1; if (bad[what].samples.length < 3) bad[what].samples.push(String(sample).slice(0, 300)); };
    for (const row of ROWS) {
      errors.length = 0;
      const got = await page.evaluate(async (row) => {
        const { DiceCloudImporter } = await import('/modules/foundcloud/scripts/dicecloud-importer.js');
        const core = await import('/modules/foundcloud/scripts/cc-core.js');
        const importer = new DiceCloudImporter({ getCharacter: async () => row });
        const out = { problems: [], pairs: [] };
        let step = 'import';
        let actor = null;
        try {
          actor = await importer.importCharacter(row.dicecloud_character_id);
          const ir = JSON.parse(actor.getFlag('foundcloud', 'ir') || 'null');
          if (!ir) throw new Error('no IR kept');
          const parsed = row.foundcloud_parsed_data;
          out.pairs.push(['as DiceCloud says', core.diceCloudPlay(ir, parsed), core.actorPlay(actor, ir)]);
          const coin = /^(platinum|gold|electrum|silver|copper)(\s+(pieces?|coins?))?$|^(pp|gp|ep|sp|cp)$|^coins?$/i;
          const wanted = [...ir.actions.filter((a) => a.name && (a.active || (a.kind === 'spell' && a.spell?.prepared === false))), ...ir.inventory.filter((x) => x.name && !coin.test(x.name.trim()))];
          const ids = new Set(actor.items.map((x) => x.flags?.foundcloud?.id));
          const missing = wanted.filter((x) => !ids.has(x.id));
          if (missing.length) out.problems.push(['items missing', missing.map((x) => x.kind || 'item').join()]);
          out.items = actor.items.size;
          const invalid = (actor.items.invalidDocumentIds?.size || 0) + actor.items.filter((x) => x.invalid).length;
          if (invalid) out.problems.push(['invalid items', invalid]);
          const levels = actor.items.filter((x) => x.type === 'class').reduce((n, x) => n + x.system.levels, 0);
          if (levels !== (parsed.level || 1)) out.problems.push(['levels', `${levels} for ${parsed.level}`]);

          step = 'our sheet';
          await actor.sheet.render(true);
          for (let n = 0; n < 60 && !document.querySelector('.foundcloud-view .cc-play'); n += 1) await new Promise((r) => setTimeout(r, 50));
          if (!document.querySelector('.foundcloud-view .cc-play')) out.problems.push(['our sheet is empty', '']);
          await actor.sheet.close({ animate: false });

          step = 'the system sheet';
          const classes = CONFIG.Actor.sheetClasses.character;
          const key = Object.keys(classes).find((k) => k.startsWith('dnd5e.') && classes[k].default) || Object.keys(classes).find((k) => k.startsWith('dnd5e.'));
          const Sheet = classes[key].cls;
          const v2 = !!foundry.applications?.api?.ApplicationV2 && Sheet.prototype instanceof foundry.applications.api.ApplicationV2;
          const system = new Sheet(v2 ? { document: actor } : actor);
          if (v2) await system.render(true); else await system._render(true);
          await system.close({ animate: false });

          step = 'play';
          const sheet = core.sheetOf(actor, ir);
          if (core.updatesFor(actor, sheet, ir).items.length) out.problems.push(['changes items without play', '']);
          const CC = window.CarmaCloudsCore;
          for (const a of ir.attributes.filter((x) => ['spellSlot', 'resource', 'hitDice', 'healthBar'].includes(x.type) && x.active && x.total > 0)) {
            CC.adjustPool(sheet, ir, a.id, -Math.ceil(CC.currentOf(sheet, ir, a) / 2));
          }
          const change = core.updatesFor(actor, sheet, ir);
          await actor.update(change.actor);
          if (change.items.length) await actor.updateEmbeddedDocuments('Item', change.items);
          const played = core.actorPlay(actor, ir);
          if (JSON.stringify(played.pools) === JSON.stringify(out.pairs[0][2].pools) && played.pools.some((p) => p[2] > 0)) out.problems.push(['play did not stick', '']);
          const back = core.sheetOf(actor, ir);
          const pools = new Set(played.pools.map(([, name]) => name)); // what is spent; not helpers like "Spell Level"
          for (const a of ir.attributes.filter((x) => x.active && pools.has(x.name))) {
            const [want, have] = [CC.currentOf(sheet, ir, a), CC.currentOf(back, ir, a)];
            if (want !== have) out.problems.push(['spent pool reads back differently', `${a.type}: ${want} became ${have} of ${a.total}, ${a.variableName} "${a.name}"; on the actor ${JSON.stringify(Object.values(actor.system.resources).map((r) => [r.label, r.value, r.max]))}; kept ${JSON.stringify(back.sheetPools[a.id] || null)}`]);
          }

          step = 'import again';
          const count = actor.items.size;
          await importer.importCharacter(row.dicecloud_character_id);
          if (actor.items.size !== count) out.problems.push(['importing again changes the number of items', `${count} to ${actor.items.size}`]);
          out.pairs.push(['importing again keeps play', played, core.actorPlay(actor, ir)]);
        } catch (error) {
          out.problems.push([`${step} fails`, error.stack || error.message]);
        }
        await actor?.delete();
        return out;
      }, row).catch((error) => ({ problems: [['the page fails', error.message]], pairs: [] }));
      seen.characters = (seen.characters || 0) + 1;
      seen.items = (seen.items || 0) + (got.items || 0);
      for (const [what, sample] of got.problems) note(what, sample);
      for (const [what, a, b] of got.pairs) for (const d of differences([{ play: a }, { play: b }])) note(what, `${d.label}: ${d.values.join(' and ')}`);
      for (const error of errors.filter((e) => !/favicon|Failed to load resource|Supabase|Not allowed to load local/.test(e))) note('error in the page', error);
    }
    t.diagnostic(JSON.stringify(seen));
    for (const [what, { times, samples }] of Object.entries(bad)) t.diagnostic(`${times}x ${what}: ${samples.join(' || ')}`);
    assert.deepEqual(Object.keys(bad), []);
  });
}));
