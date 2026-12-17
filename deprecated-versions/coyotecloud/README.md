# CoyoteCloud (archived)

CoyoteCloud was the Coyotes & Candles tab of the CarmaClouds extension. It was archived in
December 2026, after 2.8.4. Coyotes & Candles itself is still active: its VTT now imports 5e
characters directly from DiceCloud, so it no longer needs the extension.

This code is kept for reference. It is not built or shipped.

| Path | What it was |
| --- | --- |
| `src/popup/adapters/coyotecloud/adapter.js` | The popup tab |
| `src/content/coyotecandles.js` | Content script that passed the character list and write-back requests between the extension and the C&C page |
| `src/background-writeback.js` | Service worker handler that pushed HP, death saves, inspiration and spell slots to DiceCloud (excerpt) |
| `src/content/dicecloud-token-capture.js` | Opt-in DiceCloud token capture for write-back (excerpt) |
| `src/lib/` | DiceCloud DDP client and sync engine, used only by write-back |
| `website/` | The website's CoyoteCloud tab and images |

`adapter.js` still imports modules that live in `packages/carmaclouds/src`, such as
`popup/adapters/current-character.js`, so it won't run from here as is.

The Supabase functions in `supabase/migrations/20260620_shared_read_rpcs.sql` are still live.
Coyotes & Candles uses them for sheets that were imported through CoyoteCloud, so don't drop them
until it no longer calls them.
