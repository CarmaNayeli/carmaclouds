/**
 * OwlCloud's standard view: the whole character on one sheet, as DiceCloud
 * describes it (the IR, rendered by @carmaclouds/core), under a bar with what
 * changes in play: HP, death saves, initiative, rests.
 *
 * The tabs above it jump to a section. Settings > Sheet > "Use the old tabs"
 * brings the old layout back; a character without an IR shows there, too.
 *
 * Current values live in the same character object the old tabs use, so both
 * layouts agree and live-state.js saves them.
 *
 * Plain script: loaded before popover.js as window.OwlSheetView.
 */
(function (root) {
  'use strict';

  const VIEW_KEY = 'owlcloud-sheet-view';
  const ABILITIES = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
  const TAB_NAMES = { 'Proficiencies & Defenses': 'Proficiencies', 'Active Effects': 'Effects', 'DiceCloud Notes': 'Notes' };
  const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;

  const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

  /** The saved entry that keeps an action's uses. Spells' uses have none. */
  function usesEntry(character, action) {
    if (action.kind === 'spell') return null;
    const list = action.kind === 'feature' ? character.features : character.actions;
    const entry = (list || []).find((x) => x.id && x.id === action.id) || (list || []).find((x) => sameName(x.name, action.name));
    return entry?.uses?.max > 0 && Number.isFinite(entry.uses.value) ? entry : null;
  }

  const usesOfIn = (character) => (action) => {
    const entry = usesEntry(character, action);
    return entry ? { current: entry.uses.value, max: entry.uses.max } : null;
  };

  /**
   * The items an action uses up (arrows, a diamond) that the table counts, with how
   * many are left: [{ item, amount, left }]. `items` is the host's own count of them,
   * { left(item), set(item, n) }, when it keeps one (Foundry's items); else the sheet keeps it.
   */
  function itemCosts(character, action, items = null) {
    const core = root.CarmaCloudsCore;
    if (character.houseRules?.[action.kind === 'spell' ? 'components' : 'ammo'] === false) return [];
    return (action.itemsConsumed || []).map((c) => {
      const item = (character.ir?.inventory || []).find((i) => i.id === c.itemId);
      return item && c.amount > 0 && { item, amount: c.amount, left: items ? items.left(item) : core.itemLeft(character, item) };
    }).filter(Boolean);
  }

  const shortItem = (costs) => {
    const short = costs.find((c) => c.left < c.amount);
    return short && (short.left <= 0 ? `No ${short.item.name} left` : `Not enough ${short.item.name}: need ${short.amount}, have ${short.left}`);
  };

  /** Take them; says what is left. */
  function spendItems(character, costs, items = null) {
    const core = root.CarmaCloudsCore;
    return costs.map(({ item, amount, left }) => {
      const now = Math.max(0, left - amount);
      if (items) items.set(item, now);
      else core.setItemLeft(character, item, now);
      return `${item.name}: ${now} left`;
    }).join(', ');
  }

  /**
   * What using an action takes: one of its uses and the resources it names. Gives
   * { problem } when something has run out, else { pay } which takes it and says
   * what is left, and give(roll, slotLevel) which puts what it gives the character
   * on the sheet and says what that was. `choice` is one of the action's choices.
   */
  function costOf(character, action, choice = null, items = null) {
    const core = root.CarmaCloudsCore;
    const { ir } = character;
    const usesOf = usesOfIn(character);
    const uses = core.usesNow(character, action, usesOf);
    if (uses && uses.current <= 0) return { problem: `No uses of ${action.name} left` };
    const gains = [...(action.gains || []), ...(choice?.gains || [])];
    const missing = core.shortOf(character, ir, gains);
    if (missing) return { problem: `Not enough ${missing} for ${action.name}` };
    const spends = [];
    for (const c of choice?.consumes || action.consumes || []) {
      const pool = c.amount > 0 && ir.attributes.find((a) => a.variableName === c.variableName && a.active && a.total > 0);
      if (!pool) continue;
      if (core.currentOf(character, ir, pool) < c.amount) return { problem: `Not enough ${pool.name} for ${action.name}` };
      spends.push([pool, c.amount]);
    }
    // An attack's ammunition goes with the attack roll; a spell's components with the casting.
    const things = action.kind === 'spell' || !action.attack ? itemCosts(character, action, items) : [];
    const lacking = shortItem(things);
    if (lacking) return { problem: `${lacking} for ${action.name}` };
    return {
      free: !uses && !spends.length && !things.length,
      pay() {
        const left = [];
        if (uses) {
          const entry = usesEntry(character, action);
          if (entry) entry.uses.value = uses.current - 1;
          else core.keepUses(character, action, uses.current - 1);
          left.push(`${uses.current - 1}/${uses.max} uses left`);
        }
        for (const [pool, amount] of spends) {
          left.push(`${pool.name}: ${core.adjustPool(character, ir, pool.id, -amount)}/${pool.total} left`);
        }
        if (things.length) left.push(spendItems(character, things, items));
        return left.join(', ');
      },
      async give(roll, slotLevel = 0) {
        if (!gains.length) return '';
        const done = await core.applyGains(character, ir, gains, {
          slotLevel,
          roll: async (what, formula) => (await roll(`${action.name} ${what}`, formula, { type: 'healing' }))?.total ?? null,
        });
        return done.join(', ');
      },
    };
  }

  /**
   * What the standard view does with a character during play, apart from where it
   * is shown. FoundCloud's sheet in Foundry uses this, too.
   *
   * `sheet` is what the host does: getCharacter, save, rollD20, rollAndShow,
   * canRoll, cast, say, notify, adjustHP, rollDeathSave, shortRest, longRest,
   * syncSheets. Hosts that start initiative their own way add rollInitiative.
   */
  function createPlay(sheet) {
    const core = () => root.CarmaCloudsCore;
    // Foundry counts items on its own items; Owlbear keeps them with the play state.
    const items = sheet.items || null;
    const costFor = (character, action, choice = null) => costOf(character, action, choice, items);
    const live = (character) => core().withLiveValues(character.ir, character, usesOfIn(character));

    // ---- the bar on top ----

    function initiativeMode(ir) {
      const skill = ir.skills.find((s) => s.variableName === 'initiative' && s.active);
      return { own: skill?.advantage || 0, fail: !!skill?.fail };
    }

    function playBar(character) {
      const { h } = core();
      const { ir } = character;
      const hp = character.hitPoints || {};
      const stat = (label, value, title, onClick) => h(onClick ? 'button' : 'div', { class: `cc-stat${onClick ? ' cc-stat-button' : ''}`, title, onClick },
        h('div', { class: 'cc-stat-label', text: label }),
        h('div', { class: 'cc-stat-value', text: value }));
      const initiative = Number(character.initiative) || 0;
      const mode = initiativeMode(ir);
      const list = (ir.spellLists || []).find((l) => l.spells > 0);
      const allLists = (ir.spellLists || []).filter((l) => l.spells > 0)
        .map((l) => [l.name, l.dc != null && `DC ${l.dc}`, l.attack != null && `attack ${signed(l.attack)}`].filter(Boolean).join(', ')).join('\n');

      const parts = [h('div', { class: 'cc-combat' },
        stat('HP', `${hp.current || 0}/${hp.max || 0}`, 'Damage, healing and temporary HP', sheet.adjustHP),
        character.temporaryHP > 0 ? stat('Temp HP', String(character.temporaryHP), 'Damage, healing and temporary HP', sheet.adjustHP) : null,
        stat('AC', String(character.armorClass || 10)),
        stat('Speed', String(character.speed ?? 30)),
        stat('Init', `${signed(initiative)}${mode.own > 0 ? ' Adv' : mode.own < 0 ? ' Dis' : ''}`, 'Roll initiative', () => (sheet.rollInitiative || ((...how) => sheet.rollD20('Initiative', ...how)))(initiative, mode)),
        stat('Prof', signed(character.proficiencyBonus || 2)),
        list?.dc ? stat('Spell DC', String(list.dc), allLists) : null,
        list?.attack != null ? stat('Spell Atk', signed(list.attack), `Roll a spell attack\n${allLists}`, () => sheet.rollD20('Spell Attack', list.attack, { type: 'action' })) : null,
        sheet.rollDie ? stat('Inspired', character.inspirationDie || 'No', 'A Bardic Inspiration die a bard gave you: the sheet offers it after your next d20 rolls', () => setInspiration(character)) : null)];

      if (hp.max > 0 && !hp.current) {
        const { successes = 0, failures = 0 } = character.deathSaves || {};
        parts.push(h('div', { class: 'cc-combat cc-death-saves' },
          stat('Successes', `${successes}/3`),
          stat('Failures', `${failures}/3`),
          successes < 3 && failures < 3 ? h('button', { class: 'cc-btn cc-btn-attack', text: `Roll Death Save${ir.deathSave?.advantage > 0 ? ' (Adv)' : ir.deathSave?.advantage < 0 ? ' (Dis)' : ''}`, title: (ir.deathSave?.notes || []).join('\n') || undefined, onClick: sheet.rollDeathSave }) : null));
      }
      parts.push(h('div', { class: 'cc-form-buttons cc-rests' },
        h('button', { class: 'cc-btn', text: 'Short Rest', onClick: sheet.shortRest }),
        h('button', { class: 'cc-btn', text: 'Long Rest', onClick: sheet.longRest }),
        h('button', { class: 'cc-btn', text: 'Sync', title: 'Make this character the same on Roll20, Owlbear Rodeo and Foundry', onClick: sheet.syncSheets })));
      return parts;
    }

    /** Note the Bardic Inspiration die a bard gave this character, or take it away. */
    function setInspiration(character) {
      const { h } = core();
      const pick = (die) => {
        close();
        if (die) character.inspirationDie = die;
        else delete character.inspirationDie;
        sheet.save();
      };
      const close = root.OwlDialogs.open('Bardic Inspiration', [
        h('div', { class: 'cc-modal-sub', text: 'Which die did a bard give you? The sheet offers to add it after your next d20 roll.' }),
        h('div', { class: 'cc-modal-choices' },
          ...['d6', 'd8', 'd10', 'd12'].map((die) => h('button', { class: 'cc-modal-choice cc-modal-use', text: die, onClick: () => pick(die) })),
          character.inspirationDie ? h('button', { class: 'cc-modal-choice', text: 'None', onClick: () => pick(null) }) : null),
      ]);
    }

    // ---- using things ----

    /** Which of the action's choices (which slot to recover), or null. */
    function pickChoice(character, action) {
      const { h, mainSlot, currentOf } = core();
      const { ir } = character;
      return new Promise((resolve) => {
        const close = root.OwlDialogs.open(action.name, [h('div', { class: 'cc-modal-choices' }, ...action.choices.map((choice) => {
          const [gain] = choice.gains;
          const pool = gain.makesSlot ? mainSlot(ir, gain.makesSlot) : ir.byVar[gain.stat];
          const now = pool ? currentOf(character, ir, pool) : 0;
          const price = (choice.consumes || []).map((c) => `${c.amount} ${ir.byVar[c.variableName]?.name || ''}`.trim()).join(', ');
          return h('button', {
            class: 'cc-modal-choice cc-modal-use',
            text: `${choice.label}${pool ? ` (${now}/${pool.total})` : ''}${price ? `, costs ${price}` : ''}`,
            // Nothing to gain from a full pool.
            disabled: pool && !gain.makesSlot && !gain.set && now >= pool.total ? true : undefined,
            onClick: () => close(choice),
          });
        }))], { onClose: (choice) => resolve(choice || null) });
      });
    }

    async function use(character, action) {
      const choice = action.choices ? await pickChoice(character, action) : null;
      if (action.choices && (!choice || sheet.getCharacter() !== character)) return false;
      const cost = costFor(character, action, choice);
      if (cost.problem) { sheet.notify(cost.problem, 'ERROR'); return false; }
      const left = cost.pay();
      if (left) sheet.save();
      sheet.notify(`${character.name} uses ${action.name}${left ? ` (${left})` : ''}`);
      await sheet.say(`Uses ${action.name}${left ? ` (${left})` : ''}`, 'action', action.description);
      const given = await cost.give(sheet.rollAndShow);
      if (given) await gave(character, action, given);
      return true;
    }

    /** Save and show what an action gave. */
    async function gave(character, action, text) {
      if (sheet.getCharacter() !== character) return;
      sheet.save();
      sheet.notify(`${action.name}: ${text}`, 'SUCCESS');
      await sheet.say(`${action.name}: ${text}`, 'healing');
    }

    /** Everything an action or spell does, in one dialog that stays open between rolls. */
    function act(action) {
      const character = sheet.getCharacter();
      if (!character?.ir) return;
      const { h, saveText, resolveDamageFormula } = core();
      const spell = action.kind === 'spell' ? action.spell || { level: 0 } : null;
      const needsSlot = !!spell && spell.level > 0 && !spell.castWithoutSpellSlots;
      const slots = needsSlot ? root.OwlLiveState.slotsFor(character, spell.level) : [];
      const still = () => sheet.getCharacter() === character;
      const damage = action.damage || [];
      const uses = core().usesNow(character, action, usesOfIn(character));
      const hasCost = !!uses || !!action.gains || !!action.choices || (action.consumes || []).some((c) => c.amount > 0)
        || (!action.attack && itemCosts(character, action, items).length > 0);

      // One thing to do: do it.
      if (spell && !needsSlot && !action.attack && !damage.length) return sheet.cast(action, null, costFor);
      if (!spell && !action.attack && !damage.length) return use(character, action);
      if (!spell && !hasCost && !damage.length) return attack();
      if (!spell && !hasCost && !action.attack && damage.length === 1) return hurt(damage[0], damage[0].formula);

      function attack() {
        // Each attack shoots one lot of ammunition.
        const ammo = spell ? [] : itemCosts(character, action, items);
        const lacking = shortItem(ammo);
        if (lacking) { sheet.notify(lacking, 'ERROR'); return null; }
        if (ammo.length) {
          const left = spendItems(character, ammo, items);
          sheet.save();
          sheet.notify(`${action.name}: ${left}`);
        }
        return sheet.rollD20(`${action.name} Attack`, action.attack.bonus, { own: action.attack.advantage, fail: action.attack.fail, type: 'action' });
      }
      async function hurt(d, formula) {
        const heals = /heal/i.test(d.type || '');
        const what = heals ? 'Healing' : d.type ? `${d.type[0].toUpperCase()}${d.type.slice(1)} Damage` : 'Damage';
        const result = await sheet.rollAndShow(`${action.name} ${what}`, formula, { type: heals ? 'healing' : 'damage' });
        if (!result || !d.self || !still()) return;
        await gave(character, action, heals ? core().healSelf(character, result.total) : core().giveTempHP(character, result.total));
      }

      let level = slots[0]?.level ?? spell?.level ?? 0;
      const rolls = h('div', { class: 'cc-modal-choices' });
      const note = h('div', { class: 'cc-modal-note', role: 'status' });
      const button = (kind, text, run) => h('button', { class: `cc-modal-choice cc-modal-${kind}`, text, onClick: () => { if (still()) run(); } });
      const showRolls = () => rolls.replaceChildren(
        ...(action.attack ? [button('attack', `Attack ${signed(action.attack.bonus)}${action.attack.advantage > 0 ? ' (Adv)' : action.attack.advantage < 0 ? ' (Dis)' : ''}${action.attack.fail ? ' (Fails)' : ''}`, attack)] : []),
        ...damage.map((d) => {
          const formula = d.scaling ? resolveDamageFormula(d.scaling, level) : d.formula;
          const text = d.type ? `${formula} ${d.type}` : formula;
          return sheet.canRoll(formula)
            ? button('damage', text, () => hurt(d, formula))
            : h('div', { class: 'cc-modal-sub', text: `${text} (depends on the target; roll it by hand)` });
        }));

      const picker = needsSlot ? h('select', { class: 'cc-input', 'aria-label': 'Spell slot' },
        ...slots.map((slot, i) => h('option', { value: String(i), text: `${slot.pact ? 'Pact Magic, level' : 'Level'} ${slot.level} slot (${slot.left} left)` })),
        h('option', { value: '', text: slots.length ? 'No slot (ritual, item)' : 'No slots left: cast without one' })) : null;
      picker?.addEventListener('change', () => {
        level = slots[picker.value]?.level ?? spell.level;
        showRolls();
      });
      const refill = () => slots.forEach((slot, i) => { picker.options[i].textContent = `${slot.pact ? 'Pact Magic, level' : 'Level'} ${slot.level} slot (${character.spellSlots[slot.key]} left)`; });

      const main = spell
        ? button('use', 'Cast', async () => {
          const done = await sheet.cast(action, picker?.value ? slots[picker.value] : null, costFor);
          note.textContent = done || '';
          if (picker) refill();
        })
        : hasCost ? button('use', uses ? `Use (${uses.current}/${uses.max})` : 'Use', async () => {
          if (!await use(character, action)) return;
          const now = core().usesNow(character, action, usesOfIn(character));
          if (now) main.textContent = `Use (${now.current}/${now.max})`;
          note.textContent = 'Used';
        }) : null;
      showRolls();
      const kind = spell ? (spell.level === 0 ? 'Cantrip' : `Level ${spell.level} spell`) : '';
      const about = [kind, saveText(action) && `${saveText(action)} save`].filter(Boolean).join(', ');
      root.OwlDialogs.open(action.name, [
        about ? h('div', { class: 'cc-modal-sub', text: about }) : null,
        picker,
        main ? h('div', { class: 'cc-modal-choices' }, main) : null,
        rolls,
        note,
      ], { cancel: 'Done' });
      return undefined;
    }

    /** What renderCharacterSheet needs to make the sheet's buttons work. */
    const buttons = (character) => ({
      onRoll: (label, modifier, mode) => sheet.rollD20(
        label.replace(/^(STR|DEX|CON|INT|WIS|CHA)\b/, (m) => ABILITIES[m]).replace(/ (check|save)$/, (m) => ` ${m[1].toUpperCase()}${m.slice(2)}`),
        modifier, { own: mode?.advantage, fail: mode?.fail },
      ) && (mode?.notes?.length ? sheet.notify(mode.notes.join(' ')) : null),
      onAct: act,
      onAdjust: (attribute, delta) => {
        core().adjustPool(character, character.ir, attribute.id, delta);
        sheet.save();
      },
    });

    return { live, playBar, act, use, buttons };
  }

  /** OwlCloud's panel. `sheet` is what popover.js does, see createPlay. */
  function create(sheet) {
    const host = document.getElementById('sheet-content');
    const nav = document.querySelector('.tabs-nav');
    const header = document.getElementById('character-header');
    let shown = null; // { character, ir, root, play }
    let view = localStorage.getItem(VIEW_KEY) === 'tabs' ? 'tabs' : 'sheet';

    const core = () => root.CarmaCloudsCore;
    const { live, playBar, use, buttons } = createPlay(sheet);
    const isOn = () => view === 'sheet' && !!(sheet.getCharacter()?.ir || sheet.getCharacter()?.loading);

    // ---- tabs that jump to a section ----

    const jumps = () => [...nav.querySelectorAll('.tab-jump')];
    const mark = (button) => {
      for (const b of jumps()) b.classList.toggle('active', b === button);
      button?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    };

    function makeJumps(sheetRoot) {
      const { h } = core();
      jumps().forEach((b) => b.remove());
      const targets = [['Play', sheetRoot], ...[...sheetRoot.querySelectorAll('.cc-quick-label, .section-header')].map((el) => [el.textContent, el.closest('.cc-quick') || el])];
      for (const [name, target] of targets) {
        const button = h('button', { class: 'tab-button tab-jump', text: TAB_NAMES[name] || name, onClick: () => {
          sheet.showTab('sheet');
          mark(button);
          target.querySelector(':scope > .cc-quick-toggle[aria-expanded="false"]')?.click();
          if (target === sheetRoot) window.scrollTo(0, 0);
          else target.scrollIntoView({ block: 'start' });
        } });
        button.target = target;
        nav.appendChild(button);
      }
      const onSheet = document.getElementById('tab-sheet').classList.contains('active');
      if (onSheet) mark(jumps()[0]);
    }

    /** Header and tabs stay on top while the sheet scrolls under them. */
    function measure() {
      const top = header.offsetHeight;
      document.body.style.setProperty('--sheet-header', `${top}px`);
      document.body.style.setProperty('--sheet-top', `${top + nav.offsetHeight + 4}px`);
    }

    let scrolling = false;
    window.addEventListener('scroll', () => {
      if (scrolling || !document.body.classList.contains('sheet-mode')) return;
      scrolling = true;
      requestAnimationFrame(() => {
        scrolling = false;
        if (!document.getElementById('tab-sheet').classList.contains('active')) return;
        const line = header.offsetHeight + nav.offsetHeight + 12;
        const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        const all = jumps();
        const passed = all.filter((b, i) => i === 0 || b.target.getBoundingClientRect().top <= line);
        // Short last sections never reach the top: leave the clicked one marked.
        if (!atEnd || !all.some((b) => b.classList.contains('active'))) mark(passed.at(-1));
      });
    }, { passive: true });

    // ---- showing it ----

    function render() {
      const character = sheet.getCharacter();
      const on = isOn();
      document.body.classList.toggle('sheet-mode', on);
      if (!on) {
        shown = null;
        host.replaceChildren();
        jumps().forEach((b) => b.remove());
        // Settings stays open; any other tab was the sheet.
        if (document.getElementById('tab-sheet').classList.contains('active')) sheet.showTab(character ? 'stats' : 'settings');
        return;
      }
      const { h } = core();
      if (character.loading) {
        shown = null;
        host.replaceChildren(h('div', { class: 'empty-state', text: `Loading ${character.name || 'character'}...` }));
        return;
      }
      const top = window.scrollY;
      const same = shown?.character.id === character.id;
      const play = h('div', { class: 'cc-play' }, ...playBar(character));
      const body = core().renderCharacterSheet(live(character), {
        sections: { header: false, combat: false },
        ...buttons(character),
        ...(sheet.canChoose(character) ? {
          onSwitch: (toggle, on) => sheet.choose('switch', [toggle.id], on),
          onPrepare: (spells, on) => sheet.choose('prepare', spells.map((s) => s.id), on),
        } : {}),
      });
      const sheetRoot = h('div', { class: 'cc-sheet-host' }, play, body);
      host.replaceChildren(sheetRoot);
      shown = { character, root: body, play };
      makeJumps(sheetRoot);
      for (const name of ['sheet', 'settings']) {
        if (document.getElementById(`tab-${name}`).classList.contains('active')) sheet.showTab(name);
      }
      if (!document.querySelector('.tab-content.active#tab-sheet, .tab-content.active#tab-settings')) sheet.showTab('sheet');
      measure();
      if (same) window.scrollTo(0, top);
    }

    /** Put new current values in place; searches and open details stay as they are. */
    function update() {
      const character = sheet.getCharacter();
      if (!shown || shown.character !== character || !character.ir) return;
      shown.play.replaceChildren(...playBar(character));
      core().updateLiveValues(shown.root, live(character));
    }

    function setView(next) {
      view = next === 'tabs' ? 'tabs' : 'sheet';
      localStorage.setItem(VIEW_KEY, view);
      render();
    }

    window.addEventListener('resize', measure);
    /** popover.js showed a tab: mark where we are. */
    function shownTab(name) {
      if (name === 'sheet') mark(jumps().find((b) => b.classList.contains('active')) || jumps()[0]);
      else mark(null);
      measure();
    }

    /** Use an action as the sheet does (the old tabs call this). */
    const useAction = (action) => use(sheet.getCharacter(), action);

    return { render, update, shownTab, setView, getView: () => view, useAction };
  }

  // ===== Traits that change a d20 after it is rolled, and Wild Magic =====

  const featureNamed = (ir, pattern) => (ir.features || []).some((f) => f.active !== false && pattern.test(f.name || ''))
    || (ir.actions || []).some((a) => a.kind === 'feature' && a.active !== false && pattern.test(a.name || ''));

  /** A bard's Bardic Inspiration die, or null. */
  function bardDie(ir) {
    const sides = Number((ir.attributes || []).find((a) => /^bardic inspiration die$/i.test(String(a.name || '').trim()))?.total);
    if ([6, 8, 10, 12].includes(sides)) return `d${sides}`;
    const level = (ir.classes || []).filter((c) => /\bbard\b/i.test(c.name || '')).reduce((n, c) => n + (Number(c.level) || 0), 0);
    return level >= 15 ? 'd12' : level >= 10 ? 'd10' : level >= 5 ? 'd8' : level >= 1 ? 'd6' : null;
  }

  /** Which of Halfling Luck, Lucky, Elven Accuracy and Wild Magic Surge the character has. */
  function rollTraits(character) {
    const ir = character?.ir;
    if (!ir) return {};
    return {
      halflingLuck: /halfling/i.test(character.race || '') || featureNamed(ir, /halfling luck/i),
      // The Lucky feat's points. A halfling's own "Lucky" trait has none.
      luckPool: (ir.attributes || []).find((a) => a.active && a.total > 0 && /^luck(y)?( points?)?$/i.test(String(a.name || '').trim())) || null,
      elvenAccuracy: featureNamed(ir, /elven accuracy/i),
      // A bard's own uses, and their die by bard level.
      inspirationPool: (ir.attributes || []).find((a) => a.active && a.total > 0 && /^bardic inspiration$/i.test(String(a.name || '').trim())) || null,
      bardDie: bardDie(ir),
      wildMagic: featureNamed(ir, /wild magic surge/i),
    };
  }

  /** The d20s a roll's dice showed. */
  const d20sOf = (groups) => ((groups || []).find((g) => g.sides === 20 || /d20$/i.test(g.diceType || ''))?.dice || [])
    .map((d) => Number(d.value)).filter(Number.isFinite);

  /** The d20 that counts among `dice`, rolled with `mode`. */
  const keptOf = (dice, mode) => (mode === 'advantage' ? Math.max(...dice) : mode === 'disadvantage' ? Math.min(...dice) : dice[0]);

  /**
   * What the character's traits let them do with a d20 they just rolled: a list
   * of { id, name, label, use(newDie) => { dice, kept } }. `roll` is
   * { mode, type, groups }; type 'action' is an attack.
   */
  function offersFor(character, roll) {
    const dice = d20sOf(roll.groups);
    if (!dice.length || !character?.ir) return [];
    const traits = rollTraits(character);
    const kept = keptOf(dice, roll.mode);
    const offers = [];
    if (traits.halflingLuck && kept === 1) {
      offers.push({
        id: 'halfling', name: 'Halfling Luck', label: 'Halfling Luck: reroll the 1',
        about: 'You must use the new roll.',
        use: (die) => {
          const next = [...dice];
          next[next.indexOf(1)] = die;
          return { dice: next, kept: keptOf(next, roll.mode) };
        },
      });
    }
    const luck = traits.luckPool && root.CarmaCloudsCore.currentOf(character, character.ir, traits.luckPool);
    if (luck > 0 && kept <= 10) {
      offers.push({
        id: 'lucky', name: 'Lucky', label: `Lucky: roll another d20 (${luck} ${traits.luckPool.name} left)`,
        about: 'You use whichever d20 is highest.',
        pool: traits.luckPool,
        use: (die) => ({ dice: [...dice, die], kept: Math.max(...dice, die) }),
      });
    }
    // Bardic Inspiration adds a die: one a bard gave this character, or with the
    // house rule a bard's own (offered on a low roll, as Lucky is).
    const held = /^d(6|8|10|12)$/.test(character.inspirationDie || '') ? character.inspirationDie : null;
    if (held) {
      offers.push({ id: 'inspired', name: 'Bardic Inspiration', label: `Bardic Inspiration: add your ${held}`, about: 'The die a bard gave you. It is used up.', adds: held, held: true });
    }
    const own = traits.inspirationPool && traits.bardDie && character.houseRules?.ownInspiration === true
      && root.CarmaCloudsCore.currentOf(character, character.ir, traits.inspirationPool);
    if (!held && own > 0 && kept <= 10) {
      offers.push({ id: 'own-inspiration', name: 'Bardic Inspiration', label: `Bardic Inspiration: add your own ${traits.bardDie} (${own} left)`, about: 'House rule: bards can inspire themselves.', adds: traits.bardDie, pool: traits.inspirationPool });
    }
    if (traits.elvenAccuracy && roll.mode === 'advantage' && roll.type === 'action' && dice.length >= 2) {
      offers.push({
        id: 'elven', name: 'Elven Accuracy', label: 'Elven Accuracy: reroll the lower die',
        about: 'For attacks with Dexterity, Intelligence, Wisdom or Charisma.',
        use: (die) => {
          const next = [...dice];
          next[next.indexOf(Math.min(...dice))] = die;
          return { dice: next, kept: Math.max(...next) };
        },
      });
    }
    return offers;
  }

  /**
   * After a d20 roll: offer what the character's traits allow, and say the new
   * result. `sheet` needs rollDie(formula), say, notify and save. `roll` is
   * { label, bonus, mode, type, groups }.
   */
  async function afterD20(sheet, character, roll) {
    const offers = offersFor(character, roll);
    if (!offers.length || !root.OwlDialogs) return null;
    const { h } = root.CarmaCloudsCore;
    const dice = d20sOf(roll.groups);
    const picked = await new Promise((resolve) => {
      const close = root.OwlDialogs.open('Change this roll?', [
        h('div', { class: 'cc-modal-sub', text: `${roll.label}: the d20 showed ${dice.join(' and ')}.` }),
        h('div', { class: 'cc-modal-choices' }, ...offers.map((offer) => h('button', {
          class: 'cc-modal-choice cc-modal-use', text: offer.label, title: offer.about, onClick: () => close(offer),
        }))),
      ], { cancel: 'Keep it', over: true, onClose: (value) => resolve(value || null) });
    });
    if (!picked || sheet.getCharacter?.() !== character) return null;
    const rolled = await sheet.rollDie(picked.adds ? `1${picked.adds}` : '1d20');
    const die = Number(rolled?.total);
    if (!Number.isFinite(die)) return null;
    if (picked.held) {
      delete character.inspirationDie;
      sheet.save();
    }
    let spent = '';
    if (picked.pool) {
      const left = root.CarmaCloudsCore.adjustPool(character, character.ir, picked.pool.id, -1);
      spent = `, ${picked.pool.name}: ${left}/${picked.pool.total} left`;
      sheet.save();
    }
    const { dice: now, kept } = picked.adds ? { dice, kept: keptOf(dice, roll.mode) } : picked.use(die);
    const total = kept + (Number(roll.bonus) || 0) + (picked.adds ? die : 0);
    const natural = kept === 20 || kept === 1 ? ` (natural ${kept})` : '';
    const text = `${roll.label}: ${total}${natural} after ${picked.name}`;
    sheet.notify(text);
    const what = picked.adds ? `${picked.name}: ${picked.adds} rolled ${die}, added` : `${picked.name}: rolled ${die}\nd20s: ${now.join(', ')}, using ${kept}`;
    await sheet.say(text, roll.type, `${what}${spent}`);
    return { total, kept };
  }

  /** Whether a spell is a sorcerer's: on a sorcerer list, or the character's only class is. */
  function sorcererSpell(character, action) {
    const ir = character.ir;
    const list = (ir.spellLists || []).find((l) => l.id && l.id === action.spell?.list);
    if (list) return /sorcer/i.test(list.name || '');
    return (ir.classes || []).some((c) => /sorcer/i.test(c.name || ''));
  }

  /**
   * After a spell of level 1 or higher: a Wild Magic sorcerer's surge check. The
   * 2014 rules surge on a 1, the 2024 rules on a 20; the DM decides which counts.
   */
  async function afterCast(sheet, character, action, slotLevel) {
    if (!character?.ir || !(slotLevel >= 1) || !rollTraits(character).wildMagic || !sorcererSpell(character, action)) return null;
    const check = Number((await sheet.rollDie('1d20'))?.total);
    if (!Number.isFinite(check)) return null;
    let text = `Wild Magic Surge check: ${check}`;
    let details = 'A surge comes on a 1 under the 2014 rules, or on a 20 under the 2024 rules.';
    if (check === 1 || check === 20) {
      const table = Number((await sheet.rollDie('1d100'))?.total);
      text += `. A surge under the ${check === 1 ? '2014' : '2024'} rules: roll ${table} on the Wild Magic Surge table`;
      details += `\nd100: ${table}`;
    } else {
      text += ', no surge';
    }
    sheet.notify(text, check === 1 || check === 20 ? 'WARNING' : undefined);
    await sheet.say(text, 'roll', details);
    return check;
  }

  root.OwlSheetView = { create, createPlay, usesOfIn, costOf, itemCosts, rollTraits, offersFor, afterD20, afterCast };
})(typeof window !== 'undefined' ? window : globalThis);
