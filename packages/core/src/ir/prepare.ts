/** Preparing spells: which ones can be, and the character with others prepared. */
import type { IRAction, IRCharacter } from './types';

/** A spell the player prepares or not. Not one that always is, or that isn't on a list to prepare from. */
export const isPreparable = (action: IRAction): boolean => action.kind === 'spell' && typeof action.spell?.prepared === 'boolean';

/** Whether there is anything to choose. Cantrips aren't prepared after a rest. */
export const canPrepare = (ir: IRCharacter): boolean => ir.actions.some((a) => isPreparable(a) && a.spell!.level > 0);

/** The character with these spells prepared or not, and the lists counted again. The same object when nothing changes. */
export function withPrepared(ir: IRCharacter, wanted: Map<string, boolean>): IRCharacter {
  const changed = ir.actions.filter((a) => isPreparable(a) && wanted.has(a.id) && wanted.get(a.id) !== a.spell!.prepared);
  if (!changed.length) return ir;
  const ids = new Set(changed.map((a) => a.id));
  return {
    ...ir,
    actions: ir.actions.map((a) => {
      if (!ids.has(a.id)) return a;
      const on = wanted.get(a.id)!;
      return { ...a, active: on, spell: { ...a.spell!, prepared: on, dicePrepared: a.spell!.dicePrepared ?? !on } };
    }),
    spellLists: ir.spellLists?.map((list) => {
      const own = changed.filter((a) => a.spell!.list === list.id);
      const more = (spells: IRAction[]) => spells.reduce((sum, a) => sum + (wanted.get(a.id) ? 1 : -1), 0);
      return {
        ...list,
        spells: Math.max(0, list.spells + more(own)),
        ...(list.prepared !== undefined ? { prepared: Math.max(0, list.prepared + more(own.filter((a) => a.spell!.level > 0))) } : {}),
      };
    }),
  };
}
