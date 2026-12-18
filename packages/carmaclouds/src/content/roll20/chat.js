/** Posting to Roll20 chat and formatting rolls for it. */
import { debug } from './env.js';

/**
 * Posts a message to Roll20 chat
 * Uses Firefox-compatible event handling to avoid CSP/security issues
 */
export function postChatMessage(message) {
  try {
    // Find the chat input textarea
    const chatInput = document.querySelector('#textchat-input textarea');
    if (!chatInput) {
      debug.error('Could not find Roll20 chat input textarea (#textchat-input textarea)');
      return false;
    }

    debug.log('Setting chat input value:', message.substring(0, 80) + (message.length > 80 ? '...' : ''));
    chatInput.focus();

    // Use native property descriptor to set value (more compatible with frameworks)
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    ).set;
    nativeInputValueSetter.call(chatInput, message);

    // Firefox-compatible event dispatch using cloneInto if available
    // This properly transfers event options to the page's context
    try {
      if (typeof cloneInto === 'function') {
        // Firefox: Use cloneInto to create events in page context
        const eventInit = cloneInto({ bubbles: true, cancelable: true }, window);
        chatInput.dispatchEvent(new window.wrappedJSObject.Event('input', eventInit));
        chatInput.dispatchEvent(new window.wrappedJSObject.Event('change', eventInit));
      } else {
        // Chrome/other browsers: Standard event dispatch
        chatInput.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
        chatInput.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      }
    } catch (eventError) {
      // If event dispatch fails entirely, log but continue - button click should still work
      debug.warn('Event dispatch encountered an error (non-fatal):', eventError.message);
    }

    // Find and click the send button
    const sendButton = document.querySelector('#textchat-input .btn');
    if (!sendButton) {
      debug.error('Could not find Roll20 chat send button (#textchat-input .btn)');
      return false;
    }

    sendButton.click();
    debug.log('Message posted to Roll20 chat');
    return true;
  } catch (error) {
    debug.error('Error posting to Roll20 chat:', error);
    return false;
  }
}

/** The colored dots that versions before 2.8.13 put in front of names in chat. */
const COLOR_DOT = /^[\u26AA\u26AB\u{1F534}\u{1F535}\u{1F7E0}-\u{1F7E4}]\uFE0F?\s*/u;

/** A chat line or name without the dot an older version may have put there. */
export const withoutColorDot = (text) => (text || '').trim().replace(COLOR_DOT, '');

/**
 * Formats roll data for Roll20 chat display with fancy template
 */
export function formatRollForRoll20(rollData) {
  const { name, formula, characterName, advantage, disadvantage, prerolledResult } = rollData;

  // Handle advantage/disadvantage for d20 rolls
  let rollFormula = formula;
  let rollType = '';

  if ((advantage || disadvantage) && formula.includes('d20')) {
    if (advantage && !disadvantage) {
      rollFormula = formula.replace('1d20', '2d20kh1'); // 2d20 keep highest
      rollType = ' (Advantage)';
    } else if (disadvantage && !advantage) {
      rollFormula = formula.replace('1d20', '2d20kl1'); // 2d20 keep lowest
      rollType = ' (Disadvantage)';
    }
  }

  // Build character display name
  let displayName = name;
  if (characterName && !name.includes(characterName)) {
    displayName = `${characterName} - ${name}`;
  } else {
    displayName = `${name}`;
  }

  // If we have a prerolled result (e.g., from death saves), use it instead of rolling again
  if (prerolledResult !== null && prerolledResult !== undefined) {
    debug.log(`Using prerolled result: ${prerolledResult} instead of rolling ${rollFormula}`);
    return `&{template:default} {{name=${displayName}${rollType}}} {{Roll=${prerolledResult}}}`;
  }

  // Use Roll20's template system with inline rolls for fancy formatting
  // [[formula]] creates an inline roll that Roll20 will calculate
  return `&{template:default} {{name=${displayName}${rollType}}} {{Roll=[[${rollFormula}]]}}`;
}
