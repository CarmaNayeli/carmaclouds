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
  let shown = null; // { id, key, ir, root, lists }
  let copy = null; // { id, raw }: the DiceCloud copy with the player's changes in
  const listState = new Map(); // character id -> which details are open
  let rendering = null;
  let behind = null; // { id, key, ir }: for the legacy sheet, which doesn't show it

  const sheet = () => (typeof characterData !== 'undefined' ? characterData : null);
  const sheetId = (data) => data && (data.id || data.dicecloud_character_id);

  // ---- current values: read from and write to characterData ----

  /** Uses as the legacy sheet keeps them. */
  const usesOf = (action) => window.CarmaCloudsCore.roll20Uses(sheet()).of(action);

  /** The IR with this device's current values in it. */
  const withLiveValues = (ir, data) => window.CarmaCloudsCore.withLiveValues(ir, data, usesOf);

  function adjust(a, delta) {
    const data = sheet();
    if (!data || !shown) return;
    window.CarmaCloudsCore.adjustPool(data, shown.ir, a.id, delta);
    if (typeof saveCharacterData === 'function') saveCharacterData();
    if (typeof buildSheet === 'function') buildSheet(data); // keeps the hidden legacy sheet in step
  }

  /** The character as DiceCloud describes it, without live values; null until it has loaded. */
  window.sheetIR = () => (shown?.id === sheetId(sheet()) ? shown.ir : behind?.id === sheetId(sheet()) ? behind.ir : null);

  /** The sheet's rests call this for what only this view has (Lay on Hands, a feat's slot). */
  window.restSheetPools = (kind) => {
    const data = sheet();
    if (data && shown?.id === sheetId(data)) window.CarmaCloudsCore.restPools(data, shown.ir, kind, usesOf);
  };

  /** After a long rest: offer to choose the prepared spells, where this view can. */
  window.offerPrepare = () => {
    const id = sheetId(sheet());
    if (!id || shown?.id !== id || copy?.id !== id) return;
    window.CarmaCloudsCore.offerPrepare(shown.ir, () => document.getElementById('ir-sheet-host'));
  };

  /** Hit dice by size for the sheet's short rest: [{ die, left, spend }]. */
  window.sheetHitDice = () => {
    const data = sheet();
    if (!data || shown?.id !== sheetId(data)) return null;
    const core = window.CarmaCloudsCore;
    return core.hitDicePools(shown.ir).map((pool) => ({
      die: pool.hitDiceSize || 'd8',
      left: core.currentOf(data, shown.ir, pool),
      spend: () => core.adjustPool(data, shown.ir, pool.id, -1),
    }));
  };

  /** An action used up items (arrows): kept as the player's change, like a count typed in. */
  window.setItemQuantity = async (id, quantity, label) => {
    const item = (sheet()?.inventory || []).find((i) => i.id === id);
    const before = item?.quantity;
    if (item) item.quantity = quantity;
    const saved = await edit({ op: 'set', id, fields: { quantity }, label });
    if (!saved && item) item.quantity = before;
    return saved;
  };

  // ---- doing things: the legacy sheet's own buttons ----

  function legacyCard(action) {
    const container = document.getElementById(action.kind === 'spell' ? 'spells-container' : 'actions-container');
    if (!container) return null;
    const cards = Array.from(container.querySelectorAll(action.kind === 'spell' ? '.spell-card' : '.action-card'));
    return cards.find((c) => c.dataset.id === action.id)
      || cards.find((c) => {
        if ((c.dataset.name || '').toLowerCase() !== action.name.toLowerCase()) return false;
        // The same name with other damage is something else.
        const entry = [...(sheet().spells || []), ...(sheet().actions || [])].find((x) => x.id === c.dataset.id);
        return !entry || (entry.damage || '') === (action.damage[0]?.formula || '');
      })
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
    // Not on the legacy sheet (an equipped weapon, say): roll it from the IR,
    // using up its ammunition the way the legacy sheet's buttons do.
    const ammo = (action.itemsConsumed || []).map((c) => ({ itemId: c.itemId, quantity: c.amount }));
    if (ammo.length && typeof window.decrementActionResources === 'function'
      && !window.decrementActionResources({ id: action.id, name: action.name, resources: { itemsConsumed: ammo } })) return;
    if (action.attack) rollModifier(`${action.name} attack`, action.attack.bonus, action.attack.advantage || action.attack.fail ? { advantage: action.attack.advantage || 0, fail: !!action.attack.fail } : null, { onHit: action.damage.map((d) => (d.type ? `${d.formula} ${d.type}` : d.formula)).join(' + ') });
    for (const d of action.damage) if (typeof roll === 'function') roll(`${action.name} damage`, d.formula, null, null, { damageType: d.type });
    if (!action.attack && action.damage.length === 0 && typeof showNotification === 'function') {
      showNotification(`${action.name}: nothing to roll`, 'info');
    }
  }

  // `mode`: advantage, disadvantage or failing that the character's effects give this roll.
  // `card`: more for the Roll20 chat card (an attack's damage).
  function rollModifier(label, modifier, mode, card) {
    const full = label.replace(/^(STR|DEX|CON|INT|WIS|CHA)\b/, (m) => ABILITY_NAMES[m]);
    if (typeof roll === 'function') roll(full, `1d20${modifier >= 0 ? '+' : ''}${modifier}`, null, mode || null, card || null);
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
      if (response?.success && response.raw) {
        copy = { id, raw: response.raw };
        return core.normalize(response.raw);
      }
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

  // ---- editing what came from DiceCloud ----

  /** What the rendered sections depend on: every change but item counts and attunement. */
  function viewKey(data) {
    const { props = {}, added = [] } = data.edits || {};
    const minor = (e) => !e.removed && Object.keys(e.set || {}).every((f) => f === 'quantity' || f === 'attuned');
    return JSON.stringify([Object.entries(props).filter(([, e]) => !minor(e)).map(([id, e]) => [id, e.set, e.removed]), added]);
  }

  let waiting = 0;
  let line = Promise.resolve();

  /** Ask the background for one change (common/sheet-ops.js). Resolves to whether it worked. */
  function edit(request) {
    const id = sheetId(sheet());
    waiting += 1;
    const turn = line.then(async () => {
      const now = sheet();
      if (sheetId(now) !== id) return false;
      const sent = JSON.parse(JSON.stringify(now));
      const response = await api.runtime.sendMessage({ action: 'editSheet', characterId: id, edit: request, sheet: sent });
      if (!response?.success) throw new Error(response?.error || 'no answer from the extension');
      receive(id, sent, response);
      return true;
    }).catch((error) => {
      console.warn('RollCloud: edit failed:', error);
      if (typeof showNotification === 'function') showNotification(`Could not save that change: ${error.message}`, 'error');
      return false;
    }).finally(() => { waiting -= 1; });
    line = turn;
    return turn;
  }

  function receive(id, sent, { data, raw }) {
    const now = sheet();
    if (sheetId(now) !== id) return; // switched character; it's saved
    copy = { id, raw, fresh: true };
    if (waiting > 1) {
      // More clicks to come: keep what's on screen, and build on this change.
      for (const name of ['edits', 'chosen', 'switchSync']) {
        if (data[name] === undefined) delete now[name];
        else now[name] = data[name];
      }
      return;
    }
    // Don't lose a note being typed when its box is redrawn.
    const typing = document.activeElement;
    if (typing?.matches?.('.cc-notes, .cc-note-title')) typing.dispatchEvent(new Event('change'));
    // HP and the like may have changed while we waited.
    const text = JSON.stringify;
    for (const name of Object.keys(now)) {
      if (['inventory', 'edits', 'editsBuilt'].includes(name)) continue;
      if (text(now[name]) !== text(sent[name]) || text(now[name]) === text(data[name])) data[name] = now[name];
    }
    if (typeof buildSheet === 'function') buildSheet(data);
    if (typeof saveCharacterData === 'function') saveCharacterData();
  }

  // ---- switches and prepared spells, the same here and on the other sheets ----

  const SYNC_MS = 8000;
  let checked = { id: null, at: 0 };

  /** Take what was chosen later on the Owlbear or Foundry sheet, if the character's setting says so. */
  async function checkOthers() {
    const now = sheet();
    const id = sheetId(now);
    const core = window.CarmaCloudsCore;
    // Only where the changes can be worked out, and not under the player's hands.
    if (!id || copy?.id !== id || waiting || document.hidden) return;
    checked = { id, at: Date.now() };
    const theirs = await api.runtime.sendMessage({ action: 'readOtherChoices', characterId: id }).catch(() => null);
    const mine = sheet();
    if (!theirs?.success || sheetId(mine) !== id || waiting) return;
    if (theirs.sharedAt > (mine.takenSyncAt || 0)) {
      await takeShared(id);
      return;
    }
    const { sync, choices, from } = core.fromOthers(mine.chosen, mine.switchSync, theirs.others);
    if (!choices.length && JSON.stringify(sync) === JSON.stringify(mine.switchSync || null)) return;
    const names = new Map(copy.raw.properties.map((p) => [p._id, p.name]));
    if (!await edit({ op: 'adopt', choices, sync })) return;
    const said = core.describeChosen(choices, (other) => names.get(other));
    if (said && typeof showNotification === 'function') showNotification(`From ${from}: ${said}`, 'info');
  }

  setInterval(checkOthers, SYNC_MS);
  const cameBack = () => { if (Date.now() - checked.at > SYNC_MS) checkOthers(); };
  window.addEventListener('focus', cameBack);
  document.addEventListener('visibilitychange', cameBack);

  // ---- Sync: HP, slots, resources and the rest, the same on every sheet (common/sheet-sync.js) ----

  const say = (text, kind) => { if (typeof showNotification === 'function') showNotification(text, kind, 7000); };
  const ask = async (message) => {
    const response = await api.runtime.sendMessage(message);
    if (!response?.success) throw new Error(response?.error || 'no answer from the extension');
    return response;
  };

  /** What this sheet has, for the others. */
  function playNow() {
    const core = window.CarmaCloudsCore;
    const data = sheet();
    const names = new Map(copy.raw.properties.map((p) => [p._id, p.name]));
    return core.playOf(data, core.normalize(copy.raw), core.roll20Uses(data), {
      // Kept only where they aren't as DiceCloud has them.
      choices: core.choicesInEdits({ props: data.edits?.props }).map((c) => [...c, names.get(c[1]) || '']), synced: data.takenSyncAt,
    });
  }

  /** Put what another sheet has on this one (null: nothing), and note which sync that was. */
  async function takePlay(id, play, at) {
    const core = window.CarmaCloudsCore;
    const changes = play ? core.choicesToTake(playNow(), play) : [];
    if (changes.length) {
      const now = Date.now();
      const saved = await edit({ op: 'adopt', choices: changes.map((c) => [...c, now]), sync: null });
      if (!saved) throw new Error('the switches could not be changed');
    }
    const data = sheet();
    if (sheetId(data) !== id) throw new Error('another character was opened meanwhile');
    if (play) core.writePlay(data, core.normalize(copy.raw), core.roll20Uses(data), play);
    if (at) data.takenSyncAt = at;
    if (typeof saveCharacterData === 'function') saveCharacterData();
    if (typeof buildSheet === 'function') buildSheet(data);
  }

  /** Sync was pressed on another sheet: take what it sent. */
  async function takeShared(id) {
    try {
      const { state } = await ask({ action: 'readLiveState', characterId: id });
      const shared = window.CarmaCloudsCore.waitingSync(state, sheet()?.takenSyncAt);
      if (!shared || sheetId(sheet()) !== id || waiting) return;
      await takePlay(id, shared.from === 'rollcloud' ? null : shared.play, shared.at);
      say(`Synced with ${window.CarmaCloudsCore.SHEETS[shared.from] || 'your other sheets'}.`, 'info');
    } catch (error) {
      console.warn('RollCloud: could not take what another sheet sent:', error);
    }
  }

  /** The Sync button. */
  window.syncSheets = async () => {
    const data = sheet();
    const id = sheetId(data);
    if (!id) return;
    if (copy?.id !== id) {
      say('Sync this character from DiceCloud on this device first.', 'error');
      return;
    }
    await line; // edits still on their way
    const core = window.CarmaCloudsCore;
    await core.syncSheets({
      app: 'rollcloud', name: data.name || 'This character', h: core.h, notify: say, playNow,
      read: async () => (await ask({ action: 'readLiveState', characterId: id })).state,
      share: (shared) => ask({ action: 'shareWithSheets', characterId: id, shared }),
      take: (play, at) => takePlay(id, play, at),
    });
  };
  document.getElementById('sync-sheets-btn')?.addEventListener('click', () => window.syncSheets());

  /** This character's setting: { name, on }, or null where switches can't be changed. */
  window.getSwitchSync = () => {
    const now = sheet();
    return now && copy?.id === sheetId(now) ? { name: now.name || 'this character', on: !!now.switchSync?.[0] } : null;
  };
  window.setSwitchSync = async (on) => {
    const saved = await edit({ op: 'adopt', choices: [], sync: window.CarmaCloudsCore.setSync(sheet()?.switchSync, on) });
    if (saved && on) checkOthers();
    return saved;
  };

  /** Say so, once, when DiceCloud has overruled changes made here. */
  function tellOverwritten() {
    const data = sheet();
    const names = data?.overwrittenNotice;
    if (!names?.length || typeof showNotification !== 'function') return;
    delete data.overwrittenNotice;
    const list = names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
    showNotification(`DiceCloud has changed ${list}. Your edits there were replaced.`, 'warning', 9000);
    if (typeof saveCharacterData === 'function') saveCharacterData();
  }

  async function render() {
    const data = sheet();
    const id = sheetId(data);
    const core = window.CarmaCloudsCore;
    if (!data || !id || !core?.renderCharacterSheet) return;
    if (view !== 'ir') {
      const key = viewKey(data);
      if (behind?.id === id && behind.key === key) return;
      behind = { id, key, ir: behind?.id === id ? behind.ir : null };
      const ir = await irFor(id);
      if (behind.id === id && behind.key === key) behind.ir = ir;
      return;
    }
    const el = host();
    const key = viewKey(data);
    if (shown?.id === id && shown.key === key) {
      core.updateLiveValues(shown.root, withLiveValues(shown.ir, data));
      shown.lists?.update();
      return;
    }
    if (rendering === id) return;
    rendering = id;
    try {
      const ir = copy?.id === id && copy.fresh ? core.normalize(copy.raw) : await irFor(id);
      if (copy) copy.fresh = false;
      if (sheetId(sheet()) !== id) return; // switched character meanwhile
      if (!ir) {
        el.replaceChildren(core.h('div', { class: 'cc-empty', text: 'This character has no DiceCloud data here yet. Sync it from DiceCloud, or use the legacy sheet in Settings.' }));
        shown = null;
        return;
      }
      const root = core.renderCharacterSheet(withLiveValues(ir, sheet()), {
        // Inventory and proficiencies come editable from rollcloud-lists.js instead.
        sections: { header: false, combat: false, conditions: false, inventory: false, proficiencies: copy?.id !== id },
        ...(copy?.id === id ? {
          onEdit: (kind, entryId) => shown?.lists?.openEditor(kind, entryId),
          onAdd: (kind) => shown?.lists?.openEditor(kind, null),
          onSwitch: (toggle, on) => edit({ op: 'switch', id: toggle.id, on, label: toggle.name }).then((saved) => { if (!saved) redraw(); }),
          onPrepare: (spells, on) => edit({ op: 'prepare', ids: spells.map((s) => s.id), on }).then((saved) => { if (!saved) redraw(); }),
        } : {}),
        onRoll: rollModifier,
        onRollFormula: (label, formula, card) => { if (typeof roll === 'function') roll(label, formula, null, null, card || null); },
        onAct: act,
        onAdjust: adjust,
      });
      if (!listState.has(id)) listState.set(id, {});
      const lists = window.RollCloudLists?.mount(root, {
        state: listState.get(id),
        edit,
        getRaw: () => (copy?.id === id ? copy.raw : null),
        getSheet: sheet,
        save: () => { if (typeof saveCharacterData === 'function') saveCharacterData(); },
        roll: (label, formula) => { if (typeof roll === 'function') roll(label, formula); },
      });
      const scroll = window.scrollY;
      el.replaceChildren(root);
      if (shown?.id === id) window.scrollTo(0, scroll);
      shown = { id, key, ir, root, lists };
      if (checked.id !== id) checkOthers();
    } finally {
      if (rendering === id) rendering = null;
      if (shown?.id === id && sheetId(sheet()) === id && viewKey(sheet()) !== shown.key) refresh();
    }
  }

  /** Draw the sheet again as it is saved (a change that didn't go through). */
  function redraw() {
    if (shown) shown.key = null;
    refresh();
  }

  let queued = false;
  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; tellOverwritten(); render(); });
  }

  function apply() {
    const ir = view === 'ir';
    document.body.classList.toggle('ir-mode', ir);
    refresh();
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

  /** This character's setting: send the sheet's changes to Owlbear Rodeo and Foundry. */
  window.getShareChanges = () => {
    const now = sheet();
    return now ? { name: now.name || 'this character', share: now.shareChanges !== false } : null;
  };
  window.setShareChanges = async (share) => {
    const now = sheet();
    const id = sheetId(now);
    if (!id) return false;
    const response = await api.runtime.sendMessage({ action: 'setShareChanges', characterId: id, share });
    if (!response?.success) {
      if (typeof showNotification === 'function') showNotification(`Could not save that setting: ${response?.error || 'no answer'}`, 'error');
      return false;
    }
    if (sheetId(sheet()) === id) {
      if (response.share) delete now.shareChanges;
      else now.shareChanges = false;
    }
    return true;
  };

  /** This character's house rules: { name, rules } with every rule's value, or null. */
  window.getHouseRules = () => {
    const now = sheet();
    const rules = window.HouseRules;
    if (!now || !rules) return null;
    return { name: now.name || 'this character', rules: Object.fromEntries(rules.RULES.map((r) => [r.key, rules.get(now, r.key)])) };
  };
  window.setHouseRules = async (values) => {
    const now = sheet();
    const id = sheetId(now);
    if (!id || !window.HouseRules) return false;
    const response = await api.runtime.sendMessage({ action: 'setHouseRules', characterId: id, rules: window.HouseRules.changed(values) });
    if (!response?.success) {
      if (typeof showNotification === 'function') showNotification(`Could not save that setting: ${response?.error || 'no answer'}`, 'error');
      return false;
    }
    if (sheetId(sheet()) === id) {
      if (Object.keys(response.rules || {}).length) now.houseRules = response.rules;
      else delete now.houseRules;
    }
    return true;
  };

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
