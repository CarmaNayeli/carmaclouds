# Store listing: Chrome Web Store and Edge Add-ons

Everything to paste when listing the browser extension. Both stores take the same zip.

- **Package:** `website/public/carmaclouds-chrome.zip` (made by `npm run build`, also at https://carmaclouds.vercel.app/carmaclouds-chrome.zip)
- **Chrome:** https://chrome.google.com/webstore/devconsole (Google charges a one-time registration fee)
- **Edge:** https://partner.microsoft.com/dashboard/microsoftedge
- **Pictures:** `docs/store/` (1280x800 screenshots for both stores; `node tests/browser/store-shots.mjs` in packages/carmaclouds makes them again after a build)
- **Logo:** `packages/carmaclouds/icons/icon128.png`

The name and the short description come from the manifest.

The texts leave out D&D Beyond on purpose: those characters are saved, but no sheet shows them yet (see TODO.md).

## Listing

**Category:** Chrome: Games (or Entertainment). Edge: Games or Entertainment.

**Language:** English

**Website:** https://carmaclouds.vercel.app

**Support:** https://github.com/CarmaNayeli/carmaclouds/issues

**Privacy policy:** https://carmaclouds.vercel.app/privacy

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
> - Turn house rules on or off, such as counting ammunition or coin weight
>
> For Owlbear Rodeo and Foundry VTT there are free add-ons at carmaclouds.vercel.app. Sign in to the same account in both, and your characters show up there. You can sync hit points, spell slots and resources between them with a button.
>
> CarmaClouds is free and open source. There are no ads and no tracking, and you can delete everything it stores about you from inside the extension.
>
> You need a free DiceCloud account. CarmaClouds is a fan project and is not affiliated with DiceCloud, Roll20, Owlbear Rodeo or Foundry VTT.

**Edge search terms (7 at most):** dicecloud, roll20, owlbear rodeo, foundry vtt, dnd character sheet, virtual tabletop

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
| Host: `dndbeyond.com` | Reads a public character the user chooses to sync, and adds the sync button to its page. |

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

- Every release needs the new zip uploaded in both consoles; installed copies then update by themselves.
- Add the store links to the website's install steps.
