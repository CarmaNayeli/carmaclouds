/**
 * Messages between the Roll20 page and the extension's own windows (the sheet
 * popup and the status bar), sent with window.postMessage.
 *
 * Any window can post to the Roll20 tab: a frame inside it, or a site that
 * opened it. Its listeners take only what comes from the extension's pages, and
 * messages for those pages name their origin, so nothing else can read them.
 */
const api = () => (typeof browser !== 'undefined' && browser.runtime ? browser : chrome);

/** chrome-extension://<id> or moz-extension://<uuid>. */
export const extensionOrigin = () => new URL(api().runtime.getURL('')).origin;

/** True for a message from one of the extension's own pages. */
export const fromExtension = (event) => !!event && event.origin === extensionOrigin();
