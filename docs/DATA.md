# Where character data lives

## In the cloud (Supabase)

Every table is limited to its owner by row-level security: a signed-in user
(guest accounts included) can only read and change their own rows.

### `clouds_characters` - one row per user and DiceCloud character

| Column | What it holds |
| --- | --- |
| `supabase_user_id` | The owner |
| `dicecloud_character_id`, `user_id_dicecloud` | Which DiceCloud character and account it came from |
| `character_name`, `level`, `class`, `race`, `platform` | For lists, without loading the rest |
| `raw_dicecloud_data` | The DiceCloud copy; everything else can be worked out from it |
| `owlcloud_parsed_data` | Ready-made for the Owlbear Rodeo panel |
| `foundcloud_parsed_data` | Ready-made for the Foundry module |
| `live_state` | HP, slots, resources and uses during play: `{ "<app>": { base, state, savedAt } }` |
| `is_active` | The character OwlCloud opens |
| `cropped_portrait_url`, `owlbear_player_id` | Portrait, and the Owlbear player it's linked to |

`updated_at` changes when the character does, but not when only `live_state`
does: the apps use it to decide whether to download the character again.

### Other tables

- `clouds_character_ir` - the system-neutral version of a character. The standard sheets read it. Versions before 2.8.40 could also save D&D Beyond characters here, which no sheet showed; the code that reads them (`packages/core/src/ir/dndbeyond.ts`) is kept for later.
- `auth_tokens` - the DiceCloud login, encrypted. Only reachable through `store_my_dicecloud_token` and `get_my_dicecloud_token`.

### Daily clean-up (pg_cron)

- `cc-cleanup-expired-auth-tokens` removes DiceCloud logins a week after they expire.
- `cc-cleanup-unused-guests` removes guest accounts that hold nothing and haven't signed in for 90 days.

## In the browser

`chrome.storage.local.carmaclouds_characters` is a list of
`{ id, name, raw, rollcloud, ... }`. `raw` is the DiceCloud copy and syncing
replaces it. `rollcloud` is the Roll20 sheet as it is being played; syncing leaves
it alone. The rules are in `packages/carmaclouds/src/common/character-store.js`.

OwlCloud keeps play state in `localStorage` and in `live_state`. The newer record
wins, as long as the character's DiceCloud values haven't changed since. See
`packages/carmaclouds/owlbear-extension/live-state.js`.

RollCloud does the same between its own sheets: the background script saves HP and
the like to `live_state.rollcloud` two seconds after a change, and a sheet that opens
takes over a newer record if the character's maximums are the same. See
`packages/carmaclouds/src/common/play-state.js`. Each tabletop
keeps its own record. The Sync button compares them and copies the one you pick to
the others (`src/common/sheet-sync.js`).

## From DiceCloud to a tabletop

1. "Sync to CarmaClouds" reads the character through the DiceCloud API.
2. `src/content/dicecloud-extraction.js` turns it into each tabletop's format
   (`parseForRollCloud`, `parseForOwlCloud`, `parseForFoundCloud`).
3. The background script saves the raw copy and the parsed ones to the cloud.
4. Roll20 reads the browser's copy. Owlbear Rodeo and Foundry read the cloud's.
