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
      debug.error('❌ Could not find Roll20 chat input textarea (#textchat-input textarea)');
      return false;
    }

    debug.log('📝 Setting chat input value:', message.substring(0, 80) + (message.length > 80 ? '...' : ''));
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
      debug.warn('⚠️ Event dispatch encountered an error (non-fatal):', eventError.message);
    }

    // Find and click the send button
    const sendButton = document.querySelector('#textchat-input .btn');
    if (!sendButton) {
      debug.error('❌ Could not find Roll20 chat send button (#textchat-input .btn)');
      return false;
    }

    sendButton.click();
    debug.log('✅ Message posted to Roll20 chat');
    return true;
  } catch (error) {
    debug.error('❌ Error posting to Roll20 chat:', error);
    return false;
  }
}

/**
 * Get color emoji for character notification color (matches popup-sheet getColoredBanner)
 */
export function getColorEmoji(color) {
  const colorEmojiMap = {
    '#3498db': '🔵', // Blue
    '#e74c3c': '🔴', // Red
    '#c2185b': '🟢', // Green
    '#9b59b6': '🟣', // Purple
    '#e67e22': '🟠', // Orange
    '#f1c40f': '🟡', // Yellow
    '#95a5a6': '⚪', // Grey
    '#34495e': '⚫', // Black
    '#8b4513': '🟤'  // Brown
  };
  return colorEmojiMap[color] || '🔵';
}

/**
 * Formats roll data for Roll20 chat display with fancy template
 */
export function formatRollForRoll20(rollData) {
  const { name, formula, characterName, advantage, disadvantage, prerolledResult, color } = rollData;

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

  // Get color emoji for character
  const colorEmoji = color ? getColorEmoji(color) : '';
  const colorPrefix = colorEmoji ? `${colorEmoji} ` : '';

  // Build character display name
  let displayName = name;
  if (characterName && !name.includes(characterName)) {
    displayName = `${colorPrefix}${characterName} - ${name}`;
  } else {
    displayName = `${colorPrefix}${name}`;
  }

  // If we have a prerolled result (e.g., from death saves), use it instead of rolling again
  if (prerolledResult !== null && prerolledResult !== undefined) {
    debug.log(`🎲 Using prerolled result: ${prerolledResult} instead of rolling ${rollFormula}`);
    return `&{template:default} {{name=${displayName}${rollType}}} {{Roll=${prerolledResult}}}`;
  }

  // Use Roll20's template system with inline rolls for fancy formatting
  // [[formula]] creates an inline roll that Roll20 will calculate
  return `&{template:default} {{name=${displayName}${rollType}}} {{Roll=[[${rollFormula}]]}}`;
}
