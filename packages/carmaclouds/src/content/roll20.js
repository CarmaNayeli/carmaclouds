/**
 * Roll20 content script: posts the sheet's rolls and spells to chat and runs the
 * GM panel. The parts are in ./roll20/.
 */
import { state } from './roll20/state.js';
import { browserAPI, debug } from './roll20/env.js';
import { extensionOrigin, fromExtension } from '../common/page-messages.js';
import { postChatMessage } from './roll20/chat.js';
import { forwardRollResultToPopups, postRoll } from './roll20/rolls.js';
import { normalizePopupSpellData, postSpellToRoll20 } from './roll20/spells.js';
import { toggleGMMode } from './roll20/gm-panel.js';
import { loadPlayerDataFromStorage, parseCharacterBroadcast, updatePlayerData } from './roll20/players.js';
import { checkRecentChatForCurrentTurn, registerPopup } from './roll20/initiative.js';

debug.log('RollCloud: Roll20 content script loaded');

/**
 * Listen for messages from other parts of the extension
 * Wrapped in try-catch to prevent one error from breaking subsequent message handling.
 * Not an async function: its promise would be taken as the answer, ahead of sendResponse.
 */
browserAPI.runtime.onMessage.addListener((request, sender, sendResponse) => {
  try {
    debug.log('Roll20 content script received message:', request.action, request);

    if (request.action === 'postRollToChat' || request.action === 'sendRollToRoll20') {
      postRoll(request.roll).then(sendResponse);
      return true; // Keep message channel open
  } else if (request.action === 'rollFromPopout') {
    // Check if this is actually an announcement wrapped in rollFromPopout (Firefox relay path)
    if (request.roll && request.roll.action === 'announceSpell') {
      debug.log('Detected announceSpell wrapped in rollFromPopout, routing to announcement handler');
      if (request.roll.message) {
        postChatMessage(request.roll.message);
        sendResponse({ success: true });
      } else if (request.roll.spellData) {
        const normalizedSpellData = normalizePopupSpellData(request.roll);
        postSpellToRoll20(normalizedSpellData);
        sendResponse({ success: true });
      }
      return true;
    }

    postRoll(request.roll || request).then(sendResponse);
    return true; // Keep message channel open
  } else if (request.action === 'announceSpell') {
    // Handle spell announcements relayed from background script (Firefox)
    if (request.spellData) {
      // New pathway: structured spell data from popup-sheet
      debug.log('Received structured spell data from background script:', request);
      const normalizedSpellData = normalizePopupSpellData(request);
      postSpellToRoll20(normalizedSpellData);
    } else if (request.message) {
      // Legacy pathway: pre-formatted message (for non-spell announcements)
      postChatMessage(request.message);
    } else {
      postRoll(request);
    }
    sendResponse({ success: true });
  } else if (request.action === 'postChatMessageFromPopup') {
    // Handle character broadcast messages from popup
    if (request.message) {
      debug.log('Received postChatMessageFromPopup:', request.message);
      const success = postChatMessage(request.message);
      sendResponse({ success: success });
    } else {
      debug.warn('postChatMessageFromPopup missing message');
      sendResponse({ success: false, error: 'No message provided' });
    }
  } else if (request.action === 'testRoll20Connection') {
    // Test if we can access Roll20 chat
    const chatInput = document.querySelector('#textchat-input textarea');
    sendResponse({
      success: !!chatInput,
      message: chatInput ? 'Roll20 chat accessible' : 'Roll20 chat not found'
    });
  } else if (request.action === 'showCharacterSheet') {
    debug.log('showCharacterSheet called, checking playerData:', state.playerData);
    debug.log('playerData keys:', Object.keys(state.playerData || {}));

    // Check if there's any character data synced
    if (!state.playerData || Object.keys(state.playerData).length === 0) {
      debug.log('No character data found - asking user about GM mode');

      // Ask user if they want to open GM mode
      const userConfirmed = confirm('No character data found.\n\nWould you like to open GM mode instead?');

      if (userConfirmed) {
        // User clicked "Yes" - open GM panel
        try {
          postChatMessage('Opening GM mode...');
          debug.log('Chat message posted successfully');
        } catch (error) {
          debug.error('Error posting chat message:', error);
        }

        try {
          toggleGMMode(true);
          debug.log('GM panel opened successfully');
        } catch (error) {
          debug.error('Error opening GM panel:', error);
        }

        sendResponse({ success: true, message: 'GM mode opened' });
      } else {
        // User clicked "Cancel" - do nothing
        debug.log('User cancelled GM mode opening');
        sendResponse({ success: false, error: 'No character data found' });
      }
      return;
    }

    // Show the character sheet overlay
    try {
      // Try to access the character sheet overlay script
      // This will work if the overlay is already loaded
      const overlayElement = document.getElementById('rollcloud-character-overlay');
      if (overlayElement) {
        overlayElement.style.display = 'block';
        sendResponse({ success: true });
      } else {
        // Try to trigger the overlay creation
        const event = new CustomEvent('showRollCloudSheet');
        document.dispatchEvent(event);
        sendResponse({ success: true });
      }
    } catch (error) {
      debug.error('Error showing character sheet:', error);
      sendResponse({ success: false, error: error.message });
    }
  } else if (request.action === 'forwardToPopup') {
    // Forward roll result to popup for racial traits checking
    debug.log('Forwarding roll result to popup:', request);
    forwardRollResultToPopups({
      rollResult: request.rollResult,
      baseRoll: request.baseRoll,
      rollType: request.rollType,
      rollName: request.rollName,
      checkRacialTraits: request.checkRacialTraits
    });
    sendResponse({ success: true });
  } else if (request.action === 'setAutoBackwardsSync') {
    // Handle auto backwards sync toggle from popup
    debug.log('Setting auto backwards sync:', request.enabled);

    // Check if diceCloudSync exists (experimental build)
    if (window.diceCloudSync) {
      if (request.enabled) {
        window.diceCloudSync.enable();
        debug.log('Auto backwards sync enabled');
      } else {
        window.diceCloudSync.disable();
        debug.log('Auto backwards sync disabled');
      }
      sendResponse({ success: true });
    } else {
      debug.warn('diceCloudSync not available (not experimental build?)');
      sendResponse({ success: false, error: 'Sync not available' });
    }
  } else if (request.action === 'resetUIPositions') {
    try {
      debug.log('Resetting UI positions');

      // Clear all position-related localStorage keys
      const positionKeys = [
        'rollcloud-sheet-toggle_position',
        'rollcloud-status-bar_position',
        'rollcloud-status-bar_size',
        'rollcloud-status-bar_hidden',
        'rollcloud-sheet-toggle_hidden',
        'rollcloud-gm-mode-button_position'
      ];

      // Also clear any character sheet positions (they use dynamic keys)
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.includes('_position') || key.includes('_hidden')) && key.includes('rollcloud')) {
          positionKeys.push(key);
        }
      }

      // Remove all position keys from localStorage
      positionKeys.forEach(key => localStorage.removeItem(key));

      // Reset visual positions of UI elements
      const statusBar = document.querySelector('#rollcloud-status-bar');
      if (statusBar) {
        statusBar.style.transform = 'translate(0px, 0px)';
        statusBar.style.width = ''; // Reset width
        statusBar.style.height = ''; // Reset height
        debug.log('Reset status bar visual position');
      }

      const sheetToggle = document.querySelector('#rollcloud-sheet-toggle');
      if (sheetToggle) {
        sheetToggle.style.transform = 'translate(0px, 0px)';
        debug.log('Reset sheet toggle visual position');
      }

      const gmModeButton = document.querySelector('#rollcloud-gm-mode-button');
      if (gmModeButton) {
        gmModeButton.style.transform = 'translate(0px, 0px)';
        debug.log('Reset GM mode button visual position');
      }

      // Reset any character sheet overlays
      const characterSheets = document.querySelectorAll('[id^="rollcloud-character-sheet-"]');
      characterSheets.forEach(sheet => {
        sheet.style.transform = 'translate(0px, 0px)';
      });
      if (characterSheets.length > 0) {
        debug.log(`Reset ${characterSheets.length} character sheet position(s)`);
      }

      debug.log('Reset all positions:', positionKeys);
      sendResponse({ success: true, message: 'UI positions reset' });
    } catch (resetError) {
      debug.error('Error resetting positions:', resetError);
      sendResponse({ success: false, error: resetError.message });
    }
  }
  } catch (outerError) {
    // Catch any unexpected errors to prevent breaking the message listener
    debug.error('Unexpected error in message listener:', outerError);
    try {
      sendResponse({ success: false, error: 'Unexpected error: ' + outerError.message });
    } catch (e) {
      // sendResponse may have already been called or channel closed
    }
    return true; // Keep channel open since we sent an error response
  }
  // Don't return true here - only specific handlers should keep the channel open
});

/**
 * Listen for messages from popup windows
 */
window.addEventListener('message', (event) => {
  if (!fromExtension(event)) return; // only the extension's own windows
  // Log ALL incoming messages to debug why rollFromPopout isn't being received
  if (event.data && event.data.action) {
    debug.log('[Roll20] Received message with action:', event.data.action, event.data);
  }
  
  if (event.data.action === 'postRollToChat') {
    postRoll(event.data.roll);
  } else if (event.data.action === 'postChat') {
    // Handle general chat messages (like spell descriptions)
    postChatMessage(event.data.message);
  } else if (event.data.action === 'rollFromPopout') {
    postRoll(event.data).then((result) => {
      if (result.hidden) event.source?.postMessage({ action: 'rollHidden', roll: result.roll }, extensionOrigin());
    });
  } else if (event.data.action === 'announceSpell') {
    // Check if silent rolls mode is enabled - if so, don't announce
    if (state.silentRollsEnabled) {
      debug.log('Silent rolls active - suppressing spell/action announcement');
      return;
    }

    // Handle spell announcements - check if we have structured spell data or just a message
    if (event.data.spellData) {
      // New pathway: structured spell data from popup-sheet
      debug.log('Received structured spell data from popup:', event.data);
      const normalizedSpellData = normalizePopupSpellData(event.data);
      postSpellToRoll20(normalizedSpellData);
    } else if (event.data.message) {
      // Legacy pathway: pre-formatted message (for non-spell announcements like initiative, saves, etc.)
      postChatMessage(event.data.message);
    } else {
      postRoll(event.data);
    }
  }
});

// Listen for messages to toggle GM mode and post chat messages
window.addEventListener('message', (event) => {
  if (!fromExtension(event)) return; // only the extension's own windows
  debug.log('Received message:', event.data);

  if (event.data && event.data.action === 'toggleGMMode') {
    debug.log('Processing toggleGMMode message:', event.data.enabled);
    toggleGMMode(event.data.enabled);
  } else if (event.data && event.data.action === 'shareCharacterWithGM') {
    debug.log('Processing shareCharacterWithGM message');
    try {
      postChatMessage(event.data.message);
      debug.log('Character broadcast posted to chat');
      
      // Also parse the broadcast directly if GM panel is open
      if (state.gmPanel && event.data.message) {
        debug.log('GM panel is open, parsing broadcast directly');
        parseCharacterBroadcast(event.data.message);
      }
    } catch (error) {
      debug.error('Error posting character broadcast:', error);
    }
  } else if (event.data && event.data.action === 'registerPopup') {
    // Register popup window for turn notifications
    if (event.data.characterName && event.source) {
      registerPopup(event.data.characterName, event.source);
      debug.log(`Registered popup via message for: ${event.data.characterName}`);
    }
  } else if (event.data && event.data.action === 'postChatMessageFromPopup') {
    // Post message from character sheet popup to Roll20 chat
    postChatMessage(event.data.message);
  } else if (event.data && event.data.action === 'checkCurrentTurn') {
    // Check if it's currently this character's turn by examining recent chat
    if (event.data.characterName) {
      checkRecentChatForCurrentTurn(event.data.characterName, event.source);
    }
  } else if (event.data && event.data.action === 'updatePlayerData') {
    // Receive player data updates for GM overview
    if (event.data.characterName && event.data.data) {
      updatePlayerData(event.data.characterName, event.data.data);
    }
  }
});

browserAPI.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'toggleGMMode') {
    toggleGMMode(request.enabled);
    sendResponse({ success: true });
  }

});

// Listen for openGMMode custom event from character-sheet-overlay.js
document.addEventListener('openGMMode', () => {
  debug.log('Received openGMMode event - opening GM panel');
  try {
    postChatMessage('Opening GM mode...');
  } catch (error) {
    debug.error(' Error posting chat message:', error);
  }
  toggleGMMode(true);
});

// Load player data from storage on initialization to ensure it's available
// for checks before GM panel is created
loadPlayerDataFromStorage();

debug.log('Roll20 script ready - listening for roll announcements and GM mode');
