/**
 * System-agnostic IR for character sheets. DiceCloud characters via normalize().
 * See docs/archive/REBUILD.md.
 */
export * from './types';
export { NORMALIZE_VERSION, normalize, resolveDamageFormula } from './normalize';
export { canPrepare, isPreparable, withPrepared } from './prepare';
export { isQuick, quickActions } from './quick';
export type { Quick, QuickCheck } from './quick';
export { comesBack, isPactSlot, isPool } from './pools';
export { deriveDnd, DND_ABILITIES } from './views/dnd5e';
export type { Dnd5eView, AbilityView, PoolView, HitDicePool } from './views/dnd5e';
export { IR_VERSION, toIRRow } from './persistence';
export type { IRRow } from './persistence';
export { upsertIR, upsertCharacterIR } from './sync';
