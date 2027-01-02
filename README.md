# CarmaClouds

Play your [DiceCloud V2](https://dicecloud.com) characters on Roll20, Owlbear Rodeo and Foundry VTT.

**Website, downloads and guides: [carmaclouds.com](https://carmaclouds.com)**

| | Plays on | What you install |
| --- | --- | --- |
| **RollCloud** | Roll20 | The browser extension |
| **OwlCloud** | Owlbear Rodeo | The browser extension and the Owlbear extension |
| **FoundCloud** | Foundry VTT 11 to 14, D&D 5e | The browser extension and the Foundry module |

- The whole character sheet beside your game: rolls, spells, slots, resources, conditions and inventory
- HP, slots and resources can be kept the same on all three with the Sync button
- House rules, such as counting ammunition, can be turned on or off

## Install

1. **The browser extension**
   - Chrome or Edge: install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/carmaclouds-dicecloud-+-v/epjigoeafgchjihjemlkgckhomablfgb). It updates by itself. (Without the store: unzip [carmaclouds-chrome.zip](https://carmaclouds.com/carmaclouds-chrome.zip), open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose the folder.)
   - Firefox: install it from [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/carmaclouds/), or open [carmaclouds-firefox.xpi](https://carmaclouds.com/carmaclouds-firefox.xpi) for the same signed add-on. Either way it updates by itself.
2. **Owlbear Rodeo only:** add an extension with this address: `https://carmaclouds.com/extension/owlbear-extension/manifest.json`
3. **Foundry VTT only:** install a module with this manifest URL: `https://carmaclouds.com/foundry-module/module.json`

## Use

1. Open your character on dicecloud.com and click **Sync to CarmaClouds**.
2. Then:
   - **Roll20:** open your game, click the extension's icon, and on the RollCloud tab click **Push to Roll20**. Open the sheet with the **Character Sheet** button in Roll20.
   - **Owlbear Rodeo:** make a CarmaClouds account in the extension's account screen, then sign in with it in the OwlCloud panel.
   - **Foundry VTT:** make a CarmaClouds account the same way. In Foundry, click the orange **FoundCloud** tab at the edge of the window, sign in and import your character. More in the [module's README](packages/carmaclouds/foundry-module/README.md).

## Help

- [Report a problem](https://github.com/CarmaNayeli/carmaclouds/issues), or message @Carmabella on Discord
- [What changed in each version](packages/carmaclouds/CHANGELOG.md) and [all releases](https://github.com/CarmaNayeli/carmaclouds/releases)
- [Privacy policy](https://carmaclouds.com/privacy)

## Develop

```bash
git clone https://github.com/CarmaNayeli/carmaclouds.git
cd carmaclouds
npm ci
npm run build
npm test
```

- [Development](docs/DEVELOPMENT.md): how the code is laid out, tests, releases and hosting
- [Where character data lives](docs/DATA.md)

Contributions are welcome. For anything big, open an issue first.

## License

MIT. CarmaClouds is a fan project and is not affiliated with DiceCloud, Roll20, Owlbear Rodeo or Foundry VTT.
