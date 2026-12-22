/**
 * Changes a player makes on the Roll20 sheet to what came from DiceCloud: spells,
 * actions, features, items, proficiencies, damage defences, and their own
 * additions. They are kept as patches to the DiceCloud copy (`raw`), so every
 * view of the character is worked out from the patched copy and agrees.
 *
 * edits = {
 *   props: { [propertyId]: { set?: { field: value }, dc?: { field: authored }, removed?: true, label } },
 *   added: [ DiceCloud-shaped properties, ids starting "custom-" ],
 * }
 *
 * `dc` remembers what DiceCloud said for each field before the first change. When
 * DiceCloud has since changed that field (or deleted the property), the patch is
 * dropped and reported, so DiceCloud's newer word stands.
 *
 * Equipping or unequipping an item switches what sits under it on or off the way
 * DiceCloud does, flipping a toggle does the same for what it governs, and
 * sheet-stats.js works out what that does to the numbers.
 * Pure functions, no browser APIs.
 */
import { aimedAt, evaluate, evaluateText, isActive, tagsOf, withStats } from './sheet-stats.js';

export const emptyEdits = () => ({ props: {}, added: [] });

/**
 * The part of a DiceCloud field a person wrote. DiceCloud recomputes `value`
 * when stats change; that alone isn't "DiceCloud changed it".
 */
export function authored(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if ('calculation' in value) return value.calculation ?? null;
    if ('text' in value) return value.text ?? null;
  }
  return value === undefined ? null : JSON.parse(JSON.stringify(value));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ancestorIds = (p) => (p.ancestors || []).map((a) => (typeof a === 'object' ? a.id : a));

/** Only an equipped item that isn't used up does anything. */
const worn = (item) => !!item.equipped && item.quantity !== 0;
/** A toggle that is off: switched off by hand, or its condition isn't met. */
const toggledOff = (p) => p.type === 'toggle' && !p.enabled && !!p.condition && 'value' in p.condition && !p.condition.value;

/**
 * Whether a property switches off what sits under it. What is under an action or
 * spell only happens when it's used, so it never counts by itself.
 */
const blocks = (p) => !!p && (p.disabled || p.deactivatedBySelf || p.deactivatedByToggle || toggledOff(p)
  || ['action', 'spell', 'trigger'].includes(p.type) || (p.type === 'item' && !worn(p)));

/** Put a changed state (an item's, a toggle's) through to what sits under it, as DiceCloud would. */
function cascade(props, byId, itemIds) {
  for (const d of props) {
    const ids = ancestorIds(d);
    if (!ids.some((id) => itemIds.has(id))) continue;
    const blocked = ids.some((id) => blocks(byId.get(id)));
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

/** On: switched on, or by its condition when the player hasn't chosen. */
const isOn = (toggle) => !toggle.disabled && (!!toggle.enabled || !!toggle.condition?.value);

/**
 * What a toggle switches off by itself, as DiceCloud marks it (deactivatedByToggle):
 * what it aims at by tag and everything under those, and, when it goes by its
 * condition, everything under it. Under a toggle switched on or off by hand, things
 * are off because of their ancestor instead (see cascade).
 */
function governedBy(toggle, p, byId) {
  if (p === toggle) return false;
  const ids = ancestorIds(p);
  if (toggle.targetByTags && [p, ...ids.map((id) => byId.get(id))].some((x) => x && aimedAt(toggle, x, tagsOf(x)))) return true;
  return !toggle.enabled && !toggle.disabled && ids.includes(toggle._id);
}

/**
 * A variable's number, as formulas read it. `switches` has the switches' own
 * on and off (1 or 0): DiceCloud's copy of their variables leaves it out.
 */
const look = (from, switches = {}) => (name) => {
  const key = name.split('.')[0];
  const v = from?.[key];
  const n = Number(v && typeof v === 'object' ? v.total ?? v.value : v);
  if (Number.isFinite(n) && !(v && typeof v === 'object' && v.total === undefined && v.value === undefined)) return n;
  return switches[key] ?? (Number.isFinite(n) ? n : 0);
};

/** Each switch's value as DiceCloud works it out: on when switched on, or its condition holds. */
const switchValues = (props) => Object.fromEntries(props.filter((p) => p.type === 'toggle' && p.variableName)
  .map((p) => [p.variableName, Number(!!p.enabled || (!p.disabled && !!p.condition?.value))]));

/**
 * Put flipped toggles through: to what is under each one, or what it aims at by
 * tag, then to toggles whose condition reads it. DiceCloud notes on each property
 * which toggle switched it off. Returns the ids whose surroundings need a look.
 */
function flipToggles(patched, byId, flipped) {
  const { properties: props } = patched;
  const touched = new Set();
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
          // Another one may still keep it off.
          const other = props.find((t) => t.type === 'toggle' && t !== toggle && t.deactivatedBySelf && !t.deactivatedByAncestor && !t.deactivatedByToggle
            && governedBy(t, p, byId));
          if (other) Object.assign(p, { deactivatedByToggle: true, deactivatingToggleId: other._id });
          p.inactive = !isActive({ ...p, inactive: false });
          touched.add(p._id);
        }
      }
    }
    waiting = props.filter((t) => {
      if (t.type !== 'toggle' || t.enabled || t.disabled || !t.condition?.calculation || flipped.includes(t)) return false;
      const was = evaluate(t.condition.calculation, look(patched.variables));
      const is = evaluate(t.condition.calculation, look(variables));
      // Only where we read it the way DiceCloud did.
      if (was === null || is === null || !!was !== !!t.condition.value || !!is === !!was) return false;
      t.condition = { ...t.condition, value: !!is };
      return true;
    });
    patched.variables = variables;
  }
  return touched;
}

/**
 * Text that works something out from a flipped switch ({rage ? "Raging" : "Calm"}
 * in a note) says it again with the switch's new state. Only where we read the
 * old state the way DiceCloud did; anything else keeps DiceCloud's words.
 */
function retext(props, before, after, names, wasOn) {
  if (!names.length) return;
  const isOn = switchValues(props);
  const reads = new RegExp(`\\b(${names.map((n) => n.replace(/\W/g, '')).join('|')})\\b`);
  const shown = (v) => String(v);
  for (const p of props) {
    for (const field of ['summary', 'description']) {
      const d = p[field];
      const calcs = d && typeof d === 'object' && typeof d.text === 'string' ? d.inlineCalculations || [] : [];
      if (!calcs.some((c) => reads.test(c?.calculation || ''))) continue;
      const parts = [...d.text.matchAll(/\{([^{}]*)\}/g)];
      if (parts.length !== calcs.length || parts.some((m, i) => m[1].trim() !== String(calcs[i]?.calculation ?? '').trim())) continue;
      const values = calcs.map((c) => {
        if (!reads.test(c.calculation || '')) return c.value;
        const was = evaluateText(c.calculation, look(before, wasOn));
        if (was === null || shown(was) !== String(c.value)) return undefined;
        return evaluateText(c.calculation, look(after, isOn));
      });
      if (values.some((v) => v === undefined || v === null)) continue;
      let i = 0;
      p[field] = {
        ...d,
        value: d.text.replace(/\{([^{}]*)\}/g, () => shown(values[i++])),
        inlineCalculations: calcs.map((c, n) => ({ ...c, value: shown(values[n]) })),
      };
    }
  }
}

/**
 * The DiceCloud copy with the edits in.
 * Returns { raw, edits (the ones that still apply), overwritten: [labels] }.
 */
export function applyEdits(raw, edits) {
  if (!raw?.properties || !edits) return { raw, edits: edits || emptyEdits(), overwritten: [] };
  const patched = { ...raw, properties: structuredClone(raw.properties) };
  const wasOn = switchValues(raw.properties);
  const props = patched.properties;
  const byId = new Map(props.map((p) => [p._id, p]));
  const kept = { props: {}, added: structuredClone(edits.added || []) };
  const overwritten = [];
  const equipChanged = new Set();
  const flipped = [];
  const removed = new Set();

  for (const [id, edit] of Object.entries(edits.props || {})) {
    const p = byId.get(id);
    const label = edit.label || p?.name || id;
    if (!p) {
      overwritten.push(`${label} (deleted in DiceCloud)`);
      continue;
    }
    const changedSince = Object.entries(edit.dc || {}).some(([field, was]) => !same(authored(p[field]), was));
    if (changedSince) {
      overwritten.push(label);
      continue;
    }
    kept.props[id] = edit;
    const before = p.type === 'item' && worn(p);
    const wasOn = p.type === 'toggle' && isOn(p);
    for (const [field, value] of Object.entries(edit.set || {})) p[field] = value;
    if (p.type === 'item' && before !== worn(p)) equipChanged.add(id);
    if (wasOn !== (p.type === 'toggle' && isOn(p))) flipped.push(p);
    if (p.type === 'spell' && 'prepared' in (edit.set || {})) {
      p.preparable = true;
      if (p.prepared || p.alwaysPrepared) delete p.deactivatedBySelf;
      else p.deactivatedBySelf = true;
      p.inactive = !isActive({ ...p, inactive: false });
    }
    if (edit.removed) removed.add(id);
  }

  for (const added of kept.added) {
    props.push(structuredClone(added));
    byId.set(added._id, props[props.length - 1]);
  }
  if (equipChanged.size) cascade(props, byId, equipChanged);
  if (flipped.length) {
    const before = patched.variables;
    cascade(props, byId, flipToggles(patched, byId, flipped));
    const isOn = switchValues(props);
    const names = Object.keys(isOn).filter((n) => isOn[n] !== wasOn[n]);
    retext(props, before, patched.variables, names, wasOn);
  }
  if (removed.size) {
    patched.properties = props.filter((p) => !removed.has(p._id) && !ancestorIds(p).some((id) => removed.has(id)));
  }
  return { raw: withStats(raw, patched), edits: kept, overwritten };
}

/** A short key for a set of edits, to tell when a sheet needs working out again. */
export const editsKey = (edits) => JSON.stringify(edits || emptyEdits());

/** A new id for something the player adds. */
export const customId = (kind) => `custom-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Change fields of a DiceCloud property (or of one the player added).
 * `original` is the property as DiceCloud has it, for remembering what it said.
 */
export function setFields(edits, original, fields, label) {
  const next = structuredClone(edits || emptyEdits());
  const added = next.added.find((p) => p._id === original._id);
  if (added) {
    Object.assign(added, structuredClone(fields));
    return next;
  }
  const edit = next.props[original._id] || { label: label || original.name || original._id };
  edit.set = { ...edit.set, ...structuredClone(fields) };
  edit.dc = { ...edit.dc };
  for (const field of Object.keys(fields)) {
    if (!(field in edit.dc)) edit.dc[field] = authored(original[field]);
  }
  // Back to what DiceCloud says: no need to keep it.
  for (const field of Object.keys(edit.set)) {
    if (same(authored(edit.set[field]), edit.dc[field])) {
      delete edit.set[field];
      delete edit.dc[field];
    }
  }
  if (Object.keys(edit.set).length || edit.removed) next.props[original._id] = edit;
  else delete next.props[original._id];
  return next;
}

/** Remove a property (and what sits under it). One the player added is deleted outright. */
export function removeProp(edits, original, label) {
  const next = structuredClone(edits || emptyEdits());
  if (next.added.some((p) => p._id === original._id)) {
    next.added = next.added.filter((p) => p._id !== original._id && !ancestorIds(p).includes(original._id));
    return next;
  }
  next.props[original._id] = { ...next.props[original._id], removed: true, label: label || original.name || original._id };
  return next;
}

/** Undo every change to one DiceCloud property. */
export function undoProp(edits, id) {
  const next = structuredClone(edits || emptyEdits());
  delete next.props[id];
  return next;
}
