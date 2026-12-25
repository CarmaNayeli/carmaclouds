# Store listings: Chrome Web Store and Firefox Add-ons

## Firefox Add-ons

- **Listing:** https://addons.mozilla.org/en-US/firefox/addon/carmaclouds/ (listed from 2.8.49; earlier versions were signed unlisted for carmaclouds.com only)
- **Developer Hub:** https://addons.mozilla.org/developers/addon/carmaclouds/
- **Texts, category, homepage and license** are in `packages/carmaclouds/amo-metadata.json` and go up with every signed version, so change them there.
- **Privacy policy, icon and screenshots:** `node scripts/amo-listing.mjs` (add `--shots` to replace the screenshots).
- **Releases** go up by themselves in step 4 of the release steps (`docs/DEVELOPMENT.md`).

# Chrome Web Store

Everything to paste when listing the browser extension.

- **Package:** https://carmaclouds.com/carmaclouds-chrome.zip, the current release (made by `npm run build` into `website/public/` on master; a checkout on another branch has an older one)
- **Chrome:** https://chrome.google.com/webstore/devconsole (Google charges a one-time registration fee)
- **Listing:** https://chromewebstore.google.com/detail/carmaclouds-dicecloud-+-v/epjigoeafgchjihjemlkgckhomablfgb (live since 2026-12-25, first with 2.8.41)
- **Pictures:** `docs/store/`: five 1280x800 screenshots, numbered in the order to upload them (`node tests/browser/store-shots.mjs` in packages/carmaclouds makes them again after a build), and `promo-tile.png`, the 440x280 small promo tile (`node tests/browser/store-tile.mjs`)
- **Logo:** `packages/carmaclouds/icons/icon128.png`

The name and the short description come from the manifest.

## Chrome Web Store, step by step

1. **Make the developer account.** Go to https://chrome.google.com/webstore/devconsole and sign in with the Google account you want to publish from. Turn on 2-Step Verification for that account first: the store won't let you publish without it. Accept the developer agreement and pay the one-time registration fee.
2. **Fill in the Account page** (left menu). The publisher name is shown on the listing, so use the name you want people to see, such as Carmabella. Add a contact email and click the link in the email they send to verify it.
3. **Say you are not a trader.** The Account page asks whether you are a trader (EU rules). CarmaClouds is free and earns nothing, so choose non-trader. A trader has to show an address and phone number on the listing.
4. **Add the extension.** Click "New item" and upload `website/public/carmaclouds-chrome.zip`. The dashboard opens the new item as a draft.
5. **Store listing tab.** Paste the description from "Listing" below, and choose the category and language. Upload `packages/carmaclouds/icons/icon128.png` as the store icon, the five screenshots from `docs/store/` in their number order, and `docs/store/promo-tile.png` as the small promo tile. Leave the marquee tile and video empty. Fill in the website and support links, then click "Save draft".
6. **Privacy tab.** Paste the single purpose, then the reason for each permission from "Privacy tab" below. Answer "No" for remote code. Tick the data types listed there and nothing else, tick the three certifications, and paste the privacy policy link. Save the draft.
7. **Distribution tab.** Free, Public, and all regions.
8. **Submit.** Click "Submit for review". Paste "Notes for the reviewers" below if it asks for test instructions. In the dialog you can choose to publish as soon as it is approved. A review usually takes a few days. The cookies and scripting permissions can make it slower, and the reasons given for them are what the reviewer reads.
9. **When it is live,** send me the store link and I'll add it to the install steps on the website.

If it is rejected, the email says which rule and which part. Send it to me and I'll change what's needed.

## Listing

**Category:** Games (or Entertainment).

**Language:** English

**Website:** https://carmaclouds.com

**Support:** https://github.com/CarmaNayeli/carmaclouds/issues

**Privacy policy:** https://carmaclouds.com/privacy

**Description:**

> CarmaClouds brings your DiceCloud V2 characters to the virtual tabletop you play on.
>
> Open your character on DiceCloud, press Sync, and it is ready to play on Roll20, Owlbear Rodeo or Foundry VTT.
>
> On Roll20 the extension opens your character sheet in its own window:
> - Roll abilities, saves, skills, attacks and spells straight into the Roll20 chat
> - Track hit points, spell slots, resources, conditions and concentration
> - Edit your inventory, spells, features and companions during play
> - Equip items and see your armor class and attacks change
> - Open Quick Actions for your weapons, unarmed strikes, grapples and shoves in one place
> - Choose your prepared spells from a list with checkboxes
> - Flip switches such as Rage or Bless, and the numbers follow
> - Turn house rules on or off, such as counting ammunition or coin weight
>
> For Owlbear Rodeo and Foundry VTT there are free add-ons at carmaclouds.com. Sign in to the same account in both, and your characters show up there. You can sync hit points, spell slots, resources, switches and prepared spells between all three with a button.
>
> CarmaClouds is free and open source. There are no ads and no tracking, and you can delete everything it stores about you from inside the extension.
>
> You need a free DiceCloud account. CarmaClouds is a fan project and is not affiliated with DiceCloud, Roll20, Owlbear Rodeo or Foundry VTT.

## Privacy tab

**Single purpose:**

> Syncs the user's D&D characters from their online character sheet to the virtual tabletop they play on, and shows the character sheet there.

**Permissions:**

| Permission | Why |
| --- | --- |
| `storage` | Keeps the user's synced characters, sheet settings and sign-in on their own device. |
| `cookies` | Used only for dicecloud.com, when the user presses "Connect with DiceCloud": if the page can't hand over the user's DiceCloud login, the extension looks for it in DiceCloud's cookies. No other site's cookies are read. |
| `scripting` | Used only on an open dicecloud.com tab, when the user presses "Connect with DiceCloud": a small packaged function reads the user's DiceCloud login so the extension can fetch their characters. |
| Host: `dicecloud.com` | Reads the characters the user chooses to sync and adds the sync button to their pages. |
| Host: `app.roll20.net` | Opens the character sheet and posts the user's rolls to the Roll20 chat. |

**Remote code:** No, I am not using remote code.

**Data collected** (tick these):

- Personally identifiable information: an email address, only if the user makes an optional account
- Authentication information: the user's DiceCloud login token, kept encrypted, and the sign-in to their CarmaClouds account
- Website content: the D&D characters the user syncs

Leave the rest unticked: health, financial, personal communications, location, web history, user activity.

**Certifications:** all three are true: data isn't sold, isn't used for anything unrelated to the single purpose, and isn't used for creditworthiness or lending.

## Notes for the reviewers

> With a free dicecloud.com account: make a character, open the extension, press "Connect with DiceCloud", then sync the character and press "Push to Roll20". To see the sheet, open a Roll20 game (a free Roll20 account is enough) and press the "Character Sheet" button.

## After it is listed

- Releases go up by themselves: `.github/workflows/chrome-store.yml` runs `scripts/chrome-store.mjs` after the tests pass on master and once a day. It uploads `website/public/carmaclouds-chrome.zip` and sends it for review when its version is higher than the published one and nothing else is waiting for review. Installed copies update by themselves once Google approves it. `node scripts/chrome-store.mjs --dry-run --key <key file>` shows what it would do.
- It signs in as the service account `carmacloudsapi@carmaclouds.iam.gserviceaccount.com` (Google Cloud project `carmaclouds`), whose key is the GitHub secret `CWS_SERVICE_ACCOUNT_KEY`. The account is added on the developer console's Account page under service accounts, not as a member (a member invitation stays Pending). Publisher ID: `ecce7f80-8d62-4554-8263-1e5f7cca6aeb`.
- By hand, if ever needed: "Package", then "Upload new package" in the developer console. The store refuses a zip whose version isn't higher than the published one.
- The website's install steps and the README link to the listing; the zip stays on the website for people who can't use the store.
