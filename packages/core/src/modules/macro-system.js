/**
 * Macro System Module
 *
 * Handles custom roll macros - creation, storage, execution, and settings UI.
 * Includes the full settings modal with tabs for macros and preferences.
 *
 * Loaded as a plain script (no ES6 modules) to export to globalThis.
 *
 * Functions exported to globalThis:
 * - loadCustomMacros()
 * - saveAllCustomMacros()
 * - addCustomMacro(name, formula, description)
 * - deleteCustomMacro(macroId)
 * - executeMacro(macro)
 * - updateMacrosDisplay()
 * - showSettingsModal()
 * - showAddMacroModal()
 * - updateMacrosDisplayInSettings()
 * - initCustomMacros()
 * - initSettingsButton()
 *
 * State variables exported to globalThis:
 * - customMacros
 */

(function() {
  'use strict';

  // ===== STATE =====

  // Setting to show/hide custom macro buttons on spells
  let showCustomMacroButtons = false;

  let customMacros = [];

/**
 * Load custom macros from storage
 */
async function loadCustomMacros() {
  try {
    const result = await browserAPI.storage.local.get(['customMacros']);
    customMacros = result.customMacros || [];
    debug.log(`Loaded ${customMacros.length} custom macros`);
    updateMacrosDisplay();
  } catch (error) {
    debug.error('Failed to load custom macros:', error);
  }
}

/**
 * Save all custom macros to storage
 */
function saveAllCustomMacros() {
  browserAPI.storage.local.set({ customMacros });
  debug.log(`Saved ${customMacros.length} custom macros`);
}

/**
 * Add a new custom macro
 */
function addCustomMacro(name, formula, description = '') {
  const macro = {
    id: Date.now().toString(),
    name,
    formula,
    description,
    createdAt: Date.now()
  };
  
  customMacros.push(macro);
  saveAllCustomMacros();
  updateMacrosDisplay();
  
  debug.log(`Added custom macro: ${name} (${formula})`);
  return macro;
}

/**
 * Delete a custom macro
 */
function deleteCustomMacro(macroId) {
  customMacros = customMacros.filter(m => m.id !== macroId);
  saveAllCustomMacros();
  updateMacrosDisplay();
  debug.log(`Deleted macro: ${macroId}`);
}

/**
 * Execute a custom macro (roll the formula)
 */
function executeMacro(macro) {
  debug.log(`Executing macro: ${macro.name} (${macro.formula})`);
  
  // Use the existing roll announcement system
  announceAction(
    macro.name,
    macro.formula,
    '',
    macro.description || `Custom macro: ${macro.formula}`
  );
}

/**
 * Update the macros display in the UI
 */
function updateMacrosDisplay() {
  const container = document.getElementById('custom-macros-container');
  if (!container) return;
  
  if (customMacros.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #888; padding: 15px;">No custom macros yet. Click "Add Macro" to create one.</p>';
    return;
  }
  
  container.innerHTML = customMacros.map(macro => {
    // Validate macro properties to prevent undefined display
    const macroName = macro.name || 'Unnamed Macro';
    const macroFormula = macro.formula || '';
    const macroDescription = macro.description || '';
    
    return `
    <div class="macro-item" style="
      background: var(--bg-secondary);
      border: 2px solid var(--border-color);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      transition: all 0.2s;
    ">
      <div style="flex: 1;">
        <div style="font-weight: bold; color: var(--text-primary); margin-bottom: 4px;">
          ${escapeHTML(macroName)}
        </div>
        <div style="font-family: monospace; color: var(--accent-info); font-size: 0.9em; margin-bottom: 4px;">
          ${escapeHTML(macroFormula)}
        </div>
        ${macroDescription ? `<div style="font-size: 0.85em; color: var(--text-secondary);">${escapeHTML(macroDescription)}</div>` : ''}
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="macro-roll-btn" data-macro-id="${escapeHTML(macro.id)}" style="
          background: var(--accent-primary);
          color: white;
          border: none;
          padding: 8px 16px;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
          transition: all 0.2s;
        ">
          Roll
        </button>
        <button class="macro-delete-btn" data-macro-id="${escapeHTML(macro.id)}" style="
          background: var(--accent-danger);
          color: white;
          border: none;
          padding: 8px 12px;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s;
        ">
          Delete
        </button>
      </div>
    </div>
  `;
  }).join('');
  
  // Add event listeners
  container.querySelectorAll('.macro-roll-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const macroId = btn.dataset.macroId;
      const macro = customMacros.find(m => m.id === macroId);
      if (macro) executeMacro(macro);
    });
  });
  
  container.querySelectorAll('.macro-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const macroId = btn.dataset.macroId;
      const macro = customMacros.find(m => m.id === macroId);
      if (macro && confirm(`Delete macro "${macro.name}"?`)) {
        deleteCustomMacro(macroId);
      }
    });
  });
}

/**
 * Show settings modal with tabs
 */
function showSettingsModal() {
  // Remove existing modal if any
  const existingModal = document.getElementById('settings-modal');
  if (existingModal) {
    document.body.removeChild(existingModal);
  }
  
  // This character's house rules, when the sheet can keep them
  const houseRules = window.HouseRules && typeof window.setHouseRules === 'function' ? window.getHouseRules?.() : null;

  const modal = document.createElement('div');
  modal.id = 'settings-modal';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.7);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
  `;
  
  modal.innerHTML = `
    <div style="
      background: var(--bg-secondary);
      border: 2px solid var(--border-color);
      border-radius: 12px;
      max-width: 700px;
      width: 90%;
      max-height: 80vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    ">
      <!-- Header -->
      <div style="
        padding: 20px;
        border-bottom: 2px solid var(--border-color);
        display: flex;
        justify-content: space-between;
        align-items: center;
      ">
        <h3 style="margin: 0; color: var(--text-primary);">Settings</h3>
        <button id="settings-close-btn" style="
          background: var(--accent-danger);
          color: white;
          border: none;
          padding: 6px 12px;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
        ">×</button>
      </div>
      
      <!-- Tabs -->
      <div style="
        display: flex;
        border-bottom: 2px solid var(--border-color);
        background: var(--bg-tertiary);
      ">
        <button class="settings-tab active" data-tab="theme" style="
          flex: 1;
          padding: 12px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-weight: bold;
          color: var(--text-secondary);
          transition: all 0.2s;
        ">Theme</button>
        ${houseRules ? `<button class="settings-tab" data-tab="house" style="
          flex: 1;
          padding: 12px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-weight: bold;
          color: var(--text-secondary);
          transition: all 0.2s;
        ">House Rules</button>` : ''}
        <button class="settings-tab" data-tab="macros" style="
          flex: 1;
          padding: 12px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-weight: bold;
          color: var(--text-secondary);
          transition: all 0.2s;
        ">Custom Macros</button>
        <button class="settings-tab" data-tab="gm" style="
          flex: 1;
          padding: 12px;
          background: transparent;
          border: none;
          cursor: pointer;
          font-weight: bold;
          color: var(--text-secondary);
          transition: all 0.2s;
        ">GM Integration</button>
      </div>
      
      <!-- Content -->
      <div style="
        flex: 1;
        overflow-y: auto;
        padding: 20px;
      ">
        <!-- Theme Tab -->
        <div id="theme-tab-content" class="settings-tab-content">
          <h4 style="margin: 0 0 15px 0; color: var(--text-primary);">Choose Theme</h4>
          <div style="display: flex; gap: 15px; margin-bottom: 20px;">
            <button class="theme-option" data-theme="light" style="
              flex: 1;
              padding: 20px;
              background: var(--bg-primary);
              border: 3px solid var(--border-color);
              border-radius: 8px;
              cursor: pointer;
              transition: all 0.2s;
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 8px;
            ">
              <span style="font-weight: bold; color: var(--text-primary);">Light</span>
            </button>
            <button class="theme-option" data-theme="dark" style="
              flex: 1;
              padding: 20px;
              background: var(--bg-primary);
              border: 3px solid var(--border-color);
              border-radius: 8px;
              cursor: pointer;
              transition: all 0.2s;
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 8px;
            ">
              <span style="font-weight: bold; color: var(--text-primary);">Dark</span>
            </button>
            <button class="theme-option active" data-theme="system" style="
              flex: 1;
              padding: 20px;
              background: var(--bg-primary);
              border: 3px solid var(--accent-primary);
              border-radius: 8px;
              cursor: pointer;
              transition: all 0.2s;
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 8px;
            ">
              <span style="font-weight: bold; color: var(--text-primary);">System</span>
            </button>
          </div>
          <p style="color: var(--text-secondary); font-size: 0.9em; margin: 0;">
            System theme automatically matches your operating system's appearance settings.
          </p>
          ${typeof window.setSheetView === 'function' ? `
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-top: 20px;">
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" id="legacy-sheet-setting" style="width: 18px; height: 18px;" ${window.getSheetView?.() === 'legacy' ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">Use the legacy sheet</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">
              The older card layout. Off shows the standard sheet, laid out from your DiceCloud character.
            </p>
          </div>` : ''}
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-top: 12px;">
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" id="initiative-tracker-setting" style="width: 18px; height: 18px;" ${localStorage.getItem('rollcloudInitiativeTracker') !== 'off' ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">Add initiative to Roll20's Turn Tracker</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">
              Select your token on Roll20 before rolling initiative, and the result goes into the Turn Tracker.
            </p>
          </div>
          ${window.getShareChanges?.() ? `
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-top: 12px;">
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" id="share-changes-setting" style="width: 18px; height: 18px;" ${window.getShareChanges().share ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">Send this sheet's changes to Owlbear Rodeo and Foundry</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">
              For ${escapeHTML(window.getShareChanges().name)} only. On, equipment and edits made here show there too. Off, they see the character as DiceCloud has it.
            </p>
          </div>` : ''}
          ${window.getSwitchSync?.() ? `
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-top: 12px;">
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" id="switch-sync-setting" style="width: 18px; height: 18px;" ${window.getSwitchSync().on ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">Keep switches and prepared spells the same in Owlbear Rodeo and Foundry</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">
              For ${escapeHTML(window.getSwitchSync().name)} only. On, flipping a switch or preparing a spell on one sheet changes the others too, within about ten seconds or when they are next opened. The latest change counts. Foundry has only the prepared spells. This setting is shared by all your sheets.
            </p>
          </div>` : ''}
        </div>
        
        <!-- House Rules Tab -->
        ${houseRules ? `
        <div id="house-tab-content" class="settings-tab-content" style="display: none;">
          <p style="margin: 0 0 15px 0; color: var(--text-secondary); font-size: 0.9em;">
            For ${escapeHTML(houseRules.name)} only, and saved with the character. Each one starts as the rules are written; change what your table plays differently.
          </p>
          ${window.HouseRules.RULES.map((rule) => `
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-bottom: 12px;">
            ${rule.choices ? `
            <label style="display: flex; flex-direction: column; gap: 6px;">
              <span style="color: var(--text-primary); font-weight: bold;">${escapeHTML(rule.label)}</span>
              <select class="house-rule-setting" data-rule="${rule.key}" style="padding: 6px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-primary); color: var(--text-primary);">
                ${rule.choices.map(([value, text]) => `<option value="${value}" ${houseRules.rules[rule.key] === value ? 'selected' : ''}>${escapeHTML(text)}</option>`).join('')}
              </select>
            </label>
            <p style="margin: 8px 0 0 0; color: var(--text-secondary); font-size: 0.85em;">${escapeHTML(rule.help)}</p>` : `
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" class="house-rule-setting" data-rule="${rule.key}" style="width: 18px; height: 18px;" ${houseRules.rules[rule.key] ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">${escapeHTML(rule.label)}</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">${escapeHTML(rule.help)}</p>`}
          </div>`).join('')}
        </div>` : ''}

        <!-- Macros Tab -->
        <div id="macros-tab-content" class="settings-tab-content" style="display: none;">
          <!-- Setting: Show gear buttons on spells -->
          <div style="background: var(--bg-tertiary); padding: 12px; border-radius: 8px; margin-bottom: 15px;">
            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
              <input type="checkbox" id="show-macro-buttons-setting" style="width: 18px; height: 18px;" ${showCustomMacroButtons ? 'checked' : ''}>
              <span style="color: var(--text-primary); font-weight: bold;">Show Macro buttons on spells</span>
            </label>
            <p style="margin: 8px 0 0 28px; color: var(--text-secondary); font-size: 0.85em;">
              When enabled, shows a gear button on each spell to configure custom Roll20 macros.
            </p>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
            <h4 style="margin: 0; color: var(--text-primary);">Your Custom Macros</h4>
            <button id="add-macro-btn-settings" style="
              padding: 8px 16px;
              background: var(--accent-primary);
              color: white;
              border: none;
              border-radius: 6px;
              cursor: pointer;
              font-weight: bold;
            ">Add Macro</button>
          </div>
          <div id="custom-macros-container-settings"></div>
        </div>
        
        <!-- GM Integration Tab -->
        <div id="gm-tab-content" class="settings-tab-content" style="display: none;">
          <h4 style="margin: 0 0 15px 0; color: var(--text-primary);">GM Integration</h4>


          <div style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px; margin-bottom: 20px;">
            <h5 style="margin: 0 0 10px 0; color: var(--text-primary);">Share Character with GM</h5>
            <p style="margin: 0 0 15px 0; color: var(--text-secondary); font-size: 0.9em;">
              Share your complete character sheet with the Game Master. This sends all your character data including abilities, skills, actions, spells, and equipment.
            </p>
            <button id="show-to-gm-btn" class="show-to-gm-btn" style="
              background: linear-gradient(135deg, #f39c12 0%, #e67e22 100%);
              color: white;
              border: none;
              border-radius: 8px;
              padding: 12px 24px;
              font-size: 1em;
              font-weight: bold;
              cursor: pointer;
              transition: all 0.3s ease;
              box-shadow: 0 2px 4px rgba(0,0,0,0.2);
              width: 100%;
            ">
              Share Character with GM
            </button>
          </div>
          
          <div style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px; margin-bottom: 20px;">
            <h5 style="margin: 0 0 10px 0; color: var(--text-primary);">How It Works</h5>
            <ul style="margin: 0; padding-left: 20px; color: var(--text-secondary); font-size: 0.9em;">
              <li>Click the button above to share your character</li>
              <li>Your character data appears in the Roll20 chat</li>
              <li>The GM receives your complete character sheet</li>
              <li>GM can view your stats, actions, and spells</li>
              <li>Helps GM track party composition and abilities</li>
            </ul>
          </div>
          
          <div style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px;">
            <h5 style="margin: 0 0 10px 0; color: var(--text-primary);">Privacy Note</h5>
            <p style="margin: 0; color: var(--text-secondary); font-size: 0.9em;">
              Only share character data when requested by your GM. The shared data includes your complete character sheet for game management purposes.
            </p>
          </div>
        </div>
      </div>
    </div>
  `;
  
  document.body.appendChild(modal);
  
  // Set up tab switching
  modal.querySelectorAll('.settings-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      
      // Update tab buttons
      modal.querySelectorAll('.settings-tab').forEach(t => {
        t.classList.remove('active');
        t.style.color = 'var(--text-secondary)';
        t.style.background = 'transparent';
      });
      tab.classList.add('active');
      tab.style.color = 'var(--text-primary)';
      tab.style.background = 'var(--bg-secondary)';
      
      // Update content
      modal.querySelectorAll('.settings-tab-content').forEach(content => {
        content.style.display = 'none';
      });
      modal.querySelector(`#${tabName}-tab-content`).style.display = 'block';
    });
  });
  
  // Set up theme options
  const currentTheme = typeof ThemeManager !== 'undefined' ? ThemeManager.getCurrentTheme() : 'light';
  modal.querySelectorAll('.theme-option').forEach(option => {
    if (option.dataset.theme === currentTheme) {
      option.style.borderColor = 'var(--accent-primary)';
      option.classList.add('active');
    }
    
    option.addEventListener('click', () => {
      const theme = option.dataset.theme;
      if (typeof ThemeManager !== 'undefined') {
        ThemeManager.setTheme(theme);
      }
      
      // Update active state
      modal.querySelectorAll('.theme-option').forEach(opt => {
        opt.style.borderColor = 'var(--border-color)';
        opt.classList.remove('active');
      });
      option.style.borderColor = 'var(--accent-primary)';
      option.classList.add('active');
    });
  });

  // Set up GM share button
  const showToGMBtn = modal.querySelector('#show-to-gm-btn');
  if (showToGMBtn) {
    showToGMBtn.addEventListener('click', () => {
      // Call the global shareCharacterWithGM function if it exists
      if (typeof shareCharacterWithGM === 'function') {
        shareCharacterWithGM();
        // Close the settings modal after sharing
        document.body.removeChild(modal);
      } else {
        debug.error('shareCharacterWithGM function not available');
      }
    });
  }
  
  // Load macros into settings
  updateMacrosDisplayInSettings();
  
  // Initialize Show to GM button in settings
  initShowToGM();


  // Set up add macro button
  modal.querySelector('#add-macro-btn-settings').addEventListener('click', () => {
    showAddMacroModal();
  });

  // Set up show macro buttons checkbox
  const macroButtonsCheckbox = modal.querySelector('#show-macro-buttons-setting');
  if (macroButtonsCheckbox) {
    macroButtonsCheckbox.addEventListener('change', (e) => {
      showCustomMacroButtons = e.target.checked;
      localStorage.setItem('showCustomMacroButtons', showCustomMacroButtons ? 'true' : 'false');
      debug.log(`Custom macro buttons ${showCustomMacroButtons ? 'enabled' : 'disabled'}`);
      // Rebuild spells to show/hide gear buttons
      rebuildSpells();
    });
  }

  // House rules: save them all together; put the control back if that fails
  const houseInputs = [...modal.querySelectorAll('.house-rule-setting')];
  const houseValues = () => Object.fromEntries(houseInputs.map((input) => [input.dataset.rule, input.type === 'checkbox' ? input.checked : input.value]));
  houseInputs.forEach((input) => {
    input.addEventListener('change', async () => {
      const before = window.getHouseRules?.()?.rules || {};
      if (await window.setHouseRules(houseValues())) {
        if (typeof buildSheet === 'function') buildSheet(characterData); // coin weight shows on the inventory
        return;
      }
      const old = before[input.dataset.rule];
      if (input.type === 'checkbox') input.checked = !!old;
      else input.value = old;
    });
  });

  const trackerCheckbox = modal.querySelector('#initiative-tracker-setting');
  if (trackerCheckbox) {
    trackerCheckbox.addEventListener('change', (e) => {
      localStorage.setItem('rollcloudInitiativeTracker', e.target.checked ? 'on' : 'off');
    });
  }

  const shareCheckbox = modal.querySelector('#share-changes-setting');
  if (shareCheckbox) {
    shareCheckbox.addEventListener('change', async (e) => {
      const want = e.target.checked;
      if (!(await window.setShareChanges(want))) e.target.checked = !want;
    });
  }

  const syncCheckbox = modal.querySelector('#switch-sync-setting');
  if (syncCheckbox) {
    syncCheckbox.addEventListener('change', async (e) => {
      const want = e.target.checked;
      if (!(await window.setSwitchSync(want))) e.target.checked = !want;
    });
  }

  const legacySheetCheckbox = modal.querySelector('#legacy-sheet-setting');
  if (legacySheetCheckbox) {
    legacySheetCheckbox.addEventListener('change', (e) => {
      window.setSheetView(e.target.checked ? 'legacy' : 'ir');
    });
  }

  // Close button
  modal.querySelector('#settings-close-btn').addEventListener('click', () => {
    document.body.removeChild(modal);
  });
  
  // Close on background click
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      document.body.removeChild(modal);
    }
  });
}

/**
 * Show add macro modal (simplified version for settings)
 */
function showAddMacroModal() {
  const modal = document.createElement('div');
  modal.id = 'add-macro-modal';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10001;
  `;
  
  modal.innerHTML = `
    <div style="
      background: var(--bg-secondary);
      border: 2px solid var(--border-color);
      border-radius: 12px;
      padding: 24px;
      max-width: 500px;
      width: 90%;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    ">
      <h3 style="margin: 0 0 20px 0; color: var(--text-primary);">Add Custom Macro</h3>
      
      <div style="margin-bottom: 16px;">
        <label style="display: block; margin-bottom: 6px; font-weight: bold; color: var(--text-primary);">
          Macro Name
        </label>
        <input type="text" id="macro-name-input" placeholder="e.g., Sneak Attack" style="
          width: 100%;
          padding: 10px;
          border: 2px solid var(--border-color);
          border-radius: 6px;
          font-size: 14px;
          background: var(--bg-primary);
          color: var(--text-primary);
        ">
      </div>
      
      <div style="margin-bottom: 16px;">
        <label style="display: block; margin-bottom: 6px; font-weight: bold; color: var(--text-primary);">
          Roll Formula
        </label>
        <input type="text" id="macro-formula-input" placeholder="e.g., 3d6" style="
          width: 100%;
          padding: 10px;
          border: 2px solid var(--border-color);
          border-radius: 6px;
          font-size: 14px;
          font-family: monospace;
          background: var(--bg-primary);
          color: var(--text-primary);
        ">
        <small style="color: var(--text-secondary); font-size: 0.85em;">
          Examples: 1d20+5, 2d6+3, 8d6, 1d20+dexterity.modifier
        </small>
      </div>
      
      <div style="margin-bottom: 20px;">
        <label style="display: block; margin-bottom: 6px; font-weight: bold; color: var(--text-primary);">
          Description (optional)
        </label>
        <input type="text" id="macro-description-input" placeholder="e.g., Extra damage on hit" style="
          width: 100%;
          padding: 10px;
          border: 2px solid var(--border-color);
          border-radius: 6px;
          font-size: 14px;
          background: var(--bg-primary);
          color: var(--text-primary);
        ">
      </div>
      
      <div style="display: flex; gap: 10px; justify-content: flex-end;">
        <button id="macro-cancel-btn" style="
          padding: 10px 20px;
          background: var(--bg-tertiary);
          color: var(--text-primary);
          border: 2px solid var(--border-color);
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
        ">
          Cancel
        </button>
        <button id="macro-save-btn" style="
          padding: 10px 20px;
          background: var(--accent-primary);
          color: white;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
        ">
          Save Macro
        </button>
      </div>
    </div>
  `;
  
  document.body.appendChild(modal);
  
  document.getElementById('macro-name-input').focus();
  
  document.getElementById('macro-cancel-btn').addEventListener('click', () => {
    document.body.removeChild(modal);
  });
  
  document.getElementById('macro-save-btn').addEventListener('click', () => {
    const name = document.getElementById('macro-name-input').value.trim();
    const formula = document.getElementById('macro-formula-input').value.trim();
    const description = document.getElementById('macro-description-input').value.trim();
    
    if (!name || !formula) {
      alert('Please enter both a name and formula for the macro.');
      return;
    }
    
    addCustomMacro(name, formula, description);
    document.body.removeChild(modal);
    updateMacrosDisplayInSettings();
  });
  
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      document.body.removeChild(modal);
    }
  });
}

/**
 * Update macros display in settings modal
 */
function updateMacrosDisplayInSettings() {
  const container = document.getElementById('custom-macros-container-settings');
  if (!container) return;
  
  if (customMacros.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: #888; padding: 15px;">No custom macros yet. Click "Add Macro" to create one.</p>';
    return;
  }
  
  container.innerHTML = customMacros.map(macro => `
    <div class="macro-item" style="
      background: var(--bg-primary);
      border: 2px solid var(--border-color);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      transition: all 0.2s;
    ">
      <div style="flex: 1;">
        <div style="font-weight: bold; color: var(--text-primary); margin-bottom: 4px;">
          ${escapeHTML(macro.name)}
        </div>
        <div style="font-family: monospace; color: var(--accent-info); font-size: 0.9em; margin-bottom: 4px;">
          ${escapeHTML(macro.formula)}
        </div>
        ${macro.description ? `<div style="font-size: 0.85em; color: var(--text-secondary);">${escapeHTML(macro.description)}</div>` : ''}
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="macro-roll-btn" data-macro-id="${escapeHTML(macro.id)}" style="
          background: var(--accent-primary);
          color: white;
          border: none;
          padding: 8px 16px;
          border-radius: 6px;
          cursor: pointer;
          font-weight: bold;
          transition: all 0.2s;
        ">
          Roll
        </button>
        <button class="macro-delete-btn" data-macro-id="${escapeHTML(macro.id)}" style="
          background: var(--accent-danger);
          color: white;
          border: none;
          padding: 8px 12px;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s;
        ">
          Delete
        </button>
      </div>
    </div>
  `).join('');
  
  container.querySelectorAll('.macro-roll-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const macroId = btn.dataset.macroId;
      const macro = customMacros.find(m => m.id === macroId);
      if (macro) {
        executeMacro(macro);
        // Close settings modal after rolling
        const settingsModal = document.getElementById('settings-modal');
        if (settingsModal) {
          document.body.removeChild(settingsModal);
        }
      }
    });
  });
  
  container.querySelectorAll('.macro-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const macroId = btn.dataset.macroId;
      const macro = customMacros.find(m => m.id === macroId);
      if (macro && confirm(`Delete macro "${macro.name}"?`)) {
        deleteCustomMacro(macroId);
        updateMacrosDisplayInSettings();
      }
    });
  });
}

/**
 * Initialize custom macros system
 */
function initCustomMacros() {
  loadCustomMacros();

  // Load custom macro button setting (default: disabled)
  const savedSetting = localStorage.getItem('showCustomMacroButtons');
  showCustomMacroButtons = savedSetting === 'true';
  debug.log(`Custom macro buttons setting: ${showCustomMacroButtons ? 'enabled' : 'disabled'}`);

  debug.log('Custom macros system initialized');
}

/**
 * Initialize settings button
 */
function initSettingsButton() {
  const settingsBtn = document.getElementById('settings-btn');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', showSettingsModal);
    debug.log('Settings button initialized');
  }
}

  // ===== EXPORTS =====

  // Export functions to globalThis
  globalThis.loadCustomMacros = loadCustomMacros;
  globalThis.saveAllCustomMacros = saveAllCustomMacros;
  globalThis.addCustomMacro = addCustomMacro;
  globalThis.deleteCustomMacro = deleteCustomMacro;
  globalThis.executeMacro = executeMacro;
  globalThis.updateMacrosDisplay = updateMacrosDisplay;
  globalThis.showSettingsModal = showSettingsModal;
  globalThis.showAddMacroModal = showAddMacroModal;
  globalThis.updateMacrosDisplayInSettings = updateMacrosDisplayInSettings;
  globalThis.initCustomMacros = initCustomMacros;
  globalThis.initSettingsButton = initSettingsButton;

  // Export state variables to globalThis
  globalThis.customMacros = customMacros;
  globalThis.showCustomMacroButtons = showCustomMacroButtons;

  debug.log('Macro System module loaded');

})();
