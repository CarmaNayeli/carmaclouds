/** Browser API, logging and HTML escaping shared by the Roll20 script. */
import { debugLog } from '../../common/log.js';

// Browser API polyfill for cross-browser compatibility
export const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

// Debug utility
export const debug = {
  log: (...args) => debugLog('[RollCloud]', ...args),
  warn: (...args) => console.warn('[RollCloud]', ...args),
  error: (...args) => console.error('[RollCloud]', ...args)
};

/**
 * Escape a value for use in HTML text or a quoted attribute. Names, stats and
 * conditions in the GM panel can come from any player via chat, so everything
 * interpolated into that markup must go through this.
 */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}
