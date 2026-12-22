/**
 * What the player's edits do to the character's numbers. Equipping an item (or
 * removing a feature) switches effects and proficiencies on or off; this carries
 * that through abilities, saves, skills, AC, speed, hit points, temporary hit
 * points, attack and damage rolls and spell DCs, and advantage, disadvantage,
 * automatic failure and conditional notes on rolls, following DiceCloud's rules:
 *
 *   stat  = (highest base + adds) * muls, then min, max and set
 *   skill = the same, with the ability modifier and proficiency bonus added in
 *   roll  = advantage if anything gives advantage and nothing disadvantage, and
 *           the other way round; skills other than saves also take these from
 *           their ability
 *
 * DiceCloud has already worked out every number for the character as it was. Each
 * stat is worked out twice here, before and after the edits, and only the
 * difference goes on top of DiceCloud's number. So anything these rules can't
 * read cancels out, and a character without such edits keeps DiceCloud's numbers
 * exactly. Pure functions, no browser APIs.
 */

const FUNCTIONS = {
  abs: Math.abs, ceil: Math.ceil, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round, trunc: Math.trunc,
};
const PRECEDENCE = [['||', '|'], ['&&', '&'], ['==', '!=', '===', '!=='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const TOKEN = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(#?[A-Za-z_]\w*(?:\.\w+)*)|(===|!==|==|!=|<=|>=|&&|\|\||[-+*/%^<>!?:(),&|[\]])|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/y;

/**
 * Work out a DiceCloud formula. `look(name)` gives a variable's number.
 * Dice count as nothing, so "1d8 + 3" is 3: only the fixed part can change.
 * null when the formula has something in it we don't know.
 */
export function evaluate(formula, look) {
  return run(formula, look, false);
}

/**
 * The same for the formulas in DiceCloud's text ({rage ? "Raging" : "Calm"}):
 * gives text or a number, or null.
 */
export function evaluateText(formula, look) {
  return run(formula, look, true);
}

function run(formula, look, text) {
  // Dice outside quotes; "1d8 fire" in quotes is words.
  const source = String(formula ?? '').split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/)
    .map((part, i) => (i % 2 ? part : part.replace(/\b\d*d\d+\b/gi, '0'))).join('');
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.trimEnd().length) {
    const m = TOKEN.exec(source);
    if (!m) return null;
    const said = m[4] ?? m[5];
    if (said !== undefined && !text) return null;
    tokens.push(m[1] !== undefined ? { n: Number(m[1]) } : m[2] !== undefined ? { id: m[2] } : said !== undefined ? { s: said.replace(/\\(.)/g, '$1') } : { op: m[3] });
  }
  if (!tokens.length) return null;
  let at = 0;
  const is = (op) => tokens[at]?.op === op;
  const need = (op) => { if (!is(op)) throw new Error('syntax'); at += 1; };

  function ternary() {
    const test = binary(0);
    if (!is('?')) return test;
    at += 1;
    const yes = ternary();
    need(':');
    const no = ternary();
    return test ? yes : no;
  }
  function binary(level) {
    if (level === PRECEDENCE.length) return unary();
    let left = binary(level + 1);
    while (PRECEDENCE[level].includes(tokens[at]?.op)) {
      const { op } = tokens[at];
      at += 1;
      const right = binary(level + 1);
      const words = typeof left === 'string' || typeof right === 'string';
      if (words && ['||', '|', '&&', '&', '+'].includes(op)) {
        left = op === '+' ? `${left}${right}` : ['||', '|'].includes(op) ? left || right : left && right;
        continue;
      }
      left = Number({
        '||': () => left || right, '|': () => left || right, '&&': () => left && right, '&': () => left && right,
        '==': () => left === right, '===': () => left === right, '!=': () => left !== right, '!==': () => left !== right,
        '<': () => left < right, '>': () => left > right, '<=': () => left <= right, '>=': () => left >= right,
        '+': () => left + right, '-': () => left - right, '*': () => left * right, '/': () => left / right, '%': () => left % right,
      }[op]());
    }
    return left;
  }
  function unary() {
    if (is('-')) { at += 1; return -unary(); }
    if (is('+')) { at += 1; return unary(); }
    if (is('!')) { at += 1; return Number(!unary()); }
    const base = primary();
    if (!is('^')) return base;
    at += 1;
    return base ** unary();
  }
  function primary() {
    const token = tokens[at];
    at += 1;
    if (!token) throw new Error('syntax');
    if (token.n !== undefined) return token.n;
    if (token.s !== undefined) return token.s;
    if (token.op === '[') {
      // A list, and which one of it: [a, b, c][2] is b, counting from 1 as DiceCloud does.
      const list = is(']') ? [] : [ternary()];
      while (is(',')) { at += 1; list.push(ternary()); }
      need(']');
      if (!is('[')) throw new Error('a list by itself');
      at += 1;
      const n = ternary();
      need(']');
      if (!Number.isInteger(n) || n < 1 || n > list.length) throw new Error('out of range');
      return list[n - 1];
    }
    if (token.op === '(') {
      const value = ternary();
      need(')');
      return value;
    }
    if (!token.id) throw new Error('syntax');
    if (is('(')) {
      const fn = Object.hasOwn(FUNCTIONS, token.id) ? FUNCTIONS[token.id] : null;
      if (!fn) throw new Error('unknown function');
      at += 1;
      const args = [ternary()];
      while (is(',')) { at += 1; args.push(ternary()); }
      need(')');
      return fn(...args);
    }
    if (token.id === 'true') return 1;
    if (token.id === 'false') return 0;
    return look(token.id);
  }
  try {
    const value = ternary();
    if (at !== tokens.length) return null;
    return Number.isFinite(value) || (text && typeof value === 'string') ? value : null;
  } catch {
    return null;
  }
}

const ids = (p) => (p.ancestors || []).map((a) => (typeof a === 'object' ? a.id : a));
export const isActive = (p) => !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor && !p.deactivatedByToggle && !p.removed;
const num = (v) => {
  const n = v && typeof v === 'object' ? v.value ?? v.total : v;
  if (typeof n === 'boolean') return Number(n);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const MODIFIERS = ['effect', 'proficiency'];
const STATS = ['attribute', 'skill'];
/** Formulas that rolls and DCs are read from, by property type. */
const FIELDS = {
  action: ['attackRoll', 'uses'], attack: ['roll', 'attackRoll'], spell: ['attackRoll', 'uses'],
  damage: ['amount'], savingThrow: ['dc'], spellList: ['attackRollBonus', 'dc'],
};
/** The field a tag-aimed effect changes when it doesn't say. */
const DEFAULT_FIELD = { action: 'attackRoll', damage: 'amount', savingThrow: 'dc', spellList: 'attackRollBonus', roll: 'roll' };
/** Effects that change how a roll is made rather than its number. */
const ROLL_OPERATIONS = ['advantage', 'disadvantage', 'fail', 'conditional'];

export function tagsOf(p) {
  if (!p.tags) return [];
  return [...p.tags, p.type === 'damage' && p.damageType === 'healing' ? '#healing' : `#${p.type}`,
    p.variableName, p.damageType, p.skillType, p.actionType, p.attributeType, p.reset].filter(Boolean);
}

export function aimedAt(modifier, p, tags) {
  const has = (wanted) => wanted?.length > 0 && wanted.every((tag) => tags.includes(tag));
  if (modifier._id === p._id) return false;
  const extra = modifier.extraTags || [];
  if (extra.some((e) => e.operation === 'NOT' && (e.tags || []).some((tag) => tags.includes(tag)))) return false;
  return has(modifier.targetTags) || extra.some((e) => e.operation === 'OR' && has(e.tags));
}

/** Every active effect and proficiency, by the stat or the "id.field" it changes. */
function modifiersByTarget(props) {
  const targets = new Map();
  const add = (key, modifier) => {
    const list = targets.get(key) || [];
    if (!list.includes(modifier)) list.push(modifier);
    targets.set(key, list);
  };
  let tagged = null;
  for (const m of props) {
    if (!MODIFIERS.includes(m.type) || !isActive(m)) continue;
    if (!m.targetByTags) {
      for (const stat of m.stats || []) if (stat) add(stat, m);
      continue;
    }
    tagged ??= props.map((p) => [p, tagsOf(p)]);
    for (const [p, tags] of tagged) {
      if (!aimedAt(m, p, tags)) continue;
      if (STATS.includes(p.type) && p.variableName && !m.targetField) add(p.variableName, m);
      else if (m.targetField || DEFAULT_FIELD[p.type]) add(`${p._id}.${m.targetField || DEFAULT_FIELD[p.type]}`, m);
    }
  }
  return targets;
}

/** One version of the character (before or after the edits) and its stat values. */
function version(props, variables) {
  const byId = new Map(props.map((p) => [p._id, p]));
  const defining = new Map();
  for (const p of props) {
    if (!STATS.includes(p.type) || !p.variableName || !isActive(p)) continue;
    const list = defining.get(p.variableName) || [];
    list.push(p);
    defining.set(p.variableName, list);
  }
  const values = new Map(); // name -> { value, proficiency }
  for (const [name, v] of Object.entries(variables || {})) {
    const value = num(v && typeof v === 'object' && v.total !== undefined ? v.total : v);
    if (value !== null) values.set(name, { value, proficiency: num(v?.proficiency) ?? 0 });
  }
  return { props, byId, defining, values, targets: modifiersByTarget(props) };
}

const modifierOf = (value) => Math.floor((value - 10) / 2);

/** How a formula on `prop` reads names in one version of the character. */
function reader(v, prop, depth = 0) {
  return (name) => {
    const [head, ...path] = name.split('.');
    if (head.startsWith('#')) {
      const owner = ids(prop).reverse().map((id) => v.byId.get(id)).find((p) => p?.type === head.slice(1));
      if (!owner || depth > 4) return 0;
      if (STATS.includes(owner.type) && owner.variableName) return reader(v, prop, depth)([owner.variableName, ...path].join('.'));
      if (path[0] === 'abilityMod') return modifierOf(v.values.get(owner.ability)?.value ?? 10);
      const field = owner[path[0]];
      if (field?.calculation === undefined) return num(field) ?? 0;
      return formulaValue(v, owner, path[0], depth + 1);
    }
    const stat = v.values.get(head);
    if (!stat) return 0;
    if (path[0] === 'modifier') return modifierOf(stat.value);
    if (path[0] === 'proficiency') return stat.proficiency;
    return stat.value;
  };
}

/**
 * DiceCloud's rule: the larger of the stat's own base and any base effect, plus what
 * is added, times multipliers, then min, max and set. A base can be below zero.
 */
function aggregate(base, effects, amount) {
  const of = (op) => effects.filter((e) => e.type === 'effect' && e.operation === op).map(amount).filter((n) => n !== null);
  const set = of('set');
  if (set.length) return Math.max(...set);
  const bases = [...of('base'), ...(Number.isFinite(base) ? [base] : [])];
  let result = (bases.length ? Math.max(...bases) : 0) + of('add').reduce((sum, n) => sum + n, 0);
  for (const n of of('mul')) result *= n || 1;
  for (const n of of('min')) result = Math.max(result, n);
  for (const n of of('max')) result = Math.min(result, n);
  return result;
}

const proficient = (bonus, level) => (level === 0.49 ? Math.floor(bonus / 2) : Math.ceil(bonus * level));

/** A formula on a property, with the effects and proficiencies aimed at it. */
function formulaValue(v, prop, field, depth = 0) {
  const calc = prop[field];
  const aimed = v.targets.get(`${prop._id}.${field}`) || [];
  const own = evaluate(calc?.calculation, reader(v, prop, depth)) ?? num(calc?.unaffected) ?? num(calc?.value) ?? 0;
  const levels = aimed.filter((m) => m.type === 'proficiency').map((m) => num(m.value) ?? 0);
  return aggregate(own, aimed, (e) => amountOf(v, e, depth + 1))
    + (levels.length ? proficient(v.values.get('proficiencyBonus')?.value ?? 0, Math.max(...levels)) : 0);
}

/** An effect's amount. DiceCloud's own number, plus what changed in the formula. */
function amountOf(v, effect, depth = 0) {
  const now = effect.amount?.calculation === undefined || depth > 4 ? null : evaluate(effect.amount.calculation, reader(v, effect, depth));
  const stored = num(effect.amount);
  if (stored === null) return now;
  if (now === null || !v.before) return stored;
  const was = evaluate(effect.amount.calculation, reader(v.before, effect, depth));
  return was === null ? stored : stored + now - was;
}

/** A stat worked out from its definitions and what is aimed at it. */
function statValue(v, name) {
  const definitions = v.defining.get(name) || [];
  const aimed = v.targets.get(name) || [];
  // DiceCloud: the last one defines the stat and overrides the others, but the
  // base is the highest of them all.
  const defining = definitions.filter((p) => !p.overridden).at(-1) || definitions.at(-1);
  const skill = defining?.type === 'skill' ? defining : definitions.find((p) => p.type === 'skill');
  const bases = definitions.map((p) => {
    const stored = num(p.baseValue);
    const now = p.baseValue?.calculation === undefined ? null : evaluate(p.baseValue.calculation, reader(v, p));
    if (now === null || stored === null) return stored ?? now;
    const was = v.before ? evaluate(p.baseValue.calculation, reader(v.before, p)) : now;
    return was === null ? stored : stored + now - was;
  }).filter((n) => n !== null && n !== undefined);
  const base = bases.length ? Math.max(...bases) : undefined;
  let proficiency = 0;
  let extra = 0;
  if (skill) {
    const fromAbility = skill.skillType !== 'save' ? v.targets.get(skill.ability) || [] : [];
    proficiency = Math.max(0, num(skill.baseProficiency) ?? 0,
      ...[...aimed, ...fromAbility].filter((m) => m.type === 'proficiency').map((m) => num(m.value) ?? 0));
    const ability = v.values.get(skill.ability);
    extra = (ability ? modifierOf(ability.value) : 0) + proficient(v.values.get('proficiencyBonus')?.value ?? 0, proficiency);
  }
  const effects = extra ? [...aimed, { type: 'effect', operation: 'add', amount: { value: extra } }] : aimed;
  const result = aggregate(base, effects, (e) => amountOf(v, e));
  // A passive bonus on the ability counts for its skills too, as in DiceCloud.
  const passiveFrom = skill && skill.skillType !== 'save' ? [...new Set([...aimed, ...(v.targets.get(skill.ability) || [])])] : aimed;
  const passive = passiveFrom.filter((e) => e.type === 'effect' && e.operation === 'passiveAdd').reduce((sum, e) => sum + (amountOf(v, e) ?? 0), 0);
  // DiceCloud rounds down only when an effect is aimed at the stat, and not for a
  // decimal attribute: a stat with only its own formula keeps 3.5.
  const whole = aimed.some((e) => e.type === 'effect') && (!!skill || !defining?.decimal);
  return { value: whole ? Math.floor(result) : result, proficiency, passive };
}

/**
 * How a stat is rolled: { advantage: 1 | 0 | -1, fail: count, notes: [conditional texts] }.
 * DiceCloud keeps only advantage on an ability score; its skills carry the rest.
 */
function rollState(v, name) {
  const skill = v.defining.get(name)?.find((p) => p.type === 'skill');
  const fromAbility = skill && skill.skillType !== 'save' ? v.targets.get(skill.ability) || [] : [];
  const effects = [...(v.targets.get(name) || []), ...fromAbility]
    .filter((e, i, all) => e.type === 'effect' && ROLL_OPERATIONS.includes(e.operation) && all.indexOf(e) === i);
  const count = (op) => effects.filter((e) => e.operation === op).length;
  const adv = count('advantage');
  const dis = count('disadvantage');
  return {
    advantage: adv && !dis ? 1 : dis && !adv ? -1 : 0,
    fail: skill ? count('fail') : 0,
    notes: !skill ? [] : effects.filter((e) => e.operation === 'conditional').map((e) => e.text?.value ?? e.text ?? '').filter(Boolean),
  };
}

/**
 * How many effects aimed at a formula (an attack roll, say) give advantage,
 * disadvantage or failure. DiceCloud counts them onto the formula itself.
 */
function calcRollCounts(v, prop, field) {
  const aimed = (v.targets.get(`${prop._id}.${field}`) || []).filter((e) => e.type === 'effect');
  const count = (op) => aimed.filter((e) => e.operation === op).length;
  return { advantage: count('advantage'), disadvantage: count('disadvantage'), fail: count('fail') };
}

/** Put a change onto a formula's answer: a number, or dice with a fixed part. */
function shift(calc, change) {
  if (typeof calc.value === 'number') return { ...calc, value: calc.value + change };
  if (typeof calc.value !== 'string' || !calc.value.trim()) return calc;
  const m = /^(.*?)\s*([+-])\s*(\d+)\s*$/.exec(calc.value);
  const body = m && m[1].trim() ? m[1] : calc.value;
  const fixed = (m && m[1].trim() ? Number(m[2] + m[3]) : 0) + change;
  return { ...calc, value: fixed ? `${body} ${fixed < 0 ? '-' : '+'} ${Math.abs(fixed)}` : body };
}

/** The properties that say what a character's numbers are, to tell if an edit touched any. */
const sources = (props) => new Set(props.filter((p) => isActive(p) && [...MODIFIERS, ...STATS].includes(p.type)).map((p) => p._id));

/**
 * `after` (the DiceCloud copy with the edits in) with its numbers worked out.
 * `before` is the copy DiceCloud gave us.
 */
export function withStats(before, after) {
  const was = sources(before.properties);
  const is = sources(after.properties);
  if (before.variables === after.variables && was.size === is.size && [...is].every((id) => was.has(id))) return after;

  const old = version(before.properties, before.variables);
  const now = version(after.properties, after.variables);
  now.before = old;

  const names = new Set([...old.targets.keys(), ...now.targets.keys()].filter((key) => !key.includes('.')));
  for (const v of [old, now]) for (const name of v.defining.keys()) names.add(name);
  const start = new Map([...names].map((name) => [name, statValue(old, name)]));

  // One stat can feed another (Strength, then Athletics), so go round until it settles.
  const changed = new Map();
  for (let round = 0, moved = true; moved && round < 8; round += 1) {
    moved = false;
    for (const name of names) {
      const first = start.get(name);
      const next = statValue(now, name);
      const dicecloud = old.values.get(name);
      const value = (dicecloud ? dicecloud.value : first.value) + next.value - first.value;
      const current = now.values.get(name);
      const result = {
        value, passive: next.passive - first.passive,
        proficiency: next.proficiency === first.proficiency ? dicecloud?.proficiency ?? next.proficiency : next.proficiency,
      };
      const isNew = !dicecloud && now.defining.has(name) && !old.defining.has(name) && !changed.has(name);
      if (!dicecloud && value === first.value && !isNew && !changed.has(name)) continue; // DiceCloud gives it no number
      if (isNew || current?.value !== value || result.proficiency !== (current?.proficiency ?? 0) || (result.passive && !changed.has(name))) {
        now.values.set(name, result);
        changed.set(name, result);
        moved = true;
      }
    }
  }

  const variables = { ...after.variables };
  const write = (target, { value, passive, proficiency }, kind) => {
    const next = { ...target };
    if (kind === 'skill') {
      next.value = value;
      next.proficiency = proficiency;
      if (passive) next.passiveBonus = (num(target.passiveBonus) ?? 0) + passive;
      return next;
    }
    // Damage taken stays taken; a pool can't hold less than nothing.
    const damage = num(target.damage) ?? 0;
    next.total = value;
    next.value = damage ? Math.max(0, value - damage) : value;
    if (kind === 'ability') next.modifier = modifierOf(value);
    return next;
  };
  const kindOf = (p) => (p?.type === 'skill' ? 'skill' : p?.attributeType);
  for (const [name, result] of changed) {
    const old0 = variables[name];
    const definition = now.defining.get(name)?.at(-1);
    const target = old0 && typeof old0 === 'object' ? old0 : { ...(definition || {}) };
    variables[name] = write(target, result, kindOf(definition || target));
  }
  // Advantage and the like: only where the edits changed what applies.
  const rolls = new Map();
  for (const name of names) {
    const was = rollState(old, name);
    const is = rollState(now, name);
    if (JSON.stringify(was) !== JSON.stringify(is)) rolls.set(name, { was, is });
  }
  const withRoll = (target, name) => {
    const { was, is } = rolls.get(name);
    const next = { ...target, advantage: is.advantage, fail: is.fail, conditionalBenefits: is.notes };
    // Advantage is worth 5 on a passive check. DiceCloud means to take 5 off for
    // disadvantage but never does, so its numbers, and ours, leave it out.
    const passive = ((is.advantage > 0) - (was.advantage > 0)) * 5;
    const skill = target.type === 'skill' || now.defining.get(name)?.some((p) => p.type === 'skill');
    if (passive && skill) {
      next.passiveBonus = (num(target.passiveBonus) ?? 0) + passive;
    }
    return next;
  };
  for (const name of rolls.keys()) {
    if (variables[name] && typeof variables[name] === 'object') variables[name] = withRoll(variables[name], name);
  }

  // Some sheets keep AC under a second name.
  if (changed.has('armor') && !changed.has('armorClass') && num(variables.armorClass) !== null) {
    const change = changed.get('armor').value - (old.values.get('armor')?.value ?? 0);
    const value = num(variables.armorClass) + change;
    variables.armorClass = typeof variables.armorClass === 'object' ? { ...variables.armorClass, value, ...('total' in variables.armorClass ? { total: value } : {}) } : value;
  }

  const properties = after.properties.map((p) => {
    if (STATS.includes(p.type)) {
      if (!isActive(p)) return p;
      const next = changed.has(p.variableName) ? write(p, changed.get(p.variableName), kindOf(p)) : p;
      return rolls.has(p.variableName) ? withRoll(next, p.variableName) : next;
    }
    let next = p;
    for (const field of FIELDS[p.type] || []) {
      if (!p[field] || typeof p[field] !== 'object') continue;
      const change = formulaValue(now, p, field) - formulaValue(old, p, field);
      if (change) next = { ...next, [field]: shift(p[field], change) };
      // Advantage from an equipped item aimed at this attack, by its tags.
      const is = calcRollCounts(now, p, field);
      const was = calcRollCounts(old, p, field);
      const counts = {};
      for (const op of ['advantage', 'disadvantage', 'fail']) {
        if (is[op] !== was[op]) counts[op] = Math.max(0, (num(next[field][op]) ?? 0) + is[op] - was[op]);
      }
      if (Object.keys(counts).length) next = { ...next, [field]: { ...next[field], ...counts } };
    }
    return next;
  });
  return { ...after, variables, properties };
}

/** For checking these rules against DiceCloud: each stat's number here and there. */
export function compareWithDiceCloud(raw) {
  const v = version(raw.properties, raw.variables);
  return [...v.defining.keys()].map((name) => ({ name, here: statValue(v, name).value, there: v.values.get(name)?.value }));
}

/** For checking these rules against DiceCloud: how each stat is rolled here and there. */
export function compareRolls(raw) {
  const v = version(raw.properties, raw.variables);
  return [...v.defining.keys()].flatMap((name) => {
    const stored = raw.variables?.[name];
    if (!stored || typeof stored !== 'object' || !('advantage' in stored)) return [];
    const here = rollState(v, name);
    const there = { advantage: num(stored.advantage) ?? 0, fail: num(stored.fail) ?? 0, notes: (stored.conditionalBenefits || []).length };
    return [{ name, same: here.advantage === there.advantage && here.fail === there.fail && here.notes.length === there.notes }];
  });
}
