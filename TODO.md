# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] Chrome Web Store: submitted for review on 2026-12-22. When it is approved, add the store link to the install steps on the website (website/components/HomeTab.tsx); if it is rejected, fix what the email names and submit again


## Maintenance

- [ ] Dependabot alert: domutils (medium), pulled in by the build and test tools only (web-ext's Firefox checker, cheerio, linkedom). The fix needs domutils 4.1, a major step from the 3.x those tools ask for; try an npm override and rerun every check, or wait for web-ext and linkedom to update
