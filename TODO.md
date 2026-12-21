# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## FoundCloud

- [ ] Unzip the Node.js builds of Foundry 12 and 13 (from the foundryvtt.com account) into ~/FoundryVTT-versions, so `npm run test:foundry` also covers dnd5e 3.x and 4.x; Foundry 14 with dnd5e 5.3.3 and 6.1.2 is covered now
- [ ] Press Sync in a real Foundry world signed in to CarmaClouds; the automated test doesn't sign in, so syncing with Roll20 and Owlbear has only run on the stand-in
- [ ] Run the real characters through real Foundry, as was done on the stand-in (needs an OK: they would be written to a throwaway world that is deleted after)

## Accounts and stores

- [ ] List the extension on the Chrome Web Store and Edge Add-ons
- [ ] Get a domain for CarmaClouds and point the website at it (Vercel), so email can be sent from it
- [ ] Set up an SMTP provider in Supabase with that domain (the built-in one sends 2 emails an hour). Then decide whether new accounts must confirm their address
- [ ] Turn on Supabase's CAPTCHA (Cloudflare Turnstile) for guest sign-ups

