/** What the Roll20 script keeps while the page is open. */
export const state = {
  gmModeEnabled: false,
  silentRollsEnabled: false,
  gmPanel: null,
  combatStarted: false,
  initiativeTracker: {
    combatants: [],
    currentTurnIndex: 0,
    round: 1,
    delayedCombatants: [] // Track combatants who have delayed their turn
  },
  hiddenRolls: [],
  turnHistory: [],
  playerData: {},
  chatObserver: null,
};

// Pop-out sheet windows by character name, to send roll results to.
export const characterPopups = {};
