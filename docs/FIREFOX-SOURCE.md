# Building the Firefox add-on from source (for Mozilla's reviewers)

This archive is the source of the CarmaClouds Firefox add-on at the version in `package.json`. Building it gives the same files as the submitted add-on, byte for byte.

## Build

Built on Windows 11 with Node.js 24.22.3 and npm 11.19.1. Any Node.js 24 with npm 11 should give the same result, including on Linux.

```sh
npm ci
npm run build
```

The add-on is then in `packages/carmaclouds/dist/`. Compare that folder with the contents of the submitted `.xpi` (apart from `META-INF/`, which Mozilla adds when signing).

`npm run build` also writes the Chrome copy, the Owlbear Rodeo and Foundry VTT add-ons and the website's download files. Those are not part of this submission.

Some source files in this archive use Windows line endings (CRLF). The build copies them as they are, so please don't convert them.

## What is processed and how

- `packages/carmaclouds/build.js` first compiles the shared TypeScript in `packages/core/` with tsc, then bundles the popup, background and content scripts with esbuild (see `build-tools/esbuild-extension.js`). It does not minify (only `--minify` would, and the build doesn't pass it), and nothing is obfuscated.
- The scripts in `packages/core/src/modules/` are copied into the add-on as they are.
- The only third-party code in the add-on is Supabase's JavaScript client, `@supabase/supabase-js` 2.93.3 from npm (pinned in the root `package.json` under `overrides`), bundled by esbuild.

## Trying it

With a free dicecloud.com account: make a character, open the extension, press "Connect with DiceCloud", then sync the character and press "Push to Roll20". To see the sheet, open a Roll20 game (a free Roll20 account is enough) and press the "Character Sheet" button.
