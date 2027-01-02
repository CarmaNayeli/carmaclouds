# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email, except those under Benched.

- [ ] Release 2.8.50: the popup's "Ready to Sync" card level fix is committed but not released (packages/carmaclouds/CHANGELOG.md, Unreleased)
- [ ] Replace the "4-sync" picture on the Chrome Web Store and Firefox Add-ons listings with the new docs/store/4-sync.png (the old one shows "Lvl ?")

## Benched

- [ ] Dependabot alert: domutils (medium), only in web-ext's Firefox checker (through cheerio and cheerio-select). Forcing domutils 4.1.2 breaks the checker (css-select 5 needs domutils 3; css-select 7 lacks what cheerio-select 2.1 calls), so wait for web-ext or cheerio to move to domutils 4, then update and rerun every check. linkedom (tests) can take 4.1.2 already
  Benched: waiting for web-ext or cheerio to release a version that works with domutils 4 (since 2026-12-23); the GitHub alerts are dismissed as a tolerable risk
