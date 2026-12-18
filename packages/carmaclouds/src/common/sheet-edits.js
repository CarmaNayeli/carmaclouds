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
 * Equipping or unequipping an item switches what sits under it on or off (armour
 * effects, weapon attacks) the way DiceCloud does, and armourClassChange() says
 * what that does to AC. Pure functions, no browser APIs.
 */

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

/** Whether a property switches off what sits under it. */
const blocks = (p) => !!(p && (p.deactivatedBySelf || p.deactivatedByToggle || (p.type === 'item' && p.equipped === false)));

/** Put an item's equipped state through to what sits under it, as DiceCloud would. */
function cascadeEquip(props, byId, itemIds) {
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

/**
 * The DiceCloud copy with the edits in.
 * Returns { raw, edits (the ones that still apply), overwritten: [labels] }.
 */
export function applyEdits(raw, edits) {
  if (!raw?.properties || !edits) return { raw, edits: edits || emptyEdits(), overwritten: [] };
  const patched = { ...raw, properties: structuredClone(raw.properties) };
  const props = patched.properties;
  const byId = new Map(props.map((p) => [p._id, p]));
  const kept = { props: {}, added: structuredClone(edits.added || []) };
  const overwritten = [];
  const equipChanged = new Set();
  const removed = new Set();

  for (const [id, edit] of Object.entries(edits.props || {})) {
    const p = byId.get(id);
    const label = edit.label || id;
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
    for (const [field, value] of Object.entries(edit.set || {})) {
      if (field === 'equipped' && p.type === 'item' && !!p.equipped !== !!value) equipChanged.add(id);
      p[field] = value;
    }
    if (edit.removed) removed.add(id);
  }

  for (const added of kept.added) {
    props.push(structuredClone(added));
    byId.set(added._id, props[props.length - 1]);
  }
  if (equipChanged.size) cascadeEquip(props, byId, equipChanged);
  if (removed.size) {
    patched.properties = props.filter((p) => !removed.has(p._id) && !ancestorIds(p).some((id) => removed.has(id)));
  }
  return { raw: patched, edits: kept, overwritten };
}

/** Armour class from the active effects on `armor`, the way DiceCloud adds them up. */
function armorFrom(raw) {
  const base = Number(raw?.variables?.armor?.baseValue?.value ?? raw?.variables?.armor?.baseValue) || 0;
  const effects = (raw?.properties || []).filter((p) => p.type === 'effect' && (p.stats || []).includes('armor')
    && !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor && !p.deactivatedByToggle);
  const amounts = (op) => effects.filter((e) => e.operation === op).map((e) => Number(e.amount?.value)).filter(Number.isFinite);
  let ac = Math.max(base, ...amounts('base'));
  ac += amounts('add').reduce((sum, n) => sum + n, 0);
  for (const n of amounts('mul')) ac *= n;
  for (const n of amounts('min')) ac = Math.max(ac, n);
  for (const n of amounts('max')) ac = Math.min(ac, n);
  return ac;
}

/** How much the edits change AC: add it to DiceCloud's own number. */
export const armorClassChange = (before, after) => armorFrom(after) - armorFrom(before);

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
