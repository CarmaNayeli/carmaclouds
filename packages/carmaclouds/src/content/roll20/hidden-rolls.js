/** Rolls the GM keeps hidden until they publish them. */
import { state } from './state.js';
import { debug, esc } from './env.js';
import { postChatMessage } from './chat.js';

/**
 * Update Hidden Rolls Display
 */
export function updateHiddenRollsDisplay() {
  const hiddenRollsList = document.getElementById('hidden-rolls-list');
  if (!hiddenRollsList) return;

  if (state.hiddenRolls.length === 0) {
    hiddenRollsList.innerHTML = '';
    // Show empty state if tab content exists
    const tabContent = state.gmPanel.querySelector('[data-tab="hidden-rolls"]');
    if (tabContent) {
      const emptyState = tabContent.querySelector('div[style*="text-align: center"]');
      if (emptyState) emptyState.style.display = 'block';
    }
    return;
  }

  // Hide empty state
  const tabContent = state.gmPanel.querySelector('[data-tab="hidden-rolls"]');
  if (tabContent) {
    const emptyState = tabContent.querySelector('div[style*="text-align: center"]');
    if (emptyState) emptyState.style.display = 'none';
  }

  hiddenRollsList.innerHTML = state.hiddenRolls.map((roll, index) => `
    <div style="background: #34495e; padding: 12px; border-radius: 8px; border-left: 4px solid #f39c12;">
      <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
        <div style="flex: 1;">
          <div style="font-weight: bold; color: #f39c12; margin-bottom: 4px;">${esc(roll.characterName)}</div>
          <div style="font-size: 0.9em; color: #ccc;">${esc(roll.name)}</div>
          <div style="font-size: 0.85em; color: #888; margin-top: 4px;">${esc(roll.timestamp)}</div>
        </div>
        <div style="font-size: 1.2em; color: #f39c12;">🔒</div>
      </div>
      <div style="background: #2c3e50; padding: 8px; border-radius: 4px; font-family: monospace; font-size: 0.9em; margin-bottom: 10px;">
        ${esc(roll.formula)}
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="reveal-roll-btn" data-roll-id="${esc(roll.id)}" style="flex: 1; padding: 8px; background: #c2185b; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.85em;">
          📢 Publish Roll
        </button>
        <button class="delete-roll-btn" data-roll-id="${esc(roll.id)}" style="padding: 8px 12px; background: #e74c3c; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 0.85em;">
          🗑️
        </button>
      </div>
    </div>
  `).join('');

  // Add event listeners to reveal and delete roll buttons
  const revealRollBtns = hiddenRollsList.querySelectorAll('.reveal-roll-btn');
  const deleteRollBtns = hiddenRollsList.querySelectorAll('.delete-roll-btn');

  revealRollBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const rollId = btn.dataset.rollId;
      revealHiddenRoll(rollId);
    });
  });

  deleteRollBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const rollId = btn.dataset.rollId;
      deleteHiddenRoll(rollId);
    });
  });

  debug.log(`📋 Updated hidden rolls display: ${state.hiddenRolls.length} rolls`);
}

/**
 * Reveal a hidden roll (post it to Roll20 chat)
 */
function revealHiddenRoll(rollId) {
  const rollIndex = state.hiddenRolls.findIndex(r => r.id === rollId);
  if (rollIndex === -1) return;

  const roll = state.hiddenRolls[rollIndex];
  debug.log('🔓 Revealing hidden roll:', roll);

  // Format the message as "GM roll: [Name] rolled [roll name]! **[calculated value]**"
  // Use Roll20's inline roll syntax [[formula]] to evaluate the roll
  const formattedMessage = `GM roll: **${roll.characterName}** rolled ${roll.name}! **[[${roll.formula}]]**`;
  const success = postChatMessage(formattedMessage);

  if (success) {
    debug.log('✅ Hidden roll revealed to Roll20');
    // Remove from hidden rolls
    state.hiddenRolls.splice(rollIndex, 1);
    updateHiddenRollsDisplay();
  } else {
    debug.error('❌ Failed to reveal hidden roll');
  }
}

/**
 * Delete a hidden roll without revealing
 */
function deleteHiddenRoll(rollId) {
  const rollIndex = state.hiddenRolls.findIndex(r => r.id === rollId);
  if (rollIndex === -1) return;

  state.hiddenRolls.splice(rollIndex, 1);
  updateHiddenRollsDisplay();
  debug.log('🗑️ Deleted hidden roll');
}
