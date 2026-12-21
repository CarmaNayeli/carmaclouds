# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## FoundCloud

- [ ] Try FoundCloud in a real Foundry world (v13, then v14) with dnd5e 3.x, 4.x and 5.x: import a character, play it in the standard view, re-import, press Sync. Only a stand-in for Foundry has run it so far
- [ ] Support dnd5e 6.x, the version Foundry 14 installs now (6.1.2); the importer is built and tested for 2.x to 5.x, and module.json says verified for Foundry 13
- [ ] Check the old sheet layouts ("Use the old sheet layout") in a real Foundry world; the tests don't cover them

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons
- [ ] Get a domain for CarmaClouds and point the website at it (Vercel), so email can be sent from it
- [ ] Set up an SMTP provider in Supabase with that domain (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address
- [ ] Turn on Supabase's CAPTCHA (Cloudflare Turnstile) for guest sign-ups

