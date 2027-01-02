# Development

## Where things are

| Folder | What it holds |
| --- | --- |
| `packages/carmaclouds/src` | The browser extension: background script, popup, content scripts, and the Roll20 sheet window (`popup-sheet.html`) |
| `packages/carmaclouds/owlbear-extension` | OwlCloud, the panel inside Owlbear Rodeo |
| `packages/carmaclouds/foundry-module` | FoundCloud, the Foundry VTT module |
| `packages/core/src/ir` | Turns DiceCloud data into a character that isn't tied to one game system |
| `packages/core/src/render` | Draws the standard sheet all three tabletops use |
| `packages/core/src/modules` | Plain scripts for the Roll20 sheet window |
| `website` | carmaclouds.com (Next.js, exported as static files) |
| `supabase` | Database migrations, edge functions and their tests |

The separate extensions from before CarmaClouds (RollCloud, OwlCloud, FoundCloud, CoyoteCloud) and the Pip Discord bot were kept in `deprecated-versions/` until 2.8.47. They are still in git history: `git show 6ef6e29:deprecated-versions/...`.

Generated, so don't edit: `packages/carmaclouds/dist*`, `foundry-module/scripts/cc-core.js`, `foundry-module/styles/cc-sheet.css`, and in `website/public`: the zips, the `.xpi`, `firefox-updates.json`, `foundry-module/` and `extension/owlbear-extension/`.

## Build

```bash
npm ci
npm run build
```

This needs Node 24 and, for the zips, 7-Zip on the PATH. It writes:

- `packages/carmaclouds/dist` (Firefox) and `dist-chrome` (Chrome and Edge); load either as an unpacked extension
- the Foundry module, the Owlbear extension and the zips in `website/public`

`npm run dev` rebuilds the extension when files change. The website has its own packages: `cd website && npm ci && npm run dev`.

## Tests

| Command | What it checks |
| --- | --- |
| `npm test` | Unit tests, and that every file has the same version |
| `npm run test:browser -w @carmaclouds/carmaclouds` | The built extension, OwlCloud and FoundCloud in a real Chrome, with stand-ins for the cloud and the tabletops. Build first |
| `npm run test:foundry -w @carmaclouds/carmaclouds` | FoundCloud in real Foundry. Needs an installed and activated Foundry; other versions in `~/FoundryVTT-versions` are tested too |
| `npm run lint:firefox -w @carmaclouds/carmaclouds` | Mozilla's checks. Mozilla warns about every HTML insertion; the ones already checked are listed in `packages/carmaclouds/scripts/firefox-lint-checked.json` and hidden, so it fails only on an error or a new one. After making sure a new one escapes its values, add it with `npm run lint:firefox -w @carmaclouds/carmaclouds -- --update` |
| `npx tsc --noEmit` in `packages/core` | Types |

The edge functions' tests run with Deno; the command is at the top of `supabase/tests/functions.test.ts`. GitHub runs everything except real Foundry, Mozilla's checks and the type check on every push.

## Release

1. Describe the version in `packages/carmaclouds/CHANGELOG.md`.
2. `npm run sync-versions -- patch` (or `minor`, `major`, or a version number).
3. `npm run build`, run the tests, commit and push.
4. Sign the Firefox add-on: `./sign-firefox.ps1 -EnvFile ../../.env -Bump none -SkipBuild` in `packages/carmaclouds`. It needs Mozilla's `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` in `.env`. Since 2.8.49 it submits to addons.mozilla.org (listed), with `amo-metadata.json` and the source code (`git archive HEAD`, so step 3 has to be committed; `docs/FIREFOX-SOURCE.md` tells reviewers how to build it). It waits up to 20 minutes for Mozilla's review. If the review takes longer, it says so; run `node scripts/firefox-fetch-signed.mjs` once the version is approved.
5. Commit and push the new `.xpi` and `firefox-updates.json`. The signed file stays on the server without a link: the GitHub release takes its Firefox download from there, and copies installed from the website before 2.8.49 find their update through `firefox-updates.json`. The website sends people to Firefox Add-ons.
There is no Chrome step: once the tests pass on master, `.github/workflows/chrome-store.yml` uploads the new zip to the Chrome Web Store and sends it for review (`scripts/chrome-store.mjs`). If an earlier version is still in Google's review, its daily run sends the new one afterwards. If that workflow fails, the run log says why.

After step 5, GitHub publishes the website and makes a [GitHub release](https://github.com/CarmaNayeli/carmaclouds/releases) with the changelog entry and the three downloads.

## Hosting

- **carmaclouds.com** is static files behind nginx on an UpCloud server. The `publish` job in `.github/workflows/test.yml` copies them there on every push to master that passes the tests. Its key (`CNC_DEPLOY_KEY`) can only write to that folder.
- **carmaclouds.vercel.app**, the old address, only forwards (`website/vercel.json`). Pages redirect. The Owlbear extension and the update files are passed through under the old address, because installed copies still load them from there. Don't delete the Vercel project: someone else could then claim the address.
- **The database, sign-in and edge functions** are on Supabase. Migrations are in `supabase/migrations`.
