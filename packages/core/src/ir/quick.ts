/**
 * What a character can always do in a fight: hit with what they hold, strike
 * unarmed, swing something improvised, grapple and shove.
 */
import type { IRAction, IRCharacter, IRSkill } from './types';
import { deriveDnd } from './views/dnd5e';

/** A check anyone can make as an action. */
export interface QuickCheck {
  id: string;
  name: string;
  skill: string;
  bonus: number;
  from?: IRSkill;
  description: string;
}

export interface Quick {
  /** Attacks from DiceCloud, equipped weapons first, then the ones everyone has. */
  actions: IRAction[];
  checks: QuickCheck[];
  /** Which of the actions aren't in DiceCloud. */
  own: Set<string>;
}

const COMMON = /^(unarmed (strike|attack)|improvised (weapon|attack)|grapple|shove)\b/i;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const signed = (n: number) => `${n >= 0 ? '+' : '-'}${Math.abs(n)}`;

/** Its weapon, when an item in the inventory gives this action. */
const itemOf = (ir: IRCharacter, action: IRAction) =>
  ir.inventory.find((i) => i.id === action.id) || ir.inventory.find((i) => i.equipped && same(i.name, action.name));

/** Attacks and the like, which belong with the quick actions; the rest are features. */
export function isQuick(ir: IRCharacter, action: IRAction): boolean {
  if (action.kind === 'spell' || action.actionType === 'event') return false;
  return !!action.attack || COMMON.test(action.name.trim()) || (action.damage.length > 0 && !!itemOf(ir, action));
}

/** The 2014 table; a die DiceCloud keeps for the character comes first. */
function martialArtsDie(ir: IRCharacter, level: number): number {
  const kept = ir.attributes.find((a) => a.active && /^martialArts(Die|Dice|Damage)?$/i.test(a.variableName || ''));
  if (kept && [4, 6, 8, 10, 12].includes(kept.value)) return kept.value;
  return level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4;
}

export function quickActions(ir: IRCharacter): Quick {
  const known = ir.actions.filter((a) => a.active && isQuick(ir, a));
  const held = known.filter((a) => itemOf(ir, a)?.equipped);
  const quick: Quick = { actions: [...held, ...known.filter((a) => !held.includes(a))], checks: [], own: new Set() };

  const { abilities, proficiencyBonus } = deriveDnd(ir);
  if (ir.systemHint !== 'dnd5e' || !abilities.strength) return quick;
  const missing = (name: RegExp) => !quick.actions.some((a) => name.test(a.name));
  const has = (name: RegExp) => (ir.features || []).some((f) => f.active && name.test(f.name));
  const strength = abilities.strength.modifier;
  const brawler = has(/tavern brawler/i);
  const add = (id: string, name: string, bonus: number, formula: string, type: string, description: string) => {
    quick.own.add(id);
    quick.actions.push({
      id, name, kind: 'action', actionType: 'action', active: true, consumes: [], tags: [],
      attack: { bonus }, damage: [{ formula, type }], description,
    });
  };

  if (missing(/unarmed/i)) {
    const monk = ir.classes.find((c) => /^monk\b/i.test(c.name));
    const mod = monk ? Math.max(strength, abilities.dexterity?.modifier ?? strength) : strength;
    const die = monk ? martialArtsDie(ir, monk.level || 1) : brawler ? 4 : 0;
    add('quick-unarmed', 'Unarmed Strike', mod + proficiencyBonus,
      die ? `1d${die}${mod ? signed(mod) : ''}` : String(Math.max(0, 1 + mod)), 'bludgeoning',
      'A punch, kick, head-butt or similar blow.');
  }
  if (missing(/improvised/i)) {
    add('quick-improvised', 'Improvised Weapon', strength + (brawler ? proficiencyBonus : 0),
      `1d4${strength ? signed(strength) : ''}`, '',
      'Anything at hand: a bottle, a chair, a frying pan. The GM picks the damage type. Thrown, it has a range of 20/60 feet. If it is much like a real weapon, the GM can let you use that weapon\'s numbers.');
  }

  const athletics = ir.skills.find((s) => s.active && s.skillType === 'skill' && s.variableName === 'athletics');
  const dc = 8 + strength + proficiencyBonus;
  const check = (id: string, name: string, description: string) => {
    if (missing(new RegExp(`^${name}\\b`, 'i'))) {
      quick.checks.push({ id, name, skill: 'Athletics', bonus: athletics?.value ?? strength, from: athletics, description });
    }
  };
  check('quick-grapple', 'Grapple',
    `Replaces one attack. You need a free hand, and a target no more than one size larger than you. If it works, the target is grappled: its speed is 0.\n\n2014 rules: your Athletics check against the target's Athletics or Acrobatics.\n2024 rules: the target makes a Strength or Dexterity save (its choice) against DC ${dc}.`);
  check('quick-shove', 'Shove',
    `Replaces one attack. The target can be no more than one size larger than you. If it works, push it 5 feet away or knock it prone.\n\n2014 rules: your Athletics check against the target's Athletics or Acrobatics.\n2024 rules: the target makes a Strength or Dexterity save (its choice) against DC ${dc}.`);
  return quick;
}
