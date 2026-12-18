/**
 * RollCloud Adapter
 * Roll20 integration for CarmaClouds
 * Loads the full RollCloud popup UI
 */

import { debugLog } from '../../../common/log.js';
import { parseForRollCloud, parseCharacterData } from '../../../content/dicecloud-extraction.js';
import { loadCurrentCharacter } from '../current-character.js';
import { pickActive } from '../../../common/character-store.js';

// Detect browser API (Firefox uses 'browser', Chrome uses 'chrome')
const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Where to redraw when the background reports a sync. Registered once: init()
// runs again on every redraw.
let currentContainer = null;
let listening = false;

export async function init(containerEl) {
  debugLog('Initializing RollCloud adapter...');
  currentContainer = containerEl;

  try {
    // Show loading state
    containerEl.innerHTML = '<div class="loading">Loading RollCloud...</div>';

    // The background owns the stored characters. Ask it to bring in this
    // account's cloud ones, then read the list. It never overwrites a sheet
    // that is being played.
    let cloudError = null;
    try {
      const pulled = await browserAPI.runtime.sendMessage({ action: 'pullCloudCharacters' });
      if (pulled && !pulled.success && !pulled.signedOut) cloudError = pulled.error;
    } catch (err) {
      cloudError = err.message;
    }
    if (cloudError) console.warn('Cloud characters unavailable, showing the ones on this device:', cloudError);

    // The open DiceCloud tab wins, then the active character, then the newest.
    const { character, characters } = await loadCurrentCharacter();

    // Fetch the RollCloud popup HTML
    const htmlPath = browserAPI.runtime.getURL('src/popup/adapters/rollcloud/popup.html');
    const response = await fetch(htmlPath);
    const html = await response.text();

    // Extract only the main content (not the full HTML document with header/footer)
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const mainContent = doc.querySelector('main');

    // Wrap content in a scoped container to prevent CSS conflicts
    const wrapper = document.createElement('div');
    wrapper.className = 'rollcloud-adapter-scope';
    wrapper.innerHTML = mainContent ? mainContent.innerHTML : doc.body.innerHTML;
    containerEl.innerHTML = '';
    containerEl.appendChild(wrapper);

    // Load and inject the CSS with scoping
    const cssPath = browserAPI.runtime.getURL('src/popup/adapters/rollcloud/popup.css');
    const cssResponse = await fetch(cssPath);
    let css = await cssResponse.text();

    // Scope all CSS rules to the adapter container
    css = css.replace(/(^|\})\s*([^{}@]+)\s*\{/gm, (match, closer, selector) => {
      // Don't scope @media, @keyframes, etc.
      if (selector.trim().startsWith('@')) return match;
      // Scope the selector
      const scopedSelector = selector.split(',').map(s => `.rollcloud-adapter-scope ${s.trim()}`).join(', ');
      return `${closer} ${scopedSelector} {`;
    });

    const style = document.createElement('style');
    style.textContent = css;
    containerEl.appendChild(style);

    await initializeRollCloudUI(wrapper, characters, character);

    if (!listening) {
      listening = true;
      browserAPI.runtime.onMessage.addListener((message) => {
        if (message.action === 'dataSynced' && currentContainer) init(currentContainer);
      });
    }

  } catch (error) {
    console.error('Failed to load RollCloud UI:', error);
    containerEl.innerHTML = `
      <div class="error">
        <strong>Failed to load RollCloud</strong>
        <p>${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

/**
 * Initialize RollCloud UI elements (auth check, sync buttons, character list)
 */
async function initializeRollCloudUI(wrapper, characters, activeChar) {
  try {
    const loginPrompt = wrapper.querySelector('#loginPrompt');
    const syncBox = wrapper.querySelector('#syncBox');
    const pushedCharactersSection = wrapper.querySelector('#pushedCharactersSection');
    const pushToRoll20Btn = wrapper.querySelector('#pushToRoll20Btn');
    const openAuthModalBtn = wrapper.querySelector('#openAuthModalBtn');

    // Check if user is authenticated to DiceCloud
    const result = await browserAPI.storage.local.get(['diceCloudToken', 'dicecloud_auth_token', 'activeCharacterId']);
    // The character the Roll20 sheet opens, which may not be the one in the DiceCloud tab.
    const activeId = pickActive(characters, result.activeCharacterId)?.id;
    const hasDiceCloudToken = !!(result.diceCloudToken || result.dicecloud_auth_token);
    const token = result.diceCloudToken || result.dicecloud_auth_token;

    debugLog('RollCloud auth check:', { hasDiceCloudToken, hasActiveChar: !!activeChar });

    if (!hasDiceCloudToken) {
      // Show login prompt
      if (loginPrompt) loginPrompt.classList.remove('hidden');
      if (syncBox) syncBox.classList.add('hidden');
      if (pushedCharactersSection) pushedCharactersSection.classList.add('hidden');

      // Add login button handler
      if (openAuthModalBtn) {
        openAuthModalBtn.addEventListener('click', () => {
          // Open DiceCloud in a new tab for login
          browserAPI.tabs.create({ url: 'https://dicecloud.com' });
        });
      }
      return;
    }

    // User is authenticated - check if there are characters
    if (loginPrompt) loginPrompt.classList.add('hidden');
    
    // Only show sync box if there are characters
    if (characters.length > 0) {
      if (syncBox) syncBox.classList.remove('hidden');
    } else {
      if (syncBox) syncBox.classList.add('hidden');
    }
    
    if (pushedCharactersSection) pushedCharactersSection.classList.remove('hidden');

    // Update sync box with current character info
    if (activeChar) {
      const syncCharName = wrapper.querySelector('#syncCharName');
      const syncCharLevel = wrapper.querySelector('#syncCharLevel');
      const syncCharClass = wrapper.querySelector('#syncCharClass');
      const syncCharRace = wrapper.querySelector('#syncCharRace');

      // Re-parse character data from raw using the same parser as OwlCloud
      let displayName = activeChar.name || 'Unknown';
      let displayLevel = '?';
      let displayClass = 'No Class';
      let displayRace = 'Unknown';

      if (activeChar.raw) {
        try {
          // Create a fake API response format for the parser
          const fakeApiResponse = {
            creatures: [activeChar.raw.creature || {}],
            creatureVariables: [activeChar.raw.variables || {}],
            creatureProperties: activeChar.raw.properties || []
          };

          const parsed = parseCharacterData(fakeApiResponse, activeChar.id);
          displayName = parsed.name || displayName;
          displayLevel = parsed.preview?.level || parsed.level || displayLevel;
          displayClass = parsed.preview?.class || parsed.class || displayClass;
          displayRace = parsed.preview?.race || parsed.race || displayRace;
        } catch (parseError) {
          console.warn('Failed to re-parse character for sync box:', parseError);
          // Fall back to stored values
          displayLevel = activeChar.level || displayLevel;
          displayClass = activeChar.class || displayClass;
          displayRace = activeChar.race || displayRace;
        }
      } else {
        // No raw data, use stored values
        displayLevel = activeChar.level || displayLevel;
        displayClass = activeChar.class || displayClass;
        displayRace = activeChar.race || displayRace;
      }

      if (syncCharName) syncCharName.textContent = displayName;
      if (syncCharLevel) syncCharLevel.textContent = `Lvl ${displayLevel}`;
      if (syncCharClass) syncCharClass.textContent = displayClass;
      if (syncCharRace) syncCharRace.textContent = displayRace;
    }

    // Add push button handler
    if (pushToRoll20Btn) {
      pushToRoll20Btn.addEventListener('click', () => handlePushToRoll20(token, activeChar, wrapper, characters));
    }

    // Display synced characters
    displaySyncedCharacters(wrapper, characters, activeId);

  } catch (error) {
    console.error('Error initializing RollCloud UI:', error);
  }
}

/**
 * Handle pushing character to Roll20
 */
async function handlePushToRoll20(token, character, wrapper, allCharacters) {
  const pushBtn = wrapper.querySelector('#pushToRoll20Btn');
  if (!pushBtn) return;

  const originalText = pushBtn.textContent;

  try {
    pushBtn.disabled = true;
    pushBtn.textContent = 'Syncing...';

    if (!character) {
      throw new Error('No active character selected');
    }
    const activeCharacterId = character.id;

    // Pushing starts the sheet over from DiceCloud's values.
    const inPlay = character.rollcloud?.hitPoints;
    if (inPlay && inPlay.current !== inPlay.max && !confirm(
      `Replace ${character.name}'s sheet with the values from DiceCloud?\n\n` +
      `HP (${inPlay.current}/${inPlay.max}), spell slots and used resources on the sheet will be reset.`
    )) {
      pushBtn.textContent = originalText;
      pushBtn.disabled = false;
      return;
    }

    // Get the latest from DiceCloud, or use the last synced copy if it won't answer.
    let charData;
    try {
      const response = await fetch(`https://dicecloud.com/api/creature/${activeCharacterId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(`Failed to fetch character: ${response.status}`);
      charData = await response.json();
    } catch (fetchError) {
      if (!character.raw?.creature) throw fetchError;
      console.warn('DiceCloud did not answer, using the last synced copy:', fetchError);
      charData = {
        creatures: [character.raw.creature],
        creatureVariables: [character.raw.variables],
        creatureProperties: character.raw.properties
      };
    }
    const rawData = {
      creature: charData.creatures?.[0] || {},
      variables: charData.creatureVariables?.[0] || {},
      properties: charData.creatureProperties || []
    };

    // Parse using OwlCloud's parser for preview/metadata
    const parsedChar = parseCharacterData(charData, activeCharacterId);

    // Create character entry with raw data and VTT-specific parsed formats
    const characterEntry = {
      id: activeCharacterId,
      name: parsedChar.name || 'Unknown',
      level: parsedChar.preview?.level || parsedChar.level || '?',
      class: parsedChar.preview?.class || parsedChar.class || 'No Class',
      race: parsedChar.preview?.race || parsedChar.race || 'Unknown',
      lastSynced: new Date().toISOString(),
      raw: rawData,
      rollcloud: parseForRollCloud(rawData, activeCharacterId),
      owlcloud: null,  // Can be parsed later by OwlCloud adapter
      foundcloud: null // Can be parsed later by FoundCloud adapter
    };

    // Store the character data via background script
    const stored = await browserAPI.runtime.sendMessage({
      action: 'storeCharacterData',
      data: characterEntry
    });
    if (!stored?.success) throw new Error(stored?.error || 'Could not save the character');
    await browserAPI.runtime.sendMessage({ action: 'setActiveCharacter', characterId: activeCharacterId });

    // Update in the merged characters list for UI display
    const existingIndex = allCharacters.findIndex(c => c.id === activeCharacterId);
    if (existingIndex >= 0) {
      allCharacters[existingIndex] = characterEntry;
    } else {
      allCharacters.push(characterEntry);
    }

    pushBtn.textContent = 'Synced!';
    pushBtn.style.background = 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)';

    // Refresh the character list with ALL characters (local + database)
    displaySyncedCharacters(wrapper, allCharacters, activeCharacterId);

    setTimeout(() => {
      pushBtn.textContent = originalText;
      pushBtn.style.background = '';
      pushBtn.disabled = false;
    }, 2000);

  } catch (error) {
    console.error('Sync current error:', error);
    pushBtn.textContent = 'Failed';
    alert(`Sync failed: ${error.message}`);
    setTimeout(() => {
      pushBtn.textContent = originalText;
      pushBtn.disabled = false;
    }, 2000);
  }
}

/**
 * Display synced characters in the list
 */
function displaySyncedCharacters(wrapper, characters, activeId) {
  const pushedCharactersList = wrapper.querySelector('#pushedCharactersList');
  const noPushedCharacters = wrapper.querySelector('#noPushedCharacters');

  if (!pushedCharactersList || !noPushedCharacters) return;

  if (characters.length === 0) {
    pushedCharactersList.innerHTML = '';
    noPushedCharacters.classList.remove('hidden');
    return;
  }

  noPushedCharacters.classList.add('hidden');
  pushedCharactersList.innerHTML = '';

  characters.forEach(char => {
    const card = document.createElement('div');
    const isActive = char.id === activeId;
    card.style.cssText = `position: relative; padding: 16px; background: #1a1a1a; border-radius: 8px; border: 1px solid ${isActive ? '#16a75a' : '#2a2a2a'};`;

    const name = char.name || 'Unknown';
    const level = char.level || '?';
    const charClass = char.class || 'No Class';
    const race = char.race || 'Unknown';

    card.innerHTML = `
      <button class="delete-char-btn" data-char-id="${escapeHtml(char.id)}" style="position: absolute; top: 8px; right: 8px; background: #dc3545; border: 1px solid #c82333; color: white; border-radius: 4px; width: 28px; height: 28px; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 18px; line-height: 1;" title="Delete" aria-label="Delete"><svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="1em" height="1em" style="vertical-align: -0.125em;"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      <h4 style="color: #16a75a; margin: 0 0 8px 0; font-size: 16px; font-weight: 600;">${escapeHtml(name)}</h4>
      <div style="display: flex; gap: 8px; font-size: 13px; color: #b0b0b0;">
        <span>Lvl ${escapeHtml(level)}</span>
        <span>•</span>
        <span>${escapeHtml(charClass)}</span>
        <span>•</span>
        <span>${escapeHtml(race)}</span>
      </div>
      <button class="use-char-btn" ${isActive ? 'disabled' : ''} style="margin-top: 12px; width: 100%; padding: 8px; background: ${isActive ? 'transparent' : '#2a2a2a'}; border: 1px solid #16a75a; color: #16a75a; border-radius: 6px; cursor: ${isActive ? 'default' : 'pointer'};">${isActive ? 'In use on Roll20' : 'Use on Roll20'}</button>
    `;

    card.querySelector('.use-char-btn').addEventListener('click', async () => {
      const response = await browserAPI.runtime.sendMessage({ action: 'setActiveCharacter', characterId: char.id });
      if (!response?.success) {
        alert(`Could not switch character: ${response?.error || 'unknown error'}`);
        return;
      }
      if (currentContainer) await init(currentContainer);
    });

    // Add delete button handler
    const deleteBtn = card.querySelector('.delete-char-btn');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm(`Remove ${name} from this browser?\n\nThe cloud copy is kept.`)) {
          const response = await browserAPI.runtime.sendMessage({ action: 'clearCharacterData', characterId: char.id });
          if (!response?.success) {
            alert(`Could not remove ${name}: ${response?.error || 'unknown error'}`);
            return;
          }
          if (currentContainer) await init(currentContainer);
        }
      });
    }

    pushedCharactersList.appendChild(card);
  });
}

