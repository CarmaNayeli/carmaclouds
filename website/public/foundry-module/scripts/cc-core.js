// ../core/dist/ir/pools.js
var isPactSlot = (a) => a.variableName === "pactSlot" || (a.tags || []).includes("pactSpellSlot");
var HIT_POINTS = /^(hitPoints|hp|tempHP|temporaryHitPoints)$/i;
function isPool(a) {
  if (!(a.total > 0))
    return false;
  if (a.type === "resource")
    return !/^spell level$/i.test(a.name.trim());
  if (a.type === "hitDice")
    return true;
  if (a.type === "spellSlot")
    return (a.spellSlotLevel ?? 0) > 0 || isPactSlot(a);
  return a.type === "healthBar" && a.active && !HIT_POINTS.test(a.variableName) && !/^slot level/i.test(a.name.trim());
}
var SHORT = /^short[ _]?rest$|^shortOrLongRest$/i;
var LONG = /^long[ _]?rest$|^(dawn|dusk|midnight|sunrise|sunset)/i;
var SHORT_BY_NAME = /\bki\b|channel divinity|action surge|second wind|superiority|wild shape|\bfocus point/i;
var LONG_BY_NAME = /sorcery|\brages?\b|bardic inspiration|lay on hands|\bluck(y)?\b|arcane recovery|hit dice/i;
function comesBack(kind, reset, name = "") {
  if (reset)
    return SHORT.test(reset) || kind === "long" && LONG.test(reset);
  return SHORT_BY_NAME.test(name) || kind === "long" && LONG_BY_NAME.test(name);
}

// ../core/dist/ir/normalize.js
var NORMALIZE_VERSION = 9;
var DND_ABILITIES = [
  "strength",
  "dexterity",
  "constitution",
  "intelligence",
  "wisdom",
  "charisma"
];
var DAMAGE_EXCLUDING_BRANCHES = /* @__PURE__ */ new Set(["successfulSave", "miss"]);
function detectSystem(byVar) {
  const hasAbilities = DND_ABILITIES.every((ab) => byVar[ab]);
  const hasProfBonus = !!byVar["proficiencyBonus"];
  const hasHitDice = Object.values(byVar).some((a) => a.type === "hitDice");
  return hasAbilities && hasProfBonus && hasHitDice ? "dnd5e" : "generic";
}
function numOf(v) {
  if (v == null)
    return 0;
  if (typeof v === "number")
    return Number.isFinite(v) ? v : 0;
  if (typeof v === "object")
    return numOf(v.value ?? v.total ?? 0);
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function attackOf(calc2) {
  const attack = { bonus: numOf(calc2) };
  if (calc2 && typeof calc2 === "object") {
    const adv = numOf(calc2.advantage);
    const dis = numOf(calc2.disadvantage);
    const advantage = adv && !dis ? 1 : dis && !adv ? -1 : 0;
    if (advantage)
      attack.advantage = advantage;
    if (numOf(calc2.fail) > 0)
      attack.fail = true;
  }
  return attack;
}
function has(v) {
  return v != null && !(typeof v === "object" && v.value == null && v.total == null);
}
function textOf(d) {
  if (!d)
    return void 0;
  let t;
  if (typeof d === "string")
    t = d;
  else
    t = typeof d.value === "string" && d.value.trim() ? d.value : d.text || void 0;
  if (!t)
    return void 0;
  return t.replace(/\*\*/g, "") || void 0;
}
function descOf(p) {
  const s = textOf(p.summary);
  const d = textOf(p.description);
  if (s && d && s !== d)
    return `${s}

${d}`;
  return s ?? d;
}
function evalArith(s) {
  let i = 0;
  const skip = () => {
    while (i < s.length && /\s/.test(s[i]))
      i++;
  };
  const FNS = ["max", "min", "floor", "ceil", "round", "abs"];
  function expr() {
    let v = term();
    skip();
    while (s[i] === "+" || s[i] === "-") {
      const o = s[i++];
      const r = term();
      v = o === "+" ? v + r : v - r;
      skip();
    }
    return v;
  }
  function term() {
    let v = factor();
    skip();
    while (s[i] === "*" || s[i] === "/" || s[i] === "%") {
      const o = s[i++];
      const r = factor();
      v = o === "*" ? v * r : o === "/" ? v / r : v % r;
      skip();
    }
    return v;
  }
  function factor() {
    skip();
    if (s[i] === "(") {
      i++;
      const v = expr();
      skip();
      if (s[i] === ")")
        i++;
      return v;
    }
    if (s[i] === "-") {
      i++;
      return -factor();
    }
    if (s[i] === "+") {
      i++;
      return factor();
    }
    const fn = /^([a-zA-Z_]\w*)\s*\(/.exec(s.slice(i));
    if (fn && FNS.includes(fn[1])) {
      i += fn[0].length;
      const args = [expr()];
      skip();
      while (s[i] === ",") {
        i++;
        args.push(expr());
        skip();
      }
      if (s[i] === ")")
        i++;
      switch (fn[1]) {
        case "max":
          return Math.max(...args);
        case "min":
          return Math.min(...args);
        case "floor":
          return Math.floor(args[0]);
        case "ceil":
          return Math.ceil(args[0]);
        case "round":
          return Math.round(args[0]);
        default:
          return Math.abs(args[0]);
      }
    }
    const num4 = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (num4) {
      i += num4[0].length;
      return parseFloat(num4[0]);
    }
    throw new Error("parse");
  }
  try {
    const v = expr();
    skip();
    return i >= s.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
function resolveInline(text, vars) {
  if (!text || !text.includes("{"))
    return text || void 0;
  const out = text.replace(/\{([^}]*)\}/g, (_m, e) => {
    const sub = e.replace(/[a-zA-Z_]\w*/g, (id) => ["max", "min", "floor", "ceil", "round", "abs"].includes(id) ? id : id in vars ? String(vars[id]) : id);
    const v = evalArith(sub);
    return v == null ? "" : String(Number.isInteger(v) ? v : +v.toFixed(2));
  });
  return out.replace(/\s{2,}/g, " ").trim() || void 0;
}
function metaStr(field2, vars) {
  const t = field2 && typeof field2 === "object" ? textOf(field2) : field2 || void 0;
  return resolveInline(t, vars);
}
function buildVars(raw) {
  const vars = {};
  const rv = raw?.variables ?? raw?.creatureVariables;
  if (Array.isArray(rv)) {
    for (const v of rv)
      if (v?.variableName)
        vars[v.variableName] = numOf(v.value ?? v);
  } else if (rv && typeof rv === "object") {
    for (const [k, val] of Object.entries(rv))
      vars[k] = numOf(val);
  }
  return vars;
}
function resetOf(p) {
  return p.reset ?? null;
}
function isRemoved(p) {
  return !p || p.removed === true;
}
function activeOf(p) {
  return !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor;
}
function normalizeAttribute(p) {
  const value = numOf(p.value);
  const total = numOf(p.total);
  const damage = numOf(p.damage);
  const attr = {
    id: p._id,
    name: p.name ?? p.variableName ?? "",
    variableName: p.variableName ?? "",
    type: p.attributeType ?? "stat",
    value,
    total,
    damage,
    reset: resetOf(p),
    active: activeOf(p),
    tags: Array.isArray(p.tags) ? p.tags : [],
    description: descOf(p)
  };
  if (p.attributeType === "ability") {
    attr.modifier = has(p.modifier) ? numOf(p.modifier) : Math.floor((value - 10) / 2);
  }
  if (p.attributeType === "hitDice" && p.hitDiceSize) {
    attr.hitDiceSize = String(p.hitDiceSize);
  }
  if (p.attributeType === "spellSlot" && has(p.spellSlotLevel)) {
    attr.spellSlotLevel = numOf(p.spellSlotLevel);
  }
  if (Math.sign(numOf(p.advantage)))
    attr.advantage = Math.sign(numOf(p.advantage));
  return attr;
}
function normalizeSkill(p) {
  const notes = (Array.isArray(p.conditionalBenefits) ? p.conditionalBenefits : []).map((n) => typeof n === "string" ? n : n?.value ?? n?.text).filter((n) => typeof n === "string" && n.trim() !== "");
  const skill = {
    id: p._id,
    name: p.name ?? p.variableName ?? "",
    variableName: p.variableName ?? "",
    skillType: p.skillType ?? "skill",
    value: numOf(p.value),
    ability: p.ability || void 0,
    proficiency: numOf(p.proficiency),
    active: activeOf(p),
    tags: Array.isArray(p.tags) ? p.tags : []
  };
  if (Math.sign(numOf(p.advantage)))
    skill.advantage = Math.sign(numOf(p.advantage));
  if (numOf(p.fail) > 0)
    skill.fail = true;
  if (notes.length)
    skill.notes = notes;
  return skill;
}
function normalizeItem(p) {
  return {
    id: p._id,
    name: p.name ?? "",
    plural: p.plural || void 0,
    quantity: p.quantity != null ? numOf(p.quantity) : 1,
    equipped: !!p.equipped,
    attuned: p.attuned === true || void 0,
    weight: has(p.weight) ? numOf(p.weight) : void 0,
    value: has(p.value) ? numOf(p.value) : void 0,
    description: descOf(p),
    tags: Array.isArray(p.tags) ? p.tags : []
  };
}
function consumesOf(p) {
  const consumed = p.resources?.attributesConsumed;
  if (!Array.isArray(consumed))
    return [];
  return consumed.map((c) => ({
    variableName: c.variableName || void 0,
    propertyId: c._id || c.variableId || void 0,
    amount: numOf(c.quantity ?? c.amount ?? 1)
  }));
}
function safeArith(expr) {
  if (!expr.trim() || /[a-zA-Z_]/.test(expr.replace(/\b(floor|ceil|round|min|max|abs)\b/g, "")))
    return null;
  return evalArith(expr);
}
function splitTerms(s) {
  const out = [];
  let depth = 0, cur = "", sign = 1;
  const flush = () => {
    if (cur.trim() !== "")
      out.push({ sign, term: cur.trim() });
    cur = "";
  };
  for (const c of s) {
    if (c === "(")
      depth++;
    else if (c === ")")
      depth--;
    if (depth === 0 && (c === "+" || c === "-")) {
      if (cur.trim() === "") {
        sign = c === "-" ? -1 : 1;
        continue;
      }
      flush();
      sign = c === "-" ? -1 : 1;
      continue;
    }
    cur += c;
  }
  flush();
  return out;
}
function unwrap(t) {
  if (t[0] !== "(" || t[t.length - 1] !== ")")
    return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "(")
      depth++;
    else if (t[i] === ")") {
      depth--;
      if (depth === 0)
        return i === t.length - 1 ? t.slice(1, -1).trim() : t;
    }
  }
  return t;
}
function resolveDamageFormula(value, slotLevel) {
  if (!value)
    return "";
  const s = value.replace(/\bslot[lL]evel\b/gi, String(slotLevel || 0)).replace(/~criticalHit\b/gi, "0").replace(/\bexplode\(\s*([^(),]+?)\s*,[^()]*\)/gi, "$1").replace(/\[([^[\]]+)\]\s*\[([^[\]]+)\]/g, (all, list, index) => {
    const at = safeArith(index);
    return at != null && list.split(",")[at - 1]?.trim() || all;
  });
  const dice2 = [];
  let flat = 0;
  const symbolic = [];
  const flatten = (text, outer = 1) => splitTerms(text).flatMap((part) => {
    const inner = unwrap(part.term);
    const sign = outer * part.sign;
    return inner !== part.term && splitTerms(inner).length > 1 && safeArith(inner) == null ? flatten(inner, sign) : [{ sign, term: part.term }];
  });
  for (const { sign, term } of flatten(s)) {
    const t = unwrap(term);
    const die = t.match(/^(.*?)d(\d+)$/i);
    if (die) {
      const coef = die[1].trim();
      const n = coef === "" ? 1 : safeArith(coef);
      if (n != null) {
        const count = Math.max(0, Math.trunc(Math.abs(n)));
        if (count > 0)
          dice2.push(`${sign < 0 ? "-" : ""}${count}d${die[2]}`);
        continue;
      }
    }
    const num4 = safeArith(t);
    if (num4 != null) {
      flat += sign * num4;
      continue;
    }
    symbolic.push(`${sign < 0 ? "- " : "+ "}${term}`);
  }
  let out = dice2.join(" + ");
  if (flat)
    out += `${out ? flat > 0 ? " + " : " - " : flat < 0 ? "-" : ""}${Math.abs(flat)}`;
  for (const sym of symbolic)
    out += `${out ? " " : ""}${sym}`;
  return out.replace(/^\+\s*/, "").trim() || s;
}
function withRolls(formula, owners, rolls, depth = 0) {
  if (depth > 5)
    return formula;
  return formula.replace(/(?:~target\.)?\b[a-zA-Z_]\w*\b(?![\w.(])/g, (name, at) => {
    if (at > 0 && /[.#~]/.test(formula[at - 1]))
      return name;
    const named = nearestRolls(name.replace("~target.", ""), owners, rolls);
    if (!named.length)
      return name;
    const roll = withRolls(named[0], owners, rolls, depth + 1);
    return roll === "" ? name : name === formula.trim() ? roll : `(${roll})`;
  });
}
function nearestRolls(name, owners, rolls) {
  const named = (rolls.get(name) ?? []).map((r) => ({ ...r, shared: r.owners.filter((id) => owners.has(id)).length }));
  const most = Math.max(...named.map((r) => r.shared));
  return [...new Set(named.filter((r) => r.shared === most).map((r) => r.formula))];
}
function damageOf(props, spellLevel, vars, rolls) {
  const out = props.flatMap((d) => {
    const owners = new Set((d.ancestors ?? []).map((a) => a.id));
    const amount = String(d.amount?.value ?? d.amount?.calculation ?? "");
    const bare = /^(?:~target\.)?([a-zA-Z_]\w*)$/.exec(amount.trim());
    const versions = bare ? nearestRolls(bare[1], owners, rolls) : [];
    return (versions.length ? versions : [amount]).map((version2) => {
      let raw = withRolls(version2, owners, rolls);
      if (vars.level)
        raw = raw.replace(/~target\.level\b/g, String(vars.level));
      raw = raw.replace(/(?<![a-zA-Z_])d\(([a-zA-Z_]\w*)\)/g, (all, name) => vars[name] > 0 ? `d${vars[name]}` : all);
      const damage = { formula: resolveDamageFormula(raw, spellLevel), type: d.damageType || void 0 };
      if (spellLevel > 0 && /\bslot[lL]evel\b/i.test(raw))
        damage.scaling = raw;
      if (d.target === "self" && /heal|temp/i.test(d.damageType ?? ""))
        damage.self = true;
      return damage;
    });
  });
  return out.filter((d) => d.formula);
}
var sameDamage = (a) => JSON.stringify([a.formula, a.type, a.scaling]);
function normalizeAction(p, damageByOwner, attackByParent, vars, rolls) {
  const kind = p.type === "spell" ? "spell" : p.type === "feature" ? "feature" : "action";
  const spellLevel = p.type === "spell" ? numOf(p.level) : 0;
  const damage = damageOf(damageByOwner[p._id] ?? [], spellLevel, vars, rolls);
  const action = {
    id: p._id,
    name: p.name ?? "",
    kind,
    actionType: p.actionType || void 0,
    active: activeOf(p),
    consumes: consumesOf(p),
    damage,
    tags: Array.isArray(p.tags) ? p.tags : [],
    description: descOf(p)
  };
  const max = numOf(p.uses);
  if (has(p.uses) && max > 0) {
    const current = has(p.usesLeft) ? numOf(p.usesLeft) : Math.max(0, max - numOf(p.usesUsed));
    action.uses = { current, max, reset: resetOf(p) };
  }
  if (has(p.attackRoll)) {
    action.attack = attackOf(p.attackRoll);
  } else if (p.type === "attack" && has(p.roll)) {
    action.attack = attackOf(p.roll);
  } else {
    const atk = attackByParent[p._id]?.[0];
    if (atk && (has(atk.attackRoll) || has(atk.roll))) {
      action.attack = attackOf(atk.attackRoll ?? atk.roll);
    }
  }
  if (kind === "spell") {
    action.spell = {
      level: numOf(p.level),
      school: p.school || void 0,
      castingTime: metaStr(p.castingTime, vars),
      range: metaStr(p.range, vars),
      duration: metaStr(p.duration, vars),
      components: p.verbal || p.somatic || p.material ? { verbal: !!p.verbal, somatic: !!p.somatic, material: !!p.material } : void 0,
      materials: typeof p.material === "string" && p.material ? p.material : void 0,
      concentration: !!p.concentration,
      ritual: !!p.ritual,
      castWithoutSpellSlots: p.castWithoutSpellSlots === true || void 0
    };
  }
  return action;
}
var TEMP_HP = /^(tempHP|temporaryHitPoints|temporaryHP)$/i;
function gainsOf(action, raw, adjustments, tree, byVar, vars, rolls) {
  const spellLevel = action.spell?.level ?? 0;
  const hasSlots = (level) => Object.values(byVar).some((a) => a.type === "spellSlot" && a.active && a.total > 0 && a.spellSlotLevel === level);
  const gainOf = (p) => {
    const set = p.operation === "set";
    let amount = String(p.amount?.value ?? p.amount?.calculation ?? "").trim();
    if (!amount)
      return null;
    amount = withRolls(amount, new Set((p.ancestors ?? []).map((a) => a.id)), rolls).replace(/(?<![a-zA-Z_])d\(([a-zA-Z_]\w*)\)/g, (all, name) => vars[name] > 0 ? `d${vars[name]}` : all);
    if (!set)
      amount = /^-[^+-]+$/.test(amount) ? amount.slice(1).trim() : `-(${amount})`;
    const formula = resolveDamageFormula(amount, spellLevel);
    if (!/^[-+\s\dd]+$/.test(formula) || formula === "0")
      return null;
    const gain = { stat: p.stat, name: p.stat, formula };
    if (set)
      gain.set = true;
    if (spellLevel > 0 && /\bslotLevel\b/i.test(amount))
      gain.scaling = amount;
    if (/^(hitPoints|hp)$/i.test(p.stat))
      return { ...gain, stat: "hitPoints", name: "HP" };
    if (TEMP_HP.test(p.stat))
      return { ...gain, stat: "temporaryHP", name: "Temporary HP" };
    const pool2 = byVar[p.stat];
    if (!pool2?.active)
      return null;
    gain.name = pool2.type === "spellSlot" && pool2.spellSlotLevel ? `Level ${pool2.spellSlotLevel} spell slot` : pool2.name;
    if (isPool(pool2))
      return gain;
    return pool2.type === "spellSlot" && hasSlots(pool2.spellSlotLevel) ? { ...gain, makesSlot: pool2.spellSlotLevel } : null;
  };
  const gains = [];
  const picks = /* @__PURE__ */ new Map();
  for (const p of adjustments) {
    const path = (p.ancestors ?? []).map((a) => tree.byId[a.id]);
    const inside = path.slice(path.findIndex((x) => x?._id === raw._id) + 1).filter(Boolean);
    let applies = true;
    let pick = null;
    inside.forEach((x, i) => {
      if (["buff", "trigger", "toggle", "action", "spell"].includes(x.type)) {
        if (x.type !== "toggle" || !activeOf({ ...x, inactive: false, deactivatedByAncestor: false }))
          applies = false;
      }
      if (x.type !== "branch" || x.branchType === "eachTarget")
        return;
      if (x.branchType === "if")
        applies && (applies = !!x.condition?.value && x.condition.value !== "false" && !/[a-z]/i.test(String(x.condition.value).replace("true", "")));
      else if (x.branchType === "index" || x.branchType === "choice")
        pick = { branch: x, child: (inside[i + 1] ?? p)._id };
      else
        applies = false;
    });
    const gain = applies ? gainOf(p) : null;
    if (!gain)
      continue;
    if (!pick) {
      gains.push(gain);
      continue;
    }
    const { branch, child } = pick;
    if (!picks.has(branch._id))
      picks.set(branch._id, { branch, options: /* @__PURE__ */ new Map() });
    const { options } = picks.get(branch._id);
    options.set(child, [...options.get(child) ?? [], gain]);
  }
  if (gains.length)
    action.gains = gains;
  const list = picks.size === 1 ? [...picks.values()][0] : null;
  if (!list)
    return;
  const variable = /^[a-zA-Z_]\w*$/.exec(String(list.branch.condition?.calculation ?? "").trim())?.[0];
  const highest = variable && byVar[variable]?.total > 0 ? byVar[variable].total : Infinity;
  const choices = tree.childrenOf(list.branch._id).flatMap((child, i) => {
    const given = list.options.get(child._id);
    if (!given || i + 1 > highest)
      return [];
    const choice = { label: given.map((g) => g.name).join(", "), gains: given };
    const consumed = raw.resources?.attributesConsumed;
    if (variable && Array.isArray(consumed) && consumed.some((c) => new RegExp(`\\b${variable}\\b`).test(c.quantity?.calculation ?? ""))) {
      choice.consumes = consumed.map((c) => {
        const cost = Number(resolveDamageFormula(String(c.quantity?.calculation ?? "").replace(new RegExp(`\\b${variable}\\b`, "g"), String(i + 1)), 0));
        return { variableName: c.variableName || void 0, propertyId: c._id || void 0, amount: Number.isFinite(cost) ? cost : numOf(c.quantity) };
      });
    }
    return [choice];
  });
  if (choices.length)
    action.choices = choices;
}
function isActionLike(p) {
  if (p.type === "action" || p.type === "spell")
    return true;
  if (p.type === "feature")
    return has(p.uses) && numOf(p.uses) > 0;
  return false;
}
function normalize(raw) {
  var _a;
  const creature = raw?.creatures?.[0] ?? raw?.creature ?? {};
  const allProps = raw?.creatureProperties ?? raw?.properties ?? [];
  const props = allProps.filter((p) => !isRemoved(p));
  const attributes = props.filter((p) => p.type === "attribute" && !p.overridden).map(normalizeAttribute);
  const skills = props.filter((p) => p.type === "skill" && !p.overridden).map(normalizeSkill);
  const attackByParent = {};
  for (const p of props) {
    const pid = p.parent?.id;
    if (pid && p.type === "attack")
      (attackByParent[pid] ?? (attackByParent[pid] = [])).push(p);
  }
  const propById = {};
  for (const p of props)
    propById[p._id] = p;
  const isDamageOwner = (p) => !!p && (p.actionType === "attack" || p.type === "action" || p.type === "spell" || p.type === "feature" || p.type === "item");
  const damageByOwner = {};
  const damageInside = {};
  for (const p of props) {
    if (p.type !== "damage")
      continue;
    const anc = p.ancestors ?? [];
    let excluded = false;
    let switchedOff = false;
    let ownerId;
    for (let i = anc.length - 1; i >= 0; i--) {
      const node = propById[anc[i].id];
      if (!node)
        continue;
      if (node.type === "branch" && DAMAGE_EXCLUDING_BRANCHES.has(node.branchType))
        excluded = true;
      if (node.type === "toggle" && (node.disabled || node.deactivatedBySelf))
        switchedOff = true;
      if (isDamageOwner(node)) {
        ownerId = node._id;
        break;
      }
    }
    if (switchedOff)
      continue;
    if (!ownerId && p.parent?.id)
      ownerId = p.parent.id;
    if (p.deactivatedByToggle && ownerId && !propById[ownerId]?.deactivatedByToggle)
      continue;
    if (ownerId && !excluded)
      (damageByOwner[ownerId] ?? (damageByOwner[ownerId] = [])).push(p);
    if (anc.some((a) => DAMAGE_EXCLUDING_BRANCHES.has(propById[a.id]?.branchType)))
      continue;
    for (const a of anc)
      if (a.id !== ownerId && isActionLike(propById[a.id] ?? {}))
        (damageInside[_a = a.id] ?? (damageInside[_a] = [])).push(p);
  }
  const rolls = /* @__PURE__ */ new Map();
  for (const p of props) {
    const formula = p.type === "roll" && p.variableName ? String(p.roll?.value ?? p.roll?.calculation ?? "") : "";
    if (!formula)
      continue;
    const owners = (p.ancestors ?? []).map((a) => a.id);
    rolls.set(p.variableName, [...rolls.get(p.variableName) ?? [], { owners, formula }]);
  }
  const vars = buildVars(raw);
  const isCreature = (inside) => new Set((inside ?? []).map((d) => `${d.amount?.value ?? d.amount?.calculation}|${d.damageType}`)).size > 6;
  const actions = props.filter(isActionLike).map((p) => normalizeAction(p, damageByOwner, attackByParent, vars, rolls));
  const haveAction = new Set(actions.filter((a) => a.active).map((a) => a.name.toLowerCase()));
  const weaponActions = props.filter((p) => p.type === "item" && p.equipped && ((attackByParent[p._id]?.length ?? 0) > 0 || (damageByOwner[p._id]?.length ?? 0) > 0)).filter((p) => !haveAction.has((p.name ?? "").toLowerCase())).map((p) => normalizeAction({ ...p, type: "action" }, damageByOwner, attackByParent, vars, rolls));
  actions.push(...weaponActions);
  for (const a of actions) {
    const costs = (propById[a.id]?.resources?.itemsConsumed ?? []).map((c) => ({ c, item: c?.itemId ? propById[c.itemId] : void 0 })).filter(({ c, item }) => item?.type === "item" && numOf(c.quantity) > 0).map(({ c, item }) => ({ itemId: item._id, name: item.name || c.itemName || "item", amount: numOf(c.quantity) }));
    if (costs.length)
      a.itemsConsumed = costs;
    const unpicked = (propById[a.id]?.resources?.itemsConsumed ?? []).filter((c) => c && !(c.itemId && propById[c.itemId]?.type === "item") && (c.tag || c.itemId)).map((c) => ({ tag: String(c.tag || c.itemName || "item").trim(), amount: numOf(c.quantity) || 1 }));
    if (unpicked.length)
      a.itemsUnpicked = unpicked;
  }
  const actionById = new Map(actions.map((a) => [a.id, a]));
  for (const p of props) {
    if (p.type !== "savingThrow" || !(numOf(p.dc) > 0))
      continue;
    const ability = /^(strength|dexterity|constitution|intelligence|wisdom|charisma)/i.exec(p.stat ?? "")?.[1].toLowerCase();
    for (const a of p.ancestors ?? []) {
      const owner = actionById.get(a.id);
      if (owner && !owner.save)
        owner.save = { dc: numOf(p.dc), ...ability ? { ability } : {} };
    }
  }
  for (const inner of actions) {
    if (!inner.attack)
      continue;
    for (const a of propById[inner.id]?.ancestors ?? []) {
      const outer = actionById.get(a.id);
      if (outer && !outer.attack && !outer.damage.length && !isCreature(damageInside[a.id]))
        outer.attack = { ...inner.attack };
    }
  }
  for (const action of actions) {
    const inside = damageInside[action.id];
    if (action.damage.length || !inside || isCreature(inside))
      continue;
    const found = damageOf(inside, action.spell?.level ?? 0, vars, rolls);
    action.damage = found.filter((d, i) => found.findIndex((x) => sameDamage(x) === sameDamage(d)) === i);
  }
  for (const action of actions) {
    if (action.spell?.level && (propById[action.id]?.ancestors ?? []).some((a) => propById[a.id]?.type === "item")) {
      action.spell.castWithoutSpellSlots = true;
    }
  }
  const listById = new Map(props.filter((p) => p.type === "spellList" && activeOf(p)).map((p) => [p._id, p]));
  const maxPreparedOf = (list) => list && has(list.maxPrepared) ? numOf(list.maxPrepared) : 0;
  const toPrepare = [];
  const chosenFrom = /* @__PURE__ */ new Set();
  for (const action of actions) {
    const p = propById[action.id];
    if (!action.spell || p?.type !== "spell" || p.deactivatedByAncestor || p.deactivatedByToggle)
      continue;
    const list = listById.get((p.ancestors ?? []).map((a) => a.id).reverse().find((id) => listById.has(id)));
    if (!list)
      continue;
    action.spell.list = list._id;
    if (p.alwaysPrepared) {
      action.spell.prepared = "always";
      continue;
    }
    toPrepare.push([action, p]);
    if (!activeOf(p) || maxPreparedOf(list) > 0 || p.preparable)
      chosenFrom.add(list._id);
  }
  for (const [action, p] of toPrepare) {
    if (!chosenFrom.has(action.spell.list))
      continue;
    action.spell.prepared = !!p.prepared || activeOf(p);
    if (p.preparable)
      action.spell.dicePrepared = !p.prepared;
  }
  const spellLists = props.filter((p) => p.type === "spellList" && activeOf(p) && (has(p.dc) || has(p.attackRollBonus) || maxPreparedOf(p) > 0)).map((p) => ({
    id: p._id,
    name: p.name ?? "",
    dc: has(p.dc) ? numOf(p.dc) : void 0,
    attack: has(p.attackRollBonus) ? numOf(p.attackRollBonus) : void 0,
    spells: props.filter((s) => s.type === "spell" && activeOf(s) && (s.ancestors ?? []).some((a) => a.id === p._id)).length,
    ...maxPreparedOf(p) > 0 ? {
      maxPrepared: maxPreparedOf(p),
      prepared: actions.filter((a) => a.spell?.list === p._id && a.spell.level > 0 && a.spell.prepared === true && a.active).length
    } : {}
  })).sort((a, b) => b.spells - a.spells);
  const inventory = props.filter((p) => p.type === "item").map(normalizeItem);
  const isSwitch = (p) => {
    if (p.type !== "toggle" || !p.showUI || !p.enabled && !p.disabled || p.deactivatedByAncestor || p.deactivatedByToggle)
      return false;
    const does = (x) => !["propertySlot", "folder", "spellList"].includes(x.type);
    if (p.targetByTags || props.some((x) => (x.ancestors ?? []).some((a) => a.id === p._id) && does(x)))
      return true;
    const name = p.variableName && new RegExp(`"calculation":"[^"]*\\b${String(p.variableName).replace(/\W/g, "")}\\b`);
    return !!name && props.some((x) => x !== p && does(x) && name.test(JSON.stringify(x)));
  };
  const conditions = props.filter((p) => p.type === "buff" || p.type === "toggle").map((p) => ({
    id: p._id,
    name: p.name ?? "",
    kind: p.type,
    active: activeOf(p),
    description: descOf(p),
    ...isSwitch(p) ? { isSwitch: true } : {}
  })).filter((c) => c.name);
  const notes = props.filter((p) => p.type === "note" && activeOf(p) && descOf(p)?.trim()).map((p) => ({ id: p._id, name: p.name || "Note", text: descOf(p).trim() }));
  const features = props.filter((p) => p.type === "feature" && p.name).map((p) => ({ id: p._id, name: p.name, active: activeOf(p), description: descOf(p) }));
  const defenses = { resistances: [], immunities: [], vulnerabilities: [] };
  for (const p of props) {
    if (p.type !== "damageMultiplier" || !activeOf(p) || !Array.isArray(p.damageTypes))
      continue;
    const list = p.value === 0 ? defenses.immunities : p.value === 0.5 ? defenses.resistances : p.value === 2 ? defenses.vulnerabilities : null;
    for (const t of list ? p.damageTypes : [])
      if (t && !list.includes(t))
        list.push(t);
  }
  const classes2 = props.filter((p) => p.type === "class").map((p) => ({ name: p.name ?? "", level: numOf(p.level) })).filter((c) => c.name);
  const byVar = {};
  const rank = (a) => (a.active ? 2 : 0) + (propById[a.id]?.overridden ? 0 : 1);
  for (const a of attributes) {
    const other = byVar[a.variableName];
    if (a.variableName && (!other || rank(a) >= rank(other)))
      byVar[a.variableName] = a;
  }
  const effectsOn = (stat) => props.filter((p) => p.type === "effect" && !p.targetByTags && activeOf(p) && !p.deactivatedByToggle && (p.stats ?? []).includes(stat));
  const notesOn = (stat) => effectsOn(stat).filter((e) => e.operation === "conditional").map((e) => (textOf(e.text) ?? "").trim()).filter(Boolean);
  for (const ability of DND_ABILITIES) {
    const list = byVar[ability] ? notesOn(ability) : [];
    if (list.length)
      byVar[ability].notes = list;
  }
  const count = (op) => effectsOn("deathSave").filter((e) => e.operation === op).length;
  const deathSave = {
    advantage: Math.sign(Math.sign(count("advantage")) - Math.sign(count("disadvantage"))) || void 0,
    notes: notesOn("deathSave")
  };
  const given = {};
  for (const p of props) {
    if (p.type !== "adjustment" || !p.stat)
      continue;
    const ownerId = (p.ancestors ?? []).map((a) => a.id).reverse().find((id) => actionById.has(id));
    const owner = ownerId && propById[ownerId];
    if (!owner || p.target !== "self" && owner.target !== "self")
      continue;
    if (p.deactivatedByToggle && !owner.deactivatedByToggle)
      continue;
    (given[ownerId] ?? (given[ownerId] = [])).push(p);
  }
  const place = (p) => p.left ?? p.order ?? 0;
  const tree = {
    byId: propById,
    childrenOf: (id) => props.filter((p) => (p.parentId ?? p.parent?.id) === id).sort((a, b) => place(a) - place(b))
  };
  for (const [id, list] of Object.entries(given))
    gainsOf(actionById.get(id), propById[id], list, tree, byVar, vars, rolls);
  return {
    version: NORMALIZE_VERSION,
    id: creature._id ?? "",
    name: creature.name ?? "",
    portrait: creature.picture || creature.avatarPicture || void 0,
    systemHint: detectSystem(byVar),
    attributes,
    skills,
    actions,
    inventory,
    conditions,
    classes: classes2,
    features,
    defenses,
    spellLists,
    notes,
    ...deathSave.advantage || deathSave.notes.length ? { deathSave } : {},
    byVar
  };
}

// ../core/dist/ir/prepare.js
var isPreparable = (action) => action.kind === "spell" && typeof action.spell?.prepared === "boolean";
var canPrepare = (ir) => ir.actions.some((a) => isPreparable(a) && a.spell.level > 0);
function withPrepared(ir, wanted) {
  const changed = ir.actions.filter((a) => isPreparable(a) && wanted.has(a.id) && wanted.get(a.id) !== a.spell.prepared);
  if (!changed.length)
    return ir;
  const ids2 = new Set(changed.map((a) => a.id));
  return {
    ...ir,
    actions: ir.actions.map((a) => {
      if (!ids2.has(a.id))
        return a;
      const on = wanted.get(a.id);
      return { ...a, active: on, spell: { ...a.spell, prepared: on, dicePrepared: a.spell.dicePrepared ?? !on } };
    }),
    spellLists: ir.spellLists?.map((list) => {
      const own = changed.filter((a) => a.spell.list === list.id);
      const more = (spells) => spells.reduce((sum, a) => sum + (wanted.get(a.id) ? 1 : -1), 0);
      return {
        ...list,
        spells: Math.max(0, list.spells + more(own)),
        ...list.prepared !== void 0 ? { prepared: Math.max(0, list.prepared + more(own.filter((a) => a.spell.level > 0))) } : {}
      };
    })
  };
}

// ../core/dist/ir/views/dnd5e.js
var DND_ABILITIES2 = [
  "strength",
  "dexterity",
  "constitution",
  "intelligence",
  "wisdom",
  "charisma"
];
var valOf = (a) => a?.value ?? 0;
function armorClassOf(byVar) {
  const ac = byVar["armorClass"];
  return (ac?.active ? ac : void 0) ?? byVar["armor"] ?? byVar["ac"];
}
function pool(a) {
  if (!a)
    return { current: 0, max: 0 };
  return { current: a.total - a.damage, max: a.total };
}
function deriveDnd(ir) {
  const { byVar } = ir;
  const abilities = {};
  for (const ab of DND_ABILITIES2) {
    const a = byVar[ab];
    if (a)
      abilities[ab] = { score: a.value, modifier: a.modifier ?? Math.floor((a.value - 10) / 2) };
  }
  const saves = {};
  const skills = {};
  for (const s of ir.skills) {
    if (s.skillType === "save")
      saves[s.ability || s.variableName] = s.value;
    else if (s.skillType === "skill")
      skills[s.variableName] = s.value;
  }
  const hitDice = ir.attributes.filter((a) => a.type === "hitDice").map((a) => ({ current: a.value, max: a.total, size: a.hitDiceSize }));
  const spellSlots = {};
  for (const a of ir.attributes) {
    if (a.type === "spellSlot" && a.spellSlotLevel && a.active && !isPactSlot(a)) {
      const { current, max } = pool(a);
      const other = spellSlots[a.spellSlotLevel] ?? { current: 0, max: 0 };
      spellSlots[a.spellSlotLevel] = { current: other.current + current, max: other.max + max };
    }
  }
  const hp = pool(byVar["hitPoints"]);
  return {
    abilities,
    saves,
    skills,
    hitPoints: { ...hp, temp: valOf(byVar["tempHP"] || byVar["temporaryHitPoints"]) },
    hitDice,
    spellSlots,
    proficiencyBonus: valOf(byVar["proficiencyBonus"]),
    armorClass: valOf(armorClassOf(byVar)),
    speed: valOf(byVar["speed"]),
    // DiceCloud keeps initiative as a check, among the skills.
    initiative: byVar["initiative"]?.value ?? ir.skills.find((s) => s.variableName === "initiative" && s.active)?.value ?? 0
  };
}

// ../core/dist/ir/quick.js
var COMMON = /^(unarmed (strike|attack)|improvised (weapon|attack)|grapple|shove)\b/i;
var same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
var signed = (n) => `${n >= 0 ? "+" : "-"}${Math.abs(n)}`;
var itemOf = (ir, action) => ir.inventory.find((i) => i.id === action.id) || ir.inventory.find((i) => i.equipped && same(i.name, action.name));
function isQuick(ir, action) {
  if (action.kind === "spell" || action.actionType === "event")
    return false;
  return !!action.attack || COMMON.test(action.name.trim()) || action.damage.length > 0 && !!itemOf(ir, action);
}
function martialArtsDie(ir, level) {
  const kept2 = ir.attributes.find((a) => a.active && /^martialArts(Die|Dice|Damage)?$/i.test(a.variableName || ""));
  if (kept2 && [4, 6, 8, 10, 12].includes(kept2.value))
    return kept2.value;
  return level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4;
}
function quickActions(ir) {
  const known = ir.actions.filter((a) => a.active && isQuick(ir, a));
  const held = known.filter((a) => itemOf(ir, a)?.equipped);
  const quick = { actions: [...held, ...known.filter((a) => !held.includes(a))], checks: [], own: /* @__PURE__ */ new Set() };
  const { abilities, proficiencyBonus } = deriveDnd(ir);
  if (ir.systemHint !== "dnd5e" || !abilities.strength)
    return quick;
  const missing = (name) => !quick.actions.some((a) => name.test(a.name));
  const has2 = (name) => (ir.features || []).some((f) => f.active && name.test(f.name));
  const strength = abilities.strength.modifier;
  const brawler = has2(/tavern brawler/i);
  const add = (id, name, bonus, formula, type, description) => {
    quick.own.add(id);
    quick.actions.push({
      id,
      name,
      kind: "action",
      actionType: "action",
      active: true,
      consumes: [],
      tags: [],
      attack: { bonus },
      damage: [{ formula, type }],
      description
    });
  };
  if (missing(/unarmed/i)) {
    const monk = ir.classes.find((c) => /^monk\b/i.test(c.name));
    const mod = monk ? Math.max(strength, abilities.dexterity?.modifier ?? strength) : strength;
    const die = monk ? martialArtsDie(ir, monk.level || 1) : brawler ? 4 : 0;
    add("quick-unarmed", "Unarmed Strike", mod + proficiencyBonus, die ? `1d${die}${mod ? signed(mod) : ""}` : String(Math.max(0, 1 + mod)), "bludgeoning", "A punch, kick, head-butt or similar blow.");
  }
  if (missing(/improvised/i)) {
    add("quick-improvised", "Improvised Weapon", strength + (brawler ? proficiencyBonus : 0), `1d4${strength ? signed(strength) : ""}`, "", "Anything at hand: a bottle, a chair, a frying pan. The GM picks the damage type. Thrown, it has a range of 20/60 feet. If it is much like a real weapon, the GM can let you use that weapon's numbers.");
  }
  const athletics = ir.skills.find((s) => s.active && s.skillType === "skill" && s.variableName === "athletics");
  const dc = 8 + strength + proficiencyBonus;
  const check = (id, name, description) => {
    if (missing(new RegExp(`^${name}\\b`, "i"))) {
      quick.checks.push({ id, name, skill: "Athletics", bonus: athletics?.value ?? strength, from: athletics, description });
    }
  };
  check("quick-grapple", "Grapple", `Replaces one attack. You need a free hand, and a target no more than one size larger than you. If it works, the target is grappled: its speed is 0.

2014 rules: your Athletics check against the target's Athletics or Acrobatics.
2024 rules: the target makes a Strength or Dexterity save (its choice) against DC ${dc}.`);
  check("quick-shove", "Shove", `Replaces one attack. The target can be no more than one size larger than you. If it works, push it 5 feet away or knock it prone.

2014 rules: your Athletics check against the target's Athletics or Acrobatics.
2024 rules: the target makes a Strength or Dexterity save (its choice) against DC ${dc}.`);
  return quick;
}

// ../core/dist/render/h.js
function append(el, child) {
  if (child == null || child === false || child === true)
    return;
  if (Array.isArray(child)) {
    for (const c of child)
      append(el, c);
  } else if (child instanceof Node) {
    el.appendChild(child);
  } else {
    el.appendChild(document.createTextNode(String(child)));
  }
}
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false)
        continue;
      if (key === "text") {
        el.textContent = String(value);
      } else if (key === "class") {
        el.className = value;
      } else if (key === "style") {
        if (typeof value === "string")
          el.style.cssText = value;
        else
          Object.assign(el.style, value);
      } else if (key === "dataset") {
        Object.assign(el.dataset, value);
      } else if (key.length > 2 && key[0] === "o" && key[1] === "n" && key[2] === key[2].toUpperCase() && typeof value === "function") {
        el.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        el.setAttribute(key, String(value));
      }
    }
  }
  append(el, children);
  return el;
}
function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

// ../core/dist/render/live.js
function mainSlot(ir, level) {
  return ir.attributes.filter((a) => a.type === "spellSlot" && a.active && a.spellSlotLevel === level && !isPactSlot(a)).sort((a, b) => Number(/^slotLevel\d$/.test(b.variableName)) - Number(/^slotLevel\d$/.test(a.variableName)) || b.total - a.total)[0];
}
function hitDicePools(ir) {
  const size = (a) => parseInt(String(a.hitDiceSize || "").replace(/\D/g, ""), 10) || 0;
  return ir.attributes.filter((a) => a.type === "hitDice" && a.active && a.total > 0 && !/wildshape/i.test(a.variableName)).sort((a, b) => size(b) - size(a));
}
var resourceFor = (data, a) => (data.resources || []).find((r) => a.variableName && r.variableName === a.variableName) || (a.type === "resource" ? (data.resources || []).find((r) => r.name === a.name) : void 0);
function field(data, ir, a) {
  const made = (current, set) => typeof current === "number" && Number.isFinite(current) ? { current, set } : null;
  if (a.type === "spellSlot" && a.active) {
    const slots = data.spellSlots;
    if (!slots)
      return null;
    if (isPactSlot(a))
      return made(slots.pactMagicSlots, (next) => {
        slots.pactMagicSlots = next;
      });
    const n = a.spellSlotLevel;
    if (mainSlot(ir, n)?.id !== a.id)
      return null;
    const nested = slots[`level${n}`];
    return made(slots[`level${n}SpellSlots`] ?? nested?.current, (next) => {
      slots[`level${n}SpellSlots`] = next;
      slots[`level${n}SpellSlotsMax`] = slots[`level${n}SpellSlotsMax`] ?? a.total;
      if (nested)
        nested.current = next;
    });
  }
  if (a.type === "hitDice" && data.hitDice) {
    const dice2 = data.hitDice;
    const max = dice2.max ?? 0;
    const pools = hitDicePools(ir);
    const left = pools.map((pool2) => kept(data, pool2.id, pool2.total - pool2.damage));
    let change = (dice2.current ?? 0) - left.reduce((sum, n) => sum + n, 0);
    pools.forEach((pool2, i) => {
      const step = Math.max(-left[i], Math.min(pool2.total - left[i], change));
      left[i] += step;
      change -= step;
    });
    const at = pools.findIndex((pool2) => pool2.id === a.id);
    return made(left[at], (next) => {
      dice2.current = Math.max(0, Math.min(max, (dice2.current ?? 0) + next - left[at]));
      if (pools.length > 1)
        pools.forEach((pool2, i) => keep(data, pool2.id, pool2.total - pool2.damage, i === at ? next : left[i]));
    });
  }
  if (a.type === "resource" || a.type === "healthBar") {
    const r = resourceFor(data, a);
    if (!r && a.type === "healthBar")
      return null;
    const others = data.otherVariables;
    const inOthers = !!others && a.variableName in others;
    return made(r ? r.current : others?.[a.variableName], (next) => {
      if (r)
        r.current = next;
      if (inOthers)
        others[a.variableName] = next;
    });
  }
  return null;
}
function kept(data, id, from) {
  const pool2 = data.sheetPools?.[id];
  return pool2 && pool2.from === from && Number.isFinite(pool2.left) ? pool2.left : from;
}
function keep(data, id, from, left) {
  data.sheetPools = { ...data.sheetPools, [id]: { left, from } };
}
function currentOf(data, ir, a) {
  return field(data, ir, a)?.current ?? kept(data, a.id, a.total - a.damage);
}
function adjustPool(data, ir, id, delta, over = false) {
  const a = ir.attributes.find((x) => x.id === id);
  if (!a)
    return 0;
  const own = field(data, ir, a);
  const now = own?.current ?? currentOf(data, ir, a);
  const next = Math.max(0, Math.min(Math.max(a.total, now, over ? now + delta : 0), now + delta));
  if (own)
    own.set(next);
  else
    keep(data, a.id, a.total - a.damage, next);
  return next;
}
function healSelf(data, amount) {
  const hp = data.hitPoints ?? (data.hitPoints = { current: 0, max: 0 });
  const before = hp.current ?? 0;
  hp.current = Math.max(0, Math.min(Math.max(hp.max ?? 0, before), before + amount));
  if (before <= 0 && hp.current > 0 && data.deathSaves)
    data.deathSaves = { successes: 0, failures: 0 };
  return `HP ${hp.current}/${hp.max ?? 0}`;
}
function giveTempHP(data, amount) {
  const before = data.temporaryHP || 0;
  data.temporaryHP = Math.max(before, amount);
  return amount < before ? `Kept ${before} temporary HP, more than ${amount}` : `${amount} temporary HP`;
}
var poolOf = (ir, gain) => gain.makesSlot ? mainSlot(ir, gain.makesSlot) : ir.byVar[gain.stat];
function shortOf(data, ir, gains = []) {
  for (const gain of gains) {
    const pool2 = !gain.set && Number(gain.formula) < 0 ? poolOf(ir, gain) : void 0;
    if (pool2 && currentOf(data, ir, pool2) < -Number(gain.formula))
      return pool2.name;
  }
  return null;
}
async function applyGains(data, ir, gains, { slotLevel = 0, roll }) {
  const done = [];
  for (const gain of gains) {
    const formula = gain.scaling && slotLevel ? resolveDamageFormula(gain.scaling, slotLevel) : gain.formula;
    const amount = /d/.test(formula) ? await roll(gain.name, formula) : Number(formula);
    if (amount == null || !Number.isFinite(amount))
      continue;
    if (gain.stat === "temporaryHP") {
      done.push(giveTempHP(data, amount));
      continue;
    }
    if (gain.stat === "hitPoints") {
      done.push(healSelf(data, gain.set ? amount - (data.hitPoints?.current ?? 0) : amount));
      continue;
    }
    const pool2 = poolOf(ir, gain);
    if (!pool2)
      continue;
    const before = currentOf(data, ir, pool2);
    const now = adjustPool(data, ir, pool2.id, gain.set ? amount - before : amount, !!gain.makesSlot);
    done.push(`${pool2.type === "spellSlot" && pool2.spellSlotLevel ? `Level ${pool2.spellSlotLevel} slots` : pool2.name} ${now}/${pool2.total}${now === before ? " (already full)" : ""}`);
  }
  return done;
}
function usesNow(data, action, usesOf) {
  if (!action.uses)
    return null;
  return usesOf(action) || { current: kept(data, action.id, action.uses.current), max: action.uses.max };
}
function keepUses(data, action, left) {
  if (action.uses)
    keep(data, action.id, action.uses.current, Math.max(0, Math.min(action.uses.max, left)));
}
function itemLeft(data, item) {
  return kept(data, `item:${item.id}`, item.quantity);
}
function setItemLeft(data, item, left) {
  const next = Math.max(0, left);
  keep(data, `item:${item.id}`, item.quantity, next);
  return next;
}
function withLiveValues(ir, data, usesOf) {
  return {
    ...ir,
    attributes: ir.attributes.map((a) => {
      if (!isPool(a))
        return a;
      const value = currentOf(data, ir, a);
      return { ...a, value, damage: a.total - value };
    }),
    actions: ir.actions.map((action) => {
      const uses = usesNow(data, action, usesOf);
      return uses ? { ...action, uses: { ...action.uses, ...uses } } : action;
    }),
    inventory: ir.inventory.map((item) => {
      const quantity = itemLeft(data, item);
      return quantity === item.quantity ? item : { ...item, quantity };
    })
  };
}
function restPools(data, ir, kind, usesOf) {
  const filled = [];
  for (const a of ir.attributes) {
    if (!isPool(a) || !comesBack(kind, a.reset, a.name) || field(data, ir, a) || currentOf(data, ir, a) >= a.total)
      continue;
    keep(data, a.id, a.total - a.damage, a.total);
    if (a.active)
      filled.push(a.name);
  }
  for (const action of ir.actions) {
    if (!action.uses || !comesBack(kind, action.uses.reset, action.name) || usesOf(action))
      continue;
    if (kept(data, action.id, action.uses.current) >= action.uses.max)
      continue;
    keep(data, action.id, action.uses.current, action.uses.max);
    if (action.active)
      filled.push(action.name);
  }
  return [...new Set(filled)];
}

// ../core/dist/render/character.js
var onHitText = (action) => action.damage.map((d) => d.type ? `${d.formula} ${d.type}` : d.formula).join(" + ");
function actionChoices(action, opts) {
  const choices = [];
  const isSpell = action.kind === "spell";
  const hasRolls = !!action.attack || action.damage.length > 0;
  if (opts.onUse && (isSpell || !hasRolls)) {
    choices.push({ label: isSpell ? "Cast" : "Use", kind: "use", run: () => opts.onUse(action) });
  }
  if (action.attack && opts.onRoll) {
    const bonus = action.attack.bonus;
    const mode = modeOf(action.attack);
    const mark = mode?.advantage === 1 ? " (Adv)" : mode?.advantage === -1 ? " (Dis)" : mode?.fail ? " (Fails)" : "";
    choices.push({
      label: `${isSpell ? "Spell " : ""}Attack ${signed2(bonus)}${mark}`,
      kind: "attack",
      run: () => opts.onRoll(`${action.name} attack`, bonus, mode, { onHit: onHitText(action) })
    });
  }
  if (opts.onRollFormula) {
    for (const d of action.damage) {
      choices.push({
        label: d.type ? `${d.formula} ${d.type}` : d.formula,
        kind: "damage",
        run: () => opts.onRollFormula(`${action.name} damage`, d.formula, { damageType: d.type })
      });
    }
  }
  return choices;
}
function openActionModal(action, choices) {
  const close = () => overlay2.remove();
  const btn = (c) => h("button", {
    class: `cc-modal-choice cc-modal-${c.kind}`,
    text: c.label,
    onClick: () => {
      c.run();
      close();
    }
  });
  const dialog = h("div", { class: "cc-modal" }, h("div", { class: "cc-modal-title", text: action.name }), action.kind === "spell" && action.spell ? h("div", { class: "cc-modal-sub", text: action.spell.level === 0 ? "Cantrip" : `Level ${action.spell.level} spell` }) : null, h("div", { class: "cc-modal-choices" }, ...choices.map(btn)), h("button", { class: "cc-modal-cancel", text: "Cancel", onClick: close }));
  const overlay2 = h("div", { class: "cc-modal-overlay", onClick: (e) => {
    if (e.target === overlay2)
      close();
  } }, dialog);
  document.body.appendChild(overlay2);
}
var RESET_LABEL = { shortRest: "SR", longRest: "LR", dawnTrigger: "Dawn", duskTrigger: "Dusk", midnightTrigger: "Midnight" };
var signed2 = (n) => `${n >= 0 ? "+" : ""}${n}`;
function modeOf(source) {
  if (!source || !(source.advantage || source.fail || source.notes?.length))
    return void 0;
  return { advantage: source.advantage || 0, fail: !!source.fail, notes: source.notes || [] };
}
function modeMarks(mode) {
  if (!mode)
    return [];
  const marks = [];
  if (mode.advantage === 1)
    marks.push(h("span", { class: "cc-mode cc-mode-adv", text: "Adv", title: "Rolls with advantage" }));
  if (mode.advantage === -1)
    marks.push(h("span", { class: "cc-mode cc-mode-dis", text: "Dis", title: "Rolls with disadvantage" }));
  if (mode.fail)
    marks.push(h("span", { class: "cc-mode cc-mode-fail", text: "Fails", title: "Fails automatically" }));
  if (mode.notes?.length)
    marks.push(h("span", { class: "cc-mode cc-mode-note", text: "*", title: mode.notes.join("\n") }));
  return marks;
}
var rollTitle = (text, mode) => [text, ...mode?.notes || []].join("\n");
function sectionHeader(title) {
  return h("div", { class: "section-header", text: title });
}
function resetBadge(reset) {
  if (!reset)
    return null;
  return h("span", { class: "cc-reset-badge", text: RESET_LABEL[reset] ?? reset });
}
function poolPill(current, max) {
  return h("span", { class: "cc-pool" }, h("span", { class: "cc-pool-current", text: String(current) }), " / ", h("span", { class: "cc-pool-max", text: String(max) }));
}
function combatStats(ir) {
  const { byVar } = ir;
  const pick = (...names) => names.map((n) => byVar[n]).find(Boolean);
  const items = [];
  const hp = pick("hitPoints", "hp");
  if (hp)
    items.push(["HP", `${hp.total - hp.damage}/${hp.total}`]);
  const ac = armorClassOf(byVar);
  if (ac && ac.value)
    items.push(["AC", String(ac.value)]);
  const speed = pick("speed", "walkingSpeed");
  if (speed && speed.value)
    items.push(["Speed", String(speed.value)]);
  const init = pick("initiative", "initiativeBonus", "initiativeMod") || ir.skills.find((s) => s.variableName === "initiative" && s.active);
  if (init)
    items.push(["Init", signed2(init.value)]);
  const prof = pick("proficiencyBonus", "proficiency");
  if (prof && prof.value)
    items.push(["Prof", signed2(prof.value)]);
  const spellDC = pick("spellSaveDC", "spellSaveDc", "spellDifficultyClass", "spellDc");
  const list = ir.spellLists?.find((l) => l.spells > 0);
  if (spellDC && spellDC.value)
    items.push(["Spell DC", String(spellDC.value)]);
  else if (list?.dc)
    items.push(["Spell DC", String(list.dc)]);
  const spellAtk = pick("spellAttack", "spellAttackBonus", "spellAttackMod", "spellAttackRoll");
  if (spellAtk && spellAtk.value)
    items.push(["Spell Atk", signed2(spellAtk.value)]);
  else if (list?.attack != null)
    items.push(["Spell Atk", signed2(list.attack)]);
  if (items.length === 0)
    return null;
  return h("div", { class: "cc-combat" }, ...items.map(([label, val]) => h("div", { class: "cc-stat" }, h("div", { class: "cc-stat-label", text: label }), h("div", { class: "cc-stat-value", text: val }))));
}
function skillsSection(ir, opts) {
  const skills = ir.skills.filter((s) => s.skillType === "skill" && s.active && s.variableName);
  if (skills.length === 0)
    return null;
  const list = h("div", { class: "cc-skill-list" });
  for (const s of skills) {
    const mode = modeOf(s);
    list.appendChild(h("div", {
      class: "cc-skill" + (s.proficiency > 0 ? " cc-proficient" : ""),
      title: rollTitle(`Roll ${s.name}`, mode),
      onClick: () => opts.onRoll?.(s.name, s.value, mode)
    }, h("span", { class: "cc-skill-name", text: s.name }), ...modeMarks(mode), h("span", { class: "cc-skill-bonus", text: signed2(s.value) })));
  }
  return h("div", {}, sectionHeader("Skills"), list);
}
function abilityGrid(ir, opts) {
  const dnd = deriveDnd(ir);
  if (Object.keys(dnd.abilities).length === 0)
    return null;
  const grid = h("div", { class: "ability-grid" });
  for (const ab of DND_ABILITIES2) {
    const a = dnd.abilities[ab];
    if (!a)
      continue;
    const label = ab.slice(0, 3).toUpperCase();
    const save = dnd.saves[ab];
    const saveSkill = ir.skills.find((s) => s.skillType === "save" && s.active && (s.ability || s.variableName) === ab);
    const rollCell = (kind, value, mode) => h("div", {
      class: "cc-ability-roll",
      title: rollTitle(`Roll ${label} ${kind === "CHK" ? "check" : "save"}`, mode),
      onClick: () => opts.onRoll?.(`${label} ${kind === "CHK" ? "check" : "save"}`, value, mode)
    }, h("div", { class: "cc-roll-label", text: kind }), h("div", { class: "cc-roll-val", text: signed2(value) }), ...modeMarks(mode));
    grid.appendChild(h("div", { class: "ability-box" }, h("div", { class: "ability-name", text: label }), h("div", { class: "ability-score", text: String(a.score) }), h("div", { class: "cc-ability-rolls" }, rollCell("CHK", a.modifier, modeOf(ir.byVar[ab])), save !== void 0 ? rollCell("SAV", save, modeOf(saveSkill)) : null)));
  }
  return h("div", {}, sectionHeader("Abilities"), grid);
}
function resourcesSection(ir, opts = {}) {
  const resources = ir.attributes.filter((a) => a.active && isPool(a));
  if (resources.length === 0)
    return null;
  const rank = (a) => a.type === "hitDice" ? 0 : a.type === "spellSlot" ? 1 : 2;
  resources.sort((a, b) => rank(a) - rank(b) || (a.spellSlotLevel ?? 0) - (b.spellSlotLevel ?? 0) || a.name.localeCompare(b.name));
  const list = h("div", { class: "cc-resource-list" });
  for (const r of resources) {
    const current = r.total - r.damage;
    const sizeNote = r.hitDiceSize ? ` ${r.hitDiceSize}` : "";
    const adjust = (delta, label) => opts.onAdjust ? h("button", { class: "cc-btn cc-btn-adjust", text: label, title: delta < 0 ? "Use one" : "Get one back", onClick: () => opts.onAdjust(r, delta) }) : null;
    list.appendChild(h("div", { class: "cc-resource" + (r.active ? "" : " cc-inactive"), dataset: { attrId: r.id } }, h("span", { class: "cc-resource-name", text: r.name + sizeNote }), adjust(-1, "\u2212"), poolPill(current, r.total), adjust(1, "+"), resetBadge(r.reset)));
  }
  return h("div", {}, sectionHeader("Resources"), list);
}
function attributesSection(ir) {
  const hidden = /* @__PURE__ */ new Set([
    "ability",
    "modifier",
    "healthBar",
    "resource",
    "spellSlot",
    "hitDice",
    "utility"
  ]);
  const inCombat = /* @__PURE__ */ new Set(["armorClass", "armor", "speed", "initiative", "proficiencyBonus"]);
  const custom = ir.attributes.filter((a) => !hidden.has(a.type) && a.variableName && a.value !== 0 && !inCombat.has(a.variableName) && a.active && ir.byVar[a.variableName]?.id === a.id);
  if (custom.length === 0)
    return null;
  const list = h("div", { class: "cc-attr-list" });
  for (const a of custom) {
    list.appendChild(h("div", { class: "cc-attr" + (a.active ? "" : " cc-inactive") }, h("span", { class: "cc-attr-name", text: a.name }), h("span", { class: "cc-attr-value", text: String(a.value) })));
  }
  return h("div", {}, sectionHeader("Attributes"), list);
}
function componentsStr(c, materials) {
  if (!c)
    return "";
  return [c.verbal && "V", c.somatic && "S", c.material && (materials ? `M (${materials})` : "M")].filter(Boolean).join(", ");
}
function spellDetailRows(s) {
  const rows = [];
  if (s.castingTime)
    rows.push(["Casting Time", s.castingTime]);
  if (s.range)
    rows.push(["Range", s.range]);
  if (s.duration)
    rows.push(["Duration", s.duration]);
  if (s.school)
    rows.push(["School", s.school]);
  const comp = componentsStr(s.components, s.materials);
  if (s.concentration)
    rows.push(["Concentration", "Yes"]);
  if (s.ritual)
    rows.push(["Ritual", "Yes"]);
  if (s.castWithoutSpellSlots)
    rows.push(["Spell slot", "Not needed"]);
  if (comp)
    rows.push(["Components", comp]);
  return rows;
}
var TIMING_LABEL = {
  action: "Action",
  bonus: "Bonus Action",
  reaction: "Reaction",
  free: "Free",
  long: "Long Action"
};
function detailRows(action) {
  const rows = baseRows(action);
  if (action.save)
    rows.push(["Save", saveText(action)]);
  for (const d of action.damage)
    rows.push([/heal/i.test(d.type || "") ? "Healing" : "Damage", d.type ? `${d.formula} ${d.type}` : d.formula]);
  return rows;
}
var saveText = (action) => action.save ? `${action.save.ability ? `${action.save.ability.slice(0, 3).toUpperCase()} ` : ""}DC ${action.save.dc}` : "";
function baseRows(action) {
  if (action.kind === "spell" && action.spell) {
    const rows2 = spellDetailRows(action.spell);
    if (rows2.length === 0) {
      rows2.push(["Level", action.spell.level === 0 ? "Cantrip" : String(action.spell.level)]);
    }
    return rows2;
  }
  const t = action.actionType;
  const rows = [["Type", t && (TIMING_LABEL[t] ?? t) || "Action"]];
  if (action.consumes.length) {
    rows.push(["Consumes", action.consumes.map((c) => `${c.amount}${c.variableName ? " " + c.variableName : ""}`).join(", ")]);
  }
  return rows;
}
function detailsButton(panel) {
  const button = h("button", {
    class: "cc-btn cc-btn-details",
    text: "Details",
    onClick: () => {
      const open = panel.style.display === "none";
      panel.style.display = open ? "block" : "none";
      button.textContent = open ? "Hide" : "Details";
    }
  });
  return button;
}
function unpickedText(action) {
  const tags = [...new Set((action.itemsUnpicked || []).map((u) => u.tag))];
  if (!tags.length)
    return null;
  const said = tags.map((t) => `"${t}"`).join(" and ");
  return `No item is picked for ${said} in DiceCloud, so it isn't counted here and DiceCloud won't use it. Open ${action.name} in DiceCloud and pick one under Items consumed.`;
}
var sameName = (name) => name.trim().toLowerCase();
var playable = (ir) => ir.actions.filter((a) => a.kind !== "spell" && a.active);
var isEvent = (a) => a.actionType === "event";
function actionEl(action, opts, features = []) {
  const meta = [];
  if (action.kind === "spell" && action.spell) {
    const s = action.spell;
    meta.push(h("span", { class: "cc-action-tag", text: s.level === 0 ? "Cantrip" : `L${s.level}` }));
    if (s.school)
      meta.push(h("span", { class: "cc-action-meta", text: s.school }));
    if (s.range)
      meta.push(h("span", { class: "cc-action-meta", text: s.range }));
    if (s.concentration)
      meta.push(h("span", { class: "cc-action-flag", title: "Concentration", text: "C" }));
    if (s.ritual)
      meta.push(h("span", { class: "cc-action-flag", title: "Ritual", text: "R" }));
  }
  const usesEl = action.uses ? h("span", { class: "cc-action-uses" }, poolPill(action.uses.current, action.uses.max), resetBadge(action.uses.reset)) : null;
  const unpicked = unpickedText(action);
  if (unpicked)
    meta.push(h("span", { class: "cc-action-hint", title: unpicked, text: action.kind === "spell" ? "Pick item" : "Pick ammo" }));
  const desc = (action.description || "").trim();
  const rows = detailRows(action);
  const detailEls = [
    h("div", { class: "cc-detail-grid" }, ...rows.map(([k, v]) => h("div", { class: "cc-detail-row" }, h("span", { class: "cc-detail-key", text: k }), h("span", { class: "cc-detail-val", text: v }))))
  ];
  if (unpicked)
    detailEls.push(h("div", { class: "cc-detail-hint", text: unpicked }));
  if (desc)
    detailEls.push(h("div", { class: "cc-detail-desc", text: desc }));
  const said = [desc];
  for (const feature of features) {
    const text = (feature.description || "").trim();
    const news = text && !said.some((t) => t.includes(text));
    if (news)
      said.push(text);
    const edit = editButton("feature", feature.id, feature.name, opts);
    if (edit)
      edit.textContent = "Edit feature";
    if (news || edit)
      detailEls.push(h("div", { class: "cc-detail-desc" }, news ? h("div", { text }) : null, edit));
  }
  const descPanel = h("div", { class: "cc-action-desc", style: "display:none;" }, ...detailEls);
  const detailsBtn = detailsButton(descPanel);
  const choices = actionChoices(action, opts);
  let doBtn = null;
  if (opts.onAct) {
    const label = action.kind === "spell" ? "Cast" : action.attack || action.damage.length ? "Roll" : "Use";
    doBtn = h("button", { class: `cc-btn cc-btn-do`, text: label, onClick: () => opts.onAct(action) });
  } else if (choices.length === 1) {
    const c = choices[0];
    doBtn = h("button", { class: `cc-btn cc-btn-${c.kind}`, text: c.label, onClick: c.run });
  } else if (choices.length > 1) {
    const label = action.kind === "spell" ? "Cast" : action.attack || action.damage.length ? "Roll" : "Use";
    doBtn = h("button", { class: "cc-btn cc-btn-do", text: label, onClick: () => openActionModal(action, choices) });
  }
  const row = h("div", { class: "cc-action-row" }, h("span", { class: "cc-action-name", text: action.name }), ...meta, usesEl, h("div", { class: "cc-action-controls" }, doBtn, detailsBtn, editButton(action.kind === "spell" ? "spell" : "action", action.id, action.name, opts)));
  return h("div", {
    class: `cc-action cc-action-${action.kind}` + (action.active ? "" : " cc-inactive"),
    dataset: { name: action.name.toLowerCase(), timing: action.actionType || "", id: action.id }
  }, row, descPanel);
}
function filterControls(body, placeholder, groups = []) {
  const search = h("input", { class: "cc-search", type: "text", placeholder });
  const active = {};
  const rows = () => Array.from(body.querySelectorAll(".cc-action, .cc-item"));
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    for (const row of rows()) {
      const nameHit = !q || (row.dataset.name || "").includes(q);
      const chipHit = groups.every((g) => !active[g.key] || row.dataset[g.key] === active[g.key]);
      row.style.display = nameHit && chipHit ? "" : "none";
    }
    for (const grp of Array.from(body.querySelectorAll(".cc-spell-group"))) {
      const any = Array.from(grp.querySelectorAll(".cc-action")).some((r) => r.style.display !== "none");
      grp.style.display = any ? "" : "none";
    }
  };
  search.addEventListener("input", apply);
  const chipRows = groups.map((g) => {
    const chipEls = [];
    const allChip = h("button", { class: "cc-chip cc-chip-active", text: "All" });
    const setActive = (el, val) => {
      active[g.key] = val;
      for (const c of chipEls)
        c.classList.toggle("cc-chip-active", c === el);
      apply();
    };
    allChip.addEventListener("click", () => setActive(allChip, ""));
    chipEls.push(allChip);
    for (const c of g.chips) {
      const el = h("button", { class: "cc-chip", text: c.label });
      el.addEventListener("click", () => setActive(el, c.val));
      chipEls.push(el);
    }
    return h("div", { class: "cc-chip-row" }, ...chipEls);
  });
  return h("div", { class: "cc-controls" }, search, ...chipRows);
}
function editButton(kind, id, name, opts) {
  if (!opts.onEdit)
    return null;
  return h("button", { class: "cc-btn cc-btn-edit", text: "Edit", title: `Edit ${name}`, "aria-label": `Edit ${name}`, onClick: (e) => {
    e.stopPropagation();
    opts.onEdit(kind, id);
  } });
}
function addButton(kind, opts) {
  if (!opts.onAdd)
    return null;
  return h("button", { class: "cc-btn cc-btn-add", text: `+ Add ${kind}`, onClick: () => opts.onAdd(kind) });
}
var withFeatures = (ir, a, opts) => actionEl(a, opts, (ir.features || []).filter((f) => f.active && sameName(f.name) === sameName(a.name)));
function checkEl(check, opts) {
  const mode = modeOf(check.from);
  const panel = h("div", { class: "cc-action-desc", style: "display:none;" }, h("div", { class: "cc-detail-desc", text: check.description }));
  return h("div", { class: "cc-action cc-action-check", dataset: { name: check.name.toLowerCase(), id: check.id } }, h("div", { class: "cc-action-row" }, h("span", { class: "cc-action-name", text: check.name }), ...modeMarks(mode), h("div", { class: "cc-action-controls" }, opts.onRoll ? h("button", {
    class: "cc-btn cc-btn-do",
    text: `${check.skill} ${signed2(check.bonus)}`,
    title: rollTitle(`Roll ${check.skill}`, mode),
    onClick: () => opts.onRoll(`${check.name} (${check.skill})`, check.bonus, mode)
  }) : null, detailsButton(panel))), panel);
}
function quickSection(ir, opts) {
  const { actions, checks, own } = quickActions(ir);
  const names = [...actions, ...checks].map((a) => a.name);
  if (names.length === 0)
    return null;
  const key = `${ir.id}:quick`;
  const plain = { ...opts, onEdit: void 0 };
  const body = h("div", { class: "cc-action-list cc-quick-list" }, ...actions.map((a) => own.has(a.id) ? actionEl(a, plain) : withFeatures(ir, a, opts)), ...checks.map((c) => checkEl(c, opts)));
  return bigFold(key, "Quick Actions", names, body);
}
function bigFold(key, label, names, body) {
  const state2 = h("span", { class: "cc-quick-state" });
  const show = () => {
    const open = opened.has(key);
    body.style.display = open ? "" : "none";
    state2.textContent = open ? "Hide" : "Show";
    button.setAttribute("aria-expanded", String(open));
  };
  const button = h("button", {
    class: "cc-quick-toggle",
    onClick: () => {
      if (!opened.delete(key))
        opened.add(key);
      show();
    }
  }, h("span", { class: "cc-quick-text" }, h("span", { class: "cc-quick-label", text: label }), h("span", { class: "cc-quick-hint", text: names.join(", ") })), state2);
  show();
  return h("div", { class: "cc-quick" }, button, body);
}
function spellsSection(ir, opts) {
  if (!opts.onPrepare || !ir.actions.some(isPreparable))
    return castSection(ir, opts);
  const key = `${ir.id}:prepare`;
  const box = h("div", { class: "cc-spells" });
  const show = () => box.replaceChildren(opened.has(key) ? prepareMode(ir, opts, () => {
    opened.delete(key);
    show();
    box.scrollIntoView?.({ block: "nearest" });
  }) : castSection(ir, opts, () => {
    opened.add(key);
    show();
  }));
  show();
  return box;
}
function castSection(ir, opts, prepare) {
  const spells = ir.actions.filter((a) => a.kind === "spell" && a.active);
  if (spells.length === 0) {
    const toPrepare = preparing(ir, prepare);
    return opts.onAdd || toPrepare ? h("div", {}, sectionHeader("Spells"), toPrepare, addButton("spell", opts)) : null;
  }
  const byLevel = /* @__PURE__ */ new Map();
  for (const s of spells) {
    const lvl = s.spell?.level ?? 0;
    if (!byLevel.has(lvl))
      byLevel.set(lvl, []);
    byLevel.get(lvl).push(s);
  }
  const groups = [];
  for (const lvl of [...byLevel.keys()].sort((a, b) => a - b)) {
    const label = lvl === 0 ? "Cantrips" : `Level ${lvl}`;
    const inLevel = byLevel.get(lvl).slice().sort((a, b) => a.name.localeCompare(b.name));
    groups.push(h("div", { class: "cc-spell-group" }, h("div", { class: "cc-spell-group-label", text: label }), h("div", { class: "cc-action-list" }, ...inLevel.map((s) => actionEl(s, opts)))));
  }
  const wrap = h("div", { class: "cc-spell-groups" }, ...groups);
  const controls = filterControls(wrap, "Search spells...");
  return h("div", {}, sectionHeader("Spells"), preparing(ir, prepare), controls, wrap, addButton("spell", opts));
}
function conditionsSection(ir) {
  const active = (ir.conditions || []).filter((c) => c.active && c.kind === "buff");
  if (active.length === 0)
    return null;
  const list = h("div", { class: "cc-condition-list" });
  for (const c of active) {
    list.appendChild(h("div", { class: "cc-condition", title: c.description || void 0 }, h("span", { class: "cc-condition-dot cc-on" }), h("span", { class: "cc-condition-name", text: c.name })));
  }
  return h("div", {}, sectionHeader("Active Effects"), list);
}
var opened = /* @__PURE__ */ new Set();
function fold(key, label, body) {
  const box = h("div", { class: "cc-fold" });
  const show = () => box.replaceChildren(h("button", {
    class: "cc-btn cc-btn-fold",
    text: opened.has(key) ? `Hide ${label}` : `Show ${label}`,
    "aria-expanded": String(opened.has(key)),
    onClick: () => {
      if (!opened.delete(key))
        opened.add(key);
      show();
    }
  }), ...opened.has(key) ? [body()] : []);
  show();
  return box;
}
var switchRow = (name, on, title, extra, change) => {
  const box = h("input", { type: "checkbox", disabled: change ? void 0 : true });
  box.checked = on;
  box.addEventListener("change", () => change?.(box.checked));
  return h("label", { class: "cc-switch", title: title || void 0 }, box, h("span", { class: "cc-switch-name", text: name }), extra);
};
function switchesSection(ir, opts) {
  const list = (ir.conditions || []).filter((c) => c.isSwitch);
  if (!list.length || !opts.onSwitch)
    return null;
  return h("div", {}, sectionHeader("Switches"), h("div", { class: "cc-switch-list" }, ...list.map((c) => switchRow(c.name, c.active, (c.description || "").trim(), null, (on) => opts.onSwitch(c, on)))));
}
function listsToPrepare(ir) {
  const lists = ir.spellLists || [];
  const known = new Set(lists.map((l) => l.id));
  const spells = ir.actions.filter((a) => a.kind === "spell" && a.spell?.prepared !== void 0).sort((a, b) => a.spell.level - b.spell.level || a.name.localeCompare(b.name));
  return [...lists, { id: "", name: "", maxPrepared: void 0 }].map((list) => ({ id: list.id, name: list.name || "Other spells", max: list.maxPrepared, own: spells.filter((s) => list.id ? s.spell.list === list.id : !known.has(s.spell.list || "")) })).filter(({ own }) => own.some(isPreparable));
}
var countable = (own) => own.filter((s) => isPreparable(s) && s.spell.level > 0);
var countText = (name, n, max) => `${name}: ${max != null ? `${n} of ${max} prepared` : `${n} prepared`}`;
function preparing(ir, prepare) {
  const lists = listsToPrepare(ir);
  if (!lists.length || !prepare && !lists.some(({ own }) => own.some((s) => s.spell.prepared === false)))
    return null;
  return h("div", { class: "cc-prepares" }, ...lists.map(({ id, name, max, own }) => {
    const n = countable(own).filter((s) => s.spell.prepared).length;
    const waiting = own.filter((s) => s.spell.prepared === false);
    return h(
      "div",
      { class: "cc-prepare" },
      h("div", { class: `cc-prepare-count${max != null && n > max ? " cc-over" : ""}`, text: countText(name, n, max) }),
      // Someone else's sheet: only to look at.
      prepare || !waiting.length ? null : fold(`${ir.id}:${id}`, `${waiting.length} unprepared`, () => h("div", { class: "cc-switch-list" }, ...waiting.map((s) => switchRow(s.name, false, (s.description || "").trim().slice(0, 600), levelTag(s)))))
    );
  }), prepare ? h("button", { class: "cc-prepare-start", text: "Prepare spells", onClick: prepare }) : null);
}
var levelTag = (s) => h("span", { class: "cc-action-tag", text: s.spell.level === 0 ? "Cantrip" : `L${s.spell.level}` });
var looking = /* @__PURE__ */ new Map();
var ticked = "";
function prepareMode(ir, opts, done) {
  const filters = [];
  const search = h("input", { class: "cc-search", type: "text", placeholder: "Search all spells...", "aria-label": "Search all spells" });
  search.value = looking.get(ir.id) || "";
  const doneButton = () => h("button", { class: "cc-prepare-done", text: "Done", onClick: () => {
    looking.delete(ir.id);
    done();
  } });
  const lists = listsToPrepare(ir).map(({ name, max, own }) => {
    const chosen = new Map(own.map((s) => [s.id, !!s.spell.prepared]));
    const boxes = /* @__PURE__ */ new Map();
    const count = h("div", { class: "cc-prepare-count", role: "status" });
    const warning = h("div", { class: "cc-prepare-warning", role: "status" });
    const all = h("button", { class: "cc-btn" });
    const none = h("button", { class: "cc-btn" });
    const shown = () => countable(own).filter((s) => boxes.get(s.id).closest(".cc-switch").style.display !== "none");
    const say = () => {
      const n = countable(own).filter((s) => chosen.get(s.id)).length;
      const over = max != null ? n - max : 0;
      count.textContent = countText(name, n, max);
      count.classList.toggle("cc-over", over > 0);
      warning.textContent = over > 0 ? `That is ${over} more than you can normally prepare. You can keep ${over === 1 ? "it" : "them"}, but check with your GM.` : "";
      warning.style.display = over > 0 ? "" : "none";
      const listed = shown();
      const here = search.value.trim() ? "shown" : "all";
      all.textContent = `Check ${here}`;
      none.textContent = `Uncheck ${here}`;
      all.disabled = !listed.some((s) => !chosen.get(s.id));
      none.disabled = !listed.some((s) => chosen.get(s.id));
    };
    const set = (spells, on) => {
      const changed = spells.filter((s) => chosen.get(s.id) !== on);
      for (const s of changed) {
        chosen.set(s.id, on);
        boxes.get(s.id).checked = on;
      }
      say();
      if (changed.length)
        opts.onPrepare(changed, on);
    };
    all.addEventListener("click", () => set(shown(), true));
    none.addEventListener("click", () => set(shown(), false));
    const levels = [...new Set(own.map((s) => s.spell.level))].map((level) => {
      const rows = own.filter((s) => s.spell.level === level).map((s) => {
        const always = !isPreparable(s);
        const row = switchRow(s.name, chosen.get(s.id), (s.description || "").trim().slice(0, 600), always ? h("span", { class: "cc-action-tag", text: "Always" }) : null, always ? void 0 : (on) => {
          ticked = s.id;
          set([s], on);
        });
        row.dataset.name = s.name.toLowerCase();
        const input = row.querySelector("input");
        boxes.set(s.id, input);
        if (ticked === s.id) {
          ticked = "";
          queueMicrotask(() => {
            if (input.isConnected && (!document.activeElement || document.activeElement === document.body))
              input.focus({ preventScroll: true });
          });
        }
        return row;
      });
      const group = h("div", { class: "cc-spell-group" }, h("div", { class: "cc-spell-group-label", text: level === 0 ? "Cantrips (don't count)" : `Level ${level}` }), h("div", { class: "cc-switch-list" }, ...rows));
      filters.push(() => {
        const q = search.value.trim().toLowerCase();
        for (const row of rows)
          row.style.display = row.dataset.name.includes(q) ? "" : "none";
        group.style.display = rows.some((row) => row.style.display !== "none") ? "" : "none";
      });
      return group;
    });
    filters.push(say);
    return h("div", { class: "cc-prepare" }, h("div", { class: "cc-prepare-head" }, count, h("div", { class: "cc-form-buttons" }, all, none)), warning, ...levels);
  });
  const filter = () => {
    for (const f of filters)
      f();
  };
  search.addEventListener("input", () => {
    looking.set(ir.id, search.value);
    filter();
  });
  filter();
  return h("div", { class: "cc-preparing" }, h("div", { class: "section-header", text: "Spells" }), h("div", { class: "cc-preparing-top" }, h("div", { class: "cc-preparing-title", text: "Prepare spells" }), doneButton()), h("div", { class: "cc-preparing-hint", text: "All of your spells. Check the ones you want ready to cast." }), search, ...lists, opts.prepareSetting?.() ?? null, doneButton());
}
function offerPrepare(ir, root) {
  if (!canPrepare(ir))
    return;
  const close = () => {
    overlay2.remove();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (event) => {
    if (event.key !== "Escape")
      return;
    event.stopPropagation();
    close();
  };
  const go = () => {
    close();
    const start = root()?.querySelector(".cc-prepare-start");
    start?.click();
    root()?.querySelector(".cc-preparing")?.scrollIntoView({ block: "start" });
  };
  const yes = h("button", { class: "cc-modal-choice cc-modal-use", text: "Prepare spells", onClick: go });
  const overlay2 = h("div", { class: "cc-modal-overlay", onClick: (e) => {
    if (e.target === overlay2)
      close();
  } }, h("div", { class: "cc-modal cc-offer-prepare", role: "dialog", "aria-modal": "true", "aria-label": "Prepare spells?" }, h("div", { class: "cc-modal-title", text: "Prepare spells?" }), h("div", { class: "cc-modal-sub", text: "After a long rest you can change which spells you have prepared." }), h("div", { class: "cc-modal-choices" }, yes), h("button", { class: "cc-modal-cancel", text: "Not now", onClick: close })));
  document.addEventListener("keydown", onKey, true);
  document.body.appendChild(overlay2);
  yes.focus({ preventScroll: true });
}
function notesSection(ir) {
  const notes = ir.notes || [];
  if (!notes.length)
    return null;
  const list = h("div", { class: "cc-action-list" }, ...notes.map((n) => {
    const text = h("div", { class: "cc-action-desc", style: "display:none;", text: n.text });
    return h("div", { class: "cc-action cc-action-note", dataset: { name: n.name.toLowerCase() } }, h("div", { class: "cc-action-row", style: "cursor: pointer;", onClick: () => {
      text.style.display = text.style.display === "none" ? "block" : "none";
    } }, h("span", { class: "cc-action-name", text: n.name })), text);
  }));
  return h("div", {}, sectionHeader("DiceCloud Notes"), list);
}
function featuresSection(ir, opts) {
  const acts = playable(ir);
  const quick = new Set(quickActions(ir).actions.map((a) => a.id));
  const named = new Set(acts.map((a) => sameName(a.name)));
  const toUse = acts.filter((a) => !quick.has(a.id) && !isEvent(a));
  const events = acts.filter((a) => !quick.has(a.id) && isEvent(a));
  const toRead = (ir.features || []).filter((f) => f.active && !named.has(sameName(f.name)));
  const adding = opts.onAdd ? h("div", { class: "cc-form-buttons" }, addButton("feature", opts), addButton("action", opts)) : null;
  const eventFold = events.length ? bigFold(`${ir.id}:events`, "Events", events.map((a) => a.name), h("div", { class: "cc-action-list cc-quick-list" }, ...events.map((a) => withFeatures(ir, a, opts)))) : null;
  if (toUse.length + toRead.length === 0)
    return (adding || eventFold) && h("div", {}, sectionHeader("Features"), eventFold, adding);
  const list = h("div", { class: "cc-action-list" }, ...toUse.map((a) => withFeatures(ir, a, opts)), ...toRead.map((f) => {
    const desc = h("div", { class: "cc-action-desc", style: "display:none;" }, h("div", { class: "cc-detail-desc", text: (f.description || "").trim() || "No description." }));
    return h("div", { class: "cc-action cc-action-feature", dataset: { name: f.name.toLowerCase(), id: f.id } }, h("div", { class: "cc-action-row" }, h("span", { class: "cc-action-name", text: f.name }), h("div", { class: "cc-action-controls" }, detailsButton(desc), editButton("feature", f.id, f.name, opts))), desc);
  }));
  const timings = [["Action", "action"], ["Bonus", "bonus"], ["Reaction", "reaction"], ["Free", "free"]].map(([label, val]) => ({ label, val })).filter(({ val }) => toUse.some((a) => a.actionType === val));
  return h("div", {}, sectionHeader("Features"), filterControls(list, "Search features...", timings.length ? [{ key: "timing", chips: timings }] : []), list, eventFold, adding);
}
function proficienciesSection(ir) {
  const named = (type) => [...new Set(ir.skills.filter((s) => s.skillType === type && s.active && s.proficiency > 0 && s.name).map((s) => s.name))];
  const d = ir.defenses;
  const rows = [
    ["Languages", named("language")],
    ["Tools", named("tool")],
    ["Armor", named("armor")],
    ["Weapons", named("weapon")],
    ["Resistant to", d?.resistances || []],
    ["Immune to", d?.immunities || []],
    ["Vulnerable to", d?.vulnerabilities || []]
  ];
  const shown = rows.filter(([, items]) => items.length > 0);
  if (shown.length === 0)
    return null;
  return h("div", {}, sectionHeader("Proficiencies & Defenses"), h("div", { class: "cc-detail-grid" }, ...shown.map(([k, items]) => h("div", { class: "cc-detail-row" }, h("span", { class: "cc-detail-key", text: k }), h("span", { class: "cc-detail-val", text: items.join(", ") })))));
}
function updateLiveValues(root, ir) {
  const attrs = new Map(ir.attributes.map((a) => [a.id, a]));
  for (const row of Array.from(root.querySelectorAll(".cc-resource[data-attr-id]"))) {
    const a = attrs.get(row.dataset.attrId || "");
    if (!a)
      continue;
    const current = row.querySelector(".cc-pool-current");
    const max = row.querySelector(".cc-pool-max");
    if (current)
      current.textContent = String(a.total - a.damage);
    if (max)
      max.textContent = String(a.total);
  }
  const actions = new Map(ir.actions.map((a) => [a.id, a]));
  for (const row of Array.from(root.querySelectorAll(".cc-action[data-id]"))) {
    const uses = actions.get(row.dataset.id || "")?.uses;
    const current = row.querySelector(".cc-action-uses .cc-pool-current");
    if (uses && current)
      current.textContent = String(uses.current);
  }
}
function inventorySection(ir) {
  if (ir.inventory.length === 0)
    return null;
  const list = h("div", { class: "cc-item-list" });
  for (const item of ir.inventory) {
    const rows = [];
    if (item.weight)
      rows.push(["Weight", `${item.weight} lb`]);
    if (item.value)
      rows.push(["Value", `${item.value} gp`]);
    const text = (item.description || "").trim();
    const details = rows.length || text ? h("div", { class: "cc-action-desc", style: "display:none;" }, rows.length ? h("div", { class: "cc-detail-grid" }, ...rows.map(([k, v]) => h("div", { class: "cc-detail-row" }, h("span", { class: "cc-detail-key", text: k }), h("span", { class: "cc-detail-val", text: v })))) : null, text ? h("div", { class: "cc-detail-desc", text }) : null) : null;
    list.appendChild(h("div", {
      class: "cc-item cc-item-edit" + (item.equipped ? " cc-equipped" : ""),
      dataset: { name: item.name.toLowerCase(), equip: item.equipped ? "equipped" : "" }
    }, h("div", {
      class: "cc-item-row",
      style: details ? "cursor: pointer;" : void 0,
      title: details ? "Show details" : void 0,
      onClick: () => {
        if (details)
          details.style.display = details.style.display === "none" ? "block" : "none";
      }
    }, item.equipped ? h("span", { class: "cc-equipped-dot", title: "Equipped" }) : null, h("span", { class: "cc-item-name", text: item.name }), item.attuned ? h("span", { class: "cc-action-tag", text: "Attuned" }) : null, item.quantity !== 1 ? h("span", { class: "cc-item-qty", text: `x${item.quantity}` }) : null), details));
  }
  const controls = filterControls(list, "Search inventory...", [
    { key: "equip", chips: [{ label: "Equipped", val: "equipped" }] }
  ]);
  return h("div", {}, sectionHeader("Inventory"), controls, list);
}
function renderCharacterSheet(ir, opts = {}) {
  const classLine = (ir.classes || []).map((c) => c.level ? `${c.name} ${c.level}` : c.name).join(" / ");
  const header = h("div", { class: "cc-header" }, ir.portrait ? h("img", { class: "cc-portrait", src: ir.portrait, alt: ir.name }) : null, h("div", { class: "cc-title" }, h("div", { class: "cc-name", text: ir.name || "Unnamed" }), classLine ? h("div", { class: "cc-classes", text: classLine }) : null, h("span", { class: "cc-system", text: ir.systemHint })));
  const show = { header: true, combat: true, conditions: true, inventory: true, proficiencies: true, ...opts.sections };
  return h("div", { class: "cc-sheet", dataset: { system: ir.systemHint } }, show.header ? header : null, show.combat ? combatStats(ir) : null, quickSection(ir, opts), abilityGrid(ir, opts), skillsSection(ir, opts), show.conditions ? conditionsSection(ir) : null, switchesSection(ir, opts), resourcesSection(ir, opts), attributesSection(ir), featuresSection(ir, opts), spellsSection(ir, opts), show.proficiencies ? proficienciesSection(ir) : null, show.inventory ? inventorySection(ir) : null, notesSection(ir));
}

// owlbear-extension/live-state.js
(function(root) {
  "use strict";
  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const SLOT_KEYS = [...LEVELS.map((n) => `level${n}SpellSlots`), "pactMagicSlots"];
  const keyFor = (userId, characterId) => `owlcloud_state_${userId}_${characterId}`;
  const idOf = (character) => character && (character.dicecloud_character_id || character.id);
  function normalizeUses(character) {
    for (const item of [...character.actions || [], ...character.features || []]) {
      if (!item || item.uses == null || item.uses === 0) continue;
      const uses = typeof item.uses === "object" ? item.uses : { value: item.uses };
      const max = Number(uses.max ?? uses.value);
      if (!Number.isFinite(max) || max <= 0) continue;
      const left = uses.current ?? (uses.max !== void 0 ? uses.value : max - (Number(item.usesUsed) || 0));
      item.uses = { ...uses, value: Math.max(0, Math.min(max, Number(left) || 0)), max };
    }
    return character;
  }
  function normalizeSlots(character) {
    const slots = character.spellSlots;
    for (const n of slots ? LEVELS : []) {
      const nested = slots[`level${n}`];
      if (!nested || typeof nested !== "object" || slots[`level${n}SpellSlotsMax`] !== void 0) continue;
      const max = Math.max(0, Number(nested.max) || 0);
      slots[`level${n}SpellSlotsMax`] = max;
      slots[`level${n}SpellSlots`] = Math.max(0, Math.min(max, Number(nested.current ?? max) || 0));
    }
    return character;
  }
  function capture(character) {
    const slots = {};
    for (const key of SLOT_KEYS) {
      if (character.spellSlots?.[key] !== void 0) slots[key] = character.spellSlots[key];
    }
    const byName = (items, read) => {
      const out = [];
      for (const item of items || []) {
        const value = read(item);
        if (value !== void 0 && !out.some(([name]) => name === item.name)) out.push([item.name, value]);
      }
      return out;
    };
    return {
      hp: character.hitPoints?.current,
      tempHP: character.temporaryHP || 0,
      hitDice: character.hitDice?.current,
      slots,
      resources: byName(character.resources, (r) => r.current),
      actions: byName(character.actions, (a) => a.uses?.value),
      features: byName(character.features, (f) => f.uses?.value)
    };
  }
  function fingerprint(character) {
    const maxSlots = SLOT_KEYS.map((key) => character.spellSlots?.[`${key}Max`] || 0);
    return JSON.stringify([
      character.level,
      character.hitPoints?.max,
      character.hitDice?.max,
      maxSlots,
      (character.resources || []).map((r) => r.max),
      capture(character)
    ]);
  }
  function setChoices(character, choices) {
    Object.defineProperty(character, "sheetChoices", { value: choices.filter((c) => Array.isArray(c) && c.length === 3), enumerable: false, configurable: true, writable: true });
  }
  function setSync2(character, { chosen = character.sheetChosen, sync = character.sheetSync, synced = character.sheetSynced, savedAt: savedAt2 = character.liveSavedAt }) {
    for (const [name, value] of [["sheetChosen", chosen || []], ["sheetSync", sync || null], ["sheetSynced", synced || 0], ["liveSavedAt", savedAt2 || 0]]) {
      Object.defineProperty(character, name, { value, enumerable: false, configurable: true, writable: true });
    }
  }
  function diceCloudKey(raw, level) {
    if (!Array.isArray(raw?.properties)) return null;
    const text = JSON.stringify(raw.properties.filter((p) => !p.removed).map((p) => {
      if (p.type === "class" || p.type === "classLevel") return [p._id, p.level];
      if (p.type === "attribute" && ["healthBar", "hitDice", "spellSlot", "resource"].includes(p.attributeType)) return [p._id, p.total, p.value, p.damage];
      return p.uses ? [p._id, p.uses.value ?? p.uses, p.usesUsed] : null;
    }).filter(Boolean));
    let hash = 5381;
    for (let i = 0; i < text.length; i += 1) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
    return `${level}.${text.length}.${hash.toString(36)}`;
  }
  const clamp = (value, max) => Math.max(0, Number.isFinite(max) ? Math.min(max, value) : value);
  function apply(character, state2) {
    if (character.hitPoints && Number.isFinite(state2.hp)) {
      character.hitPoints.current = clamp(state2.hp, character.hitPoints.max);
    }
    if (Number.isFinite(state2.tempHP)) character.temporaryHP = state2.tempHP;
    if (state2.deathSaves) character.deathSaves = { ...state2.deathSaves };
    if (/^d(6|8|10|12)$/.test(state2.inspiration || "")) character.inspirationDie = state2.inspiration;
    if (state2.pools) character.sheetPools = { ...state2.pools };
    if (Array.isArray(state2.choices)) setChoices(character, state2.choices);
    if (Array.isArray(state2.chosen)) setSync2(character, { chosen: state2.chosen });
    if (character.hitDice && Number.isFinite(state2.hitDice)) {
      character.hitDice.current = clamp(state2.hitDice, character.hitDice.max);
    }
    for (const key of SLOT_KEYS) {
      if (Number.isFinite(state2.slots?.[key]) && character.spellSlots) {
        const max = character.spellSlots[`${key}Max`];
        character.spellSlots[key] = clamp(state2.slots[key], state2.slots[key] > max + 10 ? max : void 0);
      }
    }
    const restore2 = (items, saved, write) => {
      for (const [name, value] of saved || []) {
        const item = (items || []).find((i) => i.name === name);
        if (item && Number.isFinite(value)) write(item, value);
      }
    };
    restore2(character.resources, state2.resources, (r, v) => {
      r.current = clamp(v, r.max);
    });
    for (const list of ["actions", "features"]) {
      restore2(character[list], state2[list], (i, v) => {
        if (i.uses) i.uses.value = clamp(v, i.uses.max);
      });
    }
  }
  const savedAt = (record) => Number(record?.savedAt) || 0;
  function restore(storage, userId, character, { fresh = false, cloud = null } = {}) {
    const id = idOf(character);
    if (!id || !userId) return character;
    normalizeUses(character);
    const earlierBase = fingerprint(character);
    normalizeSlots(character);
    Object.defineProperty(character, "liveStateBase", {
      value: fingerprint(character),
      enumerable: false,
      configurable: true
    });
    const dc = diceCloudKey(character.sheetSource?.raw, character.level);
    Object.defineProperty(character, "liveStateKey", { value: dc, enumerable: false, configurable: true });
    const key = keyFor(userId, id);
    const fits = (record) => !!record && (record.base === character.liveStateBase || record.base === earlierBase || !!dc && record.dc === dc);
    try {
      let saved = JSON.parse(storage.getItem(key) || "null");
      const settings = [saved?.state?.sync, cloud?.state?.sync].filter(Array.isArray).sort((a, b) => b[1] - a[1]);
      const synced = Math.max(...[saved, cloud].map((r) => Number(r?.state?.synced) || 0));
      setSync2(character, { chosen: [], sync: settings[0], synced, savedAt: 0 });
      if (fresh) {
        storage.removeItem(key);
        return character;
      }
      if (saved && !fits(saved)) {
        storage.removeItem(key);
        saved = null;
      }
      if (fits(cloud) && cloud.state && savedAt(cloud) > savedAt(saved)) {
        saved = cloud;
        storage.setItem(key, JSON.stringify(cloud));
      }
      if (saved) {
        apply(character, saved.state);
        setSync2(character, { savedAt: savedAt(saved) });
      }
    } catch (error) {
      console.warn("Could not restore this character's HP and resources:", error);
    }
    return character;
  }
  function save(storage, userId, character, now = Date.now()) {
    const id = idOf(character);
    if (!id || !userId || !character.liveStateBase) return null;
    const state2 = capture(character);
    if (character.deathSaves) state2.deathSaves = character.deathSaves;
    if (character.inspirationDie) state2.inspiration = character.inspirationDie;
    if (character.sheetPools) state2.pools = character.sheetPools;
    if (character.sheetChoices?.length) state2.choices = character.sheetChoices;
    if (character.sheetChosen?.length) state2.chosen = character.sheetChosen;
    if (character.sheetSync) state2.sync = character.sheetSync;
    if (character.sheetSynced) state2.synced = character.sheetSynced;
    const record = { base: character.liveStateBase, state: state2, savedAt: now };
    if (character.liveStateKey) record.dc = character.liveStateKey;
    setSync2(character, { savedAt: now });
    try {
      storage.setItem(keyFor(userId, id), JSON.stringify(record));
    } catch (error) {
      console.warn("Could not save this character's HP and resources:", error);
    }
    return record;
  }
  function forget(storage, userId, character) {
    const id = idOf(character);
    if (id && userId) storage.removeItem(keyFor(userId, id));
  }
  const SHORT2 = /^short[ _]?rest$|^shortOrLongRest$/i;
  const LONG2 = /^long[ _]?rest$|^(dawn|dusk|midnight|sunrise|sunset)/i;
  const SHORT_BY_NAME2 = /\bki\b|channel divinity|action surge|second wind|superiority|wild shape|\bfocus point/i;
  const LONG_BY_NAME2 = /sorcery|\brages?\b|bardic inspiration|lay on hands|\bluck(y)?\b|arcane recovery|hit dice/i;
  function comesBack2(kind, item) {
    const name = item.name || "";
    if (item.reset) return SHORT2.test(item.reset) || kind === "long" && LONG2.test(item.reset);
    return SHORT_BY_NAME2.test(name) || kind === "long" && (item.reset === void 0 || LONG_BY_NAME2.test(name));
  }
  function changeHP(character, amount) {
    if (!character.hitPoints) character.hitPoints = { current: 0, max: 0 };
    const hp = character.hitPoints;
    const absorbed = amount < 0 ? Math.min(character.temporaryHP || 0, -amount) : 0;
    if (absorbed) character.temporaryHP -= absorbed;
    hp.current = clamp((hp.current || 0) + amount + absorbed, hp.max || 0);
    if (hp.current > 0) delete character.deathSaves;
    return absorbed;
  }
  function deathSave(character, d202) {
    if (d202 === 20) {
      changeHP(character, 1);
      return "Natural 20: regains 1 HP!";
    }
    const saves = { successes: 0, failures: 0, ...character.deathSaves };
    character.deathSaves = saves;
    const kind = d202 >= 10 ? "successes" : "failures";
    saves[kind] = Math.min(3, saves[kind] + (d202 === 1 ? 2 : 1));
    if (saves.successes >= 3) return "Third success: stable";
    if (saves.failures >= 3) return "Third failure: dead";
    const what = d202 === 1 ? "Natural 1: two failures" : d202 >= 10 ? "Success" : "Failure";
    return `${what} (successes ${saves.successes}/3, failures ${saves.failures}/3)`;
  }
  function slotsFor(character, level) {
    const slots = character.spellSlots || {};
    const own = LEVELS.filter((n) => n >= level && slots[`level${n}SpellSlots`] > 0).map((n) => ({ key: `level${n}SpellSlots`, level: n, left: slots[`level${n}SpellSlots`] }));
    const pactLevel = Number(slots.pactMagicSlotLevel) || 1;
    if (slots.pactMagicSlots > 0 && pactLevel >= level) {
      own.splice(own[0]?.level === level ? 1 : 0, 0, { key: "pactMagicSlots", level: pactLevel, left: slots.pactMagicSlots, pact: true });
    }
    return own;
  }
  const slotFor = (character, level) => slotsFor(character, level)[0] || null;
  function rest(character, kind) {
    const long = kind === "long";
    const refilled = [];
    const slots = character.spellSlots || {};
    for (const key of long ? SLOT_KEYS : ["pactMagicSlots"]) {
      const max = slots[`${key}Max`];
      if (long && slots[key] > max) slots[key] = max;
      if (max > 0 && (slots[key] || 0) < max) {
        slots[key] = max;
        if (key === "pactMagicSlots") refilled.push("Pact Magic");
      }
    }
    for (const resource of character.resources || []) {
      if (comesBack2(kind, resource) && (resource.current || 0) < resource.max) {
        resource.current = resource.max;
        refilled.push(resource.name);
      }
    }
    for (const item of [...character.actions || [], ...character.features || []]) {
      if (!item.uses || !(item.uses.value < item.uses.max)) continue;
      if (comesBack2(kind, item)) {
        item.uses.value = item.uses.max;
        refilled.push(item.name);
      }
    }
    character.temporaryHP = long ? 0 : character.temporaryHP || 0;
    if (character.hitPoints?.current > 0) delete character.deathSaves;
    delete character.inspirationDie;
    return [...new Set(refilled)];
  }
  root.OwlLiveState = { setChoices, setSync: setSync2, restore, save, forget, rest, normalizeUses, changeHP, deathSave, slotFor, slotsFor };
})(typeof window !== "undefined" ? window : globalThis);

// owlbear-extension/dialogs.js
(function(root) {
  "use strict";
  let closeOpen = null;
  let closeOver = null;
  function open(title, content, { cancel = "Cancel", onClose = null, over = false } = {}) {
    closeOver?.();
    if (!over) closeOpen?.();
    const { h: h2 } = root.CarmaCloudsCore;
    const before = document.activeElement;
    const close = (value) => {
      if ((over ? closeOver : closeOpen) !== close) return;
      if (over) closeOver = null;
      else closeOpen = null;
      overlay2.remove();
      document.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
      onClose?.(value);
    };
    const onKey = (event) => {
      if (event.key !== "Escape" || !over && closeOver) return;
      event.stopPropagation();
      close();
    };
    const box = h2(
      "div",
      { class: "cc-modal", role: "dialog", "aria-modal": "true", "aria-label": title },
      h2("div", { class: "cc-modal-title", text: title }),
      ...content,
      h2("button", { class: "cc-modal-cancel", text: cancel, onClick: () => close() })
    );
    const overlay2 = h2("div", { class: "cc-modal-overlay", onClick: (event) => {
      if (event.target === overlay2) close();
    } }, box);
    if (over) closeOver = close;
    else closeOpen = close;
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay2);
    (box.querySelector("input") || box.querySelector("button"))?.focus({ preventScroll: true });
    return close;
  }
  const textLines = (text) => root.CarmaCloudsCore.h("div", { class: "cc-modal-sub", style: "white-space: pre-line;", text });
  function confirm(title, text, yes = "Yes") {
    return new Promise((resolve) => {
      const { h: h2 } = root.CarmaCloudsCore;
      const close = open(title, [
        textLines(text),
        h2(
          "div",
          { class: "cc-modal-choices" },
          h2("button", { class: "cc-modal-choice cc-modal-use", text: yes, onClick: () => close(true) })
        )
      ], { onClose: (value) => resolve(value === true) });
    });
  }
  function amount(title, text, choices, { start = "" } = {}) {
    return new Promise((resolve) => {
      const { h: h2 } = root.CarmaCloudsCore;
      const input = h2("input", {
        class: "cc-input cc-modal-number",
        type: "number",
        inputmode: "numeric",
        min: "0",
        step: "1",
        value: start,
        "aria-label": "Amount",
        placeholder: "Amount"
      });
      const pick = (choice) => {
        const n = Math.trunc(Number(input.value));
        if (input.value.trim() === "" || !(n >= 0)) {
          input.focus();
          return;
        }
        close({ choice: choice.id, amount: n });
      };
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") pick(choices[0]);
      });
      const close = open(title, [
        textLines(text),
        input,
        h2("div", { class: "cc-modal-choices" }, ...choices.map((choice) => h2("button", {
          class: `cc-modal-choice cc-modal-${choice.kind || "use"}`,
          text: choice.label,
          onClick: () => pick(choice)
        })))
      ], { onClose: (value) => resolve(value || null) });
      input.select();
    });
  }
  root.OwlDialogs = { open, confirm, amount };
})(typeof window !== "undefined" ? window : globalThis);

// owlbear-extension/dice.js
(function(root) {
  "use strict";
  const FUNCTIONS3 = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    abs: Math.abs,
    min: Math.min,
    max: Math.max
  };
  const MAX_DICE = 100;
  function tokenize2(text) {
    const pattern = /\s*(?:(\d+(?:\.\d+)?)|(?:math\.)?(floor|ceil|round|abs|min|max)(?![a-z])|(kh|kl|d)(?=[\s\d(])|([-+*/(),]))/gy;
    const tokens = [];
    let end = 0;
    let match2;
    while ((match2 = pattern.exec(text)) !== null) {
      if (match2[1] !== void 0) tokens.push({ type: "number", value: Number(match2[1]) });
      else if (match2[2]) tokens.push({ type: "function", value: match2[2] });
      else tokens.push({ type: match2[3] || match2[4] });
      end = pattern.lastIndex;
    }
    return text.slice(end).trim() === "" ? tokens : null;
  }
  function parse(formula) {
    const tokens = tokenize2(String(formula ?? "").toLowerCase());
    if (!tokens || !tokens.length) return null;
    let i = 0;
    const peek = () => tokens[i]?.type;
    const fail = () => {
      throw new Error("not a dice formula");
    };
    const expect = (type) => peek() === type ? tokens[i++] : fail();
    const number = (value) => ({ kind: "number", value });
    const isNumber = (node) => node.kind === "number";
    function sum() {
      let left = product();
      while (peek() === "+" || peek() === "-") {
        const op = tokens[i++].type;
        const right = product();
        left = isNumber(left) && isNumber(right) ? number(op === "+" ? left.value + right.value : left.value - right.value) : { kind: "op", op, left, right };
      }
      return left;
    }
    function product() {
      let left = signed3();
      while (peek() === "*" || peek() === "/") {
        const op = tokens[i++].type;
        const right = signed3();
        left = isNumber(left) && isNumber(right) ? number(op === "*" ? left.value * right.value : left.value / right.value) : { kind: "op", op, left, right };
      }
      return left;
    }
    function signed3() {
      if (peek() === "+") {
        i++;
        return signed3();
      }
      if (peek() !== "-") return dice2();
      i++;
      const value = signed3();
      return isNumber(value) ? number(-value.value) : { kind: "op", op: "-", left: number(0), right: value };
    }
    function dice2() {
      const count = peek() === "d" ? number(1) : primary();
      if (peek() !== "d") return count;
      i++;
      const sides = primary();
      if (!isNumber(count) || !isNumber(sides)) fail();
      const n = Math.floor(count.value);
      const s = Math.floor(sides.value);
      if (!(n >= 0 && n <= MAX_DICE && s >= 1 && s <= 1e3)) fail();
      const node = { kind: "dice", count: n, sides: s };
      if (peek() === "kh" || peek() === "kl") {
        node.keep = tokens[i++].type;
        node.keepCount = expect("number").value;
        if (!(Number.isInteger(node.keepCount) && node.keepCount >= 1 && node.keepCount <= n)) fail();
      }
      return n === 0 ? number(0) : node;
    }
    function primary() {
      const token = tokens[i++] || fail();
      if (token.type === "number") return number(token.value);
      if (token.type === "(") {
        const node = sum();
        expect(")");
        return node;
      }
      if (token.type !== "function") fail();
      expect("(");
      const args = [sum()];
      while (peek() === ",") {
        i++;
        args.push(sum());
      }
      expect(")");
      return args.every(isNumber) ? number(FUNCTIONS3[token.value](...args.map((a) => a.value))) : { kind: "function", name: token.value, args };
    }
    try {
      const node = sum();
      if (i !== tokens.length || isNumber(node) && !Number.isFinite(node.value)) return null;
      return { node, notation: notationOf(node) };
    } catch {
      return null;
    }
  }
  function notationOf(node) {
    const dice2 = [];
    let flat = 0;
    const walk = (n, sign) => {
      if (n.kind === "number") flat += sign * n.value;
      else if (n.kind === "dice") dice2.push({ sign, text: `${n.count}d${n.sides}${n.keep ? n.keep + n.keepCount : ""}` });
      else if (n.kind === "op" && n.op === "+") return walk(n.left, sign) && walk(n.right, sign);
      else if (n.kind === "op" && n.op === "-") return walk(n.left, sign) && walk(n.right, -sign);
      else return false;
      return true;
    };
    if (!walk(node, 1) || !dice2.length || !Number.isInteger(flat)) return null;
    dice2.sort((a, b) => b.sign - a.sign);
    if (dice2[0].sign < 0) return null;
    return dice2.map((d, i) => (i ? d.sign < 0 ? "-" : "+" : "") + d.text).join("") + (flat ? (flat > 0 ? "+" : "") + flat : "");
  }
  function rollHere(parsed2, random = Math.random) {
    const groups = [];
    const value = (node) => {
      if (node.kind === "number") return node.value;
      if (node.kind === "dice") {
        const dice2 = Array.from({ length: node.count }, () => ({ value: Math.floor(random() * node.sides) + 1, kept: true }));
        if (node.keep) {
          const order = dice2.map((d, i) => i).sort((a, b) => (dice2[b].value - dice2[a].value) * (node.keep === "kh" ? 1 : -1));
          for (const i of order.slice(node.keepCount)) dice2[i].kept = false;
        }
        groups.push({ label: `${node.count}d${node.sides}`, sides: node.sides, dice: dice2 });
        return dice2.reduce((total2, d) => total2 + (d.kept ? d.value : 0), 0);
      }
      if (node.kind === "function") return FUNCTIONS3[node.name](...node.args.map(value));
      const left = value(node.left);
      const right = value(node.right);
      return node.op === "+" ? left + right : node.op === "-" ? left - right : node.op === "*" ? left * right : left / right;
    };
    const total = value(parsed2.node);
    return { total: Math.floor(total), groups, source: "here" };
  }
  function fillIn(formula, { abilityMod = 0, slotLevel = 1 } = {}) {
    return String(formula ?? "").replace(/#?spellList\.abilityMod\b/gi, `(${Number(abilityMod) || 0})`).replace(/\bslotLevel\b/gi, String(Number(slotLevel) || 1)).replace(/~criticalHit\b/gi, "0").replace(/\b(floor|ceil|round)(\d+(?:\.\d+)?)/gi, "$1($2)").trim();
  }
  function attackBonus(attackRoll, spellAttackBonus = 0) {
    const text = String(attackRoll ?? "").trim();
    if (!text) return null;
    if (text === "use_spell_attack_bonus") return Number(spellAttackBonus) || 0;
    const parsed2 = parse(text.replace(/\b1?d20(k[hl]1)?\b/i, "0"));
    if (parsed2 && parsed2.node.kind === "number") return Math.floor(parsed2.node.value);
    return Number(text.match(/[+-]\s*\d+/)?.[0].replace(/\s/g, "")) || 0;
  }
  const signedText = (n) => `${n >= 0 ? "+" : ""}${n}`;
  function describe(groups) {
    return (groups || []).map((group) => {
      const dice2 = (group.dice || []).map((d) => d.kept === false ? `(${d.value})` : d.value).join(", ");
      return `${group.isNegative ? "-" : ""}${group.label || group.diceType || "Dice"}: ${dice2}`;
    }).join("\n");
  }
  function keptD20(groups) {
    const group = (groups || []).find((g) => g.sides === 20 || /d20$/i.test(g.diceType || ""));
    const kept2 = (group?.dice || []).filter((d) => d.kept !== false);
    return kept2.length === 1 ? Number(kept2[0].value) : null;
  }
  function createRoller(OBR, source, { timeoutMs = 15e3 } = {}) {
    const waiting = /* @__PURE__ */ new Map();
    let ready = false;
    const newId = (kind) => `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const settle = (id, answer) => {
      const done = waiting.get(id);
      if (!done) return;
      waiting.delete(id);
      done(answer);
    };
    const onResult = (event) => {
      const data = event.data || {};
      const result = data.result || data;
      if (Number.isFinite(Number(result.totalValue))) settle(data.rollId ?? result.rollId, { result });
    };
    OBR.broadcast.onMessage(`${source}/roll-result`, onResult);
    OBR.broadcast.onMessage("dice-plus/roll-result", onResult);
    OBR.broadcast.onMessage(`${source}/roll-error`, (event) => {
      if (!event.data?.warning) settle(event.data?.rollId, { error: event.data?.error || "failed" });
    });
    OBR.broadcast.onMessage("dice-plus/isReady", (event) => {
      if (event.data?.ready === true) ready = true;
    });
    async function askReady() {
      try {
        await OBR.broadcast.sendMessage("dice-plus/isReady", { requestId: newId("ready"), timestamp: Date.now() }, { destination: "ALL" });
      } catch (error) {
        console.warn("Could not ask for Dice+:", error);
      }
    }
    async function withDicePlus(notation) {
      const rollId = newId("roll");
      let timer;
      const answer = new Promise((resolve) => {
        waiting.set(rollId, resolve);
        timer = setTimeout(() => settle(rollId, { error: "no answer" }), timeoutMs);
      });
      try {
        const [playerId, playerName] = await Promise.all([OBR.player.getId(), OBR.player.getName()]);
        await OBR.broadcast.sendMessage("dice-plus/roll-request", {
          rollId,
          playerId,
          playerName,
          rollTarget: "everyone",
          diceNotation: notation,
          showResults: false,
          // the OwlCloud chat shows them
          timestamp: Date.now(),
          source
        }, { destination: "ALL" });
      } catch (error2) {
        settle(rollId, { error: error2 });
      }
      const { result, error } = await answer;
      clearTimeout(timer);
      if (result) return { total: Number(result.totalValue), groups: result.groups || [], source: "dice+" };
      console.warn("Dice+ did not roll this, rolling here instead:", error);
      if (error === "no answer") {
        ready = false;
        askReady();
      }
      return null;
    }
    async function roll(formula) {
      const parsed2 = parse(formula);
      if (!parsed2) return null;
      const result = ready && parsed2.notation && await withDicePlus(parsed2.notation) || rollHere(parsed2);
      return { ...result, notation: parsed2.notation || String(formula).trim() };
    }
    return { roll, askReady, isReady: () => ready };
  }
  root.OwlDice = { parse, rollHere, fillIn, attackBonus, describe, keptD20, signedText, createRoller };
})(typeof window !== "undefined" ? window : globalThis);

// owlbear-extension/sheet-view.js
(function(root) {
  "use strict";
  const VIEW_KEY = "owlcloud-sheet-view";
  const ABILITIES = { STR: "Strength", DEX: "Dexterity", CON: "Constitution", INT: "Intelligence", WIS: "Wisdom", CHA: "Charisma" };
  const TAB_NAMES = { "Proficiencies & Defenses": "Proficiencies", "Active Effects": "Effects", "DiceCloud Notes": "Notes" };
  const signed3 = (n) => `${n >= 0 ? "+" : ""}${n}`;
  const sameName3 = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  function usesEntry(character, action) {
    if (action.kind === "spell") return null;
    const list = action.kind === "feature" ? character.features : character.actions;
    const entry = (list || []).find((x) => x.id && x.id === action.id) || (list || []).find((x) => sameName3(x.name, action.name));
    return entry?.uses?.max > 0 && Number.isFinite(entry.uses.value) ? entry : null;
  }
  const usesOfIn = (character) => (action) => {
    const entry = usesEntry(character, action);
    return entry ? { current: entry.uses.value, max: entry.uses.max } : null;
  };
  function itemCosts(character, action, items = null) {
    const core = root.CarmaCloudsCore;
    if (character.houseRules?.[action.kind === "spell" ? "components" : "ammo"] === false) return [];
    return (action.itemsConsumed || []).map((c) => {
      const item = (character.ir?.inventory || []).find((i) => i.id === c.itemId);
      return item && c.amount > 0 && { item, amount: c.amount, left: items ? items.left(item) : core.itemLeft(character, item) };
    }).filter(Boolean);
  }
  const shortItem = (costs) => {
    const short = costs.find((c) => c.left < c.amount);
    return short && (short.left <= 0 ? `No ${short.item.name} left` : `Not enough ${short.item.name}: need ${short.amount}, have ${short.left}`);
  };
  function spendItems(character, costs, items = null) {
    const core = root.CarmaCloudsCore;
    return costs.map(({ item, amount, left }) => {
      const now = Math.max(0, left - amount);
      if (items) items.set(item, now);
      else core.setItemLeft(character, item, now);
      return `${item.name}: ${now} left`;
    }).join(", ");
  }
  function costOf(character, action, choice = null, items = null) {
    const core = root.CarmaCloudsCore;
    const { ir } = character;
    const usesOf = usesOfIn(character);
    const uses = core.usesNow(character, action, usesOf);
    if (uses && uses.current <= 0) return { problem: `No uses of ${action.name} left` };
    const gains = [...action.gains || [], ...choice?.gains || []];
    const missing = core.shortOf(character, ir, gains);
    if (missing) return { problem: `Not enough ${missing} for ${action.name}` };
    const spends = [];
    for (const c of choice?.consumes || action.consumes || []) {
      const pool2 = c.amount > 0 && ir.attributes.find((a) => a.variableName === c.variableName && a.active && a.total > 0);
      if (!pool2) continue;
      if (core.currentOf(character, ir, pool2) < c.amount) return { problem: `Not enough ${pool2.name} for ${action.name}` };
      spends.push([pool2, c.amount]);
    }
    const things = action.kind === "spell" || !action.attack ? itemCosts(character, action, items) : [];
    const lacking = shortItem(things);
    if (lacking) return { problem: `${lacking} for ${action.name}` };
    return {
      free: !uses && !spends.length && !things.length,
      pay() {
        const left = [];
        if (uses) {
          const entry = usesEntry(character, action);
          if (entry) entry.uses.value = uses.current - 1;
          else core.keepUses(character, action, uses.current - 1);
          left.push(`${uses.current - 1}/${uses.max} uses left`);
        }
        for (const [pool2, amount] of spends) {
          left.push(`${pool2.name}: ${core.adjustPool(character, ir, pool2.id, -amount)}/${pool2.total} left`);
        }
        if (things.length) left.push(spendItems(character, things, items));
        return left.join(", ");
      },
      async give(roll, slotLevel = 0) {
        if (!gains.length) return "";
        const done = await core.applyGains(character, ir, gains, {
          slotLevel,
          roll: async (what, formula) => (await roll(`${action.name} ${what}`, formula, { type: "healing" }))?.total ?? null
        });
        return done.join(", ");
      }
    };
  }
  function createPlay(sheet) {
    const core = () => root.CarmaCloudsCore;
    const items = sheet.items || null;
    const costFor = (character, action, choice = null) => costOf(character, action, choice, items);
    const live = (character) => core().withLiveValues(character.ir, character, usesOfIn(character));
    function initiativeMode(ir) {
      const skill = ir.skills.find((s) => s.variableName === "initiative" && s.active);
      return { own: skill?.advantage || 0, fail: !!skill?.fail };
    }
    function playBar(character) {
      const { h: h2 } = core();
      const { ir } = character;
      const hp = character.hitPoints || {};
      const stat = (label, value, title, onClick) => h2(
        onClick ? "button" : "div",
        { class: `cc-stat${onClick ? " cc-stat-button" : ""}`, title, onClick },
        h2("div", { class: "cc-stat-label", text: label }),
        h2("div", { class: "cc-stat-value", text: value })
      );
      const initiative = Number(character.initiative) || 0;
      const mode = initiativeMode(ir);
      const list = (ir.spellLists || []).find((l) => l.spells > 0);
      const allLists = (ir.spellLists || []).filter((l) => l.spells > 0).map((l) => [l.name, l.dc != null && `DC ${l.dc}`, l.attack != null && `attack ${signed3(l.attack)}`].filter(Boolean).join(", ")).join("\n");
      const parts = [h2(
        "div",
        { class: "cc-combat" },
        stat("HP", `${hp.current || 0}/${hp.max || 0}`, "Damage, healing and temporary HP", sheet.adjustHP),
        character.temporaryHP > 0 ? stat("Temp HP", String(character.temporaryHP), "Damage, healing and temporary HP", sheet.adjustHP) : null,
        stat("AC", String(character.armorClass || 10)),
        stat("Speed", String(character.speed ?? 30)),
        stat("Init", `${signed3(initiative)}${mode.own > 0 ? " Adv" : mode.own < 0 ? " Dis" : ""}`, "Roll initiative", () => (sheet.rollInitiative || ((...how) => sheet.rollD20("Initiative", ...how)))(initiative, mode)),
        stat("Prof", signed3(character.proficiencyBonus || 2)),
        list?.dc ? stat("Spell DC", String(list.dc), allLists) : null,
        list?.attack != null ? stat("Spell Atk", signed3(list.attack), `Roll a spell attack
${allLists}`, () => sheet.rollD20("Spell Attack", list.attack, { type: "action" })) : null,
        sheet.rollDie ? stat("Inspired", character.inspirationDie || "No", "A Bardic Inspiration die a bard gave you: the sheet offers it after your next d20 rolls", () => setInspiration(character)) : null
      )];
      if (hp.max > 0 && !hp.current) {
        const { successes = 0, failures = 0 } = character.deathSaves || {};
        parts.push(h2(
          "div",
          { class: "cc-combat cc-death-saves" },
          stat("Successes", `${successes}/3`),
          stat("Failures", `${failures}/3`),
          successes < 3 && failures < 3 ? h2("button", { class: "cc-btn cc-btn-attack", text: `Roll Death Save${ir.deathSave?.advantage > 0 ? " (Adv)" : ir.deathSave?.advantage < 0 ? " (Dis)" : ""}`, title: (ir.deathSave?.notes || []).join("\n") || void 0, onClick: sheet.rollDeathSave }) : null
        ));
      }
      parts.push(h2(
        "div",
        { class: "cc-form-buttons cc-rests" },
        h2("button", { class: "cc-btn", text: "Short Rest", onClick: sheet.shortRest }),
        h2("button", { class: "cc-btn", text: "Long Rest", onClick: sheet.longRest }),
        h2("button", { class: "cc-btn", text: "Sync", title: "Make this character the same on Roll20, Owlbear Rodeo and Foundry", onClick: sheet.syncSheets })
      ));
      return parts;
    }
    function setInspiration(character) {
      const { h: h2 } = core();
      const pick = (die) => {
        close();
        if (die) character.inspirationDie = die;
        else delete character.inspirationDie;
        sheet.save();
      };
      const close = root.OwlDialogs.open("Bardic Inspiration", [
        h2("div", { class: "cc-modal-sub", text: "Which die did a bard give you? The sheet offers to add it after your next d20 roll." }),
        h2(
          "div",
          { class: "cc-modal-choices" },
          ...["d6", "d8", "d10", "d12"].map((die) => h2("button", { class: "cc-modal-choice cc-modal-use", text: die, onClick: () => pick(die) })),
          character.inspirationDie ? h2("button", { class: "cc-modal-choice", text: "None", onClick: () => pick(null) }) : null
        )
      ]);
    }
    function pickChoice(character, action) {
      const { h: h2, mainSlot: mainSlot2, currentOf: currentOf2 } = core();
      const { ir } = character;
      return new Promise((resolve) => {
        const close = root.OwlDialogs.open(action.name, [h2("div", { class: "cc-modal-choices" }, ...action.choices.map((choice) => {
          const [gain] = choice.gains;
          const pool2 = gain.makesSlot ? mainSlot2(ir, gain.makesSlot) : ir.byVar[gain.stat];
          const now = pool2 ? currentOf2(character, ir, pool2) : 0;
          const price = (choice.consumes || []).map((c) => `${c.amount} ${ir.byVar[c.variableName]?.name || ""}`.trim()).join(", ");
          return h2("button", {
            class: "cc-modal-choice cc-modal-use",
            text: `${choice.label}${pool2 ? ` (${now}/${pool2.total})` : ""}${price ? `, costs ${price}` : ""}`,
            // Nothing to gain from a full pool.
            disabled: pool2 && !gain.makesSlot && !gain.set && now >= pool2.total ? true : void 0,
            onClick: () => close(choice)
          });
        }))], { onClose: (choice) => resolve(choice || null) });
      });
    }
    async function use(character, action) {
      const choice = action.choices ? await pickChoice(character, action) : null;
      if (action.choices && (!choice || sheet.getCharacter() !== character)) return false;
      const cost = costFor(character, action, choice);
      if (cost.problem) {
        sheet.notify(cost.problem, "ERROR");
        return false;
      }
      const left = cost.pay();
      if (left) sheet.save();
      sheet.notify(`${character.name} uses ${action.name}${left ? ` (${left})` : ""}`);
      await sheet.say(`Uses ${action.name}${left ? ` (${left})` : ""}`, "action", action.description);
      const given = await cost.give(sheet.rollAndShow);
      if (given) await gave(character, action, given);
      return true;
    }
    async function gave(character, action, text) {
      if (sheet.getCharacter() !== character) return;
      sheet.save();
      sheet.notify(`${action.name}: ${text}`, "SUCCESS");
      await sheet.say(`${action.name}: ${text}`, "healing");
    }
    function act(action) {
      const character = sheet.getCharacter();
      if (!character?.ir) return;
      const { h: h2, saveText: saveText2, resolveDamageFormula: resolveDamageFormula2 } = core();
      const spell = action.kind === "spell" ? action.spell || { level: 0 } : null;
      const needsSlot = !!spell && spell.level > 0 && !spell.castWithoutSpellSlots;
      const slots = needsSlot ? root.OwlLiveState.slotsFor(character, spell.level) : [];
      const still = () => sheet.getCharacter() === character;
      const damage = action.damage || [];
      const uses = core().usesNow(character, action, usesOfIn(character));
      const hasCost = !!uses || !!action.gains || !!action.choices || (action.consumes || []).some((c) => c.amount > 0) || !action.attack && itemCosts(character, action, items).length > 0;
      if (spell && !needsSlot && !action.attack && !damage.length) return sheet.cast(action, null, costFor);
      if (!spell && !action.attack && !damage.length) return use(character, action);
      if (!spell && !hasCost && !damage.length) return attack();
      if (!spell && !hasCost && !action.attack && damage.length === 1) return hurt(damage[0], damage[0].formula);
      function attack() {
        const ammo = spell ? [] : itemCosts(character, action, items);
        const lacking = shortItem(ammo);
        if (lacking) {
          sheet.notify(lacking, "ERROR");
          return null;
        }
        if (ammo.length) {
          const left = spendItems(character, ammo, items);
          sheet.save();
          sheet.notify(`${action.name}: ${left}`);
        }
        return sheet.rollD20(`${action.name} Attack`, action.attack.bonus, { own: action.attack.advantage, fail: action.attack.fail, type: "action" });
      }
      async function hurt(d, formula) {
        const heals = /heal/i.test(d.type || "");
        const what = heals ? "Healing" : d.type ? `${d.type[0].toUpperCase()}${d.type.slice(1)} Damage` : "Damage";
        const result = await sheet.rollAndShow(`${action.name} ${what}`, formula, { type: heals ? "healing" : "damage" });
        if (!result || !d.self || !still()) return;
        await gave(character, action, heals ? core().healSelf(character, result.total) : core().giveTempHP(character, result.total));
      }
      let level = slots[0]?.level ?? spell?.level ?? 0;
      const rolls = h2("div", { class: "cc-modal-choices" });
      const note = h2("div", { class: "cc-modal-note", role: "status" });
      const button = (kind2, text, run2) => h2("button", { class: `cc-modal-choice cc-modal-${kind2}`, text, onClick: () => {
        if (still()) run2();
      } });
      const showRolls = () => rolls.replaceChildren(
        ...action.attack ? [button("attack", `Attack ${signed3(action.attack.bonus)}${action.attack.advantage > 0 ? " (Adv)" : action.attack.advantage < 0 ? " (Dis)" : ""}${action.attack.fail ? " (Fails)" : ""}`, attack)] : [],
        ...damage.map((d) => {
          const formula = d.scaling ? resolveDamageFormula2(d.scaling, level) : d.formula;
          const text = d.type ? `${formula} ${d.type}` : formula;
          return sheet.canRoll(formula) ? button("damage", text, () => hurt(d, formula)) : h2("div", { class: "cc-modal-sub", text: `${text} (depends on the target; roll it by hand)` });
        })
      );
      const picker = needsSlot ? h2(
        "select",
        { class: "cc-input", "aria-label": "Spell slot" },
        ...slots.map((slot, i) => h2("option", { value: String(i), text: `${slot.pact ? "Pact Magic, level" : "Level"} ${slot.level} slot (${slot.left} left)` })),
        h2("option", { value: "", text: slots.length ? "No slot (ritual, item)" : "No slots left: cast without one" })
      ) : null;
      picker?.addEventListener("change", () => {
        level = slots[picker.value]?.level ?? spell.level;
        showRolls();
      });
      const refill = () => slots.forEach((slot, i) => {
        picker.options[i].textContent = `${slot.pact ? "Pact Magic, level" : "Level"} ${slot.level} slot (${character.spellSlots[slot.key]} left)`;
      });
      const main = spell ? button("use", "Cast", async () => {
        const done = await sheet.cast(action, picker?.value ? slots[picker.value] : null, costFor);
        note.textContent = done || "";
        if (picker) refill();
      }) : hasCost ? button("use", uses ? `Use (${uses.current}/${uses.max})` : "Use", async () => {
        if (!await use(character, action)) return;
        const now = core().usesNow(character, action, usesOfIn(character));
        if (now) main.textContent = `Use (${now.current}/${now.max})`;
        note.textContent = "Used";
      }) : null;
      showRolls();
      const kind = spell ? spell.level === 0 ? "Cantrip" : `Level ${spell.level} spell` : "";
      const about = [kind, saveText2(action) && `${saveText2(action)} save`].filter(Boolean).join(", ");
      root.OwlDialogs.open(action.name, [
        about ? h2("div", { class: "cc-modal-sub", text: about }) : null,
        picker,
        main ? h2("div", { class: "cc-modal-choices" }, main) : null,
        rolls,
        note
      ], { cancel: "Done" });
      return void 0;
    }
    const buttons = (character) => ({
      onRoll: (label, modifier, mode) => sheet.rollD20(
        label.replace(/^(STR|DEX|CON|INT|WIS|CHA)\b/, (m) => ABILITIES[m]).replace(/ (check|save)$/, (m) => ` ${m[1].toUpperCase()}${m.slice(2)}`),
        modifier,
        { own: mode?.advantage, fail: mode?.fail }
      ) && (mode?.notes?.length ? sheet.notify(mode.notes.join(" ")) : null),
      onAct: act,
      onAdjust: (attribute, delta) => {
        core().adjustPool(character, character.ir, attribute.id, delta);
        sheet.save();
      }
    });
    return { live, playBar, act, use, buttons };
  }
  function create(sheet) {
    const host = document.getElementById("sheet-content");
    const nav = document.querySelector(".tabs-nav");
    const header = document.getElementById("character-header");
    let shown = null;
    let view = localStorage.getItem(VIEW_KEY) === "tabs" ? "tabs" : "sheet";
    const core = () => root.CarmaCloudsCore;
    const { live, playBar, use, buttons } = createPlay(sheet);
    const isOn2 = () => view === "sheet" && !!(sheet.getCharacter()?.ir || sheet.getCharacter()?.loading);
    const jumps = () => [...nav.querySelectorAll(".tab-jump")];
    const mark = (button) => {
      for (const b of jumps()) b.classList.toggle("active", b === button);
      button?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    };
    function makeJumps(sheetRoot) {
      const { h: h2 } = core();
      jumps().forEach((b) => b.remove());
      const targets = [["Play", sheetRoot], ...[...sheetRoot.querySelectorAll(".cc-quick-label, .section-header")].map((el) => [el.textContent, el.closest(".cc-quick") || el])];
      for (const [name, target] of targets) {
        const button = h2("button", { class: "tab-button tab-jump", text: TAB_NAMES[name] || name, onClick: () => {
          sheet.showTab("sheet");
          mark(button);
          target.querySelector(':scope > .cc-quick-toggle[aria-expanded="false"]')?.click();
          if (target === sheetRoot) window.scrollTo(0, 0);
          else target.scrollIntoView({ block: "start" });
        } });
        button.target = target;
        nav.appendChild(button);
      }
      const onSheet = document.getElementById("tab-sheet").classList.contains("active");
      if (onSheet) mark(jumps()[0]);
    }
    function measure() {
      const top = header.offsetHeight;
      document.body.style.setProperty("--sheet-header", `${top}px`);
      document.body.style.setProperty("--sheet-top", `${top + nav.offsetHeight + 4}px`);
    }
    let scrolling = false;
    window.addEventListener("scroll", () => {
      if (scrolling || !document.body.classList.contains("sheet-mode")) return;
      scrolling = true;
      requestAnimationFrame(() => {
        scrolling = false;
        if (!document.getElementById("tab-sheet").classList.contains("active")) return;
        const line = header.offsetHeight + nav.offsetHeight + 12;
        const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        const all = jumps();
        const passed = all.filter((b, i) => i === 0 || b.target.getBoundingClientRect().top <= line);
        if (!atEnd || !all.some((b) => b.classList.contains("active"))) mark(passed.at(-1));
      });
    }, { passive: true });
    function render() {
      const character = sheet.getCharacter();
      const on = isOn2();
      document.body.classList.toggle("sheet-mode", on);
      if (!on) {
        shown = null;
        host.replaceChildren();
        jumps().forEach((b) => b.remove());
        if (document.getElementById("tab-sheet").classList.contains("active")) sheet.showTab(character ? "stats" : "settings");
        return;
      }
      const { h: h2 } = core();
      if (character.loading) {
        shown = null;
        host.replaceChildren(h2("div", { class: "empty-state", text: `Loading ${character.name || "character"}...` }));
        return;
      }
      const top = window.scrollY;
      const same3 = shown?.character.id === character.id;
      const play = h2("div", { class: "cc-play" }, ...playBar(character));
      const body = core().renderCharacterSheet(live(character), {
        sections: { header: false, combat: false },
        ...buttons(character),
        ...sheet.canChoose(character) ? {
          onSwitch: (toggle, on2) => sheet.choose("switch", [toggle.id], on2),
          onPrepare: (spells, on2) => sheet.choose("prepare", spells.map((s) => s.id), on2)
        } : {}
      });
      const sheetRoot = h2("div", { class: "cc-sheet-host" }, play, body);
      host.replaceChildren(sheetRoot);
      shown = { character, root: body, play };
      makeJumps(sheetRoot);
      for (const name of ["sheet", "settings"]) {
        if (document.getElementById(`tab-${name}`).classList.contains("active")) sheet.showTab(name);
      }
      if (!document.querySelector(".tab-content.active#tab-sheet, .tab-content.active#tab-settings")) sheet.showTab("sheet");
      measure();
      if (same3) window.scrollTo(0, top);
    }
    function update() {
      const character = sheet.getCharacter();
      if (!shown || shown.character !== character || !character.ir) return;
      shown.play.replaceChildren(...playBar(character));
      core().updateLiveValues(shown.root, live(character));
    }
    function setView(next) {
      view = next === "tabs" ? "tabs" : "sheet";
      localStorage.setItem(VIEW_KEY, view);
      render();
    }
    window.addEventListener("resize", measure);
    function shownTab(name) {
      if (name === "sheet") mark(jumps().find((b) => b.classList.contains("active")) || jumps()[0]);
      else mark(null);
      measure();
    }
    const useAction = (action) => use(sheet.getCharacter(), action);
    return { render, update, shownTab, setView, getView: () => view, useAction };
  }
  const featureNamed = (ir, pattern) => (ir.features || []).some((f) => f.active !== false && pattern.test(f.name || "")) || (ir.actions || []).some((a) => a.kind === "feature" && a.active !== false && pattern.test(a.name || ""));
  function bardDie(ir) {
    const sides = Number((ir.attributes || []).find((a) => /^bardic inspiration die$/i.test(String(a.name || "").trim()))?.total);
    if ([6, 8, 10, 12].includes(sides)) return `d${sides}`;
    const level = (ir.classes || []).filter((c) => /\bbard\b/i.test(c.name || "")).reduce((n, c) => n + (Number(c.level) || 0), 0);
    return level >= 15 ? "d12" : level >= 10 ? "d10" : level >= 5 ? "d8" : level >= 1 ? "d6" : null;
  }
  function rollTraits(character) {
    const ir = character?.ir;
    if (!ir) return {};
    return {
      halflingLuck: /halfling/i.test(character.race || "") || featureNamed(ir, /halfling luck/i),
      // The Lucky feat's points. A halfling's own "Lucky" trait has none.
      luckPool: (ir.attributes || []).find((a) => a.active && a.total > 0 && /^luck(y)?( points?)?$/i.test(String(a.name || "").trim())) || null,
      elvenAccuracy: featureNamed(ir, /elven accuracy/i),
      // A bard's own uses, and their die by bard level.
      inspirationPool: (ir.attributes || []).find((a) => a.active && a.total > 0 && /^bardic inspiration$/i.test(String(a.name || "").trim())) || null,
      bardDie: bardDie(ir),
      wildMagic: featureNamed(ir, /wild magic surge/i)
    };
  }
  const d20sOf = (groups) => ((groups || []).find((g) => g.sides === 20 || /d20$/i.test(g.diceType || ""))?.dice || []).map((d) => Number(d.value)).filter(Number.isFinite);
  const keptOf = (dice2, mode) => mode === "advantage" ? Math.max(...dice2) : mode === "disadvantage" ? Math.min(...dice2) : dice2[0];
  function offersFor(character, roll) {
    const dice2 = d20sOf(roll.groups);
    if (!dice2.length || !character?.ir) return [];
    const traits = rollTraits(character);
    const kept2 = keptOf(dice2, roll.mode);
    const offers = [];
    if (traits.halflingLuck && kept2 === 1) {
      offers.push({
        id: "halfling",
        name: "Halfling Luck",
        label: "Halfling Luck: reroll the 1",
        about: "You must use the new roll.",
        use: (die) => {
          const next = [...dice2];
          next[next.indexOf(1)] = die;
          return { dice: next, kept: keptOf(next, roll.mode) };
        }
      });
    }
    const luck = traits.luckPool && root.CarmaCloudsCore.currentOf(character, character.ir, traits.luckPool);
    if (luck > 0 && kept2 <= 10) {
      offers.push({
        id: "lucky",
        name: "Lucky",
        label: `Lucky: roll another d20 (${luck} ${traits.luckPool.name} left)`,
        about: "You use whichever d20 is highest.",
        pool: traits.luckPool,
        use: (die) => ({ dice: [...dice2, die], kept: Math.max(...dice2, die) })
      });
    }
    const held = /^d(6|8|10|12)$/.test(character.inspirationDie || "") ? character.inspirationDie : null;
    if (held) {
      offers.push({ id: "inspired", name: "Bardic Inspiration", label: `Bardic Inspiration: add your ${held}`, about: "The die a bard gave you. It is used up.", adds: held, held: true });
    }
    const own = traits.inspirationPool && traits.bardDie && character.houseRules?.ownInspiration === true && root.CarmaCloudsCore.currentOf(character, character.ir, traits.inspirationPool);
    if (!held && own > 0 && kept2 <= 10) {
      offers.push({ id: "own-inspiration", name: "Bardic Inspiration", label: `Bardic Inspiration: add your own ${traits.bardDie} (${own} left)`, about: "House rule: bards can inspire themselves.", adds: traits.bardDie, pool: traits.inspirationPool });
    }
    if (traits.elvenAccuracy && roll.mode === "advantage" && roll.type === "action" && dice2.length >= 2) {
      offers.push({
        id: "elven",
        name: "Elven Accuracy",
        label: "Elven Accuracy: reroll the lower die",
        about: "For attacks with Dexterity, Intelligence, Wisdom or Charisma.",
        use: (die) => {
          const next = [...dice2];
          next[next.indexOf(Math.min(...dice2))] = die;
          return { dice: next, kept: Math.max(...next) };
        }
      });
    }
    return offers;
  }
  async function afterD20(sheet, character, roll) {
    const offers = offersFor(character, roll);
    if (!offers.length || !root.OwlDialogs) return null;
    const { h: h2 } = root.CarmaCloudsCore;
    const dice2 = d20sOf(roll.groups);
    const picked = await new Promise((resolve) => {
      const close = root.OwlDialogs.open("Change this roll?", [
        h2("div", { class: "cc-modal-sub", text: `${roll.label}: the d20 showed ${dice2.join(" and ")}.` }),
        h2("div", { class: "cc-modal-choices" }, ...offers.map((offer) => h2("button", {
          class: "cc-modal-choice cc-modal-use",
          text: offer.label,
          title: offer.about,
          onClick: () => close(offer)
        })))
      ], { cancel: "Keep it", over: true, onClose: (value) => resolve(value || null) });
    });
    if (!picked || sheet.getCharacter?.() !== character) return null;
    const rolled = await sheet.rollDie(picked.adds ? `1${picked.adds}` : "1d20");
    const die = Number(rolled?.total);
    if (!Number.isFinite(die)) return null;
    if (picked.held) {
      delete character.inspirationDie;
      sheet.save();
    }
    let spent = "";
    if (picked.pool) {
      const left = root.CarmaCloudsCore.adjustPool(character, character.ir, picked.pool.id, -1);
      spent = `, ${picked.pool.name}: ${left}/${picked.pool.total} left`;
      sheet.save();
    }
    const { dice: now, kept: kept2 } = picked.adds ? { dice: dice2, kept: keptOf(dice2, roll.mode) } : picked.use(die);
    const total = kept2 + (Number(roll.bonus) || 0) + (picked.adds ? die : 0);
    const natural = kept2 === 20 || kept2 === 1 ? ` (natural ${kept2})` : "";
    const text = `${roll.label}: ${total}${natural} after ${picked.name}`;
    sheet.notify(text);
    const what = picked.adds ? `${picked.name}: ${picked.adds} rolled ${die}, added` : `${picked.name}: rolled ${die}
d20s: ${now.join(", ")}, using ${kept2}`;
    await sheet.say(text, roll.type, `${what}${spent}`);
    return { total, kept: kept2 };
  }
  function sorcererSpell(character, action) {
    const ir = character.ir;
    const list = (ir.spellLists || []).find((l) => l.id && l.id === action.spell?.list);
    if (list) return /sorcer/i.test(list.name || "");
    return (ir.classes || []).some((c) => /sorcer/i.test(c.name || ""));
  }
  async function afterCast(sheet, character, action, slotLevel) {
    if (!character?.ir || !(slotLevel >= 1) || !rollTraits(character).wildMagic || !sorcererSpell(character, action)) return null;
    const check = Number((await sheet.rollDie("1d20"))?.total);
    if (!Number.isFinite(check)) return null;
    let text = `Wild Magic Surge check: ${check}`;
    let details = "A surge comes on a 1 under the 2014 rules, or on a 20 under the 2024 rules.";
    if (check === 1 || check === 20) {
      const table = Number((await sheet.rollDie("1d100"))?.total);
      text += `. A surge under the ${check === 1 ? "2014" : "2024"} rules: roll ${table} on the Wild Magic Surge table`;
      details += `
d100: ${table}`;
    } else {
      text += ", no surge";
    }
    sheet.notify(text, check === 1 || check === 20 ? "WARNING" : void 0);
    await sheet.say(text, "roll", details);
    return check;
  }
  root.OwlSheetView = { create, createPlay, usesOfIn, costOf, itemCosts, rollTraits, offersFor, afterD20, afterCast };
})(typeof window !== "undefined" ? window : globalThis);

// src/common/choice-sync.js
var MAX_CHOSEN = 150;
var OPS = ["switch", "prepare"];
var isChosen = (c) => Array.isArray(c) && c.length === 4 && OPS.includes(c[0]) && typeof c[1] === "string" && typeof c[2] === "boolean" && Number.isFinite(c[3]);
var clean = (chosen) => Array.isArray(chosen) ? chosen.filter(isChosen) : [];
var sameKey = (a, b) => a[0] === b[0] && a[1] === b[1];
function keepChosen(chosen, choices) {
  let next = clean(chosen);
  for (const c of clean(choices)) next = [...next.filter((other) => !sameKey(other, c)), c];
  return next.sort((a, b) => a[3] - b[3]).slice(-MAX_CHOSEN);
}
function noteChosen(chosen, op, id, on, now = Date.now()) {
  const before = clean(chosen).find((c) => sameKey(c, [op, id]));
  return keepChosen(chosen, [[op, id, !!on, Math.max(now, (before?.[3] || 0) + 1)]]);
}
function seedChosen(chosen, choices) {
  const known = clean(chosen);
  return keepChosen(known, choices.map(([op, id, on]) => [op, id, !!on, 1]).filter((c) => !known.some((k) => sameKey(k, c))));
}
function newerChosen(mine, theirs) {
  const known = clean(mine);
  const floor = known.length >= MAX_CHOSEN ? Math.min(...known.map((c) => c[3])) : -1;
  return clean(theirs).filter((c) => c[3] > floor && c[3] > (known.find((k) => sameKey(k, c))?.[3] ?? -1));
}
var isSetting = (s) => Array.isArray(s) && s.length === 2 && typeof s[0] === "boolean" && Number.isFinite(s[1]);
function latestSync(mine, theirs) {
  if (!isSetting(theirs)) return isSetting(mine) ? mine : null;
  return isSetting(mine) && mine[1] >= theirs[1] ? mine : theirs;
}
function fromOthers(chosen, sync, others) {
  const setting = others.reduce((latest2, other) => latestSync(latest2, other.sync), isSetting(sync) ? sync : null);
  const latest = /* @__PURE__ */ new Map();
  for (const { name, chosen: theirs } of setting?.[0] ? others : []) {
    for (const c of newerChosen(chosen, theirs)) {
      const key = `${c[0]} ${c[1]}`;
      if (!(latest.get(key)?.c[3] >= c[3])) latest.set(key, { c, name });
    }
  }
  const found = [...latest.values()].sort((a, b) => a.c[3] - b.c[3]);
  return { sync: setting, choices: found.map(({ c }) => c), from: [...new Set(found.map(({ name }) => name))].join(" and ") };
}
var setSync = (before, on, now = Date.now()) => [!!on, Math.max(now, (isSetting(before) ? before[1] : 0) + 1)];
function choicesIn(edits) {
  const found = [];
  const look2 = (id, fields) => {
    if (fields && "enabled" in fields) found.push(["switch", id, !!fields.enabled]);
    if (fields && "prepared" in fields) found.push(["prepare", id, !!fields.prepared]);
  };
  for (const [id, edit] of Object.entries(edits?.props || {})) look2(id, edit.set);
  for (const p of edits?.added || []) if (p.type === "spell" || p.type === "toggle") look2(p._id, p);
  return found;
}
function describeChosen(choices, nameOf) {
  const words = { switch: ["off", "on"], prepare: ["not prepared", "prepared"] };
  const said = choices.map(([op, id, on]) => [nameOf(id), words[op][Number(on)]]).filter(([name]) => name).map((x) => x.join(" "));
  return said.slice(0, 4).join(", ") + (said.length > 4 ? ` and ${said.length - 4} more` : "");
}

// src/common/sheet-sync.js
var SHEETS = { rollcloud: "Roll20", owlcloud: "Owlbear Rodeo", foundcloud: "Foundry VTT" };
var num = (value) => typeof value === "number" && Number.isFinite(value) ? value : 0;
var sameName2 = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
function poolsIn(ir) {
  const seen = /* @__PURE__ */ new Set();
  return ir.attributes.filter((a) => a.active && isPool(a)).map((a) => {
    if (a.type === "hitDice") return [a.id, a, a.name, "hd"];
    if (a.type === "spellSlot" && isPactSlot(a)) return ["pact", a, "Pact Magic slots"];
    if (a.type === "spellSlot" && mainSlot(ir, a.spellSlotLevel)?.id === a.id) return [`slot${a.spellSlotLevel}`, a, `Level ${a.spellSlotLevel} slots`];
    return [a.id, a, a.name];
  }).filter(([id]) => !seen.has(id) && seen.add(id));
}
function playOf(sheet, ir, uses, { choices = null, synced = 0 } = {}) {
  return {
    hp: [num(sheet.hitPoints?.current), num(sheet.hitPoints?.max)],
    temp: num(sheet.temporaryHP),
    hitDice: [num(sheet.hitDice?.current), num(sheet.hitDice?.max)],
    death: [num(sheet.deathSaves?.successes), num(sheet.deathSaves?.failures)],
    pools: poolsIn(ir).map(([id, a, name, kind]) => [id, name, currentOf(sheet, ir, a), a.total, ...kind ? [kind] : []]),
    uses: ir.actions.filter((a) => a.active && a.uses).map((a) => {
      const now = usesNow(sheet, a, uses.of);
      return [a.id, a.name, now.current, now.max];
    }),
    choices,
    synced: synced || 0
  };
}
var entryOf = (list, action) => (list || []).find((x) => x.id && x.id === action.id) || (list || []).find((x) => sameName2(x.name, action.name));
function owlbearUses(sheet) {
  const find = (action) => {
    if (action.kind === "spell") return null;
    const entry = entryOf(action.kind === "feature" ? sheet.features : sheet.actions, action);
    return entry?.uses?.max > 0 && Number.isFinite(entry.uses.value) ? entry.uses : null;
  };
  return {
    of(action) {
      const uses = find(action);
      return uses && { current: uses.value, max: uses.max };
    },
    set(action, left) {
      const uses = find(action);
      if (uses) uses.value = left;
      return !!uses;
    }
  };
}
function choiceChanges(from, to) {
  if (!from || !to) return [];
  const has2 = (list, c) => list.find((other) => other[0] === c[0] && other[1] === c[1]);
  return [
    ...to.filter((c) => has2(from, c)?.[2] !== c[2]).map(([op, id, on]) => [op, id, on]),
    ...from.filter((c) => !has2(to, c)).map(([op, id, on]) => [op, id, !on])
    // back as DiceCloud has it
  ];
}
var chosenOn = (play) => play?.choices ? { ops: ["switch", "prepare"], list: play.choices } : play?.prepared ? { ops: ["prepare"], list: play.prepared } : null;
var only = (list, ops) => list.filter(([op]) => ops.includes(op));
function choicesToTake(mine, theirs) {
  const [here, there] = [chosenOn(mine), chosenOn(theirs)];
  return here && there ? choiceChanges(only(here.list, there.ops), only(there.list, here.ops)) : [];
}
function overlayChoices(mine, theirs) {
  const [here, there] = [chosenOn(mine), chosenOn(theirs)];
  if (!here || !there) return {};
  const list = [...here.list.filter(([op]) => !there.ops.includes(op)), ...only(there.list, here.ops)];
  return mine.choices ? { choices: list } : { prepared: list };
}
var match = (list, entry) => list.find((other) => other[0] === entry[0]) || list.find((other) => sameName2(other[1], entry[1]));
var sameAmount = ([a, aMax], [b, bMax]) => aMax === bMax ? a === b : Math.min(a, bMax) === Math.min(b, aMax);
function fitting(left, from, max, isSlot2) {
  const over = isSlot2 && from === max && left <= max + 10;
  return Math.max(0, over ? left : Math.min(left, max));
}
var isSlot = (id) => /^(slot\d|pact)$/.test(id);
function overlay(sheet, play) {
  const take = (list, theirs) => list.map((entry) => {
    const from = match(theirs, entry);
    return from ? [entry[0], entry[1], fitting(from[2], from[3], entry[3], isSlot(entry[0])), ...entry.slice(3)] : entry;
  });
  return {
    ...sheet,
    hp: sheet.hp[1] > 0 ? [Math.max(0, Math.min(play.hp[0], sheet.hp[1])), sheet.hp[1]] : sheet.hp,
    temp: play.temp,
    hitDice: [Math.min(play.hitDice[0], sheet.hitDice[1]), sheet.hitDice[1]],
    death: play.death,
    pools: take(sheet.pools, play.pools),
    uses: take(sheet.uses, play.uses),
    ...overlayChoices(sheet, play)
  };
}
function differences(sheets) {
  const plays = sheets.map((s) => s.play);
  const rows = [];
  const add = (label, amounts, same3, text) => {
    const there = amounts.filter((a) => a !== null);
    if (there.some((a, i) => there.slice(i + 1).some((b) => !same3(a, b)))) rows.push({ label, values: amounts.map((a) => a === null ? null : text(a)) });
  };
  const amount = (a) => `${a[0]}/${a[1]}`;
  const equal = (a, b) => String(a) === String(b);
  const some = (pair) => pair[1] > 0 ? pair : null;
  add("Hit points", plays.map((p) => some(p.hp)), sameAmount, amount);
  add("Temporary HP", plays.map((p) => p.temp), equal, String);
  add("Death saves", plays.map((p) => p.death), equal, ([passed, failed]) => `${passed} passed, ${failed} failed`);
  add("Hit dice", plays.map((p) => some(p.hitDice)), sameAmount, amount);
  const totalsDiffer = rows.at(-1)?.label === "Hit dice";
  for (const kind of ["pools", "uses"]) {
    const done = [];
    for (const play of plays) {
      for (const entry of play[kind]) {
        if (match(done, entry)) continue;
        done.push(entry);
        if (entry[4] === "hd" && totalsDiffer) continue;
        const label = kind === "uses" ? `${entry[1]} uses` : entry[1];
        add(label, plays.map((p) => {
          const e = match(p[kind], entry);
          return e ? [e[2], e[3]] : null;
        }), sameAmount, amount);
      }
    }
  }
  const words = { switch: ["off", "on"], prepare: ["not prepared", "prepared"] };
  const on = plays.map(chosenOn);
  const chosen = new Map(on.flatMap((c) => c?.list || []).map((c) => [`${c[0]} ${c[1]}`, c]));
  for (const [op, id, is, name] of chosen.values()) {
    add(name || id, on.map((has2) => has2?.ops.includes(op) ? has2.list.find((c) => c[0] === op && c[1] === id)?.[2] ?? !is : null), equal, (v) => words[op][Number(v)]);
  }
  return rows;
}
var isPlay = (p) => !!p && [p.hp, p.hitDice, p.death, p.pools, p.uses].every(Array.isArray);
var sharedIn = (state2) => isPlay(state2?.shared?.play) && num(state2.shared.at) > 0 ? state2.shared : null;
function waitingSync(state2, synced) {
  const shared = sharedIn(state2);
  return shared && shared.at > (synced || 0) ? shared : null;
}
function sheetsIn(state2, here, play) {
  const sheets = [{ app: here, play, at: num(state2?.[here]?.savedAt) }];
  for (const app of Object.keys(SHEETS)) {
    const record = state2?.[app];
    if (app === here || !isPlay(record?.play)) continue;
    const waiting = waitingSync(state2, record.play.synced);
    sheets.push(waiting ? { app, play: overlay(record.play, waiting.play), at: Math.max(num(record.savedAt), waiting.at) } : { app, play: record.play, at: num(record.savedAt) });
  }
  return sheets;
}
function writePlay(sheet, ir, uses, play) {
  if (sheet.hitPoints?.max > 0) sheet.hitPoints.current = Math.max(0, Math.min(play.hp[0], sheet.hitPoints.max));
  sheet.temporaryHP = play.temp;
  sheet.deathSaves = { ...sheet.deathSaves, successes: play.death[0], failures: play.death[1] };
  let bySize = false;
  for (const [id, a, name, kind] of poolsIn(ir)) {
    const from = match(play.pools, [id, name]);
    if (!from) continue;
    if (kind === "hd") bySize = true;
    const now = currentOf(sheet, ir, a);
    const next = fitting(from[2], from[3], a.total, isSlot(id));
    if (next !== now) adjustPool(sheet, ir, a.id, next - now, true);
  }
  if (!bySize && sheet.hitDice && play.hitDice[1] > 0) sheet.hitDice.current = Math.min(play.hitDice[0], sheet.hitDice.max ?? play.hitDice[0]);
  for (const action of ir.actions) {
    const from = action.active && action.uses && match(play.uses, [action.id, action.name]);
    if (!from) continue;
    const left = Math.max(0, Math.min(from[2], uses.of(action)?.max ?? action.uses.max));
    if (!uses.set(action, left)) keepUses(sheet, action, left);
  }
}
var RESOURCES = ["primary", "secondary", "tertiary"];
var classesOf = (actor) => [...actor.items || []].filter((i) => i.type === "class" && num(i.system?.levels) > 0);
var diceSpent = (item) => num(item.system.hd?.spent ?? item.system.hitDiceUsed);
var featsWithUses = (actor) => [...actor.items || []].filter((i) => i.type === "feat" && Number(i.system?.uses?.max) > 0);
var foundryUseId = (item) => item.flags?.foundcloud?.id || `foundry-${item.id}`;
function foundryPlay(actor, synced = 0) {
  const { attributes = {}, spells = {}, resources = {} } = actor.system;
  const levels = classesOf(actor).reduce((sum, i) => sum + i.system.levels, 0);
  const slots = [...Array(9).keys()].map((i) => [`slot${i + 1}`, `Level ${i + 1} slots`, spells[`spell${i + 1}`]]);
  return {
    hp: [num(attributes.hp?.value), num(attributes.hp?.effectiveMax ?? attributes.hp?.max)],
    temp: num(attributes.hp?.temp),
    hitDice: [levels - classesOf(actor).reduce((sum, i) => sum + diceSpent(i), 0), levels],
    death: [num(attributes.death?.success), num(attributes.death?.failure)],
    pools: [
      ...[...slots, ["pact", "Pact Magic slots", spells.pact]].filter(([, , slot]) => num(slot?.max) > 0).map(([id, name, slot]) => [id, name, num(slot.value), slot.max]),
      ...RESOURCES.filter((key) => num(resources[key]?.max) > 0 && resources[key].label).map((key) => [`foundry-${key}`, resources[key].label, num(resources[key].value), resources[key].max])
    ],
    uses: featsWithUses(actor).map((i) => [foundryUseId(i), i.name, num(i.system.uses.value), Number(i.system.uses.max)]),
    choices: null,
    synced: synced || 0
  };
}
function foundryUpdates(actor, play) {
  const now = foundryPlay(actor);
  const next = overlay(now, play);
  const update = {
    "system.attributes.hp.value": next.hp[0],
    "system.attributes.hp.temp": next.temp,
    "system.attributes.death.success": next.death[0],
    "system.attributes.death.failure": next.death[1]
  };
  for (const [id, , left] of next.pools) {
    const slot = /^slot(\d)$/.exec(id);
    const path = slot ? `spells.spell${slot[1]}` : id === "pact" ? "spells.pact" : `resources.${id.slice("foundry-".length)}`;
    update[`system.${path}.value`] = left;
  }
  const items = [];
  if (play.hitDice[1] > 0) {
    let spent = Math.max(0, next.hitDice[1] - next.hitDice[0]);
    for (const item of classesOf(actor)) {
      const here = Math.min(spent, item.system.levels);
      spent -= here;
      if (here !== diceSpent(item)) items.push({ _id: item.id, [item.system.hd ? "system.hd.spent" : "system.hitDiceUsed"]: here });
    }
  }
  for (const item of featsWithUses(actor)) {
    const [, , left, max] = next.uses.find(([id]) => id === foundryUseId(item));
    if (left === num(item.system.uses.value)) continue;
    items.push({ _id: item.id, ..."spent" in item.system.uses ? { "system.uses.spent": max - left } : { "system.uses.value": left } });
  }
  return { actor: update, items };
}
var SHOWN = 8;
function ago(at) {
  if (!at) return "as DiceCloud has it";
  const minutes = Math.round((Date.now() - at) / 6e4);
  if (minutes < 1) return "changed just now";
  if (minutes < 60) return `changed ${minutes} min ago`;
  if (minutes < 48 * 60) return `changed ${Math.round(minutes / 60)} h ago`;
  return `changed ${Math.round(minutes / 1440)} days ago`;
}
function askWhich(h2, name, here, sheets, rows) {
  return new Promise((resolve) => {
    let from = sheets.reduce((latest, s) => s.at > latest.at ? s : latest).app;
    const close = (answer) => {
      overlayEl.remove();
      document.removeEventListener("keydown", onKey, true);
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close(null);
    };
    const toAll = h2("button", { type: "button", class: "cc-modal-choice cc-modal-use cc-sync-all", onClick: () => close({ from, all: true }) });
    const toHere = h2("button", { type: "button", class: "cc-modal-choice cc-modal-use cc-sync-here", onClick: () => close({ from, all: false }) });
    const show = () => {
      toAll.textContent = `Use ${SHEETS[from]} on every sheet`;
      toHere.textContent = from === here ? "Only here: nothing to change" : `Use ${SHEETS[from]} only here, on ${SHEETS[here]}`;
      toHere.disabled = from === here;
      for (const cell of table.querySelectorAll("[data-app]")) cell.classList.toggle("cc-sync-picked", cell.dataset.app === from);
    };
    const table = h2(
      "table",
      { class: "cc-sync-table" },
      h2("thead", null, h2("tr", null, h2("td"), ...sheets.map((s) => h2(
        "th",
        { scope: "col", dataset: { app: s.app } },
        h2(
          "label",
          null,
          h2("input", { type: "radio", name: "cc-sync-from", value: s.app, checked: s.app === from ? "checked" : null, onChange: () => {
            from = s.app;
            show();
          } }),
          ` ${SHEETS[s.app]}`
        ),
        h2("div", { class: "cc-sync-when", text: `${s.app === here ? "this sheet, " : ""}${ago(s.at)}` })
      )))),
      h2("tbody", null, ...rows.slice(0, SHOWN).map((row) => h2(
        "tr",
        null,
        h2("th", { scope: "row", text: row.label }),
        ...row.values.map((value, i) => h2("td", { dataset: { app: sheets[i].app }, text: value ?? "not there" }))
      )))
    );
    const missing = Object.keys(SHEETS).filter((app) => !sheets.some((s) => s.app === app)).map((app) => SHEETS[app]);
    const notes = [
      rows.length > SHOWN ? `And ${rows.length - SHOWN} more.` : "",
      missing.length ? `Nothing to compare yet from ${missing.join(" or ")}.` : ""
    ].filter(Boolean).join(" ");
    const box = h2(
      "div",
      { class: "cc-modal cc-sync", role: "dialog", "aria-modal": "true", "aria-label": "Sync sheets" },
      h2("div", { class: "cc-modal-title", text: "Sync sheets" }),
      h2("div", { class: "cc-modal-sub", text: `${name} is not the same everywhere. Which sheet is right?` }),
      h2("div", { class: "cc-sync-scroll" }, table),
      notes ? h2("div", { class: "cc-modal-sub cc-sync-notes", text: notes }) : null,
      h2("div", { class: "cc-modal-choices" }, toAll, toHere),
      h2("button", { type: "button", class: "cc-modal-cancel", text: "Cancel", onClick: () => close(null) })
    );
    const overlayEl = h2("div", { class: "cc-modal-overlay", onClick: (event) => {
      if (event.target === overlayEl) close(null);
    } }, box);
    document.querySelector(".cc-sync")?.parentElement.remove();
    show();
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlayEl);
    box.querySelector("input:checked")?.focus({ preventScroll: true });
  });
}
var asking = false;
async function syncSheets(sheet) {
  if (asking) return;
  asking = true;
  const { app: here, notify } = sheet;
  try {
    const state2 = await sheet.read();
    const sheets = sheetsIn(state2, here, sheet.playNow());
    if (sheets.length < 2) {
      const others = Object.keys(SHEETS).filter((app) => app !== here).map((app) => SHEETS[app]).join(" or ");
      notify(`Nothing to sync with yet. Open ${sheet.name} once on ${others}, signed in to the same account.`, "info");
      return;
    }
    const rows = differences(sheets);
    if (!rows.length) {
      notify(`${sheet.name} is the same on ${sheets.map((s) => SHEETS[s.app]).join(" and ")}.`, "success");
      return;
    }
    const answer = await askWhich(sheet.h, sheet.name, here, sheets, rows);
    if (!answer) return;
    const mine = answer.from === here;
    const play = { ...mine ? sheet.playNow() : sheets.find((s) => s.app === answer.from).play };
    delete play.synced;
    const last = sharedIn(state2)?.at || 0;
    const at = answer.all ? Math.max(Date.now(), last + 1) : last;
    if (answer.all) await sheet.share({ at, from: answer.from, play });
    await sheet.take(mine ? null : play, at);
    notify(answer.all ? `Every sheet now follows ${SHEETS[answer.from]}. Open ones change within about ten seconds, the others when they are opened.` : `This sheet now has what ${SHEETS[answer.from]} has.`, "success");
  } catch (error) {
    console.warn("Could not sync the sheets:", error);
    notify(`Could not sync: ${error.message}`, "error");
  } finally {
    asking = false;
  }
}

// src/common/ir-align.js
var d20 = (bonus) => `1d20${bonus >= 0 ? "+" : ""}${bonus}`;
var modeOf2 = ({ advantage, fail }) => advantage || fail ? { advantage: advantage || 0, fail: !!fail } : null;
var rollOf = ({ formula, type, scaling }) => ({
  formula,
  damage: formula,
  type: type || "",
  damageType: type || "",
  name: "",
  ...scaling ? { scaling } : {}
});
var isHealing = (roll) => /heal/i.test(roll.damageType);
function alignSpell(spell, entry, spellAttackBonus) {
  const told = spell.attackRoll === "use_spell_attack_bonus";
  const attackRoll = entry.attack ? d20(entry.attack.bonus) : told && typeof spellAttackBonus === "number" ? d20(spellAttackBonus) : told ? spell.attackRoll : "";
  const damageRolls = entry.damage.map(rollOf);
  return {
    ...spell,
    attackRoll,
    attackMode: entry.attack ? modeOf2(entry.attack) : null,
    damageRolls,
    damage: damageRolls[0]?.damage || "",
    damageType: damageRolls[0]?.damageType || "",
    isLifesteal: !!spell.isLifesteal && damageRolls.some(isHealing) && !damageRolls.every(isHealing),
    castWithoutSpellSlots: entry.spell?.castWithoutSpellSlots === true
  };
}
function alignAction(action, entry) {
  const [first, ...more] = entry.damage.map(rollOf);
  return {
    ...action,
    attackRoll: entry.attack ? d20(entry.attack.bonus) : "",
    attackMode: entry.attack ? modeOf2(entry.attack) : null,
    ...first ? { damage: first.damage, damageType: first.damageType } : {},
    // Rolled together with the first: a flaming sword's fire, say.
    ...more.length ? { moreDamage: more } : {}
  };
}
function barResources(ir) {
  return ir.attributes.filter((a) => a.type === "healthBar" && isPool(a)).map((a) => ({
    id: a.id,
    name: a.name,
    current: a.total - a.damage,
    max: a.total,
    reset: a.reset || "",
    variableName: a.variableName
  }));
}
function align(ir, { spells, actions, spellAttackBonus }) {
  const byId = new Map(ir.actions.map((a) => [a.id, a]));
  const each = (items, change) => items.map((item) => byId.has(item.id) ? change(item, byId.get(item.id)) : item);
  return {
    spells: each(spells, (spell, entry) => alignSpell(spell, entry, spellAttackBonus)),
    actions: each(actions, alignAction)
  };
}

// src/common/log.js
var FLAG = "carmaclouds_debug";
function readLocal() {
  try {
    return globalThis.localStorage?.getItem(FLAG) === "on";
  } catch {
    return false;
  }
}
var enabled = readLocal();
try {
  const storage = (globalThis.browser ?? globalThis.chrome)?.storage?.local;
  storage?.get(FLAG)?.then?.((saved) => {
    if (saved?.[FLAG] === "on") enabled = true;
  }, () => {
  });
} catch {
}
function debugLog(...args) {
  if (enabled) console.log(...args);
}

// src/common/safe-math.js
var FUNCTIONS = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  min: Math.min,
  max: Math.max
};
function tokenize(text) {
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(?:Math\.)?(floor|ceil|round|abs|min|max)\b|([-+*/(),]))/gy;
  let match2;
  let end = 0;
  while ((match2 = pattern.exec(text)) !== null && match2[0] !== "") {
    if (match2[1] !== void 0) tokens.push({ type: "number", value: Number(match2[1]) });
    else if (match2[2] !== void 0) tokens.push({ type: "function", value: match2[2] });
    else tokens.push({ type: match2[3] });
    end = pattern.lastIndex;
  }
  return text.slice(end).trim() === "" ? tokens : null;
}
function evaluateArithmetic(text) {
  if (typeof text !== "string" || text.trim() === "") return null;
  const tokens = tokenize(text);
  if (!tokens) return null;
  let i = 0;
  const peek = () => tokens[i]?.type;
  const fail = () => {
    throw new Error("not arithmetic");
  };
  const expect = (type) => peek() === type ? tokens[i++] : fail();
  function expression() {
    let value = term();
    while (peek() === "+" || peek() === "-") value = tokens[i++].type === "+" ? value + term() : value - term();
    return value;
  }
  function term() {
    let value = factor();
    while (peek() === "*" || peek() === "/") value = tokens[i++].type === "*" ? value * factor() : value / factor();
    return value;
  }
  function factor() {
    const token = tokens[i++] || fail();
    if (token.type === "-") return -factor();
    if (token.type === "+") return factor();
    if (token.type === "number") return token.value;
    if (token.type === "(") {
      const value = expression();
      expect(")");
      return value;
    }
    if (token.type === "function") {
      expect("(");
      const args = [expression()];
      while (peek() === ",") {
        i++;
        args.push(expression());
      }
      expect(")");
      return FUNCTIONS[token.value](...args);
    }
    return fail();
  }
  try {
    const value = expression();
    return i === tokens.length && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}
function simplifyBetweenDice(piece) {
  const match2 = /^(\s*[-+*/]\s*)?([\s\S]*?)(\s*[-+*/]\s*)?$/.exec(piece);
  const [, lead = "", middle, trail = ""] = match2;
  const value = evaluateArithmetic(middle);
  return value === null ? piece : `${lead.trim()}${value}${trail.trim()}`;
}

// src/content/dicecloud-extraction.js
var STANDARD_VARS = {
  abilities: ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"],
  abilityMods: ["strengthMod", "dexterityMod", "constitutionMod", "intelligenceMod", "wisdomMod", "charismaMod"],
  saves: ["strengthSave", "dexteritySave", "constitutionSave", "intelligenceSave", "wisdomSave", "charismaSave"],
  skills: [
    "acrobatics",
    "animalHandling",
    "arcana",
    "athletics",
    "deception",
    "history",
    "insight",
    "intimidation",
    "investigation",
    "medicine",
    "nature",
    "perception",
    "performance",
    "persuasion",
    "religion",
    "sleightOfHand",
    "stealth",
    "survival"
  ],
  combat: ["armorClass", "hitPoints", "speed", "initiative", "proficiencyBonus"]
};
function numberOf(field2) {
  if (typeof field2 === "number") return Number.isFinite(field2) ? field2 : void 0;
  if (field2 && typeof field2 === "object") return numberOf(field2.value ?? field2.total);
  const n = Number(field2);
  return field2 !== "" && field2 != null && Number.isFinite(n) ? n : void 0;
}
function attackFormula(roll) {
  const text = String(roll ?? "").trim();
  if (!text || /d20/i.test(text) || !/^[+-]?\s*\d+$/.test(text)) return text;
  const bonus = parseInt(text.replace(/\s/g, ""), 10);
  return bonus >= 0 ? `1d20+${bonus}` : `1d20${bonus}`;
}
function spellComponents(spell) {
  if (typeof spell.components === "string" && spell.components) return spell.components;
  const parts = [];
  if (spell.verbal) parts.push("V");
  if (spell.somatic) parts.push("S");
  if (spell.material) parts.push(typeof spell.material === "string" ? `M (${spell.material})` : "M");
  return parts.join(", ");
}
var ACTION_TYPES = { action: "action", bonus: "bonus", reaction: "reaction", free: "free", long: "action", event: "free" };
function extractHitDice(properties, variables, className, level) {
  const normDie = (s) => {
    const m = String(s ?? "").match(/d?\s*(\d+)/i);
    return m ? `d${m[1]}` : null;
  };
  const pools = (properties || []).filter((p) => p && p.type === "attribute" && p.attributeType === "hitDice" && !/wildshape/i.test(p.variableName || "") && isValidProperty(p));
  if (pools.length > 0) {
    let current = 0;
    let max = 0;
    for (const p of pools) {
      current += numberOf(p.value) ?? 0;
      max += numberOf(p.total) ?? numberOf(p.value) ?? 0;
    }
    const biggest = pools.slice().sort((a, b) => (numberOf(normDie(b.hitDiceSize)?.slice(1)) || 0) - (numberOf(normDie(a.hitDiceSize)?.slice(1)) || 0))[0];
    return {
      current,
      max,
      type: normDie(biggest.hitDiceSize) || normDie(biggest.name) || "d8",
      pools: pools.map((p) => ({ type: normDie(p.hitDiceSize) || "d8", current: numberOf(p.value) ?? 0, max: numberOf(p.total) ?? 0 }))
    };
  }
  const classLower = (className || "").toLowerCase();
  const hitDieMap = {
    barbarian: 12,
    fighter: 10,
    paladin: 10,
    ranger: 10,
    bard: 8,
    cleric: 8,
    druid: 8,
    monk: 8,
    rogue: 8,
    warlock: 8,
    artificer: 8,
    sorcerer: 6,
    wizard: 6
  };
  let hitDieType = 8;
  for (const [cls, die] of Object.entries(hitDieMap)) {
    if (classLower.includes(cls)) {
      hitDieType = die;
      break;
    }
  }
  const used = numberOf(variables?.hitDiceUsed) ?? 0;
  return { current: Math.max(0, (level || 1) - used), max: level || 1, type: `d${hitDieType}` };
}
function extractOtherVariables(variables) {
  const out = {};
  for (const [name, variable] of Object.entries(variables || {})) {
    if (name.startsWith("_")) continue;
    const value = variable && typeof variable === "object" ? variable.value : variable;
    if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") out[name] = value;
  }
  for (const [name, variable] of Object.entries(variables || {})) {
    const spendable = ["resource", "healthBar", "hitDice", "spellSlot"].includes(variable?.attributeType);
    const total = numberOf(variable?.total);
    if (spendable && total !== void 0 && out[`${name}Max`] === void 0) out[`${name}Max`] = total;
  }
  return out;
}
function extractDamageMultipliers(properties) {
  const result = { resistances: [], immunities: [], vulnerabilities: [] };
  for (const p of properties || []) {
    if (!p || p.type !== "damageMultiplier" || !isValidProperty(p) || !Array.isArray(p.damageTypes)) continue;
    const list = p.value === 0 ? result.immunities : p.value === 0.5 ? result.resistances : p.value === 2 ? result.vulnerabilities : null;
    if (!list) continue;
    for (const type of p.damageTypes) if (type && !list.includes(type)) list.push(type);
  }
  return result;
}
function extractProficiencies(properties) {
  const kinds = { language: "languages", armor: "armor", weapon: "weapons", tool: "tools" };
  const result = { languages: [], armor: [], weapons: [], tools: [] };
  for (const p of properties || []) {
    const key = p && p.type === "skill" && kinds[p.skillType];
    if (!key || !p.name || !isValidProperty(p)) continue;
    if ((numberOf(p.proficiency) ?? 1) <= 0) continue;
    if (!result[key].includes(p.name)) result[key].push(p.name);
  }
  return result;
}
function parentNamed(property, byId, types) {
  const ancestors = Array.isArray(property.ancestors) ? property.ancestors : [];
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const id = typeof ancestors[i] === "object" ? ancestors[i].id : ancestors[i];
    const parent = byId.get(id);
    if (parent && types.includes(parent.type)) return parent;
  }
  return null;
}
function isValidProperty(property) {
  if (!property) return false;
  if (property.inactive === true || property.disabled === true) return false;
  if (property.removed === true || property.soft_removed === true) return false;
  if (!property._id && !property.id) return false;
  return true;
}
function normalizeNameForDedupe(name) {
  if (!name) return "";
  return name.toLowerCase().trim().replace(/\b(a|an|the)\b/g, "").replace(/ing\b/g, "").replace(/dice/g, "die").replace(/ies\b/g, "y").replace(/s\b/g, "").replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}
var spellKind = (s) => JSON.stringify([s.level, s.castWithoutSpellSlots, s.uses, s.damage]);
var costsOf = (a) => [...a.resources?.attributesConsumed || [], ...a.resources?.itemsConsumed || []].map((c) => [c.variableName || c.itemId || c.tag, numberOf(c.quantity)]);
var actionKind = (a) => JSON.stringify([a.attackRoll, a.damage, a.moreDamage, a.uses, costsOf(a)]);
function deduplicateByName(items, kindOf = () => "") {
  const seen = /* @__PURE__ */ new Set();
  return items.filter((item) => {
    if (String(item.id || "").startsWith("custom-")) return true;
    const normalized = normalizeNameForDedupe(item.name) + kindOf(item);
    if (seen.has(normalized)) {
      return false;
    }
    seen.add(normalized);
    return true;
  });
}
var COIN_DENOMINATIONS = { copper: "cp", silver: "sp", electrum: "ep", gold: "gp", platinum: "pp" };
function coinDenomination(name) {
  const m = String(name || "").trim().match(/^(copper|silver|electrum|gold|platinum)\s+pieces?\b/i);
  return m ? COIN_DENOMINATIONS[m[1].toLowerCase()] : null;
}
function extractCurrency(properties) {
  const currency = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  if (!Array.isArray(properties)) return currency;
  for (const p of properties) {
    if (!p || p.type !== "item") continue;
    const denom = coinDenomination(p.name);
    if (!denom) continue;
    const qty = typeof p.quantity === "number" ? p.quantity : Number(p.quantity) || 0;
    currency[denom] += qty;
  }
  return currency;
}
function extractBackground(properties) {
  if (!Array.isArray(properties)) return "";
  const slot = properties.find((p) => p && p.type === "propertySlot" && (p.name === "Background" || Array.isArray(p.tags) && p.tags.includes("backgroundSlot")));
  if (!slot || !slot._id) return "";
  const fillers = properties.filter((p) => p && p.type === "folder" && p.parent && p.parent.id === slot._id);
  const filler = fillers.find((p) => Array.isArray(p.tags) && p.tags.includes("background")) || fillers[0];
  return filler && filler.name ? String(filler.name).trim() : "";
}
function evaluateConditionals(text, variables = {}) {
  if (!text || typeof text !== "string") return text;
  const conditionalPattern = /\[([^\[\]]+)\s*\?\s*"([^"]*)"\s*:\s*"([^"]*)"\]/g;
  let result = text;
  let match2;
  while ((match2 = conditionalPattern.exec(text)) !== null) {
    const fullMatch = match2[0];
    const condition = match2[1].trim();
    const trueText = match2[2];
    const falseText = match2[3];
    let shouldShow = false;
    const comparisonMatch = condition.match(/^(\w+)\s*(>|<|>=|<=|==|!=)\s*(.+)$/);
    if (comparisonMatch) {
      const varName = comparisonMatch[1];
      const operator = comparisonMatch[2];
      const compareValue = comparisonMatch[3].trim();
      let varValue = variables[varName];
      if (varValue === void 0) {
        varValue = variables[varName.toLowerCase()];
      }
      const numVarValue = parseFloat(varValue);
      const numCompareValue = parseFloat(compareValue);
      if (!isNaN(numVarValue) && !isNaN(numCompareValue)) {
        switch (operator) {
          case ">":
            shouldShow = numVarValue > numCompareValue;
            break;
          case "<":
            shouldShow = numVarValue < numCompareValue;
            break;
          case ">=":
            shouldShow = numVarValue >= numCompareValue;
            break;
          case "<=":
            shouldShow = numVarValue <= numCompareValue;
            break;
          case "==":
            shouldShow = numVarValue === numCompareValue;
            break;
          case "!=":
            shouldShow = numVarValue !== numCompareValue;
            break;
        }
      } else {
        switch (operator) {
          case "==":
            shouldShow = varValue == compareValue;
            break;
          case "!=":
            shouldShow = varValue != compareValue;
            break;
        }
      }
    } else {
      const varName = condition;
      let varValue = variables[varName];
      if (varValue === void 0) {
        varValue = variables[varName.toLowerCase()];
      }
      shouldShow = !!(varValue && varValue !== 0 && varValue !== "0" && varValue !== false);
    }
    result = result.replace(fullMatch, shouldShow ? trueText : falseText);
  }
  return result;
}
function evaluateDamageFormula(formula, variables = {}) {
  if (!formula || typeof formula !== "string") return formula;
  let result = formula;
  const getVar = (name) => {
    if (!name) return void 0;
    let v = variables[name];
    if (v === void 0) v = variables[name.toLowerCase()];
    if (v === void 0) return void 0;
    if (v !== null && typeof v === "object") return v.value ?? v.total ?? void 0;
    return v;
  };
  const variablePattern = /\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
  result = result.replace(variablePattern, (match2, varName) => {
    if (varName === "d" || varName === "D") return match2;
    if (["floor", "ceil", "round", "abs", "min", "max"].includes(varName.toLowerCase())) {
      return match2;
    }
    const value = getVar(varName);
    if (value !== void 0) {
      const numValue = parseFloat(value);
      return isNaN(numValue) ? match2 : String(numValue);
    }
    return match2;
  });
  try {
    if (/[\(\)\+\-\*\/]/.test(result)) {
      let evalFormula = result.replace(/\bfloor\s*\(/gi, "Math.floor(").replace(/\bceil\s*\(/gi, "Math.ceil(").replace(/\bround\s*\(/gi, "Math.round(").replace(/\babs\s*\(/gi, "Math.abs(").replace(/\bmin\s*\(/gi, "Math.min(").replace(/\bmax\s*\(/gi, "Math.max(");
      const diceParts = [];
      evalFormula = evalFormula.replace(/(\d+)d(\d+)/gi, (match2) => {
        diceParts.push(match2);
        return `__DICE${diceParts.length - 1}__`;
      });
      const parts = evalFormula.split(/(__DICE\d+__)/);
      const evaluatedParts = parts.map((part) => {
        if (part.startsWith("__DICE")) {
          const index = parseInt(part.match(/\d+/)[0]);
          return diceParts[index];
        }
        return simplifyBetweenDice(part);
      });
      result = evaluatedParts.join("");
    }
  } catch (e) {
    console.warn("Failed to evaluate damage formula:", formula, e);
  }
  result = result.replace(/\)\s*d\s*s/gi, "d10").replace(/\(\s*\)/g, "").replace(/\+\s*\+/g, "+").replace(/\s+/g, " ").trim();
  return result;
}
function evalArith2(expr) {
  if (typeof expr !== "string" || !/^[\d+\-*/.\s]+$/.test(expr)) return null;
  const tokens = expr.replace(/\s+/g, "").match(/\d+\.?\d*|[+\-*/]/g);
  if (!tokens || tokens.length === 0) return null;
  const terms = [parseFloat(tokens[0])];
  if (isNaN(terms[0])) return null;
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const n = parseFloat(tokens[i + 1]);
    if (isNaN(n)) return null;
    if (op === "*") terms[terms.length - 1] *= n;
    else if (op === "/") terms[terms.length - 1] /= n;
    else if (op === "+") terms.push(n);
    else if (op === "-") terms.push(-n);
    else return null;
  }
  const sum = terms.reduce((a, b) => a + b, 0);
  return isFinite(sum) ? sum : null;
}
function bestFormula(obj) {
  if (obj == null) return "";
  if (typeof obj === "string") return obj;
  if (typeof obj === "number") return String(obj);
  const val = obj.value;
  const calc2 = obj.calculation;
  if (typeof val === "number") return String(val);
  if (typeof val === "string" && val && !/[\[\]]/.test(val) && /^[0-9dD+\-*/(). ]+$/.test(val.replace(/\s/g, ""))) {
    return val;
  }
  return calc2 || (typeof val === "string" ? val : "");
}
function buildRollVarMap(properties) {
  const map = {};
  for (const p of properties || []) {
    if (!p) continue;
    if (p.type === "roll" && p.variableName && p.roll) {
      const calc2 = bestFormula(p.roll);
      if (calc2) map[p.variableName] = calc2;
    }
  }
  return map;
}
function resolveDiceCloudScaling(formula, rollVarMap, slotLevel, depth = 0) {
  if (!formula || typeof formula !== "string" || depth > 6) return formula;
  let out = formula;
  out = out.replace(/\bslotLevel\b/g, String(slotLevel));
  out = out.replace(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g, (name) => {
    if (name === "d" || name === "D") return name;
    if (rollVarMap && Object.prototype.hasOwnProperty.call(rollVarMap, name)) {
      const sub = resolveDiceCloudScaling(rollVarMap[name], rollVarMap, slotLevel, depth + 1);
      return /[+\-]/.test(sub) ? `(${sub})` : sub;
    }
    return name;
  });
  out = out.replace(/\[\s*([^\[\]]+?)\s*\]\s*\[\s*(\d+)\s*\]/g, (m, list, idx) => {
    const arr = list.split(",").map((s) => s.trim());
    const i = parseInt(idx, 10) - 1;
    return i >= 0 && i < arr.length ? arr[i] : m;
  });
  out = out.replace(/\(\s*([0-9+\-*/.\s]+?)\s*\)/g, (m, expr) => {
    const v = evalArith2(expr);
    return v !== null ? String(v) : m;
  });
  return out;
}
var PARSER_VERSION = 3;
function parseForRollCloud(rawData) {
  if (!rawData || !rawData.creature || !rawData.variables || !rawData.properties) {
    throw new Error("Invalid raw data format");
  }
  const { creature, variables, properties } = rawData;
  const rollVarMap = buildRollVarMap(properties);
  const characterName = creature.name || "";
  let race = "Unknown";
  let characterClass = "";
  let level = 0;
  const uniqueClasses = /* @__PURE__ */ new Set();
  let raceFound = false;
  for (const prop of properties) {
    if (!prop) continue;
    if (!raceFound && prop.type === "folder" && prop.name) {
      const commonRaces = ["half-elf", "half-orc", "dragonborn", "tiefling", "halfling", "human", "elf", "dwarf", "gnome", "orc", "goblin", "kobold", "warforged", "tabaxi", "kenku", "aarakocra", "genasi", "aasimar", "firbolg", "goliath", "triton", "yuan-ti", "tortle", "lizardfolk", "bugbear", "hobgoblin", "changeling", "shifter", "kalashtar"];
      const nameMatchesRace = commonRaces.some((r) => new RegExp(`\\b${r}\\b`, "i").test(prop.name));
      if (nameMatchesRace) {
        const parentDepth = prop.ancestors ? prop.ancestors.length : 0;
        if (parentDepth <= 2) {
          race = prop.name;
          raceFound = true;
        }
      }
    }
    if (!raceFound && (prop.type === "race" || prop.type === "species" || prop.type === "characterRace")) {
      if (prop.name) {
        race = prop.name;
        raceFound = true;
      }
    }
    if (!raceFound && prop.type === "constant" && prop.name && prop.name.toLowerCase() === "race") {
      if (prop.value) {
        race = prop.value;
        raceFound = true;
      }
    }
    if (prop.type === "class" && prop.name && isValidProperty(prop)) {
      const cleanName = prop.name.replace(/\s*\[Multiclass\]/i, "").trim();
      const normalizedClassName = cleanName.toLowerCase().trim();
      if (!uniqueClasses.has(normalizedClassName)) {
        uniqueClasses.add(normalizedClassName);
        characterClass = characterClass ? `${characterClass} / ${cleanName}` : cleanName;
      }
    }
    if (prop.type === "classLevel" && !prop.inactive && !prop.disabled) {
      level += 1;
    }
  }
  const levelVariable = numberOf(variables.level);
  if (levelVariable > 0) level = levelVariable;
  if (!raceFound && (!race || race === "Unknown")) {
    const raceVars = Object.keys(variables).filter(
      (key) => key.toLowerCase().includes("race") || key.toLowerCase().includes("species")
    );
    if (raceVars.length > 0) {
      raceVars.forEach((varName) => {
        debugLog(`parseForRollCloud: Raw data for "${varName}":`, variables[varName]);
      });
      const formatRaceName = (name) => {
        if (!name) return null;
        if (name.toLowerCase() === "custom" || name.toLowerCase() === "customlineage") {
          return "Custom Lineage";
        }
        let formatted = name.replace(/([a-z])([A-Z])/g, "$1 $2");
        formatted = formatted.split(" ").map(
          (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        ).join(" ");
        return formatted;
      };
      const extractRaceFromVarName = (varName) => {
        const raceName2 = varName.replace(/race$/i, "").replace(/^race$/i, "");
        if (raceName2 && raceName2 !== varName.toLowerCase()) {
          return raceName2.charAt(0).toUpperCase() + raceName2.slice(1);
        }
        return null;
      };
      let raceName = null;
      let subraceName = null;
      const subRaceVar = raceVars.find((key) => key.toLowerCase() === "subrace");
      if (subRaceVar) {
        const subRaceValue = variables[subRaceVar];
        if (typeof subRaceValue === "object" && subRaceValue !== null) {
          if (subRaceValue.name) {
            subraceName = formatRaceName(subRaceValue.name);
          } else if (subRaceValue.text) {
            subraceName = formatRaceName(subRaceValue.text);
          } else if (subRaceValue.value) {
            subraceName = formatRaceName(subRaceValue.value);
          }
        } else if (typeof subRaceValue === "string") {
          subraceName = formatRaceName(subRaceValue);
        }
      }
      const raceVar = raceVars.find((key) => key.toLowerCase() === "race");
      if (raceVar) {
        const raceValue = variables[raceVar];
        if (typeof raceValue === "object" && raceValue !== null) {
          if (raceValue.value && typeof raceValue.value === "object" && raceValue.value.value) {
            raceName = formatRaceName(raceValue.value.value);
          } else if (raceValue.value && typeof raceValue.value === "string") {
            raceName = formatRaceName(raceValue.value);
          } else if (raceValue.name) {
            raceName = formatRaceName(raceValue.name);
          } else if (raceValue.text) {
            raceName = formatRaceName(raceValue.text);
          }
        } else if (typeof raceValue === "string") {
          raceName = formatRaceName(raceValue);
        }
      }
      if (!raceName) {
        for (const varName of raceVars) {
          const varValue = variables[varName];
          if (typeof varValue === "object" && varValue !== null && varValue.value === true) {
            const extracted = extractRaceFromVarName(varName);
            if (extracted) {
              raceName = extracted;
              break;
            }
          }
        }
      }
      if (raceName && subraceName) {
        race = `${raceName} - ${subraceName}`;
      } else if (subraceName) {
        race = subraceName;
      } else if (raceName) {
        race = raceName;
      }
    }
  }
  const attributes = {};
  STANDARD_VARS.abilities.forEach((ability) => {
    attributes[ability] = variables[ability]?.total || variables[ability]?.value || 10;
  });
  const attributeMods = {};
  Object.keys(attributes).forEach((attr) => {
    attributeMods[attr] = Math.floor((attributes[attr] - 10) / 2);
  });
  const saves = {};
  STANDARD_VARS.saves.forEach((save) => {
    if (variables[save]) {
      const abilityName = save.replace("Save", "");
      saves[abilityName] = variables[save].total || variables[save].value || 0;
    }
  });
  const skills = {};
  STANDARD_VARS.skills.forEach((skill) => {
    if (variables[skill]) {
      skills[skill] = variables[skill].total || variables[skill].value || 0;
    }
  });
  const rollModes = {};
  [...STANDARD_VARS.abilities, ...STANDARD_VARS.saves, ...STANDARD_VARS.skills].forEach((name) => {
    const v = variables[name];
    if (!v || typeof v !== "object") return;
    const advantage = Math.sign(numberOf(v.advantage) ?? 0);
    const fail = numberOf(v.fail) ?? 0;
    const notes = (Array.isArray(v.conditionalBenefits) ? v.conditionalBenefits : []).map((n) => typeof n === "string" ? n : n?.value ?? n?.text ?? "").filter((n) => typeof n === "string" && n.trim());
    if (advantage || fail || notes.length) rollModes[name] = { advantage, fail, notes };
  });
  const calculateAC = () => {
    const extractNumeric = (val) => {
      if (val === null || val === void 0) return null;
      if (typeof val === "number" && !isNaN(val)) return val;
      if (typeof val === "string") {
        const parsed2 = parseFloat(val);
        return isNaN(parsed2) ? null : parsed2;
      }
      if (typeof val === "object") {
        if (val.total !== void 0 && typeof val.total === "number") return val.total;
        if (val.value !== void 0 && typeof val.value === "number") return val.value;
      }
      return null;
    };
    const statNamed = (name) => properties.some((p) => p?.type === "attribute" && p.variableName === name && isValidProperty(p) && !p.inactive && !p.overridden);
    const armor = numberOf(variables.armor);
    const armorClass = numberOf(variables.armorClass);
    if (armorClass && statNamed("armorClass")) return armorClass;
    if (armor) return armor;
    if (armorClass) return armorClass;
    if (creature.denormalizedStats) {
      const tryKeys = ["armorClass", "ac", "armor"];
      for (const k of tryKeys) {
        if (creature.denormalizedStats.hasOwnProperty(k)) {
          const num4 = extractNumeric(creature.denormalizedStats[k]);
          if (num4 !== null) return num4;
        }
      }
    }
    const varNamesToCheck = ["armor", "armorClass", "armor_class", "ac", "acTotal"];
    for (const vn of varNamesToCheck) {
      if (variables.hasOwnProperty(vn)) {
        const candidate = extractNumeric(variables[vn]?.total ?? variables[vn]?.value ?? variables[vn]);
        if (candidate !== null) return candidate;
      }
    }
    let baseAC = 10;
    let armorAC = null;
    const acBonuses = [];
    properties.forEach((prop) => {
      if (prop.inactive || prop.disabled) return;
      const hasArmorStat = prop.stat === "armor" || Array.isArray(prop.stats) && prop.stats.includes("armor");
      if (hasArmorStat) {
        let amount = typeof prop.amount === "number" ? prop.amount : parseFloat(prop.amount);
        if (!isNaN(amount)) {
          const operation = prop.operation || "";
          if (operation === "base" || operation === "Base value") {
            if (armorAC === null || amount > armorAC) armorAC = amount;
          } else if (operation === "add" || operation === "Add") {
            acBonuses.push({ name: prop.name, amount });
          }
        }
      }
    });
    let finalAC = armorAC !== null ? armorAC : baseAC;
    acBonuses.forEach((bonus) => finalAC += bonus.amount);
    return finalAC;
  };
  const extractText = (field2) => {
    if (!field2) return "";
    let text = "";
    if (typeof field2 === "string") {
      text = field2;
    } else if (typeof field2 === "object") {
      text = typeof field2.value === "string" && field2.value.trim() ? field2.value : field2.text || "";
    }
    return evaluateConditionals(text, variables).replace(/\*\*/g, "");
  };
  const byId = new Map(properties.filter(Boolean).map((p) => [p._id, p]));
  const spells = properties.filter((p) => p.type === "spell" && isValidProperty(p)).map((spell) => {
    const spellChildren = properties.filter((p) => {
      if (p.type !== "roll" && p.type !== "damage" && p.type !== "attack") return false;
      if (p.ancestors && Array.isArray(p.ancestors)) {
        return p.ancestors.some((ancestor) => {
          const ancestorId = typeof ancestor === "object" ? ancestor.id : ancestor;
          return ancestorId === spell._id;
        });
      }
      return false;
    });
    let attackRoll = spell.attackRoll ? bestFormula(spell.attackRoll) : "";
    const attackChild = spellChildren.find((c) => c.type === "attack" || c.type === "roll" && c.name && c.name.toLowerCase().includes("attack"));
    if (!attackRoll && attackChild && attackChild.roll) {
      attackRoll = bestFormula(attackChild.roll) || "use_spell_attack_bonus";
    }
    if (!attackRoll) {
      const spellDescription = extractText(spell.description).toLowerCase();
      const spellSummary = extractText(spell.summary).toLowerCase();
      const fullText = `${spellDescription} ${spellSummary}`;
      const hasSpellAttack = /\b(ranged spell attack|melee spell attack|spell attack roll)\b/.test(fullText);
      if (hasSpellAttack) {
        attackRoll = "use_spell_attack_bonus";
        debugLog(`Detected spell attack in description for "${spell.name}", using spell attack bonus`);
      }
    }
    if (attackRoll && attackRoll !== "use_spell_attack_bonus") {
      attackRoll = attackFormula(evaluateDamageFormula(resolveDiceCloudScaling(attackRoll, rollVarMap, spell.level || 1), variables));
    }
    const damageRolls = [];
    spellChildren.filter((c) => c.type === "damage" || c.type === "roll" && c.name && (c.name.toLowerCase().includes("damage") || c.name.toLowerCase().includes("heal"))).forEach((damageChild2) => {
      let formula = "";
      if (damageChild2.amount) {
        if (typeof damageChild2.amount === "string") {
          formula = damageChild2.amount;
        } else if (typeof damageChild2.amount === "object") {
          formula = bestFormula(damageChild2.amount);
        }
      } else if (damageChild2.roll) {
        if (typeof damageChild2.roll === "string") {
          formula = damageChild2.roll;
        } else if (typeof damageChild2.roll === "object") {
          formula = bestFormula(damageChild2.roll);
        }
      } else if (damageChild2.damage) {
        if (typeof damageChild2.damage === "string") {
          formula = damageChild2.damage;
        } else if (typeof damageChild2.damage === "object") {
          formula = bestFormula(damageChild2.damage);
        }
      }
      if (formula) {
        const evaluatedFormula = evaluateDamageFormula(resolveDiceCloudScaling(formula, rollVarMap, spell.level || 1), variables);
        damageRolls.push({
          formula: evaluatedFormula,
          type: damageChild2.damageType || "",
          name: damageChild2.name || ""
        });
      }
    });
    const damage = damageRolls.length > 0 ? damageRolls[0].formula : "";
    const damageType = damageRolls.length > 0 ? damageRolls[0].type : "";
    let spellType = "utility";
    if (damageRolls.length > 0) {
      const hasHealingRoll = damageRolls.some(
        (roll) => roll.name.toLowerCase().includes("heal") || roll.type.toLowerCase().includes("heal")
      );
      const spellName = (spell.name || "").toLowerCase();
      const hasHealingName = spellName.includes("heal") || spellName.includes("cure") || spellName.includes("regenerat") || spellName.includes("revivif") || spellName.includes("restoration") || spellName.includes("raise") || spellName.includes("resurrect");
      const spellDesc = extractText(spell.description).toLowerCase();
      const hasHealingDesc = spellDesc.includes("regain") && spellDesc.includes("hit point");
      spellType = hasHealingRoll || hasHealingName || hasHealingDesc ? "healing" : "damage";
    }
    let isLifesteal = false;
    if (damageRolls.length >= 2) {
      const hasDamageRoll = damageRolls.some(
        (roll) => roll.type && roll.type.toLowerCase() !== "healing"
      );
      const hasHealingRoll = damageRolls.some(
        (roll) => roll.type && roll.type.toLowerCase() === "healing"
      );
      const spellName = (spell.name || "").toLowerCase();
      const spellDesc = extractText(spell.description).toLowerCase();
      const isVampiric = spellName.includes("vampiric") || spellDesc.includes("regain") && spellDesc.includes("damage");
      isLifesteal = hasDamageRoll && hasHealingRoll && isVampiric;
    }
    return {
      id: spell._id,
      name: spell.name || "Unnamed Spell",
      level: spell.level || 0,
      school: spell.school || "",
      spellType,
      castingTime: spell.castingTime || "",
      range: spell.range || "",
      components: spellComponents(spell),
      verbal: !!spell.verbal,
      somatic: !!spell.somatic,
      material: typeof spell.material === "string" ? spell.material : "",
      actionType: ACTION_TYPES[spell.actionType] || "action",
      castWithoutSpellSlots: spell.castWithoutSpellSlots === true,
      uses: numberOf(spell.uses) || 0,
      usesUsed: spell.usesUsed || 0,
      reset: spell.reset || "",
      resources: spell.resources || {},
      source: parentNamed(spell, byId, ["spellList", "item", "class", "feature"])?.name || "",
      duration: spell.duration || "",
      description: extractText(spell.description),
      summary: extractText(spell.summary),
      ritual: spell.ritual || false,
      concentration: spell.concentration || false,
      prepared: spell.prepared !== false,
      alwaysPrepared: spell.alwaysPrepared || false,
      attackRoll,
      damage,
      damageType,
      damageRolls,
      isLifesteal
    };
  });
  const actions = properties.filter((p) => (p.type === "action" || p.type === "attack") && p.name && isValidProperty(p)).map((action) => {
    const actionChildren = properties.filter((p) => {
      if (p.type !== "roll" && p.type !== "damage" && p.type !== "attack") return false;
      if (p.ancestors && Array.isArray(p.ancestors)) {
        return p.ancestors.some((ancestor) => {
          const ancestorId = typeof ancestor === "object" ? ancestor.id : ancestor;
          return ancestorId === action._id;
        });
      }
      return false;
    });
    let attackRoll = "";
    let attackCalc = null;
    if (action.attackRoll) {
      attackCalc = action.attackRoll;
      attackRoll = bestFormula(action.attackRoll);
    } else if (action.type === "attack" && action.roll) {
      attackCalc = action.roll;
      attackRoll = bestFormula(action.roll);
    } else {
      const attackChild = actionChildren.find((c) => c.type === "attack" || c.type === "roll" && c.name && c.name.toLowerCase().includes("attack"));
      if (attackChild && attackChild.roll) {
        attackCalc = attackChild.roll;
        attackRoll = bestFormula(attackChild.roll);
      }
    }
    if (attackRoll) {
      attackRoll = attackFormula(evaluateDamageFormula(resolveDiceCloudScaling(attackRoll, rollVarMap, 1), variables));
    }
    let damage = "";
    let damageType = "";
    if (action.damage) {
      damage = bestFormula(action.damage);
    } else {
      const damageChild2 = actionChildren.find((c) => c.type === "damage" || c.type === "roll" && c.name && c.name.toLowerCase().includes("damage"));
      if (damageChild2) {
        if (damageChild2.amount) {
          if (typeof damageChild2.amount === "string") {
            damage = damageChild2.amount;
          } else if (typeof damageChild2.amount === "object") {
            damage = bestFormula(damageChild2.amount);
          }
        } else if (damageChild2.roll) {
          if (typeof damageChild2.roll === "string") {
            damage = damageChild2.roll;
          } else if (typeof damageChild2.roll === "object") {
            damage = bestFormula(damageChild2.roll);
          }
        } else if (damageChild2.damage) {
          if (typeof damageChild2.damage === "string") {
            damage = damageChild2.damage;
          } else if (typeof damageChild2.damage === "object") {
            damage = bestFormula(damageChild2.damage);
          }
        }
        if (damageChild2.damageType) {
          damageType = damageChild2.damageType;
        }
      }
    }
    if (damage) {
      damage = evaluateDamageFormula(resolveDiceCloudScaling(damage, rollVarMap, 1), variables);
    }
    if (!damageType && action.damageType) {
      damageType = action.damageType;
    }
    let actionType = "action";
    const tags = action.tags || [];
    const nameLower = (action.name || "").toLowerCase();
    const summaryLower = extractText(action.summary).toLowerCase();
    if (ACTION_TYPES[action.actionType] && action.actionType !== "action") {
      actionType = ACTION_TYPES[action.actionType];
    } else if (tags.some((t) => typeof t === "string" && t.toLowerCase().includes("bonus"))) {
      actionType = "bonus";
    } else if (tags.some((t) => typeof t === "string" && t.toLowerCase().includes("reaction"))) {
      actionType = "reaction";
    } else if (tags.some((t) => typeof t === "string" && t.toLowerCase().includes("free"))) {
      actionType = "free";
    } else if (tags.some((t) => typeof t === "string" && (t.toLowerCase().includes("legendary") || t.toLowerCase().includes("lair")))) {
      actionType = "free";
    } else if (tags.some((t) => typeof t === "string" && t.toLowerCase().includes("attack"))) {
      actionType = "action";
    } else if (nameLower.includes("bonus action") || summaryLower.includes("bonus action")) {
      actionType = "bonus";
    } else if (nameLower.includes("reaction") || summaryLower.includes("reaction")) {
      actionType = "reaction";
    } else if (nameLower.includes("free action") || summaryLower.includes("free action")) {
      actionType = "free";
    } else if (attackRoll || damage) {
      actionType = "action";
    }
    return {
      id: action._id,
      name: action.name,
      actionType,
      description: extractText(action.description),
      summary: extractText(action.summary),
      attackRoll,
      // Advantage, disadvantage or failing that effects aimed at this attack give it.
      attackMode: calcRollMode(attackCalc),
      damage,
      damageType,
      uses: numberOf(action.uses) || 0,
      usesUsed: action.usesUsed || 0,
      reset: action.reset || "",
      resources: action.resources || {},
      tags: action.tags || [],
      source: parentNamed(action, byId, ["item", "class", "feature"])?.name || ""
    };
  });
  const spellSlots = {};
  const slotRanks = {};
  debugLog("Parsing spell slots...");
  debugLog("Available slot variables:", Object.keys(variables).filter((k) => k.toLowerCase().includes("slot")));
  const spellSlotProps = properties.filter((p) => p.type === "attribute" && p.attributeType === "spellSlot");
  debugLog("spellSlot properties:", spellSlotProps);
  for (const prop of spellSlotProps) {
    const level2 = numberOf(prop.spellSlotLevel) || prop.level || parseInt((prop.variableName || "").replace(/\D/g, ""), 10);
    if (prop.variableName === "pactSlot" || Array.isArray(prop.tags) && prop.tags.includes("pactSpellSlot")) continue;
    if (level2 >= 1 && level2 <= 9) {
      const slots = { current: prop.value ?? prop.total ?? 0, max: prop.total ?? prop.value ?? 0 };
      const rank = [isValidProperty(prop) ? 1 : 0, /^slotLevel\d$/.test(prop.variableName || "") ? 1 : 0, slots.max];
      const other = slotRanks[level2];
      const difference = other ? rank.map((r, i) => r - other[i]).find((d) => d !== 0) : 1;
      if (!(difference > 0)) continue;
      slotRanks[level2] = rank;
      spellSlots[`level${level2}`] = slots;
    }
  }
  for (let level2 = 1; level2 <= 9; level2++) {
    if (spellSlots[`level${level2}`]) continue;
    const slotVar = variables[`slotLevel${level2}`] || variables[`spellSlot${level2}`];
    if (slotVar) {
      const current = slotVar.value ?? 0;
      const max = slotVar.total ?? slotVar.max ?? slotVar.value ?? 0;
      debugLog(`Level ${level2} spell slots (variable fallback):`, { current, max, slotVar });
      spellSlots[`level${level2}`] = { current, max };
    }
  }
  const numOf2 = (v) => {
    if (v == null) return void 0;
    if (typeof v === "number") return v;
    if (typeof v === "object") return v.value ?? v.total ?? void 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : void 0;
  };
  const pactProp = spellSlotProps.find((p) => p.variableName === "pactSlot" || Array.isArray(p.tags) && p.tags.includes("pactSpellSlot"));
  const pactMax = (pactProp && (pactProp.total ?? pactProp.value)) ?? numOf2(variables.pactSlot);
  if (pactMax && pactMax > 0) {
    const pactCurrent = (pactProp && (pactProp.value ?? pactProp.total)) ?? numOf2(variables.pactSlot) ?? pactMax;
    const pactLevel = numOf2(variables.pactSlotLevelVisible) ?? numOf2(variables.pactSlotLevel) ?? numOf2(variables.pactCasterLevel) ?? 1;
    spellSlots.pactMagicSlots = pactCurrent;
    spellSlots.pactMagicSlotsMax = pactMax;
    spellSlots.pactMagicSlotLevel = pactLevel;
    debugLog(`Pact Magic: ${pactCurrent}/${pactMax} at level ${pactLevel}`);
  }
  debugLog("Final spell slots:", spellSlots);
  const resources = properties.filter((p) => (p.type === "resource" || p.type === "attribute" && p.attributeType === "resource") && isValidProperty(p)).map((resource) => ({
    id: resource._id,
    name: resource.name || "Unnamed Resource",
    current: resource.value || resource.currentValue || 0,
    max: resource.total || resource.max || 0,
    reset: resource.reset || "",
    variableName: resource.variableName || resource.varName || ""
  }));
  const weighsNothing = (item) => item.type === "container" && !item.carried || (item.ancestors || []).map((a) => byId.get(typeof a === "object" ? a.id : a)).some((c) => c?.type === "container" && (!c.carried || c.contentsWeightless));
  const inventory = properties.filter((p) => (p.type === "item" || p.type === "equipment" || p.type === "container") && isValidProperty(p)).map((item) => ({
    id: item._id,
    name: item.name || "Unnamed Item",
    quantity: item.quantity ?? 1,
    weight: item.weight || 0,
    value: item.value || 0,
    description: extractText(item.description),
    summary: extractText(item.summary),
    // Not carried, or in something that carries it weightlessly (a bag of holding)
    ...weighsNothing(item) ? { uncounted: true } : {},
    equipped: item.equipped || false,
    attuned: item.attuned || false,
    requiresAttunement: item.requiresAttunement || false
  }));
  const triggers = properties.filter((p) => p.type === "trigger" && isValidProperty(p)).map((trigger) => {
    debugLog("Found trigger:", {
      name: trigger.name,
      condition: trigger.condition,
      effects: trigger.effects,
      raw: trigger
    });
    return {
      id: trigger._id,
      name: trigger.name || "Unnamed Trigger",
      condition: trigger.condition || "",
      description: extractText(trigger.description),
      summary: extractText(trigger.summary),
      tags: trigger.tags || [],
      // Store raw trigger data for edge case handlers
      raw: trigger
    };
  });
  debugLog(`Parsed ${triggers.length} triggers:`, triggers.map((t) => t.name));
  const features = properties.filter((p) => p && p.type === "feature" && p.name && isValidProperty(p)).map((f) => ({
    id: f._id,
    name: f.name,
    description: extractText(f.description),
    summary: extractText(f.summary),
    source: Array.isArray(f.tags) ? f.tags.join(", ") : "",
    uses: f.uses && (f.uses.max ?? 0) > 0 ? { current: f.uses.value ?? f.uses.currentValue ?? 0, max: f.uses.max ?? 0 } : void 0
  }));
  const companions = extractCompanions(properties);
  const ir = normalize(rawData);
  const mainList = ir.spellLists.find((list) => list.dc);
  const spellList = mainList && properties.find((p) => p && p.type === "spellList" && isValidProperty(p) && numberOf(p.dc) === mainList.dc && (p.name ?? "") === mainList.name);
  const spellAttackBonus = numberOf(spellList?.attackRollBonus) ?? numberOf(variables.spellAttackBonus) ?? null;
  const aligned = align(ir, { spells, actions, spellAttackBonus });
  const perception = variables.perception;
  const passiveFromSkill = perception && typeof perception === "object" ? 10 + (numberOf(perception.value) ?? 0) + (numberOf(perception.passiveBonus) ?? 0) : void 0;
  const deathSave = creature.deathSave || {};
  const multipliers = extractDamageMultipliers(properties);
  const proficiencyLists = extractProficiencies(properties);
  return {
    parserVersion: PARSER_VERSION,
    name: characterName,
    race,
    class: characterClass || "Unknown",
    level,
    picture: creature.picture || creature.avatarPicture || null,
    xp: numberOf(creature.denormalizedStats?.xp) ?? 0,
    hitDice: extractHitDice(properties, variables, characterClass, level),
    deathSaves: {
      successes: numberOf(deathSave.pass) ?? 0,
      failures: numberOf(deathSave.fail) ?? 0,
      stable: !!deathSave.stable
    },
    savingThrows: saves,
    passivePerception: numberOf(variables.passivePerception) ?? passiveFromSkill ?? 10 + Math.floor(((attributes.wisdom ?? 10) - 10) / 2),
    spellSaveDC: numberOf(spellList?.dc) ?? numberOf(variables.spellSaveDC) ?? null,
    spellAttackBonus,
    spellcastingAbility: spellList?.ability || "",
    speeds: {
      walk: numberOf(variables.speed) ?? 30,
      fly: numberOf(variables.flySpeed) ?? 0,
      swim: numberOf(variables.swimSpeed) ?? 0,
      climb: numberOf(variables.climbSpeed) ?? 0
    },
    ...multipliers,
    ...proficiencyLists,
    otherVariables: extractOtherVariables(variables),
    conditions: [],
    background: extractBackground(properties),
    alignment: creature.alignment || "",
    attributes,
    attributeMods,
    saves,
    skills,
    rollModes,
    hitPoints: {
      current: variables.hitPoints?.currentValue ?? variables.hitPoints?.value ?? 0,
      max: variables.hitPoints?.total ?? variables.hitPoints?.max ?? 0
    },
    // DiceCloud calls it tempHP; some sheets temporaryHitPoints.
    temporaryHP: numberOf(variables.tempHP) ?? numberOf(variables.temporaryHitPoints) ?? 0,
    armorClass: calculateAC(),
    speed: numberOf(variables.speed) ?? 30,
    initiative: variables.initiative?.total || variables.initiative?.value || 0,
    proficiencyBonus: variables.proficiencyBonus?.total || variables.proficiencyBonus?.value || 0,
    spellSlots,
    resources: [...resources, ...barResources(ir)],
    // Same name is not the same item: two purses, arrows in two quivers.
    inventory: inventory.filter((item, i) => inventory.findIndex((other) => other.id === item.id) === i),
    spells: deduplicateByName(aligned.spells, spellKind),
    actions: deduplicateByName(aligned.actions, actionKind),
    features: deduplicateByName(features),
    triggers: deduplicateByName(triggers),
    companions
  };
}
function extractCompanions(properties) {
  debugLog("Extracting companions from features...");
  debugLog("Total properties to check:", properties.length);
  const propertyTypes = /* @__PURE__ */ new Set();
  properties.forEach((p) => {
    if (p && p.type) propertyTypes.add(p.type);
  });
  debugLog("Property types available:", Array.from(propertyTypes).sort());
  const companionPatterns = [
    /companion/i,
    /beast of/i,
    /familiar/i,
    /summon/i,
    /mount/i,
    /steel defender/i,
    /homunculus/i,
    /drake/i,
    /primal companion/i,
    /beast master/i,
    /ranger's companion/i
  ];
  const companions = [];
  const potentialCompanions = properties.filter((p) => {
    if (!p || !p.name || p.inactive) return false;
    return companionPatterns.some((pattern) => pattern.test(p.name));
  });
  debugLog(`Found ${potentialCompanions.length} properties matching companion patterns`);
  potentialCompanions.forEach((prop) => {
    debugLog(`Potential companion: "${prop.name}" (type: ${prop.type})`);
  });
  const seenCompanions = /* @__PURE__ */ new Set();
  potentialCompanions.forEach((feature) => {
    if (feature.description) {
      debugLog(`Parsing companion: ${feature.name}`);
      const companion = parseCompanionStatBlock(feature.name, feature.description);
      if (companion) {
        if (!seenCompanions.has(companion.name)) {
          companions.push(companion);
          seenCompanions.add(companion.name);
          debugLog(`Added companion: ${companion.name}`);
        } else {
          debugLog(`Skipping duplicate companion: ${companion.name}`);
        }
      } else {
        debugLog(`Failed to parse companion stat block for: ${feature.name}`);
      }
    } else {
      debugLog(`No description for potential companion: ${feature.name}`);
    }
  });
  debugLog(`Total companions found: ${companions.length} (after deduplication)`);
  return companions;
}
function calcRollMode(calc2) {
  if (!calc2 || typeof calc2 !== "object") return null;
  const adv = Number(calc2.advantage) || 0;
  const dis = Number(calc2.disadvantage) || 0;
  const advantage = adv && !dis ? 1 : dis && !adv ? -1 : 0;
  const fail = (Number(calc2.fail) || 0) > 0;
  return advantage || fail ? { advantage, fail } : null;
}
function plainLine(line) {
  return String(line || "").replace(/^[\s>]*(?:[-*]\s+)?/, "").replace(/\*\*|__|\*|_(?=\S)|(?<=\S)_/g, "").replace(/\s+/g, " ").trim();
}
function parseCompanionAttack(name, text) {
  const kind = text.match(/^((?:Melee or Ranged|Melee|Ranged)\s+(?:Weapon|Spell)\s+Attack)\s*:/i);
  if (!kind) return null;
  const bonus = text.match(/([+\-\u2212])\s*(\d+)\s*to hit/i);
  const where = text.match(/\b(reach\s+\d+\s*ft\.?|range\s+[\d/]+\s*ft\.?)/i);
  const hit = text.match(/Hit:\s*(.+)$/i);
  const hitText = hit ? hit[1].trim() : "";
  const dice2 = hitText.match(/^\d+\s*\(\s*(\d*d\d+(?:\s*[+\-]\s*\d+)*)\s*\)/i) || hitText.match(/^(\d*d\d+(?:\s*[+\-]\s*\d+(?!\s*d))*)/i) || hitText.match(/^(\d+)\b/);
  const type = hitText.match(/(\w+)\s+damage/i);
  return {
    name,
    type: "attack",
    kind: kind[1].replace(/\s+/g, " "),
    attackBonus: bonus ? (bonus[1] === "+" ? 1 : -1) * parseInt(bonus[2], 10) : null,
    reach: where ? where[1].replace(/\s+/g, " ").trim() : "",
    damage: dice2 ? dice2[1].replace(/\s+/g, " ").trim() : "",
    damageType: type ? type[1].toLowerCase() : "",
    hitText
  };
}
function parseCompanionStatBlock(name, description) {
  let descText = typeof description === "object" ? description.value || description.text || "" : description;
  if (!descText || descText.trim() === "") return null;
  const companion = {
    id: `dc-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name,
    size: "",
    type: "",
    alignment: "",
    ac: 0,
    hp: "",
    speed: "",
    abilities: {},
    senses: "",
    languages: "",
    proficiencyBonus: 0,
    features: [],
    actions: []
  };
  const sizeTypeMatch = descText.match(/(Tiny|Small|Medium|Large|Huge|Gargantuan)\s+(\w+),\s*(\w+)/i);
  if (sizeTypeMatch) {
    companion.size = sizeTypeMatch[1];
    companion.type = sizeTypeMatch[2];
    companion.alignment = sizeTypeMatch[3];
  }
  const lines = descText.split(/\r?\n/).map(plainLine);
  const field2 = (label) => {
    for (const line of lines) {
      const m = line.match(new RegExp(`^(?:${label})\\s*:?\\s+(.+)$`, "i"));
      if (m) return m[1].trim();
    }
    return "";
  };
  const ac = field2("AC|Armou?r Class");
  if (ac) companion.ac = parseInt(ac, 10) || 0;
  const hp = field2("HP|Hit Points");
  if (hp) {
    companion.hp = hp;
    companion.hpMax = parseInt(hp, 10) || 0;
  }
  companion.speed = field2("Speed");
  companion.senses = field2("Senses");
  companion.languages = field2("Languages");
  const pb = field2("Proficiency Bonus");
  if (pb) companion.proficiencyBonus = parseInt(pb.replace(/^\+/, ""), 10) || 0;
  const header = lines.findIndex((line) => /\|\s*STR\s*\|/i.test(line) && /CHA/i.test(line));
  const row = header < 0 ? null : lines.slice(header + 1).find((line) => (line.match(/\d+\s*\([^)]*\)/g) || []).length >= 6);
  if (row) {
    const cells = [...row.matchAll(/(\d+)\s*\(\s*([+\-\u2212]?)\s*(\d+)\s*\)/g)].slice(0, 6);
    ["str", "dex", "con", "int", "wis", "cha"].forEach((ability, i) => {
      const cell = cells[i];
      if (cell) companion.abilities[ability] = { score: parseInt(cell[1], 10), modifier: (cell[2] && cell[2] !== "+" ? -1 : 1) * parseInt(cell[3], 10) };
    });
  }
  for (const line of descText.split(/\r?\n/)) {
    const m = line.replace(/^[\s>*-]*(?=\*\*\*|_\*\*|\*\*_)/, "").match(/^(?:\*\*\*|\*\*_|_\*\*)\s*(.+?)\s*[.:]?\s*(?:\*\*\*|_\*\*|\*\*_)\s*[.:]?\s*(.*)$/);
    if (!m) continue;
    const name2 = m[1].replace(/[.:]$/, "").trim();
    const text = plainLine(m[2]);
    const attack = parseCompanionAttack(name2, text);
    if (attack) companion.actions.push(attack);
    else if (text) companion.features.push({ name: name2, description: text });
  }
  if (companion.ac > 0 || companion.hp || Object.keys(companion.abilities).length > 0) {
    return companion;
  }
  return null;
}
function parseForFoundCloud(rawData, characterId = null) {
  debugLog("Parsing character for Foundry VTT...");
  const rollCloudData = parseForRollCloud(rawData, characterId);
  const foundryData = {
    // Basic info
    id: characterId || rollCloudData.id,
    name: rollCloudData.name,
    type: "character",
    // Attributes (abilities)
    attributes: {
      strength: rollCloudData.attributes?.strength || 10,
      dexterity: rollCloudData.attributes?.dexterity || 10,
      constitution: rollCloudData.attributes?.constitution || 10,
      intelligence: rollCloudData.attributes?.intelligence || 10,
      wisdom: rollCloudData.attributes?.wisdom || 10,
      charisma: rollCloudData.attributes?.charisma || 10,
      STR: rollCloudData.attributes?.strength || 10,
      DEX: rollCloudData.attributes?.dexterity || 10,
      CON: rollCloudData.attributes?.constitution || 10,
      INT: rollCloudData.attributes?.intelligence || 10,
      WIS: rollCloudData.attributes?.wisdom || 10,
      CHA: rollCloudData.attributes?.charisma || 10
    },
    // Hit points
    hit_points: {
      current: rollCloudData.hitPoints?.current || 0,
      max: rollCloudData.hitPoints?.max || 0
    },
    // Core stats
    armor_class: rollCloudData.armorClass || 10,
    speed: rollCloudData.speed ?? 30,
    initiative: rollCloudData.initiative || 0,
    proficiency_bonus: rollCloudData.proficiencyBonus || 2,
    // Character details
    level: rollCloudData.level || 1,
    race: rollCloudData.race || "Unknown",
    class: rollCloudData.class || "Unknown",
    alignment: rollCloudData.alignment || "",
    background: rollCloudData.background || "",
    // Skills (map to Foundry format)
    skills: rollCloudData.skills || {},
    // Saves
    saves: rollCloudData.saves || {},
    // Advantage, disadvantage and automatic failure on checks, saves and skills
    roll_modes: rollCloudData.rollModes || {},
    // Death saves
    death_saves: rollCloudData.deathSaves || { successes: 0, failures: 0 },
    // Inspiration
    inspiration: rollCloudData.inspiration || false,
    // Temporary HP
    temporary_hp: rollCloudData.temporaryHP || 0,
    // Spells (keep full spell data)
    spells: rollCloudData.spells || [],
    spell_slots: rollCloudData.spellSlots || {},
    // Actions (keep full action data)
    actions: rollCloudData.actions || [],
    // Inventory
    inventory: rollCloudData.inventory || [],
    // Resources
    resources: rollCloudData.resources || [],
    // Companions
    companions: rollCloudData.companions || [],
    // Raw DiceCloud data for advanced features
    raw_dicecloud_data: {
      creature: rawData.creature || {},
      variables: rawData.variables || {},
      properties: rawData.properties || [],
      picture: rawData.creature?.picture,
      description: rawData.creature?.description,
      flySpeed: extractVariable(rawData.variables, "flySpeed"),
      swimSpeed: extractVariable(rawData.variables, "swimSpeed"),
      climbSpeed: extractVariable(rawData.variables, "climbSpeed"),
      damageImmunities: extractVariable(rawData.variables, "damageImmunities"),
      damageResistances: extractVariable(rawData.variables, "damageResistances"),
      damageVulnerabilities: extractVariable(rawData.variables, "damageVulnerabilities"),
      conditionImmunities: extractVariable(rawData.variables, "conditionImmunities"),
      languages: extractVariable(rawData.variables, "languages"),
      size: extractVariable(rawData.variables, "size") || "medium",
      // Coins live as inventory items ("Gold piece", etc.), not as variables.
      currency: extractCurrency(rawData.properties),
      experiencePoints: extractVariable(rawData.variables, "experiencePoints") || 0
    }
  };
  debugLog("Parsed for Foundry VTT:", foundryData.name);
  return foundryData;
}
function extractVariable(variables, varName) {
  if (!variables || !variables[varName]) return null;
  const varData = variables[varName];
  return varData.value !== void 0 ? varData.value : varData;
}

// src/common/sheet-stats.js
var FUNCTIONS2 = {
  abs: Math.abs,
  ceil: Math.ceil,
  floor: Math.floor,
  max: Math.max,
  min: Math.min,
  round: Math.round,
  trunc: Math.trunc
};
var PRECEDENCE = [["||", "|"], ["&&", "&"], ["==", "!=", "===", "!=="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"]];
var TOKEN = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(#?[A-Za-z_]\w*(?:\.\w+)*)|(===|!==|==|!=|<=|>=|&&|\|\||[-+*/%^<>!?:(),&|[\]])|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/y;
function evaluate(formula, look2) {
  return run(formula, look2, false);
}
function evaluateText(formula, look2) {
  return run(formula, look2, true);
}
function run(formula, look2, text) {
  const source = String(formula ?? "").split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((part, i) => i % 2 ? part : part.replace(/\b\d*d\d+\b/gi, "0")).join("");
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.trimEnd().length) {
    const m = TOKEN.exec(source);
    if (!m) return null;
    const said = m[4] ?? m[5];
    if (said !== void 0 && !text) return null;
    tokens.push(m[1] !== void 0 ? { n: Number(m[1]) } : m[2] !== void 0 ? { id: m[2] } : said !== void 0 ? { s: said.replace(/\\(.)/g, "$1") } : { op: m[3] });
  }
  if (!tokens.length) return null;
  let at = 0;
  const is = (op) => tokens[at]?.op === op;
  const need = (op) => {
    if (!is(op)) throw new Error("syntax");
    at += 1;
  };
  function ternary() {
    const test = binary(0);
    if (!is("?")) return test;
    at += 1;
    const yes = ternary();
    need(":");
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
      const words = typeof left === "string" || typeof right === "string";
      if (words && ["||", "|", "&&", "&", "+"].includes(op)) {
        left = op === "+" ? `${left}${right}` : ["||", "|"].includes(op) ? left || right : left && right;
        continue;
      }
      left = Number({
        "||": () => left || right,
        "|": () => left || right,
        "&&": () => left && right,
        "&": () => left && right,
        "==": () => left === right,
        "===": () => left === right,
        "!=": () => left !== right,
        "!==": () => left !== right,
        "<": () => left < right,
        ">": () => left > right,
        "<=": () => left <= right,
        ">=": () => left >= right,
        "+": () => left + right,
        "-": () => left - right,
        "*": () => left * right,
        "/": () => left / right,
        "%": () => left % right
      }[op]());
    }
    return left;
  }
  function unary() {
    if (is("-")) {
      at += 1;
      return -unary();
    }
    if (is("+")) {
      at += 1;
      return unary();
    }
    if (is("!")) {
      at += 1;
      return Number(!unary());
    }
    const base = primary();
    if (!is("^")) return base;
    at += 1;
    return base ** unary();
  }
  function primary() {
    const token = tokens[at];
    at += 1;
    if (!token) throw new Error("syntax");
    if (token.n !== void 0) return token.n;
    if (token.s !== void 0) return token.s;
    if (token.op === "[") {
      const list = is("]") ? [] : [ternary()];
      while (is(",")) {
        at += 1;
        list.push(ternary());
      }
      need("]");
      if (!is("[")) throw new Error("a list by itself");
      at += 1;
      const n = ternary();
      need("]");
      if (!Number.isInteger(n) || n < 1 || n > list.length) throw new Error("out of range");
      return list[n - 1];
    }
    if (token.op === "(") {
      const value = ternary();
      need(")");
      return value;
    }
    if (!token.id) throw new Error("syntax");
    if (is("(")) {
      const fn = Object.hasOwn(FUNCTIONS2, token.id) ? FUNCTIONS2[token.id] : null;
      if (!fn) throw new Error("unknown function");
      at += 1;
      const args = [ternary()];
      while (is(",")) {
        at += 1;
        args.push(ternary());
      }
      need(")");
      return fn(...args);
    }
    if (token.id === "true") return 1;
    if (token.id === "false") return 0;
    return look2(token.id);
  }
  try {
    const value = ternary();
    if (at !== tokens.length) return null;
    return Number.isFinite(value) || text && typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}
var ids = (p) => (p.ancestors || []).map((a) => typeof a === "object" ? a.id : a);
var isActive = (p) => !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor && !p.deactivatedByToggle && !p.removed;
var num2 = (v) => {
  const n = v && typeof v === "object" ? v.value ?? v.total : v;
  if (typeof n === "boolean") return Number(n);
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
var MODIFIERS = ["effect", "proficiency"];
var STATS = ["attribute", "skill"];
var FIELDS = {
  action: ["attackRoll", "uses"],
  attack: ["roll", "attackRoll"],
  spell: ["attackRoll", "uses"],
  damage: ["amount"],
  savingThrow: ["dc"],
  spellList: ["attackRollBonus", "dc"]
};
var DEFAULT_FIELD = { action: "attackRoll", damage: "amount", savingThrow: "dc", spellList: "attackRollBonus", roll: "roll" };
var ROLL_OPERATIONS = ["advantage", "disadvantage", "fail", "conditional"];
function tagsOf(p) {
  if (!p.tags) return [];
  return [
    ...p.tags,
    p.type === "damage" && p.damageType === "healing" ? "#healing" : `#${p.type}`,
    p.variableName,
    p.damageType,
    p.skillType,
    p.actionType,
    p.attributeType,
    p.reset
  ].filter(Boolean);
}
function aimedAt(modifier, p, tags) {
  const has2 = (wanted) => wanted?.length > 0 && wanted.every((tag) => tags.includes(tag));
  if (modifier._id === p._id) return false;
  const extra = modifier.extraTags || [];
  if (extra.some((e) => e.operation === "NOT" && (e.tags || []).some((tag) => tags.includes(tag)))) return false;
  return has2(modifier.targetTags) || extra.some((e) => e.operation === "OR" && has2(e.tags));
}
function modifiersByTarget(props) {
  const targets = /* @__PURE__ */ new Map();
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
    tagged ?? (tagged = props.map((p) => [p, tagsOf(p)]));
    for (const [p, tags] of tagged) {
      if (!aimedAt(m, p, tags)) continue;
      if (STATS.includes(p.type) && p.variableName && !m.targetField) add(p.variableName, m);
      else if (m.targetField || DEFAULT_FIELD[p.type]) add(`${p._id}.${m.targetField || DEFAULT_FIELD[p.type]}`, m);
    }
  }
  return targets;
}
function version(props, variables) {
  const byId = new Map(props.map((p) => [p._id, p]));
  const defining = /* @__PURE__ */ new Map();
  for (const p of props) {
    if (!STATS.includes(p.type) || !p.variableName || !isActive(p)) continue;
    const list = defining.get(p.variableName) || [];
    list.push(p);
    defining.set(p.variableName, list);
  }
  const values = /* @__PURE__ */ new Map();
  for (const [name, v] of Object.entries(variables || {})) {
    const value = num2(v && typeof v === "object" && v.total !== void 0 ? v.total : v);
    if (value !== null) values.set(name, { value, proficiency: num2(v?.proficiency) ?? 0 });
  }
  return { props, byId, defining, values, targets: modifiersByTarget(props) };
}
var modifierOf = (value) => Math.floor((value - 10) / 2);
function reader(v, prop, depth = 0) {
  return (name) => {
    const [head, ...path] = name.split(".");
    if (head.startsWith("#")) {
      const owner = ids(prop).reverse().map((id) => v.byId.get(id)).find((p) => p?.type === head.slice(1));
      if (!owner || depth > 4) return 0;
      if (STATS.includes(owner.type) && owner.variableName) return reader(v, prop, depth)([owner.variableName, ...path].join("."));
      if (path[0] === "abilityMod") return modifierOf(v.values.get(owner.ability)?.value ?? 10);
      const field2 = owner[path[0]];
      if (field2?.calculation === void 0) return num2(field2) ?? 0;
      return formulaValue(v, owner, path[0], depth + 1);
    }
    const stat = v.values.get(head);
    if (!stat) return 0;
    if (path[0] === "modifier") return modifierOf(stat.value);
    if (path[0] === "proficiency") return stat.proficiency;
    return stat.value;
  };
}
function aggregate(base, effects, amount) {
  const of = (op) => effects.filter((e) => e.type === "effect" && e.operation === op).map(amount).filter((n) => n !== null);
  const set = of("set");
  if (set.length) return Math.max(...set);
  const bases = [...of("base"), ...Number.isFinite(base) ? [base] : []];
  let result = (bases.length ? Math.max(...bases) : 0) + of("add").reduce((sum, n) => sum + n, 0);
  for (const n of of("mul")) result *= n || 1;
  for (const n of of("min")) result = Math.max(result, n);
  for (const n of of("max")) result = Math.min(result, n);
  return result;
}
var proficient = (bonus, level) => level === 0.49 ? Math.floor(bonus / 2) : Math.ceil(bonus * level);
function formulaValue(v, prop, field2, depth = 0) {
  const calc2 = prop[field2];
  const aimed = v.targets.get(`${prop._id}.${field2}`) || [];
  const own = evaluate(calc2?.calculation, reader(v, prop, depth)) ?? num2(calc2?.unaffected) ?? num2(calc2?.value) ?? 0;
  const levels = aimed.filter((m) => m.type === "proficiency").map((m) => num2(m.value) ?? 0);
  return aggregate(own, aimed, (e) => amountOf(v, e, depth + 1)) + (levels.length ? proficient(v.values.get("proficiencyBonus")?.value ?? 0, Math.max(...levels)) : 0);
}
function amountOf(v, effect, depth = 0) {
  const now = effect.amount?.calculation === void 0 || depth > 4 ? null : evaluate(effect.amount.calculation, reader(v, effect, depth));
  const stored = num2(effect.amount);
  if (stored === null) return now;
  if (now === null || !v.before) return stored;
  const was = evaluate(effect.amount.calculation, reader(v.before, effect, depth));
  return was === null ? stored : stored + now - was;
}
function statValue(v, name) {
  const definitions = v.defining.get(name) || [];
  const aimed = v.targets.get(name) || [];
  const defining = definitions.filter((p) => !p.overridden).at(-1) || definitions.at(-1);
  const skill = defining?.type === "skill" ? defining : definitions.find((p) => p.type === "skill");
  const bases = definitions.map((p) => {
    const stored = num2(p.baseValue);
    const now = p.baseValue?.calculation === void 0 ? null : evaluate(p.baseValue.calculation, reader(v, p));
    if (now === null || stored === null) return stored ?? now;
    const was = v.before ? evaluate(p.baseValue.calculation, reader(v.before, p)) : now;
    return was === null ? stored : stored + now - was;
  }).filter((n) => n !== null && n !== void 0);
  const base = bases.length ? Math.max(...bases) : void 0;
  let proficiency = 0;
  let extra = 0;
  if (skill) {
    const fromAbility = skill.skillType !== "save" ? v.targets.get(skill.ability) || [] : [];
    proficiency = Math.max(
      0,
      num2(skill.baseProficiency) ?? 0,
      ...[...aimed, ...fromAbility].filter((m) => m.type === "proficiency").map((m) => num2(m.value) ?? 0)
    );
    const ability = v.values.get(skill.ability);
    extra = (ability ? modifierOf(ability.value) : 0) + proficient(v.values.get("proficiencyBonus")?.value ?? 0, proficiency);
  }
  const effects = extra ? [...aimed, { type: "effect", operation: "add", amount: { value: extra } }] : aimed;
  const result = aggregate(base, effects, (e) => amountOf(v, e));
  const passiveFrom = skill && skill.skillType !== "save" ? [.../* @__PURE__ */ new Set([...aimed, ...v.targets.get(skill.ability) || []])] : aimed;
  const passive = passiveFrom.filter((e) => e.type === "effect" && e.operation === "passiveAdd").reduce((sum, e) => sum + (amountOf(v, e) ?? 0), 0);
  const whole = aimed.some((e) => e.type === "effect") && (!!skill || !defining?.decimal);
  return { value: whole ? Math.floor(result) : result, proficiency, passive };
}
function rollState(v, name) {
  const skill = v.defining.get(name)?.find((p) => p.type === "skill");
  const fromAbility = skill && skill.skillType !== "save" ? v.targets.get(skill.ability) || [] : [];
  const effects = [...v.targets.get(name) || [], ...fromAbility].filter((e, i, all) => e.type === "effect" && ROLL_OPERATIONS.includes(e.operation) && all.indexOf(e) === i);
  const count = (op) => effects.filter((e) => e.operation === op).length;
  const adv = count("advantage");
  const dis = count("disadvantage");
  return {
    advantage: adv && !dis ? 1 : dis && !adv ? -1 : 0,
    fail: skill ? count("fail") : 0,
    notes: !skill ? [] : effects.filter((e) => e.operation === "conditional").map((e) => e.text?.value ?? e.text ?? "").filter(Boolean)
  };
}
function calcRollCounts(v, prop, field2) {
  const aimed = (v.targets.get(`${prop._id}.${field2}`) || []).filter((e) => e.type === "effect");
  const count = (op) => aimed.filter((e) => e.operation === op).length;
  return { advantage: count("advantage"), disadvantage: count("disadvantage"), fail: count("fail") };
}
function shift(calc2, change) {
  if (typeof calc2.value === "number") return { ...calc2, value: calc2.value + change };
  if (typeof calc2.value !== "string" || !calc2.value.trim()) return calc2;
  const m = /^(.*?)\s*([+-])\s*(\d+)\s*$/.exec(calc2.value);
  const body = m && m[1].trim() ? m[1] : calc2.value;
  const fixed = (m && m[1].trim() ? Number(m[2] + m[3]) : 0) + change;
  return { ...calc2, value: fixed ? `${body} ${fixed < 0 ? "-" : "+"} ${Math.abs(fixed)}` : body };
}
var sources = (props) => new Set(props.filter((p) => isActive(p) && [...MODIFIERS, ...STATS].includes(p.type)).map((p) => p._id));
function withStats(before, after) {
  const was = sources(before.properties);
  const is = sources(after.properties);
  if (before.variables === after.variables && was.size === is.size && [...is].every((id) => was.has(id))) return after;
  const old = version(before.properties, before.variables);
  const now = version(after.properties, after.variables);
  now.before = old;
  const names = new Set([...old.targets.keys(), ...now.targets.keys()].filter((key) => !key.includes(".")));
  for (const v of [old, now]) for (const name of v.defining.keys()) names.add(name);
  const start = new Map([...names].map((name) => [name, statValue(old, name)]));
  const changed = /* @__PURE__ */ new Map();
  for (let round = 0, moved = true; moved && round < 8; round += 1) {
    moved = false;
    for (const name of names) {
      const first = start.get(name);
      const next = statValue(now, name);
      const dicecloud = old.values.get(name);
      const value = (dicecloud ? dicecloud.value : first.value) + next.value - first.value;
      const current = now.values.get(name);
      const result = {
        value,
        passive: next.passive - first.passive,
        proficiency: next.proficiency === first.proficiency ? dicecloud?.proficiency ?? next.proficiency : next.proficiency
      };
      const isNew = !dicecloud && now.defining.has(name) && !old.defining.has(name) && !changed.has(name);
      if (!dicecloud && value === first.value && !isNew && !changed.has(name)) continue;
      if (isNew || current?.value !== value || result.proficiency !== (current?.proficiency ?? 0) || result.passive && !changed.has(name)) {
        now.values.set(name, result);
        changed.set(name, result);
        moved = true;
      }
    }
  }
  const variables = { ...after.variables };
  const write = (target, { value, passive, proficiency }, kind) => {
    const next = { ...target };
    if (kind === "skill") {
      next.value = value;
      next.proficiency = proficiency;
      if (passive) next.passiveBonus = (num2(target.passiveBonus) ?? 0) + passive;
      return next;
    }
    const damage = num2(target.damage) ?? 0;
    next.total = value;
    next.value = damage ? Math.max(0, value - damage) : value;
    if (kind === "ability") next.modifier = modifierOf(value);
    return next;
  };
  const kindOf = (p) => p?.type === "skill" ? "skill" : p?.attributeType;
  for (const [name, result] of changed) {
    const old0 = variables[name];
    const definition = now.defining.get(name)?.at(-1);
    const target = old0 && typeof old0 === "object" ? old0 : { ...definition || {} };
    variables[name] = write(target, result, kindOf(definition || target));
  }
  const rolls = /* @__PURE__ */ new Map();
  for (const name of names) {
    const was2 = rollState(old, name);
    const is2 = rollState(now, name);
    if (JSON.stringify(was2) !== JSON.stringify(is2)) rolls.set(name, { was: was2, is: is2 });
  }
  const withRoll = (target, name) => {
    const { was: was2, is: is2 } = rolls.get(name);
    const next = { ...target, advantage: is2.advantage, fail: is2.fail, conditionalBenefits: is2.notes };
    const passive = ((is2.advantage > 0) - (was2.advantage > 0)) * 5;
    const skill = target.type === "skill" || now.defining.get(name)?.some((p) => p.type === "skill");
    if (passive && skill) {
      next.passiveBonus = (num2(target.passiveBonus) ?? 0) + passive;
    }
    return next;
  };
  for (const name of rolls.keys()) {
    if (variables[name] && typeof variables[name] === "object") variables[name] = withRoll(variables[name], name);
  }
  if (changed.has("armor") && !changed.has("armorClass") && num2(variables.armorClass) !== null) {
    const change = changed.get("armor").value - (old.values.get("armor")?.value ?? 0);
    const value = num2(variables.armorClass) + change;
    variables.armorClass = typeof variables.armorClass === "object" ? { ...variables.armorClass, value, ..."total" in variables.armorClass ? { total: value } : {} } : value;
  }
  const properties = after.properties.map((p) => {
    if (STATS.includes(p.type)) {
      if (!isActive(p)) return p;
      const next2 = changed.has(p.variableName) ? write(p, changed.get(p.variableName), kindOf(p)) : p;
      return rolls.has(p.variableName) ? withRoll(next2, p.variableName) : next2;
    }
    let next = p;
    for (const field2 of FIELDS[p.type] || []) {
      if (!p[field2] || typeof p[field2] !== "object") continue;
      const change = formulaValue(now, p, field2) - formulaValue(old, p, field2);
      if (change) next = { ...next, [field2]: shift(p[field2], change) };
      const is2 = calcRollCounts(now, p, field2);
      const was2 = calcRollCounts(old, p, field2);
      const counts = {};
      for (const op of ["advantage", "disadvantage", "fail"]) {
        if (is2[op] !== was2[op]) counts[op] = Math.max(0, (num2(next[field2][op]) ?? 0) + is2[op] - was2[op]);
      }
      if (Object.keys(counts).length) next = { ...next, [field2]: { ...next[field2], ...counts } };
    }
    return next;
  });
  return { ...after, variables, properties };
}

// src/common/sheet-edits.js
var emptyEdits = () => ({ props: {}, added: [] });
function authored(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if ("calculation" in value) return value.calculation ?? null;
    if ("text" in value) return value.text ?? null;
  }
  return value === void 0 ? null : JSON.parse(JSON.stringify(value));
}
var same2 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var ancestorIds = (p) => (p.ancestors || []).map((a) => typeof a === "object" ? a.id : a);
var worn = (item) => !!item.equipped && item.quantity !== 0;
var toggledOff = (p) => p.type === "toggle" && !p.enabled && !!p.condition && "value" in p.condition && !p.condition.value;
var blocks = (p) => !!p && (p.disabled || p.deactivatedBySelf || p.deactivatedByToggle || toggledOff(p) || ["action", "spell", "trigger"].includes(p.type) || p.type === "item" && !worn(p));
function cascade(props, byId, itemIds) {
  for (const d of props) {
    const ids2 = ancestorIds(d);
    if (!ids2.some((id) => itemIds.has(id))) continue;
    const blocked = ids2.some((id) => blocks(byId.get(id)));
    const self = !!(d.deactivatedBySelf || d.deactivatedByToggle);
    if (blocked || self) {
      d.inactive = true;
      if (blocked) d.deactivatedByAncestor = true;
      else delete d.deactivatedByAncestor;
    } else {
      delete d.inactive;
      delete d.deactivatedByAncestor;
    }
  }
}
var isOn = (toggle) => !toggle.disabled && (!!toggle.enabled || !!toggle.condition?.value);
function governedBy(toggle, p, byId) {
  if (p === toggle) return false;
  const ids2 = ancestorIds(p);
  if (toggle.targetByTags && [p, ...ids2.map((id) => byId.get(id))].some((x) => x && aimedAt(toggle, x, tagsOf(x)))) return true;
  return !toggle.enabled && !toggle.disabled && ids2.includes(toggle._id);
}
var look = (from, switches = {}) => (name) => {
  const key = name.split(".")[0];
  const v = from?.[key];
  const n = Number(v && typeof v === "object" ? v.total ?? v.value : v);
  if (Number.isFinite(n) && !(v && typeof v === "object" && v.total === void 0 && v.value === void 0)) return n;
  return switches[key] ?? (Number.isFinite(n) ? n : 0);
};
var switchValues = (props) => Object.fromEntries(props.filter((p) => p.type === "toggle" && p.variableName).map((p) => [p.variableName, Number(!!p.enabled || !p.disabled && !!p.condition?.value)]));
function flipToggles(patched, byId, flipped) {
  const { properties: props } = patched;
  const touched = /* @__PURE__ */ new Set();
  let waiting = [...flipped];
  const before = patched.variables || {};
  for (let round = 0; waiting.length && round < 5; round += 1) {
    const variables = { ...patched.variables };
    for (const toggle of waiting) {
      const on = isOn(toggle);
      if (on) delete toggle.deactivatedBySelf;
      else toggle.deactivatedBySelf = true;
      toggle.inactive = !isActive({ ...toggle, inactive: false });
      if (toggle.variableName) variables[toggle.variableName] = on ? { ...before[toggle.variableName], value: true } : {};
      touched.add(toggle._id);
      for (const p of props) {
        if (p === toggle) continue;
        if (ancestorIds(p).includes(toggle._id)) touched.add(p._id);
        if (!on && governedBy(toggle, p, byId) && !p.deactivatedByToggle) {
          Object.assign(p, { deactivatedByToggle: true, deactivatingToggleId: toggle._id, inactive: true });
          touched.add(p._id);
        } else if (on && p.deactivatingToggleId === toggle._id) {
          delete p.deactivatedByToggle;
          delete p.deactivatingToggleId;
          const other = props.find((t) => t.type === "toggle" && t !== toggle && t.deactivatedBySelf && !t.deactivatedByAncestor && !t.deactivatedByToggle && governedBy(t, p, byId));
          if (other) Object.assign(p, { deactivatedByToggle: true, deactivatingToggleId: other._id });
          p.inactive = !isActive({ ...p, inactive: false });
          touched.add(p._id);
        }
      }
    }
    waiting = props.filter((t) => {
      if (t.type !== "toggle" || t.enabled || t.disabled || !t.condition?.calculation || flipped.includes(t)) return false;
      const was = evaluate(t.condition.calculation, look(patched.variables));
      const is = evaluate(t.condition.calculation, look(variables));
      if (was === null || is === null || !!was !== !!t.condition.value || !!is === !!was) return false;
      t.condition = { ...t.condition, value: !!is };
      return true;
    });
    patched.variables = variables;
  }
  return touched;
}
function retext(props, before, after, names, wasOn) {
  if (!names.length) return;
  const isOn2 = switchValues(props);
  const reads = new RegExp(`\\b(${names.map((n) => n.replace(/\W/g, "")).join("|")})\\b`);
  const shown = (v) => String(v);
  for (const p of props) {
    for (const field2 of ["summary", "description"]) {
      const d = p[field2];
      const calcs = d && typeof d === "object" && typeof d.text === "string" ? d.inlineCalculations || [] : [];
      if (!calcs.some((c) => reads.test(c?.calculation || ""))) continue;
      const parts = [...d.text.matchAll(/\{([^{}]*)\}/g)];
      if (parts.length !== calcs.length || parts.some((m, i2) => m[1].trim() !== String(calcs[i2]?.calculation ?? "").trim())) continue;
      const values = calcs.map((c) => {
        if (!reads.test(c.calculation || "")) return c.value;
        const was = evaluateText(c.calculation, look(before, wasOn));
        if (was === null || shown(was) !== String(c.value)) return void 0;
        return evaluateText(c.calculation, look(after, isOn2));
      });
      if (values.some((v) => v === void 0 || v === null)) continue;
      let i = 0;
      p[field2] = {
        ...d,
        value: d.text.replace(/\{([^{}]*)\}/g, () => shown(values[i++])),
        inlineCalculations: calcs.map((c, n) => ({ ...c, value: shown(values[n]) }))
      };
    }
  }
}
function applyEdits(raw, edits) {
  if (!raw?.properties || !edits) return { raw, edits: edits || emptyEdits(), overwritten: [] };
  const patched = { ...raw, properties: structuredClone(raw.properties) };
  const wasOn = switchValues(raw.properties);
  const props = patched.properties;
  const byId = new Map(props.map((p) => [p._id, p]));
  const kept2 = { props: {}, added: structuredClone(edits.added || []) };
  const overwritten = [];
  const equipChanged = /* @__PURE__ */ new Set();
  const flipped = [];
  const removed = /* @__PURE__ */ new Set();
  for (const [id, edit] of Object.entries(edits.props || {})) {
    const p = byId.get(id);
    const label = edit.label || p?.name || id;
    if (!p) {
      overwritten.push(`${label} (deleted in DiceCloud)`);
      continue;
    }
    const changedSince = Object.entries(edit.dc || {}).some(([field2, was]) => !same2(authored(p[field2]), was));
    if (changedSince) {
      overwritten.push(label);
      continue;
    }
    kept2.props[id] = edit;
    const before = p.type === "item" && worn(p);
    const wasOn2 = p.type === "toggle" && isOn(p);
    for (const [field2, value] of Object.entries(edit.set || {})) p[field2] = value;
    if (p.type === "item" && before !== worn(p)) equipChanged.add(id);
    if (wasOn2 !== (p.type === "toggle" && isOn(p))) flipped.push(p);
    if (p.type === "spell" && "prepared" in (edit.set || {})) {
      p.preparable = true;
      if (p.prepared || p.alwaysPrepared) delete p.deactivatedBySelf;
      else p.deactivatedBySelf = true;
      p.inactive = !isActive({ ...p, inactive: false });
    }
    if (edit.removed) removed.add(id);
  }
  for (const added of kept2.added) {
    props.push(structuredClone(added));
    byId.set(added._id, props[props.length - 1]);
  }
  if (equipChanged.size) cascade(props, byId, equipChanged);
  if (flipped.length) {
    const before = patched.variables;
    cascade(props, byId, flipToggles(patched, byId, flipped));
    const isOn2 = switchValues(props);
    const names = Object.keys(isOn2).filter((n) => isOn2[n] !== wasOn[n]);
    retext(props, before, patched.variables, names, wasOn);
  }
  if (removed.size) {
    patched.properties = props.filter((p) => !removed.has(p._id) && !ancestorIds(p).some((id) => removed.has(id)));
  }
  return { raw: withStats(raw, patched), edits: kept2, overwritten };
}
var customId = (kind) => `custom-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function setFields(edits, original2, fields, label) {
  const next = structuredClone(edits || emptyEdits());
  const added = next.added.find((p) => p._id === original2._id);
  if (added) {
    Object.assign(added, structuredClone(fields));
    return next;
  }
  const edit = next.props[original2._id] || { label: label || original2.name || original2._id };
  edit.set = { ...edit.set, ...structuredClone(fields) };
  edit.dc = { ...edit.dc };
  for (const field2 of Object.keys(fields)) {
    if (!(field2 in edit.dc)) edit.dc[field2] = authored(original2[field2]);
  }
  for (const field2 of Object.keys(edit.set)) {
    if (same2(authored(edit.set[field2]), edit.dc[field2])) {
      delete edit.set[field2];
      delete edit.dc[field2];
    }
  }
  if (Object.keys(edit.set).length || edit.removed) next.props[original2._id] = edit;
  else delete next.props[original2._id];
  return next;
}
function removeProp(edits, original2, label) {
  const next = structuredClone(edits || emptyEdits());
  if (next.added.some((p) => p._id === original2._id)) {
    next.added = next.added.filter((p) => p._id !== original2._id && !ancestorIds(p).includes(original2._id));
    return next;
  }
  next.props[original2._id] = { ...next.props[original2._id], removed: true, label: label || original2.name || original2._id };
  return next;
}
function undoProp(edits, id) {
  const next = structuredClone(edits || emptyEdits());
  delete next.props[id];
  return next;
}

// src/common/sheet-ops.js
var ancestorIds2 = (p) => (p.ancestors || []).map((a) => typeof a === "object" ? a.id : a);
var calc = (formula) => ({ calculation: String(formula), value: formula });
function original(raw, edits, id) {
  return (raw?.properties || []).find((p) => p._id === id) || (edits.added || []).find((p) => p._id === id) || null;
}
function damageUnder(raw, edits, ownerId) {
  const all = [...raw?.properties || [], ...edits.added || []];
  return all.find((p) => p.type === "damage" && ancestorIds2(p).includes(ownerId) && !edits.props?.[p._id]?.removed) || null;
}
function damageChild(owner, damage) {
  return {
    _id: customId("damage"),
    type: "damage",
    name: "",
    amount: calc(damage.formula),
    damageType: damage.type || "",
    parent: { id: owner._id, collection: "creatureProperties" },
    ancestors: [...owner.ancestors || [], { id: owner._id, collection: "creatureProperties" }]
  };
}
function toDiceCloud(fields) {
  const out = { ...fields };
  delete out.damage;
  if ("description" in fields) out.description = { text: fields.description || "", value: fields.description || "" };
  if ("attack" in fields) {
    delete out.attack;
    const n = Number(fields.attack);
    out.attackRoll = fields.attack === null || fields.attack === "" || !Number.isFinite(n) ? null : calc(n);
  }
  if ("uses" in fields) out.uses = fields.uses === null || fields.uses === "" ? null : calc(Number(fields.uses) || 0);
  return out;
}
function setDamage(edits, raw, owner, damage) {
  const existing = damageUnder(raw, edits, owner._id);
  if (!damage?.formula) return existing ? removeProp(edits, existing, `${owner.name} damage`) : edits;
  if (existing) {
    return setFields(edits, existing, { amount: calc(damage.formula), damageType: damage.type || existing.damageType || "" }, `${owner.name} damage`);
  }
  const next = structuredClone(edits);
  next.added.push(damageChild(owner, damage));
  return next;
}
function applyOp(edits, raw, request) {
  let next = structuredClone(edits || emptyEdits());
  const { op } = request;
  if (op === "add") {
    const prop2 = { ...structuredClone(request.prop), _id: customId(request.prop.type || "prop"), ancestors: [] };
    Object.assign(prop2, toDiceCloud(request.fields || {}));
    next.added.push(prop2);
    if (request.fields?.damage?.formula) next.added.push(damageChild(prop2, request.fields.damage));
    return next;
  }
  if (op === "undo") {
    const under = (p) => p.type === "damage" && ancestorIds2(p).includes(request.id);
    for (const p of (raw?.properties || []).filter(under)) next = undoProp(next, p._id);
    next.added = next.added.filter((p) => !under(p));
    return undoProp(next, request.id);
  }
  if (op === "prepare" && request.ids) {
    return request.ids.filter((id) => original(raw, next, id)).reduce((all, id) => applyOp(all, raw, { op, id, on: request.on }), next);
  }
  const prop = original(raw, next, request.id);
  if (!prop) throw new Error("That is no longer on this character");
  if (op === "remove") return removeProp(next, prop, request.label);
  if (op === "switch") {
    if (!!request.on === !!prop.enabled && !next.added.includes(prop)) return undoProp(next, prop._id);
    return setFields(next, prop, { enabled: !!request.on, disabled: !request.on }, request.label);
  }
  if (op === "prepare") {
    const prepared = !!request.on === !!prop.prepared ? prop.prepared ?? null : !!request.on;
    next = setFields(next, prop, { prepared }, request.label);
    const edit = next.props[prop._id];
    if (edit && Object.keys(edit.set).length === 1) delete edit.label;
    return next;
  }
  if (op === "set") {
    const fields = toDiceCloud(request.fields || {});
    if (Object.keys(fields).length) next = setFields(next, prop, fields, request.label);
    if ("damage" in (request.fields || {})) next = setDamage(next, raw, prop, request.fields.damage);
    return next;
  }
  throw new Error(`Unknown edit: ${op}`);
}

// src/common/foundry-sheet.js
var SCOPE = "foundcloud";
var num3 = (value) => typeof value === "number" && Number.isFinite(value) ? value : 0;
var sidesOf = (text) => parseInt(String(text || "").replace(/\D/g, ""), 10) || 0;
function parsed(text) {
  try {
    return text && JSON.parse(text) || {};
  } catch {
    return {};
  }
}
var classes = (actor) => [...actor.items].filter((i) => i.type === "class" && num3(i.system?.levels) > 0);
var classDie = (item) => sidesOf(item.system.hd?.denomination ?? item.system.hitDice);
function diceBySize(actor, ir) {
  const sizes = /* @__PURE__ */ new Map();
  for (const pool2 of hitDicePools(ir)) {
    const size = sidesOf(pool2.hitDiceSize);
    if (sizes.has(size)) return null;
    sizes.set(size, { pool: pool2, items: classes(actor).filter((i) => classDie(i) === size) });
  }
  const agree = [...sizes.values()].every(({ pool: pool2, items }) => items.reduce((sum, i) => sum + i.system.levels, 0) === pool2.total);
  return agree && sizes.size ? [...sizes.values()] : null;
}
var preparedPath = (item) => typeof item.system?.prepared === "number" ? "prepared" : "preparation.prepared";
var isPrepared = (item) => typeof item.system?.prepared === "number" ? item.system.prepared > 0 : !!item.system?.preparation?.prepared;
var spellItems = (actor) => new Map([...actor.items || []].filter((i) => i.type === "spell" && i.flags?.[SCOPE]?.id).map((i) => [i.flags[SCOPE].id, i]));
var worked = /* @__PURE__ */ new WeakMap();
function preparedIR(actor, ir) {
  if (!ir) return ir;
  const items = spellItems(actor);
  const own = parsed(actor.getFlag(SCOPE, "prepared"));
  const wanted = new Map(ir.actions.filter(isPreparable).flatMap((a) => {
    const item = items.get(a.id);
    return item ? [[a.id, isPrepared(item)]] : typeof own[a.id] === "boolean" ? [[a.id, own[a.id]]] : [];
  }));
  const key = JSON.stringify([...wanted]);
  const known = worked.get(ir);
  if (known?.key === key) return known.ir;
  const now = withPrepared(ir, wanted);
  worked.set(ir, { key, ir: now });
  return now;
}
function prepareUpdates(actor, choices) {
  const items = spellItems(actor);
  const own = parsed(actor.getFlag(SCOPE, "prepared"));
  const updates = [];
  let changed = false;
  for (const [id, on] of choices) {
    const item = items.get(id);
    if (item) {
      const path = preparedPath(item);
      updates.push({ _id: item.id, [`system.${path}`]: path === "prepared" ? Number(on) : on });
    } else {
      own[id] = on;
      changed = true;
    }
  }
  return { actor: changed ? { [`flags.${SCOPE}.prepared`]: JSON.stringify(own) } : {}, items: updates };
}
var preparedChoices = (ir) => ir.actions.filter((a) => isPreparable(a) && a.spell.dicePrepared !== void 0 && a.spell.dicePrepared !== a.spell.prepared).map((a) => ["prepare", a.id, a.spell.prepared, a.name]);
var switchesOf = (actor) => {
  const list = parsed(actor.getFlag(SCOPE, "switches"));
  return Array.isArray(list) ? list.filter((c) => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "boolean") : [];
};
function withSwitches(row, switches) {
  const raw = row?.foundcloud_parsed_data?.raw_dicecloud_data;
  if (!switches?.length || !Array.isArray(raw?.properties)) return { row, kept: [] };
  let edits = emptyEdits();
  for (const [id, on] of switches) {
    try {
      edits = applyOp(edits, raw, { op: "switch", id, on });
    } catch {
    }
  }
  const kept2 = choicesIn(edits).filter(([op]) => op === "switch").map(([, id, on]) => [id, on]);
  if (!kept2.length) return { row, kept: kept2 };
  const parsedNow = parseForFoundCloud(applyEdits(raw, edits).raw, row.dicecloud_character_id);
  return { row: { ...row, foundcloud_parsed_data: { ...row.foundcloud_parsed_data, ...parsedNow } }, kept: kept2 };
}
var switchChoices = (actor, ir) => {
  const names = new Map((ir.conditions || []).map((c) => [c.id, c.name]));
  return switchesOf(actor).map(([id, on]) => ["switch", id, on, names.get(id) || ""]);
};
function sheetOf(actor, ir) {
  const { attributes = {}, spells = {} } = actor.system;
  const play = foundryPlay(actor);
  const sheetPools = parsed(actor.getFlag(SCOPE, "pools"));
  for (const { pool: pool2, items } of diceBySize(actor, ir) || []) {
    const left = items.reduce((sum, i) => sum + i.system.levels - diceSpent(i), 0);
    sheetPools[pool2.id] = { left, from: pool2.total - pool2.damage };
  }
  const spellSlots = {};
  for (let n = 1; n <= 9; n++) {
    const slot = spells[`spell${n}`];
    if (!(num3(slot?.max) > 0)) continue;
    spellSlots[`level${n}SpellSlots`] = num3(slot.value);
    spellSlots[`level${n}SpellSlotsMax`] = slot.max;
  }
  if (num3(spells.pact?.max) > 0) {
    spellSlots.pactMagicSlots = num3(spells.pact.value);
    spellSlots.pactMagicSlotsMax = spells.pact.max;
    spellSlots.pactMagicSlotLevel = ir.attributes.find((a) => isPactSlot(a) && a.spellSlotLevel)?.spellSlotLevel || spells.pact.level || 1;
  }
  const entries = (kind) => ir.actions.filter((a) => a.uses && a.kind === kind).flatMap((a) => {
    const kept2 = play.uses.find(([id]) => id === a.id) || play.uses.find(([, name]) => name.toLowerCase() === a.name.toLowerCase());
    return kept2 ? [{ id: a.id, name: a.name, uses: { value: kept2[2], max: kept2[3] } }] : [];
  });
  return {
    id: actor.id,
    name: actor.name,
    ir,
    hitPoints: { current: play.hp[0], max: play.hp[1] },
    temporaryHP: play.temp,
    deathSaves: { successes: play.death[0], failures: play.death[1] },
    hitDice: { current: play.hitDice[0], max: play.hitDice[1] },
    spellSlots,
    resources: ["primary", "secondary", "tertiary"].map((key) => actor.system.resources?.[key]).filter((r) => num3(r?.max) > 0 && r.label).map((r) => ({ name: r.label, variableName: ir.attributes.find((a) => a.active && a.name === r.label)?.variableName, current: num3(r.value), max: r.max })),
    actions: entries("action"),
    features: entries("feature"),
    sheetPools,
    armorClass: num3(attributes.ac?.value) || 10,
    speed: Number(attributes.movement?.walk) || 0,
    proficiencyBonus: num3(attributes.prof) || 2,
    initiative: num3(ir.byVar.initiative?.value ?? ir.skills.find((s) => s.variableName === "initiative")?.value) || num3(attributes.init?.total),
    ...houseRulesOf(actor)
  };
}
function houseRulesOf(actor) {
  const rules2 = parsed(actor.getFlag(SCOPE, "rules"));
  return Object.keys(rules2).length ? { houseRules: rules2 } : {};
}
function updatesFor(actor, sheet, ir) {
  const { actor: update, items } = foundryUpdates(actor, playOf(sheet, ir, owlbearUses(sheet)));
  const sizes = diceBySize(actor, ir);
  if (sizes) {
    const isClass = new Set(classes(actor).map((i) => i.id));
    const others = items.filter((i) => !isClass.has(i._id));
    items.splice(0, items.length, ...others);
    const left = new Map(playOf(sheet, ir, owlbearUses(sheet)).pools.map(([id, , n]) => [id, n]));
    for (const { pool: pool2, items: dice2 } of sizes) {
      let spent = Math.max(0, pool2.total - left.get(pool2.id));
      for (const item of dice2) {
        const here = Math.min(spent, item.system.levels);
        spent -= here;
        if (here !== diceSpent(item)) items.push({ _id: item.id, [item.system.hd ? "system.hd.spent" : "system.hitDiceUsed"]: here });
      }
    }
  }
  const pools = JSON.stringify(sheet.sheetPools || {});
  if (pools !== (actor.getFlag(SCOPE, "pools") || "{}")) update[`flags.${SCOPE}.pools`] = pools;
  return { actor: update, items };
}
var actorPlay = (actor, ir, synced = 0) => {
  if (!ir) return foundryPlay(actor, synced);
  const now = preparedIR(actor, ir);
  const sheet = sheetOf(actor, now);
  return { ...playOf(sheet, now, owlbearUses(sheet), { synced }), choices: [...switchChoices(actor, ir), ...preparedChoices(now)] };
};
function actorUpdates(actor, ir, play) {
  if (!ir) return foundryUpdates(actor, play);
  const known = new Set(ir.actions.filter(isPreparable).map((a) => a.id));
  const now = preparedIR(actor, ir);
  const choices = choicesToTake({ prepared: preparedChoices(now) }, play).filter(([, id]) => known.has(id)).map(([, id, on]) => [id, on]);
  const spells = prepareUpdates(actor, choices);
  const next = withPrepared(now, new Map(choices));
  const sheet = sheetOf(actor, next);
  writePlay(sheet, next, owlbearUses(sheet), play);
  const { actor: update, items } = updatesFor(actor, sheet, next);
  for (const item of spells.items) {
    const same3 = items.find((i) => i._id === item._id);
    if (same3) Object.assign(same3, item);
    else items.push(item);
  }
  return { actor: { ...update, ...spells.actor }, items };
}
function diceCloudPlay(ir, parsedData) {
  const dice2 = hitDicePools(ir);
  return playOf({
    hitPoints: parsedData.hit_points,
    temporaryHP: parsedData.temporary_hp,
    deathSaves: parsedData.death_saves,
    hitDice: { current: dice2.reduce((sum, a) => sum + a.total - a.damage, 0), max: dice2.reduce((sum, a) => sum + a.total, 0) }
  }, ir, { of: () => null });
}
function keepPlayed(now, was, dice2) {
  if (!now || !was) return dice2;
  const pick = (n, w, d) => n !== void 0 && w !== void 0 && String(w) === String(d) ? n : d;
  const list = (kind) => dice2[kind].map((entry) => {
    const find = (play) => (play[kind] || []).find(([id]) => id === entry[0]);
    const amount = (e) => e ? [e[2], e[3]] : void 0;
    const [left] = pick(amount(find(now)), amount(find(was)), amount(entry));
    return [entry[0], entry[1], left, ...entry.slice(3)];
  });
  return {
    ...dice2,
    hp: pick(now.hp, was.hp, dice2.hp),
    temp: pick(now.temp, was.temp, dice2.temp),
    death: pick(now.death, was.death, dice2.death),
    hitDice: pick(now.hitDice, was.hitDice, dice2.hitDice),
    pools: list("pools"),
    uses: list("uses")
  };
}

// src/foundry-cc-core-entry.js
window.CarmaCloudsCore = {
  normalize,
  resolveDamageFormula,
  deriveDnd,
  renderCharacterSheet,
  saveText,
  updateLiveValues,
  h,
  setChildren,
  adjustPool,
  applyGains,
  currentOf,
  giveTempHP,
  healSelf,
  hitDicePools,
  itemLeft,
  keepUses,
  mainSlot,
  restPools,
  setItemLeft,
  shortOf,
  usesNow,
  withLiveValues
};
var { OwlSheetView: rules, OwlLiveState: state, OwlDialogs: dialogs, OwlDice: dice } = window;
export {
  actorPlay,
  actorUpdates,
  choicesToTake,
  comesBack,
  deriveDnd,
  describeChosen,
  dialogs,
  dice,
  diceCloudPlay,
  fromOthers,
  h,
  hitDicePools,
  keepChosen,
  keepPlayed,
  normalize,
  noteChosen,
  offerPrepare,
  prepareUpdates,
  preparedChoices,
  preparedIR,
  renderCharacterSheet,
  restPools,
  rules,
  seedChosen,
  setChildren,
  setSync,
  sheetOf,
  state,
  switchesOf,
  syncSheets,
  updateLiveValues,
  updatesFor,
  usesNow,
  waitingSync,
  withSwitches
};
