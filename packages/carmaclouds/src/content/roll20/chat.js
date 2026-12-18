/** Posting to Roll20 chat and formatting rolls for it. */
import { debug } from './env.js';
import { oneLine, rollCard } from '../../common/roll20-rolls.js';

/**
 * Posts a message to Roll20 chat
 * Uses Firefox-compatible event handling to avoid CSP/security issues
 */
export function postChatMessage(text) {
  const message = oneLine(text);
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

/** The chat card for a roll (common/roll20-rolls.js). */
export function formatRollForRoll20(rollData) {
  return rollCard(rollData);
}
