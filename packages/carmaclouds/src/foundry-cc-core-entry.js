/**
 * Entry bundled into the Foundry module as scripts/cc-core.js (ESM).
 *
 * The Foundry module loads as ES modules and can't import from @carmaclouds/core
 * directly, so this bundles the rebuild's IR + render layer into a single module
 * the FoundCloud sheet can `import('./cc-core.js')`.
 *
 * The rules of play (casting, uses, rests, death saves) are the ones the Owlbear
 * sheet has. Those are plain scripts that find each other on the window.
 */
import { normalize, resolveDamageFormula, deriveDnd, comesBack } from '@carmaclouds/core/ir';
import {
  offerPrepare, renderCharacterSheet, saveText, updateLiveValues, h, setChildren,
  adjustPool, applyGains, currentOf, giveTempHP, healSelf, hitDicePools, itemLeft, keepUses, mainSlot, restPools, setItemLeft, shortOf, usesNow, withLiveValues,
} from '@carmaclouds/core/render';
import '../owlbear-extension/live-state.js';
import '../owlbear-extension/dialogs.js';
import '../owlbear-extension/dice.js';
import '../owlbear-extension/sheet-view.js';

window.CarmaCloudsCore = {
  normalize, resolveDamageFormula, deriveDnd, renderCharacterSheet, saveText, updateLiveValues, h, setChildren,
  adjustPool, applyGains, currentOf, giveTempHP, healSelf, hitDicePools, itemLeft, keepUses, mainSlot, restPools, setItemLeft, shortOf, usesNow, withLiveValues,
};

export const { OwlSheetView: rules, OwlLiveState: state, OwlDialogs: dialogs, OwlDice: dice } = window;
export { normalize, deriveDnd, comesBack, h, offerPrepare, setChildren, renderCharacterSheet, updateLiveValues, hitDicePools, restPools, usesNow };
export { describeChosen, fromOthers, keepChosen, noteChosen, seedChosen, setSync } from './common/choice-sync.js';
export { choicesToTake, syncSheets, waitingSync } from './common/sheet-sync.js';
export { actorPlay, actorUpdates, diceCloudPlay, keepPlayed, preparedIR, preparedChoices, prepareUpdates, sheetOf, switchesOf, withSwitches, updatesFor } from './common/foundry-sheet.js';
