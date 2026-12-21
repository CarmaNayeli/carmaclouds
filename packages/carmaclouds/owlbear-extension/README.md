# OwlCloud, the Owlbear Rodeo extension

Shows your DiceCloud V2 characters in a panel inside Owlbear Rodeo. It reads them from the cloud, where the CarmaClouds browser extension saves them.

## Install and use

1. Install the browser extension from [carmaclouds.com](https://carmaclouds.com) and make a CarmaClouds account in its account screen.
2. In Owlbear Rodeo, add an extension with this address:
   ```
   https://carmaclouds.com/extension/owlbear-extension/manifest.json
   ```
3. Open your character on dicecloud.com and click **Sync to CarmaClouds**.
4. Open the OwlCloud panel in your room and sign in with your CarmaClouds account.

- Rolls go to a chat the whole room shares, with 3D dice when the room has Dice+.
- Click the portrait to put the character's token on the map.
- HP, slots and uses are kept between sessions. **Sync** makes them the same on Roll20 and Foundry VTT.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Tells Owlbear about the extension |
| `popover.html`, `popover.js` | The panel |
| `sheet-view.js` | The standard sheet, on one page |
| `chat.html`, `chat.js`, `room-chat.js` | The chat window, and the messages the room shares |
| `dice.js` | Reads formulas and rolls them, with Dice+ or without |
| `live-state.js` | Keeps HP, slots and uses during play |
| `dialogs.js` | Questions asked inside the panel |
| `cc-core.js` | Made by the build: the character and sheet code from `packages/core` |

`npm run build` copies this folder to `website/public/extension/owlbear-extension`, which is where Owlbear loads it from.
