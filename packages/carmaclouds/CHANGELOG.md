# CarmaClouds Changelog

All notable changes to the CarmaClouds extension suite will be documented in this file.

## [Unreleased]

## [2.8.50] - 2027-01-02

### Fixed
- **The popup's "Ready to Sync" card shows the same level as the sheet.** It now uses DiceCloud's total level, and counts class levels only when a character has none, so a character without class levels no longer shows "Lvl ?".

## [2.8.49] - 2026-12-25

### Changed
- **CarmaClouds is on Firefox Add-ons** (addons.mozilla.org). From this version on, Firefox gets updates from there, including copies installed from carmaclouds.com; nothing needs reinstalling. The website still offers the same signed download.

## [2.8.48] - 2026-12-23

### Fixed
- Names, classes and error messages in the extension popup are always shown as plain text, never read as page code.
- Firefox's install screen now says what data the extension sends (account sign-in, your DiceCloud username and the characters you sync), as Firefox will soon require. The privacy policy already covers all of it.

### Changed
- Code tidy-up: old notes about Owlbear Rodeo work that is already done are gone, and an old unused code checker was removed. Nothing changes in how the extension, Owlbear or Foundry work.

## [2.8.47] - 2026-12-22

### Added
- **Foundry's own attack buttons use up ammunition too**: an imported attack or spell takes the arrows, bolts or components picked for it in DiceCloud from the matching Foundry item, on every supported version of the D&D system. The "Track ammunition" and "Use up costly spell components" house rules switch it off there as well.
- **A "Pick ammo" note on attacks with nothing picked**: when an attack in DiceCloud only names a kind of ammunition ("arrow") and no item is picked, DiceCloud won't let it be used and nothing can be counted. The card says so, and its details say where to pick one in DiceCloud (Items consumed).

### Fixed
- **Text that reads a switch changes when the switch is flipped**: a note or feature that says something different with a switch on ({raging ? "Raging" : "Calm"}) now says it on the sheet, Owlbear and Foundry as DiceCloud would.
- **The table's house rules now reach the FoundCloud sheet in Foundry**; before, its sheet always tracked ammunition and components.

### Removed
- The old separate extensions (RollCloud, OwlCloud, FoundCloud, CoyoteCloud) and the Pip bot are gone from the code. They are still in the project's history.

## [2.8.46] - 2026-12-22

### Changed
- Build tools updated (esbuild 0.28, plus patched minimatch and css-what), which closes the last security alerts. Nothing changes in how the extension, Owlbear or Foundry work.

## [2.8.45] - 2026-12-22

### Added
- **Ammunition on Owlbear Rodeo and Foundry**: an attack that uses up arrows, bolts or other items in DiceCloud takes one lot with each attack roll, says how many are left, and won't roll when there are none. Actions without an attack and spells (a diamond for Revivify) use theirs up when used or cast. It is the item you picked for the action in DiceCloud; without one, nothing is counted, as in DiceCloud. In Foundry the count is the item's own, so its sheet shows the same. The "Track ammunition" and "Use up costly spell components" house rules switch it off.
- On Roll20, equipped weapons that aren't on the legacy sheet use up their ammunition too.

### Changed
- The website runs on Next.js 16 and React 19, which close its security alerts. It looks and works as before.

## [2.8.44] - 2026-12-22

### Fixed
Checked against DiceCloud's own engine on every saved character, field by field and switch by switch:
- **Switches** now mark what they turn off the way DiceCloud does, so turning one off and back on leaves the character exactly as DiceCloud has it. A switch that aims at things by tag also turns off what is inside them (the armor class of armor it hides, say).
- **Damage under a switch inside an attack or spell** (Divine Smite on a weapon, for example) is only added while that switch is on.
- **Numbers with halves** (standing jumps) stay as DiceCloud shows them, and a stat whose base is below zero is no longer raised to zero when a switch changes something.
- **Tools, languages and stats defined twice**: the sheet shows the one DiceCloud uses, not the copy it overrides.
- **Armor class** comes from armorClass only when DiceCloud has it switched on; otherwise from armor, as DiceCloud shows it.
- A passive bonus given to an ability (Wisdom, say) counts for its skills' passive scores, and disadvantage no longer takes 5 off a passive score after a switch flip, matching DiceCloud's own numbers.

### Changed
- **Events** (rests, level ups and other buttons DiceCloud keeps on its Stats tab) are in their own closed group under Features instead of among the actions, and never in Quick Actions. Foundry leaves out the ones that roll and spend nothing, since it has its own rests.

## [2.8.43] - 2026-12-22

### Changed
- **New CarmaClouds accounts confirm their email.** After Sign Up, the extension, Owlbear Rodeo and Foundry say to check your email; the link opens carmaclouds.com/confirmed, which says the account is ready, or sends a new link if it expired. Emails come from noreply@carmaclouds.com and look like the website.
- Foundry explains what to do when you sign in before confirming.

## [2.8.42] - 2026-12-21

### Added
- **Switches in Foundry**: Rage, Bless, Barkskin and the other switches from DiceCloud can be turned on and off on the FoundCloud sheet, and the numbers they change follow, as on Roll20 and Owlbear Rodeo. Hit points, slots and uses stay as they were in play. Flipping a switch needs you signed in to the account the character belongs to, as Sync does.
- **Foundry joins the sync of switches**: with Sync sheets, and by itself when "Keep switches and prepared spells the same" is on. "Sync with DiceCloud" keeps the switches you flipped.

## [2.8.41] - 2026-12-21

### Added
- **Quick Actions, on all three sheets**: one big button at the top opens your equipped weapons and other attacks, together with Unarmed Strike, Improvised Weapon, Grapple and Shove, worked out for your character. It starts closed. Unarmed strikes know about monks and Tavern Brawler, and one you have in DiceCloud is used instead of the built-in one.
- **Prepare spells, on all three sheets**: a button in Spells lists every spell you have with a checkbox each, a search, and "Check all" and "Uncheck all". You can prepare more than your maximum; the sheet says how many too many. After a long rest it offers to take you there.
- **Prepared spells can be changed in Foundry**, and are kept on the spell items, so Foundry's own sheet shows the same.
- **Foundry joins the sync of prepared spells**: with Sync, and by itself when "Keep switches and prepared spells the same" is on. The setting is shared by all your sheets; in Foundry it is under Prepare spells. Foundry still has no switches.

### Changed
- **Actions and Features are one list**, called Features. What you can use comes first, with its button, then the ones to read.

### Fixed
- A prepared spell on a list without a maximum can be unprepared again.

## [2.8.40] - 2026-12-21

### Removed
- **The D&D Beyond tab and sync button.** They saved characters that no sheet could show. The extension no longer asks for access to dndbeyond.com. Anything you synced is still removed by "Delete all my data".

### Changed
- **Clearer messages**: the extension and the Foundry module say "CarmaClouds account" and "cloud" where they used to say "database" or "Supabase".
- **No more doubles between Actions and Features**: a feature with an action of the same name shows once, under Actions, with the feature's text in its details. On Roll20 the feature is edited from there too.
- A smaller download, without old icon files.

### Added
- **"Forgot your password?" in Foundry**, on both of its sign-in screens, as in the extension and the Owlbear panel.

### Fixed
- **Roll results in Foundry stay readable** while the attack and damage buttons are open: only the sheet dims behind them, not the chat.
- The core package has the `cache`, `supabase` and `types` entry points it lists (thanks to Pugsin).

## [2.8.39] - 2026-12-21

### Changed
- **carmaclouds.com is rewritten**: installing, syncing a first character and setting up each tabletop are now one set of steps that matches what the buttons say today, including making the account that Owlbear Rodeo and Foundry need.
- **FoundCloud's welcome message** describes the current steps and links to carmaclouds.com. It still named the old separate extension and a button that has moved.
- **carmaclouds.vercel.app forwards to carmaclouds.com.** Installed copies that still use the old address keep working and updating.
- **New versions are on GitHub releases again**, with the changelog and the downloads, made automatically.
- Documentation tidied: a development guide, a data guide, up-to-date guides for the Foundry module and the Owlbear extension, and old plans moved to `docs/archive`.

## [2.8.38] - 2026-12-21

### Changed
- **New icons**: a cleaner green die marked CC for CarmaClouds, readable down to the smallest toolbar size, and matching ones for RollCloud (a d12), OwlCloud (a d10) and FoundCloud (a d8). The popup's top bar is a darker green to match.

## [2.8.37] - 2026-12-21

### Changed
- **CarmaClouds has its own address: carmaclouds.com.** Links, install addresses, updates and password reset emails use it. carmaclouds.vercel.app keeps working, so nothing that is installed needs to change.

## [2.8.36] - 2026-12-21

### Changed
- **The browser extension asks for less**: it no longer asks for access to Owlbear Rodeo or to your tabs, which it didn't need, so the browser no longer warns that it can read your browsing history. Websites can no longer load the extension's files, apart from the sheet window on Roll20.
- **A smaller download**: the Owlbear Rodeo panel is no longer packed into the browser extension. Owlbear always loaded it from the website, and still does.

### Fixed
- **Importing into Foundry**: a character whose portrait link has no picture extension, or whose climbing speed is empty, couldn't be created at all in Foundry. About one in four real characters was affected.
- **Actions with a formula Foundry can't roll** are now imported without that formula. Before, Foundry left out the whole action.
- **Foundry's three resource places** go to resources that have uses, not to empty ones or spell levels.

### Added
- The real-Foundry tests cover Foundry 12, 13 and 14 with dnd5e 3.3, 4.4, 5.3 and 6.1, and pressing Sync with Roll20 and Owlbear against a stand-in for the cloud. `tests/foundry-real/characters.mjs` runs any number of characters through import, both sheets, play and re-import.
- `docs/STORE-LISTING.md`: the texts and answers for listing the extension on the Chrome Web Store and Edge Add-ons.

## [2.8.35] - 2026-12-21

### Changed
- **FoundCloud is verified for Foundry 14**, with dnd5e 5.3 and 6.1: Foundry no longer warns when it is installed there.

### Added
- **Tests in a real Foundry** (`npm run test:foundry`): start the Foundry installed on the machine with a throwaway data folder, put in each dnd5e version it runs and the built module, import a character, play it in the standard view (damage, a skill roll, casting with a slot, a long rest through the system's own window), import it again, and open the old layout, the legacy sheet and the system's own sheet. Other Foundry versions unzipped into ~/FoundryVTT-versions are tested too.

## [2.8.34] - 2026-12-21

### Added
- **Bardic Inspiration in OwlCloud**: the play bar's new Inspired box notes the die a bard gave the character (d6 to d12). The sheet offers to add it after the next d20 roll and then it is used up; a rest clears it.
- **House rule: bards can inspire themselves** (off by default, in the Roll20 sheet's house rules). On, OwlCloud offers a bard their own die after a low roll (10 or less on the d20) and spends a use. The die is DiceCloud's Bardic Inspiration Die, or the one for the bard's level. Roll20's old layout offered this always; it now follows the rule too.

## [2.8.33] - 2026-12-21

### Added
- **Trait prompts in OwlCloud**: after a d20 roll, a halfling who rolled a 1 can reroll it (Halfling Luck), a character with luck points can spend one to roll another d20 and keep the highest (Lucky), and an attack with advantage can reroll the lower die (Elven Accuracy). The offer shows over whatever dialog is open, and the new result goes to the chat. A Wild Magic sorcerer gets a surge check after each sorcerer spell of level 1 or higher, which says whether it surges under the 2014 rules (a 1) or the 2024 rules (a 20).
- **OwlCloud fits the window**: the sheet takes the height of Owlbear's window, and shares it with the chat window when that is open. Before, it was always 460 pixels.

### Fixed
- **Signing out of the extension**: the account screen showed "Signed in as" with no email for the guest session the extension keeps for syncing, and Sign Out came straight back to it. It now shows the sign-in form instead.

## [2.8.32] - 2026-12-21

### Changed
- Spell cards in the old Roll20 sheet layout get their look from the sheet's stylesheet instead of inline styles. They look the same.

### Removed
- Two message handlers in the background script that nothing sent, and an old bundle file in the shared core package that nothing loaded.
- Four database indexes that went unused for a year.

## [2.8.31] - 2026-12-20

### Added
- **The standard sheet in Foundry**: FoundCloud's sheet now shows the same view as Roll20 and Owlbear Rodeo: every action, spell, feature, resource, proficiency and note DiceCloud has, with casting at a chosen slot level, uses and resources that are spent and come back on rests, death saves that count, and healing or temporary HP from actions put on the character. Rolls go to Foundry's chat, initiative goes to the combat tracker, and the Sync button sees all of it, also the pools Foundry has no field for (such as a fourth resource). The old layout is a setting ("Use the old sheet layout"). Characters imported before get the new view the first time their owner opens them while signed in.
- **Imports for every version of the D&D system**: attacks, saving throws, damage and healing become the system's own activities in version 4 and 5, so Foundry's own buttons roll them; spells are prepared and items weighed the way each version expects. Each class gets its own levels and hit dice, and saves and skills get the bonuses that items give. Languages, tools, armor and weapon proficiencies, resistances and immunities, DiceCloud's features and notes now come along too.

### Fixed
- **Syncing with DiceCloud keeps what happened in play**: HP, slots, uses, coins, equipped items, notes and the picture stay as they are in Foundry unless they changed in DiceCloud as well. The "Replace what changed in Foundry" setting (it was "Override existing data", which did nothing) takes everything from DiceCloud. Items gone from DiceCloud are removed instead of staying forever; items added in Foundry stay.
- Hit dice used in DiceCloud are used in Foundry too, instead of all coming back on import.
- The old layouts: filters and searches work (and typing no longer loses the cursor), saves and skills show proficiency and expertise, the Use button works, attack and damage buttons work with version 4 and 5 of the system, Pact Magic slots show, a speed of 0 shows as 0, death saves count, and advantage applies to checks, saves and skills.
- Choices in the import window no longer change the import settings for the whole world.
- A token picture set by hand is no longer replaced each time the sheet opens, and nothing is uploaded when you aren't signed in.
- Character names and other text from DiceCloud are always shown as text in Foundry's windows.
- Settings that did nothing (auto-sync on combat turn, auto-detect extension, debug mode) are gone, and the theme switch is remembered.

## [2.8.30] - 2026-12-20

### Added
- **A Sync button on every sheet**: Roll20, Owlbear Rodeo and Foundry can now be made the same at the press of a button: hit points, temporary HP, death saves, hit dice, spell slots, resources and limited uses, and on Roll20 and Owlbear also switches and prepared spells. Where the sheets differ, it shows what is different and asks which sheet is right, and whether every sheet should follow it or only the one you are on. Open sheets change within about ten seconds, closed ones when they are next opened.
- **FoundCloud saves play values to your account**: hit points, hit dice, spell slots, resources and limited uses of imported characters are kept with the character in the cloud while you are signed in, so the other sheets can be synced with Foundry.

## [2.8.29] - 2026-12-19

### Added
- **The same switches on Roll20 and Owlbear**: a setting on both sheets keeps switches and prepared spells the same in both places. It is off to begin with, is set for each character, and turning it on or off on one sheet does the same on the other. With it on, a change on either sheet reaches the other within about ten seconds, or when it is next opened. The latest change counts, and the sheet says what changed.

### Fixed
- **Owlbear keeps HP and slots when Roll20 changes a maximum**: a switch, an item or an edit on the Roll20 sheet that changed maximum HP or added uses could make the Owlbear sheet start over from DiceCloud's values. Now only a change in DiceCloud does that.

## [2.8.28] - 2026-12-19

### Added
- **Switches and preparing spells on Owlbear Rodeo**: the toggles DiceCloud shows the player can be flipped, and spells prepared or unprepared, on the Owlbear sheet as on Roll20. Armor class, speed, initiative and the rest follow. They are kept with the character's play state, so another device sees them too, and they build on the changes made on the Roll20 sheet.
- Owlbear's old tabs apply what actions and spells give (slots, sorcery points, temporary HP, healing yourself), as the standard view does.
- On Owlbear, rolling an ability check with an "only when..." note shows the note.

### Fixed
- A spell prepared from a list without a maximum stays on the list to unprepare it again.
- Armor class no longer also shows as a custom attribute.

## [2.8.27] - 2026-12-19

### Added
- **Actions and spells give what they give**, on Roll20 and Owlbear Rodeo: spell slots, sorcery points, focus points, temporary HP, and healing for the one using them go on the sheet, and chat says what came of it. When an action can bring back one of several slots, the sheet asks which, with each one's own cost. Slots made with Font of Magic can go above the maximum until a long rest.
- **Switches** on the Roll20 sheet: the toggles DiceCloud shows the player can be turned on and off, and the numbers follow.
- **Preparing spells** on the Roll20 sheet: every list shows how many spells are prepared out of how many, and opens to tick or untick them. Owlbear shows the count and the unprepared spells to read.
- **DiceCloud notes** (ideals, bonds, backstory and the like) show on the sheets, to read.
- Advantage on death saves from a character's effects counts when they're rolled, and what only sometimes applies to an ability check is marked with a *.

### Fixed
- Recover Spell Slot (Harness Divine Power) on Roll20 only announced itself. It brings the slot back now.
- Damage with a die that depends on the character, such as "2d(martial arts die)", gets its dice.
- Owlbear's chat no longer posts an older message again after many quick ones.

## [2.8.26] - 2026-12-19

An audit of what the sheets take from DiceCloud, checked against DiceCloud's own final values.

### Fixed
- **Armor class** was 1 or 2 on characters whose library has its own variable called armorClass. It is DiceCloud's armor class now, on Roll20, Owlbear Rodeo and Foundry.
- **Items with the same name are all there**: a second purse of gold, arrows in two quivers or a spare weapon used to be left out. Foundry imports each of them too.
- Carried weight on Roll20 matches DiceCloud: what isn't carried, or is in a bag of holding, doesn't count.
- A speed of 0 shows as 0 and no longer as 30.
- Foundry gets temporary hit points.
- Two actions with the same name and different costs both show.
- Uses that return at dawn or midnight come back with a long rest. Before, nothing on the sheets brought them back.
- Resources and attributes that are switched off no longer show, and when several share a name the one in use does.
- Damage that a toggle has switched off isn't rolled.

## [2.8.25] - 2026-12-19

### Fixed
- Owlbear Rodeo follows the house rules set on the Roll20 sheet: they go with the character, and a long rest brings back every hit die when the table plays it that way. Owlbear doesn't count ammunition, carried weight or critical hit dice, so the other rules don't change anything there.
- The Roll20 long rest says how many hit dice it brings back under the table's rule.

## [2.8.24] - 2026-12-19

### Added
- **House rules** on the Roll20 sheet: a new tab in Settings, for each character and saved with it. Each starts as the rules are written:
  - Track ammunition: off, attacks leave arrows and bolts alone.
  - Use up costly spell components: off, spells keep their diamonds and the like.
  - Coins have weight: off, coins don't count toward what the character carries.
  - Critical hits: the damage dice twice, or their maximum plus a roll.
  - Hit dice back on a long rest: half of them, or all.

### Fixed
- Divine Smite's critical hit doubles the dice, as the rules say, and no longer doubles the total.

## [2.8.23] - 2026-12-19

### Fixed
- Roll20 spends the rest of what actions cost: a Pact Magic slot, hit dice of the size named, other values the character's formulas read (superiority dice and the like), and items an action uses up, such as arrows. Item counts change as if typed in on the sheet, so they stay through a DiceCloud sync. Nothing is spent unless all of the cost is there.

## [2.8.22] - 2026-12-18

An audit of both sheets, Roll20 and Owlbear Rodeo, before testing them with real characters.

### Fixed
- **Spells whose damage sits inside their effect roll it now** on every sheet: Magic Missile, Spirit Guardians, Flaming Sphere, Eldritch Blast, smites, Hex and about a hundred more showed no damage. Toll the Dead shows both of its dice.
- Spells from an item (a wand, a ring) cast without the character's slots everywhere, and no other spell does. On Roll20 a source name such as "Armorer Spells" or "Spring" made spells free by mistake.
- **Roll20 rolls the same numbers the sheet shows**: attack bonuses, damage, a weapon's extra damage and the spell DC and attack bonus of the spell list with most spells.
- Roll20 spends what things cost: an attack takes its use and resources (the damage after it doesn't take them again), ki and sorcery points are taken on every button, spells take their own uses and costs, and metamagic takes its sorcery points.
- Lay on Hands works on Roll20, and its points are saved and come back on a long rest.
- Short rests on Roll20 bring back only what DiceCloud says comes back on one, keep temporary HP, and spend hit dice of each size on multiclass characters. Charges with no reset no longer refill on any rest. Owlbear follows the same rules.
- Hit dice of several sizes keep their split between rests and devices.
- Casting a spell with nothing to roll takes its slot in one click on Roll20. Spells with an attack and damage no longer roll the attack twice in chat, and a second damage roll (Ice Storm's cold) stays available.
- Multiclass warlocks on Roll20 see all their regular slots next to Pact Magic.
- Harness Divine Power and resources used to cast a spell change what the sheet shows.

## [2.8.21] - 2026-12-18

The new sheet view is the standard in Owlbear Rodeo, followed by an audit of that sheet. The Owlbear panel updates by itself.

### Changed
- **Owlbear opens on the new sheet view**: the whole character on one sheet, with HP, initiative, spell DC and rests on top and tabs that jump to each section. The old tabs are in Settings > Sheet > "Use the old tabs".
- Casting in Owlbear asks which slot to use, and the damage grows with it. Attack and damage buttons stay open between rolls. Saving throws show their ability and DC.
- The Owlbear panel asks its questions inside the panel. Browsers may block pop-up questions in a page inside another site, which made HP, resources and rests do nothing.
- Short rest rolls the hit dice where the table can see them, and spends the size you pick on multiclass characters.

### Fixed
- **Spell slots show and can be spent in Owlbear.** Synced slots were saved in a form the panel didn't read, so casting always said there were none left.
- **Damage that DiceCloud keeps in a named roll shows its dice** on the Roll20, Owlbear and Foundry sheets (Fireball showed "fireballDamage"). It also scales with the slot.
- Lay on Hands, a summon's HP and similar pools are on the sheet and can be spent, kept and rested.
- A feat's extra spell slot (Fey Touched) is kept apart from the class's slots and no longer replaces them.
- Spells and other actions with their own uses count them down in Owlbear, and actions take the resources they cost.
- Death saves no longer show as switched-off spell slots, and armor class, speed and initiative no longer show twice.
- Long spell lists and descriptions on the old tabs are no longer cut off.
- Signing out clears the character from the Owlbear panel; losing the connection doesn't.

### Added
- Set temporary HP in Owlbear.
- Items show their weight, value, description and attunement.

## [2.8.20] - 2026-12-18

Owlbear Rodeo audit. The Owlbear panel updates by itself; only synced features need the new extension.

### Fixed
- **Rolls from the Owlbear sheet show their result.** The sheet took its own question for an answer from Dice+, then waited for dice that never came. With Dice+ it did not understand the answer. Now Dice+ rolls when the room has it, and the sheet rolls by itself when it doesn't or when Dice+ stays silent.
- **Attacks use their bonus.** Characters synced by older versions, and spell attacks, rolled with +0. Advantage and disadvantage from DiceCloud count on attacks, too.
- **Damage formulas are rolled whole**, such as 1d8 + 1d6 + 4 or 2d8 plus the spellcasting modifier. The built-in roller only read the first part, and added the modifier to checks twice. Spells with several damage types have a button for each.
- **Healing buttons work.** They always failed.
- **Chat messages no longer go missing** when two players post at once or a player's clock runs behind.
- Casting with no slots of the spell's level left uses Pact Magic, or asks before using a higher slot.
- Damage comes off temporary HP first.
- A character switch that fails goes back to the character you had, and a slow one can't replace a newer one. The standard view and the chat window follow the switch.
- Names and descriptions are shown as text, and names with quotes no longer break their buttons.
- Switched-off features are left out.

### Added
- **Death saves in Owlbear.** At 0 HP the sheet shows a Death Save button and counts successes and failures.
- `!roll` in the chat understands advantage (2d20kh1), multiplication and brackets, and a name after the dice.

### Removed
- "Open Extension Popup" and "Sync from DiceCloud" in the Owlbear panel: nothing listened to them. "Check for Updates" gets the newest synced copy.

## [2.8.19] - 2026-12-18

### Fixed
- Names of resources and effects on the Roll20 status bar are shown as text, so one containing HTML can no longer change the page.
- Switching advantage on the status bar no longer touches Roll20's own buttons that happen to share a class name.
- The sheet window only accepts messages from Roll20 itself, also in Firefox, where other sites could otherwise open it.

### Removed
- The old in-page character sheet left in the Roll20 script (about 1,500 lines). The Character Sheet button has opened the sheet window for a long time, so nothing used it.
- The unused separate status bar window and the messages meant for it. The status bar on the Roll20 page stays.

## [2.8.18] - 2026-12-18

### Fixed
- **The Roll20 page only takes orders from the extension.** Before, any other page open in the tab (an ad frame, or a site that opened Roll20) could post to chat in your name, roll, open the GM panel or overwrite your saved character. The sheet window likewise only listens to the Roll20 tab that opened it.
- **Text over several lines stays one chat message.** A description or note with line breaks could split into several messages, and a line starting with / or ! ran as a Roll20 command.
- **Revealed hidden rolls show the full card**, with advantage, effects and damage, instead of only the formula.
- Close and remove buttons on the Roll20 page and sheet are icons like the rest.

### Removed
- The unfinished "Sync to DiceCloud" button. It said the character was saved to DiceCloud when nothing was sent.

## [2.8.17] - 2026-12-18

### Added
- **Clearer roll cards in Roll20 chat.** What changed a roll now has its own lines instead of being tacked onto the title: advantage or disadvantage, effects such as Bless, "Fails automatically", and DiceCloud's conditions such as "only in darkness". An attack shows its damage ("On hit") and the range it crits on when that is below 20, and a damage roll shows its type.
- **Initiative goes into Roll20's Turn Tracker.** Select your token, then roll initiative from the sheet. Settings can turn this off.
- **Advantage and disadvantage aimed at particular attacks**, such as an item that gives advantage on mace attacks, now count, and follow equipment changed on the sheet. The standard sheet marks the attack button.

### Fixed
- Companions: stat blocks written with "Armor Class" and "Hit Points", in quoted lists, or with formulas are now read, along with ranged and spell attacks. A companion's attack no longer always says "Melee Weapon Attack", and a negative bonus no longer shows as "+-1". The same fix for negative bonuses in Owlbear Rodeo.

## [2.8.16] - 2026-12-18

### Changed
- **Icons are now drawn as SVG** instead of characters that looked different on every system: the expand and collapse arrows on the Roll20 sheet, the GM panel and the status bar, the Previous and Next turn buttons, the Owlbear Rodeo roll mode buttons and section arrows, the proficiency dots on the Owlbear and Foundry sheets, and the website's back links and list bullets.
- The last emojis, em dashes and en dashes are gone, including from the older OwlCloud files the website still serves and the archived apps.

## [2.8.15] - 2026-12-18

### Added
- **A setting for each character: "Send this sheet's changes to Owlbear Rodeo and Foundry".** It is in the Roll20 sheet's Settings and is on to begin with. Turn it off and Owlbear and Foundry show the character as DiceCloud has it, while the Roll20 sheet keeps your equipment and edits. The setting goes to your other devices with the edits.

## [2.8.14] - 2026-12-18

### Added
- **Advantage and disadvantage from items and features**, as DiceCloud works them out: heavy armor's disadvantage on Stealth, an item that gives advantage on Wisdom checks, and so on. Checks, saves and skills show "Adv", "Dis" or "Fails", and the roll uses them (an advantage and a disadvantage cancel out). Conditions such as "only in darkness" show as a note with an asterisk. This works on the Roll20 sheet (both views), in Owlbear Rodeo and in Foundry. Passive scores move by 5 to match.
- **Temporary HP from equipment** comes and goes with the item.

### Fixed
- Changes made on the Roll20 sheet (equipment, edited spells, actions and items) now reach Owlbear Rodeo and Foundry too, a few seconds after the change. Before, only the Roll20 sheet showed them.

## [2.8.13] - 2026-12-18

### Added
- **Equipping an item updates everything it changes**, not only AC and attacks: ability scores, saves, skills, speed, maximum HP, spell save DC, proficiencies, and bonuses that apply to certain weapons or spells, such as a +1 weapon. Anything worked out from those follows, as it does in DiceCloud. Unequipping gives the old numbers back.

### Changed
- **No more emojis, em dashes or en dashes**, in the extension, the Roll20 chat messages, the Owlbear Rodeo and Foundry sheets, the website and the documentation. Buttons that were only a picture now say what they do. Chat messages no longer start with a colored dot, and the color picker shows the colors themselves.
- "Show to GM" needs version 2.8.13 on the GM's side too. Characters shared from older versions can still be read.

### Fixed
- Bonuses that belong to a weapon's action no longer count while the weapon is only equipped, and an equipped item with none left gives nothing.
- Current HP reaches your other devices when equipment has changed your maximum.

## [2.8.12] - 2026-12-18

### Added
- **Equipping an item on the Roll20 sheet changes your AC and attacks**, using the armor effects and attacks the item has in DiceCloud.
- **Edit spells, actions, features and items** with the pencil on each one, and add your own. Languages, tool, armor and weapon proficiencies, resistances, immunities and vulnerabilities can be added and removed.
- **"Changes to DiceCloud data"** at the bottom of the sheet lists everything you've changed, each with Undo.
- **The sheet tells you when DiceCloud has overruled one of your edits.** An edit stays until the same thing is changed in DiceCloud; then DiceCloud's version is used and a notification names what was replaced.

### Fixed
- An item you add shows up even if you already have one with the same name, and an item with none left shows 0 instead of 1.

## [2.8.11] - 2026-12-18

### Added
- **Edit your inventory on the Roll20 sheet.** Change quantities, equip and attune items, add your own, and remove what's gone. Search, filter by equipped or attuned, and see the total weight and how many items are attuned.
- **Companions on the standard sheet.** Familiars, mounts and summons from DiceCloud, or ones you add, with HP to track, ability checks and attacks to roll, and notes.
- **Notes on the Roll20 sheet**, for quests, names and anything else.
- These lists are saved with the character and carry to your other devices. Syncing again from DiceCloud keeps what you added. A change to a DiceCloud item stays unless that item has changed in DiceCloud since.

## [2.8.10] - 2026-12-18

### Changed
- **The Roll20 sheet shows your character as DiceCloud lays it out.** Abilities, skills, resources, actions, spells, features, proficiencies and inventory, with search and filters. Cast and Use work as before: slots and uses are spent, and metamagic, smites and damage bonuses are offered. The HP, rest, advantage and action bar stays at the top. The old layout is under Settings > Theme > "Use the legacy sheet".
- Resources and spell slots on the sheet have − and + buttons.

### Added
- The sheet now reads more of DiceCloud: spell components and materials, concentration, rituals, cantrips that need no slot, DiceCloud's own action types (bonus action, reaction), limited uses, hit dice from every class, death saves, saving throws, passive Perception, spell save DC and attack bonus, flying, swimming and climbing speeds, resistances, immunities, vulnerabilities, languages and tool, armour and weapon proficiencies.
- **"Show to GM" works.** The GM panel in Roll20 shows the character's HP, temporary HP, AC, initiative, passive Perception, spell save DC, conditions, active effects, concentration and death saves.

### Fixed
- Temporary HP, character level, spell slot levels and Pact Magic slots are read from the fields DiceCloud actually uses. Wild Shape hit dice no longer count as yours.
- Attack bonuses written as a plain number roll as 1d20 plus that number.
- Clicking a character in the GM panel opens its details. The panel's Import button, which did nothing, is gone.


## [2.8.9] - 2026-12-17

### Added
- **RollCloud carries your HP over to your other devices.** When you're signed in, HP, hit dice, spell slots, resources, limited uses, death saves, inspiration and concentration are saved with the character, and the Roll20 sheet on another device picks up where you left off. After a level-up the new numbers win.
- **More damage bonuses in Roll20.** Brutal Critical's extra dice are added to critical hits. Improved Divine Smite and Radiant Strikes are offered on melee attacks. Potent Spellcasting, Empowered Evocation and Elemental Affinity are offered on spells, unless the damage already includes them.

### Fixed
- **The GM's "Publish Roll" and delete buttons for hidden rolls work.**
- The Roll20 sheet is told when a roll was hidden or couldn't be posted. Before, it always heard "done".
- Another player's natural 20 is no longer taken for yours.
- **FoundCloud imports the damage of spells and attacks**, along with spell components, limited uses, and flying, swimming and climbing speeds. Initiative no longer counts Dexterity twice, AC is DiceCloud's number, and Pact Magic slots come along. Sync a character again to fill in what was missing.
- The Metamagic switch and the popup's buttons for entering a DiceCloud token by hand respond to clicks.
- Damage such as "1d8+5" is no longer misread as "1d85" when DiceCloud's formula needs working out.

### Changed
- The extension logs almost nothing to the browser console unless debugging is turned on, and no longer uses `eval`.
- Guest accounts that hold nothing and haven't been used for 90 days are deleted.

## [2.8.8] - 2026-12-17

### Added
- **Forgot your password?** The extension and OwlCloud link to a page on the website that emails you a reset link.
- **OwlCloud carries your HP over to your other devices.** HP, spell slots, resources and limited uses are saved with the character when you're signed in, so the panel on another device picks up where you left off.
- **Critical hits in Roll20.** An attack that rolls a critical (19 to 20 with Improved Critical, 18 to 20 with Superior Critical) doubles the dice of the next damage roll within 30 seconds, with advantage and disadvantage read correctly.
- **Spell damage bonuses in Roll20.** When casting a damage spell, features like Arcane Firearm are offered as a checkbox that adds their dice.

### Fixed
- **Names and text from a character sheet are shown as text** everywhere in the Roll20 sheet, never as HTML.
- Announcing an action in the Roll20 sheet no longer throws an error in the background.

### Removed
- The rest of the old Discord code, including FoundCloud's unused "Discord Integration" setting.
- An Owlbear Rodeo script that did nothing.

## [2.8.7] - 2026-12-17

### Fixed
- **RollCloud loads your cloud characters again.** They're read with your sign-in, as the server now requires.
- **RollCloud uses the character you picked**, not always the first one. Each character has a "Use on Roll20" button.
- **HP, spell slots and resources are kept.** In RollCloud, syncing from DiceCloud no longer resets a sheet you're playing; "Push to Roll20" does, and asks first. In OwlCloud they survive switching characters and closing the window, until DiceCloud's own values change or you press Fetch.
- **OwlCloud rests restore what they should.** A short rest brings back short-rest resources, limited uses and pact slots; a long rest also restores limited uses.
- **Casting a levelled spell in OwlCloud shows up in the chat again**, instead of only using the slot.
- **Clear and delete in the Roll20 sheet work**, and say so when they don't.

### Privacy
- **Deleting your data now deletes your images too** (token images and portraits). The extension's delete button covers everything in your account.
- Images uploaded from now on are stored in a folder of your own.

### Changed
- **The download is about 1 MB instead of 15 MB.**
- **Firefox updates the add-on by itself** from this version on. Install 2.8.7 by hand once.
- **FoundCloud can be installed on Foundry v14.** It isn't tested there yet, so Foundry marks it as unverified. The module also includes the Supabase library instead of loading it from another site.
- The README links to the current downloads.

### Removed
- **The old Discord bot (Pip2) is archived** in `deprecated-versions/pip`, and its website tab is gone.

## [2.8.6] - 2026-12-17

### Security
- **OwlCloud server functions now require sign-in.** They identify you from your session and only ever touch your own characters. Loading characters in Owlbear by player id or DiceCloud user id alone is gone: sign in with the same account you use in the extension.
- **OwlCloud chat and the RollCloud GM panel show other players' text as plain text**, so a crafted message or character name can't run code in your browser.
- **Cloud characters can no longer be looked up by DiceCloud user ID without signing in.** Coyotes & Candles was the only user and now imports directly.
- **Portrait uploads require sign-in** and only accept PNG images up to 1 MB.
- **Deleted the old Discord bot's server functions.**

### Removed
- **CoyoteCloud is archived.** Coyotes & Candles itself is still going strong: its VTT now imports 5e characters directly from DiceCloud, with no extension needed. The CoyoteCloud tab, the Coyotes & Candles page bridge, and the opt-in write-back to DiceCloud are gone, and the extension no longer requests access to coyotesandcandles.com. The code is kept in `deprecated-versions/coyotecloud`.

### Fixed
- **DiceCloud parse: currency and background now populated.** Coins (cp/sp/ep/gp/pp) are summed from the coin inventory items ("Gold piece", etc.) rather than from non-existent currency variables, so `raw_dicecloud_data.currency` is no longer always zero. Background is derived from the folder filling DiceCloud's "Background" property slot (was hardcoded empty). Affects FoundCloud/CoyoteCloud (Foundry + Coyotes & Candles) imports after a re-sync.

## [2.4.0] - 2025-02-12

### Major Features

#### DiceCloud Trigger Support
- **Expanded Critical Hit Range**: Automatically detects and applies Champion Fighter's Improved Critical (19-20) and Superior Critical (18-20) features
- **Spell Damage Bonuses**: Detects Artillerist's Arcane Firearm (+1d8 to spell damage) and similar trigger-based bonuses
- **Generic Trigger Parsing**: Unknown triggers are parsed via pattern matching in descriptions, detecting crit ranges like "19 or 20" and damage bonuses like "1d8"
- **Edge Case System**: New edge case database for handling special class features that use DiceCloud's trigger system
- Added comprehensive console logging for debugging trigger detection

#### Automatic Roll Modifiers
- **Ability Modifiers**: Automatically adds appropriate ability modifier (STR/DEX) to damage rolls that are missing them
- **Proficiency Bonus**: Detects class features that add proficiency to damage (Hexblade's Curse, Kensei Weapons, Divine Strike, etc.) and applies them automatically
- **Attack Roll Modifiers**: Applies proficiency bonus and ability modifiers to attack rolls when missing
- **Finesse Weapon Detection**: Automatically uses the higher of STR or DEX for finesse weapons

### Enhancements

#### Spell Improvements
- **Description-Based Attack Detection**: Spells like Scorching Ray that only mention "ranged spell attack" in their description (not as a child property) now properly generate attack roll buttons
- Detects both "ranged spell attack" and "melee spell attack" patterns in spell descriptions and summaries

#### User Interface
- **Reset UI Positions Button**: Added button in extension settings to reset all draggable UI element positions (DiceCloud sync button, Roll20 status bar, character sheets, GM mode popup)
- Resets both localStorage data AND visual transform styles for complete position reset
- Confirmation dialog shows exactly which elements will be reset

### Technical Improvements

#### Data Parsing
- Added trigger property extraction to `parseForRollCloud()` function
- Triggers are now included in character data with `triggers` array
- All trigger properties logged with name, condition, description, and tags for debugging

#### Roll Detection
- Enhanced critical hit detection to support expanded crit ranges (18-20, 19-20, natural 20)
- Critical hit flags now include the actual roll value for debugging
- Logs distinguish between "Natural 20" and "Expanded Crit (19)" or "Expanded Crit (18)"
- Modified `observeNextRollResult()` to accept optional `expandedCritRange` parameter

#### Edge Cases
- New Artificer section in edge case database with features: Arcane Firearm, Infuse Item, Flash of Genius, Magic Item Adept, Spell Storing Item
- Enhanced Fighter edge cases with Improved Critical and Superior Critical
- `processTriggers()` function handles both known edge cases and generic pattern matching

### Code Quality
- Added `hasProficiencyToDamageFeature()` helper function to check for special damage features
- Improved debug logging throughout with indicators for easy console filtering
- Better error handling for missing character data during roll processing

### Bug Fixes
- Fixed Scorching Ray and similar spells not showing attack roll buttons
- Fixed UI position reset only clearing localStorage but not visually moving elements back
- Fixed damage rolls missing ability modifiers when formulas don't include them
- Fixed critical hits not being detected for expanded crit ranges

### Version Updates
- CarmaClouds Chrome Extension (MV3): 2.3.1 → 2.4.0
- CarmaClouds Firefox Extension (MV2): 2.3.1 → 2.4.0
- FoundCloud Foundry Module: 2.3.2 → 2.4.0
- OwlCloud Owlbear Extension: 2.1.0 → 2.4.0

### Known Limitations
- Spell damage bonuses (Arcane Firearm) are detected but not yet automatically applied to damage formulas (TODO)
- Generic trigger parsing relies on pattern matching and may not catch all edge cases
- Requires character re-sync from DiceCloud to pick up trigger properties

---

## [2.3.1] - Previous Release
Previous stable release before trigger support.

---

## Version Format
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

### Categories
- **Major Features**: New capabilities and significant additions
- **Enhancements**: Improvements to existing features
- **Technical Improvements**: Under-the-hood improvements
- **Code Quality**: Refactoring and code organization
- **Bug Fixes**: Fixed issues
- **Version Updates**: Component version tracking
- **Known Limitations**: Current known issues or TODOs
