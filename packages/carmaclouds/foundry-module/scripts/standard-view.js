/**
 * The sheet's standard view: the whole character as DiceCloud describes it, the
 * same one the Roll20 and Owlbear sheets show, with Foundry's dice, chat, rests
 * and combat tracker behind its buttons.
 *
 * The actor has the current values. They are read into a sheet object
 * (cc-core.js, sheetOf), the shared rules change that, and what changed goes
 * back to the actor.
 */
import { irOf } from './stored-ir.js';

const escape = (text) => foundry.utils.escapeHTML?.(String(text)) ?? String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const signed = (n) => `${n >= 0 ? '+' : ''}${n}`;

export class StandardView {
  constructor(actor, core, { onPortrait, onColor } = {}) {
    this.actor = actor;
    this.core = core;
    this.onPortrait = onPortrait;
    this.onColor = onColor;
    this.advantage = 'normal';
    this.character = null;
    this.writing = 0;
    const { h } = core;
    this.el = h('div', { class: 'cc-view' });
    // Inside Foundry's form a button would send it, and a search would save it.
    this.el.addEventListener('click', (event) => { if (event.target.closest('button')) event.preventDefault(); });
    for (const kind of ['change', 'input', 'submit']) this.el.addEventListener(kind, (event) => event.stopPropagation());
    this.el.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault(); });
    this.play = core.rules.createPlay({
      getCharacter: () => this.character,
      save: () => this.save(),
      rollD20: (...args) => this.rollD20(...args),
      rollInitiative: (...args) => this.rollInitiative(...args),
      rollAndShow: (...args) => this.rollAndShow(...args),
      canRoll: (formula) => !!core.dice.parse(formula),
      cast: (...args) => this.cast(...args),
      say: (text, type, details) => this.say(text, details),
      notify: (text, kind) => this.notify(text, kind),
      adjustHP: () => this.adjustHP(),
      rollDeathSave: () => this.rollDeathSave(),
      syncSheets: () => game.foundcloud?.playSync?.sync(this.actor),
      shortRest: () => this.rest('short'),
      longRest: () => this.rest('long'),
      items: {
        left: (item) => this.itemHere(item)?.system.quantity ?? window.CarmaCloudsCore.itemLeft(this.character, item),
        set: (item, left) => {
          const here = this.itemHere(item);
          if (here) here.update({ 'system.quantity': left }).catch((error) => console.warn('FoundCloud: could not change', item.name, error));
          else window.CarmaCloudsCore.setItemLeft(this.character, item, left);
        },
      },
    });
  }

  /** The Foundry item made from one of DiceCloud's, if items were imported. */
  itemHere(item) {
    return [...this.actor.items].find((i) => i.flags?.foundcloud?.id === item.id) || null;
  }

  // ---- what the rules need from Foundry ----

  /** Chat already says what was used and rolled, so only problems and notes are shown on top. */
  notify(text, kind) {
    if (kind === 'ERROR') ui.notifications.error(text);
    else if (kind === 'WARNING') ui.notifications.warn(text);
  }

  async say(text, details = '') {
    const body = details ? `<div style="white-space: pre-line;">${escape(details)}</div>` : '';
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), content: `<p><strong>${escape(text)}</strong></p>${body}` });
  }

  /** The mode picked on the sheet with the one the character's effects give. Both at once cancel out. */
  modeFor(own = 0) {
    const picked = { advantage: 1, disadvantage: -1 }[this.advantage] || 0;
    const sign = Math.sign(Number(own) || 0);
    return { '1': 'advantage', '-1': 'disadvantage' }[picked && sign && picked !== sign ? 0 : picked || sign] || 'normal';
  }

  async rollAndShow(label, formula, { mode = 'normal', fail = false, outcome = null } = {}) {
    const parsed = this.core.dice.parse(formula);
    if (!parsed) {
      ui.notifications.warn(`${label} can't be rolled here: ${formula}`);
      return null;
    }
    const roll = new Roll(parsed.notation || String(formula).replace(/\bmath\./g, ''));
    await roll.evaluate(...(game.release.generation < 12 ? [{ async: true }] : []));
    const about = [
      label, mode === 'normal' ? '' : `with ${mode}`, fail ? 'fails automatically' : '', outcome ? outcome(roll.total) : '',
    ].filter(Boolean).join(', ');
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), flavor: escape(about) });
    return { total: roll.total };
  }

  rollD20(label, modifier = 0, { own = 0, fail = false } = {}) {
    const bonus = Math.trunc(Number(modifier)) || 0;
    const mode = this.modeFor(own);
    const die = { advantage: '2d20kh1', disadvantage: '2d20kl1', normal: '1d20' }[mode];
    return this.rollAndShow(`${label} (${signed(bonus)})`, `${die}${bonus ? signed(bonus) : ''}`, { mode, fail });
  }

  /** Also puts it in the combat tracker, when the character is in a fight. */
  async rollInitiative(modifier, mode) {
    const result = await this.rollD20('Initiative', modifier, mode);
    const own = [...(game.combat?.combatants || [])].filter((c) => c.actor?.id === this.actor.id);
    for (const combatant of result ? own : []) await game.combat.setInitiative(combatant.id, result.total);
    return result;
  }

  async cast(action, slot, costOf) {
    const { character } = this;
    const cost = costOf(character, action);
    const left = () => character.spellSlots?.[slot.key] || 0;
    const problem = cost.problem || (slot && left() <= 0 ? 'No slots of that level left' : '');
    if (problem) {
      ui.notifications.error(problem);
      return problem;
    }
    const level = action.spell?.level || 0;
    const levelText = level === 0 ? 'Cantrip' : slot && slot.level > level ? `Level ${level} spell at level ${slot.level}` : `Level ${level} spell`;
    if (slot) character.spellSlots[slot.key] -= 1;
    const taken = [slot && `${slot.pact ? 'Pact Magic' : `Level ${slot.level}`} slot used, ${left()} left`, cost.pay()].filter(Boolean).join(', ');
    if (taken) this.save();
    const save = window.CarmaCloudsCore.saveText(action);
    await this.say(`Casts ${action.name}`, [levelText, taken, save && `Save: ${save}`, action.description && `\n${action.description}`].filter(Boolean).join('\n'));
    const given = await cost.give((...args) => this.rollAndShow(...args), slot?.level || level);
    if (given) {
      this.save();
      await this.say(`${action.name}: ${given}`);
    }
    return [taken || 'Cast', given].filter(Boolean).join(', ');
  }

  async adjustHP() {
    const { character } = this;
    const hp = character.hitPoints;
    const answer = await this.core.dialogs.amount('Hit Points', `${hp.current}/${hp.max}${character.temporaryHP ? ` (+${character.temporaryHP} temporary)` : ''}`, [
      { id: 'damage', label: 'Take damage', kind: 'attack' },
      { id: 'heal', label: 'Heal' },
      { id: 'temp', label: 'Set temporary HP' },
    ]);
    if (!answer) return;
    if (answer.choice === 'temp') character.temporaryHP = answer.amount;
    else this.core.state.changeHP(character, answer.choice === 'damage' ? -answer.amount : answer.amount);
    this.save();
  }

  async rollDeathSave() {
    const { character } = this;
    const own = character.ir.deathSave || {};
    const mode = this.modeFor(own.advantage);
    if (own.notes?.length) ui.notifications.info(own.notes.join(' '));
    const die = { advantage: '2d20kh1', disadvantage: '2d20kl1', normal: '1d20' }[mode];
    if (await this.rollAndShow('Death Save', die, { mode, outcome: (total) => this.core.state.deathSave(character, total) })) this.save();
  }

  /** Foundry's own rest, then what only DiceCloud knows about. */
  async rest(kind) {
    const result = await this.actor[`${kind}Rest`]();
    if (!result) return; // closed its window
    this.refresh();
    const filled = this.core.restPools(this.character, this.character.ir, kind, this.core.rules.usesOfIn(this.character));
    if (filled.length) {
      this.save();
      await this.say(`${kind === 'long' ? 'Long' : 'Short'} rest`, `Also back: ${filled.join(', ')}`);
    }
    if (kind === 'long' && this.canPlay()) this.core.offerPrepare(this.character.ir, () => this.body);
  }

  /** Prepare these spells, or stop: on their items, so Foundry's own sheet has it too. */
  prepare(spells, on) {
    const choices = spells.map((s) => [s.id, on]);
    game.foundcloud?.playSync?.chose(this.actor, choices.map(([id, is]) => ['prepare', id, is]));
    return this.write(() => this.core.prepareUpdates(this.actor, choices));
  }

  /** Flip one of DiceCloud's switches: the character is worked out again, as on the other sheets. */
  async flip(toggle, on) {
    const sync = game.foundcloud?.playSync;
    if (!sync) return;
    this.writing += 1;
    try {
      if (await sync.switchTo(this.actor, [[toggle.id, on]])) await sync.chose(this.actor, [['switch', toggle.id, on]]);
    } finally {
      this.writing -= 1;
      this.refresh();
    }
  }

  /** The setting the Roll20 and Owlbear sheets have, too: the same spells prepared on all of them. */
  syncSetting() {
    const sync = game.foundcloud?.playSync;
    if (!sync?.idOf(this.actor)) return null;
    const { h } = this.core;
    const box = h('input', { type: 'checkbox', checked: sync.sameSpells(this.actor) ? 'checked' : null });
    box.addEventListener('change', async () => {
      const on = box.checked;
      if (!await sync.setSameSpells(this.actor, on)) box.checked = !on;
    });
    return h('label', { class: 'cc-switch cc-same-spells' }, box,
      h('span', { class: 'cc-switch-name', text: 'Keep switches and prepared spells the same on Roll20 and Owlbear Rodeo, for this character' }));
  }

  /** Put what changed on the actor. Until that's done, what we have is newer than the actor. */
  save() {
    this.draw();
    return this.write(() => this.core.updatesFor(this.actor, this.character, this.character.ir));
  }

  /** `updates` gives { actor, items } once it is its turn. */
  write(updates) {
    this.writing += 1;
    // One after the other, so each one sees what the last one wrote.
    this.saved = (this.saved || Promise.resolve()).then(async () => {
      const { actor: update, items } = updates();
      if (Object.keys(update).length) await this.actor.update(update);
      if (items.length) await this.actor.updateEmbeddedDocuments('Item', items, { foundcloud: true });
    }).catch((error) => {
      console.error('FoundCloud | Could not save the sheet:', error);
      ui.notifications.error(`FoundCloud: could not save ${this.actor.name}: ${error.message}`);
    }).then(() => {
      this.writing -= 1;
      this.refresh();
    });
    return this.saved;
  }

  // ---- showing it ----

  /** Items that came from somewhere else than DiceCloud: a compendium, loot, another module. */
  added() {
    const ir = this.character.ir;
    const known = new Set([...ir.actions, ...ir.inventory, ...(ir.features || [])].map((x) => x.name.toLowerCase()));
    return [...this.actor.items].filter((i) => !['class', 'subclass', 'race', 'background'].includes(i.type)
      && !i.flags?.foundcloud?.id && !known.has(i.name.toLowerCase()));
  }

  /** DiceCloud's inventory with how many there are, and what's equipped, in Foundry. */
  inventory() {
    const items = new Map([...this.actor.items].filter((i) => i.flags?.foundcloud?.id).map((i) => [i.flags.foundcloud.id, i.system]));
    return this.character.ir.inventory.map((item) => {
      const here = items.get(item.id);
      // Without Foundry items, what the sheet has spent (arrows) is kept with the play state.
      return here ? { ...item, quantity: here.quantity ?? item.quantity, equipped: !!here.equipped }
        : { ...item, quantity: window.CarmaCloudsCore.itemLeft(this.character, item) };
    });
  }

  /** Read the actor again and show it. Does as little as it can, so searches and open details stay. */
  refresh() {
    if (this.writing) return;
    const ir = this.core.preparedIR(this.actor, irOf(this.actor));
    if (!ir) return;
    const next = this.core.sheetOf(this.actor, ir);
    // The same object stays in use: an open dialog has it.
    if (this.character?.ir === ir) Object.assign(this.character, next);
    else this.character = next;
    this.draw();
  }

  canPlay() {
    return this.actor.isOwner;
  }

  draw() {
    const { h } = this.core;
    const { character, actor } = this;
    const look = JSON.stringify([
      character.name, actor.img, this.canPlay(), this.inventory().map((i) => [i.quantity, i.equipped]),
      this.added().map((i) => [i.id, i.name, i.system.quantity, i.system.equipped]),
    ]);
    if (this.body && this.shownIR === character.ir && this.look === look) {
      this.bar.replaceChildren(...this.playBar());
      this.core.updateLiveValues(this.body, this.play.live(character));
      return;
    }
    Object.assign(this, { look, shownIR: character.ir });
    this.bar = h('div', { class: 'cc-play' }, ...this.playBar());
    this.body = this.core.renderCharacterSheet({ ...this.play.live(character), inventory: this.inventory() }, {
      sections: { header: false, combat: false },
      ...(this.canPlay() ? this.buttons() : {}),
    });
    const added = this.addedSection();
    if (added) this.body.append(added);
    this.el.replaceChildren(this.header(), this.bar, this.body);
  }

  buttons() {
    const buttons = this.play.buttons(this.character);
    return {
      ...buttons,
      onPrepare: (spells, on) => this.prepare(spells, on),
      ...(this.actor.getFlag('foundcloud', 'diceCloudId') ? { onSwitch: (toggle, on) => this.flip(toggle, on) } : {}),
      prepareSetting: () => this.syncSetting(),
      onRoll: (label, modifier, mode) => {
        if (mode?.notes?.length) ui.notifications.info(mode.notes.join(' '));
        return buttons.onRoll(label, modifier, mode && { ...mode, notes: undefined });
      },
    };
  }

  header() {
    const { h } = this.core;
    const { actor, character: { ir } } = this;
    const classes = ir.classes.map((c) => (c.level ? `${c.name} ${c.level}` : c.name)).join(' / ');
    const race = typeof actor.system.details?.race === 'string' ? actor.system.details.race : actor.system.details?.race?.name;
    const color = actor.getFlag('foundcloud', 'playerColor') || '#3ea895';
    const picker = h('input', { type: 'color', value: color, title: 'Color of the portrait border and the token ring', 'aria-label': 'Player color' });
    picker.addEventListener('change', () => this.onColor?.(picker.value));
    const portrait = h('img', {
      class: 'cc-portrait', src: actor.getFlag('foundcloud', 'croppedPortraitUrl') || actor.img, alt: '', draggable: 'true',
      title: 'Drag to the canvas to place the token', style: { borderColor: color },
    });
    portrait.addEventListener('dragstart', (event) => {
      event.stopPropagation();
      event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'Actor', uuid: actor.uuid }));
    });
    const known = (text) => (text && text !== 'Unknown' ? text : '');
    return h('div', { class: 'cc-header cc-view-header' }, portrait,
      h('div', { class: 'cc-title' },
        h('div', { class: 'cc-name', text: actor.name }),
        h('div', { class: 'cc-classes', text: [known(race), classes].filter(Boolean).join(', ') })),
      this.canPlay() ? picker : null);
  }

  playBar() {
    const { h } = this.core;
    const parts = this.play.playBar(this.character);
    if (!this.canPlay()) {
      for (const part of parts) for (const button of [part, ...part.querySelectorAll('button')]) if (button.matches('button')) button.disabled = true;
    }
    const conditions = [...(this.actor.statuses || [])].map((id) => {
      const known = (CONFIG.statusEffects || []).find((e) => e.id === id);
      const name = known?.name || known?.label;
      return name ? game.i18n.localize(name) : id;
    });
    const modes = ['advantage', 'normal', 'disadvantage'].map((mode) => h('button', {
      class: `cc-btn${this.advantage === mode ? ' cc-btn-do' : ''}`, 'aria-pressed': String(this.advantage === mode),
      text: mode[0].toUpperCase() + mode.slice(1), onClick: () => { this.advantage = mode; this.bar.replaceChildren(...this.playBar()); },
    }));
    return [
      ...parts,
      this.canPlay() ? h('div', { class: 'cc-form-buttons cc-rests cc-modes', role: 'group', 'aria-label': 'Roll d20s with' }, ...modes) : null,
      conditions.length ? h('div', { class: 'cc-chip-row' }, ...conditions.map((name) => h('span', { class: 'cc-chip cc-chip-static', text: name }))) : null,
    ].filter(Boolean);
  }

  /** What's on the actor and not in DiceCloud. Foundry knows how to use those. */
  addedSection() {
    const { h } = this.core;
    const items = this.added();
    if (!items.length) return null;
    return h('div', {}, h('div', { class: 'section-header', text: 'Added in Foundry' }),
      h('div', { class: 'cc-item-list' }, ...items.map((item) => h('div', { class: 'cc-item' },
        h('span', { class: 'cc-item-name', style: 'cursor: pointer;', title: 'Open', text: item.name, onClick: () => item.sheet.render(true) }),
        item.system.quantity > 1 ? h('span', { class: 'cc-item-qty', text: `x${item.system.quantity}` }) : null,
        this.canPlay() && item.use ? h('button', { class: 'cc-btn cc-btn-use', text: 'Use', onClick: () => item.use() }) : null))));
  }
}
