/** The log of combat turns. */
import { state } from './state.js';
import { debug, esc } from './env.js';
import { postChatMessage } from './chat.js';
import { getCurrentCombatant } from './initiative.js';

/**
 * Log turn action to history
 */
export function logTurnAction(action) {
  const historyEntry = {
    timestamp: new Date().toLocaleTimeString(),
    round: state.initiativeTracker.round,
    turnIndex: state.initiativeTracker.currentTurnIndex,
    combatant: getCurrentCombatant()?.name || 'Unknown',
    ...action
  };

  state.turnHistory.unshift(historyEntry); // Add to beginning
  if (state.turnHistory.length > 10) {
    state.turnHistory = state.turnHistory.slice(0, 10); // Keep only last 10
  }

  updateTurnHistoryDisplay();
  debug.log('📜 Logged turn action:', historyEntry);
}

/**
 * Update Turn History Display
 */
function updateTurnHistoryDisplay() {
  const turnHistoryList = document.getElementById('turn-history-list');
  const emptyState = document.getElementById('turn-history-empty-state');
  if (!turnHistoryList) return;

  if (state.turnHistory.length === 0) {
    turnHistoryList.innerHTML = '';
    // Show empty state
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  // Hide empty state
  if (emptyState) emptyState.style.display = 'none';

  turnHistoryList.innerHTML = state.turnHistory.map((entry, index) => {
    const actionIcon = entry.action === 'attack' ? '⚔️' :
                      entry.action === 'spell' ? '✨' :
                      entry.action === 'damage' ? '💔' :
                      entry.action === 'healing' ? '💚' :
                      entry.action === 'condition' ? '🎯' :
                      entry.action === 'turn' ? '🔄' : '📝';

    return `
      <div style="background: #34495e; padding: 10px; border-radius: 6px; border-left: 4px solid #3498db;">
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 6px;">
          <div>
            <span style="font-weight: bold; color: #FC57F9;">${esc(entry.combatant)}</span>
            <span style="font-size: 0.75em; color: #888; margin-left: 8px;">Round ${esc(entry.round)}</span>
          </div>
          <span style="font-size: 0.75em; color: #888;">${esc(entry.timestamp)}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 8px; font-size: 0.9em;">
          <span style="font-size: 1.2em;">${actionIcon}</span>
          <span style="color: #ccc;">${esc(entry.description)}</span>
        </div>
        ${entry.damage ? `<div style="margin-top: 4px; font-size: 0.85em; color: #e74c3c;">Damage: ${esc(entry.damage)}</div>` : ''}
        ${entry.healing ? `<div style="margin-top: 4px; font-size: 0.85em; color: #c2185b;">Healing: ${esc(entry.healing)}</div>` : ''}
        ${entry.condition ? `<div style="margin-top: 4px; font-size: 0.85em; color: #f39c12;">Condition: ${esc(entry.condition)}</div>` : ''}
      </div>
    `;
  }).join('');

  debug.log(`📜 Updated turn history: ${state.turnHistory.length} entries`);
}

/**
 * Export turn history to clipboard
 */
export function exportTurnHistory() {
  const historyText = state.turnHistory.map(entry => {
    let text = `[Round ${entry.round}] ${entry.combatant} - ${entry.description}`;
    if (entry.damage) text += ` (Damage: ${entry.damage})`;
    if (entry.healing) text += ` (Healing: ${entry.healing})`;
    if (entry.condition) text += ` (Condition: ${entry.condition})`;
    return text;
  }).join('\n');

  navigator.clipboard.writeText(historyText).then(() => {
    postChatMessage('📋 Turn history copied to clipboard');
    debug.log('📋 Turn history exported to clipboard');
  }).catch(err => {
    debug.error('❌ Failed to copy turn history:', err);
  });
}
