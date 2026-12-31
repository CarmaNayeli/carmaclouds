# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email, except those under Benched.

- [ ] Merge Dependabot's node-forge 1.4.5 to 1.5.0 bump (pull request #19) once its checks pass

## Benched

- [ ] Firefox Add-ons: when Mozilla approves 2.8.49 (the first listed version), run `node scripts/firefox-fetch-signed.mjs`, commit and push website/public/carmaclouds-firefox.xpi and firefox-updates.json (that makes the GitHub release), and add the store link (https://addons.mozilla.org/en-US/firefox/addon/carmaclouds/) to the Firefox card in website/components/HomeTab.tsx and the README
  Benched: waiting for Mozilla's review of the first listed version (since 2026-12-25)
- [ ] Dependabot alert: domutils (medium), only in web-ext's Firefox checker (through cheerio and cheerio-select). Forcing domutils 4.1.2 breaks the checker (css-select 5 needs domutils 3; css-select 7 lacks what cheerio-select 2.1 calls), so wait for web-ext or cheerio to move to domutils 4, then update and rerun every check. linkedom (tests) can take 4.1.2 already
  Benched: waiting for web-ext or cheerio to release a version that works with domutils 4 (since 2026-12-23); the GitHub alerts are dismissed as a tolerable risk
