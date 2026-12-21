/**
 * Editing on the Roll20 sheet's standard view.
 *
 * - Inventory, proficiencies and damage defences, and the editor for spells,
 *   actions, features and items: these change what came from DiceCloud. Each
 *   change goes to the background as a patch (common/sheet-ops.js), which works
 *   the sheet out again, so AC, attacks and both views follow. A change stays
 *   until DiceCloud changes the same thing; the sheet then says so.
 * - Companions and notes live on the sheet itself (common/sheet-lists.js).
 * - "Changes to DiceCloud data" lists every patch, each with Undo.
 *
 * Plain script: loaded by popup-sheet.html after cc-core.js, before
 * rollcloud-ir-view.js, which mounts it.
 */
(function () {
  'use strict';

  const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const PROFICIENCY_GROUPS = [['language', 'Languages'], ['tool', 'Tools'], ['armor', 'Armor'], ['weapon', 'Weapons']];
  const DEFENSE_GROUPS = [[0.5, 'Resistant to'], [0, 'Immune to'], [2, 'Vulnerable to']];
  const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
  const ACTION_TYPES = [['action', 'Action'], ['bonus', 'Bonus action'], ['reaction', 'Reaction'], ['free', 'Free'], ['long', 'Longer']];
  const newId = (kind) => `custom-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const isCustom = (id) => String(id || '').startsWith('custom-');
  const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;
  /** The button with a close icon in it (common/icons.js), or the letter x without it. */
  const closeButton = (button) => {
    if (typeof ccIcon === 'function') button.innerHTML = ccIcon('close');
    else button.textContent = 'x';
    return button;
  };
  const int = (value, fallback = 0) => {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  };
  const active = (p) => !p.inactive && !p.deactivatedBySelf && !p.deactivatedByAncestor && !p.deactivatedByToggle;
  const ancestorIds = (p) => (p.ancestors || []).map((a) => (typeof a === 'object' ? a.id : a));
  /** What a person wrote in a DiceCloud field. */
  const authored = (v) => (v && typeof v === 'object' ? (v.calculation ?? v.text ?? v.value ?? '') : (v ?? ''));
  const text = (v) => (v && typeof v === 'object' ? (v.text ?? v.value ?? '') : (v ?? ''));

  /**
   * Mount the editable sections into `root`.
   * ctx: { getSheet(), getRaw(), save(), roll(label, formula), edit(request) -> Promise, state }
   */
  function mount(root, ctx) {
    const { h } = window.CarmaCloudsCore;
    const state = ctx.state || {};
    const open = state.open || (state.open = new Set());
    const filters = state.filters || (state.filters = { inventory: { query: '', show: 'all' } });
    const sections = {};
    const edits = () => ctx.getSheet()?.edits || { props: {}, added: [] };

    const changed = (name) => { ctx.save(); draw(name); };
    const toggleOpen = (id, name) => { if (open.has(id)) open.delete(id); else open.add(id); draw(name); };

    const stepper = (value, onSet, { min = 0, max = Infinity, label = 'quantity' } = {}) => {
      const set = (n) => onSet(Math.max(min, Math.min(max, n)));
      return h('span', { class: 'cc-stepper' },
        h('button', { class: 'cc-btn cc-btn-adjust', text: '−', title: `Less ${label}`, onClick: () => set(value - 1) }),
        h('input', {
          class: 'cc-step-input', type: 'number', min: String(min), value: String(value), 'aria-label': label,
          onChange: (e) => set(int(e.target.value, value)),
        }),
        h('button', { class: 'cc-btn cc-btn-adjust', text: '+', title: `More ${label}`, onClick: () => set(value + 1) }));
    };

    const field = (label, input, cls = '') => h('label', { class: `cc-field ${cls}` }, h('span', { text: label }), input);

    /** A collapsible "Add …" form. fields: [{ key, label, type?, placeholder?, value? }] */
    function addForm(name, title, fields, onAdd) {
      const formId = `add-${name}`;
      if (!open.has(formId)) {
        return h('button', { class: 'cc-btn cc-btn-add', text: `+ ${title}`, onClick: () => toggleOpen(formId, name) });
      }
      const inputs = {};
      const form = h('form', {
        class: 'cc-add-form',
        onSubmit: (e) => {
          e.preventDefault();
          const values = Object.fromEntries(Object.entries(inputs).map(([key, el]) => [key, el.value.trim()]));
          if (!values.name && !values.title) return;
          open.delete(formId);
          onAdd(values);
        },
      },
      ...fields.map((f) => {
        inputs[f.key] = f.type === 'textarea'
          ? h('textarea', { class: 'cc-input', rows: '3', placeholder: f.placeholder || '' })
          : h('input', { class: 'cc-input', type: f.type || 'text', placeholder: f.placeholder || '', value: f.value ?? '' });
        return field(f.label, inputs[f.key]);
      }),
      h('div', { class: 'cc-form-buttons' },
        h('button', { class: 'cc-btn cc-btn-do', type: 'submit', text: 'Add' }),
        h('button', { class: 'cc-btn', type: 'button', text: 'Cancel', onClick: () => toggleOpen(formId, name) })));
      setTimeout(() => form.querySelector('input, textarea')?.focus(), 0);
      return form;
    }

    /** A textarea that saves when you stop typing or leave it. */
    function notesBox(value, placeholder, onSave) {
      let timer = null;
      const box = h('textarea', {
        class: 'cc-input cc-notes', rows: '3', placeholder, text: value || '',
        onInput: () => { clearTimeout(timer); timer = setTimeout(() => onSave(box.value), 600); },
        onChange: () => { clearTimeout(timer); onSave(box.value); },
      });
      return box;
    }

    // ---- inventory ----

    function inventory() {
      const sheet = ctx.getSheet();
      const items = sheet.inventory || [];
      const f = filters.inventory;
      const shown = items
        .filter((item) => !f.query || (item.name || '').toLowerCase().includes(f.query))
        .filter((item) => f.show === 'all' || (f.show === 'equipped' && item.equipped) || (f.show === 'attuned' && item.attuned))
        .sort((a, b) => (b.equipped - a.equipped) || (a.name || '').localeCompare(b.name || ''));
      const attuned = items.filter((item) => item.attuned).length;
      // House rule: a table may let coins weigh nothing
      const rules = globalThis.HouseRules;
      const weighs = (item) => !item.uncounted && (!rules || rules.get(sheet, 'coinWeight') || !rules.isCoin(item));
      const weight = items.filter(weighs).reduce((sum, item) => sum + (Number(item.weight) || 0) * (Number(item.quantity) || 0), 0);

      const row = (item) => {
        const id = item.id;
        // Shown at once; the background then works out AC and attacks.
        const set = async (fields) => {
          const before = Object.fromEntries(Object.keys(fields).map((key) => [key, item[key]]));
          Object.assign(item, fields);
          draw('inventory');
          if (await ctx.edit({ op: 'set', id, fields, label: item.name })) return;
          Object.assign(item, before);
          draw('inventory');
        };
        const attunable = item.requiresAttunement || item.attuned;
        const edited = !!edits().props?.[id];
        const details = open.has(id) ? h('div', { class: 'cc-item-details' },
          item.summary || item.description ? h('div', { class: 'cc-detail-desc', text: item.summary || item.description }) : null,
          h('div', { class: 'cc-detail-grid' },
            item.weight ? h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'Weight' }), h('span', { class: 'cc-detail-val', text: `${item.weight} lb each` })) : null,
            item.value ? h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'Value' }), h('span', { class: 'cc-detail-val', text: `${item.value} gp each` })) : null,
            h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'From' }), h('span', { class: 'cc-detail-val', text: isCustom(id) ? 'Added here' : (edited ? 'DiceCloud, changed here' : 'DiceCloud') }))),
          h('div', { class: 'cc-form-buttons' },
            h('button', { class: 'cc-btn', text: 'Edit', onClick: () => openEditor('item', id) }),
            edited ? h('button', { class: 'cc-btn', text: 'Undo changes', title: 'Back to what DiceCloud says', onClick: () => ctx.edit({ op: 'undo', id }) }) : null,
            h('button', { class: 'cc-btn cc-btn-remove', text: isCustom(id) ? 'Delete' : 'Remove', onClick: () => ctx.edit({ op: 'remove', id, label: item.name }) }))) : null;
        return h('div', { class: 'cc-item cc-item-edit' + (item.equipped ? ' cc-equipped' : ''), dataset: { id, name: (item.name || '').toLowerCase() } },
          h('div', { class: 'cc-item-row' },
            h('button', { class: 'cc-toggle' + (item.equipped ? ' cc-on' : ''), text: item.equipped ? 'Equipped' : 'Equip', title: item.equipped ? 'Equipped (click to unequip)' : 'Equip', 'aria-pressed': String(!!item.equipped), onClick: () => set({ equipped: !item.equipped }) }),
            attunable ? h('button', { class: 'cc-toggle' + (item.attuned ? ' cc-on' : ''), text: item.attuned ? 'Attuned' : 'Attune', title: item.attuned ? 'Attuned (click to end)' : 'Attune', 'aria-pressed': String(!!item.attuned), onClick: () => set({ attuned: !item.attuned }) }) : null,
            h('span', { class: 'cc-item-name', text: item.name || 'Unnamed item', role: 'button', tabindex: '0', onClick: () => toggleOpen(id, 'inventory') }),
            edited ? h('span', { class: 'cc-edited-dot', title: 'Changed here' }) : null,
            stepper(Number(item.quantity) || 0, (n) => set({ quantity: n }))),
          details);
      };

      const search = h('input', {
        class: 'cc-search', type: 'text', placeholder: 'Search inventory...', value: f.query,
        onInput: (e) => { f.query = e.target.value.trim().toLowerCase(); draw('inventory', true); },
      });
      const chip = (label, val) => h('button', { class: 'cc-chip' + (f.show === val ? ' cc-chip-active' : ''), text: label, onClick: () => { f.show = val; draw('inventory'); } });

      return [
        h('div', { class: 'section-header', text: 'Inventory' }),
        h('div', { class: 'cc-list-summary', text: [`${items.length} items`, weight ? `${Math.round(weight * 10) / 10} lb` : '', attuned ? `${attuned}/3 attuned` : ''].filter(Boolean).join(' · ') }),
        search,
        h('div', { class: 'cc-chip-row' }, chip('All', 'all'), chip('Equipped', 'equipped'), chip('Attuned', 'attuned')),
        h('div', { class: 'cc-item-list cc-list-body' }, ...shown.map(row),
          shown.length === 0 ? h('div', { class: 'cc-empty', text: items.length ? 'Nothing matches.' : 'No items yet.' }) : null),
        addForm('inventory', 'Add item', [
          { key: 'name', label: 'Name', placeholder: 'Rope, hempen (50 feet)' },
          { key: 'quantity', label: 'Quantity', type: 'number', value: '1' },
          { key: 'weight', label: 'Weight (lb each)', type: 'number', placeholder: '0' },
          { key: 'description', label: 'Notes', type: 'textarea' },
        ], (v) => ctx.edit({
          op: 'add',
          prop: { type: 'item', name: v.name, quantity: Math.max(0, int(v.quantity, 1)), weight: Number(v.weight) || 0, equipped: false, attuned: false },
          fields: { description: v.description },
        })),
      ];
    }

    // ---- proficiencies and damage defences ----

    function proficiencies() {
      const raw = ctx.getRaw();
      if (!raw?.properties) return [];
      const props = raw.properties.filter(active);
      const chip = (label, onRemove) => h('span', { class: 'cc-tag' },
        label, closeButton(h('button', { class: 'cc-tag-x', title: `Remove ${label}`, 'aria-label': `Remove ${label}`, onClick: onRemove })));
      const adder = (key, placeholder, onAdd, options) => {
        const input = options
          ? h('select', { class: 'cc-input cc-tag-input', 'aria-label': placeholder },
            h('option', { value: '', text: placeholder }), ...options.map((o) => h('option', { value: o, text: o })))
          : h('input', { class: 'cc-input cc-tag-input', type: 'text', placeholder, 'aria-label': placeholder });
        return h('form', {
          class: 'cc-tag-add', dataset: { add: key },
          onSubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (v) onAdd(v); },
        }, input, h('button', { class: 'cc-btn', type: 'submit', text: 'Add' }));
      };

      const rows = PROFICIENCY_GROUPS.map(([type, title]) => {
        const skills = props.filter((p) => p.type === 'skill' && p.skillType === type && p.name && (p.proficiency > 0 || isCustom(p._id)));
        return h('div', { class: 'cc-tag-row' },
          h('div', { class: 'cc-detail-key', text: title }),
          h('div', { class: 'cc-tags' },
            ...skills.map((p) => chip(p.name, () => ctx.edit({ op: 'remove', id: p._id, label: `${p.name} (${title.toLowerCase()})` }))),
            adder(type, `Add ${title.toLowerCase().replace(/s$/, '')}`, (name) => ctx.edit({
              op: 'add', prop: { type: 'skill', skillType: type, name, proficiency: 1, value: 0 },
            }))));
      });

      const multipliers = props.filter((p) => p.type === 'damageMultiplier' && Array.isArray(p.damageTypes));
      const defenseRows = DEFENSE_GROUPS.map(([value, title]) => {
        const here = multipliers.filter((p) => Number(p.value) === value);
        return h('div', { class: 'cc-tag-row' },
          h('div', { class: 'cc-detail-key', text: title }),
          h('div', { class: 'cc-tags' },
            ...here.flatMap((p) => p.damageTypes.map((type) => chip(type, () => {
              const rest = p.damageTypes.filter((t) => t !== type);
              const label = `${title} ${type}`;
              ctx.edit(rest.length ? { op: 'set', id: p._id, fields: { damageTypes: rest }, label } : { op: 'remove', id: p._id, label });
            }))),
            adder(`defense-${value}`, 'Add damage type', (type) => ctx.edit({
              op: 'add', prop: { type: 'damageMultiplier', name: `${title} ${type}`, damageTypes: [type], value },
            }), DAMAGE_TYPES)));
      });

      return [h('div', { class: 'section-header', text: 'Proficiencies & Defenses' }), h('div', { class: 'cc-tag-list' }, ...rows, ...defenseRows)];
    }

    // ---- companions (kept on the sheet) ----

    function companions() {
      const sheet = ctx.getSheet();
      const list = sheet.companions || (sheet.companions = []);
      const kept = list.filter((c) => !c.removed);
      const removed = list.filter((c) => c.removed);

      const card = (c) => {
        const id = c.id || c.name;
        const max = Number(c.hpMax) || 0;
        const hp = c.hpCurrent ?? max;
        const setHp = (n) => { c.hpCurrent = n; changed('companions'); };
        const abilities = ABILITIES.filter((a) => c.abilities?.[a]);
        const attacks = c.actions || [];
        const details = open.has(id) ? h('div', { class: 'cc-item-details' },
          h('div', { class: 'cc-detail-grid' },
            ...[['Speed', c.speed], ['Senses', c.senses], ['Languages', c.languages], ['Proficiency', c.proficiencyBonus ? signed(c.proficiencyBonus) : '']]
              .filter(([, val]) => val)
              .map(([key, val]) => h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: key }), h('span', { class: 'cc-detail-val', text: String(val) })))),
          ...(c.features || []).map((feat) => h('div', { class: 'cc-detail-desc' }, h('strong', { text: `${feat.name}. ` }), feat.description || '')),
          notesBox(c.notes, 'Notes', (value) => { c.notes = value; ctx.save(); }),
          h('div', { class: 'cc-form-buttons' },
            h('button', {
              class: 'cc-btn cc-btn-remove', text: c.custom ? 'Delete' : 'Remove',
              onClick: () => {
                if (c.custom) ctx.getSheet().companions = list.filter((other) => other !== c);
                else c.removed = true;
                changed('companions');
              },
            }))) : null;
        return h('div', { class: 'cc-companion', dataset: { id, name: (c.name || '').toLowerCase() } },
          h('div', { class: 'cc-item-row' },
            h('span', { class: 'cc-item-name cc-companion-name', text: `${c.name}`, role: 'button', tabindex: '0', onClick: () => toggleOpen(id, 'companions') }),
            c.ac ? h('span', { class: 'cc-chip-static', text: `AC ${c.ac}` }) : null,
            max ? h('span', { class: 'cc-companion-hp' }, 'HP ', stepper(hp, setHp, { max, label: 'hit points' }), h('span', { class: 'cc-pool-max', text: ` / ${max}` })) : null),
          [c.size, c.type].filter(Boolean).length ? h('div', { class: 'cc-companion-sub', text: [c.size, c.type].filter(Boolean).join(' ') + (c.alignment ? `, ${c.alignment}` : '') }) : null,
          abilities.length ? h('div', { class: 'cc-companion-abilities' }, ...abilities.map((a) => {
            const { score, modifier } = c.abilities[a];
            return h('button', { class: 'cc-ability-mini', title: `Roll ${c.name}'s ${a.toUpperCase()}`, onClick: () => ctx.roll(`${c.name} ${a.toUpperCase()}`, `1d20${signed(modifier)}`) },
              h('span', { class: 'cc-ability-mini-name', text: a.toUpperCase() }),
              h('span', { text: `${score} (${signed(modifier)})` }));
          })) : null,
          ...attacks.map((atk) => h('div', { class: 'cc-item-row cc-companion-attack' },
            h('span', { class: 'cc-item-name', text: `${atk.name}${atk.reach ? ` (${atk.reach})` : ''}` }),
            Number.isFinite(atk.attackBonus) ? h('button', { class: 'cc-btn cc-btn-attack', text: signed(atk.attackBonus), title: 'Attack', onClick: () => ctx.roll(`${c.name} - ${atk.name} attack`, `1d20${signed(atk.attackBonus)}`) }) : null,
            atk.damage ? h('button', { class: 'cc-btn cc-btn-damage', text: atk.damage, title: 'Damage', onClick: () => ctx.roll(`${c.name} - ${atk.name} damage`, atk.damage) }) : null)),
          details);
      };

      return [
        h('div', { class: 'section-header', text: 'Companions' }),
        h('div', { class: 'cc-list-body' }, ...kept.map(card),
          kept.length === 0 ? h('div', { class: 'cc-empty', text: 'No companions. Add a familiar, mount or summon to track its HP and attacks.' }) : null),
        addForm('companions', 'Add companion', [
          { key: 'name', label: 'Name', placeholder: 'Owl familiar' },
          { key: 'ac', label: 'AC', type: 'number' },
          { key: 'hpMax', label: 'Max HP', type: 'number' },
          { key: 'speed', label: 'Speed', placeholder: '5 ft., fly 60 ft.' },
          { key: 'attackName', label: 'Attack (optional)', placeholder: 'Bite' },
          { key: 'attackBonus', label: 'Attack bonus', type: 'number' },
          { key: 'damage', label: 'Damage', placeholder: '1d6+2' },
        ], (v) => {
          const hpMax = Math.max(0, int(v.hpMax));
          list.push({
            id: newId('companion'), custom: true, name: v.name, ac: int(v.ac), hpMax, hpCurrent: hpMax, speed: v.speed,
            abilities: {}, features: [],
            actions: v.attackName ? [{ name: v.attackName, type: 'attack', attackBonus: int(v.attackBonus), damage: v.damage }] : [],
          });
          changed('companions');
        }),
        removed.length ? h('details', { class: 'cc-removed' },
          h('summary', { text: `Removed (${removed.length})` }),
          ...removed.map((c) => h('div', { class: 'cc-item' },
            h('span', { class: 'cc-item-name', text: c.name }),
            h('button', { class: 'cc-btn', text: 'Restore', onClick: () => { delete c.removed; changed('companions'); } })))) : null,
      ];
    }

    // ---- notes (kept on the sheet) ----

    function notes() {
      const sheet = ctx.getSheet();
      const list = sheet.playerNotes || [];
      const note = (n) => h('div', { class: 'cc-note', dataset: { id: n.id } },
        h('div', { class: 'cc-item-row' },
          h('input', {
            class: 'cc-input cc-note-title', type: 'text', value: n.title || '', placeholder: 'Title', 'aria-label': 'Note title',
            onChange: (e) => { n.title = e.target.value; ctx.save(); },
          }),
          h('button', {
            class: 'cc-btn cc-btn-remove', text: 'Delete', title: 'Delete note',
            onClick: () => { ctx.getSheet().playerNotes = list.filter((other) => other !== n); changed('notes'); },
          })),
        notesBox(n.text, 'Write anything: quests, names, loot to split…', (value) => { n.text = value; ctx.save(); }));
      return [
        h('div', { class: 'section-header', text: 'Notes' }),
        h('div', { class: 'cc-list-body' }, ...list.map(note)),
        h('button', {
          class: 'cc-btn cc-btn-add', text: '+ Add note',
          onClick: () => {
            const created = { id: newId('note'), title: '', text: '' };
            ctx.getSheet().playerNotes = [...list, created];
            changed('notes');
            sections.notes.querySelector(`[data-id="${created.id}"] .cc-note-title`)?.focus();
          },
        }),
      ];
    }

    // ---- every change to DiceCloud data, with Undo ----

    function changes() {
      const e = edits();
      const changedProps = Object.entries(e.props || {});
      const added = (e.added || []).filter((p) => ancestorIds(p).length === 0);
      const count = changedProps.length + added.length;
      if (!count) return [];
      const names = new Map((ctx.getRaw()?.properties || []).map((p) => [p._id, p.name]));
      const describe = (edit) => {
        if (edit.removed) return 'removed';
        const fields = Object.keys(edit.set || {}).map((f) => ({ attackRoll: 'attack', amount: 'damage', damageTypes: 'damage types' }[f] || f));
        return `changed: ${fields.join(', ')}`;
      };
      return [h('details', { class: 'cc-changes', open: open.has('changes') ? 'open' : null, onToggle: (ev) => { if (ev.target.open) open.add('changes'); else open.delete('changes'); } },
        h('summary', { text: `Changes to DiceCloud data (${count})` }),
        h('p', { class: 'cc-list-summary', text: 'These stay when you sync from DiceCloud again, unless DiceCloud changes the same thing.' }),
        ...changedProps.map(([id, edit]) => h('div', { class: 'cc-item cc-change' },
          h('span', { class: 'cc-item-name', text: `${edit.label || names.get(id) || id}: ${describe(edit)}` }),
          h('button', { class: 'cc-btn', text: 'Undo', onClick: () => ctx.edit({ op: 'undo', id }) }))),
        ...added.map((p) => h('div', { class: 'cc-item cc-change' },
          h('span', { class: 'cc-item-name', text: `${p.name || 'Unnamed'}: added (${p.type === 'skill' ? p.skillType : p.type})` }),
          h('button', { class: 'cc-btn cc-btn-remove', text: 'Delete', onClick: () => ctx.edit({ op: 'remove', id: p._id, label: p.name }) }))))];
    }

    // ---- the editor for spells, actions, features and items ----

    function openEditor(kind, id) {
      const raw = ctx.getRaw();
      const prop = id ? (raw?.properties || []).find((p) => p._id === id) : null;
      if (id && !prop) return;
      // A weapon shown as an action is the item itself.
      const type = prop?.type === 'item' ? 'item' : (prop?.type === 'attack' ? 'action' : kind);
      const damage = prop ? raw.properties.find((p) => p.type === 'damage' && ancestorIds(p).includes(prop._id)) : null;
      const initial = {
        name: prop?.name || '',
        description: text(prop?.description),
        level: String(prop?.level ?? 1),
        school: prop?.school || '',
        castingTime: prop?.castingTime || '',
        range: prop?.range || '',
        duration: prop?.duration || '',
        verbal: !!prop?.verbal, somatic: !!prop?.somatic, material: typeof prop?.material === 'string' ? prop.material : '',
        concentration: !!prop?.concentration, ritual: !!prop?.ritual,
        actionType: prop?.actionType || 'action',
        attack: typeof prop?.attackRoll?.value === 'number' ? String(prop.attackRoll.value) : String(authored(prop?.attackRoll) || ''),
        damage: String(authored(damage?.amount) || ''),
        damageType: damage?.damageType || '',
        uses: prop?.uses ? String(authored(prop.uses)) : '',
        weight: prop?.weight ? String(prop.weight) : '',
      };
      const layout = {
        spell: [['name'], ['level', 'school'], ['castingTime', 'actionType'], ['range', 'duration'], ['components'], ['material'], ['flags'], ['attack', 'damage', 'damageType'], ['description']],
        action: [['name'], ['actionType', 'uses'], ['attack', 'damage', 'damageType'], ['description']],
        feature: [['name'], ['description']],
        item: [['name'], ['weight'], ['description']],
      }[type];
      const inputs = {};
      const input = (key, attrs = {}) => (inputs[key] = h('input', { class: 'cc-input', type: 'text', value: initial[key], ...attrs }));
      const check = (key, label) => h('label', { class: 'cc-check' },
        (inputs[key] = h('input', { type: 'checkbox', checked: initial[key] ? 'checked' : null })), label);
      const controls = {
        name: () => field('Name', input('name', { required: 'required' })),
        level: () => field('Level (0 = cantrip)', input('level', { type: 'number', min: '0', max: '9' })),
        school: () => field('School', input('school')),
        castingTime: () => field('Casting time', input('castingTime')),
        actionType: () => field('Uses your', (inputs.actionType = h('select', { class: 'cc-input' },
          ...ACTION_TYPES.map(([v, label]) => h('option', { value: v, text: label, selected: v === initial.actionType ? 'selected' : null }))))),
        range: () => field('Range', input('range')),
        duration: () => field('Duration', input('duration')),
        components: () => h('div', { class: 'cc-checks' }, check('verbal', 'Verbal'), check('somatic', 'Somatic')),
        material: () => field('Material components', input('material', { placeholder: 'Leave empty if none' })),
        flags: () => h('div', { class: 'cc-checks' }, check('concentration', 'Concentration'), check('ritual', 'Ritual')),
        attack: () => field('Attack bonus', input('attack', { type: 'number', placeholder: 'None' })),
        damage: () => field('Damage', input('damage', { placeholder: '1d8+3' })),
        damageType: () => field('Damage type', input('damageType', { list: 'cc-damage-types' })),
        uses: () => field('Uses (blank = unlimited)', input('uses', { type: 'number', min: '0' })),
        weight: () => field('Weight (lb each)', input('weight', { type: 'number', min: '0', step: '0.1' })),
        description: () => field('Description', (inputs.description = h('textarea', { class: 'cc-input', rows: '5', text: initial.description })), 'cc-wide'),
      };
      const value = (key) => {
        const el = inputs[key];
        if (!el) return undefined;
        return el.type === 'checkbox' ? el.checked : el.value.trim();
      };

      const close = () => overlay.remove();
      const submit = (e) => {
        e.preventDefault();
        const fields = {};
        const differs = (key) => inputs[key] && value(key) !== initial[key];
        for (const key of ['name', 'school', 'castingTime', 'range', 'duration', 'material', 'actionType', 'verbal', 'somatic', 'concentration', 'ritual']) {
          if (differs(key) || (!prop && inputs[key])) fields[key] = value(key);
        }
        if (differs('level') || (!prop && inputs.level)) fields.level = Math.max(0, Math.min(9, int(value('level'), 1)));
        if (differs('weight')) fields.weight = Number(value('weight')) || 0;
        if (differs('description') || (!prop && value('description'))) fields.description = value('description');
        if (differs('attack')) fields.attack = value('attack') === '' ? null : Number(value('attack'));
        if (differs('uses')) fields.uses = value('uses') === '' ? null : int(value('uses'));
        if (differs('damage') || differs('damageType')) fields.damage = value('damage') ? { formula: value('damage'), type: value('damageType') } : null;
        if (!prop) {
          if (!fields.name) return;
          const base = { spell: { type: 'spell', prepared: true }, action: { type: 'action' }, feature: { type: 'feature' }, item: { type: 'item', quantity: 1 } }[type];
          ctx.edit({ op: 'add', prop: base, fields });
        } else if (Object.keys(fields).length) {
          ctx.edit({ op: 'set', id: prop._id, fields, label: fields.name || prop.name });
        }
        close();
      };
      const editedHere = prop && edits().props?.[prop._id];
      const overlay = h('div', { class: 'cc-modal-overlay', onClick: (e) => { if (e.target === overlay) close(); } },
        h('form', { class: 'cc-modal cc-editor', onSubmit: submit, dataset: { kind: type } },
          h('div', { class: 'cc-modal-title', text: prop ? `Edit ${prop.name}` : `Add ${type}` }),
          prop ? h('div', { class: 'cc-modal-sub', text: isCustom(prop._id) ? 'Added on this sheet.' : 'From DiceCloud. Your change stays until DiceCloud changes the same thing.' }) : null,
          h('datalist', { id: 'cc-damage-types' }, ...DAMAGE_TYPES.map((t) => h('option', { value: t }))),
          ...layout.map((row) => h('div', { class: 'cc-edit-grid' }, ...row.map((key) => controls[key]()))),
          h('div', { class: 'cc-form-buttons' },
            h('button', { class: 'cc-btn cc-btn-do', type: 'submit', text: prop ? 'Save' : 'Add' }),
            editedHere ? h('button', { class: 'cc-btn', type: 'button', text: 'Undo changes', onClick: () => { close(); ctx.edit({ op: 'undo', id: prop._id }); } }) : null,
            prop ? h('button', { class: 'cc-btn cc-btn-remove', type: 'button', text: isCustom(prop._id) ? 'Delete' : 'Remove', onClick: () => { close(); ctx.edit({ op: 'remove', id: prop._id, label: prop.name }); } }) : null,
            h('button', { class: 'cc-btn', type: 'button', text: 'Cancel', onClick: close }))));
      document.body.appendChild(overlay);
      setTimeout(() => inputs.name?.focus(), 0);
    }

    const builders = { inventory, proficiencies, companions, notes, changes };

    /** Redraw one section, keeping the search box focused while typing in it. */
    function draw(name, keepSearch = false) {
      const el = sections[name];
      if (!el) return;
      const caret = keepSearch ? el.querySelector('.cc-search')?.selectionStart : null;
      el.replaceChildren(...builders[name]().filter(Boolean));
      if (keepSearch) {
        const search = el.querySelector('.cc-search');
        search?.focus();
        if (caret != null) search?.setSelectionRange(caret, caret);
      }
    }

    for (const name of Object.keys(builders)) {
      sections[name] = h('div', { class: `cc-edit-list cc-${name}-editor`, dataset: { list: name } });
      root.appendChild(sections[name]);
      draw(name);
    }

    return {
      openEditor,
      /** Redraw after the sheet changed elsewhere, but not under someone's typing. */
      update() {
        for (const [name, el] of Object.entries(sections)) {
          if (!el.contains(document.activeElement)) draw(name);
        }
      },
    };
  }

  window.RollCloudLists = { mount };
})();
