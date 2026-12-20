/** Just enough of Foundry's documents for the module's scripts to run in Node. */

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Foundry's update: "a.b.c" paths, objects merged into what is there, "-=key" removes. */
export function merge(target, changes) {
  for (const [path, value] of Object.entries(changes)) {
    const keys = path.split('.');
    const last = keys.pop();
    let at = target;
    for (const key of keys) at = isObject(at[key]) ? at[key] : (at[key] = {});
    if (last.startsWith('-=')) delete at[last.slice(2)];
    else if (isObject(value) && isObject(at[last])) merge(at[last], value);
    else at[last] = structuredClone(value);
  }
  return target;
}

/** The data models of a version of the dnd5e system, as far as the importer looks at them. */
export const MODELS = {
  2: {},
  3: { spell: { properties: {} }, equipment: { attuned: {}, weight: { fields: {} } } },
  4: { spell: { properties: {}, activities: {} }, equipment: { attuned: {}, weight: { fields: {} } }, class: { hd: {} } },
  5: { spell: { properties: {}, activities: {}, method: {} }, equipment: { attuned: {}, weight: { fields: {} } }, class: { hd: {} } },
};
export const models = (version) => Object.fromEntries(Object.entries(MODELS[version]).map(([type, fields]) => [type, { schema: { fields } }]));

/** What the system works out from an item's data. */
function prepareItem(item, version) {
  const { uses, activities } = item.system;
  if (version >= 4) {
    if (uses?.max) uses.value = Number(uses.max) - (uses.spent || 0);
    if (activities) item.system.activities = new Map(Object.entries(activities instanceof Map ? Object.fromEntries(activities) : activities));
  }
  return item;
}

export function fakeFoundry({ version = 4, settings = {} } = {}) {
  const actors = [];
  let nextId = 1;
  const defaults = { importSpells: true, importItems: true, importFeatures: true, overrideExisting: false, oldLayout: false, theme: 'dark', showImportNotifications: true };
  globalThis.CONFIG = { Item: { dataModels: models(version) } };
  globalThis.game = { actors, release: { generation: 13 }, i18n: { localize: (key) => key }, settings: { get: (_, key) => ({ ...defaults, ...settings })[key], set(_, key, value) { settings[key] = value; } } };
  globalThis.Actor = {
    async create(data) {
      const actor = {
        id: `actor${nextId++}`, isOwner: true, items: [], updates: 0, ...structuredClone(data),
        getFlag: (scope, key) => actor.flags?.[scope]?.[key],
        async setFlag(scope, key, value) { merge(actor, { [`flags.${scope}.${key}`]: value }); },
        async update(changes) { actor.updates += 1; merge(actor, changes); prepare(); },
        async createEmbeddedDocuments(_, list) {
          const made = list.map((item) => prepareItem({ flags: {}, ...structuredClone(item), id: `item${nextId++}` }, version));
          actor.items.push(...made);
          prepare();
          return made;
        },
        async updateEmbeddedDocuments(_, list) {
          for (const { _id, ...changes } of list) {
            const item = actor.items.find((i) => i.id === _id);
            if (item.system.activities instanceof Map) item.system.activities = Object.fromEntries(item.system.activities);
            prepareItem(merge(item, changes), version);
          }
          prepare();
        },
        async deleteEmbeddedDocuments(_, ids) { actor.items = actor.items.filter((i) => !ids.includes(i.id)); },
      };
      // The maximums the system takes from the overrides, and proficiency from the levels.
      const prepare = () => {
        for (const slot of Object.values(actor.system.spells || {})) slot.max = slot.override ?? slot.max ?? 0;
        const levels = actor.items.filter((i) => i.type === 'class').reduce((sum, i) => sum + i.system.levels, 0);
        actor.system.attributes.prof = Math.floor((levels + 7) / 4);
        actor.system.attributes.ac.value = actor.system.attributes.ac.flat;
        const { init } = actor.system.attributes;
        init.total = Math.floor((actor.system.abilities.dex.value - 10) / 2) + (Number(init.bonus) || 0);
      };
      prepare();
      actors.push(actor);
      return actor;
    },
  };
  return { actors, settings };
}
