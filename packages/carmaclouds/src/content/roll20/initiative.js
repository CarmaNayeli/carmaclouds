/** The initiative tracker: combatants, turns and initiative rolls read from chat. */
import { characterPopups, state } from './state.js';
import { debug, esc } from './env.js';
import { postChatMessage } from './chat.js';
import { parseCharacterBroadcast, updatePlayerOverviewDisplay } from './players.js';
import { logTurnAction } from './turn-history.js';

/**
 * Add combatant to initiative tracker
 */
export function addCombatant(name, initiative, source = 'chat') {
  debug.log(`🎲 addCombatant called: name="${name}", initiative=${initiative}, source=${source}`);
  debug.log(`🎲 Current combatants:`, state.initiativeTracker.combatants.map(c => c.name));
  
  // Check if already exists
  const exists = state.initiativeTracker.combatants.find(c => c.name === name);
  if (exists) {
    debug.log(`⚠️ Combatant "${name}" already in tracker, updating initiative from ${exists.initiative} to ${initiative}`);
    exists.initiative = initiative;
    
    // Re-sort after update
    state.initiativeTracker.combatants.sort((a, b) => b.initiative - a.initiative);
    
    updateInitiativeDisplay();
    return;
  }

  state.initiativeTracker.combatants.push({
    name,
    initiative,
    source
  });

  // Sort by initiative (highest first)
  state.initiativeTracker.combatants.sort((a, b) => b.initiative - a.initiative);

  updateInitiativeDisplay();
  debug.log(`✅ Added combatant: "${name}" (Init: ${initiative})`);
  debug.log(`✅ Total combatants now: ${state.initiativeTracker.combatants.length}`);
}

/**
 * Remove combatant from tracker
 */
function removeCombatant(name) {
  const index = state.initiativeTracker.combatants.findIndex(c => c.name === name);
  if (index !== -1) {
    state.initiativeTracker.combatants.splice(index, 1);

    // Adjust current turn index if necessary
    if (state.initiativeTracker.currentTurnIndex >= state.initiativeTracker.combatants.length) {
      state.initiativeTracker.currentTurnIndex = 0;
    }

    updateInitiativeDisplay();
    debug.log(`🗑️ Removed combatant: ${name}`);
  }
}

/**
 * Clear all combatants
 */
export function clearAllCombatants() {
  if (confirm('Clear all combatants from initiative tracker?')) {
    state.initiativeTracker.combatants = [];
    state.initiativeTracker.currentTurnIndex = 0;
    state.initiativeTracker.round = 1;
    state.combatStarted = false;

    // Show Start Combat button again
    const startBtn = document.getElementById('start-combat-btn');
    const prevBtn = document.getElementById('prev-turn-btn');
    const nextBtn = document.getElementById('next-turn-btn');

    if (startBtn) startBtn.style.display = 'block';
    if (prevBtn) prevBtn.style.display = 'none';
    if (nextBtn) nextBtn.style.display = 'none';

    updateInitiativeDisplay();
    postChatMessage('🛑 Combat ended. Initiative tracker cleared.');
    debug.log('🗑️ All combatants cleared');
  }
}

/**
 * Start combat - initialize first turn
 */
export function startCombat() {
  if (state.initiativeTracker.combatants.length === 0) {
    debug.warn('⚠️ Cannot start combat with no combatants');
    return;
  }

  // Reset to beginning
  state.initiativeTracker.currentTurnIndex = 0;
  state.initiativeTracker.round = 1;
  state.combatStarted = true;

  // Update UI
  document.getElementById('round-display').textContent = 'Round 1';
  const startBtn = document.getElementById('start-combat-btn');
  const prevBtn = document.getElementById('prev-turn-btn');
  const nextBtn = document.getElementById('next-turn-btn');
  const endBtn = document.getElementById('end-combat-btn');

  if (startBtn) {
    startBtn.style.display = 'none';
  }
  if (prevBtn) prevBtn.style.display = 'block';
  if (nextBtn) nextBtn.style.display = 'block';
  if (endBtn) endBtn.style.display = 'block';

  updateInitiativeDisplay();
  notifyCurrentTurn();

  // Announce combat start
  postChatMessage('⚔️ Combat has begun! Round 1 starts!');
  announceTurn();

  debug.log('⚔️ Combat started!');
}

/**
 * End combat - keep combatants but reset to pre-combat state
 */
export function endCombat() {
  if (!state.combatStarted) {
    debug.warn('⚠️ Combat is not active');
    return;
  }

  state.combatStarted = false;
  state.initiativeTracker.currentTurnIndex = 0;
  state.initiativeTracker.round = 1;

  // Update UI - hide turn controls, show Start Combat button
  const startBtn = document.getElementById('start-combat-btn');
  const prevBtn = document.getElementById('prev-turn-btn');
  const nextBtn = document.getElementById('next-turn-btn');
  const endBtn = document.getElementById('end-combat-btn');

  if (startBtn) startBtn.style.display = 'block';
  if (prevBtn) prevBtn.style.display = 'none';
  if (nextBtn) nextBtn.style.display = 'none';
  if (endBtn) endBtn.style.display = 'none';

  // Reset round display
  document.getElementById('round-display').textContent = 'Round 1';

  // Deactivate all character turns
  Object.keys(characterPopups).forEach(characterName => {
    const popup = characterPopups[characterName];
    if (popup && !popup.closed) {
      try {
        popup.postMessage({
          action: 'deactivateTurn',
          combatant: characterName
        }, '*');
        debug.log(`📤 Sent deactivateTurn to "${characterName}" (combat ended)`);
      } catch (error) {
        debug.warn(`⚠️ Could not send deactivateTurn to ${characterName}:`, error);
      }
    }
  });

  updateInitiativeDisplay();

  // Announce combat end
  postChatMessage('🛑 Combat has ended!');

  debug.log('🛑 Combat ended - combatants preserved for next encounter');
}

/**
 * Next turn
 */
export function nextTurn() {
  if (state.initiativeTracker.combatants.length === 0) return;

  state.initiativeTracker.currentTurnIndex++;
  if (state.initiativeTracker.currentTurnIndex >= state.initiativeTracker.combatants.length) {
    state.initiativeTracker.currentTurnIndex = 0;
    state.initiativeTracker.round++;
    document.getElementById('round-display').textContent = `Round ${state.initiativeTracker.round}`;
    // Announce new round
    postChatMessage(`⚔️ Round ${state.initiativeTracker.round} begins!`);
  }

  updateInitiativeDisplay();
  notifyCurrentTurn();
  announceTurn();

  // Log turn change
  const current = getCurrentCombatant();
  if (current) {
    logTurnAction({
      action: 'turn',
      description: `${current.name}'s turn begins`
    });
  }

  debug.log(`⏭️ Next turn: ${getCurrentCombatant()?.name}`);
}

/**
 * Previous turn
 */
export function prevTurn() {
  if (state.initiativeTracker.combatants.length === 0) return;

  state.initiativeTracker.currentTurnIndex--;
  if (state.initiativeTracker.currentTurnIndex < 0) {
    state.initiativeTracker.currentTurnIndex = state.initiativeTracker.combatants.length - 1;
    state.initiativeTracker.round = Math.max(1, state.initiativeTracker.round - 1);
    document.getElementById('round-display').textContent = `Round ${state.initiativeTracker.round}`;
  }

  updateInitiativeDisplay();
  notifyCurrentTurn();
  announceTurn();
  debug.log(`⏮️ Prev turn: ${getCurrentCombatant()?.name}`);
}

/**
 * Get current combatant
 */
export function getCurrentCombatant() {
  return state.initiativeTracker.combatants[state.initiativeTracker.currentTurnIndex];
}

/**
 * Delay current turn
 */
function delayTurn(combatantIndex) {
  const combatant = state.initiativeTracker.combatants[combatantIndex];
  if (!combatant) return;

  debug.log(`⏸️ Delaying turn for: ${combatant.name}`);

  // Add to delayed list
  state.initiativeTracker.delayedCombatants.push({
    name: combatant.name,
    initiative: combatant.initiative,
    originalIndex: combatantIndex
  });

  // Log the action
  logTurnAction({
    action: 'turn',
    description: `${combatant.name} delays their turn`
  });

  // Announce delay
  postChatMessage(`⏸️ ${combatant.name} delays their turn`);

  // Move to next turn
  nextTurn();

  updateInitiativeDisplay();
}

/**
 * Undelay a combatant (cancel their delay)
 */
function undelayTurn(combatantName) {
  const delayedIndex = state.initiativeTracker.delayedCombatants.findIndex(d => d.name === combatantName);
  if (delayedIndex === -1) return;

  debug.log(`▶️ Undelaying: ${combatantName}`);

  // Remove from delayed list
  state.initiativeTracker.delayedCombatants.splice(delayedIndex, 1);

  // Log the action
  logTurnAction({
    action: 'turn',
    description: `${combatantName} resumes their turn`
  });

  // Announce
  postChatMessage(`▶️ ${combatantName} resumes their turn`);

  updateInitiativeDisplay();
}

/**
 * Insert a delayed combatant's turn now
 */
function insertDelayedTurn(combatantName) {
  const delayedIndex = state.initiativeTracker.delayedCombatants.findIndex(d => d.name === combatantName);
  if (delayedIndex === -1) return;

  const delayed = state.initiativeTracker.delayedCombatants[delayedIndex];
  debug.log(`▶️ Inserting delayed turn for: ${delayed.name}`);

  // Remove from delayed list
  state.initiativeTracker.delayedCombatants.splice(delayedIndex, 1);

  // Log the action
  logTurnAction({
    action: 'turn',
    description: `${delayed.name} acts on delayed turn`
  });

  // Announce
  postChatMessage(`▶️ ${delayed.name} acts now (delayed turn)`);

  // Notify the character sheet
  notifyCurrentTurn();

  updateInitiativeDisplay();
}

/**
 * Update initiative display
 */
function updateInitiativeDisplay() {
  const list = document.getElementById('initiative-list');
  if (!list) return;

  if (state.initiativeTracker.combatants.length === 0) {
    list.innerHTML = '<div style="text-align: center; color: #7f8c8d; padding: 20px;">No combatants yet. Add manually or roll initiative in Roll20 chat!</div>';
    return;
  }

  list.innerHTML = state.initiativeTracker.combatants.map((combatant, index) => {
    const isActive = index === state.initiativeTracker.currentTurnIndex;
    const isDelayed = state.initiativeTracker.delayedCombatants.some(d => d.name === combatant.name);

    return `
      <div style="padding: 10px; background: ${isActive ? '#FC57F9' : isDelayed ? '#9b59b6' : '#34495e'}; border: 2px solid ${isActive ? '#FC57F9' : isDelayed ? '#8e44ad' : '#2c3e50'}; border-radius: 6px; ${isActive ? 'box-shadow: 0 0 15px rgba(78, 205, 196, 0.4);' : ''}">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: ${isActive ? '8px' : '0'};">
          <div style="font-weight: bold; font-size: 1.2em; min-width: 30px; text-align: center;">${esc(combatant.initiative)}</div>
          <div style="flex: 1; font-weight: bold;">
            ${esc(combatant.name)}
            ${isDelayed ? '<span style="font-size: 0.85em; color: #f39c12; margin-left: 8px;">⏸️ Delayed</span>' : ''}
          </div>
          <button class="rollcloud-remove-combatant" data-combatant-name="${esc(combatant.name)}" style="background: #e74c3c; color: #fff; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 0.85em;">✕</button>
        </div>
        ${isActive && !isDelayed ? `
          <button class="rollcloud-delay-turn" data-combatant-index="${index}" style="width: 100%; background: #f39c12; color: #fff; border: none; border-radius: 4px; padding: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em;">⏸️ Delay Turn</button>
        ` : ''}
        ${isActive && isDelayed ? `
          <button class="rollcloud-undelay-turn" data-combatant-name="${esc(combatant.name)}" style="width: 100%; background: #c2185b; color: #fff; border: none; border-radius: 4px; padding: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em;">▶️ Resume Turn</button>
        ` : ''}
      </div>
    `;
  }).join('');

  // Show delayed combatants section if any exist
  if (state.initiativeTracker.delayedCombatants.length > 0) {
    list.innerHTML += `
      <div style="margin-top: 15px; padding-top: 15px; border-top: 2px solid #34495e;">
        <div style="font-weight: bold; color: #f39c12; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
          <span>⏸️</span> Delayed Actions
        </div>
        ${state.initiativeTracker.delayedCombatants.map(delayed => `
          <div style="padding: 8px; background: #9b59b6; border-radius: 6px; margin-bottom: 8px; display: flex; align-items: center; gap: 8px;">
            <div style="flex: 1;">
              <div style="font-weight: bold;">${esc(delayed.name)}</div>
              <div style="font-size: 0.75em; opacity: 0.8;">Initiative: ${esc(delayed.initiative)}</div>
            </div>
            <button class="rollcloud-insert-delayed" data-delayed-name="${esc(delayed.name)}" style="background: #c2185b; color: #fff; border: none; border-radius: 4px; padding: 6px 12px; cursor: pointer; font-weight: bold; font-size: 0.85em;">▶️ Act Now</button>
          </div>
        `).join('')}
      </div>
    `;
  }

  // Attach event listeners (CSP-compliant)
  const removeButtons = list.querySelectorAll('.rollcloud-remove-combatant');
  removeButtons.forEach(button => {
    button.addEventListener('click', () => {
      const name = button.getAttribute('data-combatant-name');
      removeCombatant(name);
    });
  });

  const delayButtons = list.querySelectorAll('.rollcloud-delay-turn');
  delayButtons.forEach(button => {
    button.addEventListener('click', () => {
      const index = parseInt(button.getAttribute('data-combatant-index'));
      delayTurn(index);
    });
  });

  const undelayButtons = list.querySelectorAll('.rollcloud-undelay-turn');
  undelayButtons.forEach(button => {
    button.addEventListener('click', () => {
      const name = button.getAttribute('data-combatant-name');
      undelayTurn(name);
    });
  });

  const insertDelayedButtons = list.querySelectorAll('.rollcloud-insert-delayed');
  insertDelayedButtons.forEach(button => {
    button.addEventListener('click', () => {
      const name = button.getAttribute('data-delayed-name');
      insertDelayedTurn(name);
    });
  });
}

/**
 * Tell the open character sheets whose turn it is
 */
function notifyCurrentTurn() {
  const current = getCurrentCombatant();
  if (!current) return;

  debug.log(`🎯 Notifying turn for: "${current.name}"`);
  debug.log(`📋 Registered popups: ${Object.keys(characterPopups).map(n => `"${n}"`).join(', ')}`);

  // Helper function to normalize names for comparison
  // Removes emoji prefixes, "It's", "'s turn", and trims
  function normalizeName(name) {
    return name
      .replace(/^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)\s*/, '') // Remove emoji prefixes
      .replace(/^It's\s+/i, '') // Remove "It's" prefix
      .replace(/'s\s+turn.*$/i, '') // Remove "'s turn" suffix
      .trim();
  }

  const normalizedCurrentName = normalizeName(current.name);
  debug.log(`🔍 Normalized current combatant: "${normalizedCurrentName}"`);

  // Send activateTurn/deactivateTurn to all popup windows
  Object.keys(characterPopups).forEach(characterName => {
    const popup = characterPopups[characterName];
    try {
      if (popup && !popup.closed) {
        const normalizedCharName = normalizeName(characterName);

        // Strict match: names must be exactly equal after normalization
        const isTheirTurn = normalizedCharName === normalizedCurrentName;

        debug.log(`🔍 Comparing: "${characterName}" (normalized: "${normalizedCharName}") vs "${current.name}" (normalized: "${normalizedCurrentName}") → ${isTheirTurn ? 'ACTIVATE' : 'DEACTIVATE'}`);
        debug.log(`🔍 Raw comparison: "${characterName}" === "${current.name}" → ${characterName === current.name}`);

        popup.postMessage({
          action: isTheirTurn ? 'activateTurn' : 'deactivateTurn',
          combatant: current.name
        }, '*');

        debug.log(`📤 Sent ${isTheirTurn ? 'activateTurn' : 'deactivateTurn'} to "${characterName}"`);
      } else {
        // Clean up closed popups
        delete characterPopups[characterName];
        debug.log(`🗑️ Removed closed popup for ${characterName}`);
      }
    } catch (error) {
      debug.warn(`⚠️ Error sending message to popup "${characterName}":`, error);
      delete characterPopups[characterName];
    }
  });
}

function announceTurn() {
  const current = getCurrentCombatant();
  if (!current) return;

  postChatMessage(`🎯 It's ${current.name}'s turn! (Initiative: ${current.initiative})`);
}

export function startChatMonitoring() {
  const chatLog = document.getElementById('textchat');
  if (!chatLog) {
    debug.warn('⚠️ Roll20 chat not found, cannot monitor for initiative');
    return;
  }

  // Watch for new messages
  state.chatObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1 && node.classList && node.classList.contains('message')) {
          checkForInitiativeRoll(node);
          checkForPlayerRoll(node); // Track any character roll for player overview
        }
      });
    });
  });

  state.chatObserver.observe(chatLog, {
    childList: true,
    subtree: true
  });

  debug.log('👀 Monitoring Roll20 chat for initiative rolls and player tracking');
}

export function stopChatMonitoring() {
  if (state.chatObserver) {
    state.chatObserver.disconnect();
    state.chatObserver = null;
    debug.log('🛑 Stopped monitoring chat');
  }
}

/**
 * Check message for initiative roll
 */
function checkForInitiativeRoll(messageNode) {
  const text = messageNode.textContent || '';
  const innerHTML = messageNode.innerHTML || '';

  // Debug: Log the message to see format
  debug.log('📨 Chat message (text):', text);
  debug.log('📨 Chat message (html):', innerHTML);

  // Skip our own announcements (turn changes, round starts, GM mode toggles)
  // These start with specific emojis and should not be parsed as initiative rolls
  // But allow character broadcasts that contain 👑 in the middle (e.g., 👑[ROLLCLOUD:CHARACTER:...])
  const ownAnnouncementPrefixes = ['🎯', '⚔️', '👑 GM Mode'];
  const trimmedText = text.trim();
  for (const prefix of ownAnnouncementPrefixes) {
    if (trimmedText.startsWith(prefix)) {
      debug.log('⏭️ Skipping own announcement message');
      return;
    }
  }
  
  // Check for character broadcast pattern specifically
  if (trimmedText.includes('👑[ROLLCLOUD:CHARACTER:') && trimmedText.includes(']👑')) {
    debug.log('👑 Detected character broadcast in chat');
    parseCharacterBroadcast(trimmedText);
    return; // Don't process as initiative roll
  }

  // Check for Roll20's inline roll format in HTML
  // Look for dice rolls with "inlinerollresult" class
  const inlineRolls = messageNode.querySelectorAll('.inlinerollresult');
  if (inlineRolls.length > 0) {
    // Check if message contains "initiative" keyword
    const lowerText = text.toLowerCase();
    if (lowerText.includes('initiative') || lowerText.includes('init')) {
      let characterName = null;

      // Try to extract from roll template caption first
      const rollTemplate = messageNode.querySelector('.sheet-rolltemplate-default, .sheet-rolltemplate-custom');
      if (rollTemplate) {
        const caption = rollTemplate.querySelector('caption, .sheet-template-name, .charname');
        if (caption) {
          const captionText = caption.textContent.trim();
          // Extract name from patterns like "🔵 Test 2 rolls Initiative" or "Name: Initiative"
          const nameMatch = captionText.match(/^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)?\s*(.+?)\s+(?:rolls?\s+)?[Ii]nitiative/i);
          if (nameMatch) {
            characterName = nameMatch[1].trim();
          }
        }
      }

      // Fallback: Extract character name from .by element (regular chat messages)
      if (!characterName) {
        const byElement = messageNode.querySelector('.by');
        characterName = byElement ? byElement.textContent.trim().replace(/:/g, '') : null;
      }

      // Get the roll result from the last inline roll
      const lastRoll = inlineRolls[inlineRolls.length - 1];
      const rollResult = lastRoll.textContent.trim();
      const initiative = parseInt(rollResult);

      if (characterName && !isNaN(initiative) && initiative >= 0 && initiative <= 50) {
        debug.log(`🎲 Detected initiative roll (inline): ${characterName} = ${initiative}`);
        addCombatant(characterName, initiative, 'chat');
        return;
      }
    }
  }

  // Look for patterns like:
  // "Grey rolls Initiative Roll 21"
  // "Test 1 rolls Initiative Roll 22"
  // "CharacterName rolled a 15 for initiative"
  // "Initiative: 18"
  const initiativePatterns = [
    // Pattern 1: "Name rolls Initiative Roll 21" or "Name: rolls Initiative 21"
    /^(.+?)(?::)?\s+rolls?\s+[Ii]nitiative.*?(\d+)/,
    // Pattern 2: "Name rolled 15 for initiative"
    /^(.+?)\s+rolled?\s+(?:a\s+)?(\d+)\s+for\s+[Ii]nitiative/,
    // Pattern 3: Generic "Name ... initiative ... 15" (case insensitive)
    /^(.+?).*?[Ii]nitiative.*?(\d+)/,
    // Pattern 4: "Name ... Init ... 15"
    /^(.+?).*?[Ii]nit.*?(\d+)/
  ];

  for (const pattern of initiativePatterns) {
    const match = text.match(pattern);
    if (match) {
      let name = match[1].trim();
      // Remove trailing colons and "rolls" text
      name = name.replace(/\s*:?\s*rolls?$/i, '').trim();
      const initiative = parseInt(match[2]);

      if (name && !isNaN(initiative) && initiative >= 0 && initiative <= 50) {
        debug.log(`🎲 Detected initiative roll (text): ${name} = ${initiative}`);
        addCombatant(name, initiative, 'chat');
        return;
      }
    }
  }
}

/**
 * Check message for any character roll and track player
 */
function checkForPlayerRoll(messageNode) {
  const text = messageNode.textContent || '';

  // Skip our own announcements
  const ownAnnouncementPrefixes = ['🎯', '⚔️', '👑', '🔓', '⏸️', '▶️', '📋'];
  const trimmedText = text.trim();
  for (const prefix of ownAnnouncementPrefixes) {
    if (trimmedText.includes(prefix)) {
      return;
    }
  }

  // Skip system messages
  if (text.includes('created the character') ||
      text.includes('Welcome to Roll20') ||
      text.includes('has joined the game')) {
    return;
  }

  // Skip initiative rolls (handled separately in initiative tracker)
  if (/\binitiative\b/i.test(text) || /\binit\b/i.test(text)) {
    debug.log('⏭️ Skipping initiative roll for player tracking');
    return;
  }

  // Check for inline rolls (indicates a character is rolling)
  const inlineRolls = messageNode.querySelectorAll('.inlinerollresult');
  if (inlineRolls.length === 0) {
    return; // No rolls, skip
  }

  let characterName = null;

  // Try to extract character name from roll template
  const rollTemplate = messageNode.querySelector('.sheet-rolltemplate-default, .sheet-rolltemplate-custom, [class*="rolltemplate"]');
  if (rollTemplate) {
    const caption = rollTemplate.querySelector('caption, .sheet-template-name, .charname, [class*="charname"]');
    if (caption) {
      const captionText = caption.textContent.trim();
      // Extract name from patterns like "🔵 Character Name rolls Attack" or "Character Name: Attack"
      const nameMatch = captionText.match(/^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)?\s*(.+?)\s*(?:rolls?\s+|\s*:\s*|$)/i);
      if (nameMatch) {
        characterName = nameMatch[1].trim();
      }
    }
  }

  // Fallback: Try to extract from message structure
  if (!characterName) {
    const byElement = messageNode.querySelector('.by');
    if (byElement) {
      characterName = byElement.textContent.trim();
    }
  }

  // Fallback: Parse from message text
  if (!characterName) {
    // Pattern: "Character Name: roll result" or "Character Name rolls"
    const patterns = [
      /^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)?\s*(.+?)\s*:/,
      /^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)?\s*(.+?)\s+rolls?/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        characterName = match[1].trim();
        break;
      }
    }
  }

  // If we got a character name, track them
  if (characterName && characterName.length > 0) {
    // Skip obviously non-player names
    const skipNames = ['gm', 'dm', 'roll20', 'system', 'the', 'a ', 'an '];
    const lowerName = characterName.toLowerCase();
    if (skipNames.some(skip => lowerName === skip || lowerName.startsWith(skip + ' '))) {
      return;
    }

    // Add to player tracking if not already tracked
    if (!state.playerData[characterName]) {
      debug.log(`👥 New player detected from roll: ${characterName}`);

      state.playerData[characterName] = {
        hp: null, // Will be updated when popup sends data
        maxHp: null,
        ac: null,
        passivePerception: null,
        initiative: null,
        conditions: [],
        concentration: null,
        deathSaves: null
      };

      updatePlayerOverviewDisplay();

      // Log to turn history
      logTurnAction({
        action: 'turn',
        description: `${characterName} detected in combat`
      });
    }
  }
}

/**
 * Register a character popup window
 * Called by character-sheet-overlay when opening a popup
 */
export function registerPopup(characterName, popupWindow) {
  if (characterName && popupWindow) {
    characterPopups[characterName] = popupWindow;
    debug.log(`✅ Registered popup for: ${characterName}`);
  }
}

/**
 * Check recent chat messages to see if it's currently this character's turn
 */
export function checkRecentChatForCurrentTurn(characterName, popupWindow) {
  try {
    const chatLog = document.getElementById('textchat');
    if (!chatLog) {
      debug.warn('⚠️ Roll20 chat not found for turn check');
      return;
    }

    // Get recent messages (last 20 or so)
    const messages = chatLog.querySelectorAll('.message');
    const recentMessages = Array.from(messages).slice(-20);
    
    debug.log(`🔍 Checking recent ${recentMessages.length} messages for current turn of: ${characterName}`);

    // Helper function to normalize names
    function normalizeName(name) {
      return name
        .replace(/^(?:🔵|🔴|⚪|⚫|🟢|🟡|🟠|🟣|🟤)\s*/, '') // Remove emoji prefixes
        .replace(/^It's\s+/i, '') // Remove "It's" prefix
        .replace(/'s\s+turn.*$/i, '') // Remove "'s turn" suffix
        .trim();
    }

    const normalizedCharacterName = normalizeName(characterName);

    // Look for recent turn announcement
    for (let i = recentMessages.length - 1; i >= 0; i--) {
      const message = recentMessages[i];
      const text = message.textContent || '';
      
      // Check for turn announcement pattern
      const turnMatch = text.match(/🎯 It's (.+?)'s turn! \(Initiative: (\d+)\)/);
      if (turnMatch) {
        const announcedCharacter = normalizeName(turnMatch[1]);

        
        debug.log(`🔍 Found turn announcement: "${turnMatch[1]}" (normalized: "${announcedCharacter}") vs "${characterName}" (normalized: "${normalizedCharacterName}")`);
        
        if (announcedCharacter === normalizedCharacterName) {
          debug.log(`✅ It's ${characterName}'s turn! Activating action economy...`);
          
          // Send activateTurn to this popup
          popupWindow.postMessage({
            action: 'activateTurn',
            combatant: characterName
          }, '*');
          
          return;
        } else {
          debug.log(`⏸️ It's ${turnMatch[1]}'s turn, not ${characterName}. Deactivating...`);
          
          // Send deactivateTurn to this popup
          popupWindow.postMessage({
            action: 'deactivateTurn',
            combatant: characterName
          }, '*');
          
          return;
        }
      }
    }
    
    debug.log(`🔍 No recent turn announcement found for ${characterName}`);
    
  } catch (error) {
    debug.error('Error checking recent chat for current turn:', error);
  }
}
