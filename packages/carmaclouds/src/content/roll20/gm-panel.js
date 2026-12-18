/** The GM panel: its window, tabs and controls. */
import { characterPopups, state } from './state.js';
import { debug } from './env.js';
import { postChatMessage } from './chat.js';
import { loadPlayerDataFromStorage, startCharacterBroadcastListener, updatePlayerOverviewDisplay } from './players.js';
import { exportTurnHistory } from './turn-history.js';
import { addCombatant, clearAllCombatants, endCombat, nextTurn, prevTurn, startChatMonitoring, startCombat, stopChatMonitoring } from './initiative.js';
 // Store player overview data { characterName: { hp, maxHp, ac, etc } }

/**
 * Create GM Initiative Tracker Panel
 */
function createGMPanel() {
  if (state.gmPanel) return state.gmPanel;

  // Create panel
  state.gmPanel = document.createElement('div');
  state.gmPanel.id = 'gm-panel';
  state.gmPanel.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 500px;
    height: 600px;
    min-width: 400px;
    min-height: 400px;
    max-width: 90vw;
    max-height: 90vh;
    background: #1e1e1e;
    border: 2px solid #FC57F9;
    border-radius: 12px;
    z-index: 999998;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    color: #fff;
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    display: none;
    flex-direction: column;
    overflow: hidden;
    resize: both;
    visibility: visible;
    opacity: 1;
  `;

  // Create tab content containers
  const initiativeTab = document.createElement('div');
  initiativeTab.className = 'gm-tab-content';
  initiativeTab.dataset.tab = 'initiative';
  initiativeTab.style.display = 'block';

  const hiddenRollsTab = document.createElement('div');
  hiddenRollsTab.className = 'gm-tab-content';
  hiddenRollsTab.dataset.tab = 'hidden-rolls';
  hiddenRollsTab.style.display = 'none';

  const playersTab = document.createElement('div');
  playersTab.className = 'gm-tab-content';
  playersTab.dataset.tab = 'players';
  playersTab.style.display = 'none';

  const historyTab = document.createElement('div');
  historyTab.className = 'gm-tab-content';
  historyTab.dataset.tab = 'history';
  historyTab.style.display = 'none';

  // ===== INITIATIVE TAB CONTENT =====
  const controls = document.createElement('div');
  controls.style.cssText = `
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 15px;
  `;
  controls.innerHTML = `
    <button id="start-combat-btn" style="padding: 12px; background: #c2185b; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 1em; grid-column: span 2; box-shadow: 0 2px 8px rgba(39, 174, 96, 0.3);">⚔️ Start Combat</button>
    <button id="prev-turn-btn" style="padding: 8px 12px; background: #3498db; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em; display: none;">← Prev</button>
    <button id="next-turn-btn" style="padding: 8px 12px; background: #FC57F9; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em; display: none;">Next →</button>
    <button id="clear-all-btn" style="padding: 8px 12px; background: #e74c3c; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em; grid-column: span 2;">🗑️ Clear All</button>
  `;

  const roundDisplay = document.createElement('div');
  roundDisplay.id = 'round-display';
  roundDisplay.style.cssText = `
    text-align: center;
    padding: 8px;
    background: #34495e;
    border-radius: 6px;
    margin-bottom: 15px;
    font-weight: bold;
  `;
  roundDisplay.textContent = 'Round 1';

  const initiativeList = document.createElement('div');
  initiativeList.id = 'initiative-list';
  initiativeList.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 15px;
  `;

  const addFormSection = document.createElement('div');
  addFormSection.style.cssText = `
    margin-top: 15px;
    padding-top: 15px;
    border-top: 2px solid #34495e;
  `;

  const addFormHeader = document.createElement('div');
  addFormHeader.style.cssText = `
    cursor: pointer;
    user-select: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px;
    margin-bottom: 10px;
    background: #34495e;
    border-radius: 6px;
    font-weight: bold;
    transition: background 0.2s;
  `;
  addFormHeader.innerHTML = `
    <span>➕ Add Combatant</span>
    <span id="add-form-toggle" style="transition: transform 0.3s; transform: rotate(-90deg);">▼</span>
  `;

  const addForm = document.createElement('div');
  addForm.id = 'add-combatant-form';
  addForm.style.cssText = `
    display: block;
    transition: max-height 0.3s ease-out, opacity 0.3s ease-out;
    overflow: hidden;
    max-height: 0;
    opacity: 0;
  `;
  addForm.innerHTML = `
    <input type="text" id="combatant-name-input" placeholder="Combatant name" style="width: 100%; padding: 8px; margin-bottom: 8px; border: 2px solid #34495e; border-radius: 4px; background: #34495e; color: #fff; font-size: 0.9em;" />
    <input type="number" id="combatant-init-input" placeholder="Initiative" style="width: 100%; padding: 8px; margin-bottom: 8px; border: 2px solid #34495e; border-radius: 4px; background: #34495e; color: #fff; font-size: 0.9em;" />
    <button id="add-combatant-btn" style="width: 100%; padding: 8px 12px; background: #3498db; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold;">➕ Add</button>
  `;

  addFormSection.appendChild(addFormHeader);
  addFormSection.appendChild(addForm);

  // Add End Combat button at bottom
  const endCombatBtn = document.createElement('button');
  endCombatBtn.id = 'end-combat-btn';
  endCombatBtn.style.cssText = `
    padding: 12px;
    background: #e74c3c;
    color: #fff;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-weight: bold;
    font-size: 1em;
    margin-top: 15px;
    box-shadow: 0 2px 8px rgba(231, 76, 60, 0.3);
    display: none;
  `;
  endCombatBtn.textContent = '🛑 End Combat';

  // Add initiative content to initiative tab
  initiativeTab.appendChild(controls);
  initiativeTab.appendChild(roundDisplay);
  initiativeTab.appendChild(initiativeList);
  initiativeTab.appendChild(addFormSection);
  initiativeTab.appendChild(endCombatBtn);

  // ===== HIDDEN ROLLS TAB CONTENT =====
  hiddenRollsTab.innerHTML = `
    <div style="text-align: center; padding: 20px; color: #888;">
      <div style="font-size: 3em; margin-bottom: 10px;">🎲</div>
      <p style="margin: 0;">No hidden rolls yet</p>
      <p style="font-size: 0.85em; margin-top: 8px;">Rolls made while GM Mode is active will appear here</p>
    </div>
    <div id="hidden-rolls-list" style="display: flex; flex-direction: column; gap: 8px;"></div>
  `;

  // ===== PLAYER OVERVIEW TAB CONTENT =====
  playersTab.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
      <h3 style="margin: 0; font-size: 1.2em; color: #FC57F9;">Party Overview</h3>
      <div style="display: flex; gap: 8px;">
        <button id="refresh-players-btn" style="padding: 8px 14px; background: #9b59b6; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 0.95em; font-weight: bold;">🔄 Refresh</button>
      </div>
    </div>
    <div style="text-align: center; padding: 20px; color: #888;">
      <div style="font-size: 3em; margin-bottom: 10px;">👥</div>
      <p style="margin: 0; font-size: 1.1em;">No players tracked yet</p>
      <p style="font-size: 1em; margin-top: 8px;">Players appear here when they press "Show to GM" on their sheet</p>
    </div>
    <div id="player-overview-list" style="display: flex; flex-direction: column; gap: 10px;"></div>
  `;

  // ===== TURN HISTORY TAB CONTENT =====
  historyTab.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
      <h3 style="margin: 0; font-size: 1em; color: #FC57F9;">Last 10 Turns</h3>
      <button id="export-history-btn" style="padding: 6px 12px; background: #3498db; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 0.8em;">📋 Copy</button>
    </div>
    <div id="turn-history-empty-state" style="text-align: center; padding: 20px; color: #888;">
      <div style="font-size: 3em; margin-bottom: 10px;">📜</div>
      <p style="margin: 0;">No turn history yet</p>
      <p style="font-size: 0.85em; margin-top: 8px;">Combat actions will be logged here</p>
    </div>
    <div id="turn-history-list" style="display: flex; flex-direction: column; gap: 8px;"></div>
  `;

  // ===== CREATE HEADER =====
  const header = document.createElement('div');
  header.style.cssText = `
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 15px;
    background: #1e1e1e;
    border-bottom: 2px solid #FC57F9;
    cursor: move;
    user-select: none;
  `;
  header.innerHTML = `
    <div>
      <h2 style="margin: 0; font-size: 1.2em; color: #FC57F9;">👑 GM Panel</h2>
      <div style="display: flex; align-items: center; gap: 15px; margin-top: 8px;">
        <label style="display: flex; align-items: center; gap: 8px; font-size: 0.9em; color: #aaa; cursor: pointer;">
          <input type="checkbox" id="silent-rolls-toggle" style="width: 16px; height: 16px; cursor: pointer;" />
          <span>🔇 Silent Rolls</span>
        </label>
      </div>
    </div>
    <button id="gm-panel-close" style="background: #e74c3c; color: #fff; border: none; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.9em;">✖</button>
  `;

  // ===== CREATE TAB NAVIGATION =====
  const tabNav = document.createElement('div');
  tabNav.style.cssText = `
    display: flex;
    gap: 0;
    background: #1e1e1e;
    border-bottom: 1px solid #34495e;
  `;
  tabNav.innerHTML = `
    <button class="gm-tab-btn" data-tab="initiative" style="flex: 1; padding: 12px; background: #2a2a2a; color: #FC57F9; border: none; border-bottom: 3px solid #FC57F9; cursor: pointer; font-weight: bold; font-size: 0.9em; transition: all 0.2s;">⚔️ Initiative</button>
    <button class="gm-tab-btn" data-tab="history" style="flex: 1; padding: 12px; background: transparent; color: #888; border: none; border-bottom: 3px solid transparent; cursor: pointer; font-weight: bold; font-size: 0.9em; transition: all 0.2s;">📜 History</button>
    <button class="gm-tab-btn" data-tab="hidden-rolls" style="flex: 1; padding: 12px; background: transparent; color: #888; border: none; border-bottom: 3px solid transparent; cursor: pointer; font-weight: bold; font-size: 0.9em; transition: all 0.2s;">🎲 Hidden Rolls</button>
    <button class="gm-tab-btn" data-tab="players" style="flex: 1; padding: 12px; background: transparent; color: #888; border: none; border-bottom: 3px solid transparent; cursor: pointer; font-weight: bold; font-size: 0.9em; transition: all 0.2s;">👥 Players</button>
  `;

  // ===== CREATE CONTENT WRAPPER =====
  const contentWrapper = document.createElement('div');
  contentWrapper.style.cssText = `
    padding: 15px;
    background: #2a2a2a;
    color: #fff;
    border-radius: 0 0 12px 12px;
    overflow-y: auto;
    flex: 1;
  `;

  // Assemble all tabs into content wrapper
  contentWrapper.appendChild(initiativeTab);
  contentWrapper.appendChild(hiddenRollsTab);
  contentWrapper.appendChild(playersTab);
  contentWrapper.appendChild(historyTab);

  // Assemble panel
  state.gmPanel.appendChild(header);
  state.gmPanel.appendChild(tabNav);
  state.gmPanel.appendChild(contentWrapper);
  document.body.appendChild(state.gmPanel);

  // Make draggable
  makeDraggable(state.gmPanel, header);

  // Start listening for character broadcasts
  startCharacterBroadcastListener();

  // Load player data from storage
  loadPlayerDataFromStorage();

  // Attach event listeners
  attachGMPanelListeners();

  debug.log('✅ GM Panel created');
  return state.gmPanel;
}

/**
 * Make element draggable with boundary constraints
 */
function makeDraggable(element, handle) {
  let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
  handle.onmousedown = dragMouseDown;

  function dragMouseDown(e) {
    e.preventDefault();
    pos3 = e.clientX;
    pos4 = e.clientY;
    document.onmouseup = closeDragElement;
    document.onmousemove = elementDrag;
  }

  function elementDrag(e) {
    e.preventDefault();
    pos1 = pos3 - e.clientX;
    pos2 = pos4 - e.clientY;
    pos3 = e.clientX;
    pos4 = e.clientY;

    // Use requestAnimationFrame to avoid forced reflow
    requestAnimationFrame(() => {
      // Read layout properties first (batched reads)
      const offsetTop = element.offsetTop;
      const offsetLeft = element.offsetLeft;
      const offsetWidth = element.offsetWidth;
      const offsetHeight = element.offsetHeight;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      // Calculate new position
      let newTop = offsetTop - pos2;
      let newLeft = offsetLeft - pos1;

      // Apply boundary constraints
      const minTop = 0;
      const minLeft = 0;
      const maxLeft = viewportWidth - offsetWidth;
      const maxTop = viewportHeight - offsetHeight;

      // Constrain within viewport
      newTop = Math.max(minTop, Math.min(newTop, maxTop));
      newLeft = Math.max(minLeft, Math.min(newLeft, maxLeft));

      // Batch all style writes together
      element.style.top = newTop + "px";
      element.style.left = newLeft + "px";
      element.style.right = 'auto';
    });
  }

  function closeDragElement() {
    document.onmouseup = null;
    document.onmousemove = null;
  }
}

/**
 * Attach event listeners to GM panel controls
 */
function attachGMPanelListeners() {
  // Silent rolls toggle
  const silentRollsToggle = document.getElementById('silent-rolls-toggle');
  if (silentRollsToggle) {
    silentRollsToggle.addEventListener('change', (e) => {
      state.silentRollsEnabled = e.target.checked;
      debug.log(`🔇 Silent rolls ${state.silentRollsEnabled ? 'enabled' : 'disabled'}`);
      
      // Update hidden rolls tab description
      const hiddenRollsTab = state.gmPanel.querySelector('[data-tab="hidden-rolls"]');
      if (hiddenRollsTab) {
        const description = hiddenRollsTab.querySelector('p:nth-child(2)');
        if (description) {
          description.textContent = state.silentRollsEnabled 
            ? 'Rolls made while silent rolls is enabled will appear here'
            : 'Rolls made while GM Mode is active will appear here';
        }
      }
    });
  }

  // Tab switching
  const tabButtons = state.gmPanel.querySelectorAll('.gm-tab-btn');
  const tabContents = state.gmPanel.querySelectorAll('.gm-tab-content');

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;

      // Update button styles
      tabButtons.forEach(b => {
        if (b.dataset.tab === targetTab) {
          b.style.background = '#2a2a2a';
          b.style.color = '#FC57F9';
          b.style.borderBottom = '3px solid #FC57F9';
        } else {
          b.style.background = 'transparent';
          b.style.color = '#888';
          b.style.borderBottom = '3px solid transparent';
        }
      });

      // Show target tab content, hide others
      tabContents.forEach(content => {
        content.style.display = content.dataset.tab === targetTab ? 'block' : 'none';
      });

      debug.log(`📑 Switched to GM tab: ${targetTab}`);
    });
  });

  // Close button
  const closeBtn = document.getElementById('gm-panel-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => toggleGMMode(false));
  }

  // Turn controls
  const startCombatBtn = document.getElementById('start-combat-btn');
  const nextBtn = document.getElementById('next-turn-btn');
  const prevBtn = document.getElementById('prev-turn-btn');
  const clearAllBtn = document.getElementById('clear-all-btn');
  const endCombatBtn = document.getElementById('end-combat-btn');

  debug.log('🔍 GM Panel controls found:', {
    startCombatBtn: !!startCombatBtn,
    nextBtn: !!nextBtn,
    prevBtn: !!prevBtn,
    clearAllBtn: !!clearAllBtn,
    endCombatBtn: !!endCombatBtn
  });

  if (startCombatBtn) startCombatBtn.addEventListener('click', startCombat);
  if (nextBtn) nextBtn.addEventListener('click', nextTurn);
  if (prevBtn) prevBtn.addEventListener('click', prevTurn);
  if (clearAllBtn) clearAllBtn.addEventListener('click', clearAllCombatants);
  if (endCombatBtn) endCombatBtn.addEventListener('click', endCombat);

  // Collapsible add form toggle
  const addFormHeader = state.gmPanel.querySelector('div[style*="cursor: pointer"]');
  const addForm = document.getElementById('add-combatant-form');
  const addFormToggle = document.getElementById('add-form-toggle');
  let isFormCollapsed = true; // Start collapsed

  if (addFormHeader && addForm && addFormToggle) {
    addFormHeader.addEventListener('click', () => {
      isFormCollapsed = !isFormCollapsed;
      if (isFormCollapsed) {
        addForm.style.maxHeight = '0';
        addForm.style.opacity = '0';
        addFormToggle.style.transform = 'rotate(-90deg)';
      } else {
        addForm.style.maxHeight = '500px';
        addForm.style.opacity = '1';
        addFormToggle.style.transform = 'rotate(0deg)';
      }
    });
  }

  // Add combatant form
  const addBtn = document.getElementById('add-combatant-btn');
  const nameInput = document.getElementById('combatant-name-input');
  const initInput = document.getElementById('combatant-init-input');

  if (addBtn && nameInput && initInput) {
    addBtn.addEventListener('click', () => {
      const name = nameInput.value.trim();
      const initiative = parseInt(initInput.value);
      if (name && !isNaN(initiative)) {
        addCombatant(name, initiative, 'manual');
        nameInput.value = '';
        initInput.value = '';
      }
    });

    // Enter key to add
    initInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        addBtn.click();
      }
    });
  }

  // Export turn history button
  const exportHistoryBtn = document.getElementById('export-history-btn');
  if (exportHistoryBtn) {
    exportHistoryBtn.addEventListener('click', exportTurnHistory);
  }

  // Import players button
  const refreshPlayersBtn = document.getElementById('refresh-players-btn');
  if (refreshPlayersBtn) {
    refreshPlayersBtn.addEventListener('click', () => {
      updatePlayerOverviewDisplay();
      debug.log('🔄 Refreshed player overview');
    });
  }

  debug.log('✅ GM Panel listeners attached');
}

/**
 * Toggle GM Mode
 */
export function toggleGMMode(enabled) {
  const previousState = state.gmModeEnabled;
  state.gmModeEnabled = enabled !== undefined ? enabled : !state.gmModeEnabled;

  debug.log(`👑 toggleGMMode called with enabled=${enabled}, previousState=${previousState}, newState=${state.gmModeEnabled}`);

  if (!state.gmPanel) {
    debug.log('👑 Creating GM panel...');
    createGMPanel();
  }

  if (!state.gmPanel) {
    debug.error('❌ Failed to create GM panel!');
    return;
  }

  // Use 'flex' not 'block' to maintain flexbox layout
  state.gmPanel.style.display = state.gmModeEnabled ? 'flex' : 'none';

  // Debug: Check if panel is actually visible
  if (state.gmModeEnabled) {
    debug.log('🔍 GM Panel display set to flex');
    debug.log('🔍 GM Panel offsetWidth:', state.gmPanel.offsetWidth);
    debug.log('🔍 GM Panel offsetHeight:', state.gmPanel.offsetHeight);
    debug.log('🔍 GM Panel computed display:', window.getComputedStyle(state.gmPanel).display);
    debug.log('🔍 GM Panel parent:', state.gmPanel.parentElement);
    debug.log('🔍 GM Panel style:', state.gmPanel.style.cssText);

    // Check if panel is in viewport
    const rect = state.gmPanel.getBoundingClientRect();
    debug.log('🔍 GM Panel bounding rect:', rect);
    debug.log('🔍 Is panel in viewport:', rect.width > 0 && rect.height > 0);

    // Force visibility check (especially for Firefox)
    setTimeout(() => {
      debug.log('🔍 Delayed check - GM Panel display:', window.getComputedStyle(state.gmPanel).display);
      debug.log('🔍 Delayed check - GM Panel visible:', state.gmPanel.offsetWidth > 0);

      // Try to force visibility if needed
      if (state.gmPanel.offsetWidth === 0) {
        debug.warn('⚠️ GM Panel has zero width, trying to force visibility...');
        state.gmPanel.style.visibility = 'visible';
        state.gmPanel.style.opacity = '1';
        state.gmPanel.style.display = 'flex';
        // Firefox sometimes needs explicit dimensions
        state.gmPanel.style.width = '500px';
        state.gmPanel.style.height = '600px';
        debug.log('🔍 Forced visibility styles applied');
      }
    }, 100);
  }

  // Visual feedback - enhance glow when active
  if (state.gmModeEnabled) {
    state.gmPanel.style.borderColor = '#FC57F9'; // Cyan border
    state.gmPanel.style.boxShadow = '0 8px 32px rgba(78, 205, 196, 0.6)'; // Enhanced cyan glow when active
  } else {
    state.gmPanel.style.borderColor = '#FC57F9'; // Cyan border
    state.gmPanel.style.boxShadow = '0 8px 32px rgba(0,0,0,0.5)'; // Default shadow
  }

  // Start/stop chat monitoring
  if (state.gmModeEnabled) {
    startChatMonitoring();
  } else {
    stopChatMonitoring();

    // Close all shared character sheet popups when GM panel closes
    // (but NOT the GM's own main character sheet)
    Object.keys(characterPopups).forEach(characterName => {
      const popup = characterPopups[characterName];
      try {
        if (popup && !popup.closed) {
          popup.close();
          debug.log(`🔒 Closed shared character sheet for: ${characterName}`);
        }
      } catch (error) {
        debug.warn(`⚠️ Error closing popup for ${characterName}:`, error);
      }
      delete characterPopups[characterName];
    });
    debug.log('🔒 All shared character sheets closed');
  }

  // Post chat announcement only when state actually changes
  if (previousState !== state.gmModeEnabled) {
    const message = state.gmModeEnabled
      ? '👑 GM Panel is now active'
      : '👑 GM Panel deactivated';

    // Use setTimeout to ensure the chat is ready
    setTimeout(() => {
      postChatMessage(message);
    }, 100);
  }

  debug.log(`👑 GM Mode ${state.gmModeEnabled ? 'enabled' : 'disabled'}`);
}
