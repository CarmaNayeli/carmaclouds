/**
 * Detailed logs, off unless you ask for them. They can include character data.
 *
 * Turn them on in the console of the page you're looking at, then reload:
 *   localStorage.setItem('carmaclouds_debug', 'on')
 * or, for the background script:
 *   chrome.storage.local.set({ carmaclouds_debug: 'on' })
 *
 * Warnings and errors use console.warn and console.error and always show.
 */
const FLAG = 'carmaclouds_debug';

function readLocal() {
  try {
    return globalThis.localStorage?.getItem(FLAG) === 'on';
  } catch {
    return false; // storage can be blocked, and background workers have none
  }
}

let enabled = readLocal();

try {
  const storage = (globalThis.browser ?? globalThis.chrome)?.storage?.local;
  storage?.get(FLAG)?.then?.((saved) => { if (saved?.[FLAG] === 'on') enabled = true; }, () => {});
} catch {
  // Not an extension page.
}

export function debugLog(...args) {
  if (enabled) console.log(...args);
}
