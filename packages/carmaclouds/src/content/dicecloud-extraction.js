/**
 * Comprehensive DiceCloud character data extraction
 * Copied from proven OwlCloud implementation
 */

import { normalize } from '@carmaclouds/core/ir';
import { align, barResources } from '../common/ir-align.js';
import { debugLog } from '../common/log.js';
import { simplifyBetweenDice } from '../common/safe-math.js';

// Standardized DiceCloud variable names
const STANDARD_VARS = {
  abilities: ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'],
  abilityMods: ['strengthMod', 'dexterityMod', 'constitutionMod', 'intelligenceMod', 'wisdomMod', 'charismaMod'],
  saves: ['strengthSave', 'dexteritySave', 'constitutionSave', 'intelligenceSave', 'wisdomSave', 'charismaSave'],
  skills: [
    'acrobatics', 'animalHandling', 'arcana', 'athletics', 'deception', 'history',
    'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception',
    'performance', 'persuasion', 'religion', 'sleightOfHand', 'stealth', 'survival'
  ],
  combat: ['armorClass', 'hitPoints', 'speed', 'initiative', 'proficiencyBonus']
};

/** A number from a DiceCloud value, which may be a number or { value, total }. */
function numberOf(field) {
  if (typeof field === 'number') return Number.isFinite(field) ? field : undefined;
  if (field && typeof field === 'object') return numberOf(field.value ?? field.total);
  const n = Number(field);
  return field !== '' && field != null && Number.isFinite(n) ? n : undefined;
}

/** An attack roll as Roll20 rolls it: a bare bonus such as 7 becomes 1d20+7. */
function attackFormula(roll) {
  const text = String(roll ?? '').trim();
  if (!text || /d20/i.test(text) || !/^[+-]?\s*\d+$/.test(text)) return text;
  const bonus = parseInt(text.replace(/\s/g, ''), 10);
  return bonus >= 0 ? `1d20+${bonus}` : `1d20${bonus}`;
}

/** "V, S, M (a pinch of sand)" from a DiceCloud spell's verbal, somatic and material fields. */
function spellComponents(spell) {
  if (typeof spell.components === 'string' && spell.components) return spell.components;
  const parts = [];
  if (spell.verbal) parts.push('V');
  if (spell.somatic) parts.push('S');
  if (spell.material) parts.push(typeof spell.material === 'string' ? `M (${spell.material})` : 'M');
  return parts.join(', ');
}

/** DiceCloud's own timing for an action, in the sheet's terms. */
const ACTION_TYPES = { action: 'action', bonus: 'bonus', reaction: 'reaction', free: 'free', long: 'action', event: 'free' };

/**
 * Hit dice: DiceCloud has one hitDice attribute per class (D8HitDice, D10HitDice).
 * Wild Shape forms have their own; those aren't the character's.
 */
function extractHitDice(properties, variables, className, level) {
  const normDie = (s) => {
    const m = String(s ?? '').match(/d?\s*(\d+)/i);
    return m ? `d${m[1]}` : null;
  };
  const pools = (properties || []).filter((p) => p && p.type === 'attribute' && p.attributeType === 'hitDice'
    && !/wildshape/i.test(p.variableName || '') && isValidProperty(p));
  if (pools.length > 0) {
    let current = 0;
    let max = 0;
    for (const p of pools) {
      current += numberOf(p.value) ?? 0;
      max += numberOf(p.total) ?? numberOf(p.value) ?? 0;
    }
    const biggest = pools.slice().sort((a, b) => (numberOf(normDie(b.hitDiceSize)?.slice(1)) || 0) - (numberOf(normDie(a.hitDiceSize)?.slice(1)) || 0))[0];
    return {
      current, max,
      type: normDie(biggest.hitDiceSize) || normDie(biggest.name) || 'd8',
      pools: pools.map((p) => ({ type: normDie(p.hitDiceSize) || 'd8', current: numberOf(p.value) ?? 0, max: numberOf(p.total) ?? 0 })),
    };
  }
  const classLower = (className || '').toLowerCase();
  const hitDieMap = {
    barbarian: 12, fighter: 10, paladin: 10, ranger: 10,
    bard: 8, cleric: 8, druid: 8, monk: 8, rogue: 8, warlock: 8, artificer: 8,
    sorcerer: 6, wizard: 6,
  };
  let hitDieType = 8;
  for (const [cls, die] of Object.entries(hitDieMap)) {
    if (classLower.includes(cls)) { hitDieType = die; break; }
  }
  const used = numberOf(variables?.hitDiceUsed) ?? 0;
  return { current: Math.max(0, (level || 1) - used), max: level || 1, type: `d${hitDieType}` };
}

/**
 * Every DiceCloud variable as a plain value, for formulas and class features
 * that look one up by name (ki, sorceryPoints, channelDivinity, ...). Pools
 * that get spent also get a <name>Max with their total.
 */
function extractOtherVariables(variables) {
  const out = {};
  for (const [name, variable] of Object.entries(variables || {})) {
    if (name.startsWith('_')) continue;
    const value = variable && typeof variable === 'object' ? variable.value : variable;
    if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') out[name] = value;
  }
  for (const [name, variable] of Object.entries(variables || {})) {
    const spendable = ['resource', 'healthBar', 'hitDice', 'spellSlot'].includes(variable?.attributeType);
    const total = numberOf(variable?.total);
    if (spendable && total !== undefined && out[`${name}Max`] === undefined) out[`${name}Max`] = total;
  }
  return out;
}

/** Resistances, immunities and vulnerabilities from damageMultiplier properties. */
function extractDamageMultipliers(properties) {
  const result = { resistances: [], immunities: [], vulnerabilities: [] };
  for (const p of properties || []) {
    if (!p || p.type !== 'damageMultiplier' || !isValidProperty(p) || !Array.isArray(p.damageTypes)) continue;
    const list = p.value === 0 ? result.immunities : p.value === 0.5 ? result.resistances : p.value === 2 ? result.vulnerabilities : null;
    if (!list) continue;
    for (const type of p.damageTypes) if (type && !list.includes(type)) list.push(type);
  }
  return result;
}

/** Languages and armour, weapon and tool proficiencies. */
function extractProficiencies(properties) {
  const kinds = { language: 'languages', armor: 'armor', weapon: 'weapons', tool: 'tools' };
  const result = { languages: [], armor: [], weapons: [], tools: [] };
  for (const p of properties || []) {
    const key = p && p.type === 'skill' && kinds[p.skillType];
    if (!key || !p.name || !isValidProperty(p)) continue;
    if ((numberOf(p.proficiency) ?? 1) <= 0) continue;
    if (!result[key].includes(p.name)) result[key].push(p.name);
  }
  return result;
}

/** The spell list, item or other parent a property sits under, by name. */
function parentNamed(property, byId, types) {
  const ancestors = Array.isArray(property.ancestors) ? property.ancestors : [];
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const id = typeof ancestors[i] === 'object' ? ancestors[i].id : ancestors[i];
    const parent = byId.get(id);
    if (parent && types.includes(parent.type)) return parent;
  }
  return null;
}

/**
 * Validates if a property should be included (compensates for DiceCloud API cache issues)
 * Returns false for inactive, disabled, or likely-deleted items
 */
function isValidProperty(property) {
  if (!property) return false;

  // Filter out explicitly inactive or disabled items
  if (property.inactive === true || property.disabled === true) return false;

  // Filter out removed items (DiceCloud sometimes uses this flag)
  if (property.removed === true || property.soft_removed === true) return false;

  // Filter out items with null/undefined critical IDs (corrupted data)
  if (!property._id && !property.id) return false;

  return true;
}

/**
 * Normalizes a name for duplicate detection
 * Handles common variations: "Use a d8 Hit Die" vs "Using a d8 Hit Dice"
 */
function normalizeNameForDedupe(name) {
  if (!name) return '';

  return name
    .toLowerCase()
    .trim()
    // Remove common articles and prepositions
    .replace(/\b(a|an|the)\b/g, '')
    // Normalize verb forms (using -> use, adding -> add, etc)
    .replace(/ing\b/g, '')
    // Normalize plurals (dice -> die, dies -> die)
    .replace(/dice/g, 'die')
    .replace(/ies\b/g, 'y')
    .replace(/s\b/g, '')
    // Remove all non-alphanumeric except spaces
    .replace(/[^a-z0-9\s]/g, '')
    // Collapse multiple spaces
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deduplicates an array of items based on normalized name similarity
 * Keeps the first occurrence of each unique normalized name
 */
/** Same name, but not the same thing: what keeps two spells or actions apart. */
const spellKind = (s) => JSON.stringify([s.level, s.castWithoutSpellSlots, s.uses, s.damage]);
const costsOf = (a) => [...(a.resources?.attributesConsumed || []), ...(a.resources?.itemsConsumed || [])]
  .map((c) => [c.variableName || c.itemId || c.tag, numberOf(c.quantity)]);
const actionKind = (a) => JSON.stringify([a.attackRoll, a.damage, a.moreDamage, a.uses, costsOf(a)]);

function deduplicateByName(items, kindOf = () => '') {
  const seen = new Set();
  return items.filter(item => {
    // What the player added on the sheet always shows, whatever its name.
    if (String(item.id || '').startsWith('custom-')) return true;
    const normalized = normalizeNameForDedupe(item.name) + kindOf(item);
    if (seen.has(normalized)) {
      return false; // Skip duplicate
    }
    seen.add(normalized);
    return true;
  });
}

// DiceCloud v2 has no currency variables; coins are inventory items named
// "Copper piece", "Gold piece", etc. Map an item name to its denomination.
const COIN_DENOMINATIONS = { copper: 'cp', silver: 'sp', electrum: 'ep', gold: 'gp', platinum: 'pp' };
function coinDenomination(name) {
  const m = String(name || '').trim().match(/^(copper|silver|electrum|gold|platinum)\s+pieces?\b/i);
  return m ? COIN_DENOMINATIONS[m[1].toLowerCase()] : null;
}

/**
 * Sum coin-item quantities from the raw properties into { pp, gp, ep, sp, cp }.
 * Reads the real `quantity` (the inventory parser elsewhere forces it to >=1).
 */
function extractCurrency(properties) {
  const currency = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  if (!Array.isArray(properties)) return currency;
  for (const p of properties) {
    if (!p || p.type !== 'item') continue;
    const denom = coinDenomination(p.name);
    if (!denom) continue;
    const qty = typeof p.quantity === 'number' ? p.quantity : Number(p.quantity) || 0;
    currency[denom] += qty;
  }
  return currency;
}

/**
 * Derive the background name from properties. DiceCloud models a background as a
 * `propertySlot` (tagged 'backgroundSlot') filled by a folder; that folder's name
 * is the chosen background (e.g. Acolyte, Soldier, Sage).
 */
function extractBackground(properties) {
  if (!Array.isArray(properties)) return '';
  const slot = properties.find(p => p && p.type === 'propertySlot' &&
    (p.name === 'Background' || (Array.isArray(p.tags) && p.tags.includes('backgroundSlot'))));
  if (!slot || !slot._id) return '';
  // The filling folder is a direct child of the slot; slotFillerType isn't
  // reliably set, so match on the parent link alone.
  const fillers = properties.filter(p => p && p.type === 'folder' && p.parent && p.parent.id === slot._id);
  const filler = fillers.find(p => Array.isArray(p.tags) && p.tags.includes('background')) || fillers[0];
  return filler && filler.name ? String(filler.name).trim() : '';
}

/**
 * Evaluates DiceCloud conditional expressions in text
 * Handles patterns like: [variable > 1 ? "text" : ""] or [variable ? "text" : ""]
 * @param {string} text - Text potentially containing conditionals
 * @param {object} variables - DiceCloud variables object for evaluation
 * @returns {string} Text with conditionals evaluated or cleaned
 */
function evaluateConditionals(text, variables = {}) {
  if (!text || typeof text !== 'string') return text;

  // Match DiceCloud conditional syntax: [condition ? "text" : "fallback"]
  // Supports nested quotes and multiple conditions
  const conditionalPattern = /\[([^\[\]]+)\s*\?\s*"([^"]*)"\s*:\s*"([^"]*)"\]/g;

  let result = text;
  let match;

  while ((match = conditionalPattern.exec(text)) !== null) {
    const fullMatch = match[0];
    const condition = match[1].trim();
    const trueText = match[2];
    const falseText = match[3];

    // Try to evaluate the condition
    let shouldShow = false;

    // Handle comparison operators: >, <, >=, <=, ==, !=
    const comparisonMatch = condition.match(/^(\w+)\s*(>|<|>=|<=|==|!=)\s*(.+)$/);
    if (comparisonMatch) {
      const varName = comparisonMatch[1];
      const operator = comparisonMatch[2];
      const compareValue = comparisonMatch[3].trim();

      // Get variable value (case-sensitive first, then try lowercase)
      let varValue = variables[varName];
      if (varValue === undefined) {
        varValue = variables[varName.toLowerCase()];
      }

      // Convert to number if possible
      const numVarValue = parseFloat(varValue);
      const numCompareValue = parseFloat(compareValue);

      if (!isNaN(numVarValue) && !isNaN(numCompareValue)) {
        switch (operator) {
          case '>': shouldShow = numVarValue > numCompareValue; break;
          case '<': shouldShow = numVarValue < numCompareValue; break;
          case '>=': shouldShow = numVarValue >= numCompareValue; break;
          case '<=': shouldShow = numVarValue <= numCompareValue; break;
          case '==': shouldShow = numVarValue === numCompareValue; break;
          case '!=': shouldShow = numVarValue !== numCompareValue; break;
        }
      } else {
        // String comparison fallback
        switch (operator) {
          case '==': shouldShow = varValue == compareValue; break;
          case '!=': shouldShow = varValue != compareValue; break;
        }
      }
    } else {
      // Simple boolean check (variable exists and is truthy)
      const varName = condition;
      let varValue = variables[varName];
      if (varValue === undefined) {
        varValue = variables[varName.toLowerCase()];
      }

      // Check if truthy (non-zero, non-empty, true)
      shouldShow = !!(varValue && varValue !== 0 && varValue !== '0' && varValue !== false);
    }

    // Replace the conditional with the appropriate text
    result = result.replace(fullMatch, shouldShow ? trueText : falseText);
  }

  return result;
}

/**
 * Evaluates and cleans damage formulas by substituting variables
 * Handles DiceCloud formula syntax like: 1d10 + floor((level+1)/6)d10
 * @param {string} formula - Damage formula potentially containing variables
 * @param {object} variables - DiceCloud variables object for evaluation
 * @returns {string} Formula with variables evaluated
 */
function evaluateDamageFormula(formula, variables = {}) {
  if (!formula || typeof formula !== 'string') return formula;

  let result = formula;

  // Helper to get variable value (case-insensitive)
  const getVar = (name) => {
    if (!name) return undefined;
    // Try exact case, then lowercase
    let v = variables[name];
    if (v === undefined) v = variables[name.toLowerCase()];
    if (v === undefined) return undefined;
    // DiceCloud variables are usually objects like { value, total }; extract the
    // numeric value so bare references (e.g. layOnHandsAmount) resolve.
    if (v !== null && typeof v === 'object') return v.value ?? v.total ?? undefined;
    return v;
  };

  // Replace variable references with their values
  // Match word boundaries to avoid partial replacements
  const variablePattern = /\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g;

  result = result.replace(variablePattern, (match, varName) => {
    // Don't replace dice notation (d followed by numbers)
    if (varName === 'd' || varName === 'D') return match;

    // Don't replace common math functions
    if (['floor', 'ceil', 'round', 'abs', 'min', 'max'].includes(varName.toLowerCase())) {
      return match;
    }

    const value = getVar(varName);
    if (value !== undefined) {
      // Convert to number if possible
      const numValue = parseFloat(value);
      return isNaN(numValue) ? match : String(numValue);
    }

    return match;
  });

  // Evaluate mathematical expressions safely
  try {
    // Only evaluate if the formula contains parentheses or operators (not just dice notation)
    if (/[\(\)\+\-\*\/]/.test(result)) {
      // Replace floor/ceil/round with Math equivalents for evaluation
      let evalFormula = result
        .replace(/\bfloor\s*\(/gi, 'Math.floor(')
        .replace(/\bceil\s*\(/gi, 'Math.ceil(')
        .replace(/\bround\s*\(/gi, 'Math.round(')
        .replace(/\babs\s*\(/gi, 'Math.abs(')
        .replace(/\bmin\s*\(/gi, 'Math.min(')
        .replace(/\bmax\s*\(/gi, 'Math.max(');

      // Extract dice notation parts to preserve them
      const diceParts = [];
      evalFormula = evalFormula.replace(/(\d+)d(\d+)/gi, (match) => {
        diceParts.push(match);
        return `__DICE${diceParts.length - 1}__`;
      });

      // Try to evaluate the non-dice parts
      // Split by dice placeholders and evaluate each numeric part
      const parts = evalFormula.split(/(__DICE\d+__)/);
      const evaluatedParts = parts.map(part => {
        if (part.startsWith('__DICE')) {
          const index = parseInt(part.match(/\d+/)[0]);
          return diceParts[index];
        }

        // Work out pure arithmetic, keeping the + or - that joins it to the dice.
        return simplifyBetweenDice(part);
      });

      result = evaluatedParts.join('');
    }
  } catch (e) {
    // If evaluation fails, return the variable-substituted version
    console.warn('Failed to evaluate damage formula:', formula, e);
  }

  // Clean up any malformed syntax
  result = result
    .replace(/\)\s*d\s*s/gi, 'd10')  // Fix ")ds" artifacts
    .replace(/\(\s*\)/g, '')  // Remove empty parentheses
    .replace(/\+\s*\+/g, '+')  // Fix double plus signs
    .replace(/\s+/g, ' ')  // Normalize whitespace
    .trim();

  return result;
}

/**
 * Evaluate a flat arithmetic string (digits and + - * / only, with precedence).
 * Returns null when it isn't pure arithmetic. No eval(), so CSP-safe.
 */
function evalArith(expr) {
  if (typeof expr !== 'string' || !/^[\d+\-*/.\s]+$/.test(expr)) return null;
  const tokens = expr.replace(/\s+/g, '').match(/\d+\.?\d*|[+\-*/]/g);
  if (!tokens || tokens.length === 0) return null;
  const terms = [parseFloat(tokens[0])];
  if (isNaN(terms[0])) return null;
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const n = parseFloat(tokens[i + 1]);
    if (isNaN(n)) return null;
    if (op === '*') terms[terms.length - 1] *= n;
    else if (op === '/') terms[terms.length - 1] /= n;
    else if (op === '+') terms.push(n);
    else if (op === '-') terms.push(-n);
    else return null;
  }
  const sum = terms.reduce((a, b) => a + b, 0);
  return isFinite(sum) ? sum : null;
}

/**
 * Build a map of DiceCloud roll variableName -> its calculation string.
 * DiceCloud spell damage often references a sibling `roll` property by name
 * (e.g. a damage of "thunderwaveDamage" where a roll property named
 * "Thunderwave Damage" has variableName "thunderwaveDamage" and the real
 * formula "[2,3,...][slotLevel]d8"). The variable itself is empty, so the
 * formula has to be pulled from the roll property.
 */
/**
 * Pick the best formula string from a DiceCloud calculation object. Prefer the
 * resolved `value` when it's already clean dice/number (e.g. "3d6", "12") so we
 * use the work DiceCloud already did; fall back to the raw `calculation` for
 * runtime-scaled forms (e.g. "[2,3,...][slotLevel]d8") that we resolve ourselves.
 */
function bestFormula(obj) {
  if (obj == null) return '';
  if (typeof obj === 'string') return obj;
  if (typeof obj === 'number') return String(obj);
  const val = obj.value;
  const calc = obj.calculation;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string' && val && !/[\[\]]/.test(val) && /^[0-9dD+\-*/(). ]+$/.test(val.replace(/\s/g, ''))) {
    return val;
  }
  return calc || (typeof val === 'string' ? val : '');
}

function buildRollVarMap(properties) {
  const map = {};
  for (const p of (properties || [])) {
    // Note: spell damage rolls are normally `inactive`/`deactivatedByAncestor`
    // (they only contribute when the spell is cast), so we must NOT skip those;
    // we just need their formula for reference resolution.
    if (!p) continue;
    if (p.type === 'roll' && p.variableName && p.roll) {
      const calc = bestFormula(p.roll);
      if (calc) map[p.variableName] = calc;
    }
  }
  return map;
}

/**
 * Resolve DiceCloud spell-scaling syntax in a damage/roll formula into plain
 * dice, at the given (base) slot level:
 *  - `slotLevel`            -> the numeric slot level
 *  - roll-variable refs     -> the referenced roll's formula (recursively)
 *  - `[a,b,c,...][n]`       -> the nth element (DiceCloud arrays are 1-based)
 *  - `(1+3)` / `(slotLevel)`-> evaluated arithmetic, so `(slotLevel+3)d6` -> `4d6`
 * Anything it can't resolve is left untouched. Run before evaluateDamageFormula.
 */
function resolveDiceCloudScaling(formula, rollVarMap, slotLevel, depth = 0) {
  if (!formula || typeof formula !== 'string' || depth > 6) return formula;
  let out = formula;

  // slotLevel -> number
  out = out.replace(/\bslotLevel\b/g, String(slotLevel));

  // Substitute roll-variable references with their (recursively resolved) formula
  out = out.replace(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g, (name) => {
    if (name === 'd' || name === 'D') return name;
    if (rollVarMap && Object.prototype.hasOwnProperty.call(rollVarMap, name)) {
      const sub = resolveDiceCloudScaling(rollVarMap[name], rollVarMap, slotLevel, depth + 1);
      return /[+\-]/.test(sub) ? `(${sub})` : sub;
    }
    return name;
  });

  // 1-based array index: [a,b,c,...][n] -> the nth element
  out = out.replace(/\[\s*([^\[\]]+?)\s*\]\s*\[\s*(\d+)\s*\]/g, (m, list, idx) => {
    const arr = list.split(',').map(s => s.trim());
    const i = parseInt(idx, 10) - 1;
    return (i >= 0 && i < arr.length) ? arr[i] : m;
  });

  // Evaluate pure-arithmetic parenthesized groups: (1+3) -> 4, (1) -> 1
  out = out.replace(/\(\s*([0-9+\-*/.\s]+?)\s*\)/g, (m, expr) => {
    const v = evalArith(expr);
    return (v !== null) ? String(v) : m;
  });

  return out;
}

/**
 * Determines hit die type from character class (D&D 5e)
 */
function getHitDieTypeFromClass(levels) {
  const hitDiceMap = {
    'barbarian': 'd12',
    'fighter': 'd10',
    'paladin': 'd10',
    'ranger': 'd10',
    'bard': 'd8',
    'cleric': 'd8',
    'druid': 'd8',
    'monk': 'd8',
    'rogue': 'd8',
    'warlock': 'd8',
    'sorcerer': 'd6',
    'wizard': 'd6'
  };

  if (levels && levels.length > 0) {
    const primaryClass = levels[0]?.name?.toLowerCase() || '';
    for (const [classKey, die] of Object.entries(hitDiceMap)) {
      if (primaryClass.includes(classKey)) {
        return die;
      }
    }
  }

  return 'd8'; // Default
}

/**
 * Parses API response into structured character data
 */
export function parseCharacterData(apiData, characterId) {
  debugLog('CarmaClouds: Parsing character data...');

  if (!apiData.creatures || apiData.creatures.length === 0) {
    console.error('CarmaClouds: No creatures found in API response');
    throw new Error('No character data found in API response');
  }

  const creature = apiData.creatures[0];
  const variables = (apiData.creatureVariables && apiData.creatureVariables[0]) || {};
  const properties = apiData.creatureProperties || [];

  debugLog('CarmaClouds: Creature:', creature.name);
  debugLog('CarmaClouds: Variables count:', Object.keys(variables).length);
  debugLog('CarmaClouds: Properties count:', properties.length);

  // Extract character name early to ensure proper scope
  const characterName = creature.name || '';

  // Calculate AC from multiple sources
  const calculateArmorClass = () => {
    // Helper: try to coerce a variety of shapes into a numeric AC
    const extractNumeric = (val) => {
      if (val === null || val === undefined) return null;
      if (typeof val === 'number' && !isNaN(val)) return val;
      if (typeof val === 'string') {
        const parsed = parseFloat(val);
        return isNaN(parsed) ? null : parsed;
      }
      if (typeof val === 'object') {
        if (val.total !== undefined && typeof val.total === 'number') return val.total;
        if (val.value !== undefined && typeof val.value === 'number') return val.value;
        if (val.calculation && typeof val.calculation === 'string') {
          const bm = val.calculation.match(/^(\d+)/);
          if (bm) return parseInt(bm[1]);
        }
      }
      return null;
    };

    // Check if Dicecloud provided a calculated AC (most reliable)
    if (variables.armorClass && (variables.armorClass.total || variables.armorClass.value)) {
      const variableAC = variables.armorClass.total || variables.armorClass.value;
      debugLog(`CarmaClouds: Using Dicecloud's calculated AC: ${variableAC}`);
      return variableAC;
    }

    // Try denormalizedStats
    if (creature && creature.denormalizedStats) {
      const tryKeys = ['armorClass', 'ac', 'armor'];
      for (const k of tryKeys) {
        if (creature.denormalizedStats.hasOwnProperty(k)) {
          const num = extractNumeric(creature.denormalizedStats[k]);
          if (num !== null) {
            debugLog(`CarmaClouds: Using denormalizedStats.${k}:`, num);
            return num;
          }
        }
      }
    }

    // Check variables for AC
    const varNamesToCheck = ['armor', 'armorClass', 'armor_class', 'ac', 'acTotal'];
    for (const vn of varNamesToCheck) {
      if (variables.hasOwnProperty(vn)) {
        const v = variables[vn];
        const candidate = extractNumeric(v && (v.total ?? v.value ?? v));
        if (candidate !== null) {
          debugLog(`CarmaClouds: Using variable ${vn}:`, candidate);
          return candidate;
        }
      }
    }

    // Calculate from properties (base + armor + bonuses)
    let baseAC = 10;
    let armorAC = null;
    const acBonuses = [];

    properties.forEach(prop => {
      if (prop.inactive || prop.disabled) return;

      const hasArmorStat = prop.stat === 'armor' ||
                          (Array.isArray(prop.stats) && prop.stats.includes('armor'));

      if (hasArmorStat) {
        let amount = null;
        if (typeof prop.amount === 'number') {
          amount = prop.amount;
        } else if (typeof prop.amount === 'string') {
          amount = parseFloat(prop.amount);
        }

        if (amount !== null && !isNaN(amount)) {
          const operation = prop.operation || '';

          if (operation === 'base' || operation === 'Base value') {
            if (armorAC === null || amount > armorAC) {
              armorAC = amount;
            }
          } else if (operation === 'add' || operation === 'Add') {
            acBonuses.push({ name: prop.name, amount });
          }
        }
      }
    });

    let finalAC = armorAC !== null ? armorAC : baseAC;
    acBonuses.forEach(bonus => {
      finalAC += bonus.amount;
    });

    debugLog('CarmaClouds: Calculated AC:', finalAC);
    return finalAC;
  };

  // Extract race, class, and level from properties
  let characterRace = 'Unknown';
  let characterClass = '';
  let characterLevel = 0;
  const uniqueClasses = new Set();
  let raceFound = false;

  debugLog('CarmaClouds: Extracting basic character info...');

  // Debug: Log all property types to help identify race
  const propertyTypes = {};
  properties.forEach(prop => {
    if (prop && prop.type) {
      propertyTypes[prop.type] = (propertyTypes[prop.type] || 0) + 1;
    }
  });
  debugLog('CarmaClouds: Property types in character:', propertyTypes);

  // Check if race is stored directly on creature
  if (creature.race) {
    debugLog('CarmaClouds: Found race on creature:', creature.race);
    characterRace = creature.race;
    raceFound = true;
  }
  if (creature.denormalizedStats && creature.denormalizedStats.race) {
    debugLog('CarmaClouds: Found race in denormalizedStats:', creature.denormalizedStats.race);
    characterRace = creature.denormalizedStats.race;
    raceFound = true;
  }

  for (const prop of properties) {
    if (!prop) continue;

    // Check for race as a folder (DiceCloud often stores races as folders)
    // Look for folders with common race names at the top level
    if (!raceFound && prop.type === 'folder' && prop.name) {
      const commonRaces = ['half-elf', 'half-orc', 'dragonborn', 'tiefling', 'halfling', 'human', 'elf', 'dwarf', 'gnome', 'orc', 'goblin', 'kobold', 'warforged', 'tabaxi', 'kenku', 'aarakocra', 'genasi', 'aasimar', 'firbolg', 'goliath', 'triton', 'yuan-ti', 'tortle', 'lizardfolk', 'bugbear', 'hobgoblin', 'changeling', 'shifter', 'kalashtar'];
      const nameMatchesRace = commonRaces.some(race => new RegExp(`\\b${race}\\b`, 'i').test(prop.name));
      if (nameMatchesRace) {
        const parentDepth = prop.ancestors ? prop.ancestors.length : 0;
        if (parentDepth <= 2) { // Top-level or near top-level folder
          debugLog('CarmaClouds: Found race folder:', prop.name);
          characterRace = prop.name;
          raceFound = true;
        }
      }
    }

    // Extract race for preview - check multiple possible types
    if (!raceFound && (prop.type === 'race' || prop.type === 'species' || prop.type === 'characterRace')) {
      if (prop.name) {
        debugLog('CarmaClouds: Found race property:', prop.type, prop.name);
        characterRace = prop.name;
        raceFound = true;
      }
    }

    // Check if it's a constant named "Race" (DiceCloud v2 stores race as a constant)
    if (!raceFound && prop.type === 'constant' && prop.name && prop.name.toLowerCase() === 'race') {
      if (prop.value) {
        debugLog('CarmaClouds: Found race as constant:', prop.value);
        characterRace = prop.value;
        raceFound = true;
      }
    }

    // Extract class for preview
    if (prop.type === 'class' && prop.name && isValidProperty(prop)) {
      const cleanName = prop.name.replace(/\s*\[Multiclass\]/i, '').trim();
      const normalizedClassName = cleanName.toLowerCase().trim();
      if (!uniqueClasses.has(normalizedClassName)) {
        uniqueClasses.add(normalizedClassName);
        if (characterClass) {
          characterClass += ` / ${cleanName}`;
        } else {
          characterClass = cleanName;
        }
      }
    }

    // Extract level for preview
    if (prop.type === 'classLevel' && !prop.inactive && !prop.disabled) {
      characterLevel += 1;
    }
  }

  // Fallback: Check for race in variables if not found in properties
  if (!raceFound && (!characterRace || characterRace === 'Unknown')) {
    debugLog('CarmaClouds: Race not found in properties, checking variables...');
    const raceVars = Object.keys(variables).filter(key =>
      key.toLowerCase().includes('race') || key.toLowerCase().includes('species')
    );

    if (raceVars.length > 0) {
      debugLog('CarmaClouds: Found race-related variables:', raceVars);

      // Log raw data for each race variable
      raceVars.forEach(varName => {
        debugLog(`CarmaClouds: Raw data for "${varName}":`, variables[varName]);
      });

      // Helper function to format camelCase race names
      const formatRaceName = (name) => {
        if (!name) return null;
        if (name.toLowerCase() === 'custom' || name.toLowerCase() === 'customlineage') {
          return 'Custom Lineage';
        }
        let formatted = name.replace(/([a-z])([A-Z])/g, '$1 $2');
        formatted = formatted.split(' ').map(word =>
          word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        ).join(' ');
        return formatted;
      };

      // Helper function to extract race name from variable name
      const extractRaceFromVarName = (varName) => {
        const raceName = varName.replace(/race$/i, '').replace(/^race$/i, '');
        if (raceName && raceName !== varName.toLowerCase()) {
          return raceName.charAt(0).toUpperCase() + raceName.slice(1);
        }
        return null;
      };

      let raceName = null;
      let subraceName = null;

      // Check for subRace first
      const subRaceVar = raceVars.find(key => key.toLowerCase() === 'subrace');
      if (subRaceVar) {
        const subRaceValue = variables[subRaceVar];
        debugLog('CarmaClouds: Found subRace variable:', subRaceValue);
        if (typeof subRaceValue === 'object' && subRaceValue !== null) {
          if (subRaceValue.name) {
            subraceName = formatRaceName(subRaceValue.name);
          } else if (subRaceValue.text) {
            subraceName = formatRaceName(subRaceValue.text);
          } else if (subRaceValue.value) {
            subraceName = formatRaceName(subRaceValue.value);
          }
        } else if (typeof subRaceValue === 'string') {
          subraceName = formatRaceName(subRaceValue);
        }
        
        // Skip generic labels like "Sub Race" - they're not actual subraces
        if (subraceName && subraceName.toLowerCase() === 'sub race') {
          debugLog('CarmaClouds: Skipping generic "Sub Race" label, looking for actual subrace...');
          subraceName = null;
        }
      }
      
      // If no valid subrace found, look for specific subrace variables
      if (!subraceName) {
        const subraceKeywords = ['fire', 'water', 'air', 'earth', 'firegenasi', 'watergenasi', 'airgenasi', 'earthgenasi'];
        for (const varName of raceVars) {
          const varValue = variables[varName];
          const varNameLower = varName.toLowerCase();
          
          // Check if variable name contains subrace keyword and has truthy value
          if (subraceKeywords.some(kw => varNameLower.includes(kw))) {
            const isActive = typeof varValue === 'boolean' ? varValue : 
                            (typeof varValue === 'object' && varValue !== null && varValue.value === true);
            
            if (isActive || varValue === true) {
              // Extract subrace from variable name
              if (varNameLower.includes('fire')) subraceName = 'Fire';
              else if (varNameLower.includes('water')) subraceName = 'Water';
              else if (varNameLower.includes('air')) subraceName = 'Air';
              else if (varNameLower.includes('earth')) subraceName = 'Earth';
              
              if (subraceName) {
                debugLog('CarmaClouds: Found subrace from variable:', varName, '->', subraceName);
                break;
              }
            }
          }
        }
      }

      // Check for race variable
      const raceVar = raceVars.find(key => key.toLowerCase() === 'race');
      if (raceVar) {
        const raceValue = variables[raceVar];
        debugLog('CarmaClouds: Found race variable:', raceValue);
        if (typeof raceValue === 'object' && raceValue !== null) {
          // Check for nested value.value (DiceCloud constants have this structure)
          if (raceValue.value && typeof raceValue.value === 'object' && raceValue.value.value) {
            raceName = formatRaceName(raceValue.value.value);
            debugLog('CarmaClouds: Extracted race from nested value.value:', raceName);
          } else if (raceValue.value && typeof raceValue.value === 'string') {
            raceName = formatRaceName(raceValue.value);
          } else if (raceValue.name) {
            raceName = formatRaceName(raceValue.name);
          } else if (raceValue.text) {
            raceName = formatRaceName(raceValue.text);
          }
        } else if (typeof raceValue === 'string') {
          raceName = formatRaceName(raceValue);
        }
      }

      // If we didn't find race/subrace with names, look for specific race variables
      if (!raceName) {
        for (const varName of raceVars) {
          const varValue = variables[varName];
          if (typeof varValue === 'object' && varValue !== null && varValue.value === true) {
            const extracted = extractRaceFromVarName(varName);
            if (extracted) {
              raceName = extracted;
              debugLog('CarmaClouds: Extracted race from variable name:', varName, '->', raceName);
              break;
            }
          }
        }
      }

      // Combine race and subrace if we have both
      if (raceName && subraceName) {
        characterRace = `${raceName} - ${subraceName}`;
        debugLog('CarmaClouds: Combined race and subrace:', characterRace);
      } else if (subraceName) {
        characterRace = subraceName;
        debugLog('CarmaClouds: Using subrace as race:', characterRace);
      } else if (raceName) {
        characterRace = raceName;
        debugLog('CarmaClouds: Using race:', characterRace);
      } else {
        debugLog('CarmaClouds: Could not determine race from variables');
      }
    } else {
      debugLog('CarmaClouds: No race variables found');
    }
  }

  // DiceCloud's own total level, when it has one, as the sheet uses it.
  const levelVariable = numberOf(variables.level);
  if (levelVariable > 0) characterLevel = levelVariable;

  debugLog('CarmaClouds: Character preview:', characterName, characterLevel, characterRace, characterClass);

  // Store just raw data + metadata - parsing happens per-VTT when tabs load
  const characterData = {
    // Metadata
    id: creature._id || characterId,
    name: characterName,
    url: window.location.href,
    timestamp: new Date().toISOString(),
    source: 'dicecloud',

    // Preview info (for character lists, etc.)
    preview: {
      race: characterRace,
      class: characterClass || 'Unknown',
      level: characterLevel
    },

    // Raw DiceCloud API data - VTT adapters will parse this as needed
    raw: {
      creature: creature,
      variables: variables,
      properties: properties
    }
  };

  debugLog('CarmaClouds: Successfully stored character data:', characterData.name);
  return characterData;
}

/**
 * Parse raw DiceCloud data into Roll20-specific format
 * Called by RollCloud adapter when tab is loaded
 */
/**
 * Goes up when the parser reads something better, so a sheet made by an older one
 * is worked out again when it's opened (common/sheet-build.js).
 */
export const PARSER_VERSION = 3;

export function parseForRollCloud(rawData) {
  if (!rawData || !rawData.creature || !rawData.variables || !rawData.properties) {
    throw new Error('Invalid raw data format');
  }

  const { creature, variables, properties } = rawData;

  // Map of roll variableName -> formula, so damage that references a roll by name
  // (e.g. "thunderwaveDamage") can be resolved into real dice at parse time.
  const rollVarMap = buildRollVarMap(properties);

  // Extract character name early to ensure proper scope
  const characterName = creature.name || '';

  // Extract race, class, level
  let race = 'Unknown';
  let characterClass = '';
  let level = 0;
  const uniqueClasses = new Set();
  let raceFound = false;

  for (const prop of properties) {
    if (!prop) continue;

    // Check for race as a folder (DiceCloud often stores races as folders)
    if (!raceFound && prop.type === 'folder' && prop.name) {
      const commonRaces = ['half-elf', 'half-orc', 'dragonborn', 'tiefling', 'halfling', 'human', 'elf', 'dwarf', 'gnome', 'orc', 'goblin', 'kobold', 'warforged', 'tabaxi', 'kenku', 'aarakocra', 'genasi', 'aasimar', 'firbolg', 'goliath', 'triton', 'yuan-ti', 'tortle', 'lizardfolk', 'bugbear', 'hobgoblin', 'changeling', 'shifter', 'kalashtar'];
      const nameMatchesRace = commonRaces.some(r => new RegExp(`\\b${r}\\b`, 'i').test(prop.name));
      if (nameMatchesRace) {
        const parentDepth = prop.ancestors ? prop.ancestors.length : 0;
        if (parentDepth <= 2) {
          race = prop.name;
          raceFound = true;
        }
      }
    }

    // Check for race property types
    if (!raceFound && (prop.type === 'race' || prop.type === 'species' || prop.type === 'characterRace')) {
      if (prop.name) {
        race = prop.name;
        raceFound = true;
      }
    }

    // DiceCloud v2 stores race as a constant
    if (!raceFound && prop.type === 'constant' && prop.name && prop.name.toLowerCase() === 'race') {
      if (prop.value) {
        race = prop.value;
        raceFound = true;
      }
    }

    if (prop.type === 'class' && prop.name && isValidProperty(prop)) {
      const cleanName = prop.name.replace(/\s*\[Multiclass\]/i, '').trim();
      const normalizedClassName = cleanName.toLowerCase().trim();
      if (!uniqueClasses.has(normalizedClassName)) {
        uniqueClasses.add(normalizedClassName);
        characterClass = characterClass ? `${characterClass} / ${cleanName}` : cleanName;
      }
    }

    if (prop.type === 'classLevel' && !prop.inactive && !prop.disabled) {
      level += 1;
    }
  }

  // DiceCloud's own total level, when it has one.
  const levelVariable = numberOf(variables.level);
  if (levelVariable > 0) level = levelVariable;

  // Fallback: Check for race in variables if not found in properties
  if (!raceFound && (!race || race === 'Unknown')) {
    const raceVars = Object.keys(variables).filter(key =>
      key.toLowerCase().includes('race') || key.toLowerCase().includes('species')
    );

    if (raceVars.length > 0) {
      // Log raw data for each race variable
      raceVars.forEach(varName => {
        debugLog(`parseForRollCloud: Raw data for "${varName}":`, variables[varName]);
      });

      // Helper function to format camelCase race names
      const formatRaceName = (name) => {
        if (!name) return null;
        if (name.toLowerCase() === 'custom' || name.toLowerCase() === 'customlineage') {
          return 'Custom Lineage';
        }
        let formatted = name.replace(/([a-z])([A-Z])/g, '$1 $2');
        formatted = formatted.split(' ').map(word =>
          word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        ).join(' ');
        return formatted;
      };

      // Helper function to extract race name from variable name
      const extractRaceFromVarName = (varName) => {
        const raceName = varName.replace(/race$/i, '').replace(/^race$/i, '');
        if (raceName && raceName !== varName.toLowerCase()) {
          return raceName.charAt(0).toUpperCase() + raceName.slice(1);
        }
        return null;
      };

      let raceName = null;
      let subraceName = null;

      // Check for subRace first
      const subRaceVar = raceVars.find(key => key.toLowerCase() === 'subrace');
      if (subRaceVar) {
        const subRaceValue = variables[subRaceVar];
        if (typeof subRaceValue === 'object' && subRaceValue !== null) {
          if (subRaceValue.name) {
            subraceName = formatRaceName(subRaceValue.name);
          } else if (subRaceValue.text) {
            subraceName = formatRaceName(subRaceValue.text);
          } else if (subRaceValue.value) {
            subraceName = formatRaceName(subRaceValue.value);
          }
        } else if (typeof subRaceValue === 'string') {
          subraceName = formatRaceName(subRaceValue);
        }
      }

      // Check for race variable
      const raceVar = raceVars.find(key => key.toLowerCase() === 'race');
      if (raceVar) {
        const raceValue = variables[raceVar];
        if (typeof raceValue === 'object' && raceValue !== null) {
          // Check for nested value.value (DiceCloud constants have this structure)
          if (raceValue.value && typeof raceValue.value === 'object' && raceValue.value.value) {
            raceName = formatRaceName(raceValue.value.value);
          } else if (raceValue.value && typeof raceValue.value === 'string') {
            raceName = formatRaceName(raceValue.value);
          } else if (raceValue.name) {
            raceName = formatRaceName(raceValue.name);
          } else if (raceValue.text) {
            raceName = formatRaceName(raceValue.text);
          }
        } else if (typeof raceValue === 'string') {
          raceName = formatRaceName(raceValue);
        }
      }

      // If we didn't find race/subrace with names, look for specific race variables
      if (!raceName) {
        for (const varName of raceVars) {
          const varValue = variables[varName];
          if (typeof varValue === 'object' && varValue !== null && varValue.value === true) {
            const extracted = extractRaceFromVarName(varName);
            if (extracted) {
              raceName = extracted;
              break;
            }
          }
        }
      }

      // Combine race and subrace if we have both
      if (raceName && subraceName) {
        race = `${raceName} - ${subraceName}`;
      } else if (subraceName) {
        race = subraceName;
      } else if (raceName) {
        race = raceName;
      }
    }
  }

  // Build attributes
  const attributes = {};
  STANDARD_VARS.abilities.forEach(ability => {
    attributes[ability] = variables[ability]?.total || variables[ability]?.value || 10;
  });

  // Calculate modifiers
  const attributeMods = {};
  Object.keys(attributes).forEach(attr => {
    attributeMods[attr] = Math.floor((attributes[attr] - 10) / 2);
  });

  // Extract saves
  const saves = {};
  STANDARD_VARS.saves.forEach(save => {
    if (variables[save]) {
      const abilityName = save.replace('Save', '');
      saves[abilityName] = variables[save].total || variables[save].value || 0;
    }
  });

  // Extract skills
  const skills = {};
  STANDARD_VARS.skills.forEach(skill => {
    if (variables[skill]) {
      skills[skill] = variables[skill].total || variables[skill].value || 0;
    }
  });

  // How DiceCloud says a check, save or skill is rolled: with advantage (1) or
  // disadvantage (-1), failing automatically, and notes on when something else applies.
  const rollModes = {};
  [...STANDARD_VARS.abilities, ...STANDARD_VARS.saves, ...STANDARD_VARS.skills].forEach(name => {
    const v = variables[name];
    if (!v || typeof v !== 'object') return;
    const advantage = Math.sign(numberOf(v.advantage) ?? 0);
    const fail = numberOf(v.fail) ?? 0;
    const notes = (Array.isArray(v.conditionalBenefits) ? v.conditionalBenefits : [])
      .map(n => (typeof n === 'string' ? n : n?.value ?? n?.text ?? ''))
      .filter(n => typeof n === 'string' && n.trim());
    if (advantage || fail || notes.length) rollModes[name] = { advantage, fail, notes };
  });

  // Calculate AC using the comprehensive logic
  const calculateAC = () => {
    const extractNumeric = (val) => {
      if (val === null || val === undefined) return null;
      if (typeof val === 'number' && !isNaN(val)) return val;
      if (typeof val === 'string') {
        const parsed = parseFloat(val);
        return isNaN(parsed) ? null : parsed;
      }
      if (typeof val === 'object') {
        if (val.total !== undefined && typeof val.total === 'number') return val.total;
        if (val.value !== undefined && typeof val.value === 'number') return val.value;
      }
      return null;
    };

    // `armor` is DiceCloud's armor class. A variable called armorClass is only
    // that when the sheet keeps it as a stat; some libraries use it for a bonus.
    // Only an active one: a library may switch its armorClass off and keep AC in armor.
    const statNamed = (name) => properties.some((p) => p?.type === 'attribute' && p.variableName === name && isValidProperty(p)
      && !p.inactive && !p.overridden);
    const armor = numberOf(variables.armor);
    const armorClass = numberOf(variables.armorClass);
    if (armorClass && statNamed('armorClass')) return armorClass;
    if (armor) return armor;
    if (armorClass) return armorClass;

    if (creature.denormalizedStats) {
      const tryKeys = ['armorClass', 'ac', 'armor'];
      for (const k of tryKeys) {
        if (creature.denormalizedStats.hasOwnProperty(k)) {
          const num = extractNumeric(creature.denormalizedStats[k]);
          if (num !== null) return num;
        }
      }
    }

    const varNamesToCheck = ['armor', 'armorClass', 'armor_class', 'ac', 'acTotal'];
    for (const vn of varNamesToCheck) {
      if (variables.hasOwnProperty(vn)) {
        const candidate = extractNumeric(variables[vn]?.total ?? variables[vn]?.value ?? variables[vn]);
        if (candidate !== null) return candidate;
      }
    }

    let baseAC = 10;
    let armorAC = null;
    const acBonuses = [];

    properties.forEach(prop => {
      if (prop.inactive || prop.disabled) return;

      const hasArmorStat = prop.stat === 'armor' || (Array.isArray(prop.stats) && prop.stats.includes('armor'));

      if (hasArmorStat) {
        let amount = typeof prop.amount === 'number' ? prop.amount : parseFloat(prop.amount);
        if (!isNaN(amount)) {
          const operation = prop.operation || '';
          if (operation === 'base' || operation === 'Base value') {
            if (armorAC === null || amount > armorAC) armorAC = amount;
          } else if (operation === 'add' || operation === 'Add') {
            acBonuses.push({ name: prop.name, amount });
          }
        }
      }
    });

    let finalAC = armorAC !== null ? armorAC : baseAC;
    acBonuses.forEach(bonus => finalAC += bonus.amount);
    return finalAC;
  };

  // Helper to extract text from DiceCloud text objects and evaluate conditionals
  const extractText = (field) => {
    if (!field) return '';
    let text = '';
    if (typeof field === 'string') {
      text = field;
    } else if (typeof field === 'object') {
      // Prefer DiceCloud's resolved `value` (inline { … } calcs already computed,
      // e.g. "**1d8 + 3**") over the raw `text` template ("**{max(slotLevel,1)}d8
      // + {#spellList.abilityMod}**"), falling back to text when there's no value.
      text = (typeof field.value === 'string' && field.value.trim()) ? field.value : (field.text || '');
    }
    // Evaluate conditionals, then drop leftover markdown bold the sheets don't render.
    return evaluateConditionals(text, variables).replace(/\*\*/g, '');
  };

  const byId = new Map(properties.filter(Boolean).map((p) => [p._id, p]));

  // Parse spells from properties with child attack/damage extraction (exclude inactive/disabled)
  const spells = properties
    .filter(p => p.type === 'spell' && isValidProperty(p))
    .map(spell => {
      // Find child properties (attack rolls, damage) for this spell
      const spellChildren = properties.filter(p => {
        if (p.type !== 'roll' && p.type !== 'damage' && p.type !== 'attack') return false;
        if (p.ancestors && Array.isArray(p.ancestors)) {
          return p.ancestors.some(ancestor => {
            const ancestorId = typeof ancestor === 'object' ? ancestor.id : ancestor;
            return ancestorId === spell._id;
          });
        }
        return false;
      });

      // The spell's own attack roll, else one in its children
      let attackRoll = spell.attackRoll ? bestFormula(spell.attackRoll) : '';
      const attackChild = spellChildren.find(c => c.type === 'attack' || (c.type === 'roll' && c.name && c.name.toLowerCase().includes('attack')));
      if (!attackRoll && attackChild && attackChild.roll) {
        attackRoll = bestFormula(attackChild.roll) || 'use_spell_attack_bonus';
      }

      // If no attack child found, check description for spell attack mentions
      if (!attackRoll) {
        const spellDescription = extractText(spell.description).toLowerCase();
        const spellSummary = extractText(spell.summary).toLowerCase();
        const fullText = `${spellDescription} ${spellSummary}`;

        // Check for ranged or melee spell attack mentions
        const hasSpellAttack = /\b(ranged spell attack|melee spell attack|spell attack roll)\b/.test(fullText);

        if (hasSpellAttack) {
          // Use special flag to indicate spell attack bonus should be used
          attackRoll = 'use_spell_attack_bonus';
          debugLog(`Detected spell attack in description for "${spell.name}", using spell attack bonus`);
        }
      }

      // Evaluate variables in attack roll formula
      if (attackRoll && attackRoll !== 'use_spell_attack_bonus') {
        attackRoll = attackFormula(evaluateDamageFormula(resolveDiceCloudScaling(attackRoll, rollVarMap, spell.level || 1), variables));
      }

      // Extract damage rolls from children
      const damageRolls = [];
      spellChildren.filter(c => c.type === 'damage' || (c.type === 'roll' && c.name && (c.name.toLowerCase().includes('damage') || c.name.toLowerCase().includes('heal')))).forEach(damageChild => {
        let formula = '';
        // Try amount field first (standard damage property)
        if (damageChild.amount) {
          if (typeof damageChild.amount === 'string') {
            formula = damageChild.amount;
          } else if (typeof damageChild.amount === 'object') {
            formula = bestFormula(damageChild.amount);
          }
        }
        // Fallback to roll field (alternative structure)
        else if (damageChild.roll) {
          if (typeof damageChild.roll === 'string') {
            formula = damageChild.roll;
          } else if (typeof damageChild.roll === 'object') {
            formula = bestFormula(damageChild.roll);
          }
        }
        // Fallback to damage field
        else if (damageChild.damage) {
          if (typeof damageChild.damage === 'string') {
            formula = damageChild.damage;
          } else if (typeof damageChild.damage === 'object') {
            formula = bestFormula(damageChild.damage);
          }
        }

        if (formula) {
          // Evaluate variables in damage formula
          const evaluatedFormula = evaluateDamageFormula(resolveDiceCloudScaling(formula, rollVarMap, spell.level || 1), variables);
          damageRolls.push({
            formula: evaluatedFormula,
            type: damageChild.damageType || '',
            name: damageChild.name || ''
          });
        }
      });

      // First damage roll for backward compatibility
      const damage = damageRolls.length > 0 ? damageRolls[0].formula : '';
      const damageType = damageRolls.length > 0 ? damageRolls[0].type : '';

      // Determine spell type (damage, healing, utility)
      let spellType = 'utility';
      if (damageRolls.length > 0) {
        // Check if any damage roll is healing type
        const hasHealingRoll = damageRolls.some(roll =>
          roll.name.toLowerCase().includes('heal') ||
          roll.type.toLowerCase().includes('heal')
        );

        // Also check spell name for healing keywords
        const spellName = (spell.name || '').toLowerCase();
        const hasHealingName = spellName.includes('heal') ||
          spellName.includes('cure') ||
          spellName.includes('regenerat') ||
          spellName.includes('revivif') ||
          spellName.includes('restoration') ||
          spellName.includes('raise') ||
          spellName.includes('resurrect');

        // Check description for healing keywords
        const spellDesc = extractText(spell.description).toLowerCase();
        const hasHealingDesc = spellDesc.includes('regain') && spellDesc.includes('hit point');

        spellType = (hasHealingRoll || hasHealingName || hasHealingDesc) ? 'healing' : 'damage';
      }

      // Detect lifesteal spells (damage + healing based on damage dealt)
      // These spells have both a damage roll and a healing roll, where healing is based on damage
      let isLifesteal = false;
      if (damageRolls.length >= 2) {
        const hasDamageRoll = damageRolls.some(roll =>
          roll.type && roll.type.toLowerCase() !== 'healing'
        );
        const hasHealingRoll = damageRolls.some(roll =>
          roll.type && roll.type.toLowerCase() === 'healing'
        );

        // Check if spell name or description indicates lifesteal
        const spellName = (spell.name || '').toLowerCase();
        const spellDesc = extractText(spell.description).toLowerCase();
        const isVampiric = spellName.includes('vampiric') ||
                          spellDesc.includes('regain') && spellDesc.includes('damage');

        isLifesteal = hasDamageRoll && hasHealingRoll && isVampiric;
      }

      return {
        id: spell._id,
        name: spell.name || 'Unnamed Spell',
        level: spell.level || 0,
        school: spell.school || '',
        spellType: spellType,
        castingTime: spell.castingTime || '',
        range: spell.range || '',
        components: spellComponents(spell),
        verbal: !!spell.verbal,
        somatic: !!spell.somatic,
        material: typeof spell.material === 'string' ? spell.material : '',
        actionType: ACTION_TYPES[spell.actionType] || 'action',
        castWithoutSpellSlots: spell.castWithoutSpellSlots === true,
        uses: numberOf(spell.uses) || 0,
        usesUsed: spell.usesUsed || 0,
        reset: spell.reset || '',
        resources: spell.resources || {},
        source: parentNamed(spell, byId, ['spellList', 'item', 'class', 'feature'])?.name || '',
        duration: spell.duration || '',
        description: extractText(spell.description),
        summary: extractText(spell.summary),
        ritual: spell.ritual || false,
        concentration: spell.concentration || false,
        prepared: spell.prepared !== false,
        alwaysPrepared: spell.alwaysPrepared || false,
        attackRoll: attackRoll,
        damage: damage,
        damageType: damageType,
        damageRolls: damageRolls,
        isLifesteal: isLifesteal
      };
    });

  // Parse actions from properties (exclude inactive/disabled)
  // Includes both type='action' and type='attack' (used by familiars, creature attacks, etc.)
  const actions = properties
    .filter(p => (p.type === 'action' || p.type === 'attack') && p.name && isValidProperty(p))
    .map(action => {
      // Find child properties (attack rolls, damage) for this action
      const actionChildren = properties.filter(p => {
        if (p.type !== 'roll' && p.type !== 'damage' && p.type !== 'attack') return false;
        if (p.ancestors && Array.isArray(p.ancestors)) {
          return p.ancestors.some(ancestor => {
            const ancestorId = typeof ancestor === 'object' ? ancestor.id : ancestor;
            return ancestorId === action._id;
          });
        }
        return false;
      });

      // Extract attack roll from action or children
      // type='action' uses attackRoll field; type='attack' uses roll field directly
      let attackRoll = '';
      let attackCalc = null;
      if (action.attackRoll) {
        attackCalc = action.attackRoll;
        attackRoll = bestFormula(action.attackRoll);
      } else if (action.type === 'attack' && action.roll) {
        // DiceCloud 'attack' properties store the attack roll in the 'roll' field
        attackCalc = action.roll;
        attackRoll = bestFormula(action.roll);
      } else {
        // Check children for attack roll
        const attackChild = actionChildren.find(c => c.type === 'attack' || (c.type === 'roll' && c.name && c.name.toLowerCase().includes('attack')));
        if (attackChild && attackChild.roll) {
          attackCalc = attackChild.roll;
          attackRoll = bestFormula(attackChild.roll);
        }
      }

      // Evaluate variables in attack roll formula
      if (attackRoll) {
        attackRoll = attackFormula(evaluateDamageFormula(resolveDiceCloudScaling(attackRoll, rollVarMap, 1), variables));
      }

      // Extract damage from action or children
      let damage = '';
      let damageType = '';
      if (action.damage) {
        damage = bestFormula(action.damage);
      } else {
        // Check children for damage
        const damageChild = actionChildren.find(c => c.type === 'damage' || (c.type === 'roll' && c.name && c.name.toLowerCase().includes('damage')));
        if (damageChild) {
          // Try amount field first (standard damage property)
          if (damageChild.amount) {
            if (typeof damageChild.amount === 'string') {
              damage = damageChild.amount;
            } else if (typeof damageChild.amount === 'object') {
              damage = bestFormula(damageChild.amount);
            }
          }
          // Fallback to roll field
          else if (damageChild.roll) {
            if (typeof damageChild.roll === 'string') {
              damage = damageChild.roll;
            } else if (typeof damageChild.roll === 'object') {
              damage = bestFormula(damageChild.roll);
            }
          }
          // Fallback to damage field
          else if (damageChild.damage) {
            if (typeof damageChild.damage === 'string') {
              damage = damageChild.damage;
            } else if (typeof damageChild.damage === 'object') {
              damage = bestFormula(damageChild.damage);
            }
          }

          // Extract damage type from child
          if (damageChild.damageType) {
            damageType = damageChild.damageType;
          }
        }
      }

      // Evaluate variables in damage formula
      if (damage) {
        damage = evaluateDamageFormula(resolveDiceCloudScaling(damage, rollVarMap, 1), variables);
      }

      // Fallback to action's damageType if not found in child
      if (!damageType && action.damageType) {
        damageType = action.damageType;
      }

      // Determine action type from tags or name
      // Valid values: 'action', 'bonus', 'reaction', 'free' (must match filter buttons)
      let actionType = 'action'; // default
      const tags = action.tags || [];
      const nameLower = (action.name || '').toLowerCase();
      const summaryLower = extractText(action.summary).toLowerCase();

      // DiceCloud's own timing first, then tags and names for sheets that don't set it
      if (ACTION_TYPES[action.actionType] && action.actionType !== 'action') {
        actionType = ACTION_TYPES[action.actionType];
      } else if (tags.some(t => typeof t === 'string' && t.toLowerCase().includes('bonus'))) {
        actionType = 'bonus';
      } else if (tags.some(t => typeof t === 'string' && t.toLowerCase().includes('reaction'))) {
        actionType = 'reaction';
      } else if (tags.some(t => typeof t === 'string' && t.toLowerCase().includes('free'))) {
        actionType = 'free';
      } else if (tags.some(t => typeof t === 'string' && (t.toLowerCase().includes('legendary') || t.toLowerCase().includes('lair')))) {
        actionType = 'free'; // Legendary actions shown as free actions
      } else if (tags.some(t => typeof t === 'string' && t.toLowerCase().includes('attack'))) {
        actionType = 'action'; // Attacks are actions
      }
      // Check name/summary if tags didn't match
      else if (nameLower.includes('bonus action') || summaryLower.includes('bonus action')) {
        actionType = 'bonus';
      } else if (nameLower.includes('reaction') || summaryLower.includes('reaction')) {
        actionType = 'reaction';
      } else if (nameLower.includes('free action') || summaryLower.includes('free action')) {
        actionType = 'free';
      } else if (attackRoll || damage) {
        // Has attack or damage, likely an attack action
        actionType = 'action';
      }

      return {
        id: action._id,
        name: action.name,
        actionType: actionType,
        description: extractText(action.description),
        summary: extractText(action.summary),
        attackRoll: attackRoll,
        // Advantage, disadvantage or failing that effects aimed at this attack give it.
        attackMode: calcRollMode(attackCalc),
        damage: damage,
        damageType: damageType,
        uses: numberOf(action.uses) || 0,
        usesUsed: action.usesUsed || 0,
        reset: action.reset || '',
        resources: action.resources || {},
        tags: action.tags || [],
        source: parentNamed(action, byId, ['item', 'class', 'feature'])?.name || ''
      };
    });

  // Parse spell slots: try properties first (attributeType === 'spellSlot'), then variable name fallbacks
  const spellSlots = {};
  const slotRanks = {};
  debugLog('Parsing spell slots...');
  debugLog('Available slot variables:', Object.keys(variables).filter(k => k.toLowerCase().includes('slot')));

  // Primary: properties with attributeType === 'spellSlot'
  const spellSlotProps = properties.filter(p => p.type === 'attribute' && p.attributeType === 'spellSlot');
  debugLog('spellSlot properties:', spellSlotProps);
  for (const prop of spellSlotProps) {
    const level = numberOf(prop.spellSlotLevel) || prop.level || parseInt((prop.variableName || '').replace(/\D/g, ''), 10);
    if (prop.variableName === 'pactSlot' || (Array.isArray(prop.tags) && prop.tags.includes('pactSpellSlot'))) continue;
    if (level >= 1 && level <= 9) {
      const slots = { current: prop.value ?? prop.total ?? 0, max: prop.total ?? prop.value ?? 0 };
      // The class's slots win over a feat's extra one (Fey Touched), and active over switched off.
      const rank = [isValidProperty(prop) ? 1 : 0, /^slotLevel\d$/.test(prop.variableName || '') ? 1 : 0, slots.max];
      const other = slotRanks[level];
      const difference = other ? rank.map((r, i) => r - other[i]).find((d) => d !== 0) : 1;
      if (!(difference > 0)) continue;
      slotRanks[level] = rank;
      spellSlots[`level${level}`] = slots;
    }
  }

  // Fallback: try variable names slotLevel1 / spellSlot1
  for (let level = 1; level <= 9; level++) {
    if (spellSlots[`level${level}`]) continue;
    const slotVar = variables[`slotLevel${level}`] || variables[`spellSlot${level}`];
    if (slotVar) {
      const current = slotVar.value ?? 0;
      const max = slotVar.total ?? slotVar.max ?? slotVar.value ?? 0;
      debugLog(`Level ${level} spell slots (variable fallback):`, { current, max, slotVar });
      spellSlots[`level${level}`] = { current, max };
    }
  }

  // Pact Magic (Warlock) is NOT stored as level1-9 slots. DiceCloud models it as a
  // 'pactSlot' attribute (value=current, total=max, tag 'pactSpellSlot') plus a
  // 'pactSlotLevelVisible' stat for the slot level. Emit pactMagicSlots /
  // pactMagicSlotsMax / pactMagicSlotLevel so consumers can show real pact slots
  // instead of defaulting to a full, unused pool.
  const numOf = (v) => {
    if (v == null) return undefined;
    if (typeof v === 'number') return v;
    if (typeof v === 'object') return v.value ?? v.total ?? undefined;
    const n = Number(v); return Number.isFinite(n) ? n : undefined;
  };
  const pactProp = spellSlotProps.find(p =>
    p.variableName === 'pactSlot' || (Array.isArray(p.tags) && p.tags.includes('pactSpellSlot')));
  const pactMax = (pactProp && (pactProp.total ?? pactProp.value)) ?? numOf(variables.pactSlot);
  if (pactMax && pactMax > 0) {
    const pactCurrent = (pactProp && (pactProp.value ?? pactProp.total)) ?? numOf(variables.pactSlot) ?? pactMax;
    const pactLevel = numOf(variables.pactSlotLevelVisible) ?? numOf(variables.pactSlotLevel)
      ?? numOf(variables.pactCasterLevel) ?? 1;
    spellSlots.pactMagicSlots = pactCurrent;
    spellSlots.pactMagicSlotsMax = pactMax;
    spellSlots.pactMagicSlotLevel = pactLevel;
    debugLog(`Pact Magic: ${pactCurrent}/${pactMax} at level ${pactLevel}`);
  }

  debugLog('Final spell slots:', spellSlots);

  // Parse resources from properties (only resource-type attributes)
  const resources = properties
    .filter(p => (p.type === 'resource' || (p.type === 'attribute' && p.attributeType === 'resource')) && isValidProperty(p))
    .map(resource => ({
      id: resource._id,
      name: resource.name || 'Unnamed Resource',
      current: resource.value || resource.currentValue || 0,
      max: resource.total || resource.max || 0,
      reset: resource.reset || '',
      variableName: resource.variableName || resource.varName || ''
    }));

  // Parse inventory from properties (items, equipment, and containers, exclude inactive)
  const weighsNothing = (item) => (item.type === 'container' && !item.carried)
    || (item.ancestors || []).map((a) => byId.get(typeof a === 'object' ? a.id : a))
      .some((c) => c?.type === 'container' && (!c.carried || c.contentsWeightless));
  const inventory = properties
    .filter(p => (p.type === 'item' || p.type === 'equipment' || p.type === 'container') && isValidProperty(p))
    .map(item => ({
      id: item._id,
      name: item.name || 'Unnamed Item',
      quantity: item.quantity ?? 1,
      weight: item.weight || 0,
      value: item.value || 0,
      description: extractText(item.description),
      summary: extractText(item.summary),
      // Not carried, or in something that carries it weightlessly (a bag of holding)
      ...(weighsNothing(item) ? { uncounted: true } : {}),
      equipped: item.equipped || false,
      attuned: item.attuned || false,
      requiresAttunement: item.requiresAttunement || false
    }));

  // Parse triggers from properties (conditional modifiers)
  const triggers = properties
    .filter(p => p.type === 'trigger' && isValidProperty(p))
    .map(trigger => {
      debugLog('Found trigger:', {
        name: trigger.name,
        condition: trigger.condition,
        effects: trigger.effects,
        raw: trigger
      });

      return {
        id: trigger._id,
        name: trigger.name || 'Unnamed Trigger',
        condition: trigger.condition || '',
        description: extractText(trigger.description),
        summary: extractText(trigger.summary),
        tags: trigger.tags || [],
        // Store raw trigger data for edge case handlers
        raw: trigger
      };
    });

  debugLog(`Parsed ${triggers.length} triggers:`, triggers.map(t => t.name));

  // Parse features from properties
  const features = properties
    .filter(p => p && p.type === 'feature' && p.name && isValidProperty(p))
    .map(f => ({
      id: f._id,
      name: f.name,
      description: extractText(f.description),
      summary: extractText(f.summary),
      source: Array.isArray(f.tags) ? f.tags.join(', ') : '',
      uses: (f.uses && (f.uses.max ?? 0) > 0)
        ? { current: f.uses.value ?? f.uses.currentValue ?? 0, max: f.uses.max ?? 0 }
        : undefined,
    }));

  // Extract companions from features
  const companions = extractCompanions(properties);

  // The list with most spells sets the DC, as on the sheet (the IR sorts them).
  const ir = normalize(rawData);
  const mainList = ir.spellLists.find((list) => list.dc);
  const spellList = mainList && properties.find((p) => p && p.type === 'spellList' && isValidProperty(p)
    && numberOf(p.dc) === mainList.dc && (p.name ?? '') === mainList.name);
  const spellAttackBonus = numberOf(spellList?.attackRollBonus) ?? numberOf(variables.spellAttackBonus) ?? null;
  const aligned = align(ir, { spells, actions, spellAttackBonus });
  const perception = variables.perception;
  const passiveFromSkill = perception && typeof perception === 'object'
    ? 10 + (numberOf(perception.value) ?? 0) + (numberOf(perception.passiveBonus) ?? 0) : undefined;
  const deathSave = creature.deathSave || {};
  const multipliers = extractDamageMultipliers(properties);
  const proficiencyLists = extractProficiencies(properties);

  return {
    parserVersion: PARSER_VERSION,
    name: characterName,
    race,
    class: characterClass || 'Unknown',
    level,
    picture: creature.picture || creature.avatarPicture || null,
    xp: numberOf(creature.denormalizedStats?.xp) ?? 0,
    hitDice: extractHitDice(properties, variables, characterClass, level),
    deathSaves: {
      successes: numberOf(deathSave.pass) ?? 0,
      failures: numberOf(deathSave.fail) ?? 0,
      stable: !!deathSave.stable,
    },
    savingThrows: saves,
    passivePerception: numberOf(variables.passivePerception) ?? passiveFromSkill ?? 10 + Math.floor(((attributes.wisdom ?? 10) - 10) / 2),
    spellSaveDC: numberOf(spellList?.dc) ?? numberOf(variables.spellSaveDC) ?? null,
    spellAttackBonus,
    spellcastingAbility: spellList?.ability || '',
    speeds: {
      walk: numberOf(variables.speed) ?? 30,
      fly: numberOf(variables.flySpeed) ?? 0,
      swim: numberOf(variables.swimSpeed) ?? 0,
      climb: numberOf(variables.climbSpeed) ?? 0,
    },
    ...multipliers,
    ...proficiencyLists,
    otherVariables: extractOtherVariables(variables),
    conditions: [],
    background: extractBackground(properties),
    alignment: creature.alignment || '',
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

/**
 * Extract companions from properties (features with companion patterns)
 */
function extractCompanions(properties) {
  debugLog('Extracting companions from features...');
  debugLog('Total properties to check:', properties.length);
  
  // Debug: Check what types of properties we have
  const propertyTypes = new Set();
  properties.forEach(p => {
    if (p && p.type) propertyTypes.add(p.type);
  });
  debugLog('Property types available:', Array.from(propertyTypes).sort());
  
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
  
  // Check all properties, not just features - companions might be stored as actions, notes, or other types
  const potentialCompanions = properties.filter(p => {
    if (!p || !p.name || p.inactive) return false;
    return companionPatterns.some(pattern => pattern.test(p.name));
  });

  debugLog(`Found ${potentialCompanions.length} properties matching companion patterns`);
  potentialCompanions.forEach(prop => {
    debugLog(`Potential companion: "${prop.name}" (type: ${prop.type})`);
  });

  const seenCompanions = new Set();
  
  potentialCompanions.forEach(feature => {
    if (feature.description) {
      debugLog(`Parsing companion: ${feature.name}`);
      const companion = parseCompanionStatBlock(feature.name, feature.description);
      if (companion) {
        // Deduplicate by companion name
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

/**
 * How effects aimed at a roll formula change it, as DiceCloud counts them onto
 * the formula: { advantage: 1 | -1, fail } or null when they don't.
 */
function calcRollMode(calc) {
  if (!calc || typeof calc !== 'object') return null;
  const adv = Number(calc.advantage) || 0;
  const dis = Number(calc.disadvantage) || 0;
  const advantage = adv && !dis ? 1 : dis && !adv ? -1 : 0;
  const fail = (Number(calc.fail) || 0) > 0;
  return advantage || fail ? { advantage, fail } : null;
}

/** A stat block line without Markdown emphasis, quote marks or list dashes. */
function plainLine(line) {
  return String(line || '').replace(/^[\s>]*(?:[-*]\s+)?/, '').replace(/\*\*|__|\*|_(?=\S)|(?<=\S)_/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * One attack from a stat block, such as "Melee Weapon Attack: +5 to hit, reach 5 ft.,
 * one target. Hit: 7 (1d8 + 3) piercing damage." Null when the text isn't an attack.
 */
function parseCompanionAttack(name, text) {
  const kind = text.match(/^((?:Melee or Ranged|Melee|Ranged)\s+(?:Weapon|Spell)\s+Attack)\s*:/i);
  if (!kind) return null;
  const bonus = text.match(/([+\-\u2212])\s*(\d+)\s*to hit/i);
  const where = text.match(/\b(reach\s+\d+\s*ft\.?|range\s+[\d/]+\s*ft\.?)/i);
  const hit = text.match(/Hit:\s*(.+)$/i);
  const hitText = hit ? hit[1].trim() : '';
  // "7 (1d8 + 3)" gives the dice in brackets; otherwise the dice come first, or a flat number.
  const dice = hitText.match(/^\d+\s*\(\s*(\d*d\d+(?:\s*[+\-]\s*\d+)*)\s*\)/i)
    || hitText.match(/^(\d*d\d+(?:\s*[+\-]\s*\d+(?!\s*d))*)/i)
    || hitText.match(/^(\d+)\b/);
  const type = hitText.match(/(\w+)\s+damage/i);
  return {
    name,
    type: 'attack',
    kind: kind[1].replace(/\s+/g, ' '),
    attackBonus: bonus ? (bonus[1] === '+' ? 1 : -1) * parseInt(bonus[2], 10) : null,
    reach: where ? where[1].replace(/\s+/g, ' ').trim() : '',
    damage: dice ? dice[1].replace(/\s+/g, ' ').trim() : '',
    damageType: type ? type[1].toLowerCase() : '',
    hitText,
  };
}

/**
 * Parse companion stat block from description text
 */
function parseCompanionStatBlock(name, description) {
  let descText = typeof description === 'object' ? (description.value || description.text || '') : description;
  
  if (!descText || descText.trim() === '') return null;

  const companion = {
    id: `dc-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    size: '',
    type: '',
    alignment: '',
    ac: 0,
    hp: '',
    speed: '',
    abilities: {},
    senses: '',
    languages: '',
    proficiencyBonus: 0,
    features: [],
    actions: []
  };

  // Parse size/type (e.g., "Small beast, neutral")
  const sizeTypeMatch = descText.match(/(Tiny|Small|Medium|Large|Huge|Gargantuan)\s+(\w+),\s*(\w+)/i);
  if (sizeTypeMatch) {
    companion.size = sizeTypeMatch[1];
    companion.type = sizeTypeMatch[2];
    companion.alignment = sizeTypeMatch[3];
  }

  // Stat blocks come in several shapes: "**AC** 13" or "**Armor Class:** 13 (natural
  // armor)", lines quoted with "> " or listed with "- ", and Markdown around labels.
  const lines = descText.split(/\r?\n/).map(plainLine);
  const field = (label) => {
    for (const line of lines) {
      const m = line.match(new RegExp(`^(?:${label})\\s*:?\\s+(.+)$`, 'i'));
      if (m) return m[1].trim();
    }
    return '';
  };

  const ac = field('AC|Armou?r Class');
  if (ac) companion.ac = parseInt(ac, 10) || 0;

  const hp = field('HP|Hit Points');
  if (hp) {
    companion.hp = hp;
    companion.hpMax = parseInt(hp, 10) || 0;
  }

  companion.speed = field('Speed');
  companion.senses = field('Senses');
  companion.languages = field('Languages');
  const pb = field('Proficiency Bonus');
  if (pb) companion.proficiencyBonus = parseInt(pb.replace(/^\+/, ''), 10) || 0;

  // Abilities: the row of six "14 (+2)" cells under a STR ... CHA header.
  const header = lines.findIndex((line) => /\|\s*STR\s*\|/i.test(line) && /CHA/i.test(line));
  const row = header < 0 ? null : lines.slice(header + 1).find((line) => (line.match(/\d+\s*\([^)]*\)/g) || []).length >= 6);
  if (row) {
    const cells = [...row.matchAll(/(\d+)\s*\(\s*([+\-\u2212]?)\s*(\d+)\s*\)/g)].slice(0, 6);
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach((ability, i) => {
      const cell = cells[i];
      if (cell) companion.abilities[ability] = { score: parseInt(cell[1], 10), modifier: (cell[2] && cell[2] !== '+' ? -1 : 1) * parseInt(cell[3], 10) };
    });
  }

  // Features and attacks: "***Name.*** text". Attacks say what kind they are.
  for (const line of descText.split(/\r?\n/)) {
    const m = line.replace(/^[\s>*-]*(?=\*\*\*|_\*\*|\*\*_)/, '').match(/^(?:\*\*\*|\*\*_|_\*\*)\s*(.+?)\s*[.:]?\s*(?:\*\*\*|_\*\*|\*\*_)\s*[.:]?\s*(.*)$/);
    if (!m) continue;
    const name = m[1].replace(/[.:]$/, '').trim();
    const text = plainLine(m[2]);
    const attack = parseCompanionAttack(name, text);
    if (attack) companion.actions.push(attack);
    else if (text) companion.features.push({ name, description: text });
  }

  // Only return if we found at least some stats
  if (companion.ac > 0 || companion.hp || Object.keys(companion.abilities).length > 0) {
    return companion;
  }

  return null;
}

/**
 * Parse raw DiceCloud data into OwlCloud (Owlbear Rodeo extension) format.
 * This is the format expected by popover.js's populate*Tab functions.
 */
export function parseForOwlCloud(rawData, characterId = null) {
  debugLog('Parsing character for OwlCloud...');

  const base = parseForRollCloud(rawData, characterId);
  const { creature, properties = [], variables = {} } = rawData || {};

  const abilityNames = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];

  // Remap saves: parseForRollCloud returns saves keyed by ability name (e.g. saves.wisdom)
  const savingThrows = {};
  abilityNames.forEach(a => {
    savingThrows[a] = base.saves?.[a] ?? base.attributeMods?.[a] ?? 0;
  });

  // Extract features from properties (parseForRollCloud doesn't include them)
  const features = (properties || [])
    .filter(p => p && p.type === 'feature' && p.name && !p.inactive && !p.disabled && !p.removed && !p.soft_removed)
    .map(p => ({
      name: p.name,
      reset: p.reset || '',
      summary: p.summary || '',
      description: p.description || '',
      source: Array.isArray(p.tags) ? p.tags.join(', ') : '',
      uses: (p.uses && (p.uses.max ?? 0) > 0)
        ? { current: p.uses.value ?? p.uses.currentValue ?? 0, max: p.uses.max ?? 0 }
        : undefined,
    }));

  // Hit dice, worked out by the Roll20 parser.
  const hitDice = base.hitDice;

  // Portrait from creature
  const picture = creature?.picture || creature?.avatarPicture || null;

  return {
    id: characterId || base.id,
    name: base.name,
    race: base.race,
    class: base.class,
    level: base.level,
    hitPoints: base.hitPoints,
    temporaryHP: base.temporaryHP || 0,
    armorClass: base.armorClass,
    speed: base.speed,
    initiative: base.initiative,
    proficiencyBonus: base.proficiencyBonus,
    hitDice,
    attributes: base.attributes,
    attributeMods: base.attributeMods,
    savingThrows,
    skills: base.skills,
    rollModes: base.rollModes || {},
    spells: base.spells || [],
    spellSlots: base.spellSlots || {},
    actions: base.actions || [],
    features,
    resources: base.resources || [],
    inventory: base.inventory || [],
    picture,
  };
}

/**
 * Parse raw DiceCloud data into Foundry VTT-specific format
 * Maps to Foundry's D&D 5e system structure
 */
export function parseForFoundCloud(rawData, characterId = null) {
  debugLog('Parsing character for Foundry VTT...');

  // First parse using RollCloud format to get standardized data
  const rollCloudData = parseForRollCloud(rawData, characterId);

  // Map to Foundry D&D 5e actor structure
  const foundryData = {
    // Basic info
    id: characterId || rollCloudData.id,
    name: rollCloudData.name,
    type: 'character',
    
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
    race: rollCloudData.race || 'Unknown',
    class: rollCloudData.class || 'Unknown',
    alignment: rollCloudData.alignment || '',
    background: rollCloudData.background || '',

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
      flySpeed: extractVariable(rawData.variables, 'flySpeed'),
      swimSpeed: extractVariable(rawData.variables, 'swimSpeed'),
      climbSpeed: extractVariable(rawData.variables, 'climbSpeed'),
      damageImmunities: extractVariable(rawData.variables, 'damageImmunities'),
      damageResistances: extractVariable(rawData.variables, 'damageResistances'),
      damageVulnerabilities: extractVariable(rawData.variables, 'damageVulnerabilities'),
      conditionImmunities: extractVariable(rawData.variables, 'conditionImmunities'),
      languages: extractVariable(rawData.variables, 'languages'),
      size: extractVariable(rawData.variables, 'size') || 'medium',
      // Coins live as inventory items ("Gold piece", etc.), not as variables.
      currency: extractCurrency(rawData.properties),
      experiencePoints: extractVariable(rawData.variables, 'experiencePoints') || 0
    }
  };

  debugLog('Parsed for Foundry VTT:', foundryData.name);
  return foundryData;
}

/**
 * Helper to extract variable value from DiceCloud variables
 */
function extractVariable(variables, varName) {
  if (!variables || !variables[varName]) return null;
  const varData = variables[varName];
  return varData.value !== undefined ? varData.value : varData;
}
