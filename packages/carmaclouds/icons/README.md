# Extension icons

| File | Used for | Drawn from |
| --- | --- | --- |
| `icon128.png` | stores, extension list | `icon.svg` |
| `icon48.png`, `icon32.png` | toolbar, extension list, popup header (`images/carmaclouds-logo.png`, at 128) | `icon-small.svg`: bigger letters, thicker lines |
| `icon16.png` | smallest toolbar size | `icon-tiny.svg`: only the frame and the letters |

RollCloud, OwlCloud and FoundCloud have their own die and color (d12 magenta, d10 purple, d8 orange): `images/<cloud>-die.svg` and `.png` (128),
the website's `public/<cloud>-die.png` (384), `owlbear-extension/icon.svg` and `foundry-module/foundcloud-logo.png` (256).

The website's `public/carmaclouds-die.png` and `app/icon.png` are `icon.svg` at 512 pixels.

The base color is `#16a75a`. The two Cs are cut from the same hexagon as the die, so all angles match.
After changing an SVG, export its PNGs again with a transparent background.
