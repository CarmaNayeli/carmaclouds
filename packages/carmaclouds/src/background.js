/**
 * CarmaClouds Unified Background Service Worker
 * Handles cross-platform character sync and messaging
 */

import { debugLog } from './common/log.js';
import { parseForFoundCloud, parseForOwlCloud, parseForRollCloud } from './content/dicecloud-extraction.js';
import {
  createQueue, findCharacter, mergeCloudRows, normalizeEntry, pickActive, staleCloudIds, storeCharacter,
} from './common/character-store.js';
import { mergePlay, playRecord, stampPlay } from './common/play-state.js';
import { buildSheet, needsBuild, patchedRaw } from './common/sheet-build.js';
import { editsOf } from './common/sheet-lists.js';
import { editsKey } from './common/sheet-edits.js';
import { choicesIn, keepChosen, noteEdit, seedChosen } from './common/choice-sync.js';
import { choicesOf, playOf, roll20Uses } from './common/sheet-sync.js';
import { applyOp } from './common/sheet-ops.js';
import { normalize, upsertCharacterIR, upsertCharacterIRFromDndBeyond } from '@carmaclouds/core/ir';
import { createClient } from '@supabase/supabase-js';

// Detect browser API (Firefox uses 'browser', Chrome uses 'chrome')
const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

debugLog('CarmaClouds background service worker initialized');

// Supabase configuration for direct API calls
const SUPABASE_URL = 'https://luiesmfjdcmpywavvfqm.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U';

// GDPR migration: Phase 2 (service-worker side).
// The service worker has no DOM/localStorage, so it gets its own supabase-js
// client backed by chrome.storage.local. It shares the same storageKey as the
// popup client, so a session established in either context is visible to both.
// Used only to obtain the end-user JWT; all data calls remain raw fetch.
const SB_AUTH_STORAGE_KEY = 'cc-sb-auth';
const chromeStorageAuthAdapter = {
  getItem: (key) => browserAPI.storage.local.get(key).then((r) => r?.[key] ?? null),
  setItem: (key, value) => browserAPI.storage.local.set({ [key]: value }),
  removeItem: (key) => browserAPI.storage.local.remove(key),
};
const sbAuthClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: chromeStorageAuthAdapter,
    storageKey: SB_AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

/**
 * Return the current end-user Supabase session as { token, userId }, signing in
 * anonymously if none exists. Fails safe: on any error (e.g. anonymous sign-ins
 * not yet enabled) returns { token: null, userId: null } so callers fall back to
 * the anon key and the legacy path keeps working. See gdpr-auth-migration.
 */
async function getSupabaseAuth() {
  try {
    let { data: { session } } = await sbAuthClient.auth.getSession();
    if (!session?.access_token && typeof sbAuthClient.auth.signInAnonymously === 'function') {
      const { data, error } = await sbAuthClient.auth.signInAnonymously();
      if (error) {
        console.warn('getSupabaseAuth: anonymous sign-in unavailable:', error.message);
        return { token: null, userId: null };
      }
      session = data?.session || null;
    }
    // MV3 service workers get killed, so autoRefreshToken's timer often never
    // fires; getSession() then returns an EXPIRED token. Handing that to callers
    // makes PostgREST downgrade the request to the `anon` role, so owner-only RLS
    // rejects the write ("new row violates row-level security policy"). Proactively
    // refresh when the token is expired or within 60s of it.
    const expSec = session?.expires_at || 0;
    const staleSoon = expSec > 0 && (expSec - Math.floor(Date.now() / 1000)) < 60;
    if (session && staleSoon && typeof sbAuthClient.auth.refreshSession === 'function') {
      const { data, error } = await sbAuthClient.auth.refreshSession();
      if (error) {
        console.warn('getSupabaseAuth: token refresh failed:', error.message);
      } else if (data?.session) {
        session = data.session;
      }
    }
    return { token: session?.access_token || null, userId: session?.user?.id || null };
  } catch (err) {
    console.warn('getSupabaseAuth failed (using anon fallback):', err);
    return { token: null, userId: null };
  }
}

// Every change to the stored characters goes through here, one at a time.
// `change` gets the current list and returns the new one (or nothing to leave it).
const REMOVED_IDS_KEY = 'carmaclouds_removed_ids';
const inTurn = createQueue();
function updateCharacters(change) {
  return inTurn(async () => {
    const stored = await browserAPI.storage.local.get('carmaclouds_characters');
    const before = stored.carmaclouds_characters || [];
    const normalized = before.map(normalizeEntry);
    const after = (await change(normalized)) || normalized;
    if (after !== normalized || normalized.some((c, i) => c !== before[i])) {
      await browserAPI.storage.local.set({ carmaclouds_characters: after });
    }
    return after;
  });
}

// Characters taken off this device. Without this the next cloud read would
// bring them straight back. Syncing or pushing one clears its mark.
async function getRemovedIds() {
  return (await browserAPI.storage.local.get(REMOVED_IDS_KEY))[REMOVED_IDS_KEY] || [];
}
async function setRemoved(id, removed) {
  const ids = (await getRemovedIds()).filter((other) => other !== id);
  if (removed) ids.push(id);
  await browserAPI.storage.local.set({ [REMOVED_IDS_KEY]: ids });
}

/**
 * Bring this account's cloud characters onto this device. Reads only ids and
 * dates first, then the full data of the ones that are new or newer.
 */
async function pullCloudCharacters() {
  const { token, userId } = await getSupabaseAuth();
  if (!token || !userId) return { success: false, signedOut: true, error: 'Not signed in' };

  const read = async (query) => {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${userId}&${query}`, {
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`Cloud characters could not be read (HTTP ${response.status})`);
    return response.json();
  };

  const index = await read('select=dicecloud_character_id,updated_at');
  const stored = (await browserAPI.storage.local.get('carmaclouds_characters')).carmaclouds_characters || [];
  const wanted = staleCloudIds(stored, index, await getRemovedIds());
  if (wanted.length > 0) {
    const ids = wanted.map((id) => `"${id}"`).join(',');
    const rows = await read('select=dicecloud_character_id,character_name,level,class,race,updated_at,raw_dicecloud_data'
      + `&dicecloud_character_id=in.(${encodeURIComponent(ids)})`);
    await updateCharacters((characters) => mergeCloudRows(characters, rows));
  }
  return { success: true, found: index.length, updated: wanted.length };
}

// HP, slots and resources go to the cloud a moment after the last change, so a
// burst of clicks is one request.
const PLAY_DELAY_MS = 2000;
const pendingPlay = new Map(); // character id -> record
let playTimer = null;

function queuePlay(characterId, record) {
  pendingPlay.set(characterId, record);
  clearTimeout(playTimer);
  playTimer = setTimeout(sendPlay, PLAY_DELAY_MS);
}

async function sendPlay() {
  const pending = [...pendingPlay];
  pendingPlay.clear();
  const { token } = await getSupabaseAuth();
  if (!token) return;
  const characters = await updateCharacters(() => undefined);
  await Promise.all(pending.map(async ([characterId, record]) => {
    try {
      const response = await saveLiveState(token, characterId, 'rollcloud', withPlay(record, findCharacter(characters, characterId)));
      if (!response.ok) console.warn('Could not save HP and resources to the cloud:', response.status);
    } catch (error) {
      console.warn('Could not save HP and resources to the cloud:', error);
    }
  }));
}

const saveLiveState = (token, characterId, app, record) => fetch(`${SUPABASE_URL}/rest/v1/rpc/save_live_state`, {
  method: 'POST',
  headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_dicecloud_character_id: characterId, p_app: app, p_state: record }),
});

/** The record with what the sheet has in the shape the other sheets read (common/sheet-sync.js). */
function withPlay(record, entry) {
  if (!entry?.raw || !entry.rollcloud) return record;
  try {
    const sheet = entry.rollcloud;
    const play = playOf(sheet, normalize(patchedRaw(entry.raw, sheet)), roll20Uses(sheet), {
      choices: choicesOf(entry.raw, editsOf(sheet)), synced: sheet.takenSyncAt,
    });
    return { ...record, play };
  } catch (error) {
    console.warn('Could not work out what the other sheets need:', error);
    return record;
  }
}

/** Everything the sheets saved for this character in the cloud: live_state. */
async function readLiveState(characterId) {
  const { token, userId } = await getSupabaseAuth();
  if (!token || !userId) throw new Error('Sign in to sync with your other sheets.');
  const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${userId}`
    + `&dicecloud_character_id=eq.${encodeURIComponent(characterId)}&select=live_state`, {
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`the cloud answered HTTP ${response.status}`);
  return { success: true, state: (await response.json())[0]?.live_state || {} };
}

/** Send what one sheet has to all of them: they take it when they next look. */
async function shareWithSheets(characterId, shared) {
  const { token } = await getSupabaseAuth();
  if (!token) throw new Error('Sign in to sync with your other sheets.');
  const response = await saveLiveState(token, characterId, 'shared', shared);
  if (!response.ok) throw new Error(`the cloud answered HTTP ${response.status}`);
  if (await response.json() !== true) throw new Error('this character is not in the cloud yet. Push it from the extension first.');
  return { success: true };
}

/** The open sheet has nothing saved that the other sheets can read yet: save it as it is. */
async function offerPlay(characterId, cloudSavedAt) {
  const entry = findCharacter(await updateCharacters(() => undefined), characterId);
  // Another device's is newer: this sheet takes that when it opens, and then saves.
  if (!entry?.raw || !entry.rollcloud || (entry.playSavedAt || 0) < (cloudSavedAt || 0)) return;
  if (!pendingPlay.has(entry.id)) queuePlay(entry.id, { ...playRecord(entry.rollcloud), savedAt: entry.playSavedAt || 0 });
}

/** Use what another device saved for this character, if it's newer than ours. */
async function pullPlay(characterId) {
  const read = async () => {
    const { token, userId } = await getSupabaseAuth();
    if (!token || !userId) return null;
    const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${userId}`
      + `&dicecloud_character_id=eq.${encodeURIComponent(characterId)}&select=live_state`, {
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}` },
    });
    return response.ok ? (await response.json())[0]?.live_state?.rollcloud : null;
  };
  try {
    // The sheet is waiting: without a quick answer it opens with what's here.
    const record = await Promise.race([read(), new Promise((resolve) => setTimeout(resolve, 2500, null))]);
    if (!record) return;
    await updateCharacters((characters) => {
      const entry = findCharacter(characters, characterId);
      const merged = mergePlay(entry, record, (e) => (e.raw && needsBuild(e.rollcloud, e.raw)
        ? { ...e, rollcloud: buildSheet(e.raw, e.rollcloud, e.id) } : e));
      return merged === entry ? undefined : characters.map((c) => (c === entry ? merged : c));
    });
  } catch (error) {
    console.warn('Could not read HP and resources from the cloud:', error);
  }
}

/**
 * What the open sheet looks for every few seconds: what the player last chose on
 * the Owlbear sheet (common/choice-sync.js), and when Sync was last pressed.
 */
async function readOwlbearChoices(characterId) {
  const { token, userId } = await getSupabaseAuth();
  if (!token || !userId) return { success: false, error: 'Not signed in' };
  const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${userId}`
    + `&dicecloud_character_id=eq.${encodeURIComponent(characterId)}`
    + '&select=chosen:live_state->owlcloud->state->chosen,sync:live_state->owlcloud->state->sync'
    + ',sharedAt:live_state->shared->at,savedAt:live_state->rollcloud->savedAt,offered:live_state->rollcloud->play->hp', {
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}` },
  });
  if (!response.ok) return { success: false, error: `HTTP ${response.status}` };
  const row = (await response.json())[0];
  if (row && !row.offered) await offerPlay(characterId, row.savedAt);
  return { success: true, chosen: row?.chosen || [], sync: row?.sync || null, sharedAt: row?.sharedAt || 0 };
}

// Owlbear Rodeo and Foundry read the character from the cloud row. These send
// them the character with the Roll20 sheet's changes in (equipment, edited and
// added spells, actions and items), a moment after the last change, unless the
// sheet's setting says not to. The DiceCloud copy itself stays as DiceCloud gave
// it: every device puts the changes on it.
const PUBLISH_DELAY_MS = 3000;
const pendingPublish = new Set();
let publishTimer = null;

/** What Owlbear and Foundry get: the DiceCloud copy, with the sheet's changes in if it shares them. */
const withSheetChanges = (raw, sheet) => (raw && sheet && sheet.shareChanges !== false ? patchedRaw(raw, sheet) : raw);

/** Owlbear's copy also carries the table's house rules (core/src/modules/house-rules.js). */
function withHouseRules(owl, sheet) {
  if (!owl || typeof owl !== 'object') return owl;
  const rules = sheet?.houseRules;
  return rules && Object.keys(rules).length ? { ...owl, houseRules: { ...rules } } : owl;
}

function queuePublish(characterId) {
  pendingPublish.add(characterId);
  clearTimeout(publishTimer);
  publishTimer = setTimeout(publishSheetChanges, PUBLISH_DELAY_MS);
}

async function publishSheetChanges() {
  const ids = [...pendingPublish];
  pendingPublish.clear();
  const { token, userId } = await getSupabaseAuth();
  if (!token || !userId) return;
  const characters = await updateCharacters(() => undefined);
  for (const id of ids) {
    const entry = findCharacter(characters, id);
    if (!entry?.raw) continue;
    try {
      const raw = withSheetChanges(entry.raw, entry.rollcloud);
      const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${userId}`
        + `&dicecloud_character_id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ foundcloud_parsed_data: parseForFoundCloud(raw, id), owlcloud_parsed_data: withHouseRules(parseForOwlCloud(raw, id), entry.rollcloud) }),
      });
      if (!response.ok) console.warn('Could not send the sheet changes to Owlbear and Foundry:', response.status);
      await upsertCharacterIR(raw, { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, authToken: token, ownerId: userId });
    } catch (error) {
      console.warn('Could not send the sheet changes to Owlbear and Foundry:', error);
    }
  }
}

/** Take a character off this device. The cloud copy stays. */
async function handleClearCharacterData(idOrSlot) {
  let removed = null;
  await updateCharacters((characters) => {
    removed = findCharacter(characters, idOrSlot);
    return removed ? characters.filter((c) => c !== removed) : undefined;
  });
  if (!removed) return { success: false, error: 'Character not found' };
  await setRemoved(removed.id, true);

  const { activeCharacterId } = await browserAPI.storage.local.get('activeCharacterId');
  if (activeCharacterId === removed.id || activeCharacterId === idOrSlot) {
    await browserAPI.storage.local.remove('activeCharacterId');
  }
  return { success: true, characterId: removed.id };
}

/**
 * Delete this account's cloud data, images included. The server works out whose
 * data it is from the session.
 */
async function deleteMyData(request) {
  const { token, userId } = await getSupabaseAuth();
  if (!token || !userId) throw new Error('Please sign in first.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/delete-my-data`, {
    method: 'POST',
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new Error(result?.error || `Cloud data could not be deleted (HTTP ${response.status})`);
  }
  return result;
}

async function handleDeleteCharacterFromCloud(idOrSlot) {
  const stored = (await browserAPI.storage.local.get('carmaclouds_characters')).carmaclouds_characters || [];
  const id = findCharacter(stored, idOrSlot)?.id || (/^slot-/.test(idOrSlot || '') ? null : idOrSlot);
  if (!id) return { success: false, error: 'Character not found' };
  await deleteMyData({ scope: 'character', characterId: id });
  return { success: true, characterId: id };
}

// Keep service worker alive (Manifest V3 requirement)
let keepAliveInterval;

function keepAlive() {
  if (keepAliveInterval) {
    clearInterval(keepAliveInterval);
  }

  keepAliveInterval = setInterval(() => {
    if (browserAPI.runtime?.id) {
      debugLog('Keep-alive ping');
    } else {
      clearInterval(keepAliveInterval);
    }
  }, 20000); // Every 20 seconds
}

// Start keep-alive immediately
keepAlive();

// Listen for messages from content scripts
browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Restart keep-alive on every message
  keepAlive();
  debugLog('Background received message:', message.type || message.action);

  // ── GDPR: the service worker is the single Supabase auth authority ──
  // Every other context (popup, adapters, FoundCloud) adopts the SW's session so
  // they all share one auth.uid(). Without this each context signs in anonymously
  // and writes rows under different owners, which owner-only RLS then rejects.
  if (message.type === 'CC_AUTH_GET') {
    (async () => {
      try {
        await getSupabaseAuth(); // ensure a session exists (anon fallback)
        const { data: { session } } = await sbAuthClient.auth.getSession();
        sendResponse({
          access_token: session?.access_token || null,
          refresh_token: session?.refresh_token || null,
          userId: session?.user?.id || null,
          isAnonymous: session?.user?.is_anonymous ?? null,
        });
      } catch (e) {
        sendResponse({ access_token: null, error: String((e && e.message) || e) });
      }
    })();
    return true; // async
  }

  // Popup forwards a session it established (email login) or null (logout) so the
  // SW adopts the same identity.
  if (message.type === 'CC_AUTH_SET') {
    (async () => {
      try {
        if (message.access_token && message.refresh_token) {
          const { data, error } = await sbAuthClient.auth.setSession({
            access_token: message.access_token,
            refresh_token: message.refresh_token,
          });
          if (error) throw error;
          sendResponse({ ok: true, userId: data?.session?.user?.id || null });
        } else {
          await sbAuthClient.auth.signOut();
          sendResponse({ ok: true, userId: null });
        }
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true; // async
  }

  // Store the user's DiceCloud session token (opt-in, captured on dicecloud.com)
  if (message.action === 'storeDiceCloudToken') {
    browserAPI.storage.local.set({ diceCloudToken: message.token })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String((err && err.message) || err) }));
    return true; // async
  }

  // The DiceCloud copy of one character, for the sheet's standard (IR) view.
  if (message.action === 'getRawCharacterData') {
    browserAPI.storage.local.get('carmaclouds_characters')
      .then(({ carmaclouds_characters: characters = [] }) => {
        const entry = findCharacter(characters, message.characterId);
        // With the player's changes in, so every view agrees.
        sendResponse(entry?.raw
          ? { success: true, raw: entry.rollcloud ? patchedRaw(entry.raw, entry.rollcloud) : entry.raw }
          : { success: false, error: 'No DiceCloud data for this character' });
      })
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // The sheet changed something that came from DiceCloud (or added something).
  if (message.action === 'editSheet') {
    handleEditSheet(message.characterId, message.edit, message.sheet)
      .then(sendResponse)
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'readLiveState' || message.action === 'shareWithSheets') {
    (message.action === 'readLiveState' ? readLiveState(message.characterId) : shareWithSheets(message.characterId, message.shared))
      .then(sendResponse)
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'readOwlbearChoices') {
    readOwlbearChoices(message.characterId)
      .then(sendResponse)
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // Handle action-based messages (from Roll20 content scripts)
  if (message.action === 'setShareChanges') {
    handleShareChanges(message.characterId, message.share !== false)
      .then(sendResponse)
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'setHouseRules') {
    handleHouseRules(message.characterId, message.rules)
      .then(sendResponse)
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'getCharacterData') {
    debugLog('Getting character data for Roll20...');
    handleGetCharacterData(message.characterId, { opening: message.opening === true })
      .then(result => {
        debugLog('Character data retrieved:', result);
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to get character data:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Handle getAllCharacterProfiles for RollCloud adapter compatibility
  if (message.action === 'getAllCharacterProfiles') {
    debugLog('Getting all character profiles...');
    handleGetAllCharacterProfiles(message.supabaseUserId)
      .then(result => {
        debugLog('Character profiles retrieved:', result);
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to get character profiles:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  const characterActions = {
    pullCloudCharacters: () => pullCloudCharacters(),
    clearCharacterData: () => handleClearCharacterData(message.characterId),
    deleteCharacterFromCloud: () => handleDeleteCharacterFromCloud(message.characterId),
    deleteAllMyData: () => deleteMyData({ scope: 'all' }),
  };
  if (Object.hasOwn(characterActions, message.action)) {
    characterActions[message.action]().then(sendResponse, (error) => {
      console.error(`${message.action} failed:`, error);
      sendResponse({ success: false, error: error.message });
    });
    return true; // Keep channel open for async response
  }

  // Handle setActiveCharacter for RollCloud adapter compatibility
  if (message.action === 'setActiveCharacter') {
    debugLog('Setting active character:', message.characterId);
    handleSetActiveCharacter(message.characterId)
      .then(result => {
        debugLog('Active character set:', result);
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to set active character:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Handle requestPreparedData from character sheet popup
  if (message.action === 'requestPreparedData') {
    debugLog('Character sheet requesting prepared data');
    handleRequestPreparedData()
      .then(result => {
        debugLog('Prepared data request completed:', result.success ? 'success' : 'failed');
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to handle prepared data request:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Handle notifyPopupUpdate - notify open popup sheets of updated character data
  if (message.action === 'notifyPopupUpdate') {
    debugLog('Notifying popup sheets of character data update');
    browserAPI.runtime.sendMessage({
      type: 'UPDATE_CHARACTER_DATA',
      data: message.data
    }).catch(() => {
      debugLog('No popup open to notify');
    });
    sendResponse({ success: true });
    return false;
  }

  // Handle storeCharacterData - store parsed character data to local storage
  if (message.action === 'storeCharacterData') {
    debugLog('Storing character data to local storage:', message.data?.name);
    handleStoreCharacterData(message.data, message.slotId)
      .then(result => {
        debugLog('Character data stored successfully');
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to store character data:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Handle clearAllCloudData - delete all character data from Supabase
  // Relay messages from popup sheet to Roll20 content script tabs
  // This is the fallback path when window.opener is not available
  if (message.action === 'relayToRoll20') {
    const roll20Patterns = ['*://app.roll20.net/*'];
    browserAPI.tabs.query({ url: roll20Patterns }).then(tabs => {
      if (tabs.length === 0) {
        console.warn('No Roll20 tabs found to relay message to');
        sendResponse({ success: false, error: 'No Roll20 tabs found' });
        return;
      }
      for (const tab of tabs) {
        browserAPI.tabs.sendMessage(tab.id, message.data).catch(err => {
          console.warn(`Failed to relay to tab ${tab.id}:`, err);
        });
      }
      debugLog(`Relayed ${message.data.action} to ${tabs.length} Roll20 tab(s)`);
      sendResponse({ success: true });
    }).catch(err => {
      console.error('Failed to query Roll20 tabs:', err);
      sendResponse({ success: false, error: err.message });
    });
    return true; // Keep channel open for async response
  }

  if (message.action === 'clearAllCloudData') {
    debugLog('Clearing all cloud character data...');
    handleClearAllCloudData()
      .then(result => {
        debugLog('Cloud data cleared successfully');
        sendResponse(result);
      })
      .catch(error => {
        console.error('Failed to clear cloud data:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Handle different message types
  switch (message.type) {
    case 'CHARACTER_UPDATED':
      handleCharacterUpdate(message.data);
      return false; // No async response needed
    case 'SYNC_REQUEST':
      handleSyncRequest(message.data);
      return false; // No async response needed
    case 'SYNC_CHARACTER_TO_CARMACLOUDS':
      debugLog('Starting SYNC_CHARACTER_TO_CARMACLOUDS handler...');
      // Handle async response properly for Manifest V3
      handleSyncToCarmaClouds(message.data)
        .then(result => {
          debugLog('Sync completed, sending response:', result);
          sendResponse(result);
        })
        .catch(error => {
          console.error('Sync failed:', error);
          sendResponse({ success: false, error: error.message });
        });
      return true; // Keep channel open for async response
    case 'SYNC_DNDBEYOND_TO_CARMACLOUDS':
      debugLog('Starting SYNC_DNDBEYOND_TO_CARMACLOUDS handler...');
      handleSyncDndBeyond(message.characterId)
        .then(result => {
          debugLog('D&D Beyond sync completed:', result);
          sendResponse(result);
        })
        .catch(error => {
          console.error('D&D Beyond sync failed:', error);
          sendResponse({ success: false, error: error.message });
        });
      return true; // Keep channel open for async response
    default:
      console.warn('Unknown message type:', message.type);
      return false; // No async response for unknown messages
  }
});

// Return the sheet for one character, or the active one if none was asked for.
// `opening` is set when a sheet is about to show it, and first looks for newer
// HP and resources from another device.
async function handleGetCharacterData(requestedCharacterId, { opening = false } = {}) {
  try {
    const { activeCharacterId } = await browserAPI.storage.local.get('activeCharacterId');
    let found = null;
    const read = () => updateCharacters((characters) => {
      found = requestedCharacterId
        ? findCharacter(characters, requestedCharacterId)
        : pickActive(characters, activeCharacterId);
      if (!found || found.rollcloud || !found.raw) return undefined;

      // Synced but never opened: work out the sheet now and keep it.
      try {
        const opened = { ...found, rollcloud: { ...parseForRollCloud(found.raw), id: found.id } };
        const result = characters.map((c) => (c === found ? opened : c));
        found = opened;
        return result;
      } catch (error) {
        console.warn('Could not read the DiceCloud data for:', found.name, error);
        return undefined;
      }
    });
    await read();
    if (opening && found?.rollcloud) {
      await pullPlay(found.id);
      await read();
    }
    // Patches changed since the sheet was worked out (another device, a fresh sync).
    if (found?.rollcloud && found.raw && needsBuild(found.rollcloud, found.raw)) {
      await updateCharacters((characters) => {
        const entry = findCharacter(characters, found.id);
        if (!entry?.rollcloud || !entry.raw || !needsBuild(entry.rollcloud, entry.raw)) return undefined;
        found = { ...entry, rollcloud: buildSheet(entry.raw, entry.rollcloud, entry.id) };
        return characters.map((c) => (c === entry ? found : c));
      });
    }

    if (!found) return { success: false, error: 'No character data found' };
    if (!found.rollcloud) return { success: true, data: found };
    return {
      success: true,
      data: {
        ...found.rollcloud,
        id: found.id,
        picture: found.rollcloud.picture || found.raw?.creature?.picture || found.raw?.creature?.avatarPicture || null,
      },
    };
  } catch (error) {
    console.error('Error getting character data:', error);
    return { success: false, error: error.message };
  }
}

// Apply one edit from the sheet and work the sheet out again. `sheet` is the
// sheet as it is open now (with play values not yet saved).
async function handleEditSheet(characterId, edit, sheet) {
  let result = null;
  let record = null;
  let changed = true;
  await updateCharacters((characters) => {
    const entry = findCharacter(characters, characterId);
    if (!entry?.raw) throw new Error('This character has no DiceCloud data on this device');
    const current = sheet || entry.rollcloud;
    const before = editsOf(current);
    let next;
    if (edit.op === 'adopt') {
      next = adoptChoices(current, before, entry.raw, edit);
      changed = editsKey(before) !== editsKey(next.edits);
    } else {
      const edits = applyOp(before, entry.raw, edit);
      next = { ...current, edits, chosen: noteEdit(current.chosen, entry.raw, before, edits) };
    }
    const built = buildSheet(entry.raw, next, entry.id);
    const list = characters.map((c) => (c === entry ? { ...entry, rollcloud: built } : c));
    const stamped = stampPlay(characters, list, entry.id);
    record = stamped.record;
    result = { built, raw: patchedRaw(entry.raw, built) };
    return stamped.characters;
  });
  if (record) queuePlay(characterId, record);
  if (changed) queuePublish(characterId);
  return { success: true, data: result.built, raw: result.raw };
}

/**
 * The sheet with what the Owlbear sheet chose later, and the setting for it:
 * { op: 'adopt', choices: [[op, id, on, time]], sync: [on, time] | null }
 */
function adoptChoices(current, before, raw, { choices = [], sync = null }) {
  let edits = before;
  for (const [op, id, on] of choices) {
    const name = raw.properties.find((p) => p._id === id)?.name;
    try {
      edits = applyOp(edits, raw, { op, id, on, label: name });
    } catch { /* not on this character any more */ }
  }
  const chosen = sync?.[0] ? seedChosen(current.chosen, choicesIn(before)) : current.chosen;
  return { ...current, edits, chosen: keepChosen(chosen, choices), ...(sync ? { switchSync: sync } : {}) };
}

// Turn sharing the sheet's changes with Owlbear and Foundry on or off for one
// character. It goes to other devices with the edits, and the cloud copy for
// Owlbear and Foundry is sent again to match.
async function handleShareChanges(characterId, share) {
  let record = null;
  let sheet = null;
  await updateCharacters((characters) => {
    const entry = findCharacter(characters, characterId);
    if (!entry?.rollcloud) throw new Error('This character has no sheet on this device');
    sheet = { ...entry.rollcloud };
    if (share) delete sheet.shareChanges;
    else sheet.shareChanges = false;
    const list = characters.map((c) => (c === entry ? { ...entry, rollcloud: sheet } : c));
    const stamped = stampPlay(characters, list, entry.id);
    record = stamped.record;
    return stamped.characters;
  });
  if (record) queuePlay(characterId, record);
  queuePublish(characterId);
  return { success: true, share: sheet.shareChanges !== false };
}

// The table's house rules for one character (core/src/modules/house-rules.js).
// Kept on the sheet, only where they differ from the rules as written, and they
// go to other devices with the edits.
async function handleHouseRules(characterId, rules) {
  const kept = {};
  for (const [key, value] of Object.entries(rules || {})) {
    if (/^[a-zA-Z]{1,32}$/.test(key) && (typeof value === 'boolean' || (typeof value === 'string' && value.length <= 32))) kept[key] = value;
  }
  let record = null;
  await updateCharacters((characters) => {
    const entry = findCharacter(characters, characterId);
    if (!entry?.rollcloud) throw new Error('This character has no sheet on this device');
    const sheet = { ...entry.rollcloud };
    if (Object.keys(kept).length) sheet.houseRules = kept;
    else delete sheet.houseRules;
    const list = characters.map((c) => (c === entry ? { ...entry, rollcloud: sheet } : c));
    const stamped = stampPlay(characters, list, entry.id);
    record = stamped.record;
    return stamped.characters;
  });
  if (record) queuePlay(characterId, record);
  queuePublish(characterId); // Owlbear follows them too
  return { success: true, rules: kept };
}

// Save a sheet, or a full character, to this device.
async function handleStoreCharacterData(characterData, slotId) {
  try {
    const id = characterData.id || characterData.dicecloud_character_id;
    let record = null;
    let savedId = id;
    const characters = await updateCharacters((list) => {
      savedId = id || findCharacter(list, slotId)?.id;
      const stamped = stampPlay(list, storeCharacter(list, characterData, slotId), savedId);
      record = stamped.record;
      return stamped.characters;
    });
    if (record) queuePlay(savedId, record);
    if (id) await setRemoved(id, false);
    return { success: true, count: characters.length };
  } catch (error) {
    console.error('Error storing character data:', error);
    return { success: false, error: error.message };
  }
}

// Handle get all character profiles (RollCloud adapter compatibility)
// Converts carmaclouds storage format to old rollcloud format
async function handleGetAllCharacterProfiles(supabaseUserId) {
  try {
    if (supabaseUserId) {
      try {
        await pullCloudCharacters();
      } catch (error) {
        console.warn('Could not read cloud characters, using the ones on this device:', error);
      }
    }
    const characters = await updateCharacters(() => undefined);

    characters.forEach((char, index) => {
      debugLog(`   Character ${index}:`, {
        id: char.id,
        name: char.name,
        class: char.class || char.preview?.class,
        level: char.level || char.preview?.level,
        race: char.race || char.preview?.race,
        hasRaw: !!char.raw
      });
    });

    // Convert carmaclouds array format to rollcloud object format
    // Old format: { [characterId]: { name, class, level, race, ...raw data } }
    const profiles = {};

    characters.forEach((char, index) => {
      if (char.id) {
        // Assign to regular slot numbers (slot-1, slot-2, etc.)
        const profileKey = `slot-${index + 1}`;
        profiles[profileKey] = {
          id: char.id,
          name: char.name || 'Unknown',
          character_name: char.name || 'Unknown',
          class: char.class || char.preview?.class || 'Unknown',
          level: char.level || char.preview?.level || 1,
          race: char.race || char.preview?.race || 'Unknown',
          raw: char.raw, // Include raw data for parsing
          preview: char.preview // Pass through preview for adapters
        };
        debugLog(`   Created ${profileKey}:`, profiles[profileKey].name);
      } else {
        debugLog(`   Skipped character at index ${index} - no ID`);
      }
    });

    debugLog('Returning profiles:', Object.keys(profiles));
    return {
      success: true,
      profiles: profiles
    };
  } catch (error) {
    console.error('Error getting character profiles:', error);
    return {
      success: false,
      error: error.message,
      profiles: {}
    };
  }
}

// Handle set active character (RollCloud adapter compatibility)
async function handleSetActiveCharacter(characterId) {
  try {
    const result = await browserAPI.storage.local.get('carmaclouds_characters');
    const character = findCharacter(result.carmaclouds_characters || [], characterId);

    if (!character) {
      return {
        success: false,
        error: 'Character not found'
      };
    }

    // Always remember the real id: slot numbers move when a character is removed.
    characterId = character.id;
    await browserAPI.storage.local.set({ activeCharacterId: characterId });

    return {
      success: true,
      characterId: characterId
    };
  } catch (error) {
    console.error('Error setting active character:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

// Handle request for prepared character data from popup
async function handleRequestPreparedData() {
  try {
    // Find Roll20 tab
    const tabs = await browserAPI.tabs.query({ url: '*://app.roll20.net/*' });
    
    if (tabs.length === 0) {
      return {
        success: false,
        error: 'No Roll20 tab found. Please open Roll20 first.'
      };
    }

    // Request prepared data from Roll20 content script
    const response = await browserAPI.tabs.sendMessage(tabs[0].id, {
      type: 'REQUEST_PREPARED_DATA'
    });

    if (response && response.success) {
      return {
        success: true,
        data: response.data,
        timestamp: response.timestamp,
        age: response.age
      };
    } else {
      return {
        success: false,
        error: response?.error || 'No prepared character data available. Please use "Push to Roll20" first.'
      };
    }
  } catch (error) {
    console.error('Error requesting prepared data:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

// Helper functions to extract character info from DiceCloud raw data
function extractClass(rawData) {
  if (!rawData || !rawData.variables || !Array.isArray(rawData.variables)) return 'Unknown';
  for (const variable of rawData.variables) {
    if (variable.variableName === 'class') {
      return variable.value || 'Unknown';
    }
  }
  return 'Unknown';
}

function extractLevel(rawData) {
  if (!rawData || !rawData.variables || !Array.isArray(rawData.variables)) return 1;
  for (const variable of rawData.variables) {
    if (variable.variableName === 'level') {
      return variable.value || 1;
    }
  }
  return 1;
}

function extractRace(rawData) {
  if (!rawData || !rawData.variables || !Array.isArray(rawData.variables)) return 'Unknown';
  for (const variable of rawData.variables) {
    if (variable.variableName === 'race') {
      return variable.value || 'Unknown';
    }
  }
  return 'Unknown';
}

// Handle character updates
async function handleCharacterUpdate(data) {
  debugLog('Character updated:', data);
  // TODO: Sync to Supabase
}

// Handle sync requests
async function handleSyncRequest(data) {
  debugLog('Sync requested:', data);
  // TODO: Fetch from Supabase
}

// Handle sync to CarmaClouds from DiceCloud
// Sync a public D&D Beyond character: fetch its character-service JSON, normalize
// it to the system-agnostic IR, and upsert into clouds_character_ir (the same
// central table the DiceCloud sync writes to). The character must be Public on
// D&D Beyond. Mirrors the IR write in handleSyncToCarmaClouds; no legacy
// clouds_characters row (that schema is DiceCloud-shaped).
async function handleSyncDndBeyond(characterId) {
  const id = String(characterId || '').match(/\d{1,20}/)?.[0];
  if (!id) throw new Error('No D&D Beyond character id');

  const res = await fetch(
    `https://character-service.dndbeyond.com/character/v5/character/${id}`,
    { headers: { Accept: 'application/json' } },
  );
  if (res.status === 404) throw new Error('Character not found');
  if (!res.ok) throw new Error(`Could not reach D&D Beyond (HTTP ${res.status})`);
  const json = await res.json();
  if (json && json.success === false) throw new Error('That character is private on D&D Beyond');
  const raw = json?.data ?? json;

  const { token: sbToken, userId: sbUserId } = await getSupabaseAuth();
  const ir = await upsertCharacterIRFromDndBeyond(raw, {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    authToken: sbToken || undefined,
    ownerId: sbUserId || undefined,
  });
  debugLog(`D&D Beyond IR synced to clouds_character_ir (${ir.name})`);
  return { success: true, characterName: ir.name, characterId: id };
}

async function handleSyncToCarmaClouds(characterData) {
  try {
    debugLog('Step 1: Starting sync for character:', characterData.name);

    // Add it to the list. The sheet being played (`rollcloud`) is left alone;
    // "Push to Roll20" is what replaces that with the new DiceCloud values.
    const characters = await updateCharacters((list) => {
      const index = list.findIndex(c => c.id === characterData.id);
      const synced = {
        ...(index >= 0 ? list[index] : {}),
        ...characterData,
        syncedAt: new Date().toISOString(),
        platforms: [...new Set([...(list[index]?.platforms || []), 'dicecloud'])],
      };
      return index >= 0 ? list.map((c, i) => (i === index ? synced : c)) : [...list, synced];
    });
    if (characterData.id) await setRemoved(characterData.id, false);

    // Set the synced character as active (always update to the most recently synced)
    if (characterData.id) {
      debugLog('Step 6: Setting as active character:', characterData.id);
      await browserAPI.storage.local.set({ activeCharacterId: characterData.id });
      debugLog('Step 6: Active character ID set');
    }

    debugLog('Character successfully synced to CarmaClouds storage');

    // Phase 2: obtain the end-user JWT once, so both the clouds_characters write
    // (Step 7) and the IR upsert (Step 7b, a separate try block) can attribute
    // rows to their owner. Falls back to the anon key (token null); non-breaking
    // while RLS is permissive.
    const { token: sbToken, userId: sbUserId } = await getSupabaseAuth();
    const sbAuthHeader = `Bearer ${sbToken || SUPABASE_ANON_KEY}`;

    // Changes made on the Roll20 sheet, here or (once read) on another device.
    let published = characterData.raw;
    let sheetNow = null;
    try {
      if (characterData.id) await pullPlay(characterData.id);
      const entry = findCharacter(await updateCharacters(() => undefined), characterData.id);
      sheetNow = entry?.rollcloud || null;
      published = withSheetChanges(characterData.raw, sheetNow);
    } catch (e) {
      console.warn('Could not put the sheet changes in (non-fatal):', e);
    }

    // Sync to Supabase database
    try {
      debugLog('Step 7: Syncing to Supabase database...');

      // Get auth info to include user_id_dicecloud and username
      const authResult = await browserAPI.storage.local.get(['diceCloudUserId', 'username']);

      // Parse the current character so the cloud row carries up-to-date,
      // VTT-ready data (foundcloud_parsed_data is what FoundCloud
      // imports). Without this the DB only had raw data plus whatever parsed data
      // an earlier manual sync left behind, so imports could be stale (e.g. a
      // level-6 character importing as level 5). Parsing is best-effort.
      // Owlbear and Foundry get it with the Roll20 sheet's changes in.
      let parsed = null, owlParsed = null;
      try { parsed = parseForFoundCloud(published, characterData.id); }
      catch (e) { console.warn('parseForFoundCloud failed (non-fatal):', e); }
      try { owlParsed = withHouseRules(parseForOwlCloud(published, characterData.id), sheetNow); }
      catch (e) { console.warn('parseForOwlCloud failed (non-fatal):', e); }

      const payload = {
        user_id_dicecloud: authResult.diceCloudUserId || null,
        dicecloud_character_id: characterData.id,
        character_name: characterData.name || 'Unknown',
        level: parsed?.level ?? null,
        race: parsed?.race ?? null,
        class: parsed?.class ?? null,
        raw_dicecloud_data: characterData.raw || characterData, // DiceCloud API structure { creature, variables, properties }
        foundcloud_parsed_data: parsed || {},
        owlcloud_parsed_data: owlParsed || {},
        platform: ['dicecloud', 'foundcloud', 'rollcloud', 'owlcloud'],
        supabase_user_id: sbUserId, // Owner = authenticated user (null falls back to legacy)
        updated_at: new Date().toISOString()
      };

      debugLog('Sending character to Supabase:', payload.character_name);

      // Check if character already exists
      const checkResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/clouds_characters?dicecloud_character_id=eq.${characterData.id}`,
        {
          method: 'GET',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': sbAuthHeader
          }
        }
      );

      let response;
      if (checkResponse.ok) {
        const existing = await checkResponse.json();
        
        if (existing && existing.length > 0) {
          // Character exists - update it
          debugLog('Updating existing character in Supabase...');
          response = await fetch(
            `${SUPABASE_URL}/rest/v1/clouds_characters?dicecloud_character_id=eq.${characterData.id}`,
            {
              method: 'PATCH',
              headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': sbAuthHeader,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify(payload)
            }
          );
        } else {
          // Character doesn't exist - insert it
          debugLog('Inserting new character to Supabase...');
          response = await fetch(
            `${SUPABASE_URL}/rest/v1/clouds_characters`,
            {
              method: 'POST',
              headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': sbAuthHeader,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify(payload)
            }
          );
        }

        if (response.ok) {
          const result = await response.json();
          debugLog('Step 7: Character synced to Supabase:', result);
        } else {
          const errorText = await response.text();
          console.error('Supabase sync failed:', response.status, errorText);
        }
      } else {
        console.error('Failed to check if character exists:', checkResponse.status);
      }
    } catch (supabaseError) {
      console.error('Failed to sync to Supabase (non-fatal):', supabaseError);
      // Don't fail the entire sync if Supabase fails
    }

    // Step 7b: write the system-agnostic IR (rebuild) to its own table. This is
    // the central sync, so it covers every adapter. Non-fatal.
    try {
      const ir = await upsertCharacterIR(published || characterData.raw || characterData, {
        url: SUPABASE_URL,
        anonKey: SUPABASE_ANON_KEY,
        authToken: sbToken || undefined,
        ownerId: sbUserId || undefined,
      });
      debugLog(`Step 7b: IR synced to clouds_character_ir (${ir.systemHint})`);
    } catch (irError) {
      console.warn('IR sync failed (non-fatal):', irError);
    }

    // Send message to popup to notify about the sync
    try {
      const tabs = await browserAPI.tabs.query({ active: true, currentWindow: true });
      if (tabs.length > 0) {
        await browserAPI.tabs.sendMessage(tabs[0].id, {
          action: 'dataSynced',
          characterName: characterData.name
        });
        debugLog('Sent dataSynced message to popup');
      }
    } catch (tabError) {
      debugLog('Could not send sync notification to popup:', tabError);
    }

    return {
      success: true,
      message: 'Character synced successfully',
      characterCount: characters.length
    };

  } catch (error) {
    console.error('Error syncing character to CarmaClouds:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Clear all character data from Supabase cloud storage
 */
async function handleClearAllCloudData() {
  try {
    const { characters: count } = await deleteMyData({ scope: 'characters' });

    return {
      success: true,
      message: `Deleted ${count} character(s) from cloud storage.`
    };
  } catch (error) {
    console.error('Error clearing cloud data:', error);
    return {
      success: false,
      error: error.message
    };
  }
}


// Handle extension installation
browserAPI.runtime.onInstalled.addListener((details) => {
  debugLog('CarmaClouds extension installed/updated:', details.reason);
  
  if (details.reason === 'install') {
    debugLog('CarmaClouds: First time installation');
  } else if (details.reason === 'update') {
    debugLog('CarmaClouds: Extension updated');
    // CoyoteCloud was archived; drop its leftover write-back opt-in.
    browserAPI.storage.local.remove('coyotecloudWritebackEnabled');
    // Second copies of each synced character that nothing ever read.
    browserAPI.storage.local.get(null).then((all) => {
      const copies = Object.keys(all || {}).filter((key) => key.startsWith('carmaclouds_character_'));
      if (copies.length > 0) return browserAPI.storage.local.remove(copies);
    }).catch((error) => console.warn('Could not clean up old copies:', error));
  }
});
