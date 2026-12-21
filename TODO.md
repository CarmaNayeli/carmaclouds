# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons: needs your developer accounts; the texts, answers and pictures are ready in docs/STORE-LISTING.md
- [ ] Set up an SMTP provider in Supabase with carmaclouds.com (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address

## Later

- [ ] D&D Beyond characters: build it properly (sync and all three sheets), or delete packages/core/src/ir/dndbeyond.ts. The sync was taken out in 2.8.40 because no sheet showed the characters

## FoundCloud

- [ ] Switches in Foundry: it has the prepared spells but no switches, so they only arrive when the character is imported again. Needs the DiceCloud copy (not only the IR) with the actor, and the numbers worked out as on Owlbear (packages/carmaclouds/owlbear-extension/popover.js, applyChoices)
- [ ] Press Sync once in a real Foundry world signed in to CarmaClouds: the automated test uses real Foundry but a stand-in for the cloud
