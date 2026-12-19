/**
 * What using an action or casting a spell gives the character (a spell slot,
 * sorcery points, temporary HP, its own healing), put on the Roll20 sheet. What
 * that is comes from DiceCloud through the IR; the rules are core's applyGains,
 * which Owlbear uses as well. action-display.js and the spell modules call this
 * once the cost is paid.
 *
 * Plain script: loaded by popup-sheet.html before rollcloud-ir-view.js.
 */
(function () {
  'use strict';

  const core = () => window.CarmaCloudsCore;
  const tell = (text, kind) => { if (typeof showNotification === 'function') showNotification(text, kind); };

  /** The sheet's action or spell as the IR has it, or null. */
  function irOf(entry) {
    const ir = window.sheetIR?.();
    if (!ir || !entry) return null;
    const list = ir.actions.filter((a) => a.active);
    const found = list.find((a) => a.id === entry.id)
      || list.find((a) => a.name.toLowerCase() === (entry.name || '').toLowerCase());
    return found ? { ir, action: found } : null;
  }

  function refresh() {
    if (typeof saveCharacterData === 'function') saveCharacterData();
    if (typeof buildSheet === 'function') buildSheet(characterData);
  }

  /** Roll dice here, so the sheet knows the result, and show it in Roll20's chat. Null: not dice we can roll. */
  function rollHere(label, formula) {
    const text = evaluateMathInFormula(resolveVariablesInFormula(String(formula)));
    const sum = text.replace(/(\d*)d(\d+)/gi, (_, count, sides) => {
      let total = 0;
      for (let i = 0; i < (Number(count) || 1); i++) total += Math.floor(Math.random() * Number(sides)) + 1;
      return `(${total})`;
    });
    if (/[a-z#~{}]/i.test(sum)) return null;
    const total = Math.floor(Number(safeMathEval(sum)));
    if (!Number.isFinite(total)) return null;
    roll(`${label} (${text})`, text, String(total));
    return total;
  }

  async function apply(name, ir, gains, slotLevel) {
    const character = characterData;
    const done = await core().applyGains(character, ir, gains, { slotLevel, roll: (what, formula) => rollHere(`${name} ${what}`, formula) });
    if (!done.length || character !== characterData) return;
    refresh();
    tell(`${name}: ${done.join(', ')}`, 'success');
    sendToRoll20({
      action: 'announceSpell',
      message: `&{template:default} {{name=${character.name}: ${name}}} {{Now=${done.join(', ')}}}`,
      color: character.notificationColor,
    });
  }

  /** Whether a use would take more than there is; says so. */
  function short(entry) {
    const found = irOf(entry);
    const missing = found && core().shortOf(characterData, found.ir, found.action.gains);
    if (missing) tell(`Not enough ${missing} for ${entry.name}`, 'error');
    return !!missing;
  }

  /** The cost is paid: give what the action or spell gives. */
  function give(entry, slotLevel = 0) {
    const found = irOf(entry);
    if (found?.action.gains) apply(entry.name, found.ir, found.action.gains, Number(slotLevel) || 0);
  }

  /** Healing or temporary HP for the character itself. False: not for itself, or not rollable here. */
  function rollSelf(entry, kind, label, formula) {
    const found = irOf(entry);
    const wanted = kind === 'healing' ? /heal/i : /temp/i;
    if (!found?.action.damage.some((d) => d.self && wanted.test(d.type || ''))) return false;
    const total = rollHere(label, formula);
    if (total === null) return false;
    const now = kind === 'healing' ? core().healSelf(characterData, total) : core().giveTempHP(characterData, total);
    refresh();
    tell(`${entry.name}: ${now}`, 'success');
    return true;
  }

  /**
   * An action that does one of several things (which slot comes back): ask, then
   * `pay(costs)` and give it. False when it has nothing to choose.
   */
  function choose(entry, pay) {
    const found = irOf(entry);
    const choices = found?.action.choices;
    if (!choices) return false;
    const { h, mainSlot, currentOf } = core();
    const { ir } = found;
    const close = () => overlay.remove();
    const pick = (choice) => {
      close();
      const costs = choice.consumes ? {
        ...entry,
        resources: { ...entry.resources, attributesConsumed: choice.consumes.map((c) => ({ variableName: c.variableName, quantity: { value: c.amount } })) },
      } : entry;
      if (pay(costs)) apply(entry.name, ir, choice.gains, 0);
    };
    const button = (choice) => {
      const [gain] = choice.gains;
      const pool = gain.makesSlot ? mainSlot(ir, gain.makesSlot) : ir.byVar[gain.stat];
      const now = pool ? currentOf(characterData, ir, pool) : null;
      const cost = (choice.consumes || []).map((c) => `${c.amount} ${ir.byVar[c.variableName]?.name || ''}`.trim()).join(', ');
      return h('button', {
        class: 'cc-modal-choice',
        text: `${choice.label}${pool ? ` (${now}/${pool.total})` : ''}${cost ? `, costs ${cost}` : ''}`,
        // Nothing to gain from a full pool.
        disabled: pool && !gain.makesSlot && !gain.set && now >= pool.total ? true : undefined,
        onClick: () => pick(choice),
      });
    };
    const overlay = h('div', { class: 'cc-modal-overlay', onClick: (e) => { if (e.target === overlay) close(); } },
      h('div', { class: 'cc-modal' },
        h('div', { class: 'cc-modal-title', text: entry.name }),
        h('div', { class: 'cc-modal-choices' }, ...choices.map(button)),
        h('button', { class: 'cc-modal-cancel', text: 'Cancel', onClick: close })));
    document.body.appendChild(overlay);
    return true;
  }

  window.ActionGains = { short, give, rollSelf, choose };
})();
