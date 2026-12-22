# To do

Open items, most important first. Only `- [ ]` lines go out in the daily email.

## Accounts and stores

- [ ] Chrome Web Store: submitted for review on 2026-12-22. When it is approved, add the store link to the install steps on the website (website/components/HomeTab.tsx); if it is rejected, fix what the email names and submit again


## Sheets

- [ ] Ammunition: attacks that use up items in DiceCloud (arrows, bolts; 211 such actions in saved characters) don't spend them on the sheets yet; the IR only reads attribute costs (packages/core/src/ir/normalize.ts, consumesOf)

## Maintenance

- [ ] Update Next.js in website/ for the Dependabot alerts (7 high); also postcss there, and esbuild, minimatch and css-what in the root package-lock. Alerts under deprecated-versions/ can be dismissed, nothing there is built
