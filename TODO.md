# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email, except those under Benched.

## Accounts and stores

- [ ] Chrome Web Store: upload website/public/carmaclouds-chrome.zip (2.8.48) as an update in the developer console (https://chrome.google.com/webstore/devconsole); the store still serves 2.8.41. Every release from now on needs the same upload (docs/STORE-LISTING.md)

## Benched

- [ ] Dependabot alert: domutils (medium), only in web-ext's Firefox checker (through cheerio and cheerio-select). Forcing domutils 4.1.2 breaks the checker (css-select 5 needs domutils 3; css-select 7 lacks what cheerio-select 2.1 calls), so wait for web-ext or cheerio to move to domutils 4, then update and rerun every check. linkedom (tests) can take 4.1.2 already
  Benched: waiting for web-ext or cheerio to release a version that works with domutils 4 (since 2026-12-23); the GitHub alerts are dismissed as a tolerable risk
