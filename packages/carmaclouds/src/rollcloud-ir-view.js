/**
 * The Roll20 sheet's standard view: the character as DiceCloud describes it (the
 * IR, rendered by @carmaclouds/core), under the sheet's play bar (HP, rests,
 * advantage, action economy, concentration, effects).
 *
 * The legacy sheet is still built underneath, hidden, and does the work: Cast and
 * Use press its buttons, so slots, uses, metamagic, Divine Smite and the rest
 * behave as before. Current values (slots, resources, hit dice, uses) come from
 * the same characterData the legacy sheet saves.
 *
 * Settings > Theme > "Use the legacy sheet" switches back to the old layout.
 * Plain script: loaded by popup-sheet.html after the core modules and before
 * popup-sheet.js.
 */
(function () {
  'use strict';

  const api = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;
  const VIEW_KEY = 'rollcloudSheetView';
  const ABILITY_NAMES = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };

  let view = 'ir';
  let shown = null; // { id, ir, root, lists }
  let rendering = null;

  const sheet = () => (typeof characterData !== 'undefined' ? characterData : null);
  const sheetId = (data) => data && (data.id || data.dicecloud_character_id);
  const isPact = (a) => a.variableName === 'pactSlot' || (a.tags || []).includes('pactSpellSlot');
  const resourceFor = (data, a) => (data.resources || []).find((r) => (a.variableName && r.variableName === a.variableName) || r.name === a.name);
  const legacyEntry = (data, action) => {
    const list = action.kind === 'spell' ? data.spells : data.actions;
    return (list || []).find((x) => x.id === action.id) || (list || []).find((x) => x.name?.toLowerCase() === action.name.toLowerCase());
  };

  // ---- current values: read from and write to characterData ----

  function hitDicePools(ir) {
    const size = (a) => parseInt(String(a.hitDiceSize || '').replace(/\D/g, ''), 10) || 0;
    return ir.attributes.filter((a) => a.type === 'hitDice' && a.active && !/wildshape/i.test(a.variableName))
      .sort((a, b) => size(b) - size(a));
  }

  function currentOf(data, ir, a) {
    const slots = data.spellSlots || {};
    if (a.type === 'spellSlot') {
      if (isPact(a)) return slots.pactMagicSlots;
      const n = a.spellSlotLevel;
      return slots[`level${n}SpellSlots`] ?? slots[`level${n}`]?.current;
    }
    if (a.type === 'hitDice' && data.hitDice) {
      // The legacy sheet keeps one total and spends the biggest dice first.
      let used = Math.max(0, (data.hitDice.max ?? 0) - (data.hitDice.current ?? 0));
      for (const pool of hitDicePools(ir)) {
        const spent = Math.min(used, pool.total);
        if (pool === a) return pool.total - spent;
        used -= spent;
      }
      return undefined;
    }
    if (a.type === 'resource') {
      const r = resourceFor(data, a);
      if (r) return r.current;
      return data.otherVariables?.[a.variableName];
    }
    return undefined;
  }

  /** The IR with this device's current values in it. */
  function withLiveValues(ir, data) {
    const live = { ...ir, attributes: ir.attributes.map((a) => ({ ...a })), actions: ir.actions.map((a) => ({ ...a })) };
    for (const a of live.attributes) {
      const current = currentOf(data, ir, a);
      if (typeof current === 'number' && Number.isFinite(current)) {
        a.value = current;
        a.damage = a.total - current;
      }
    }
    for (const action of live.actions) {
      const entry = action.uses && legacyEntry(data, action);
      const max = Number(entry?.uses?.value ?? entry?.uses) || 0;
      if (entry && max > 0) {
        const left = entry.usesLeft ?? Math.max(0, max - (entry.usesUsed || 0));
        action.uses = { ...action.uses, current: left, max };
      }
    }
    return live;
  }

  function adjust(a, delta) {
    const data = sheet();
    if (!data || !shown) return;
    const current = currentOf(data, shown.ir, a);
    const next = Math.max(0, Math.min(a.total, (typeof current === 'number' ? current : a.total - a.damage) + delta));
    if (a.type === 'spellSlot') {
      data.spellSlots = data.spellSlots || {};
      if (isPact(a)) data.spellSlots.pactMagicSlots = next;
      else {
        const n = a.spellSlotLevel;
        data.spellSlots[`level${n}SpellSlots`] = next;
        data.spellSlots[`level${n}SpellSlotsMax`] = data.spellSlots[`level${n}SpellSlotsMax`] ?? a.total;
      }
    } else if (a.type === 'hitDice' && data.hitDice) {
      data.hitDice.current = Math.max(0, Math.min(data.hitDice.max ?? 0, (data.hitDice.current ?? 0) + (next - current)));
    } else if (a.type === 'resource') {
      const r = resourceFor(data, a);
      if (r) r.current = next;
      if (data.otherVariables && a.variableName in data.otherVariables) data.otherVariables[a.variableName] = next;
    } else {
      return;
    }
    if (typeof saveCharacterData === 'function') saveCharacterData();
    if (typeof buildSheet === 'function') buildSheet(data); // keeps the hidden legacy sheet in step
  }

  // ---- doing things: the legacy sheet's own buttons ----

  function legacyCard(action) {
    const container = document.getElementById(action.kind === 'spell' ? 'spells-container' : 'actions-container');
    if (!container) return null;
    const cards = Array.from(container.querySelectorAll(action.kind === 'spell' ? '.spell-card' : '.action-card'));
    return cards.find((c) => c.dataset.id === action.id)
      || cards.find((c) => (c.dataset.name || '').toLowerCase() === action.name.toLowerCase())
      || null;
  }

  function chooseButton(action, buttons) {
    const { h } = window.CarmaCloudsCore;
    const close = () => overlay.remove();
    const overlay = h('div', { class: 'cc-modal-overlay', onClick: (e) => { if (e.target === overlay) close(); } },
      h('div', { class: 'cc-modal' },
        h('div', { class: 'cc-modal-title', text: action.name }),
        h('div', { class: 'cc-modal-choices' }, ...buttons.map((b) => h('button', {
          class: 'cc-modal-choice', text: b.textContent.trim(), onClick: () => { close(); b.click(); },
        }))),
        h('button', { class: 'cc-modal-cancel', text: 'Cancel', onClick: close })));
    document.body.appendChild(overlay);
  }

  function act(action) {
    const card = legacyCard(action);
    if (card && action.kind === 'spell') {
      const cast = card.querySelector('.cast-spell-modal-btn');
      if (cast) return cast.click();
    }
    if (card) {
      const buttons = Array.from(card.querySelectorAll('button:not(.details-btn)'));
      if (buttons.length === 1) return buttons[0].click();
      if (buttons.length > 1) return chooseButton(action, buttons);
    }
    // Not on the legacy sheet (an equipped weapon, say): roll it from the IR.
    if (action.attack) rollModifier(`${action.name} attack`, action.attack.bonus);
    for (const d of action.damage) if (typeof roll === 'function') roll(`${action.name} damage`, d.formula);
    if (!action.attack && action.damage.length === 0 && typeof showNotification === 'function') {
      showNotification(`${action.name}: nothing to roll`, 'info');
    }
  }

  function rollModifier(label, modifier) {
    const full = label.replace(/^(STR|DEX|CON|INT|WIS|CHA)\b/, (m) => ABILITY_NAMES[m]);
    if (typeof roll === 'function') roll(full, `1d20${modifier >= 0 ? '+' : ''}${modifier}`);
  }

  // ---- showing it ----

  function host() {
    let el = document.getElementById('ir-sheet-host');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ir-sheet-host';
      // After the actions section, so its damage toggles sit just above the sheet.
      const anchor = document.getElementById('actions-section') || document.querySelector('.section');
      if (anchor) anchor.parentNode.insertBefore(el, anchor.nextSibling);
      else (document.querySelector('.container') || document.body).appendChild(el);
    }
    return el;
  }

  async function irFor(id) {
    const core = window.CarmaCloudsCore;
    try {
      const response = await api.runtime.sendMessage({ action: 'getRawCharacterData', characterId: id });
      if (response?.success && response.raw) return core.normalize(response.raw);
    } catch (error) {
      console.warn('RollCloud: no DiceCloud copy on this device:', error);
    }
    // Characters only in the cloud: the IR stored there.
    const token = typeof window.getSupabaseAccessToken === 'function' ? await window.getSupabaseAccessToken() : null;
    return core.fetchCharacterIR(id, {
      url: 'https://luiesmfjdcmpywavvfqm.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U',
    }, { accessToken: token }).catch(() => null);
  }

  async function render() {
    const data = sheet();
    const id = sheetId(data);
    const core = window.CarmaCloudsCore;
    if (view !== 'ir' || !data || !id || !core?.renderCharacterSheet) return;
    const el = host();
    if (shown?.id === id) {
      core.updateLiveValues(shown.root, withLiveValues(shown.ir, data));
      shown.lists?.update();
      return;
    }
    if (rendering === id) return;
    rendering = id;
    try {
      const ir = await irFor(id);
      if (sheetId(sheet()) !== id) return; // switched character meanwhile
      if (!ir) {
        el.replaceChildren(core.h('div', { class: 'cc-empty', text: 'This character has no DiceCloud data here yet. Sync it from DiceCloud, or use the legacy sheet in Settings.' }));
        shown = null;
        return;
      }
      const root = core.renderCharacterSheet(withLiveValues(ir, sheet()), {
        // Inventory comes editable from rollcloud-lists.js instead.
        sections: { header: false, combat: false, conditions: false, inventory: false },
        onRoll: rollModifier,
        onRollFormula: (label, formula) => { if (typeof roll === 'function') roll(label, formula); },
        onAct: act,
        onAdjust: adjust,
      });
      const lists = window.RollCloudLists?.mount(root, {
        getSheet: sheet,
        save: () => { if (typeof saveCharacterData === 'function') saveCharacterData(); },
        roll: (label, formula) => { if (typeof roll === 'function') roll(label, formula); },
      });
      el.replaceChildren(root);
      shown = { id, ir, root, lists };
    } finally {
      if (rendering === id) rendering = null;
    }
  }

  let queued = false;
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }

  function apply() {
    const ir = view === 'ir';
    document.body.classList.toggle('ir-mode', ir);
    if (ir) refresh();
  }

  /** Switch views from Settings. */
  window.setSheetView = async (next) => {
    view = next === 'legacy' ? 'legacy' : 'ir';
    await api.storage.local.set({ [VIEW_KEY]: view });
    // The hidden legacy sheet hasn't shown the list edits yet.
    if (view === 'legacy' && sheet() && typeof buildSheet === 'function') buildSheet(sheet());
    apply();
  };
  window.getSheetView = () => view;

  // Follow the legacy sheet: a rebuild or a save means new values, or a new character.
  function follow(name) {
    const original = window[name];
    if (typeof original !== 'function' || original.followedByIR) return;
    const wrapped = function (...args) {
      const result = original.apply(this, args);
      refresh();
      return result;
    };
    wrapped.followedByIR = true;
    window[name] = wrapped;
  }
  follow('buildSheet');
  follow('saveCharacterData');

  api.storage.local.get(VIEW_KEY).then((stored) => {
    view = stored[VIEW_KEY] === 'legacy' ? 'legacy' : 'ir';
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
    else apply();
  });
})();
