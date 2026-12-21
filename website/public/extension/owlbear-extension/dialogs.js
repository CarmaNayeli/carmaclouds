/**
 * Questions asked inside the OwlCloud panel. Browsers can refuse confirm() and
 * prompt() in a page shown inside another site, and Owlbear shows this one that
 * way, so the panel asks for itself.
 *
 * Plain script: loaded after cc-core.js, before popover.js, as window.OwlDialogs.
 */
(function (root) {
  'use strict';

  let closeOpen = null;
  let closeOver = null; // a dialog shown over the open one

  /**
   * Show a dialog. `content` is a list of elements. Returns close(value);
   * `onClose` gets the value, undefined when the player backed out. With `over`
   * it shows on top of the open dialog instead of closing it.
   */
  function open(title, content, { cancel = 'Cancel', onClose = null, over = false } = {}) {
    closeOver?.();
    if (!over) closeOpen?.();
    const { h } = root.CarmaCloudsCore;
    const before = document.activeElement;
    const close = (value) => {
      if ((over ? closeOver : closeOpen) !== close) return;
      if (over) closeOver = null;
      else closeOpen = null;
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
      onClose?.(value);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape' || (!over && closeOver)) return; // the one on top closes first
      event.stopPropagation(); // in Foundry it would close the sheet, too
      close();
    };
    const box = h('div', { class: 'cc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'cc-modal-title', text: title }),
      ...content,
      h('button', { class: 'cc-modal-cancel', text: cancel, onClick: () => close() }));
    const overlay = h('div', { class: 'cc-modal-overlay', onClick: (event) => { if (event.target === overlay) close(); } }, box);
    if (over) closeOver = close;
    else closeOpen = close;
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    (box.querySelector('input') || box.querySelector('button'))?.focus({ preventScroll: true });
    return close;
  }

  const textLines = (text) => root.CarmaCloudsCore.h('div', { class: 'cc-modal-sub', style: 'white-space: pre-line;', text });

  /** Yes or no. */
  function confirm(title, text, yes = 'Yes') {
    return new Promise((resolve) => {
      const { h } = root.CarmaCloudsCore;
      const close = open(title, [
        textLines(text),
        h('div', { class: 'cc-modal-choices' },
          h('button', { class: 'cc-modal-choice cc-modal-use', text: yes, onClick: () => close(true) })),
      ], { onClose: (value) => resolve(value === true) });
    });
  }

  /**
   * A number and what to do with it. `choices`: [{ id, label, kind }]; Enter picks
   * the first. Gives { choice, amount }, or null when the player backed out.
   */
  function amount(title, text, choices, { start = '' } = {}) {
    return new Promise((resolve) => {
      const { h } = root.CarmaCloudsCore;
      const input = h('input', {
        class: 'cc-input cc-modal-number', type: 'number', inputmode: 'numeric', min: '0', step: '1', value: start, 'aria-label': 'Amount', placeholder: 'Amount',
      });
      const pick = (choice) => {
        const n = Math.trunc(Number(input.value));
        if (input.value.trim() === '' || !(n >= 0)) { input.focus(); return; }
        close({ choice: choice.id, amount: n });
      };
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') pick(choices[0]); });
      const close = open(title, [
        textLines(text),
        input,
        h('div', { class: 'cc-modal-choices' }, ...choices.map((choice) => h('button', {
          class: `cc-modal-choice cc-modal-${choice.kind || 'use'}`, text: choice.label, onClick: () => pick(choice),
        }))),
      ], { onClose: (value) => resolve(value || null) });
      input.select();
    });
  }

  root.OwlDialogs = { open, confirm, amount };
})(typeof window !== 'undefined' ? window : globalThis);
