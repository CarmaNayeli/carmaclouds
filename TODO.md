# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## FoundCloud

- [ ] Try 2.8.31 in a real Foundry world (v13, then v14) with dnd5e 3.x, 4.x and 5.x: import a character, play it in the standard view, re-import, press Sync. Only a stand-in for Foundry has run it so far
- [ ] Check the old sheet layouts ("Use the old sheet layout") in a real Foundry world; the tests don't cover them

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons
- [ ] Set up an SMTP provider in Supabase (the built-in one sends 2 emails an hour), then decide whether new accounts must confirm their address
- [ ] Turn on Supabase's CAPTCHA (Cloudflare Turnstile) for guest sign-ups

## OwlCloud

- [ ] Offer Lucky, Halfling Luck, Elven Accuracy, Bardic Inspiration and Wild Magic Surge, as the Roll20 sheet does (packages/core/src/modules/character-trait-popups.js:179)
- [ ] Size the panel to the window instead of a fixed height (packages/carmaclouds/owlbear-extension/popover.js:673)
