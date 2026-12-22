(() => {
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
      const num3 = /^\d+(\.\d+)?/.exec(s.slice(i));
      if (num3) {
        i += num3[0].length;
        return parseFloat(num3[0]);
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
      const num3 = safeArith(t);
      if (num3 != null) {
        flat += sign * num3;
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

  // ../core/dist/ir/prepare.js
  var isPreparable = (action) => action.kind === "spell" && typeof action.spell?.prepared === "boolean";
  var canPrepare = (ir) => ir.actions.some((a) => isPreparable(a) && a.spell.level > 0);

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

  // src/common/sheet-stats.js
  var FUNCTIONS = {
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
        const fn = Object.hasOwn(FUNCTIONS, token.id) ? FUNCTIONS[token.id] : null;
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
  var num = (v) => {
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
      const value = num(v && typeof v === "object" && v.total !== void 0 ? v.total : v);
      if (value !== null) values.set(name, { value, proficiency: num(v?.proficiency) ?? 0 });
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
        if (field2?.calculation === void 0) return num(field2) ?? 0;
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
    const own = evaluate(calc2?.calculation, reader(v, prop, depth)) ?? num(calc2?.unaffected) ?? num(calc2?.value) ?? 0;
    const levels = aimed.filter((m) => m.type === "proficiency").map((m) => num(m.value) ?? 0);
    return aggregate(own, aimed, (e) => amountOf(v, e, depth + 1)) + (levels.length ? proficient(v.values.get("proficiencyBonus")?.value ?? 0, Math.max(...levels)) : 0);
  }
  function amountOf(v, effect, depth = 0) {
    const now = effect.amount?.calculation === void 0 || depth > 4 ? null : evaluate(effect.amount.calculation, reader(v, effect, depth));
    const stored = num(effect.amount);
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
      const stored = num(p.baseValue);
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
        num(skill.baseProficiency) ?? 0,
        ...[...aimed, ...fromAbility].filter((m) => m.type === "proficiency").map((m) => num(m.value) ?? 0)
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
        if (passive) next.passiveBonus = (num(target.passiveBonus) ?? 0) + passive;
        return next;
      }
      const damage = num(target.damage) ?? 0;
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
        next.passiveBonus = (num(target.passiveBonus) ?? 0) + passive;
      }
      return next;
    };
    for (const name of rolls.keys()) {
      if (variables[name] && typeof variables[name] === "object") variables[name] = withRoll(variables[name], name);
    }
    if (changed.has("armor") && !changed.has("armorClass") && num(variables.armorClass) !== null) {
      const change = changed.get("armor").value - (old.values.get("armor")?.value ?? 0);
      const value = num(variables.armorClass) + change;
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
          if (is2[op] !== was2[op]) counts[op] = Math.max(0, (num(next[field2][op]) ?? 0) + is2[op] - was2[op]);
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
      const dice = data.hitDice;
      const max = dice.max ?? 0;
      const pools = hitDicePools(ir);
      const left = pools.map((pool2) => kept(data, pool2.id, pool2.total - pool2.damage));
      let change = (dice.current ?? 0) - left.reduce((sum, n) => sum + n, 0);
      pools.forEach((pool2, i) => {
        const step = Math.max(-left[i], Math.min(pool2.total - left[i], change));
        left[i] += step;
        change -= step;
      });
      const at = pools.findIndex((pool2) => pool2.id === a.id);
      return made(left[at], (next) => {
        dice.current = Math.max(0, Math.min(max, (dice.current ?? 0) + next - left[at]));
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
    const state = h("span", { class: "cc-quick-state" });
    const show = () => {
      const open = opened.has(key);
      body.style.display = open ? "" : "none";
      state.textContent = open ? "Hide" : "Show";
      button.setAttribute("aria-expanded", String(open));
    };
    const button = h("button", {
      class: "cc-quick-toggle",
      onClick: () => {
        if (!opened.delete(key))
          opened.add(key);
        show();
      }
    }, h("span", { class: "cc-quick-text" }, h("span", { class: "cc-quick-label", text: label }), h("span", { class: "cc-quick-hint", text: names.join(", ") })), state);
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

  // src/common/sheet-sync.js
  var SHEETS = { rollcloud: "Roll20", owlcloud: "Owlbear Rodeo", foundcloud: "Foundry VTT" };
  var num2 = (value) => typeof value === "number" && Number.isFinite(value) ? value : 0;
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
      hp: [num2(sheet.hitPoints?.current), num2(sheet.hitPoints?.max)],
      temp: num2(sheet.temporaryHP),
      hitDice: [num2(sheet.hitDice?.current), num2(sheet.hitDice?.max)],
      death: [num2(sheet.deathSaves?.successes), num2(sheet.deathSaves?.failures)],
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
  function roll20Uses(sheet) {
    const find = (action) => {
      const entry = entryOf(action.kind === "spell" ? sheet.spells : sheet.actions, action);
      const max = Number(entry?.uses?.value ?? entry?.uses) || 0;
      return max > 0 ? [entry, max] : null;
    };
    return {
      of(action) {
        const [entry, max] = find(action) || [];
        return entry ? { current: entry.usesLeft ?? Math.max(0, max - (entry.usesUsed || 0)), max } : null;
      },
      set(action, left) {
        const [entry, max] = find(action) || [];
        if (!entry) return false;
        entry.usesUsed = max - left;
        if (entry.usesLeft !== void 0) entry.usesLeft = left;
        return true;
      }
    };
  }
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
  function choicesOf(raw, edits, own = []) {
    const found = /* @__PURE__ */ new Map();
    for (const [op, id, on] of [...choicesIn(edits), ...own]) found.set(`${op} ${id}`, [op, id, on]);
    const props = new Map([...raw?.properties || [], ...edits?.added || []].map((p) => [p._id, p]));
    return [...found.values()].flatMap(([op, id, on]) => {
      const p = props.get(id);
      return !p || on === !!(op === "switch" ? p.enabled : p.prepared) ? [] : [[op, id, on, p.name || ""]];
    });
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
  var sharedIn = (state) => isPlay(state?.shared?.play) && num2(state.shared.at) > 0 ? state.shared : null;
  function waitingSync(state, synced) {
    const shared = sharedIn(state);
    return shared && shared.at > (synced || 0) ? shared : null;
  }
  function sheetsIn(state, here, play) {
    const sheets = [{ app: here, play, at: num2(state?.[here]?.savedAt) }];
    for (const app of Object.keys(SHEETS)) {
      const record = state?.[app];
      if (app === here || !isPlay(record?.play)) continue;
      const waiting = waitingSync(state, record.play.synced);
      sheets.push(waiting ? { app, play: overlay(record.play, waiting.play), at: Math.max(num2(record.savedAt), waiting.at) } : { app, play: record.play, at: num2(record.savedAt) });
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
      if (!answer) return;
      const mine = answer.from === here;
      const play = { ...mine ? sheet.playNow() : sheets.find((s) => s.app === answer.from).play };
      delete play.synced;
      const last = sharedIn(state)?.at || 0;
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

  // src/owlbear-cc-core-entry.js
  window.CarmaCloudsCore = {
    applyEdits,
    applyOp,
    emptyEdits,
    describeChosen,
    fromOthers,
    keepChosen,
    noteChosen,
    seedChosen,
    setSync,
    SHEETS,
    choicesToTake,
    choicesInEdits: choicesIn,
    choicesOf,
    owlbearUses,
    playOf,
    roll20Uses,
    syncSheets,
    waitingSync,
    writePlay,
    NORMALIZE_VERSION,
    normalize,
    resolveDamageFormula,
    deriveDnd,
    renderCharacterSheet,
    saveText,
    updateLiveValues,
    h,
    setChildren,
    mountCharacterIR,
    offerPrepare,
    fetchCharacterIR,
    adjustPool,
    applyGains,
    comesBack,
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
})();
