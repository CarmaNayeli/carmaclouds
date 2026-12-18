/**
 * GM Mode Module
 *
 * Handles GM (Game Master) mode features for Roll20 integration:
 * - GM Mode toggle (enables/disables GM panel overlay on Roll20)
 * - Character sharing (broadcasts full character sheet to GM via Roll20 chat)
 * - Read-only mode (hides controls when sheet is opened from GM panel)
 *
 * GM Mode allows the DM to:
 * - View a persistent overlay panel on Roll20 with player character stats
 * - Receive character broadcasts via encoded chat messages
 * - Open read-only character sheets from the GM panel
 *
 * Loaded as a plain script (no ES6 modules) to export to globalThis.
 *
 * Functions exported to globalThis:
 * - hideGMControls()
 * - initGMMode()
 * - initShowToGM()
 */

(function() {
  'use strict';

  /**
   * Hide GM controls when opened from GM panel (read-only mode)
   * This function is called when a character sheet is opened from the GM panel
   * to prevent the GM from modifying player character data.
   */
  function hideGMControls() {
    // Hide GM mode toggle
    const gmModeContainer = document.querySelector('.gm-mode-container');
    if (gmModeContainer) {
      gmModeContainer.style.display = 'none';
      debug.log('👑 Hidden GM mode toggle');
    }

    // Hide settings button
    const settingsBtn = document.getElementById('settings-btn');
    if (settingsBtn) {
      settingsBtn.style.display = 'none';
      debug.log('👑 Hidden settings button');
    }

    // Hide color picker
    const colorPickerContainer = document.querySelector('.color-picker-container');
    if (colorPickerContainer) {
      colorPickerContainer.style.display = 'none';
      debug.log('👑 Hidden color picker');
    }

    // Update title to indicate read-only mode
    const titleElement = document.querySelector('.char-name-section');
    if (titleElement) {
      titleElement.innerHTML = titleElement.innerHTML.replace('🎲 Character Sheet', '🎲 Character Sheet (Read Only)');
    }
  }

  /**
   * Initialize GM Mode toggle button
   * Toggles the GM panel overlay on Roll20 tabs
   */
  function initGMMode() {
    const gmModeToggle = document.getElementById('gm-mode-toggle');

    if (gmModeToggle) {
      gmModeToggle.addEventListener('click', () => {
        const isActive = gmModeToggle.classList.contains('active');

        // Send message to Roll20 content script to toggle GM panel
        sendToRoll20({
          action: 'toggleGMMode',
          enabled: !isActive
        });
        debug.log(`👑 GM Mode ${!isActive ? 'enabled' : 'disabled'}`);

        // Toggle active state
        gmModeToggle.classList.toggle('active');
        showNotification(isActive ? '👑 GM Mode disabled' : '👑 GM Mode enabled!');
      });

      debug.log('✅ GM Mode toggle initialized');
    }
  }

  /**
   * What the GM panel shows for a player: health, defences and what's going on.
   */
  function gmSummary(sheet) {
    const wisdomMod = Math.floor(((sheet.attributes?.wisdom ?? 10) - 10) / 2);
    const perception = typeof sheet.skills?.perception === 'number' ? sheet.skills.perception : wisdomMod;
    const names = (list) => (list || []).map((e) => (typeof e === 'string' ? e : e?.name)).filter(Boolean);
    return {
      name: sheet.name,
      race: sheet.race || '',
      class: sheet.class || '',
      level: sheet.level || 0,
      hp: sheet.hitPoints?.current ?? 0,
      maxHp: sheet.hitPoints?.max ?? 0,
      tempHP: sheet.temporaryHP || 0,
      ac: sheet.armorClass ?? 10,
      initiative: sheet.initiative ?? 0,
      passivePerception: sheet.passivePerception ?? 10 + perception,
      speed: sheet.speed ?? 30,
      spellSaveDC: sheet.spellSaveDC || null,
      conditions: [...names(sheet.activeEffects?.debuffs), ...names(sheet.conditions)],
      buffs: names(sheet.activeEffects?.buffs),
      concentrationSpell: sheet.concentrationSpell || null,
      deathSaves: sheet.deathSaves || { successes: 0, failures: 0 },
      inspiration: !!sheet.inspiration,
    };
  }

  /**
   * Initialize Show to GM button: sends a summary of the character to the GM
   * panel through Roll20 chat, base64-encoded between 👑 markers.
   */
  function initShowToGM() {
    const showToGMBtn = document.getElementById('show-to-gm-btn');

    if (showToGMBtn) {
      showToGMBtn.addEventListener('click', () => {
        if (!characterData) {
          showNotification('⚠️ No character data to share', 'warning');
          return;
        }
        try {
          // A short summary: it goes through Roll20 chat, where everyone sees it.
          const json = JSON.stringify({ type: 'ROLLCLOUD_CHARACTER_BROADCAST', character: gmSummary(characterData) });
          const encoded = btoa(unescape(encodeURIComponent(json))); // UTF-8, so any name or text works
          sendToRoll20({ action: 'shareCharacterWithGM', message: `👑[ROLLCLOUD:CHARACTER:${encoded}]👑` });
          showNotification(`👑 ${characterData.name} shared with GM!`, 'success');
        } catch (error) {
          debug.error('❌ Could not share the character with the GM:', error);
          showNotification(`❌ Could not share the character: ${error.message}`, 'error');
        }
      });

      debug.log('✅ Show to GM button initialized in settings');
    } else {
      debug.warn('⚠️ Show to GM button not found in settings');
    }
  }

  // ===== EXPORTS =====

  // Export functions to globalThis
  globalThis.hideGMControls = hideGMControls;
  globalThis.initGMMode = initGMMode;
  globalThis.initShowToGM = initShowToGM;

  debug.log('✅ GM Mode module loaded');

})();
