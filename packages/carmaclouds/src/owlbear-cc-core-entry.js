/**
 * Entry bundled into the Owlbear extension as owlbear-extension/cc-core.js.
 *
 * The Owlbear popover loads as a classic (non-bundled) script, so it can't import
 * from @carmaclouds/core directly. This IIFE bundle exposes the rebuild's IR +
 * render layer on window for popover.js to use.
 */
import { NORMALIZE_VERSION, normalize, resolveDamageFormula, deriveDnd } from '@carmaclouds/core/ir';
import { applyEdits, emptyEdits } from './common/sheet-edits.js';
import { applyOp } from './common/sheet-ops.js';
import { renderCharacterSheet, saveText, updateLiveValues, h, setChildren, mountCharacterIR, fetchCharacterIR, adjustPool, applyGains, comesBack, currentOf, giveTempHP, healSelf, hitDicePools, keepUses, mainSlot, restPools, shortOf, usesNow, withLiveValues } from '@carmaclouds/core/render';

window.CarmaCloudsCore = {
  applyEdits, applyOp, emptyEdits,
  NORMALIZE_VERSION, normalize, resolveDamageFormula, deriveDnd, renderCharacterSheet, saveText, updateLiveValues, h, setChildren,
  mountCharacterIR, fetchCharacterIR, adjustPool, applyGains, comesBack, currentOf, giveTempHP, healSelf, hitDicePools, keepUses, mainSlot, restPools, shortOf, usesNow, withLiveValues,
};
