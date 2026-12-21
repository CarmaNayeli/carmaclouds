/**
 * Keeps what happens to a character during play (HP, spell slots, resources, hit
 * dice, limited uses) when you switch characters or close the OwlCloud window.
 *
 * Only those values are saved, per account and character, next to a fingerprint
 * of the DiceCloud values they started from. If DiceCloud's values change (the
 * player levelled up or edited the sheet, then synced), the saved ones no longer
 * apply and DiceCloud wins.
 *
 * The same record ({ base, state, savedAt }) is also kept with the character in
 * the cloud, so another device picks up where this one left off. Whichever
 * matching record was saved last wins.
 *
 * Plain script: the popover loads it before popover.js as window.OwlLiveState.
 */
(function (root) {
  'use strict';

  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const SLOT_KEYS = [...LEVELS.map((n) => `level${n}SpellSlots`), 'pactMagicSlots'];
  const keyFor = (userId, characterId) => `owlcloud_state_${userId}_${characterId}`;
  const idOf = (character) => character && (character.dicecloud_character_id || character.id);

  /** Give limited uses one shape: { value: left, max }. */
  function normalizeUses(character) {
    for (const item of [...(character.actions || []), ...(character.features || [])]) {
      if (!item || item.uses == null || item.uses === 0) continue;
      const uses = typeof item.uses === 'object' ? item.uses : { value: item.uses };
      const max = Number(uses.max ?? uses.value);
      if (!Number.isFinite(max) || max <= 0) continue;
      const left = uses.current ?? (uses.max !== undefined ? uses.value : max - (Number(item.usesUsed) || 0));
      item.uses = { ...uses, value: Math.max(0, Math.min(max, Number(left) || 0)), max };
    }
    return character;
  }

  /** Syncs save slots as level1: { current, max }; give them the names used here. */
  function normalizeSlots(character) {
    const slots = character.spellSlots;
    for (const n of slots ? LEVELS : []) {
      const nested = slots[`level${n}`];
      if (!nested || typeof nested !== 'object' || slots[`level${n}SpellSlotsMax`] !== undefined) continue;
      const max = Math.max(0, Number(nested.max) || 0);
      slots[`level${n}SpellSlotsMax`] = max;
      slots[`level${n}SpellSlots`] = Math.max(0, Math.min(max, Number(nested.current ?? max) || 0));
    }
    return character;
  }

  /** The values that change during play. Names repeat rarely; the first one wins. */
  function capture(character) {
    const slots = {};
    for (const key of SLOT_KEYS) {
      if (character.spellSlots?.[key] !== undefined) slots[key] = character.spellSlots[key];
    }
    const byName = (items, read) => {
      const out = [];
      for (const item of items || []) {
        const value = read(item);
        if (value !== undefined && !out.some(([name]) => name === item.name)) out.push([item.name, value]);
      }
      return out;
    };
    return {
      hp: character.hitPoints?.current,
      tempHP: character.temporaryHP || 0,
      hitDice: character.hitDice?.current,
      slots,
      resources: byName(character.resources, (r) => r.current),
      actions: byName(character.actions, (a) => a.uses?.value),
      features: byName(character.features, (f) => f.uses?.value),
    };
  }

  function fingerprint(character) {
    const maxSlots = SLOT_KEYS.map((key) => character.spellSlots?.[`${key}Max`] || 0);
    return JSON.stringify([
      character.level, character.hitPoints?.max, character.hitDice?.max, maxSlots,
      (character.resources || []).map((r) => r.max), capture(character),
    ]);
  }

  /**
   * The player's own switches and prepared spells here: [['switch' | 'prepare', id, on]].
   * Not part of the character's data, so never cached or sent with it.
   */
  function setChoices(character, choices) {
    Object.defineProperty(character, 'sheetChoices', { value: choices.filter((c) => Array.isArray(c) && c.length === 3), enumerable: false, configurable: true, writable: true });
  }

  /**
   * What the player last chose on this sheet and when, and whether the Roll20
   * sheet keeps the same (common/choice-sync.js). Not part of the character's data.
   */
  function setSync(character, { chosen = character.sheetChosen, sync = character.sheetSync, synced = character.sheetSynced, savedAt = character.liveSavedAt }) {
    // sheetSynced: the last press of Sync this sheet took (common/sheet-sync.js)
    for (const [name, value] of [['sheetChosen', chosen || []], ['sheetSync', sync || null], ['sheetSynced', synced || 0], ['liveSavedAt', savedAt || 0]]) {
      Object.defineProperty(character, name, { value, enumerable: false, configurable: true, writable: true });
    }
  }

  /**
   * What DiceCloud itself says about the values used in play. The Roll20 sheet's
   * changes (a switch that raises maximum HP) reach this sheet as new maximums;
   * while this stays the same, what was saved still counts.
   */
  function diceCloudKey(raw, level) {
    if (!Array.isArray(raw?.properties)) return null;
    const text = JSON.stringify(raw.properties.filter((p) => !p.removed).map((p) => {
      if (p.type === 'class' || p.type === 'classLevel') return [p._id, p.level];
      if (p.type === 'attribute' && ['healthBar', 'hitDice', 'spellSlot', 'resource'].includes(p.attributeType)) return [p._id, p.total, p.value, p.damage];
      return p.uses ? [p._id, p.uses.value ?? p.uses, p.usesUsed] : null;
    }).filter(Boolean));
    let hash = 5381;
    for (let i = 0; i < text.length; i += 1) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
    return `${level}.${text.length}.${hash.toString(36)}`;
  }

  const clamp = (value, max) => Math.max(0, Number.isFinite(max) ? Math.min(max, value) : value);

  function apply(character, state) {
    if (character.hitPoints && Number.isFinite(state.hp)) {
      character.hitPoints.current = clamp(state.hp, character.hitPoints.max);
    }
    if (Number.isFinite(state.tempHP)) character.temporaryHP = state.tempHP;
    if (state.deathSaves) character.deathSaves = { ...state.deathSaves };
    if (/^d(6|8|10|12)$/.test(state.inspiration || '')) character.inspirationDie = state.inspiration;
    if (state.pools) character.sheetPools = { ...state.pools };
    if (Array.isArray(state.choices)) setChoices(character, state.choices);
    if (Array.isArray(state.chosen)) setSync(character, { chosen: state.chosen });
    if (character.hitDice && Number.isFinite(state.hitDice)) {
      character.hitDice.current = clamp(state.hitDice, character.hitDice.max);
    }
    for (const key of SLOT_KEYS) {
      if (Number.isFinite(state.slots?.[key]) && character.spellSlots) {
        // Font of Magic makes slots above the maximum, but never this many.
        const max = character.spellSlots[`${key}Max`];
        character.spellSlots[key] = clamp(state.slots[key], state.slots[key] > max + 10 ? max : undefined);
      }
    }
    const restore = (items, saved, write) => {
      for (const [name, value] of saved || []) {
        const item = (items || []).find((i) => i.name === name);
        if (item && Number.isFinite(value)) write(item, value);
      }
    };
    restore(character.resources, state.resources, (r, v) => { r.current = clamp(v, r.max); });
    for (const list of ['actions', 'features']) {
      restore(character[list], state[list], (i, v) => { if (i.uses) i.uses.value = clamp(v, i.uses.max); });
    }
  }

  const savedAt = (record) => Number(record?.savedAt) || 0;

  /**
   * Put the saved values onto a character that just came from the cloud or cache.
   * Returns the character. `fresh` starts over from DiceCloud's values. `cloud` is
   * the record another device saved; it is used when it is newer than ours.
   */
  function restore(storage, userId, character, { fresh = false, cloud = null } = {}) {
    const id = idOf(character);
    if (!id || !userId) return character;
    normalizeUses(character);
    // Saved before 2.8.21, which didn't see the slots: the rest of it still counts.
    const earlierBase = fingerprint(character);
    normalizeSlots(character);
    // Not part of the character's data: never sent or cached with it.
    Object.defineProperty(character, 'liveStateBase', {
      value: fingerprint(character), enumerable: false, configurable: true,
    });
    const dc = diceCloudKey(character.sheetSource?.raw, character.level);
    Object.defineProperty(character, 'liveStateKey', { value: dc, enumerable: false, configurable: true });
    const key = keyFor(userId, id);
    const fits = (record) => !!record && (record.base === character.liveStateBase || record.base === earlierBase || (!!dc && record.dc === dc));
    try {
      let saved = JSON.parse(storage.getItem(key) || 'null');
      // A setting, so it stays whatever happens to the rest.
      const settings = [saved?.state?.sync, cloud?.state?.sync].filter(Array.isArray).sort((a, b) => b[1] - a[1]);
      const synced = Math.max(...[saved, cloud].map((r) => Number(r?.state?.synced) || 0));
      setSync(character, { chosen: [], sync: settings[0], synced, savedAt: 0 });
      if (fresh) {
        storage.removeItem(key);
        return character;
      }
      if (saved && !fits(saved)) {
        storage.removeItem(key);
        saved = null;
      }
      if (fits(cloud) && cloud.state && savedAt(cloud) > savedAt(saved)) {
        saved = cloud;
        storage.setItem(key, JSON.stringify(cloud));
      }
      if (saved) {
        apply(character, saved.state);
        setSync(character, { savedAt: savedAt(saved) });
      }
    } catch (error) {
      console.warn('Could not restore this character\'s HP and resources:', error);
    }
    return character;
  }

  /**
   * Save after every change. Ignores characters that are still loading.
   * Returns the saved record (to send to the cloud), or null.
   */
  function save(storage, userId, character, now = Date.now()) {
    const id = idOf(character);
    if (!id || !userId || !character.liveStateBase) return null;
    const state = capture(character);
    // Not in capture(): that is also the fingerprint, which must stay the same.
    if (character.deathSaves) state.deathSaves = character.deathSaves;
    if (character.inspirationDie) state.inspiration = character.inspirationDie;
    if (character.sheetPools) state.pools = character.sheetPools;
    if (character.sheetChoices?.length) state.choices = character.sheetChoices;
    if (character.sheetChosen?.length) state.chosen = character.sheetChosen;
    if (character.sheetSync) state.sync = character.sheetSync;
    if (character.sheetSynced) state.synced = character.sheetSynced;
    const record = { base: character.liveStateBase, state, savedAt: now };
    if (character.liveStateKey) record.dc = character.liveStateKey;
    setSync(character, { savedAt: now });
    try {
      storage.setItem(keyFor(userId, id), JSON.stringify(record));
    } catch (error) {
      console.warn('Could not save this character\'s HP and resources:', error);
    }
    return record;
  }

  function forget(storage, userId, character) {
    const id = idOf(character);
    if (id && userId) storage.removeItem(keyFor(userId, id));
  }

  const SHORT = /^short[ _]?rest$|^shortOrLongRest$/i;
  const LONG = /^long[ _]?rest$|^(dawn|dusk|midnight|sunrise|sunset)/i;
  // For sheets that don't say when a resource comes back (2014 rules).
  const SHORT_BY_NAME = /\bki\b|channel divinity|action surge|second wind|superiority|wild shape|\bfocus point/i;

  const LONG_BY_NAME = /sorcery|\brages?\b|bardic inspiration|lay on hands|\bluck(y)?\b|arcane recovery|hit dice/i;

  /** The same rule as comesBack in @carmaclouds/core. `reset` is missing in older syncs: then a long rest refills. */
  function comesBack(kind, item) {
    const name = item.name || '';
    if (item.reset) return SHORT.test(item.reset) || (kind === 'long' && LONG.test(item.reset));
    return SHORT_BY_NAME.test(name) || (kind === 'long' && (item.reset === undefined || LONG_BY_NAME.test(name)));
  }

  /**
   * Damage (negative) or healing (positive). Temporary HP takes damage first, and
   * healing from 0 ends death saves. Returns what temporary HP took.
   */
  function changeHP(character, amount) {
    if (!character.hitPoints) character.hitPoints = { current: 0, max: 0 };
    const hp = character.hitPoints;
    const absorbed = amount < 0 ? Math.min(character.temporaryHP || 0, -amount) : 0;
    if (absorbed) character.temporaryHP -= absorbed;
    hp.current = clamp((hp.current || 0) + amount + absorbed, hp.max || 0);
    if (hp.current > 0) delete character.deathSaves;
    return absorbed;
  }

  /** Count a death save by its d20. Returns what happened, for the chat. */
  function deathSave(character, d20) {
    if (d20 === 20) {
      changeHP(character, 1);
      return 'Natural 20: regains 1 HP!';
    }
    const saves = { successes: 0, failures: 0, ...character.deathSaves };
    character.deathSaves = saves;
    const kind = d20 >= 10 ? 'successes' : 'failures';
    saves[kind] = Math.min(3, saves[kind] + (d20 === 1 ? 2 : 1));
    if (saves.successes >= 3) return 'Third success: stable';
    if (saves.failures >= 3) return 'Third failure: dead';
    const what = d20 === 1 ? 'Natural 1: two failures' : d20 >= 10 ? 'Success' : 'Failure';
    return `${what} (successes ${saves.successes}/3, failures ${saves.failures}/3)`;
  }

  /**
   * The slots that can pay for a spell, best first: one of its own level, then
   * Pact Magic, then higher levels. Empty when there are none left.
   */
  function slotsFor(character, level) {
    const slots = character.spellSlots || {};
    const own = LEVELS.filter((n) => n >= level && slots[`level${n}SpellSlots`] > 0)
      .map((n) => ({ key: `level${n}SpellSlots`, level: n, left: slots[`level${n}SpellSlots`] }));
    const pactLevel = Number(slots.pactMagicSlotLevel) || 1;
    if (slots.pactMagicSlots > 0 && pactLevel >= level) {
      own.splice(own[0]?.level === level ? 1 : 0, 0, { key: 'pactMagicSlots', level: pactLevel, left: slots.pactMagicSlots, pact: true });
    }
    return own;
  }

  /** The slot that pays for a spell unless the player picks another, or null. */
  const slotFor = (character, level) => slotsFor(character, level)[0] || null;

  /** Refill what a rest refills. Returns the names of what came back. */
  function rest(character, kind) {
    const long = kind === 'long';
    const refilled = [];
    const slots = character.spellSlots || {};
    for (const key of long ? SLOT_KEYS : ['pactMagicSlots']) {
      const max = slots[`${key}Max`];
      if (long && slots[key] > max) slots[key] = max; // slots made with Font of Magic end
      if (max > 0 && (slots[key] || 0) < max) {
        slots[key] = max;
        if (key === 'pactMagicSlots') refilled.push('Pact Magic');
      }
    }
    for (const resource of character.resources || []) {
      if (comesBack(kind, resource) && (resource.current || 0) < resource.max) {
        resource.current = resource.max;
        refilled.push(resource.name);
      }
    }
    for (const item of [...(character.actions || []), ...(character.features || [])]) {
      if (!item.uses || !(item.uses.value < item.uses.max)) continue;
      if (comesBack(kind, item)) {
        item.uses.value = item.uses.max;
        refilled.push(item.name);
      }
    }
    character.temporaryHP = long ? 0 : character.temporaryHP || 0;
    if (character.hitPoints?.current > 0) delete character.deathSaves;
    delete character.inspirationDie; // it lasts 10 minutes (an hour in the 2024 rules), less than any rest
    return [...new Set(refilled)];
  }

  root.OwlLiveState = { setChoices, setSync, restore, save, forget, rest, normalizeUses, changeHP, deathSave, slotFor, slotsFor };
})(typeof window !== 'undefined' ? window : globalThis);
