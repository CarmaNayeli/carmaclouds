/** Rolls from the sheet: hidden or posted, critical hits, and results sent back to the sheets. */
import { applyPendingCrit, isCriticalHit, isDamageRoll, isResultOf, keptD20 } from '../../common/roll20-rolls.js';
import { characterPopups, state } from './state.js';
import { browserAPI, debug } from './env.js';
import { extensionOrigin } from '../../common/page-messages.js';
import { formatRollForRoll20, postChatMessage } from './chat.js';
import { updateHiddenRollsDisplay } from './hidden-rolls.js';

/**
 * Post a roll to Roll20 chat, or keep it for later when silent rolls are on.
 * After a critical hit the next damage roll gets double dice.
 */
export async function postRoll(request) {
  if (!request?.formula && !request?.message) {
    debug.error('Roll without a formula:', request);
    return { success: false, error: 'No roll data provided' };
  }
  let rollData = request;
  if (isDamageRoll(rollData)) {
    try {
      const { criticalHitPending } = await browserAPI.storage.local.get('criticalHitPending');
      rollData = applyPendingCrit(rollData, criticalHitPending);
      if (criticalHitPending) await browserAPI.storage.local.remove('criticalHitPending');
    } catch (error) {
      debug.warn('Could not check for a critical hit:', error);
    }
  }

  if (state.silentRollsEnabled) {
    const hiddenRoll = {
      id: String(Date.now() + Math.random()), // Text, as the buttons' data-roll-id gives it back
      name: rollData.name,
      formula: rollData.formula,
      characterName: rollData.characterName,
      timestamp: new Date().toLocaleTimeString(),
      result: null, // Will be filled when revealed
      request: rollData, // the whole roll, for its card when it's revealed
    };
    state.hiddenRolls.push(hiddenRoll);
    updateHiddenRollsDisplay();
    return { success: true, hidden: true, roll: hiddenRoll };
  }

  // Some spells and actions come with their own message.
  if (!postChatMessage(rollData.message || formatRollForRoll20(rollData))) {
    return { success: false, error: 'Roll20 chat not ready. Make sure you are in a Roll20 game.' };
  }
  observeNextRollResult(rollData);
  return { success: true };
}

/**
 * Watch Roll20 chat for the result of the roll just posted, to spot critical
 * hits and the natural 1s and 20s that racial traits and feats react to.
 */
function observeNextRollResult(rollData) {
  const chatLog = document.querySelector('#textchat .content');
  if (!chatLog) {
    debug.error('Could not find Roll20 chat log');
    return;
  }

  const observer = new MutationObserver((mutations) => {
    for (const node of mutations.flatMap((mutation) => [...mutation.addedNodes])) {
      const inlineRoll = node.nodeType === Node.ELEMENT_NODE && node.querySelector('.inlinerollresult');
      if (!inlineRoll || !isResultOf(rollData, node.textContent)) continue;
      observer.disconnect();

      const d20 = keptD20(inlineRoll.getAttribute('title') || inlineRoll.getAttribute('original-title'));
      if (!d20) return;
      if (isCriticalHit(rollData, d20)) {
        debug.log(`Critical hit (${d20}): the next damage roll gets double dice`);
        browserAPI.storage.local.set({
          criticalHitPending: {
            timestamp: Date.now(), attackName: rollData.name, critRoll: d20, extraDice: rollData.critExtraDice || 0, critRule: rollData.critRule || 'double',
          }
        });
      }
      if (d20 === 1 || d20 === 20) {
        forwardRollResultToPopups({
          rollResult: (inlineRoll.textContent || '').trim(),
          baseRoll: String(d20),
          rollType: rollData.formula,
          rollName: rollData.name,
          checkRacialTraits: true
        });
      }
      return;
    }
  });
  observer.observe(chatLog, { childList: true, subtree: true });

  // Stop watching if the result never shows up.
  setTimeout(() => observer.disconnect(), 5000);
}
 // Track popup windows by character name

// Forward a roll result to every open character pop-out window so their trait
// checks (Bardic Inspiration, Halfling Luck, racial traits, etc.) can react.
// The chat-roll observer detects the d20 result and calls this directly; the
// pop-out is a separate window only reachable via postMessage, and nothing
// consumes the old runtime 'rollResult' message, so without this the trait
// popups never appear. Also shared by the forwardToPopup message handler.
export function forwardRollResultToPopups(payload) {
  Object.keys(characterPopups).forEach(characterName => {
    const popup = characterPopups[characterName];
    try {
      if (popup && !popup.closed) {
        popup.postMessage({ action: 'rollResult', ...payload }, extensionOrigin());
        debug.log(`Forwarded rollResult to popup for ${characterName}`);
      } else {
        delete characterPopups[characterName];
      }
    } catch (error) {
      debug.warn(`Error forwarding rollResult to popup "${characterName}":`, error);
      delete characterPopups[characterName];
    }
  });
}
