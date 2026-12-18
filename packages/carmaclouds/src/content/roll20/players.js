/** The party overview: characters players share with the GM. */
import '../../../../core/src/common/icons.js'; // sets globalThis.ccIcon
import { state } from './state.js';
import { browserAPI, debug, esc } from './env.js';

/** A character sent with Show to GM, in a tag that older versions wrapped in crowns. */
export const CHARACTER_BROADCAST = /\[ROLLCLOUD:CHARACTER:([A-Za-z0-9+/=]+)\]/;

/**
 * Start listening for character broadcasts from players
 */
export function startCharacterBroadcastListener() {
  // Monitor chat for character broadcasts
  const chatObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          // Check for character broadcast messages
          const messageContent = node.textContent || node.innerText || '';
          debug.log('Chat message detected:', messageContent.substring(0, 100));
          if (CHARACTER_BROADCAST.test(messageContent)) {
            debug.log('Detected character broadcast in chat');
            parseCharacterBroadcast(messageContent);
          }
        }
      });
    });
  });

  // Find the chat container and observe it
  const chatContainer = document.querySelector('.chat-content') || 
                       document.querySelector('.chatlog') || 
                       document.querySelector('#textchat') ||
                       document.querySelector('.chat');

  if (chatContainer) {
    chatObserver.observe(chatContainer, {
      childList: true,
      subtree: true
    });
    debug.log('Started listening for character broadcasts in chat');
  } else {
    debug.warn('Could not find chat container for character broadcast listener');
  }
}

/**
 * Parse character broadcast message and import data
 */
export function parseCharacterBroadcast(message) {
  try {
    // Extract the encoded data
    const match = message.match(CHARACTER_BROADCAST);
    if (!match) {
      debug.warn('Invalid character broadcast format');
      return;
    }

    const encodedData = match[1];
    const decodedData = JSON.parse(decodeURIComponent(escape(atob(encodedData))));
    
    if (decodedData.type !== 'ROLLCLOUD_CHARACTER_BROADCAST') {
      debug.warn('Not a character broadcast message');
      return;
    }

    const character = decodedData.character;
    if (typeof character?.name !== 'string' || !character.name || character.name in Object.prototype) {
      debug.warn('Ignoring character broadcast with an invalid name');
      return;
    }
    const fullSheet = decodedData.fullSheet || character; // Use full sheet if available
    debug.log('Received character broadcast:', character.name);
    debug.log('Full sheet data keys:', fullSheet ? Object.keys(fullSheet) : 'null');
    debug.log('Full sheet sample:', fullSheet ? JSON.stringify(fullSheet, null, 2).substring(0, 500) + '...' : 'null');

    // Import COMPLETE character data to GM panel
    updatePlayerData(character.name, fullSheet);
    
    // Show notification to GM
    debug.log(`${character.name} shared their character sheet!`);
    
  } catch (error) {
    debug.error('Error parsing character broadcast:', error);
  }
}

/**
 * What a player's card shows, from the summary "Show to GM" sends or from an
 * older saved entry holding a whole sheet.
 */
function cardOf(player) {
  const sheet = player || {};
  return {
    hp: sheet.hp ?? sheet.hitPoints?.current ?? 0,
    maxHp: sheet.maxHp ?? sheet.hitPoints?.max ?? 0,
    tempHP: sheet.tempHP ?? sheet.temporaryHP ?? 0,
    ac: sheet.ac ?? sheet.armorClass,
    initiative: sheet.initiative,
    passivePerception: sheet.passivePerception,
    spellSaveDC: sheet.spellSaveDC,
    subtitle: [sheet.race, sheet.class, sheet.level ? `level ${sheet.level}` : ''].filter(Boolean).join(' · '),
    conditions: Array.isArray(sheet.conditions) ? sheet.conditions.map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean) : [],
    buffs: Array.isArray(sheet.buffs) ? sheet.buffs : [],
    concentrationSpell: sheet.concentrationSpell || (typeof sheet.concentration === 'string' ? sheet.concentration : null),
    deathSaves: sheet.deathSaves,
    inspiration: !!sheet.inspiration,
  };
}

const signed = (n) => (typeof n === 'number' ? (n >= 0 ? `+${n}` : String(n)) : n);

/**
 * Create player header HTML
 */
function createPlayerHeader(name, player, playerId) {
  const hpPercent = player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : 0;
  const hpColor = hpPercent > 50 ? '#c2185b' : hpPercent > 25 ? '#f39c12' : '#e74c3c';
  
  return `
    <div style="background: #34495e; border-radius: 8px; border-left: 4px solid ${hpColor}; overflow: hidden;">
      <!-- Player Header (always visible) -->
      <div class="player-header-btn" data-player-name="${esc(name)}" data-player-id="${playerId}" style="padding: 12px; cursor: pointer; user-select: none; display: flex; justify-content: space-between; align-items: center; transition: background 0.2s;">
        <div style="flex: 1;">
          <div style="font-weight: bold; font-size: 1.1em; color: #FC57F9; margin-bottom: 4px;">${esc(name)}</div>
          ${player.subtitle ? `<div style="font-size: 0.85em; color: #aaa; margin-bottom: 4px;">${esc(player.subtitle)}</div>` : ''}
          <div style="display: flex; gap: 12px; font-size: 0.95em; color: #ccc;">
            <span>HP: ${esc(player.hp)}/${esc(player.maxHp)}</span>
            <span>AC: ${esc(player.ac || '-')}</span>
            <span>Init: ${esc(signed(player.initiative) ?? '-')}</span>
            ${player.tempHP ? `<span>Temp: ${esc(player.tempHP)}</span>` : ''}
            ${player.inspiration ? '<span>Inspired</span>' : ''}
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span id="${playerId}-toggle" style="display: inline-flex; transition: transform 0.3s; transform: rotate(-90deg); color: #888; font-size: 1.1em;">${ccIcon('chevron-down')}</span>
          <button class="player-delete-btn" data-player-name="${esc(name)}" style="padding: 4px 8px; background: #e74c3c; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 0.8em; font-weight: bold;" title="Remove player">Remove</button>
        </div>
      </div>
  `;
}

/**
 * Update Player Overview Display
 */
export function updatePlayerOverviewDisplay() {
  const playerOverviewList = document.getElementById('player-overview-list');
  if (!playerOverviewList) return;

  const players = Object.keys(state.playerData);

  if (players.length === 0) {
    playerOverviewList.innerHTML = '';
    // Show empty state
    const tabContent = state.gmPanel.querySelector('[data-tab="players"]');
    if (tabContent) {
      const emptyState = tabContent.querySelector('div[style*="text-align: center"]');
      if (emptyState) emptyState.style.display = 'block';
    }
    return;
  }

  // Hide empty state
  const tabContent = state.gmPanel.querySelector('[data-tab="players"]');
  if (tabContent) {
    const emptyState = tabContent.querySelector('div[style*="text-align: center"]');
    if (emptyState) emptyState.style.display = 'none';
  }

  playerOverviewList.innerHTML = players.map((name, index) => {
    const player = cardOf(state.playerData[name]);
    const playerId = `player-${index}`;
    const hpPercent = player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : 0;
    const hpColor = hpPercent > 50 ? '#c2185b' : hpPercent > 25 ? '#f39c12' : '#e74c3c';

    return createPlayerHeader(name, player, playerId) + `

        <!-- Detailed View (collapsible) -->
        <div id="${playerId}-details" style="max-height: 0; opacity: 0; overflow: hidden; transition: max-height 0.3s ease-out, opacity 0.3s ease-out;">
          <div style="padding: 0 12px 12px 12px;">
            <!-- Character Sub-tabs -->
            <div style="display: flex; gap: 4px; margin-bottom: 10px; border-bottom: 1px solid #2c3e50;">
              <button class="player-subtab-btn" data-player="${playerId}" data-subtab="overview" style="padding: 8px 12px; background: transparent; color: #FC57F9; border: none; border-bottom: 2px solid #FC57F9; cursor: pointer; font-size: 0.9em; font-weight: bold;">Overview</button>
              <button class="player-subtab-btn" data-player="${playerId}" data-subtab="combat" style="padding: 8px 12px; background: transparent; color: #888; border: none; border-bottom: 2px solid transparent; cursor: pointer; font-size: 0.9em;">Combat</button>
              <button class="player-subtab-btn" data-player="${playerId}" data-subtab="status" style="padding: 8px 12px; background: transparent; color: #888; border: none; border-bottom: 2px solid transparent; cursor: pointer; font-size: 0.9em;">Status</button>
            </div>

            <!-- Overview Tab -->
            <div class="player-subtab-content" data-player="${playerId}" data-subtab="overview" style="display: block;">
              <!-- HP Bar -->
              <div style="margin-bottom: 10px;">
                <div style="display: flex; justify-content: space-between; font-size: 0.95em; color: #ccc; margin-bottom: 4px;">
                  <span>Hit Points</span>
                  <span>${esc(player.hp)}/${esc(player.maxHp)}</span>
                </div>
                <div style="width: 100%; height: 12px; background: #2c3e50; border-radius: 5px; overflow: hidden;">
                  <div style="width: ${hpPercent}%; height: 100%; background: ${hpColor}; transition: width 0.3s;"></div>
                </div>
              </div>

              <!-- Stats Grid -->
              <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
                <div style="background: #2c3e50; padding: 8px; border-radius: 4px; text-align: center;">
                  <div style="font-size: 0.85em; color: #888;">Armor Class</div>
                  <div style="font-weight: bold; color: #fff; font-size: 1.3em;">${esc(player.ac || '-')}</div>
                </div>
                <div style="background: #2c3e50; padding: 8px; border-radius: 4px; text-align: center;">
                  <div style="font-size: 0.85em; color: #888;">Passive Perception</div>
                  <div style="font-weight: bold; color: #fff; font-size: 1.3em;">${esc(player.passivePerception || '-')}</div>
                </div>
                <div style="background: #2c3e50; padding: 8px; border-radius: 4px; text-align: center;">
                  <div style="font-size: 0.85em; color: #888;">Initiative</div>
                  <div style="font-weight: bold; color: #fff; font-size: 1.3em;">${esc(signed(player.initiative) ?? '-')}</div>
                </div>
              </div>
            </div>

            <!-- Combat Tab -->
            <div class="player-subtab-content" data-player="${playerId}" data-subtab="combat" style="display: none;">
              <div style="background: #2c3e50; padding: 10px; border-radius: 4px;">
                <div style="font-size: 0.95em; color: #888; margin-bottom: 6px;">Combat Stats</div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                  <span style="font-size: 0.9em; color: #ccc;">AC:</span>
                  <span style="font-size: 0.9em; color: #fff; font-weight: bold;">${esc(player.ac || '-')}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="font-size: 0.9em; color: #ccc;">Initiative:</span>
                  <span style="font-size: 0.9em; color: #fff; font-weight: bold;">${esc(signed(player.initiative) ?? '-')}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="font-size: 0.9em; color: #ccc;">Spell save DC:</span>
                  <span style="font-size: 0.9em; color: #fff; font-weight: bold;">${esc(player.spellSaveDC || '-')}</span>
                </div>
              </div>
            </div>

            <!-- Status Tab -->
            <div class="player-subtab-content" data-player="${playerId}" data-subtab="status" style="display: none;">
              <!-- Conditions -->
              ${player.buffs.length > 0 ? `
                <div style="margin-bottom: 10px;">
                  <div style="font-size: 0.95em; color: #888; margin-bottom: 6px;">Active Effects</div>
                  <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                    ${player.buffs.map(c => `<span style="background: #27ae60; padding: 5px 12px; border-radius: 4px; font-size: 0.9em; font-weight: bold;">${esc(c)}</span>`).join('')}
                  </div>
                </div>
              ` : ''}
              ${player.conditions.length > 0 ? `
                <div style="margin-bottom: 10px;">
                  <div style="font-size: 0.95em; color: #888; margin-bottom: 6px;">Active Conditions</div>
                  <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                    ${player.conditions.map(c => `<span style="background: #e74c3c; padding: 5px 12px; border-radius: 4px; font-size: 0.9em; font-weight: bold;">${esc(c)}</span>`).join('')}
                  </div>
                </div>
              ` : '<div style="padding: 10px; text-align: center; color: #888; font-size: 0.95em;">No active conditions</div>'}

              <!-- Concentration -->
              ${player.concentrationSpell ? `
                <div style="background: #9b59b6; padding: 10px; border-radius: 4px; margin-bottom: 10px;">
                  <div style="font-size: 0.95em; font-weight: bold; margin-bottom: 4px;">Concentrating</div>
                  <div style="font-size: 0.9em;">${esc(player.concentrationSpell)}</div>
                </div>
              ` : ''}

              <!-- Death Saves (if unconscious) -->
              ${player.deathSaves && player.hp <= 0 ? `
                <div style="background: #c0392b; padding: 10px; border-radius: 4px;">
                  <div style="font-size: 0.95em; font-weight: bold; margin-bottom: 6px;">Death Saving Throws</div>
                  <div style="display: flex; justify-content: space-around; font-size: 0.9em;">
                    <div>
                      <div style="color: #c2185b; font-weight: bold;">Successes</div>
                      <div style="font-size: 1.3em; text-align: center;">${esc(player.deathSaves.successes || 0)}</div>
                    </div>
                    <div>
                      <div style="color: #e74c3c; font-weight: bold;">Failures</div>
                      <div style="font-size: 1.3em; text-align: center;">${esc(player.deathSaves.failures || 0)}</div>
                    </div>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  debug.log(`Updated player overview: ${players.length} players`);

  // Add event listeners for player header buttons
  document.querySelectorAll('.player-header-btn').forEach(btn => {
    btn.addEventListener('mouseenter', () => { btn.style.background = '#3d5a6e'; });
    btn.addEventListener('mouseleave', () => { btn.style.background = 'transparent'; });
    btn.addEventListener('click', () => togglePlayerDetails(btn.dataset.playerId));
  });

  // Add event listeners for delete buttons
  document.querySelectorAll('.player-delete-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const playerName = btn.dataset.playerName;
      deletePlayerFromGM(playerName);
    });
  });
}

/**
 * Update player data from character sheet
 */
export function updatePlayerData(characterName, data) {
  if (!state.playerData[characterName]) {
    state.playerData[characterName] = {};
  }

  // Merge new data
  Object.assign(state.playerData[characterName], data);

  // Save to storage
  savePlayerDataToStorage();

  // Update display if GM panel is open
  if (state.gmModeEnabled) {
    updatePlayerOverviewDisplay();
  }

  debug.log(`Updated player data for ${characterName}:`, state.playerData[characterName]);
}

/**
 * Save player data to storage
 */
function savePlayerDataToStorage() {
  debug.log('Attempting to save player data:', Object.keys(state.playerData));

  // First, load existing characterProfiles to avoid overwriting synced character data
  return browserAPI.storage.local.get(['characterProfiles']).then(result => {
    const existingProfiles = result.characterProfiles || {};

    // Remove old rollcloudPlayer entries first
    Object.keys(existingProfiles).forEach(key => {
      if (existingProfiles[key].type === 'rollcloudPlayer') {
        delete existingProfiles[key];
      }
    });

    // Add current player data to existing profiles
    Object.keys(state.playerData).forEach(playerName => {
      existingProfiles[playerName] = {
        ...state.playerData[playerName],
        type: 'rollcloudPlayer',
        lastUpdated: new Date().toISOString()
      };
      debug.log(`Preparing to save player: ${playerName}, type: rollcloudPlayer`);
    });

    // Save merged data back to storage (convert callback-based to Promise-based)
    return new Promise((resolve, reject) => {
      browserAPI.storage.local.set({
        characterProfiles: existingProfiles
      }, () => {
        if (browserAPI.runtime.lastError) {
          debug.error('Error saving to storage:', browserAPI.runtime.lastError);
          reject(browserAPI.runtime.lastError);
        } else {
          debug.log('Successfully saved player data to characterProfiles storage');
          debug.log('Total profiles in storage:', Object.keys(existingProfiles).length);
          resolve();
        }
      });
    });
  }).catch(error => {
    debug.error('Error reading existing profiles before save:', error);
    throw error;
  });
}

/**
 * Load player data from storage
 */
export function loadPlayerDataFromStorage() {
  return browserAPI.storage.local.get(['characterProfiles']).then(result => {
    if (result.characterProfiles) {
      // Load only rollcloudPlayer entries from characterProfiles
      state.playerData = {};
      Object.keys(result.characterProfiles).forEach(key => {
        const profile = result.characterProfiles[key];
        if (profile.type === 'rollcloudPlayer') {
          state.playerData[key] = profile;
        }
      });

      debug.log(`Loaded ${Object.keys(state.playerData).length} GM players from storage`);

      // Update display if GM panel is open
      if (state.gmModeEnabled) {
        updatePlayerOverviewDisplay();
      }
    }
  }).catch(error => {
    debug.error('Error loading player data from storage:', error);
  });
}

/**
 * Delete player data
 */
function deletePlayerData(characterName) {
  if (state.playerData[characterName]) {
    delete state.playerData[characterName];
    
    // Save to storage
    savePlayerDataToStorage();
    
    // Update display if GM panel is open
    if (state.gmModeEnabled) {
      updatePlayerOverviewDisplay();
    }
    
    debug.log(`Deleted player data for ${characterName}`);
  }
}

/**
 * Delete player from GM panel
 */
function deletePlayerFromGM(characterName) {
  if (confirm(`Remove ${characterName} from GM Panel?`)) {
    deletePlayerData(characterName);
  }
}

/**
 * Toggle player details expansion
 */
function togglePlayerDetails(playerId) {
  const details = document.getElementById(`${playerId}-details`);
  const toggle = document.getElementById(`${playerId}-toggle`);

  if (!details || !toggle) return;

  const isExpanded = details.style.maxHeight && details.style.maxHeight !== '0px';

  if (isExpanded) {
    // Collapse
    details.style.maxHeight = '0';
    details.style.opacity = '0';
    toggle.style.transform = 'rotate(-90deg)';
  } else {
    // Expand
    details.style.maxHeight = '1000px';
    details.style.opacity = '1';
    toggle.style.transform = 'rotate(0deg)';

    // Attach sub-tab listeners for this player
    attachPlayerSubtabListeners(playerId);
  }
}

/**
 * Attach event listeners for player sub-tabs
 */
function attachPlayerSubtabListeners(playerId) {
  const subtabBtns = document.querySelectorAll(`.player-subtab-btn[data-player="${playerId}"]`);
  const subtabContents = document.querySelectorAll(`.player-subtab-content[data-player="${playerId}"]`);

  subtabBtns.forEach(btn => {
    // Remove existing listener if any
    btn.replaceWith(btn.cloneNode(true));
  });

  // Re-query after replacing
  const newSubtabBtns = document.querySelectorAll(`.player-subtab-btn[data-player="${playerId}"]`);

  newSubtabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetSubtab = btn.dataset.subtab;

      // Update button styles
      newSubtabBtns.forEach(b => {
        if (b.dataset.subtab === targetSubtab) {
          b.style.color = '#FC57F9';
          b.style.borderBottom = '2px solid #FC57F9';
        } else {
          b.style.color = '#888';
          b.style.borderBottom = '2px solid transparent';
        }
      });

      // Show target content, hide others
      subtabContents.forEach(content => {
        content.style.display = content.dataset.subtab === targetSubtab ? 'block' : 'none';
      });
    });
  });
}

