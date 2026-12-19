/**
 * The room's shared chat: the last messages, kept in Owlbear's room metadata so
 * everyone sees them, also after a reload.
 *
 * Plain script: loaded before popover.js and chat.js as window.OwlRoomChat.
 */
(function (root) {
  'use strict';

  const KEY = 'com.owlcloud.chat/messages';
  // Owlbear allows 16 kB of room metadata for all extensions together.
  const KEEP = 10;
  const KEEP_MS = 30 * 60 * 1000;
  const MAX_TEXT = 500;
  const MAX_DETAILS = 300;

  const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 3)}...` : text);
  const listOf = (metadata) => (Array.isArray(metadata?.[KEY]) ? metadata[KEY].filter((m) => m && typeof m === 'object') : []);

  /**
   * Sends messages one at a time. The room is read, changed and written back as a
   * whole, so when two players post at once one write replaces the other: look
   * again afterwards and put the message back if it's gone.
   */
  function createSender(OBR, { checkAfterMs = 1500, tries = 3 } = {}) {
    let queue = Promise.resolve();
    const inTurn = (job) => {
      const result = queue.then(job);
      queue = result.catch(() => {});
      return result;
    };

    async function write(message) {
      const messages = listOf(await OBR.room.getMetadata());
      if (messages.some((m) => m.id === message.id)) return true;
      // Pushed out by newer ones, not lost: leave it out.
      if (messages.length >= KEEP && messages.every((m) => m.timestamp > message.timestamp)) return true;
      const recent = messages.filter((m) => m.timestamp > Date.now() - KEEP_MS);
      await OBR.room.setMetadata({ [KEY]: [...recent, message].slice(-KEEP) });
      return false;
    }

    async function makeSure(message, left) {
      if (left <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, checkAfterMs));
      const wasThere = await inTurn(() => write(message));
      if (!wasThere) await makeSure(message, left - 1);
    }

    return async function send({ text, type = 'system', author = null, details = null, playerId = null, themeColor = null }) {
      const message = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        text: shorten(String(text ?? ''), MAX_TEXT),
        type,
        author,
        playerId,
        timestamp: Date.now(),
      };
      if (details) message.details = shorten(String(details), MAX_DETAILS);
      if (themeColor) message.themeColor = themeColor;
      await inTurn(() => write(message));
      makeSure(message, tries).catch((error) => console.warn('Could not check a chat message:', error));
    };
  }

  /**
   * Gives the messages not shown yet. Goes by id, not by time: players' clocks
   * differ, and someone's whose runs behind would never be shown.
   */
  function createReader() {
    let seen = new Set();
    return function unseen(metadata) {
      const messages = listOf(metadata);
      const fresh = messages.filter((m) => !seen.has(m.id));
      if (messages.length) seen = new Set([...seen, ...messages.map((m) => m.id)].slice(-200));
      return fresh;
    };
  }

  root.OwlRoomChat = { createSender, createReader };
})(typeof window !== 'undefined' ? window : globalThis);
