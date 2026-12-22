/**
 * System-agnostic intermediate representation (IR) for a DiceCloud character.
 *
 * The IR mirrors DiceCloud's own generic stat engine instead of a fixed D&D 5e
 * shape: every attribute is carried with its type and reset period, every action/
 * spell references the resources it actually consumes. D&D conveniences (the six
 * abilities, skills, spell-slot levels) are derived from this by `views/dnd5e`,
 * never baked in here.
 *
 * See docs/archive/REBUILD.md for the design rationale.
 */

/** DiceCloud attributeType, kept open so unknown/custom systems still round-trip. */
export type AttributeType =
  | 'ability'
  | 'stat'
  | 'modifier'
  | 'hitDice'
  | 'healthBar'
  | 'resource'
  | 'spellSlot'
  | 'utility'
  | (string & {});

/** How a use/charge pool refreshes. Open set; DiceCloud commonly uses the rest kinds. */
export type ResetPeriod = 'shortRest' | 'longRest' | (string & {}) | null;

/** A single attribute of any type. HP, hit dice, spell slots, ki, sanity, glory... */
export interface IRAttribute {
  id: string;
  name: string;
  variableName: string;
  type: AttributeType;
  /** Current effective value (for damageable attrs this is total - damage). */
  value: number;
  /** Max / total. */
  total: number;
  /** Amount consumed/reduced (healthBar, resource). */
  damage: number;
  /** Derived ability modifier, when the attribute is an ability score. */
  modifier?: number;
  reset: ResetPeriod;
  /** False when the property is toggled/deactivated (e.g. an unprepared spell). Still imported. */
  active: boolean;
  /** e.g. 'd6' for hitDice attributes. */
  hitDiceSize?: string;
  /** Slot level for spellSlot attributes. */
  spellSlotLevel?: number;
  /** Checks with this ability: 1 advantage, -1 disadvantage. */
  advantage?: number;
  /** When something else applies to checks with this ability. */
  notes?: string[];
  tags: string[];
  description?: string;
}

/**
 * A trained/rollable proficiency. DiceCloud models D&D skills, saves, tool/language/
 * armor/weapon proficiencies - and custom things like 13th Age backgrounds - all as
 * `skill` properties distinguished by skillType.
 */
export interface IRSkill {
  id: string;
  name: string;
  variableName: string;
  /** 'skill' | 'save' | 'check' | 'language' | 'armor' | 'weapon' | custom. */
  skillType: string;
  /** Computed roll bonus. */
  value: number;
  /** Linked ability variableName, when any. */
  ability?: string;
  /** Proficiency multiplier (0, 0.5, 1, 2). */
  proficiency: number;
  /** 1 rolls with advantage, -1 with disadvantage. */
  advantage?: number;
  /** Fails automatically. */
  fail?: boolean;
  /** When something else applies, e.g. "Advantage on checks that rely on smell". */
  notes?: string[];
  active: boolean;
  tags: string[];
}

export interface IRItem {
  id: string;
  name: string;
  plural?: string;
  quantity: number;
  equipped: boolean;
  attuned?: boolean;
  weight?: number;
  value?: number;
  description?: string;
  tags: string[];
}

export interface IRUses {
  current: number;
  max: number;
  reset: ResetPeriod;
}

/** A resource an action/spell spends when used. */
export interface IRConsumes {
  variableName?: string;
  propertyId?: string;
  amount: number;
}

/** An inventory item an action uses up (arrows, a diamond), as chosen in DiceCloud. */
export interface IRItemCost {
  itemId: string;
  name: string;
  amount: number;
}

export interface IRDamage {
  formula: string;
  type?: string;
  /**
   * The slot-level-parameterized form (DiceCloud's char-resolved `value` with
   * `slotLevel` still symbolic), present only for upcastable spell damage. Pass
   * it to resolveDamageFormula(scaling, castLevel) for the damage at a chosen
   * slot level. `formula` is this resolved at the spell's base level.
   */
  scaling?: string;
  /** Healing or temporary HP for the one using it. */
  self?: boolean;
}

/** What using an action gives its user (a spell slot, sorcery points, temporary HP), or takes when negative. */
export interface IRGain {
  /** variableName of the pool, or 'hitPoints' / 'temporaryHP'. */
  stat: string;
  name: string;
  /** Becomes `formula` instead of going up by it. */
  set?: boolean;
  /** "1", "-1", "2d12". */
  formula: string;
  /** With `slotLevel` still in it, as in IRDamage. */
  scaling?: string;
  /** Makes a spell slot of this level, also above the character's maximum (Font of Magic). */
  makesSlot?: number;
}

/** One of the things an action can do, e.g. which spell slot comes back. */
export interface IRChoice {
  label: string;
  gains: IRGain[];
  /** What it costs when picked, when that differs. */
  consumes?: IRConsumes[];
}

export interface IRSpellMeta {
  level: number;
  school?: string;
  castingTime?: string;
  range?: string;
  duration?: string;
  components?: Record<string, boolean>;
  concentration?: boolean;
  ritual?: boolean;
  /** The material component, e.g. "a pinch of sand". */
  materials?: string;
  /** Innate or item spells that don't use a spell slot. */
  castWithoutSpellSlots?: boolean;
  /** On a list to prepare from: whether it is. 'always' needs no preparing. Absent elsewhere. */
  prepared?: boolean | 'always';
  /** What DiceCloud says, when the player chose otherwise on a sheet. */
  dicePrepared?: boolean;
  /** The spell list it is on (its id). */
  list?: string;
}

/** Anything that "does something": an action, a spell, or an activatable feature. */
export interface IRAction {
  id: string;
  name: string;
  kind: 'action' | 'spell' | 'feature';
  /** DiceCloud action timing: 'action' | 'bonus' | 'reaction' | 'free' | 'long' | custom. */
  actionType?: string;
  /** False when toggled/deactivated (e.g. an unprepared spell). Still imported. */
  active: boolean;
  /** Limited-use pool, with reset period (the "2 charges, recharge on long rest" case). */
  uses?: IRUses;
  /** Resources spent on use, by DiceCloud variableName / property id. */
  consumes: IRConsumes[];
  /** Items spent on use: only those the player picked in DiceCloud, which spends nothing without one either. */
  itemsConsumed?: IRItemCost[];
  /**
   * Items it wants where the player hasn't picked one in DiceCloud yet (only a tag,
   * such as "arrow"). DiceCloud won't use the action until they do; nothing is counted.
   */
  itemsUnpicked?: { tag: string; amount: number }[];
  /** advantage: 1 or -1 from effects aimed at the attack (by tag); fail when one says it fails. */
  attack?: { bonus: number; advantage?: number; fail?: boolean };
  damage: IRDamage[];
  gains?: IRGain[];
  /** The player picks one of these on each use. */
  choices?: IRChoice[];
  /** The saving throw a target makes, e.g. { dc: 15, ability: 'dexterity' }. */
  save?: { dc: number; ability?: string };
  spell?: IRSpellMeta;
  description?: string;
  tags: string[];
}

/**
 * A buff or toggle: DiceCloud's activatable conditions/effects (rage, bless, a
 * stance, a feature toggle). Carried with its on/off state so the sheet can show
 * what's currently affecting the character.
 */
export interface IRCondition {
  id: string;
  name: string;
  /** 'buff' (an applied effect) | 'toggle' (a user switch) | custom. */
  kind: 'buff' | 'toggle' | (string & {});
  active: boolean;
  description?: string;
  /** A toggle DiceCloud shows the player as a switch. */
  isSwitch?: boolean;
}

/** A note written on the character in DiceCloud. */
export interface IRNote {
  id: string;
  name: string;
  text: string;
}

/** A feature: something the character has or can do, described in text. */
export interface IRFeature {
  id: string;
  name: string;
  active: boolean;
  description?: string;
}

/** One spell list: what it adds to spell attacks and the DC against it. */
export interface IRSpellList {
  id?: string;
  name: string;
  dc?: number;
  attack?: number;
  /** How many of the character's active spells are on it. */
  spells: number;
  /** How many spells can be prepared, and how many are (cantrips and 'always' don't count). */
  maxPrepared?: number;
  prepared?: number;
}

/** Damage types the character resists, ignores or is vulnerable to. */
export interface IRDefenses {
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
}

/** A class + its level (DiceCloud `class` property). Empty for non-class systems. */
export interface IRClassLevel {
  name: string;
  level: number;
}

/** The normalized character. Generic first; D&D is a derived view on top. */
export interface IRCharacter {
  /** The NORMALIZE_VERSION of the normalize() that made it; absent before 2. */
  version?: number;
  id: string;
  name: string;
  portrait?: string;
  /** Best-effort hint, never load-bearing. */
  systemHint: 'dnd5e' | 'generic' | (string & {});
  attributes: IRAttribute[];
  skills: IRSkill[];
  actions: IRAction[];
  inventory: IRItem[];
  /** Active buffs / toggles (conditions affecting the character). */
  conditions: IRCondition[];
  /** Class/level lines; empty for classless systems. */
  classes: IRClassLevel[];
  /** Features (optional: IRs stored before they were added have none). */
  features?: IRFeature[];
  defenses?: IRDefenses;
  /** Spell lists with a DC or attack bonus, the one with the most spells first. */
  spellLists?: IRSpellList[];
  notes?: IRNote[];
  /** What the character's effects do to death saves. */
  deathSave?: { advantage?: number; notes?: string[] };
  /** variableName -> attribute, for fast lookup by adapters and the D&D view. */
  byVar: Record<string, IRAttribute>;
}

/**
 * Raw DiceCloud data we normalize from. Two shapes occur in the wild:
 *  - REST `/api/creature/{id}`: { creatures[], creatureProperties[], creatureVariables[] }
 *  - the extension's internal store: { creature, properties[], variables }
 * normalize() accepts either.
 */
export interface RawDiceCloud {
  creatures?: any[];
  creatureProperties?: any[];
  creatureVariables?: any[];
  creature?: any;
  properties?: any[];
  variables?: any;
}
