# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons: needs your developer accounts; the texts, answers and pictures are ready in docs/STORE-LISTING.md
- [ ] Buy a domain for CarmaClouds and point the website at it (Vercel), so email can be sent from it
- [ ] Set up an SMTP provider in Supabase with that domain (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address

## D&D Beyond

- [ ] Show synced D&D Beyond characters on the sheets, or remove the sync: they are saved in clouds_character_ir only, which no character list reads (packages/carmaclouds/src/background.js:1008)

## FoundCloud

- [ ] Press Sync once in a real Foundry world signed in to CarmaClouds: the automated test uses real Foundry but a stand-in for the cloud
