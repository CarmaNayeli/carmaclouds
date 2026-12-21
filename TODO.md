# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons: needs your developer accounts; the texts, answers and pictures are ready in docs/STORE-LISTING.md
- [ ] carmaclouds.com: point the DNS in Cloudflare at 94.237.118.29 (DNS only), then get the certificate on cnc and move the links from carmaclouds.vercel.app. Keep the Vercel site up: installed copies update from it
- [ ] Set up an SMTP provider in Supabase with carmaclouds.com (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address

## D&D Beyond

- [ ] Show synced D&D Beyond characters on the sheets, or remove the sync: they are saved in clouds_character_ir only, which no character list reads (packages/carmaclouds/src/background.js:1008)

## FoundCloud

- [ ] Press Sync once in a real Foundry world signed in to CarmaClouds: the automated test uses real Foundry but a stand-in for the cloud
