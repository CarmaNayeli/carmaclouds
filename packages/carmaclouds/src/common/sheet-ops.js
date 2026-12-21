/**
 * What the Roll20 sheet asks for when the player edits something, turned into
 * patches (sheet-edits.js) on DiceCloud's own fields.
 *
 *   { op: 'set', id, fields, label }   change fields; besides DiceCloud's own,
 *        description: 'text', attack: 5 | null, damage: { formula, type } | null
 *   { op: 'switch', id, on, label }    flip one of DiceCloud's toggles
 *   { op: 'prepare', id, on, label }   prepare a spell, or stop; `ids` instead for more at once
 *   { op: 'remove', id, label }        take it off the sheet (and what sits under it)
 *   { op: 'undo', id }                 back to what DiceCloud says
 *   { op: 'add', prop, fields }        something new; fields as for 'set'
 *
 * Pure functions, no browser APIs.
 */
import { customId, emptyEdits, removeProp, setFields, undoProp } from './sheet-edits.js';

const ancestorIds = (p) => (p.ancestors || []).map((a) => (typeof a === 'object' ? a.id : a));
const calc = (formula) => ({ calculation: String(formula), value: formula });

/** The property as DiceCloud has it, or as the player added it. */
function original(raw, edits, id) {
  return (raw?.properties || []).find((p) => p._id === id) || (edits.added || []).find((p) => p._id === id) || null;
}

/** The first damage under a spell or action, DiceCloud's or the player's. */
function damageUnder(raw, edits, ownerId) {
  const all = [...(raw?.properties || []), ...(edits.added || [])];
  return all.find((p) => p.type === 'damage' && ancestorIds(p).includes(ownerId) && !edits.props?.[p._id]?.removed) || null;
}

function damageChild(owner, damage) {
  return {
    _id: customId('damage'), type: 'damage', name: '',
    amount: calc(damage.formula), damageType: damage.type || '',
    parent: { id: owner._id, collection: 'creatureProperties' },
    ancestors: [...(owner.ancestors || []), { id: owner._id, collection: 'creatureProperties' }],
  };
}

/** Form fields to DiceCloud fields. */
function toDiceCloud(fields) {
  const out = { ...fields };
  delete out.damage;
  if ('description' in fields) out.description = { text: fields.description || '', value: fields.description || '' };
  if ('attack' in fields) {
    delete out.attack;
    const n = Number(fields.attack);
    out.attackRoll = fields.attack === null || fields.attack === '' || !Number.isFinite(n) ? null : calc(n);
  }
  if ('uses' in fields) out.uses = fields.uses === null || fields.uses === '' ? null : calc(Number(fields.uses) || 0);
  return out;
}

function setDamage(edits, raw, owner, damage) {
  const existing = damageUnder(raw, edits, owner._id);
  if (!damage?.formula) return existing ? removeProp(edits, existing, `${owner.name} damage`) : edits;
  if (existing) {
    return setFields(edits, existing, { amount: calc(damage.formula), damageType: damage.type || existing.damageType || '' }, `${owner.name} damage`);
  }
  const next = structuredClone(edits);
  next.added.push(damageChild(owner, damage));
  return next;
}

/** The sheet's patches after one edit. */
export function applyOp(edits, raw, request) {
  let next = structuredClone(edits || emptyEdits());
  const { op } = request;
  if (op === 'add') {
    const prop = { ...structuredClone(request.prop), _id: customId(request.prop.type || 'prop'), ancestors: [] };
    Object.assign(prop, toDiceCloud(request.fields || {}));
    next.added.push(prop);
    if (request.fields?.damage?.formula) next.added.push(damageChild(prop, request.fields.damage));
    return next;
  }
  if (op === 'undo') {
    // Its damage is an entry of its own underneath; put that back too.
    const under = (p) => p.type === 'damage' && ancestorIds(p).includes(request.id);
    for (const p of (raw?.properties || []).filter(under)) next = undoProp(next, p._id);
    next.added = next.added.filter((p) => !under(p));
    return undoProp(next, request.id);
  }
  if (op === 'prepare' && request.ids) {
    return request.ids.filter((id) => original(raw, next, id)).reduce((all, id) => applyOp(all, raw, { op, id, on: request.on }), next);
  }
  const prop = original(raw, next, request.id);
  if (!prop) throw new Error('That is no longer on this character');
  if (op === 'remove') return removeProp(next, prop, request.label);
  if (op === 'switch') {
    // Back as DiceCloud has it: nothing to keep.
    if (!!request.on === !!prop.enabled && !next.added.includes(prop)) return undoProp(next, prop._id);
    return setFields(next, prop, { enabled: !!request.on, disabled: !request.on }, request.label);
  }
  if (op === 'prepare') {
    const prepared = !!request.on === !!prop.prepared ? prop.prepared ?? null : !!request.on;
    next = setFields(next, prop, { prepared }, request.label);
    // There can be more than a hundred of these, and the cloud keeps 32 KB: the spell's own name isn't needed.
    const edit = next.props[prop._id];
    if (edit && Object.keys(edit.set).length === 1) delete edit.label;
    return next;
  }
  if (op === 'set') {
    const fields = toDiceCloud(request.fields || {});
    if (Object.keys(fields).length) next = setFields(next, prop, fields, request.label);
    if ('damage' in (request.fields || {})) next = setDamage(next, raw, prop, request.fields.damage);
    return next;
  }
  throw new Error(`Unknown edit: ${op}`);
}
