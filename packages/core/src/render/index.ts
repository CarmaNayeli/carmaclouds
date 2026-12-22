/**
 * System-agnostic render layer for the rebuild. DOM construction only (no
 * innerHTML); adapters mount the returned elements. See docs/archive/REBUILD.md.
 */
export { h, setChildren } from './h';
export type { HChild, HProps } from './h';
export { offerPrepare, renderCharacterSheet, saveText, updateLiveValues } from './character';
export type { RenderOpts, RollCard, RollMode } from './character';
export { adjustPool, applyGains, comesBack, currentOf, giveTempHP, healSelf, hitDicePools, isPool, itemLeft, keepUses, mainSlot, restPools, setItemLeft, shortOf, usesNow, withLiveValues } from './live';
export { isPactSlot } from '../ir/pools';
export type { LiveSheet, SheetPool, UsesOf } from './live';
export { fetchCharacterIR, mountCharacterIR, mountIRToggle } from './mount';
export type { IRTarget } from './mount';
