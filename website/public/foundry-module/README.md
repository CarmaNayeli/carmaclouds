# FoundCloud, the Foundry VTT module

Brings your DiceCloud V2 characters into Foundry VTT, through the CarmaClouds browser extension.

**Version:** 2.8.46
**Foundry VTT:** 11 to 14 (12, 13 and 14 are tested for every release)
**Game system:** D&D 5e, versions 3.3 to 6.1 tested

## Install

1. In Foundry's setup screen, go to **Add-on Modules**, click **Install Module** and paste this manifest URL:
   ```
   https://carmaclouds.com/foundry-module/module.json
   ```
   To install by hand, unzip [foundry-module.zip](https://carmaclouds.com/foundry-module.zip) into `Data/modules/foundcloud/` and restart Foundry.
2. Turn on **FoundCloud** in your world under **Manage Modules**.
3. Install the browser extension from [carmaclouds.com](https://carmaclouds.com) and make a CarmaClouds account in its account screen.

## Import a character

1. Open the character on dicecloud.com and click **Sync to CarmaClouds**.
2. In Foundry, click the orange **FoundCloud** tab at the edge of the window and sign in with your CarmaClouds account.
3. Click the download button next to the character.

You get abilities, skills, saves, HP, AC, classes, spells, features, items, resources, languages, proficiencies, resistances and the portrait. In D&D 5e version 4 and later, attacks, saves, damage and healing work through the system's own activities.

## The sheet

The FoundCloud sheet shows the whole character on one page, as on Roll20 and Owlbear Rodeo. You can roll, cast with a choice of slot, spend resources and uses, rest, and track death saves. Rolls go to Foundry's chat, and initiative to the combat tracker. Items you add in Foundry are listed below. The system's own sheet works too.

Two buttons at the top of the sheet window:

- **Sync with DiceCloud** fetches your latest changes from DiceCloud. HP, slots, uses, coins, equipped items, notes and the picture stay as they are in Foundry, unless they changed in DiceCloud too. Items you removed in DiceCloud go away; items you added in Foundry stay.
- **Switches** such as Rage or Bless are on the sheet too. Flipping one changes the numbers it affects and keeps what happened in play. It needs you signed in to the account the character belongs to.
- **Sync sheets** makes HP, hit dice, spell slots, resources and limited uses the same on Roll20, Owlbear Rodeo and Foundry. Where they differ, it asks which sheet is right.

## Settings

| Setting | Who | What it does |
| --- | --- | --- |
| Import Spells, Import Equipment, Import Class Features | GM | What an import includes |
| Replace what changed in Foundry | GM | Syncing takes everything from DiceCloud, even what changed during play |
| Use the old sheet layout | Each user | The layout from before the standard sheet |
| Sheet theme | Each user | Dark or light |
| Show Import Notifications | Each user | Say when a character is up to date. Problems are always shown |

## When something goes wrong

- **No characters in the list:** sync one from DiceCloud first, and check that Foundry and the extension are signed in to the same CarmaClouds account.
- **The sheet is out of date:** click **Sync to CarmaClouds** on DiceCloud, then **Sync with DiceCloud** in Foundry.
- **"Can't Reach the Cloud":** Foundry can't reach the place where your characters are saved. Check your internet connection and reload the page.
- **Anything else:** [report it](https://github.com/CarmaNayeli/carmaclouds/issues) with what the browser's console (F12) says, or message @Carmabella on Discord.

## For developers

`game.foundcloud` offers `getAvailableCharacters()`, `importCharacter(characterId)` and `isSupabaseConnected()`.

How to build and test the module is in the project's [development guide](https://github.com/CarmaNayeli/carmaclouds/blob/master/docs/DEVELOPMENT.md).

MIT license. DiceCloud is by ThaumRPG; Foundry VTT and its D&D 5e system are by Foundry Gaming.
