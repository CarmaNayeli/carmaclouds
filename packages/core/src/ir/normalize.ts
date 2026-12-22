/**
 * normalize(raw) -> IRCharacter
 *
 * Pure transform from a raw DiceCloud API response into the system-agnostic IR.
 * No D&D assumptions: every attribute is carried with its type/reset, every
 * action/spell keeps its real uses + consumed resources.
 */
import type {
  IRAction,
  IRAttribute,
  IRCharacter,
  IRChoice,
  IRClassLevel,
  IRCondition,
  IRConsumes,
  IRDamage,
  IRFeature,
  IRGain,
  IRItem,
  IRItemCost,
  IRNote,
  IRSkill,
  IRSpellList,
  RawDiceCloud,
  ResetPeriod,
} from './types';
import { isPool } from './pools';

/** Goes up when normalize() reads something better, so a stored IR can be told apart. */
export const NORMALIZE_VERSION = 9;

const DND_ABILITIES = [
  'strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma',
];

// Branch types whose damage is NOT dealt on a normal use of the action: a
// successful save (target takes half/none) and a miss. Damage gated behind these
// is skipped so an action surfaces its on-use damage, not the saved-for-half copy.
const DAMAGE_EXCLUDING_BRANCHES = new Set(['successfulSave', 'miss']);

/**
 * Best-effort system hint (never load-bearing). PF2e also uses the six abilities,
 * so we additionally require D&D-5e-specific signals: a single proficiencyBonus
 * variable and a class-based hit-dice attribute.
 */
function detectSystem(byVar: Record<string, IRAttribute>): 'dnd5e' | 'generic' {
  const hasAbilities = DND_ABILITIES.every((ab) => byVar[ab]);
  const hasProfBonus = !!byVar['proficiencyBonus'];
  const hasHitDice = Object.values(byVar).some((a) => a.type === 'hitDice');
  return hasAbilities && hasProfBonus && hasHitDice ? 'dnd5e' : 'generic';
}

/** Coerce a DiceCloud value (number, calculation object, or string) to a number. */
function numOf(v: any): number {
  if (v == null) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'object') return numOf(v.value ?? v.total ?? 0);
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * An attack from its roll formula. DiceCloud counts the advantage, disadvantage
 * and failing effects aimed at the formula onto it (by tag, for example).
 */
function attackOf(calc: any): { bonus: number; advantage?: number; fail?: boolean } {
  const attack: { bonus: number; advantage?: number; fail?: boolean } = { bonus: numOf(calc) };
  if (calc && typeof calc === 'object') {
    const adv = numOf(calc.advantage);
    const dis = numOf(calc.disadvantage);
    const advantage = adv && !dis ? 1 : dis && !adv ? -1 : 0;
    if (advantage) attack.advantage = advantage;
    if (numOf(calc.fail) > 0) attack.fail = true;
  }
  return attack;
}

/** True when a DiceCloud calculation/value is actually present (not just absent). */
function has(v: any): boolean {
  return v != null && !(typeof v === 'object' && v.value == null && v.total == null);
}

/**
 * Pull display text from a DiceCloud inline field ({ text } | { value } | string).
 * Prefers the resolved `value` (inline { … } calcs already computed) over the raw
 * `text` template, then strips the markdown bold the sheets don't render.
 */
function textOf(d: any): string | undefined {
  if (!d) return undefined;
  let t: string | undefined;
  if (typeof d === 'string') t = d;
  else t = (typeof d.value === 'string' && d.value.trim()) ? d.value : (d.text || undefined);
  if (!t) return undefined;
  return t.replace(/\*\*/g, '') || undefined;
}

/**
 * Full display text for a property. DiceCloud splits text across `summary` (the
 * short/inline line the legacy sheet reads) and `description` (longer body); use
 * both, combining them when both are present and distinct.
 */
function descOf(p: any): string | undefined {
  const s = textOf(p.summary);
  const d = textOf(p.description);
  if (s && d && s !== d) return `${s}\n\n${d}`;
  return s ?? d;
}

/**
 * Tiny safe arithmetic evaluator (no eval/Function; extension CSP forbids them).
 * Supports + - * / ( ) and min/max/floor/ceil/round/abs. Returns null on any
 * leftover (e.g. an unresolved identifier), so callers can fall back.
 */
function evalArith(s: string): number | null {
  let i = 0;
  const skip = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const FNS = ['max', 'min', 'floor', 'ceil', 'round', 'abs'];
  function expr(): number {
    let v = term(); skip();
    while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r; skip(); }
    return v;
  }
  function term(): number {
    let v = factor(); skip();
    while (s[i] === '*' || s[i] === '/' || s[i] === '%') {
      const o = s[i++]; const r = factor();
      v = o === '*' ? v * r : o === '/' ? v / r : v % r;
      skip();
    }
    return v;
  }
  function factor(): number {
    skip();
    if (s[i] === '(') { i++; const v = expr(); skip(); if (s[i] === ')') i++; return v; }
    if (s[i] === '-') { i++; return -factor(); }
    if (s[i] === '+') { i++; return factor(); }
    const fn = /^([a-zA-Z_]\w*)\s*\(/.exec(s.slice(i));
    if (fn && FNS.includes(fn[1])) {
      i += fn[0].length;
      const args = [expr()]; skip();
      while (s[i] === ',') { i++; args.push(expr()); skip(); }
      if (s[i] === ')') i++;
      switch (fn[1]) {
        case 'max': return Math.max(...args);
        case 'min': return Math.min(...args);
        case 'floor': return Math.floor(args[0]);
        case 'ceil': return Math.ceil(args[0]);
        case 'round': return Math.round(args[0]);
        default: return Math.abs(args[0]);
      }
    }
    const num = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (num) { i += num[0].length; return parseFloat(num[0]); }
    throw new Error('parse');
  }
  try {
    const v = expr(); skip();
    return i >= s.length && Number.isFinite(v) ? v : null;
  } catch { return null; }
}

/**
 * Resolve DiceCloud inline calculations `{ … }` embedded in a string (e.g.
 * "{120 * (1 + spellSniper)} feet" -> "120 feet"), substituting variable values.
 * A calc that can't be fully resolved (unknown identifier) is dropped rather than
 * shown raw, so variables like `spellSniper` never leak into the display.
 */
function resolveInline(text: string | undefined, vars: Record<string, number>): string | undefined {
  if (!text || !text.includes('{')) return text || undefined;
  const out = text.replace(/\{([^}]*)\}/g, (_m, e: string) => {
    const sub = e.replace(/[a-zA-Z_]\w*/g, (id: string) =>
      (['max', 'min', 'floor', 'ceil', 'round', 'abs'].includes(id)) ? id
        : (id in vars ? String(vars[id]) : id));
    const v = evalArith(sub);
    return v == null ? '' : String(Number.isInteger(v) ? v : +v.toFixed(2));
  });
  return out.replace(/\s{2,}/g, ' ').trim() || undefined;
}

/** A spell meta field as a resolved string ({ text,value } object or raw string). */
function metaStr(field: any, vars: Record<string, number>): string | undefined {
  const t = (field && typeof field === 'object') ? textOf(field) : (field || undefined);
  return resolveInline(t, vars);
}

/** Flatten the raw variable scope to variableName -> number for inline-calc resolution. */
function buildVars(raw: RawDiceCloud): Record<string, number> {
  const vars: Record<string, number> = {};
  const rv: any = (raw as any)?.variables ?? raw?.creatureVariables;
  if (Array.isArray(rv)) {
    for (const v of rv) if (v?.variableName) vars[v.variableName] = numOf(v.value ?? v);
  } else if (rv && typeof rv === 'object') {
    for (const [k, val] of Object.entries(rv)) vars[k] = numOf(val);
  }
  return vars;
}

function resetOf(p: any): ResetPeriod {
  return p.reset ?? null;
}

/** Whether a property has been soft-deleted (truly gone). */
function isRemoved(p: any): boolean {
  return !p || p.removed === true;
}

/**
 * Whether a property is currently active. Deactivated properties (e.g. an
 * unprepared spell, a toggled-off feature) are still imported - we carry this
 * flag so adapters can grey them out rather than dropping data.
 */
function activeOf(p: any): boolean {
  return !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor;
}

function normalizeAttribute(p: any): IRAttribute {
  const value = numOf(p.value);
  const total = numOf(p.total);
  const damage = numOf(p.damage);

  const attr: IRAttribute = {
    id: p._id,
    name: p.name ?? p.variableName ?? '',
    variableName: p.variableName ?? '',
    type: p.attributeType ?? 'stat',
    value,
    total,
    damage,
    reset: resetOf(p),
    active: activeOf(p),
    tags: Array.isArray(p.tags) ? p.tags : [],
    description: descOf(p),
  };

  if (p.attributeType === 'ability') {
    attr.modifier = has(p.modifier) ? numOf(p.modifier) : Math.floor((value - 10) / 2);
  }
  if (p.attributeType === 'hitDice' && p.hitDiceSize) {
    attr.hitDiceSize = String(p.hitDiceSize);
  }
  if (p.attributeType === 'spellSlot' && has(p.spellSlotLevel)) {
    attr.spellSlotLevel = numOf(p.spellSlotLevel);
  }
  if (Math.sign(numOf(p.advantage))) attr.advantage = Math.sign(numOf(p.advantage));
  return attr;
}

function normalizeSkill(p: any): IRSkill {
  const notes = (Array.isArray(p.conditionalBenefits) ? p.conditionalBenefits : [])
    .map((n: any) => (typeof n === 'string' ? n : n?.value ?? n?.text))
    .filter((n: any): n is string => typeof n === 'string' && n.trim() !== '');
  const skill: IRSkill = {
    id: p._id,
    name: p.name ?? p.variableName ?? '',
    variableName: p.variableName ?? '',
    skillType: p.skillType ?? 'skill',
    value: numOf(p.value),
    ability: p.ability || undefined,
    proficiency: numOf(p.proficiency),
    active: activeOf(p),
    tags: Array.isArray(p.tags) ? p.tags : [],
  };
  if (Math.sign(numOf(p.advantage))) skill.advantage = Math.sign(numOf(p.advantage));
  if (numOf(p.fail) > 0) skill.fail = true;
  if (notes.length) skill.notes = notes;
  return skill;
}

function normalizeItem(p: any): IRItem {
  return {
    id: p._id,
    name: p.name ?? '',
    plural: p.plural || undefined,
    quantity: p.quantity != null ? numOf(p.quantity) : 1,
    equipped: !!p.equipped,
    attuned: p.attuned === true || undefined,
    weight: has(p.weight) ? numOf(p.weight) : undefined,
    value: has(p.value) ? numOf(p.value) : undefined,
    description: descOf(p),
    tags: Array.isArray(p.tags) ? p.tags : [],
  };
}

function consumesOf(p: any): IRConsumes[] {
  const consumed = p.resources?.attributesConsumed;
  if (!Array.isArray(consumed)) return [];
  return consumed.map((c: any): IRConsumes => ({
    variableName: c.variableName || undefined,
    propertyId: c._id || c.variableId || undefined,
    amount: numOf(c.quantity ?? c.amount ?? 1),
  }));
}

// Evaluate pure arithmetic (numbers, + - * / %, parens, floor/ceil/round/min/max/abs).
// Returns null if anything unresolved remains (a target ref, a named variable
// DiceCloud couldn't resolve), so the caller keeps it symbolic. No eval: the
// extension's content security policy blocks it.
function safeArith(expr: string): number | null {
  if (!expr.trim() || /[a-zA-Z_]/.test(expr.replace(/\b(floor|ceil|round|min|max|abs)\b/g, ''))) return null;
  return evalArith(expr);
}

// Split an additive expression into signed terms at the top level (parens aware),
// handling a leading unary +/-.
function splitTerms(s: string): { sign: number; term: string }[] {
  const out: { sign: number; term: string }[] = [];
  let depth = 0, cur = '', sign = 1;
  const flush = () => { if (cur.trim() !== '') out.push({ sign, term: cur.trim() }); cur = ''; };
  for (const c of s) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (depth === 0 && (c === '+' || c === '-')) {
      if (cur.trim() === '') { sign = c === '-' ? -1 : 1; continue; } // unary sign
      flush();
      sign = c === '-' ? -1 : 1;
      continue;
    }
    cur += c;
  }
  flush();
  return out;
}

// Strip a pair of parentheses that wrap the whole string.
function unwrap(t: string): string {
  if (t[0] !== '(' || t[t.length - 1] !== ')') return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')') { depth--; if (depth === 0) return i === t.length - 1 ? t.slice(1, -1).trim() : t; }
  }
  return t;
}

/**
 * Turn DiceCloud's partly-resolved calculation `value` into a clean rollable dice
 * expression. DiceCloud already substitutes character variables (e.g.
 * "2d10 + cleric.level" -> "2d10 + 10", "(slotLevel)d8 + #spellList.abilityMod"
 * -> "(slotLevel)d8 + 4", "(floor((level+1)/6)+1)d6" -> "2d6"). What's left is
 * `slotLevel` (only known when a spell is cast; we use the spell's base level for
 * a base-level roll) and the arithmetic around the dice counts, which we evaluate
 * and reformat to "NdM + K". Anything still unresolved (e.g. ~target.* refs) is
 * left in place rather than dropped.
 */
export function resolveDamageFormula(value: string, slotLevel: number): string {
  if (!value) return '';
  const s = value
    .replace(/\bslot[lL]evel\b/gi, String(slotLevel || 0))
    .replace(/~criticalHit\b/gi, '0')
    // "explode(4d8, 1, 8)": the dice; what they explode into is rolled after.
    .replace(/\bexplode\(\s*([^(),]+?)\s*,[^()]*\)/gi, '$1')
    // "[2, 3, 4][1]d8": DiceCloud's lists count from 1.
    .replace(/\[([^[\]]+)\]\s*\[([^[\]]+)\]/g, (all, list: string, index: string) => {
      const at = safeArith(index);
      return (at != null && list.split(',')[at - 1]?.trim()) || all;
    });

  const dice: string[] = [];
  let flat = 0;
  const symbolic: string[] = [];

  // "(2d6 + 3)" in brackets adds its own terms.
  const flatten = (text: string, outer = 1): { sign: number; term: string }[] => splitTerms(text).flatMap((part) => {
    const inner = unwrap(part.term);
    const sign = outer * part.sign;
    return inner !== part.term && splitTerms(inner).length > 1 && safeArith(inner) == null
      ? flatten(inner, sign) : [{ sign, term: part.term }];
  });
  for (const { sign, term } of flatten(s)) {
    const t = unwrap(term);
    const die = t.match(/^(.*?)d(\d+)$/i);
    if (die) {
      const coef = die[1].trim();
      const n = coef === '' ? 1 : safeArith(coef);
      if (n != null) {
        const count = Math.max(0, Math.trunc(Math.abs(n)));
        if (count > 0) dice.push(`${sign < 0 ? '-' : ''}${count}d${die[2]}`);
        continue;
      }
    }
    const num = safeArith(t);
    if (num != null) { flat += sign * num; continue; }
    symbolic.push(`${sign < 0 ? '- ' : '+ '}${term}`);
  }

  let out = dice.join(' + ');
  if (flat) out += `${out ? (flat > 0 ? ' + ' : ' - ') : (flat < 0 ? '-' : '')}${Math.abs(flat)}`;
  for (const sym of symbolic) out += `${out ? ' ' : ''}${sym}`;
  return out.replace(/^\+\s*/, '').trim() || s;
}

/**
 * Damage often names a `roll` property of the same spell ("fireballDamage", where
 * that roll is "(slotLevel)d6"). Put the roll's dice in its place. `~target.` in
 * front means the same roll, kept on the target.
 */
type Rolls = Map<string, { owners: string[]; formula: string }[]>;

function withRolls(formula: string, owners: Set<string>, rolls: Rolls, depth = 0): string {
  if (depth > 5) return formula;
  return formula.replace(/(?:~target\.)?\b[a-zA-Z_]\w*\b(?![\w.(])/g, (name, at: number) => {
    if (at > 0 && /[.#~]/.test(formula[at - 1])) return name;
    const named = nearestRolls(name.replace('~target.', ''), owners, rolls);
    if (!named.length) return name;
    const roll = withRolls(named[0], owners, rolls, depth + 1);
    return roll === '' ? name : name === formula.trim() ? roll : `(${roll})`;
  });
}

/** The formulas of the rolls with this name that share most of the damage's place in the tree. */
function nearestRolls(name: string, owners: Set<string>, rolls: Rolls): string[] {
  const named = (rolls.get(name) ?? []).map((r) => ({ ...r, shared: r.owners.filter((id) => owners.has(id)).length }));
  const most = Math.max(...named.map((r) => r.shared));
  return [...new Set(named.filter((r) => r.shared === most).map((r) => r.formula))];
}

/**
 * The damage of a spell or action from DiceCloud's damage properties. A roll with
 * several versions (Toll the Dead: d8, or d12 against the wounded) gives each.
 */
function damageOf(props: any[], spellLevel: number, vars: Record<string, number>, rolls: Rolls): IRDamage[] {
  const out = props.flatMap((d): IRDamage[] => {
    const owners = new Set<string>((d.ancestors ?? []).map((a: any) => a.id));
    // Prefer DiceCloud's resolved `value` (character vars already substituted) over
    // the raw `calculation`, then finish the resolution (slot level + arithmetic).
    const amount = String(d.amount?.value ?? d.amount?.calculation ?? '');
    const bare = /^(?:~target\.)?([a-zA-Z_]\w*)$/.exec(amount.trim());
    const versions = bare ? nearestRolls(bare[1], owners, rolls) : [];
    return (versions.length ? versions : [amount]).map((version) => {
      let raw = withRolls(version, owners, rolls);
      if (vars.level) raw = raw.replace(/~target\.level\b/g, String(vars.level));
      // A die whose size is a value of the character, such as a monk's.
      raw = raw.replace(/(?<![a-zA-Z_])d\(([a-zA-Z_]\w*)\)/g, (all, name) => (vars[name] > 0 ? `d${vars[name]}` : all));
      const damage: IRDamage = { formula: resolveDamageFormula(raw, spellLevel), type: d.damageType || undefined };
      // Keep the slot-parameterized form so consumers can re-resolve for upcasting.
      if (spellLevel > 0 && /\bslot[lL]evel\b/i.test(raw)) damage.scaling = raw;
      if (d.target === 'self' && /heal|temp/i.test(d.damageType ?? '')) damage.self = true;
      return damage;
    });
  });
  return out.filter((d) => d.formula);
}

const sameDamage = (a: IRDamage) => JSON.stringify([a.formula, a.type, a.scaling]);

function normalizeAction(
  p: any,
  damageByOwner: Record<string, any[]>,
  attackByParent: Record<string, any[]>,
  vars: Record<string, number>,
  rolls: Rolls,
): IRAction {
  const kind: IRAction['kind'] =
    p.type === 'spell' ? 'spell' : p.type === 'feature' ? 'feature' : 'action';

  const spellLevel = p.type === 'spell' ? numOf(p.level) : 0;
  const damage = damageOf(damageByOwner[p._id] ?? [], spellLevel, vars, rolls);

  const action: IRAction = {
    id: p._id,
    name: p.name ?? '',
    kind,
    actionType: p.actionType || undefined,
    active: activeOf(p),
    consumes: consumesOf(p),
    damage,
    tags: Array.isArray(p.tags) ? p.tags : [],
    description: descOf(p),
  };

  const max = numOf(p.uses);
  if (has(p.uses) && max > 0) {
    const current = has(p.usesLeft) ? numOf(p.usesLeft) : Math.max(0, max - numOf(p.usesUsed));
    action.uses = { current, max, reset: resetOf(p) };
  }

  // Attack roll: on the action itself (type 'action'), or on a child `attack`
  // property (common for weapons), or (for a type 'attack' property) its `roll`.
  if (has(p.attackRoll)) {
    action.attack = attackOf(p.attackRoll);
  } else if (p.type === 'attack' && has(p.roll)) {
    action.attack = attackOf(p.roll);
  } else {
    const atk = attackByParent[p._id]?.[0];
    if (atk && (has(atk.attackRoll) || has(atk.roll))) {
      action.attack = attackOf(atk.attackRoll ?? atk.roll);
    }
  }

  if (kind === 'spell') {
    action.spell = {
      level: numOf(p.level),
      school: p.school || undefined,
      castingTime: metaStr(p.castingTime, vars),
      range: metaStr(p.range, vars),
      duration: metaStr(p.duration, vars),
      components: (p.verbal || p.somatic || p.material)
        ? { verbal: !!p.verbal, somatic: !!p.somatic, material: !!p.material }
        : undefined,
      materials: typeof p.material === 'string' && p.material ? p.material : undefined,
      concentration: !!p.concentration,
      ritual: !!p.ritual,
      castWithoutSpellSlots: p.castWithoutSpellSlots === true || undefined,
    };
  }

  return action;
}

const TEMP_HP = /^(tempHP|temporaryHitPoints|temporaryHP)$/i;

/**
 * What using an action does to its user's own pools: DiceCloud's adjustments aimed
 * at the user. Where they hang on a list to pick from (which slot to recover), each
 * pick becomes a choice. Other variables are the library's own bookkeeping.
 */
function gainsOf(
  action: IRAction,
  raw: any,
  adjustments: any[],
  tree: { byId: Record<string, any>; childrenOf: (id: string) => any[] },
  byVar: Record<string, IRAttribute>,
  vars: Record<string, number>,
  rolls: Rolls,
): void {
  const spellLevel = action.spell?.level ?? 0;
  const hasSlots = (level?: number) => Object.values(byVar)
    .some((a) => a.type === 'spellSlot' && a.active && a.total > 0 && a.spellSlotLevel === level);

  const gainOf = (p: any): IRGain | null => {
    const set = p.operation === 'set';
    let amount = String(p.amount?.value ?? p.amount?.calculation ?? '').trim();
    if (!amount) return null;
    amount = withRolls(amount, new Set<string>((p.ancestors ?? []).map((a: any) => a.id)), rolls)
      .replace(/(?<![a-zA-Z_])d\(([a-zA-Z_]\w*)\)/g, (all, name) => (vars[name] > 0 ? `d${vars[name]}` : all));
    // DiceCloud adds an increment to what is spent, so giving back is negative.
    if (!set) amount = /^-[^+-]+$/.test(amount) ? amount.slice(1).trim() : `-(${amount})`;
    const formula = resolveDamageFormula(amount, spellLevel);
    if (!/^[-+\s\dd]+$/.test(formula) || formula === '0') return null;
    const gain: IRGain = { stat: p.stat, name: p.stat, formula };
    if (set) gain.set = true;
    if (spellLevel > 0 && /\bslotLevel\b/i.test(amount)) gain.scaling = amount;
    if (/^(hitPoints|hp)$/i.test(p.stat)) return { ...gain, stat: 'hitPoints', name: 'HP' };
    if (TEMP_HP.test(p.stat)) return { ...gain, stat: 'temporaryHP', name: 'Temporary HP' };
    const pool = byVar[p.stat];
    if (!pool?.active) return null;
    gain.name = pool.type === 'spellSlot' && pool.spellSlotLevel ? `Level ${pool.spellSlotLevel} spell slot` : pool.name;
    if (isPool(pool)) return gain;
    // Font of Magic keeps the slots it makes apart, with a maximum of none.
    return pool.type === 'spellSlot' && hasSlots(pool.spellSlotLevel) ? { ...gain, makesSlot: pool.spellSlotLevel } : null;
  };

  const gains: IRGain[] = [];
  const picks = new Map<string, { branch: any; options: Map<string, IRGain[]> }>();
  for (const p of adjustments) {
    const path = (p.ancestors ?? []).map((a: any) => tree.byId[a.id]);
    const inside = path.slice(path.findIndex((x: any) => x?._id === raw._id) + 1).filter(Boolean);
    let applies = true;
    let pick: { branch: any; child: string } | null = null;
    inside.forEach((x: any, i: number) => {
      if (['buff', 'trigger', 'toggle', 'action', 'spell'].includes(x.type)) {
        // A toggle that is on changes nothing; what a buff or trigger does comes later.
        if (x.type !== 'toggle' || !activeOf({ ...x, inactive: false, deactivatedByAncestor: false })) applies = false;
      }
      if (x.type !== 'branch' || x.branchType === 'eachTarget') return;
      if (x.branchType === 'if') applies &&= !!x.condition?.value && x.condition.value !== 'false' && !/[a-z]/i.test(String(x.condition.value).replace('true', ''));
      else if (x.branchType === 'index' || x.branchType === 'choice') pick = { branch: x, child: (inside[i + 1] ?? p)._id };
      else applies = false; // needs an attack's or a save's result
    });
    const gain = applies ? gainOf(p) : null;
    if (!gain) continue;
    if (!pick) { gains.push(gain); continue; }
    const { branch, child } = pick as { branch: any; child: string };
    if (!picks.has(branch._id)) picks.set(branch._id, { branch, options: new Map() });
    const { options } = picks.get(branch._id)!;
    options.set(child, [...(options.get(child) ?? []), gain]);
  }
  if (gains.length) action.gains = gains;

  // One list to pick from: the player's own pick on each use, with its cost.
  const list = picks.size === 1 ? [...picks.values()][0] : null;
  if (!list) return;
  const variable = /^[a-zA-Z_]\w*$/.exec(String(list.branch.condition?.calculation ?? '').trim())?.[0];
  const highest = variable && byVar[variable]?.total > 0 ? byVar[variable].total : Infinity;
  const choices = tree.childrenOf(list.branch._id).flatMap((child, i): IRChoice[] => {
    const given = list.options.get(child._id);
    if (!given || i + 1 > highest) return [];
    const choice: IRChoice = { label: given.map((g) => g.name).join(', '), gains: given };
    const consumed = raw.resources?.attributesConsumed;
    if (variable && Array.isArray(consumed) && consumed.some((c: any) => new RegExp(`\\b${variable}\\b`).test(c.quantity?.calculation ?? ''))) {
      choice.consumes = consumed.map((c: any): IRConsumes => {
        const cost = Number(resolveDamageFormula(String(c.quantity?.calculation ?? '').replace(new RegExp(`\\b${variable}\\b`, 'g'), String(i + 1)), 0));
        return { variableName: c.variableName || undefined, propertyId: c._id || undefined, amount: Number.isFinite(cost) ? cost : numOf(c.quantity) };
      });
    }
    return [choice];
  });
  if (choices.length) action.choices = choices;
}

/** Whether a property should appear in `actions` (things that do something). */
function isActionLike(p: any): boolean {
  if (p.type === 'action' || p.type === 'spell') return true;
  // Include only features that have a limited-use pool (e.g. Channel Divinity).
  if (p.type === 'feature') return has(p.uses) && numOf(p.uses) > 0;
  return false;
}

export function normalize(raw: RawDiceCloud): IRCharacter {
  // Accept both the REST API shape ({ creatures[], creatureProperties[] }) and the
  // extension's internal shape ({ creature, properties[] }).
  const creature = raw?.creatures?.[0] ?? raw?.creature ?? {};
  const allProps = raw?.creatureProperties ?? raw?.properties ?? [];
  const props = allProps.filter((p) => !isRemoved(p));

  // Where several define one variable, DiceCloud keeps the number on the one that
  // defines it and marks the others overridden: those would show a wrong number.
  const attributes = props
    .filter((p) => p.type === 'attribute' && !p.overridden)
    .map(normalizeAttribute);

  const skills = props
    .filter((p) => p.type === 'skill' && !p.overridden)
    .map(normalizeSkill);

  // Attack-roll props sit directly under their owning action/item (parent.id).
  const attackByParent: Record<string, any[]> = {};
  for (const p of props) {
    const pid = p.parent?.id;
    if (pid && p.type === 'attack') (attackByParent[pid] ??= []).push(p);
  }

  // Damage props, however, are frequently nested under a `branch` (hit / failedSave
  // / successfulSave) rather than being a direct child; so a direct-parent lookup
  // misses most weapon and save-spell damage. Walk each damage prop up to its
  // nearest owning action/spell/feature/item and attach it there, skipping damage
  // gated behind a successful-save or miss branch (the "no/half damage" copy).
  const propById: Record<string, any> = {};
  for (const p of props) propById[p._id] = p;
  const isDamageOwner = (p: any): boolean =>
    !!p && (p.actionType === 'attack' || p.type === 'action' || p.type === 'spell' ||
            p.type === 'feature' || p.type === 'item');
  const damageByOwner: Record<string, any[]> = {};
  const damageInside: Record<string, any[]> = {};
  for (const p of props) {
    if (p.type !== 'damage') continue;
    const anc = p.ancestors ?? [];
    let excluded = false;
    let switchedOff = false;
    let ownerId: string | undefined;
    for (let i = anc.length - 1; i >= 0; i--) {  // nearest-first up the chain
      const node = propById[anc[i].id];
      if (!node) continue;
      if (node.type === 'branch' && DAMAGE_EXCLUDING_BRANCHES.has(node.branchType)) excluded = true;
      // A toggle inside the action that is off (by hand, or its condition is false).
      // Everything under an action is inactive anyway, so its own state tells.
      if (node.type === 'toggle' && (node.disabled || node.deactivatedBySelf)) switchedOff = true;
      if (isDamageOwner(node)) { ownerId = node._id; break; }
    }
    if (switchedOff) continue;
    if (!ownerId && p.parent?.id) ownerId = p.parent.id;  // fall back to direct parent
    // Damage a toggle has switched off, under an action that is still on.
    if (p.deactivatedByToggle && ownerId && !propById[ownerId]?.deactivatedByToggle) continue;
    if (ownerId && !excluded) (damageByOwner[ownerId] ??= []).push(p);
    // Damage of an action inside this one (Eldritch Blast's beams, what Spirit
    // Guardians does each turn), for those without any of their own.
    if (anc.some((a: any) => DAMAGE_EXCLUDING_BRANCHES.has(propById[a.id]?.branchType))) continue;
    for (const a of anc) if (a.id !== ownerId && isActionLike(propById[a.id] ?? {})) (damageInside[a.id] ??= []).push(p);
  }

  // Rolls that damage refers to by name. They're inactive until the spell is cast.
  const rolls: Rolls = new Map();
  for (const p of props) {
    const formula = p.type === 'roll' && p.variableName ? String(p.roll?.value ?? p.roll?.calculation ?? '') : '';
    if (!formula) continue;
    const owners: string[] = (p.ancestors ?? []).map((a: any) => a.id);
    rolls.set(p.variableName, [...(rolls.get(p.variableName) ?? []), { owners, formula }]);
  }

  const vars = buildVars(raw);
  // More different hits than one effect has: a summoned creature's.
  const isCreature = (inside: any[] | undefined) =>
    new Set((inside ?? []).map((d) => `${d.amount?.value ?? d.amount?.calculation}|${d.damageType}`)).size > 6;
  const actions = props.filter(isActionLike).map((p) => normalizeAction(p, damageByOwner, attackByParent, vars, rolls));

  // Equipped weapons: DiceCloud models a weapon's attack/damage as child
  // properties of the item, so they don't appear as actions on their own. Surface
  // each equipped weapon that has an attack or damage as a rollable attack action
  // (deduped against any action that already represents it by name).
  const haveAction = new Set(actions.filter((a) => a.active).map((a) => a.name.toLowerCase()));
  const weaponActions = props
    .filter((p) => p.type === 'item' && p.equipped &&
      ((attackByParent[p._id]?.length ?? 0) > 0 || (damageByOwner[p._id]?.length ?? 0) > 0))
    .filter((p) => !haveAction.has((p.name ?? '').toLowerCase()))
    .map((p) => normalizeAction({ ...p, type: 'action' }, damageByOwner, attackByParent, vars, rolls));
  actions.push(...weaponActions);

  // Ammunition and components: the item the player picked in DiceCloud, if it is still there.
  for (const a of actions) {
    const costs = (propById[a.id]?.resources?.itemsConsumed ?? [])
      .map((c: any) => ({ c, item: c?.itemId ? propById[c.itemId] : undefined }))
      .filter(({ c, item }: any) => item?.type === 'item' && numOf(c.quantity) > 0)
      .map(({ c, item }: any): IRItemCost => ({ itemId: item._id, name: item.name || c.itemName || 'item', amount: numOf(c.quantity) }));
    if (costs.length) a.itemsConsumed = costs;
    // A row with no item picked (or one since dropped): DiceCloud won't use the action like that.
    const unpicked = (propById[a.id]?.resources?.itemsConsumed ?? [])
      .filter((c: any) => c && !(c.itemId && propById[c.itemId]?.type === 'item') && (c.tag || c.itemId))
      .map((c: any) => ({ tag: String(c.tag || c.itemName || 'item').trim(), amount: numOf(c.quantity) || 1 }));
    if (unpicked.length) a.itemsUnpicked = unpicked;
  }

  // The save each one calls for: its savingThrow property, wherever it's nested.
  const actionById = new Map(actions.map((a) => [a.id, a]));
  for (const p of props) {
    if (p.type !== 'savingThrow' || !(numOf(p.dc) > 0)) continue;
    const ability = /^(strength|dexterity|constitution|intelligence|wisdom|charisma)/i.exec(p.stat ?? '')?.[1].toLowerCase();
    for (const a of p.ancestors ?? []) {
      const owner = actionById.get(a.id);
      if (owner && !owner.save) owner.save = { dc: numOf(p.dc), ...(ability ? { ability } : {}) };
    }
  }

  // Attacks and damage of an action inside a spell or action, unless it's a whole
  // creature with attacks of its own.
  for (const inner of actions) {
    if (!inner.attack) continue;
    for (const a of propById[inner.id]?.ancestors ?? []) {
      const outer = actionById.get(a.id);
      if (outer && !outer.attack && !outer.damage.length && !isCreature(damageInside[a.id])) outer.attack = { ...inner.attack };
    }
  }
  for (const action of actions) {
    const inside = damageInside[action.id];
    if (action.damage.length || !inside || isCreature(inside)) continue;
    const found = damageOf(inside, action.spell?.level ?? 0, vars, rolls);
    action.damage = found.filter((d, i) => found.findIndex((x) => sameDamage(x) === sameDamage(d)) === i);
  }

  // A spell an item gives (a wand, a ring) doesn't take the character's slots.
  for (const action of actions) {
    if (action.spell?.level && (propById[action.id]?.ancestors ?? []).some((a: any) => propById[a.id]?.type === 'item')) {
      action.spell.castWithoutSpellSlots = true;
    }
  }

  // Spells to prepare: unprepared ones are off only for that reason.
  const listById = new Map(props.filter((p) => p.type === 'spellList' && activeOf(p)).map((p) => [p._id, p]));
  const maxPreparedOf = (list: any) => (list && has(list.maxPrepared) ? numOf(list.maxPrepared) : 0);
  const toPrepare: [IRAction, any][] = [];
  const chosenFrom = new Set<string>(); // lists the player prepares from
  for (const action of actions) {
    const p = propById[action.id];
    if (!action.spell || p?.type !== 'spell' || p.deactivatedByAncestor || p.deactivatedByToggle) continue;
    const list = listById.get((p.ancestors ?? []).map((a: any) => a.id).reverse().find((id: string) => listById.has(id)));
    if (!list) continue;
    action.spell.list = list._id;
    if (p.alwaysPrepared) {
      action.spell.prepared = 'always';
      continue;
    }
    toPrepare.push([action, p]);
    // `preparable`: the player chose on the sheet whether it is prepared.
    if (!activeOf(p) || maxPreparedOf(list) > 0 || p.preparable) chosenFrom.add(list._id);
  }
  for (const [action, p] of toPrepare) {
    if (!chosenFrom.has(action.spell!.list!)) continue;
    action.spell!.prepared = !!p.prepared || activeOf(p);
    if (p.preparable) action.spell!.dicePrepared = !p.prepared;
  }

  const spellLists = props
    .filter((p) => p.type === 'spellList' && activeOf(p) && (has(p.dc) || has(p.attackRollBonus) || maxPreparedOf(p) > 0))
    .map((p): IRSpellList => ({
      id: p._id,
      name: p.name ?? '',
      dc: has(p.dc) ? numOf(p.dc) : undefined,
      attack: has(p.attackRollBonus) ? numOf(p.attackRollBonus) : undefined,
      spells: props.filter((s) => s.type === 'spell' && activeOf(s) && (s.ancestors ?? []).some((a: any) => a.id === p._id)).length,
      ...(maxPreparedOf(p) > 0 ? {
        maxPrepared: maxPreparedOf(p),
        prepared: actions.filter((a) => a.spell?.list === p._id && a.spell!.level > 0 && a.spell!.prepared === true && a.active).length,
      } : {}),
    }))
    .sort((a, b) => b.spells - a.spells);

  const inventory = props
    .filter((p) => p.type === 'item')
    .map(normalizeItem);

  // Toggles DiceCloud shows as switches. Not the ones that only choose what its
  // library offers when a character is put together ("Load Cleric Spells").
  const isSwitch = (p: any): boolean => {
    if (p.type !== 'toggle' || !p.showUI || (!p.enabled && !p.disabled) || p.deactivatedByAncestor || p.deactivatedByToggle) return false;
    const does = (x: any) => !['propertySlot', 'folder', 'spellList'].includes(x.type);
    if (p.targetByTags || props.some((x) => (x.ancestors ?? []).some((a: any) => a.id === p._id) && does(x))) return true;
    const name = p.variableName && new RegExp(`"calculation":"[^"]*\\b${String(p.variableName).replace(/\W/g, '')}\\b`);
    return !!name && props.some((x) => x !== p && does(x) && name.test(JSON.stringify(x)));
  };

  // Buffs + toggles: the character's activatable conditions/effects.
  const conditions: IRCondition[] = props
    .filter((p) => p.type === 'buff' || p.type === 'toggle')
    .map((p): IRCondition => ({
      id: p._id,
      name: p.name ?? '',
      kind: p.type,
      active: activeOf(p),
      description: descOf(p),
      ...(isSwitch(p) ? { isSwitch: true } : {}),
    }))
    .filter((c) => c.name);

  const notes: IRNote[] = props
    .filter((p) => p.type === 'note' && activeOf(p) && descOf(p)?.trim())
    .map((p): IRNote => ({ id: p._id, name: p.name || 'Note', text: descOf(p)!.trim() }));

  // Features: what the character can do or has, as text (Darkvision, Sneak Attack...).
  const features: IRFeature[] = props
    .filter((p) => p.type === 'feature' && p.name)
    .map((p): IRFeature => ({ id: p._id, name: p.name, active: activeOf(p), description: descOf(p) }));

  // Resistances, immunities and vulnerabilities.
  const defenses = { resistances: [] as string[], immunities: [] as string[], vulnerabilities: [] as string[] };
  for (const p of props) {
    if (p.type !== 'damageMultiplier' || !activeOf(p) || !Array.isArray(p.damageTypes)) continue;
    const list = p.value === 0 ? defenses.immunities : p.value === 0.5 ? defenses.resistances
      : p.value === 2 ? defenses.vulnerabilities : null;
    for (const t of list ? p.damageTypes : []) if (t && !list!.includes(t)) list!.push(t);
  }

  // Class/level lines (DiceCloud `class` properties).
  const classes: IRClassLevel[] = props
    .filter((p) => p.type === 'class')
    .map((p): IRClassLevel => ({ name: p.name ?? '', level: numOf(p.level) }))
    .filter((c) => c.name);

  // Several attributes can share a variable: the one DiceCloud uses is active and
  // not overridden by another.
  const byVar: Record<string, IRAttribute> = {};
  const rank = (a: IRAttribute) => (a.active ? 2 : 0) + (propById[a.id]?.overridden ? 0 : 1);
  for (const a of attributes) {
    const other = byVar[a.variableName];
    if (a.variableName && (!other || rank(a) >= rank(other))) byVar[a.variableName] = a;
  }

  // DiceCloud puts notes on skills and saves itself, but not on ability checks or
  // (as its death save is switched off until it's needed) on death saves.
  const effectsOn = (stat: string) => props.filter((p) => p.type === 'effect' && !p.targetByTags && activeOf(p) && !p.deactivatedByToggle && (p.stats ?? []).includes(stat));
  const notesOn = (stat: string) => effectsOn(stat).filter((e) => e.operation === 'conditional').map((e) => (textOf(e.text) ?? '').trim()).filter(Boolean);
  for (const ability of DND_ABILITIES) {
    const list = byVar[ability] ? notesOn(ability) : [];
    if (list.length) byVar[ability].notes = list;
  }
  const count = (op: string) => effectsOn('deathSave').filter((e) => e.operation === op).length;
  const deathSave = {
    advantage: Math.sign(Math.sign(count('advantage')) - Math.sign(count('disadvantage'))) || undefined,
    notes: notesOn('deathSave'),
  };

  // What each one gives its user.
  const given: Record<string, any[]> = {};
  for (const p of props) {
    if (p.type !== 'adjustment' || !p.stat) continue;
    const ownerId = (p.ancestors ?? []).map((a: any) => a.id).reverse().find((id: string) => actionById.has(id));
    const owner = ownerId && propById[ownerId];
    if (!owner || (p.target !== 'self' && owner.target !== 'self')) continue;
    if (p.deactivatedByToggle && !owner.deactivatedByToggle) continue;
    (given[ownerId] ??= []).push(p);
  }
  const place = (p: any) => p.left ?? p.order ?? 0;
  const tree = {
    byId: propById,
    childrenOf: (id: string) => props.filter((p) => (p.parentId ?? p.parent?.id) === id).sort((a, b) => place(a) - place(b)),
  };
  for (const [id, list] of Object.entries(given)) gainsOf(actionById.get(id)!, propById[id], list, tree, byVar, vars, rolls);

  return {
    version: NORMALIZE_VERSION,
    id: creature._id ?? '',
    name: creature.name ?? '',
    portrait: creature.picture || creature.avatarPicture || undefined,
    systemHint: detectSystem(byVar),
    attributes,
    skills,
    actions,
    inventory,
    conditions,
    classes,
    features,
    defenses,
    spellLists,
    notes,
    ...(deathSave.advantage || deathSave.notes.length ? { deathSave } : {}),
    byVar,
  };
}
