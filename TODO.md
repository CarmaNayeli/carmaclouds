# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] Chrome Web Store: submitted for review on 2026-12-22. When it is approved, add the store link to the install steps on the website (website/components/HomeTab.tsx); if it is rejected, fix what the email names and submit again
- [ ] List the extension on Edge Add-ons: needs your Microsoft Partner Center account; see "Edge Add-ons, in short" in docs/STORE-LISTING.md
- [ ] Set up an SMTP provider in Supabase with carmaclouds.com (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address

## Later

- [ ] D&D Beyond characters: build it properly (sync and all three sheets), or delete packages/core/src/ir/dndbeyond.ts. The sync was taken out in 2.8.40 because no sheet showed the characters

## FoundCloud

- [ ] Press Sync once in a real Foundry world signed in to CarmaClouds: the automated test uses real Foundry but a stand-in for the cloud
