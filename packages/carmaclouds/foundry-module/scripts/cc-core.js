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

// ../core/dist/ir/normalize.js
var NORMALIZE_VERSION = 5;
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
function attackOf(calc) {
  const attack = { bonus: numOf(calc) };
  if (calc && typeof calc === "object") {
    const adv = numOf(calc.advantage);
    const dis = numOf(calc.disadvantage);
    const advantage = adv && !dis ? 1 : dis && !adv ? -1 : 0;
    if (advantage)
      attack.advantage = advantage;
    if (numOf(calc.fail) > 0)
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
    const num2 = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (num2) {
      i += num2[0].length;
      return parseFloat(num2[0]);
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
function metaStr(field, vars) {
  const t = field && typeof field === "object" ? textOf(field) : field || void 0;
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
  const dice = [];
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
          dice.push(`${sign < 0 ? "-" : ""}${count}d${die[2]}`);
        continue;
      }
    }
    const num2 = safeArith(t);
    if (num2 != null) {
      flat += sign * num2;
      continue;
    }
    symbolic.push(`${sign < 0 ? "- " : "+ "}${term}`);
  }
  let out = dice.join(" + ");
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
    return (versions.length ? versions : [amount]).map((version) => {
      let raw = withRolls(version, owners, rolls);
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
  const attributes = props.filter((p) => p.type === "attribute").map(normalizeAttribute);
  const skills = props.filter((p) => p.type === "skill").map(normalizeSkill);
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
    let ownerId;
    for (let i = anc.length - 1; i >= 0; i--) {
      const node = propById[anc[i].id];
      if (!node)
        continue;
      if (node.type === "branch" && DAMAGE_EXCLUDING_BRANCHES.has(node.branchType))
        excluded = true;
      if (isDamageOwner(node)) {
        ownerId = node._id;
        break;
      }
    }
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
  for (const action of actions) {
    const p = propById[action.id];
    if (!action.spell || p?.type !== "spell" || p.deactivatedByAncestor || p.deactivatedByToggle)
      continue;
    const list = listById.get((p.ancestors ?? []).map((a) => a.id).reverse().find((id) => listById.has(id)));
    if (!list)
      continue;
    action.spell.list = list._id;
    if (p.alwaysPrepared)
      action.spell.prepared = "always";
    else if (!activeOf(p) || maxPreparedOf(list) > 0 || p.preparable)
      action.spell.prepared = !!p.prepared || activeOf(p);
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
  const classes = props.filter((p) => p.type === "class").map((p) => ({ name: p.name ?? "", level: numOf(p.level) })).filter((c) => c.name);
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
    classes,
    features,
    defenses,
    spellLists,
    notes,
    ...deathSave.advantage || deathSave.notes.length ? { deathSave } : {},
    byVar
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
    armorClass: valOf(byVar["armorClass"] || byVar["armor"]),
    speed: valOf(byVar["speed"]),
    // DiceCloud keeps initiative as a check, among the skills.
    initiative: byVar["initiative"]?.value ?? ir.skills.find((s) => s.variableName === "initiative" && s.active)?.value ?? 0
  };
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
      label: `${isSpell ? "Spell " : ""}Attack ${signed(bonus)}${mark}`,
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
var signed = (n) => `${n >= 0 ? "+" : ""}${n}`;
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
  const ac = pick("armorClass", "armor", "ac");
  if (ac && ac.value)
    items.push(["AC", String(ac.value)]);
  const speed = pick("speed", "walkingSpeed");
  if (speed && speed.value)
    items.push(["Speed", String(speed.value)]);
  const init = pick("initiative", "initiativeBonus", "initiativeMod") || ir.skills.find((s) => s.variableName === "initiative" && s.active);
  if (init)
    items.push(["Init", signed(init.value)]);
  const prof = pick("proficiencyBonus", "proficiency");
  if (prof && prof.value)
    items.push(["Prof", signed(prof.value)]);
  const spellDC = pick("spellSaveDC", "spellSaveDc", "spellDifficultyClass", "spellDc");
  const list = ir.spellLists?.find((l) => l.spells > 0);
  if (spellDC && spellDC.value)
    items.push(["Spell DC", String(spellDC.value)]);
  else if (list?.dc)
    items.push(["Spell DC", String(list.dc)]);
  const spellAtk = pick("spellAttack", "spellAttackBonus", "spellAttackMod", "spellAttackRoll");
  if (spellAtk && spellAtk.value)
    items.push(["Spell Atk", signed(spellAtk.value)]);
  else if (list?.attack != null)
    items.push(["Spell Atk", signed(list.attack)]);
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
    }, h("span", { class: "cc-skill-name", text: s.name }), ...modeMarks(mode), h("span", { class: "cc-skill-bonus", text: signed(s.value) })));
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
    }, h("div", { class: "cc-roll-label", text: kind }), h("div", { class: "cc-roll-val", text: signed(value) }), ...modeMarks(mode));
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
function actionEl(action, opts) {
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
  const desc = (action.description || "").trim();
  const rows = detailRows(action);
  const detailEls = [
    h("div", { class: "cc-detail-grid" }, ...rows.map(([k, v]) => h("div", { class: "cc-detail-row" }, h("span", { class: "cc-detail-key", text: k }), h("span", { class: "cc-detail-val", text: v }))))
  ];
  if (desc)
    detailEls.push(h("div", { class: "cc-detail-desc", text: desc }));
  const descPanel = h("div", { class: "cc-action-desc", style: "display:none;" }, ...detailEls);
  const detailsBtn = h("button", {
    class: "cc-btn cc-btn-details",
    text: "Details",
    onClick: () => {
      const open = descPanel.style.display === "none";
      descPanel.style.display = open ? "block" : "none";
      detailsBtn.textContent = open ? "Hide" : "Details";
    }
  });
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
function actionsSection(ir, opts) {
  const acts = ir.actions.filter((a) => a.kind !== "spell" && a.active);
  if (acts.length === 0)
    return opts.onAdd ? h("div", {}, sectionHeader("Actions"), addButton("action", opts)) : null;
  const list = h("div", { class: "cc-action-list" }, ...acts.map((a) => actionEl(a, opts)));
  const controls = filterControls(list, "Search actions...", [
    { key: "timing", chips: [
      { label: "Action", val: "action" },
      { label: "Bonus", val: "bonus" },
      { label: "Reaction", val: "reaction" },
      { label: "Free", val: "free" }
    ] }
  ]);
  return h("div", {}, sectionHeader("Actions"), controls, list, addButton("action", opts));
}
function spellsSection(ir, opts) {
  const spells = ir.actions.filter((a) => a.kind === "spell" && a.active);
  if (spells.length === 0) {
    const toPrepare = preparing(ir, opts);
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
  return h("div", {}, sectionHeader("Spells"), preparing(ir, opts), controls, wrap, addButton("spell", opts));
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
function preparing(ir, opts) {
  const spells = ir.actions.filter((a) => a.kind === "spell" && typeof a.spell?.prepared === "boolean");
  if (!spells.some((s) => !s.spell.prepared) && !opts.onPrepare)
    return null;
  const parts = (ir.spellLists || []).concat({ name: "", spells: 0 }).flatMap((list) => {
    const known = new Set((ir.spellLists || []).map((l) => l.id));
    const own = spells.filter((s) => list.id ? s.spell.list === list.id : !known.has(s.spell.list)).sort((a, b) => a.spell.level - b.spell.level || a.name.localeCompare(b.name));
    if (!own.length)
      return [];
    const waiting = own.filter((s) => !s.spell.prepared).length;
    const over = list.maxPrepared != null && (list.prepared ?? 0) > list.maxPrepared;
    return [h("div", { class: "cc-prepare" }, h("div", { class: `cc-prepare-count${over ? " cc-over" : ""}`, text: `${list.name || "Other spells"}: ${list.maxPrepared != null ? `${list.prepared} of ${list.maxPrepared} prepared` : `${waiting} not prepared`}` }), fold(`${ir.id}:${list.id || ""}`, opts.onPrepare ? "spells to prepare" : `${waiting} unprepared`, () => h("div", { class: "cc-switch-list" }, ...own.filter((s) => opts.onPrepare || !s.spell.prepared).map((s) => switchRow(s.name, !!s.spell.prepared, (s.description || "").trim().slice(0, 600), h("span", { class: "cc-action-tag", text: s.spell.level === 0 ? "Cantrip" : `L${s.spell.level}` }), opts.onPrepare ? (on) => opts.onPrepare(s, on) : void 0)))))];
  });
  return parts.length ? h("div", { class: "cc-prepares" }, ...parts) : null;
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
function featuresSection(ir, opts = {}) {
  const features = (ir.features || []).filter((f) => f.active);
  if (features.length === 0)
    return opts.onAdd ? h("div", {}, sectionHeader("Features"), addButton("feature", opts)) : null;
  const list = h("div", { class: "cc-action-list" }, ...features.map((f) => {
    const desc = h("div", { class: "cc-action-desc", style: "display:none;", text: (f.description || "").trim() || "No description." });
    return h("div", { class: "cc-action cc-action-feature", dataset: { name: f.name.toLowerCase(), id: f.id } }, h("div", { class: "cc-action-row", style: "cursor: pointer;", onClick: () => {
      desc.style.display = desc.style.display === "none" ? "block" : "none";
    } }, h("span", { class: "cc-action-name", text: f.name }), editButton("feature", f.id, f.name, opts)), desc);
  }));
  return h("div", {}, sectionHeader("Features"), filterControls(list, "Search features..."), list, addButton("feature", opts));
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
  return h("div", { class: "cc-sheet", dataset: { system: ir.systemHint } }, show.header ? header : null, show.combat ? combatStats(ir) : null, abilityGrid(ir, opts), skillsSection(ir, opts), show.conditions ? conditionsSection(ir) : null, switchesSection(ir, opts), resourcesSection(ir, opts), attributesSection(ir), actionsSection(ir, opts), spellsSection(ir, opts), featuresSection(ir, opts), show.proficiencies ? proficienciesSection(ir) : null, show.inventory ? inventorySection(ir) : null, notesSection(ir));
}

// ../core/dist/render/mount.js
async function fetchCharacterIR(charId, target, auth = {}) {
  if (auth.shareToken) {
    const res2 = await fetch(`${target.url}/rest/v1/rpc/get_character_ir`, {
      method: "POST",
      headers: {
        apikey: target.anonKey,
        Authorization: `Bearer ${target.anonKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_dicecloud_character_id: charId, p_share_token: auth.shareToken })
    });
    if (!res2.ok)
      return null;
    return await res2.json().catch(() => null) ?? null;
  }
  const bearer = auth.accessToken || target.anonKey;
  const res = await fetch(`${target.url}/rest/v1/clouds_character_ir?dicecloud_character_id=eq.${encodeURIComponent(charId)}&select=ir`, { headers: { apikey: target.anonKey, Authorization: `Bearer ${bearer}` } });
  if (!res.ok)
    return null;
  const rows = await res.json().catch(() => []);
  return rows?.[0]?.ir ?? null;
}
async function mountCharacterIR(container, charId, target, opts = {}, auth = {}) {
  try {
    const ir = await fetchCharacterIR(charId, target, auth);
    if (!ir) {
      container.replaceChildren(h("div", {
        class: "cc-empty",
        style: "padding: 10px; font-size: 12px; opacity: 0.7;",
        text: "No IR stored yet - re-sync this character from DiceCloud."
      }));
      return null;
    }
    container.replaceChildren(renderCharacterSheet(ir, opts));
    return ir;
  } catch (e) {
    container.replaceChildren(h("div", {
      class: "cc-empty",
      style: "padding: 10px; font-size: 12px; opacity: 0.7;",
      text: "Failed to load IR view."
    }));
    return null;
  }
}
function mountIRToggle(host, getCharId, target, opts = {}, getAuth, label = "IR view (beta)") {
  const btn = h("button", { class: "cc-ir-toggle", text: label });
  const panel = h("div", { class: "cc-ir-panel", style: "display:none; margin-top:8px;" });
  let loaded = false;
  let loads = 0;
  const load = async () => {
    const thisLoad = ++loads;
    const id = getCharId();
    if (!id) {
      panel.replaceChildren(h("div", { class: "cc-empty", text: "No character loaded yet." }));
      return;
    }
    loaded = true;
    let auth = {};
    try {
      if (getAuth)
        auth = await getAuth() || {};
    } catch {
      auth = {};
    }
    const next = h("div", {});
    await mountCharacterIR(next, id, target, opts, auth);
    if (thisLoad === loads)
      panel.replaceChildren(next);
  };
  btn.addEventListener("click", async () => {
    const open = panel.style.display === "none";
    panel.style.display = open ? "block" : "none";
    if (open && !loaded)
      await load();
  });
  host.append(btn, panel);
  return { panel, reload: () => {
    loaded = false;
    if (panel.style.display !== "none")
      void load();
  } };
}

// src/common/sheet-sync.js
var SHEETS = { rollcloud: "Roll20", owlcloud: "Owlbear Rodeo", foundcloud: "Foundry VTT" };
var num = (value) => typeof value === "number" && Number.isFinite(value) ? value : 0;
var sameName = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
var match = (list, entry) => list.find((other) => other[0] === entry[0]) || list.find((other) => sameName(other[1], entry[1]));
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
    choices: sheet.choices && play.choices ? play.choices : sheet.choices
  };
}
function differences(sheets) {
  const plays = sheets.map((s) => s.play);
  const rows = [];
  const add = (label, amounts, same, text) => {
    const there = amounts.filter((a) => a !== null);
    if (there.some((a, i) => there.slice(i + 1).some((b) => !same(a, b))))
      rows.push({ label, values: amounts.map((a) => a === null ? null : text(a)) });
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
        if (match(done, entry))
          continue;
        done.push(entry);
        if (entry[4] === "hd" && totalsDiffer)
          continue;
        const label = kind === "uses" ? `${entry[1]} uses` : entry[1];
        add(label, plays.map((p) => {
          const e = match(p[kind], entry);
          return e ? [e[2], e[3]] : null;
        }), sameAmount, amount);
      }
    }
  }
  const words = { switch: ["off", "on"], prepare: ["not prepared", "prepared"] };
  const chosen = new Map(plays.flatMap((p) => p.choices || []).map((c) => [`${c[0]} ${c[1]}`, c]));
  for (const [op, id, on, name] of chosen.values()) {
    add(name || id, plays.map((p) => p.choices ? p.choices.find((c) => c[0] === op && c[1] === id)?.[2] ?? !on : null), equal, (v) => words[op][Number(v)]);
  }
  return rows;
}
var isPlay = (p) => !!p && [p.hp, p.hitDice, p.death, p.pools, p.uses].every(Array.isArray);
var sharedIn = (state) => isPlay(state?.shared?.play) && num(state.shared.at) > 0 ? state.shared : null;
function waitingSync(state, synced) {
  const shared = sharedIn(state);
  return shared && shared.at > (synced || 0) ? shared : null;
}
function sheetsIn(state, here, play) {
  const sheets = [{ app: here, play, at: num(state?.[here]?.savedAt) }];
  for (const app of Object.keys(SHEETS)) {
    const record = state?.[app];
    if (app === here || !isPlay(record?.play))
      continue;
    const waiting = waitingSync(state, record.play.synced);
    sheets.push(waiting ? { app, play: overlay(record.play, waiting.play), at: Math.max(num(record.savedAt), waiting.at) } : { app, play: record.play, at: num(record.savedAt) });
  }
  return sheets;
}
var RESOURCES = ["primary", "secondary", "tertiary"];
var classesOf = (actor) => [...actor.items || []].filter((i) => i.type === "class" && num(i.system?.levels) > 0);
var diceSpent = (item) => num(item.system.hd?.spent ?? item.system.hitDiceUsed);
var featsWithUses = (actor) => [...actor.items || []].filter((i) => i.type === "feat" && Number(i.system?.uses?.max) > 0);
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
    uses: featsWithUses(actor).map((i) => [`foundry-${i.id}`, i.name, num(i.system.uses.value), Number(i.system.uses.max)]),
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
      if (here !== diceSpent(item))
        items.push({ _id: item.id, [item.system.hd?.spent !== void 0 ? "system.hd.spent" : "system.hitDiceUsed"]: here });
    }
  }
  for (const item of featsWithUses(actor)) {
    const [, , left, max] = next.uses.find(([id]) => id === `foundry-${item.id}`);
    if (left === num(item.system.uses.value))
      continue;
    items.push({ _id: item.id, ..."spent" in item.system.uses ? { "system.uses.spent": max - left } : { "system.uses.value": left } });
  }
  return { actor: update, items };
}
var SHOWN = 8;
function ago(at) {
  if (!at)
    return "as DiceCloud has it";
  const minutes = Math.round((Date.now() - at) / 6e4);
  if (minutes < 1)
    return "changed just now";
  if (minutes < 60)
    return `changed ${minutes} min ago`;
  if (minutes < 48 * 60)
    return `changed ${Math.round(minutes / 60)} h ago`;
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
      if (event.key !== "Escape")
        return;
      event.stopPropagation();
      close(null);
    };
    const toAll = h2("button", { type: "button", class: "cc-modal-choice cc-modal-use cc-sync-all", onClick: () => close({ from, all: true }) });
    const toHere = h2("button", { type: "button", class: "cc-modal-choice cc-modal-use cc-sync-here", onClick: () => close({ from, all: false }) });
    const show = () => {
      toAll.textContent = `Use ${SHEETS[from]} on every sheet`;
      toHere.textContent = from === here ? "Only here: nothing to change" : `Use ${SHEETS[from]} only here, on ${SHEETS[here]}`;
      toHere.disabled = from === here;
      for (const cell of table.querySelectorAll("[data-app]"))
        cell.classList.toggle("cc-sync-picked", cell.dataset.app === from);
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
      sheets.some((s) => s.app === "foundcloud") ? "Foundry has no switches, and keeps three resources." : "",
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
      if (event.target === overlayEl)
        close(null);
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
  if (asking)
    return;
  asking = true;
  const { app: here, notify } = sheet;
  try {
    const state = await sheet.read();
    const sheets = sheetsIn(state, here, sheet.playNow());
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
    if (!answer)
      return;
    const mine = answer.from === here;
    const play = { ...mine ? sheet.playNow() : sheets.find((s) => s.app === answer.from).play };
    delete play.synced;
    const last = sharedIn(state)?.at || 0;
    const at = answer.all ? Math.max(Date.now(), last + 1) : last;
    if (answer.all)
      await sheet.share({ at, from: answer.from, play });
    await sheet.take(mine ? null : play, at);
    notify(answer.all ? `Every sheet now follows ${SHEETS[answer.from]}. Open ones change within about ten seconds, the others when they are opened.` : `This sheet now has what ${SHEETS[answer.from]} has.`, "success");
  } catch (error) {
    console.warn("Could not sync the sheets:", error);
    notify(`Could not sync: ${error.message}`, "error");
  } finally {
    asking = false;
  }
}
export {
  deriveDnd,
  fetchCharacterIR,
  foundryPlay,
  foundryUpdates,
  h,
  mountCharacterIR,
  mountIRToggle,
  normalize,
  renderCharacterSheet,
  setChildren,
  syncSheets,
  waitingSync
};
