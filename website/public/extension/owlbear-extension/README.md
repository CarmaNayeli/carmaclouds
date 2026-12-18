# OwlCloud Owlbear Rodeo Extension

This is the Owlbear Rodeo extension component of OwlCloud, which integrates DiceCloud V2 characters into Owlbear Rodeo.

## Architecture

OwlCloud uses a **two-part architecture** to integrate DiceCloud with Owlbear Rodeo:

### 1. Browser Extension (in `src/` directory)
- Syncs character data from DiceCloud
- Provides popup UI for character management
- Saves them to the cloud, where the Owlbear panel reads them

### 2. Owlbear Extension (this directory)
- Runs inside Owlbear Rodeo as a native extension
- Uses the Owlbear SDK to interact with the scene
- Displays character information in Owlbear UI
- Reads characters from the cloud with your CarmaClouds sign-in

## Files

- `manifest.json` - Owlbear extension manifest
- `popover.html` - UI displayed when clicking the extension button in Owlbear
- `popover.js` - JavaScript logic for the popover
- `chat.html`, `chat.js` - The chat window
- `dice.js` - Reads formulas and rolls them, with Dice+ or without
- `room-chat.js` - The room's shared messages
- `live-state.js` - Keeps HP, slots and uses during play
- `sheet-view.js` - The standard view: the whole sheet on one page
- `dialogs.js` - Questions asked inside the panel
- `icon.svg` - Extension icon

## Installation

### 1. Install Browser Extension
First, install the OwlCloud browser extension in Chrome/Firefox/Edge/Safari.

### 2. Install Owlbear Extension

**Option A: Install via URL (Recommended)**
1. Open Owlbear Rodeo ([owlbear.rodeo](https://www.owlbear.rodeo))
2. Click the Extensions menu (puzzle piece icon)
3. Click "Browse" or "Install Extension"
4. Paste this URL: `https://carmaclouds.vercel.app/extension/owlbear-extension/manifest.json`
5. The OwlCloud extension will install and appear in your extensions bar

**Option B: Manual Upload**
1. Download the `owlbear-extension` folder from the releases
2. Open Owlbear Rodeo
3. Click Extensions → Install Extension
4. Upload the folder
5. The OwlCloud button will appear in your Owlbear extensions bar

### 3. Connect the Two
1. Open the OwlCloud browser extension popup
2. Select your active character from DiceCloud
3. Navigate to Owlbear Rodeo
4. Click the OwlCloud extension button in Owlbear
5. Your character will be displayed!

## Features

- **Character Display**: View your DiceCloud character info in Owlbear
- **Character Sheet**: Open full character sheet overlay (uses browser extension modules)
- **Sync**: Refresh character data from DiceCloud
- **Dice Rolling**: Rolls go to a chat shared by the room, with 3D dice when the room has Dice+
- **Scene Integration**: Click the portrait to add a token to the map

## Communication Flow

```
DiceCloud
    ↓ (sync)
Browser Extension
    ↓ (saves)
CarmaClouds cloud
    (your CarmaClouds sign-in)
Owlbear Extension
    ↓ (Owlbear SDK)
Owlbear Scene/UI
```

## Development

To develop this extension:

1. Make changes to the files in this directory
2. Reload the extension in Owlbear Rodeo (Extensions menu → Reload)
3. Test communication with browser extension

## Permissions

This extension requires the following Owlbear permissions:
- `scene.items` - To create tokens and items for your character
- `scene.grid` - To properly position character tokens
- `player` - To get current player information
- `room` - To access room metadata
- `notification` - To show roll results and status messages

## Future Enhancements

- [ ] Character token creation with proper stats
- [ ] HP tracking that syncs to DiceCloud
- [ ] Initiative tracking integration
- [ ] Spell effect visualization on the scene
- [ ] Condition/effect markers on tokens

## Support

For issues or questions, please visit the main OwlCloud repository.
