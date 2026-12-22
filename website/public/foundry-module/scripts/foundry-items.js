/**
 * DiceCloud's actions, spells, features and items as Foundry D&D 5e items.
 *
 * The system changed how it stores them several times: spell components, attunement
 * and weight moved in 3.x, attacks and saves became "activities" in 4.0, prepared
 * spells changed in 5.1. systemFeatures() looks at the installed version's own data
 * models to see which of those it has.
 */

const ABILITIES = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
const SCHOOLS = { abjuration: 'abj', conjuration: 'con', divination: 'div', enchantment: 'enc', evocation: 'evo', illusion: 'ill', necromancy: 'nec', transmutation: 'trs' };
const COIN = /^(platinum|gold|electrum|silver|copper)(\s+(pieces?|coins?))?$|^(pp|gp|ep|sp|cp)$|^coins?$/i;

/** Ids of the activities we make, so a second import changes them instead of adding more. */
const ACTIVITY = {
  attack: 'foundcloudattack', save: 'foundcloudsave00', damage: 'foundclouddamage', heal: 'foundcloudheal00', utility: 'foundcloudutil00',
};

export const isCoin = (item) => COIN.test(String(item.name || '').trim());

/** What the installed dnd5e system can store. */
export function systemFeatures(models = globalThis.CONFIG?.Item?.dataModels) {
  const field = (type, name) => models?.[type]?.schema?.fields?.[name];
  return {
    activities: !!field('spell', 'activities'),
    properties: !!field('spell', 'properties'),
    spellMethod: !!field('spell', 'method'),
    attuned: !!field('equipment', 'attuned'),
    weightUnits: !!field('equipment', 'weight')?.fields,
    classDice: !!field('class', 'hd'),
  };
}

/** DiceCloud's text (Markdown) as simple HTML. Nothing in it is taken as HTML. */
export function toHtml(text) {
  const safe = String(text || '').trim().replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (!safe) return '';
  const inline = (s) => s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?![*\w])/g, '$1<em>$2</em>');
  return safe.split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
    const heading = /^#{1,6}\s+(.+)$/.exec(block);
    if (heading) return `<h3>${inline(heading[1])}</h3>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

// ---- reading DiceCloud's words ----

/** "1 bonus action", "bonus", "10 minutes": ['bonus', 1]. Null when it isn't said. */
export function activationOf(text) {
  const said = String(text || '').toLowerCase();
  if (!said) return null;
  const amount = parseInt(/\d+/.exec(said)?.[0], 10) || 1;
  if (/bonus/.test(said)) return ['bonus', 1];
  if (/reaction/.test(said)) return ['reaction', 1];
  if (/minute/.test(said)) return ['minute', amount];
  if (/hour/.test(said)) return ['hour', amount];
  if (/free|none|item/.test(said)) return ['special', 1];
  if (/action|attack/.test(said)) return ['action', 1];
  return ['special', 1];
}

export function rangeOf(text) {
  const said = String(text || '').toLowerCase();
  if (!said) return null;
  if (/^self/.test(said)) return { value: null, units: 'self' };
  if (/touch/.test(said)) return { value: null, units: 'touch' };
  const [near, far] = (said.match(/\d+/g) || []).map(Number);
  if (!near) return /unlimited|any/.test(said) ? { value: null, units: 'any' } : { value: null, units: 'spec' };
  const units = /mile|\bmi\b/.test(said) ? 'mi' : /kilomet|\bkm\b/.test(said) ? 'km' : /met(er|re)|\d\s*m\b/.test(said) ? 'm' : 'ft';
  return { value: near, long: far || null, units };
}

/** The area in a range like "Self (15-foot cone)". */
export function areaOf(text) {
  const [, size, shape] = /(\d+)[\s-]*(?:foot|feet|ft\.?)[\s-]*(?:radius[\s-]*)?(cone|cube|line|sphere|hemisphere|cylinder|radius|emanation)?/i.exec(String(text || '')) || [];
  const said = String(text || '').toLowerCase();
  if (!size || !/cone|cube|line|sphere|cylinder|radius|emanation/.test(said)) return null;
  const type = { cone: 'cone', cube: 'cube', line: 'line', cylinder: 'cylinder' }[shape?.toLowerCase()] || (/^self/.test(said) ? 'radius' : 'sphere');
  return { size: Number(size), type };
}

export function durationOf(text) {
  const said = String(text || '').toLowerCase();
  if (!said) return null;
  const value = parseInt(/\d+/.exec(said)?.[0], 10) || null;
  if (/instant/.test(said)) return { value: null, units: 'inst' };
  if (/dispel|trigger/.test(said)) return { value: null, units: /trigger/.test(said) ? 'dstr' : 'disp' };
  if (/permanent/.test(said)) return { value: null, units: 'perm' };
  for (const unit of ['round', 'turn', 'minute', 'hour', 'day', 'month', 'year']) if (said.includes(unit)) return { value: value || 1, units: unit };
  return { value: null, units: 'spec' };
}

/** When uses come back: Foundry's name for it, or null. */
export function periodOf(reset) {
  const said = String(reset || '').replace(/[ _]/g, '').toLowerCase();
  if (said === 'shortrest' || said === 'shortorlongrest') return 'sr';
  if (said === 'longrest') return 'lr';
  if (/^(dawn|sunrise)/.test(said)) return 'dawn';
  if (/^(dusk|sunset)/.test(said)) return 'dusk';
  return null;
}

// ---- making the items ----

const isHealing = (type) => /heal/i.test(type || '');
const isTemp = (type) => /temp/i.test(type || '');
const typeOf = (type) => (isTemp(type) ? 'temphp' : isHealing(type) ? 'healing' : String(type || '').toLowerCase().trim());
/**
 * Whether Foundry can roll it. DiceCloud leaves some names in formulas that only
 * it knows ("2d4 + Creature max Hit Dice"), and Foundry refuses the whole item
 * over one. The FoundCloud sheet still shows them.
 */
const usable = (d) => /\d/.test(d.formula || '')
  && !/[^\d\s+\-*/().,]/.test(d.formula.replace(/\b(floor|ceil|round|abs|min|max)\(/gi, '(').replace(/(\d|\)|\b)d\d+(k[hl]\d*)?/gi, '$11'));

/** The resource on the actor (Foundry has three) an action takes from: ['primary', amount] or null. */
function resourceUsed(action, resources) {
  for (const c of action.consumes || []) {
    const key = c.amount > 0 && c.variableName && resources[c.variableName];
    if (key) return [key, c.amount];
  }
  return null;
}

/**
 * The actor's items it uses up (arrows, a diamond): [[Foundry item id, amount]].
 * `itemIds` maps DiceCloud's item ids to the actor's; the table's house rules can
 * switch ammunition or components off.
 */
export function itemsUsed(action, { itemIds = {}, rules = {} } = {}) {
  if (rules?.[action.kind === 'spell' ? 'components' : 'ammo'] === false) return [];
  return (action.itemsConsumed || []).filter((c) => c.amount > 0 && itemIds[c.itemId]).map((c) => [itemIds[c.itemId], c.amount]);
}

/** Version 4.0 and later: what the item does, as activities. */
function activitiesOf(action, { resources, spell, itemIds, rules }) {
  const damage = (action.damage || []).filter(usable);
  const hurts = damage.filter((d) => !isHealing(d.type) && !isTemp(d.type));
  const heals = damage.filter((d) => isHealing(d.type) || isTemp(d.type));
  const part = (d) => ({ custom: { enabled: true, formula: d.formula }, types: typeOf(d.type) ? [typeOf(d.type)] : [] });
  const targets = [];
  if (action.uses) targets.push({ type: 'itemUses', target: '', value: '1' });
  const resource = resourceUsed(action, resources);
  if (resource) targets.push({ type: 'attribute', target: `resources.${resource[0]}.value`, value: String(resource[1]) });
  for (const [id, amount] of itemsUsed(action, { itemIds, rules })) targets.push({ type: 'material', target: id, value: String(amount) });

  const made = {};
  const add = (kind, more) => {
    // Only the first one costs something, so rolling damage after a save doesn't pay twice.
    const first = !Object.keys(made).length;
    made[ACTIVITY[kind]] = {
      _id: ACTIVITY[kind], type: kind,
      consumption: { spellSlot: !!spell && first, targets: first ? targets : [] },
      ...more,
    };
  };
  const save = action.save && {
    ability: action.save.ability ? [ABILITIES[action.save.ability]].filter(Boolean) : [],
    dc: { calculation: '', formula: String(action.save.dc) },
  };
  if (action.attack) {
    add('attack', {
      attack: { bonus: String(action.attack.bonus), flat: true, type: { value: attackKind(action) === 'melee' ? 'melee' : 'ranged', classification: spell ? 'spell' : 'weapon' } },
      damage: { includeBase: false, parts: hurts.map(part) },
    });
    if (save) add('save', { save, damage: { onSave: 'none', parts: [] } });
  } else if (save) add('save', { save, damage: { onSave: spell ? 'half' : 'none', parts: hurts.map(part) } });
  else if (hurts.length) add('damage', { damage: { parts: hurts.map(part) } });
  if (heals.length) add('heal', { healing: part(heals[0]) });
  if (!Object.keys(made).length && (spell || action.uses || targets.length || action.actionType)) add('utility', {});
  return made;
}

/** 'melee' or 'ranged', from the range or else the text. */
function attackKind(action) {
  const text = `${action.spell?.range || ''} ${action.tags?.join(' ') || ''} ${action.description || ''}`.toLowerCase();
  return /ranged|\b\d{2,}\s*\/\s*\d{2,}|\b[2-9]\d\s*(ft|feet)|\b\d{3}\s*(ft|feet)/.test(text) && !/melee/.test(text) ? 'ranged' : 'melee';
}

/** Before 4.0: one attack, save and list of damage on the item itself. */
function legacyAction(action, { resources, spell, itemIds, rules }) {
  const damage = (action.damage || []).filter(usable);
  const heal = damage.length && damage.every((d) => isHealing(d.type) || isTemp(d.type));
  const far = attackKind(action) === 'ranged';
  const resource = resourceUsed(action, resources);
  // There is room for one cost: a resource first, else the item it uses up.
  const [thing] = resource ? [] : itemsUsed(action, { itemIds, rules });
  return {
    actionType: action.attack ? (spell ? (far ? 'rsak' : 'msak') : far ? 'rwak' : 'mwak') : action.save ? 'save' : heal ? 'heal' : damage.length ? 'other' : 'util',
    attack: { bonus: action.attack ? String(action.attack.bonus) : '', flat: true },
    attackBonus: action.attack ? String(action.attack.bonus) : '',
    damage: { parts: damage.map((d) => [d.formula, typeOf(d.type)]), versatile: '' },
    save: { ability: ABILITIES[action.save?.ability] || '', dc: action.save?.dc ?? null, scaling: 'flat' },
    consume: resource ? { type: 'attribute', target: `resources.${resource[0]}.value`, amount: resource[1] }
      : thing ? { type: 'material', target: thing[0], amount: thing[1] } : { type: '', target: null, amount: null },
  };
}

function usesFor(uses, has) {
  const period = periodOf(uses?.reset);
  if (!uses) return has.activities ? { max: '', spent: 0, recovery: [] } : { value: null, max: '', per: null, recovery: '' };
  return has.activities
    ? { max: String(uses.max), spent: Math.max(0, uses.max - uses.current), recovery: period ? [{ period, type: 'recoverAll' }] : [] }
    : { value: uses.current, max: String(uses.max), per: period || 'charges', recovery: '' };
}

const base = (source, type, img, system, dice) => ({
  name: source.name || 'Unnamed', type, img,
  system: { description: { value: toHtml(source.description) }, ...system },
  flags: { foundcloud: { id: source.id, dc: JSON.stringify(dice) } },
});

function acting(action, said, context) {
  const { has } = context;
  const how = activationOf(said);
  const activation = how
    ? has.activities ? { type: how[0], value: how[1], condition: '' } : { type: how[0], cost: how[1], condition: '' }
    : { type: '', ...(has.activities ? { value: null } : { cost: null }), condition: '' };
  return {
    activation,
    uses: usesFor(action.uses, has),
    ...(has.activities ? { activities: activitiesOf(action, context) } : legacyAction(action, context)),
  };
}

/**
 * An action, or a feature with uses, as a feat. `more` is { itemIds, rules }: the
 * actor's copies of DiceCloud's items and the table's house rules, for what it uses up.
 */
export const actionItem = (action, has, resources = {}, more = {}) =>
  base(action, 'feat', 'icons/svg/upgrade.svg', acting(action, action.actionType, { has, resources, ...more }), {});

/** A feature that only says something. */
export const featureItem = (feature) => base(feature, 'feat', 'icons/svg/book.svg', {}, {});

export function spellItem(spell, has, resources = {}, more = {}) {
  const about = spell.spell || { level: 0 };
  const parts = Object.entries({ vocal: about.components?.verbal ?? about.components?.vocal, somatic: about.components?.somatic, material: about.components?.material, ritual: about.ritual, concentration: about.concentration });
  const always = about.prepared === undefined || about.prepared === 'always' || about.level === 0;
  const free = !!about.castWithoutSpellSlots && about.level > 0;
  const range = rangeOf(about.range);
  const area = areaOf(about.range);
  const duration = durationOf(about.duration);
  const system = {
    level: about.level || 0,
    school: SCHOOLS[String(about.school || '').toLowerCase()] || '',
    materials: { value: about.materials || '' },
    ...(has.properties
      ? { properties: parts.filter(([, on]) => on).map(([name]) => name) }
      : { components: Object.fromEntries(parts.map(([name, on]) => [name, !!on])) }),
    ...(has.spellMethod
      ? { method: free ? 'innate' : 'spell', prepared: always ? 2 : Number(!!about.prepared) }
      : { preparation: { mode: free ? 'innate' : always && about.level > 0 ? 'always' : 'prepared', prepared: always || !!about.prepared } }),
    ...(range ? { range: has.activities ? { value: range.value === null ? '' : String(range.value), units: range.units } : { value: range.value, long: range.long ?? null, units: range.units } } : {}),
    ...(area ? { target: has.activities ? { template: { type: area.type, size: String(area.size), units: 'ft' } } : { value: area.size, units: 'ft', type: area.type } } : {}),
    ...(duration ? { duration: { value: has.activities && duration.value !== null ? String(duration.value) : duration.value ?? (has.activities ? '' : null), units: duration.units } } : {}),
    ...acting(spell, about.castingTime || 'action', { has, resources, ...more, spell: !free && about.level > 0 }),
  };
  return base(spell, 'spell', 'icons/svg/book.svg', system, { prepared: about.prepared ?? null });
}

/** What kind of thing it is, as far as its tags and name say. */
export function kindOf(item) {
  const tags = (item.tags || []).join(' ').toLowerCase();
  const name = String(item.name || '').toLowerCase();
  if (/\bweapon\b/.test(tags)) return 'weapon';
  if (/potion|scroll|ammunition|\bammo\b|poison|food/.test(tags) || /^(potion|scroll|spell scroll|rations?|arrows?|bolts?)\b|\b(potion|rations?|arrows|bolts)$/.test(name)) return 'consumable';
  if (/\btools?\b/.test(tags) || /\b(tools|supplies|utensils)$/.test(name)) return 'tool';
  return 'equipment';
}

const ICONS = { weapon: 'icons/svg/sword.svg', consumable: 'icons/svg/pill.svg', tool: 'icons/svg/hammer.svg', equipment: 'icons/svg/item-bag.svg' };

export function inventoryItem(item, has) {
  const kind = kindOf(item);
  const weight = item.weight || 0;
  const quantity = Math.max(0, Math.round(item.quantity ?? 1));
  return base(item, kind, ICONS[kind], {
    quantity,
    weight: has.weightUnits ? { value: weight, units: 'lb' } : weight,
    price: { value: item.value || 0, denomination: 'gp' },
    equipped: !!item.equipped,
    identified: true,
    ...(has.attuned ? { attuned: !!item.attuned, attunement: item.attuned ? 'required' : '' } : { attunement: item.attuned ? 2 : 0 }),
  }, { quantity, equipped: !!item.equipped, attuned: !!item.attuned });
}

/**
 * The changes that bring an item already on the actor up to date. What the player
 * changes during play (how many, equipped, attuned, prepared) stays unless
 * DiceCloud's own value changed since the last import, or `replace` says so. Uses
 * are put back afterwards, with the rest of the character's current values.
 */
export function itemChanges(item, data, replace = false) {
  let was = null;
  try { was = JSON.parse(item.flags?.foundcloud?.dc || 'null'); } catch { /* from an older version */ }
  const dice = JSON.parse(data.flags.foundcloud.dc);
  const system = { ...data.system };
  const keep = (names, key) => {
    if (!replace && was && String(was[key]) === String(dice[key])) for (const name of names) delete system[name];
  };
  if ('quantity' in dice) {
    keep(['quantity'], 'quantity');
    keep(['equipped'], 'equipped');
    keep(['attuned', 'attunement'], 'attuned');
    delete system.identified;
  }
  if ('prepared' in dice) keep(['method', 'prepared', 'preparation'], 'prepared');
  if (system.activities) {
    const had = item.system?.activities;
    system.activities = { ...system.activities };
    for (const id of Object.values(ACTIVITY)) if (had?.has?.(id) && !system.activities[id]) system.activities[`-=${id}`] = null;
  }
  return { _id: item.id, name: data.name, system, flags: data.flags };
}
