/**
 * Editable lists on the Roll20 sheet's standard view: inventory, companions and
 * notes. Edits go on the sheet (characterData) and are saved with it; see
 * common/sheet-lists.js for how they survive a fresh DiceCloud sync and travel
 * to other devices.
 *
 * Plain script: loaded by popup-sheet.html after cc-core.js, before
 * rollcloud-ir-view.js, which mounts it.
 */
(function () {
  'use strict';

  const ITEM_FIELDS = ['quantity', 'equipped', 'attuned'];
  const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const newId = (kind) => `custom-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;
  const int = (value, fallback = 0) => {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  };

  /**
   * Mount the three sections into `root`.
   * getSheet() returns the live sheet; save() stores it; roll(label, formula) rolls.
   */
  function mount(root, { getSheet, save, roll }) {
    const { h } = window.CarmaCloudsCore;
    const open = new Set(); // ids whose details are showing
    const filters = { inventory: { query: '', show: 'all' } };
    const sections = {};

    const changed = (name) => { save(); draw(name); };

    /** Remember what DiceCloud said before the first edit of one of its items. */
    const touch = (item) => {
      if (!item.custom && !item.dc) item.dc = Object.fromEntries(ITEM_FIELDS.map((key) => [key, item[key] ?? null]));
    };

    const toggleOpen = (id, name) => { if (open.has(id)) open.delete(id); else open.add(id); draw(name); };

    const stepper = (value, onSet, { min = 0, max = Infinity, label = 'quantity' } = {}) => {
      const set = (n) => onSet(Math.max(min, Math.min(max, n)));
      const input = h('input', {
        class: 'cc-step-input', type: 'number', min: String(min), value: String(value), 'aria-label': label,
        onChange: (e) => set(int(e.target.value, value)),
      });
      return h('span', { class: 'cc-stepper' },
        h('button', { class: 'cc-btn cc-btn-adjust', text: '−', title: `Less ${label}`, onClick: () => set(value - 1) }),
        input,
        h('button', { class: 'cc-btn cc-btn-adjust', text: '+', title: `More ${label}`, onClick: () => set(value + 1) }));
    };

    const field = (label, input) => h('label', { class: 'cc-field' }, h('span', { text: label }), input);

    /** A collapsible "Add …" form. fields: [{ key, label, type?, placeholder? }] */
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
      const sheet = getSheet();
      const items = sheet.inventory || (sheet.inventory = []);
      const f = filters.inventory;
      const kept = items.filter((item) => !item.removed);
      const removed = items.filter((item) => item.removed);
      const shown = kept
        .filter((item) => !f.query || (item.name || '').toLowerCase().includes(f.query))
        .filter((item) => f.show === 'all' || (f.show === 'equipped' && item.equipped) || (f.show === 'attuned' && item.attuned))
        .sort((a, b) => (b.equipped - a.equipped) || (a.name || '').localeCompare(b.name || ''));
      const attuned = kept.filter((item) => item.attuned).length;
      const weight = kept.reduce((sum, item) => sum + (Number(item.weight) || 0) * (Number(item.quantity) || 0), 0);

      const row = (item) => {
        const id = item.id || item.name;
        const set = (patch) => { touch(item); Object.assign(item, patch); changed('inventory'); };
        const attunable = item.requiresAttunement || item.attuned;
        const details = open.has(id) ? h('div', { class: 'cc-item-details' },
          item.summary || item.description ? h('div', { class: 'cc-detail-desc', text: item.summary || item.description }) : null,
          h('div', { class: 'cc-detail-grid' },
            item.weight ? h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'Weight' }), h('span', { class: 'cc-detail-val', text: `${item.weight} lb each` })) : null,
            item.value ? h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'Value' }), h('span', { class: 'cc-detail-val', text: `${item.value} gp each` })) : null,
            item.custom ? null : h('div', { class: 'cc-detail-row' }, h('span', { class: 'cc-detail-key', text: 'From' }), h('span', { class: 'cc-detail-val', text: item.dc ? 'DiceCloud, changed here' : 'DiceCloud' }))),
          item.custom ? notesBox(item.description, 'Notes', (text) => { item.description = text; save(); }) : null,
          h('div', { class: 'cc-form-buttons' },
            item.dc ? h('button', { class: 'cc-btn', text: 'Undo changes', title: 'Back to what DiceCloud says', onClick: () => { Object.assign(item, item.dc); delete item.dc; changed('inventory'); } }) : null,
            h('button', {
              class: 'cc-btn cc-btn-remove', text: item.custom ? 'Delete' : 'Remove',
              onClick: () => {
                if (item.custom) sheet.inventory = items.filter((other) => other !== item);
                else { touch(item); item.removed = true; }
                changed('inventory');
              },
            }))) : null;
        return h('div', { class: 'cc-item cc-item-edit' + (item.equipped ? ' cc-equipped' : ''), dataset: { id, name: (item.name || '').toLowerCase() } },
          h('div', { class: 'cc-item-row' },
            h('button', { class: 'cc-toggle' + (item.equipped ? ' cc-on' : ''), text: '⚔️', title: item.equipped ? 'Equipped (click to unequip)' : 'Equip', 'aria-pressed': String(!!item.equipped), onClick: () => set({ equipped: !item.equipped }) }),
            attunable ? h('button', { class: 'cc-toggle' + (item.attuned ? ' cc-on' : ''), text: '✨', title: item.attuned ? 'Attuned (click to end)' : 'Attune', 'aria-pressed': String(!!item.attuned), onClick: () => set({ attuned: !item.attuned }) }) : null,
            h('span', { class: 'cc-item-name', text: item.name || 'Unnamed item', role: 'button', tabindex: '0', onClick: () => toggleOpen(id, 'inventory') }),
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
        h('div', { class: 'cc-list-summary', text: [`${kept.length} items`, weight ? `${Math.round(weight * 10) / 10} lb` : '', attuned ? `${attuned}/3 attuned` : ''].filter(Boolean).join(' · ') }),
        search,
        h('div', { class: 'cc-chip-row' }, chip('All', 'all'), chip('Equipped', 'equipped'), chip('Attuned', 'attuned')),
        h('div', { class: 'cc-item-list cc-list-body' }, ...shown.map(row),
          shown.length === 0 ? h('div', { class: 'cc-empty', text: kept.length ? 'Nothing matches.' : 'No items yet.' }) : null),
        addForm('inventory', 'Add item', [
          { key: 'name', label: 'Name', placeholder: 'Rope, hempen (50 feet)' },
          { key: 'quantity', label: 'Quantity', type: 'number', value: '1' },
          { key: 'weight', label: 'Weight (lb each)', type: 'number', placeholder: '0' },
          { key: 'description', label: 'Notes', type: 'textarea' },
        ], (v) => {
          items.push({
            id: newId('item'), custom: true, name: v.name, quantity: Math.max(0, int(v.quantity, 1)),
            weight: Number(v.weight) || 0, value: 0, description: v.description, equipped: false, attuned: false,
          });
          changed('inventory');
        }),
        removed.length ? h('details', { class: 'cc-removed' },
          h('summary', { text: `Removed (${removed.length})` }),
          ...removed.map((item) => h('div', { class: 'cc-item' },
            h('span', { class: 'cc-item-name', text: item.name }),
            h('button', { class: 'cc-btn', text: 'Restore', onClick: () => { delete item.removed; changed('inventory'); } })))) : null,
      ];
    }

    // ---- companions ----

    function companions() {
      const sheet = getSheet();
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
          notesBox(c.notes, 'Notes', (text) => { c.notes = text; save(); }),
          h('div', { class: 'cc-form-buttons' },
            h('button', {
              class: 'cc-btn cc-btn-remove', text: c.custom ? 'Delete' : 'Remove',
              onClick: () => {
                if (c.custom) sheet.companions = list.filter((other) => other !== c);
                else c.removed = true;
                changed('companions');
              },
            }))) : null;
        return h('div', { class: 'cc-companion', dataset: { id, name: (c.name || '').toLowerCase() } },
          h('div', { class: 'cc-item-row' },
            h('span', { class: 'cc-item-name cc-companion-name', text: `🐾 ${c.name}`, role: 'button', tabindex: '0', onClick: () => toggleOpen(id, 'companions') }),
            c.ac ? h('span', { class: 'cc-chip-static', text: `AC ${c.ac}` }) : null,
            max ? h('span', { class: 'cc-companion-hp' }, 'HP ', stepper(hp, setHp, { max, label: 'hit points' }), h('span', { class: 'cc-pool-max', text: ` / ${max}` })) : null),
          [c.size, c.type].filter(Boolean).length ? h('div', { class: 'cc-companion-sub', text: [c.size, c.type].filter(Boolean).join(' ') + (c.alignment ? `, ${c.alignment}` : '') }) : null,
          abilities.length ? h('div', { class: 'cc-companion-abilities' }, ...abilities.map((a) => {
            const { score, modifier } = c.abilities[a];
            return h('button', { class: 'cc-ability-mini', title: `Roll ${c.name}'s ${a.toUpperCase()}`, onClick: () => roll(`${c.name} ${a.toUpperCase()}`, `1d20${signed(modifier)}`) },
              h('span', { class: 'cc-ability-mini-name', text: a.toUpperCase() }),
              h('span', { text: `${score} (${signed(modifier)})` }));
          })) : null,
          ...attacks.map((atk) => h('div', { class: 'cc-item-row cc-companion-attack' },
            h('span', { class: 'cc-item-name', text: `${atk.name}${atk.reach ? ` (${atk.reach})` : ''}` }),
            Number.isFinite(atk.attackBonus) ? h('button', { class: 'cc-btn cc-btn-attack', text: signed(atk.attackBonus), title: 'Attack', onClick: () => roll(`${c.name} - ${atk.name} attack`, `1d20${signed(atk.attackBonus)}`) }) : null,
            atk.damage ? h('button', { class: 'cc-btn cc-btn-damage', text: atk.damage, title: 'Damage', onClick: () => roll(`${c.name} - ${atk.name} damage`, atk.damage) }) : null)),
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

    // ---- notes ----

    function notes() {
      const sheet = getSheet();
      const list = sheet.playerNotes || [];
      const note = (n) => h('div', { class: 'cc-note', dataset: { id: n.id } },
        h('div', { class: 'cc-item-row' },
          h('input', {
            class: 'cc-input cc-note-title', type: 'text', value: n.title || '', placeholder: 'Title', 'aria-label': 'Note title',
            onChange: (e) => { n.title = e.target.value; save(); },
          }),
          h('button', {
            class: 'cc-btn cc-btn-remove', text: 'Delete', title: 'Delete note',
            onClick: () => { sheet.playerNotes = list.filter((other) => other !== n); changed('notes'); },
          })),
        notesBox(n.text, 'Write anything: quests, names, loot to split…', (text) => { n.text = text; save(); }));
      return [
        h('div', { class: 'section-header', text: 'Notes' }),
        h('div', { class: 'cc-list-body' }, ...list.map(note)),
        h('button', {
          class: 'cc-btn cc-btn-add', text: '+ Add note',
          onClick: () => {
            const created = { id: newId('note'), title: '', text: '' };
            sheet.playerNotes = [...list, created];
            changed('notes');
            sections.notes.querySelector(`[data-id="${created.id}"] .cc-note-title`)?.focus();
          },
        }),
      ];
    }

    const builders = { inventory, companions, notes };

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
