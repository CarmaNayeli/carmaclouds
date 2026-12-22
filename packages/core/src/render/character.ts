/**
 * System-agnostic character renderer. Builds a sheet DOM from an IRCharacter
 * using the `h()` builder (never innerHTML). Adapters mount the returned element
 * and supply roll/use callbacks.
 *
 * D&D characters get the familiar ability grid (derived view); every character -
 * D&D or not - also gets generic Resources / Attributes / Actions sections, which
 * is where custom stats and charge-with-reset abilities finally show up.
 */
import type { IRAction, IRAttribute, IRCharacter, IRCondition, IRFeature, IRSpellMeta } from '../ir/types';
import { canPrepare, isPreparable } from '../ir/prepare';
import { quickActions, type QuickCheck } from '../ir/quick';
import { armorClassOf, deriveDnd, DND_ABILITIES } from '../ir/views/dnd5e';
import { h } from './h';
import { isPool } from './live';

/** What effects do to a roll: advantage 1, disadvantage -1, automatic failure, notes. */
export interface RollMode {
  advantage?: number;
  fail?: boolean;
  notes?: string[];
}

/** More for the chat card: an attack's damage, or a damage roll's type. */
export interface RollCard {
  onHit?: string;
  damageType?: string;
}

/** "1d8 + 3 slashing + 1d6 fire" */
export const onHitText = (action: IRAction): string =>
  action.damage.map((d) => (d.type ? `${d.formula} ${d.type}` : d.formula)).join(' + ');

export interface RenderOpts {
  /**
   * A modifier-based roll (ability/save/skill/attack), e.g. ("STR check", +3).
   * `mode` says what DiceCloud's effects do to it: advantage, failing, notes.
   */
  onRoll?: (label: string, modifier: number, mode?: RollMode, card?: RollCard) => void;
  /** A dice-formula roll (damage/healing), e.g. ("Fireball damage", "8d6"). */
  onRollFormula?: (label: string, formula: string, card?: RollCard) => void;
  /** "Use"/"Cast" without rolling. */
  onUse?: (action: IRAction) => void;
  /**
   * Hand the whole action to the host instead: one Cast/Use/Roll button that
   * calls this (the host then spends slots and uses, and rolls).
   */
  onAct?: (action: IRAction) => void;
  /** Spend (-1) or get back (+1) one of a resource; the host saves it. */
  onAdjust?: (attribute: IRAttribute, delta: number) => void;
  /** Edit one action, spell or feature (a pencil button on its row). */
  onEdit?: (kind: 'action' | 'spell' | 'feature', id: string) => void;
  /** Add a new action, spell or feature (a button under the section). */
  onAdd?: (kind: 'action' | 'spell' | 'feature') => void;
  /** Flip one of DiceCloud's switches. Without it they aren't shown. */
  onSwitch?: (toggle: IRCondition, on: boolean) => void;
  /** Prepare these spells, or stop. Without it the unprepared ones can only be looked at. */
  onPrepare?: (spells: IRAction[], on: boolean) => void;
  /** A setting of the host's to show where spells are prepared. */
  prepareSetting?: () => HTMLElement | null;
  /** Sections to leave out when the host shows them itself. */
  sections?: { header?: boolean; combat?: boolean; conditions?: boolean; inventory?: boolean; proficiencies?: boolean };
}

/** One thing the user can DO with an action: cast/use, an attack, or a damage roll. */
interface ActionChoice {
  label: string;
  kind: 'use' | 'attack' | 'damage';
  run: () => void;
}

/** Collect the do-able choices for an action, given the wired callbacks. */
function actionChoices(action: IRAction, opts: RenderOpts): ActionChoice[] {
  const choices: ActionChoice[] = [];
  const isSpell = action.kind === 'spell';
  const hasRolls = !!action.attack || action.damage.length > 0;

  // Cast/Use (no roll): for spells always; for features/actions only when there's
  // nothing to roll (a pure attack/damage weapon doesn't get a bare "Use").
  if (opts.onUse && (isSpell || !hasRolls)) {
    choices.push({ label: isSpell ? 'Cast' : 'Use', kind: 'use', run: () => opts.onUse!(action) });
  }
  if (action.attack && opts.onRoll) {
    const bonus = action.attack.bonus;
    const mode = modeOf(action.attack);
    const mark = mode?.advantage === 1 ? ' (Adv)' : mode?.advantage === -1 ? ' (Dis)' : mode?.fail ? ' (Fails)' : '';
    choices.push({
      label: `${isSpell ? 'Spell ' : ''}Attack ${signed(bonus)}${mark}`,
      kind: 'attack',
      run: () => opts.onRoll!(`${action.name} attack`, bonus, mode, { onHit: onHitText(action) }),
    });
  }
  if (opts.onRollFormula) {
    for (const d of action.damage) {
      choices.push({
        label: d.type ? `${d.formula} ${d.type}` : d.formula,
        kind: 'damage',
        run: () => opts.onRollFormula!(`${action.name} damage`, d.formula, { damageType: d.type }),
      });
    }
  }
  return choices;
}

/** Modal offering each do-able choice (mirrors the legacy attack/damage popup). */
function openActionModal(action: IRAction, choices: ActionChoice[]): void {
  const close = () => overlay.remove();
  const btn = (c: ActionChoice) =>
    h('button', {
      class: `cc-modal-choice cc-modal-${c.kind}`,
      text: c.label,
      onClick: () => { c.run(); close(); },
    });
  const dialog = h('div', { class: 'cc-modal' },
    h('div', { class: 'cc-modal-title', text: action.name }),
    action.kind === 'spell' && action.spell
      ? h('div', { class: 'cc-modal-sub', text: action.spell.level === 0 ? 'Cantrip' : `Level ${action.spell.level} spell` })
      : null,
    h('div', { class: 'cc-modal-choices' }, ...choices.map(btn)),
    h('button', { class: 'cc-modal-cancel', text: 'Cancel', onClick: close }));
  const overlay = h('div', { class: 'cc-modal-overlay', onClick: (e: Event) => { if (e.target === overlay) close(); } }, dialog);
  document.body.appendChild(overlay);
}

const RESET_LABEL: Record<string, string> = { shortRest: 'SR', longRest: 'LR', dawnTrigger: 'Dawn', duskTrigger: 'Dusk', midnightTrigger: 'Midnight' };
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

/** A roll's mode, or undefined when nothing changes it. */
export function modeOf(source?: { advantage?: number; fail?: boolean; notes?: string[] }): RollMode | undefined {
  if (!source || !(source.advantage || source.fail || source.notes?.length)) return undefined;
  return { advantage: source.advantage || 0, fail: !!source.fail, notes: source.notes || [] };
}

/** Small marks after a roll's bonus: Adv, Dis, Fails, and * when a note applies. */
function modeMarks(mode?: RollMode): HTMLElement[] {
  if (!mode) return [];
  const marks: HTMLElement[] = [];
  if (mode.advantage === 1) marks.push(h('span', { class: 'cc-mode cc-mode-adv', text: 'Adv', title: 'Rolls with advantage' }));
  if (mode.advantage === -1) marks.push(h('span', { class: 'cc-mode cc-mode-dis', text: 'Dis', title: 'Rolls with disadvantage' }));
  if (mode.fail) marks.push(h('span', { class: 'cc-mode cc-mode-fail', text: 'Fails', title: 'Fails automatically' }));
  if (mode.notes?.length) marks.push(h('span', { class: 'cc-mode cc-mode-note', text: '*', title: mode.notes.join('\n') }));
  return marks;
}

/** A roll's title, with its notes. */
const rollTitle = (text: string, mode?: RollMode) => [text, ...(mode?.notes || [])].join('\n');

function sectionHeader(title: string): HTMLElement {
  return h('div', { class: 'section-header', text: title });
}

/** Small badge showing a reset period (SR / LR / raw). */
function resetBadge(reset: string | null | undefined): HTMLElement | null {
  if (!reset) return null;
  return h('span', { class: 'cc-reset-badge', text: RESET_LABEL[reset] ?? reset });
}

/** current / max pill, e.g. "2 / 2". */
function poolPill(current: number, max: number): HTMLElement {
  return h('span', { class: 'cc-pool' },
    h('span', { class: 'cc-pool-current', text: String(current) }),
    ' / ',
    h('span', { class: 'cc-pool-max', text: String(max) }));
}

/** Top combat-stats strip (HP / AC / Speed / Init / Prof) - whichever exist. */
function combatStats(ir: IRCharacter): HTMLElement | null {
  const { byVar } = ir;
  // DiceCloud sheets name these variably; try common aliases.
  const pick = (...names: string[]) => names.map((n) => byVar[n]).find(Boolean);
  const items: [string, string][] = [];

  const hp = pick('hitPoints', 'hp');
  if (hp) items.push(['HP', `${hp.total - hp.damage}/${hp.total}`]);
  const ac = armorClassOf(byVar);
  if (ac && ac.value) items.push(['AC', String(ac.value)]);
  const speed = pick('speed', 'walkingSpeed');
  if (speed && speed.value) items.push(['Speed', String(speed.value)]);
  // DiceCloud keeps initiative as a check, among the skills.
  const init = pick('initiative', 'initiativeBonus', 'initiativeMod') || ir.skills.find((s) => s.variableName === 'initiative' && s.active);
  if (init) items.push(['Init', signed(init.value)]);
  const prof = pick('proficiencyBonus', 'proficiency');
  if (prof && prof.value) items.push(['Prof', signed(prof.value)]);
  // Best-effort spellcasting summary (shown only when the sheet defines them).
  const spellDC = pick('spellSaveDC', 'spellSaveDc', 'spellDifficultyClass', 'spellDc');
  const list = ir.spellLists?.find((l) => l.spells > 0);
  if (spellDC && spellDC.value) items.push(['Spell DC', String(spellDC.value)]);
  else if (list?.dc) items.push(['Spell DC', String(list.dc)]);
  const spellAtk = pick('spellAttack', 'spellAttackBonus', 'spellAttackMod', 'spellAttackRoll');
  if (spellAtk && spellAtk.value) items.push(['Spell Atk', signed(spellAtk.value)]);
  else if (list?.attack != null) items.push(['Spell Atk', signed(list.attack)]);

  if (items.length === 0) return null;
  return h('div', { class: 'cc-combat' },
    ...items.map(([label, val]) =>
      h('div', { class: 'cc-stat' },
        h('div', { class: 'cc-stat-label', text: label }),
        h('div', { class: 'cc-stat-value', text: val }))));
}

/** Trained skills (skillType 'skill'), clickable to roll. */
function skillsSection(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  const skills = ir.skills.filter((s) => s.skillType === 'skill' && s.active && s.variableName);
  if (skills.length === 0) return null;

  const list = h('div', { class: 'cc-skill-list' });
  for (const s of skills) {
    const mode = modeOf(s);
    list.appendChild(
      h('div', {
          class: 'cc-skill' + (s.proficiency > 0 ? ' cc-proficient' : ''),
          title: rollTitle(`Roll ${s.name}`, mode),
          onClick: () => opts.onRoll?.(s.name, s.value, mode),
        },
        h('span', { class: 'cc-skill-name', text: s.name }),
        ...modeMarks(mode),
        h('span', { class: 'cc-skill-bonus', text: signed(s.value) })),
    );
  }
  return h('div', {}, sectionHeader('Skills'), list);
}

/** D&D ability grid (only when the derived view has abilities). */
function abilityGrid(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  const dnd = deriveDnd(ir);
  if (Object.keys(dnd.abilities).length === 0) return null;

  const grid = h('div', { class: 'ability-grid' });
  for (const ab of DND_ABILITIES) {
    const a = dnd.abilities[ab];
    if (!a) continue;
    const label = ab.slice(0, 3).toUpperCase();
    const save = dnd.saves[ab];
    const saveSkill = ir.skills.find((s) => s.skillType === 'save' && s.active && (s.ability || s.variableName) === ab);

    const rollCell = (kind: string, value: number, mode?: RollMode) =>
      h('div', {
          class: 'cc-ability-roll',
          title: rollTitle(`Roll ${label} ${kind === 'CHK' ? 'check' : 'save'}`, mode),
          onClick: () => opts.onRoll?.(`${label} ${kind === 'CHK' ? 'check' : 'save'}`, value, mode),
        },
        h('div', { class: 'cc-roll-label', text: kind }),
        h('div', { class: 'cc-roll-val', text: signed(value) }),
        ...modeMarks(mode));

    grid.appendChild(
      h('div', { class: 'ability-box' },
        h('div', { class: 'ability-name', text: label }),
        h('div', { class: 'ability-score', text: String(a.score) }),
        h('div', { class: 'cc-ability-rolls' },
          rollCell('CHK', a.modifier, modeOf(ir.byVar[ab])),
          save !== undefined ? rollCell('SAV', save, modeOf(saveSkill)) : null)),
    );
  }
  return h('div', {}, sectionHeader('Abilities'), grid);
}

/** Resources: anything with a max + (usually) a reset - charges, slots, hit dice. */
function resourcesSection(ir: IRCharacter, opts: RenderOpts = {}): HTMLElement | null {
  // What is switched off (a wild shape's hit dice, unworn boots) isn't there to spend.
  const resources = ir.attributes.filter((a) => a.active && isPool(a));
  if (resources.length === 0) return null;

  // Order: hit dice, then spell slots ascending by level, then other resources.
  const rank = (a: IRAttribute) => (a.type === 'hitDice' ? 0 : a.type === 'spellSlot' ? 1 : 2);
  resources.sort((a, b) =>
    rank(a) - rank(b)
    || (a.spellSlotLevel ?? 0) - (b.spellSlotLevel ?? 0)
    || a.name.localeCompare(b.name));

  const list = h('div', { class: 'cc-resource-list' });
  for (const r of resources) {
    const current = r.total - r.damage;
    const sizeNote = r.hitDiceSize ? ` ${r.hitDiceSize}` : '';
    const adjust = (delta: number, label: string) => opts.onAdjust
      ? h('button', { class: 'cc-btn cc-btn-adjust', text: label, title: delta < 0 ? 'Use one' : 'Get one back', onClick: () => opts.onAdjust!(r, delta) })
      : null;
    list.appendChild(
      h('div', { class: 'cc-resource' + (r.active ? '' : ' cc-inactive'), dataset: { attrId: r.id } },
        h('span', { class: 'cc-resource-name', text: r.name + sizeNote }),
        adjust(-1, '−'),
        poolPill(current, r.total),
        adjust(1, '+'),
        resetBadge(r.reset)),
    );
  }
  return h('div', {}, sectionHeader('Resources'), list);
}

/**
 * Generic attributes: custom stats with no D&D analog (sanity, glory, ...). We
 * skip the ones already shown elsewhere (abilities, resources, HP, modifiers).
 */
function attributesSection(ir: IRCharacter): HTMLElement | null {
  // Hide structural types (shown elsewhere) and 'utility' (internal computed
  // values like Class DC / proficiency ranks). What's left is deliberate custom
  // stats - sanity, glory, corruption, etc.
  const hidden = new Set([
    'ability', 'modifier', 'healthBar', 'resource', 'spellSlot', 'hitDice', 'utility',
  ]);
  // Also drop zero-valued entries - on sparse sheets these are unset internals
  // (Speed 0, Size 0, Level 0) rather than meaningful custom stats.
  // The combat strip (or the host's own) has these.
  const inCombat = new Set(['armorClass', 'armor', 'speed', 'initiative', 'proficiencyBonus']);
  const custom = ir.attributes.filter((a) => !hidden.has(a.type) && a.variableName && a.value !== 0 && !inCombat.has(a.variableName)
    // Not switched off, and the one in use when several share a variable.
    && a.active && ir.byVar[a.variableName]?.id === a.id);
  if (custom.length === 0) return null;

  const list = h('div', { class: 'cc-attr-list' });
  for (const a of custom) {
    list.appendChild(
      h('div', { class: 'cc-attr' + (a.active ? '' : ' cc-inactive') },
        h('span', { class: 'cc-attr-name', text: a.name }),
        h('span', { class: 'cc-attr-value', text: String(a.value) })),
    );
  }
  return h('div', {}, sectionHeader('Attributes'), list);
}

/** V/S/M from a spell components map. */
function componentsStr(c?: Record<string, boolean>, materials?: string): string {
  if (!c) return '';
  return [c.verbal && 'V', c.somatic && 'S', c.material && (materials ? `M (${materials})` : 'M')].filter(Boolean).join(', ');
}

/** Labelled detail rows for a spell (whatever the sheet provides). */
function spellDetailRows(s: IRSpellMeta): [string, string][] {
  const rows: [string, string][] = [];
  if (s.castingTime) rows.push(['Casting Time', s.castingTime]);
  if (s.range) rows.push(['Range', s.range]);
  if (s.duration) rows.push(['Duration', s.duration]);
  if (s.school) rows.push(['School', s.school]);
  const comp = componentsStr(s.components, s.materials);
  if (s.concentration) rows.push(['Concentration', 'Yes']);
  if (s.ritual) rows.push(['Ritual', 'Yes']);
  if (s.castWithoutSpellSlots) rows.push(['Spell slot', 'Not needed']);
  if (comp) rows.push(['Components', comp]);
  return rows;
}

const TIMING_LABEL: Record<string, string> = {
  action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', free: 'Free', long: 'Long Action',
};

/**
 * Detail rows for any action/spell, always non-empty so every entry gets a
 * consistent "Details" button. Spells show their casting block; other actions
 * show timing + consumed resources.
 */
function detailRows(action: IRAction): [string, string][] {
  const rows = baseRows(action);
  if (action.save) rows.push(['Save', saveText(action)]);
  for (const d of action.damage) rows.push([/heal/i.test(d.type || '') ? 'Healing' : 'Damage', d.type ? `${d.formula} ${d.type}` : d.formula]);
  return rows;
}

/** "DEX DC 15" */
export const saveText = (action: IRAction): string =>
  (action.save ? `${action.save.ability ? `${action.save.ability.slice(0, 3).toUpperCase()} ` : ''}DC ${action.save.dc}` : '');

function baseRows(action: IRAction): [string, string][] {
  if (action.kind === 'spell' && action.spell) {
    const rows = spellDetailRows(action.spell);
    if (rows.length === 0) {
      rows.push(['Level', action.spell.level === 0 ? 'Cantrip' : String(action.spell.level)]);
    }
    return rows;
  }
  const t = action.actionType;
  const rows: [string, string][] = [['Type', (t && (TIMING_LABEL[t] ?? t)) || 'Action']];
  if (action.consumes.length) {
    rows.push(['Consumes', action.consumes
      .map((c) => `${c.amount}${c.variableName ? ' ' + c.variableName : ''}`).join(', ')]);
  }
  return rows;
}

/** Build one action/spell element: name + meta + do/details buttons + description. */
/** Opens and closes the panel under a row. */
function detailsButton(panel: HTMLElement): HTMLElement {
  const button = h('button', {
    class: 'cc-btn cc-btn-details', text: 'Details',
    onClick: () => {
      const open = panel.style.display === 'none';
      panel.style.display = open ? 'block' : 'none';
      button.textContent = open ? 'Hide' : 'Details';
    },
  });
  return button;
}

/** What to do about items it wants that the player hasn't picked in DiceCloud, or null. */
function unpickedText(action: IRAction): string | null {
  const tags = [...new Set((action.itemsUnpicked || []).map((u) => u.tag))];
  if (!tags.length) return null;
  const said = tags.map((t) => `"${t}"`).join(' and ');
  return `No item is picked for ${said} in DiceCloud, so it isn't counted here and DiceCloud won't use it. `
    + `Open ${action.name} in DiceCloud and pick one under Items consumed.`;
}

/** DiceCloud often has a feature and, inside it, an action with the same name. */
const sameName = (name: string) => name.trim().toLowerCase();
const playable = (ir: IRCharacter) => ir.actions.filter((a) => a.kind !== 'spell' && a.active);
/** DiceCloud keeps events (a rest, a level up, a custom button) apart from its actions, on the Stats tab. */
const isEvent = (a: IRAction) => a.actionType === 'event';

function actionEl(action: IRAction, opts: RenderOpts, features: IRFeature[] = []): HTMLElement {
  const meta: HTMLElement[] = [];
  if (action.kind === 'spell' && action.spell) {
    const s = action.spell;
    meta.push(h('span', { class: 'cc-action-tag', text: s.level === 0 ? 'Cantrip' : `L${s.level}` }));
    if (s.school) meta.push(h('span', { class: 'cc-action-meta', text: s.school }));
    if (s.range) meta.push(h('span', { class: 'cc-action-meta', text: s.range }));
    if (s.concentration) meta.push(h('span', { class: 'cc-action-flag', title: 'Concentration', text: 'C' }));
    if (s.ritual) meta.push(h('span', { class: 'cc-action-flag', title: 'Ritual', text: 'R' }));
  }
  const usesEl = action.uses
    ? h('span', { class: 'cc-action-uses' }, poolPill(action.uses.current, action.uses.max), resetBadge(action.uses.reset))
    : null;
  const unpicked = unpickedText(action);
  if (unpicked) meta.push(h('span', { class: 'cc-action-hint', title: unpicked, text: action.kind === 'spell' ? 'Pick item' : 'Pick ammo' }));

  // "Details" panel; always present (uniform across actions and spells): a detail
  // block (spell casting info, or timing/consumes) plus any free-text description.
  // h() uses textContent, so description markup renders as text.
  const desc = (action.description || '').trim();
  const rows = detailRows(action);
  const detailEls: (HTMLElement | null)[] = [
    h('div', { class: 'cc-detail-grid' },
      ...rows.map(([k, v]) => h('div', { class: 'cc-detail-row' },
        h('span', { class: 'cc-detail-key', text: k }),
        h('span', { class: 'cc-detail-val', text: v })))),
  ];
  if (unpicked) detailEls.push(h('div', { class: 'cc-detail-hint', text: unpicked }));
  if (desc) detailEls.push(h('div', { class: 'cc-detail-desc', text: desc }));
  // The feature it belongs to, when they share a name: its text, unless it's the same.
  const said = [desc];
  for (const feature of features) {
    const text = (feature.description || '').trim();
    const news = text && !said.some((t) => t.includes(text));
    if (news) said.push(text);
    const edit = editButton('feature', feature.id, feature.name, opts);
    if (edit) edit.textContent = 'Edit feature';
    if (news || edit) detailEls.push(h('div', { class: 'cc-detail-desc' }, news ? h('div', { text }) : null, edit));
  }

  const descPanel = h('div', { class: 'cc-action-desc', style: 'display:none;' }, ...detailEls);
  const detailsBtn = detailsButton(descPanel);

  // "Do the thing": one button if there's a single choice, else a modal opener.
  const choices = actionChoices(action, opts);
  let doBtn: HTMLElement | null = null;
  if (opts.onAct) {
    const label = action.kind === 'spell' ? 'Cast' : (action.attack || action.damage.length ? 'Roll' : 'Use');
    doBtn = h('button', { class: `cc-btn cc-btn-do`, text: label, onClick: () => opts.onAct!(action) });
  } else if (choices.length === 1) {
    const c = choices[0];
    doBtn = h('button', { class: `cc-btn cc-btn-${c.kind}`, text: c.label, onClick: c.run });
  } else if (choices.length > 1) {
    const label = action.kind === 'spell' ? 'Cast' : (action.attack || action.damage.length ? 'Roll' : 'Use');
    doBtn = h('button', { class: 'cc-btn cc-btn-do', text: label, onClick: () => openActionModal(action, choices) });
  }

  const row = h('div', { class: 'cc-action-row' },
    h('span', { class: 'cc-action-name', text: action.name }),
    ...meta,
    usesEl,
    h('div', { class: 'cc-action-controls' }, doBtn, detailsBtn, editButton(action.kind === 'spell' ? 'spell' : 'action', action.id, action.name, opts)));

  return h('div', {
      class: `cc-action cc-action-${action.kind}` + (action.active ? '' : ' cc-inactive'),
      dataset: { name: action.name.toLowerCase(), timing: action.actionType || '', id: action.id },
    },
    row,
    descPanel);
}

/**
 * Search box + optional filter-chip groups that show/hide rows in `body`. Rows
 * carry data-* attributes; a chip matches when row.dataset[key] === val (the
 * "All" chip clears the group). Pure DOM, no framework.
 */
function filterControls(
  body: HTMLElement,
  placeholder: string,
  groups: { key: string; chips: { label: string; val: string }[] }[] = [],
): HTMLElement {
  const search = h('input', { class: 'cc-search', type: 'text', placeholder }) as HTMLInputElement;
  const active: Record<string, string> = {};
  const rows = () => Array.from(body.querySelectorAll<HTMLElement>('.cc-action, .cc-item'));

  const apply = () => {
    const q = search.value.trim().toLowerCase();
    for (const row of rows()) {
      const nameHit = !q || (row.dataset.name || '').includes(q);
      const chipHit = groups.every((g) => !active[g.key] || row.dataset[g.key] === active[g.key]);
      row.style.display = nameHit && chipHit ? '' : 'none';
    }
    // Hide spell-level subgroups that have no visible rows.
    for (const grp of Array.from(body.querySelectorAll<HTMLElement>('.cc-spell-group'))) {
      const any = Array.from(grp.querySelectorAll<HTMLElement>('.cc-action')).some((r) => r.style.display !== 'none');
      grp.style.display = any ? '' : 'none';
    }
  };
  search.addEventListener('input', apply);

  const chipRows = groups.map((g) => {
    const chipEls: HTMLElement[] = [];
    const allChip = h('button', { class: 'cc-chip cc-chip-active', text: 'All' });
    const setActive = (el: HTMLElement, val: string) => {
      active[g.key] = val;
      for (const c of chipEls) c.classList.toggle('cc-chip-active', c === el);
      apply();
    };
    allChip.addEventListener('click', () => setActive(allChip, ''));
    chipEls.push(allChip);
    for (const c of g.chips) {
      const el = h('button', { class: 'cc-chip', text: c.label });
      el.addEventListener('click', () => setActive(el, c.val));
      chipEls.push(el);
    }
    return h('div', { class: 'cc-chip-row' }, ...chipEls);
  });

  return h('div', { class: 'cc-controls' }, search, ...chipRows);
}

function editButton(kind: 'action' | 'spell' | 'feature', id: string, name: string, opts: RenderOpts): HTMLElement | null {
  if (!opts.onEdit) return null;
  return h('button', { class: 'cc-btn cc-btn-edit', text: 'Edit', title: `Edit ${name}`, 'aria-label': `Edit ${name}`, onClick: (e: Event) => { e.stopPropagation(); opts.onEdit!(kind, id); } });
}

function addButton(kind: 'action' | 'spell' | 'feature', opts: RenderOpts): HTMLElement | null {
  if (!opts.onAdd) return null;
  return h('button', { class: 'cc-btn cc-btn-add', text: `+ Add ${kind}`, onClick: () => opts.onAdd!(kind) });
}

/** An action with the features that share its name. Inactive entries (DiceCloud's internal
 *  sub-effects like "End Effect -", conditional branches, toggled-off variants) are hidden. */
const withFeatures = (ir: IRCharacter, a: IRAction, opts: RenderOpts) =>
  actionEl(a, opts, (ir.features || []).filter((f) => f.active && sameName(f.name) === sameName(a.name)));

/** A check everyone can make: grapple, shove. */
function checkEl(check: QuickCheck, opts: RenderOpts): HTMLElement {
  const mode = modeOf(check.from);
  const panel = h('div', { class: 'cc-action-desc', style: 'display:none;' }, h('div', { class: 'cc-detail-desc', text: check.description }));
  return h('div', { class: 'cc-action cc-action-check', dataset: { name: check.name.toLowerCase(), id: check.id } },
    h('div', { class: 'cc-action-row' },
      h('span', { class: 'cc-action-name', text: check.name }),
      ...modeMarks(mode),
      h('div', { class: 'cc-action-controls' },
        opts.onRoll ? h('button', {
          class: 'cc-btn cc-btn-do', text: `${check.skill} ${signed(check.bonus)}`, title: rollTitle(`Roll ${check.skill}`, mode),
          onClick: () => opts.onRoll!(`${check.name} (${check.skill})`, check.bonus, mode),
        }) : null,
        detailsButton(panel))),
    panel);
}

/** What you do most in a fight, behind one big button: weapons, other attacks, unarmed, improvised, grapple, shove. */
function quickSection(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  const { actions, checks, own } = quickActions(ir);
  const names = [...actions, ...checks].map((a) => a.name);
  if (names.length === 0) return null;
  const key = `${ir.id}:quick`;
  // Not in DiceCloud, so not to edit there.
  const plain: RenderOpts = { ...opts, onEdit: undefined };
  const body = h('div', { class: 'cc-action-list cc-quick-list' },
    ...actions.map((a) => (own.has(a.id) ? actionEl(a, plain) : withFeatures(ir, a, opts))),
    ...checks.map((c) => checkEl(c, opts)));
  return bigFold(key, 'Quick Actions', names, body);
}

/** A group that starts closed behind a big button naming what is in it, and stays as the player left it. */
function bigFold(key: string, label: string, names: string[], body: HTMLElement): HTMLElement {
  const state = h('span', { class: 'cc-quick-state' });
  const show = () => {
    const open = opened.has(key);
    body.style.display = open ? '' : 'none';
    state.textContent = open ? 'Hide' : 'Show';
    button.setAttribute('aria-expanded', String(open));
  };
  const button = h('button', {
    class: 'cc-quick-toggle',
    onClick: () => {
      if (!opened.delete(key)) opened.add(key);
      show();
    },
  },
    h('span', { class: 'cc-quick-text' },
      h('span', { class: 'cc-quick-label', text: label }),
      h('span', { class: 'cc-quick-hint', text: names.join(', ') })),
    state);
  show();
  return h('div', { class: 'cc-quick' }, button, body);
}

/** The spells to cast, or in their place all of them to prepare from. */
function spellsSection(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  if (!opts.onPrepare || !ir.actions.some(isPreparable)) return castSection(ir, opts);
  const key = `${ir.id}:prepare`;
  const box = h('div', { class: 'cc-spells' });
  const show = () => box.replaceChildren(opened.has(key) ? prepareMode(ir, opts, () => { opened.delete(key); show(); box.scrollIntoView?.({ block: 'nearest' }); })
    : castSection(ir, opts, () => { opened.add(key); show(); })!);
  show();
  return box;
}

/** Spells, grouped by level (Cantrips, Level 1, …) like the legacy sheet. */
function castSection(ir: IRCharacter, opts: RenderOpts, prepare?: () => void): HTMLElement | null {
  const spells = ir.actions.filter((a) => a.kind === 'spell' && a.active);
  if (spells.length === 0) {
    const toPrepare = preparing(ir, prepare);
    return opts.onAdd || toPrepare ? h('div', {}, sectionHeader('Spells'), toPrepare, addButton('spell', opts)) : null;
  }

  const byLevel = new Map<number, IRAction[]>();
  for (const s of spells) {
    const lvl = s.spell?.level ?? 0;
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl)!.push(s);
  }

  const groups: HTMLElement[] = [];
  for (const lvl of [...byLevel.keys()].sort((a, b) => a - b)) {
    const label = lvl === 0 ? 'Cantrips' : `Level ${lvl}`;
    const inLevel = byLevel.get(lvl)!.slice().sort((a, b) => a.name.localeCompare(b.name));
    groups.push(
      h('div', { class: 'cc-spell-group' },
        h('div', { class: 'cc-spell-group-label', text: label }),
        h('div', { class: 'cc-action-list' }, ...inLevel.map((s) => actionEl(s, opts)))),
    );
  }
  // Already grouped by level, so just a name search (it also hides empty groups).
  const wrap = h('div', { class: 'cc-spell-groups' }, ...groups);
  const controls = filterControls(wrap, 'Search spells...');
  return h('div', {}, sectionHeader('Spells'), preparing(ir, prepare), controls, wrap, addButton('spell', opts));
}

/**
 * Active effects: only currently-active `buff`s (applied effects like Bless,
 * Spirit Guardians, Rage). DiceCloud `toggle` properties are deliberately NOT
 * shown; they're overwhelmingly internal config (spell-level gates, "load X
 * spells", proficiency switches) rather than player-facing conditions, so
 * surfacing them produced a wall of noise. Matches the legacy sheet's compact
 * "active effects" area.
 */
function conditionsSection(ir: IRCharacter): HTMLElement | null {
  const active = (ir.conditions || []).filter((c) => c.active && c.kind === 'buff');
  if (active.length === 0) return null;

  const list = h('div', { class: 'cc-condition-list' });
  for (const c of active) {
    list.appendChild(
      h('div', { class: 'cc-condition', title: c.description || undefined },
        h('span', { class: 'cc-condition-dot cc-on' }),
        h('span', { class: 'cc-condition-name', text: c.name })),
    );
  }
  return h('div', {}, sectionHeader('Active Effects'), list);
}

/** What was open stays open when a change draws the sheet again. */
const opened = new Set<string>();

function fold(key: string, label: string, body: () => HTMLElement): HTMLElement {
  const box = h('div', { class: 'cc-fold' });
  const show = () => box.replaceChildren(
    h('button', {
      class: 'cc-btn cc-btn-fold', text: opened.has(key) ? `Hide ${label}` : `Show ${label}`, 'aria-expanded': String(opened.has(key)),
      onClick: () => {
        if (!opened.delete(key)) opened.add(key);
        show();
      },
    }),
    ...(opened.has(key) ? [body()] : []));
  show();
  return box;
}

const switchRow = (name: string, on: boolean, title: string, extra: HTMLElement | null, change?: (on: boolean) => void) => {
  const box = h('input', { type: 'checkbox', disabled: change ? undefined : true }) as HTMLInputElement;
  box.checked = on;
  box.addEventListener('change', () => change?.(box.checked));
  return h('label', { class: 'cc-switch', title: title || undefined }, box, h('span', { class: 'cc-switch-name', text: name }), extra);
};

/** The switches DiceCloud gives the player (Hunter's Mark, Two Weapon Fighting). */
function switchesSection(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  const list = (ir.conditions || []).filter((c) => c.isSwitch);
  if (!list.length || !opts.onSwitch) return null;
  return h('div', {}, sectionHeader('Switches'),
    h('div', { class: 'cc-switch-list' }, ...list.map((c) => switchRow(c.name, c.active, (c.description || '').trim(), null, (on) => opts.onSwitch!(c, on)))));
}

/** The spell lists with the spells on each, last those on a list without a DC, attack or maximum of its own. */
function listsToPrepare(ir: IRCharacter) {
  const lists = ir.spellLists || [];
  const known = new Set(lists.map((l) => l.id));
  const spells = ir.actions.filter((a) => a.kind === 'spell' && a.spell?.prepared !== undefined)
    .sort((a, b) => a.spell!.level - b.spell!.level || a.name.localeCompare(b.name));
  return [...lists, { id: '', name: '', maxPrepared: undefined }]
    .map((list) => ({ id: list.id, name: list.name || 'Other spells', max: list.maxPrepared, own: spells.filter((s) => (list.id ? s.spell!.list === list.id : !known.has(s.spell!.list || ''))) }))
    .filter(({ own }) => own.some(isPreparable));
}

/** Cantrips and spells that are always prepared don't count. */
const countable = (own: IRAction[]) => own.filter((s) => isPreparable(s) && s.spell!.level > 0);
const countText = (name: string, n: number, max?: number) => `${name}: ${max != null ? `${n} of ${max} prepared` : `${n} prepared`}`;

/** Above the list of spells to cast: how many are prepared, and the way to change it. */
function preparing(ir: IRCharacter, prepare?: () => void): HTMLElement | null {
  const lists = listsToPrepare(ir);
  if (!lists.length || (!prepare && !lists.some(({ own }) => own.some((s) => s.spell!.prepared === false)))) return null;
  return h('div', { class: 'cc-prepares' },
    ...lists.map(({ id, name, max, own }) => {
      const n = countable(own).filter((s) => s.spell!.prepared).length;
      const waiting = own.filter((s) => s.spell!.prepared === false);
      return h('div', { class: 'cc-prepare' },
        h('div', { class: `cc-prepare-count${max != null && n > max ? ' cc-over' : ''}`, text: countText(name, n, max) }),
        // Someone else's sheet: only to look at.
        prepare || !waiting.length ? null : fold(`${ir.id}:${id}`, `${waiting.length} unprepared`, () => h('div', { class: 'cc-switch-list' },
          ...waiting.map((s) => switchRow(s.name, false, (s.description || '').trim().slice(0, 600), levelTag(s))))));
    }),
    prepare ? h('button', { class: 'cc-prepare-start', text: 'Prepare spells', onClick: prepare }) : null);
}

const levelTag = (s: IRAction) => h('span', { class: 'cc-action-tag', text: s.spell!.level === 0 ? 'Cantrip' : `L${s.spell!.level}` });

/** What was being looked for, and the box last ticked, when a change draws the sheet again. */
const looking = new Map<string, string>();
let ticked = '';

/** All of the character's spells with a checkbox each. More than the maximum is allowed, and said. */
function prepareMode(ir: IRCharacter, opts: RenderOpts, done: () => void): HTMLElement {
  const filters: (() => void)[] = [];
  const search = h('input', { class: 'cc-search', type: 'text', placeholder: 'Search all spells...', 'aria-label': 'Search all spells' }) as HTMLInputElement;
  search.value = looking.get(ir.id) || '';
  const doneButton = () => h('button', { class: 'cc-prepare-done', text: 'Done', onClick: () => { looking.delete(ir.id); done(); } });

  const lists = listsToPrepare(ir).map(({ name, max, own }) => {
    const chosen = new Map(own.map((s) => [s.id, !!s.spell!.prepared]));
    const boxes = new Map<string, HTMLInputElement>();
    const count = h('div', { class: 'cc-prepare-count', role: 'status' });
    const warning = h('div', { class: 'cc-prepare-warning', role: 'status' });
    const all = h('button', { class: 'cc-btn' });
    const none = h('button', { class: 'cc-btn' });
    const shown = () => countable(own).filter((s) => boxes.get(s.id)!.closest<HTMLElement>('.cc-switch')!.style.display !== 'none');
    const say = () => {
      const n = countable(own).filter((s) => chosen.get(s.id)).length;
      const over = max != null ? n - max : 0;
      count.textContent = countText(name, n, max);
      count.classList.toggle('cc-over', over > 0);
      warning.textContent = over > 0 ? `That is ${over} more than you can normally prepare. You can keep ${over === 1 ? 'it' : 'them'}, but check with your GM.` : '';
      warning.style.display = over > 0 ? '' : 'none';
      const listed = shown();
      const here = search.value.trim() ? 'shown' : 'all';
      all.textContent = `Check ${here}`;
      none.textContent = `Uncheck ${here}`;
      (all as HTMLButtonElement).disabled = !listed.some((s) => !chosen.get(s.id));
      (none as HTMLButtonElement).disabled = !listed.some((s) => chosen.get(s.id));
    };
    const set = (spells: IRAction[], on: boolean) => {
      const changed = spells.filter((s) => chosen.get(s.id) !== on);
      for (const s of changed) {
        chosen.set(s.id, on);
        boxes.get(s.id)!.checked = on;
      }
      say();
      if (changed.length) opts.onPrepare!(changed, on);
    };
    all.addEventListener('click', () => set(shown(), true));
    none.addEventListener('click', () => set(shown(), false));

    const levels = [...new Set(own.map((s) => s.spell!.level))].map((level) => {
      const rows = own.filter((s) => s.spell!.level === level).map((s) => {
        const always = !isPreparable(s);
        const row = switchRow(s.name, chosen.get(s.id)!, (s.description || '').trim().slice(0, 600),
          always ? h('span', { class: 'cc-action-tag', text: 'Always' }) : null,
          always ? undefined : (on) => { ticked = s.id; set([s], on); });
        row.dataset.name = s.name.toLowerCase();
        const input = row.querySelector('input')!;
        boxes.set(s.id, input);
        if (ticked === s.id) {
          // Drawn again after ticking it: the keyboard stays where it was.
          ticked = '';
          queueMicrotask(() => { if (input.isConnected && (!document.activeElement || document.activeElement === document.body)) input.focus({ preventScroll: true }); });
        }
        return row;
      });
      const group = h('div', { class: 'cc-spell-group' },
        h('div', { class: 'cc-spell-group-label', text: level === 0 ? "Cantrips (don't count)" : `Level ${level}` }),
        h('div', { class: 'cc-switch-list' }, ...rows));
      filters.push(() => {
        const q = search.value.trim().toLowerCase();
        for (const row of rows) row.style.display = row.dataset.name!.includes(q) ? '' : 'none';
        group.style.display = rows.some((row) => row.style.display !== 'none') ? '' : 'none';
      });
      return group;
    });
    filters.push(say);
    return h('div', { class: 'cc-prepare' },
      h('div', { class: 'cc-prepare-head' }, count, h('div', { class: 'cc-form-buttons' }, all, none)), warning, ...levels);
  });

  const filter = () => { for (const f of filters) f(); };
  search.addEventListener('input', () => { looking.set(ir.id, search.value); filter(); });
  filter();
  return h('div', { class: 'cc-preparing' },
    h('div', { class: 'section-header', text: 'Spells' }),
    h('div', { class: 'cc-preparing-top' }, h('div', { class: 'cc-preparing-title', text: 'Prepare spells' }), doneButton()),
    h('div', { class: 'cc-preparing-hint', text: 'All of your spells. Check the ones you want ready to cast.' }),
    search, ...lists, opts.prepareSetting?.() ?? null, doneButton());
}

/** After a long rest: ask whether to choose spells now, and go there. `root` finds the sheet once it is drawn again. */
export function offerPrepare(ir: IRCharacter, root: () => ParentNode | null): void {
  if (!canPrepare(ir)) return;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation(); // in Foundry it would close the sheet, too
    close();
  };
  const go = () => {
    close();
    const start = root()?.querySelector<HTMLElement>('.cc-prepare-start');
    start?.click();
    root()?.querySelector<HTMLElement>('.cc-preparing')?.scrollIntoView({ block: 'start' });
  };
  const yes = h('button', { class: 'cc-modal-choice cc-modal-use', text: 'Prepare spells', onClick: go });
  const overlay = h('div', { class: 'cc-modal-overlay', onClick: (e: Event) => { if (e.target === overlay) close(); } },
    h('div', { class: 'cc-modal cc-offer-prepare', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Prepare spells?' },
      h('div', { class: 'cc-modal-title', text: 'Prepare spells?' }),
      h('div', { class: 'cc-modal-sub', text: 'After a long rest you can change which spells you have prepared.' }),
      h('div', { class: 'cc-modal-choices' }, yes),
      h('button', { class: 'cc-modal-cancel', text: 'Not now', onClick: close })));
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  yes.focus({ preventScroll: true });
}

/** Notes written on the character in DiceCloud, to read. */
function notesSection(ir: IRCharacter): HTMLElement | null {
  const notes = ir.notes || [];
  if (!notes.length) return null;
  const list = h('div', { class: 'cc-action-list' }, ...notes.map((n) => {
    const text = h('div', { class: 'cc-action-desc', style: 'display:none;', text: n.text });
    return h('div', { class: 'cc-action cc-action-note', dataset: { name: n.name.toLowerCase() } },
      h('div', { class: 'cc-action-row', style: 'cursor: pointer;', onClick: () => { text.style.display = text.style.display === 'none' ? 'block' : 'none'; } },
        h('span', { class: 'cc-action-name', text: n.name })),
      text);
  }));
  return h('div', {}, sectionHeader('DiceCloud Notes'), list);
}

/** Everything else the character can do or has: features to use first, then the ones to read.
 *  A feature with an action of the same name is in that action's details instead. */
function featuresSection(ir: IRCharacter, opts: RenderOpts): HTMLElement | null {
  const acts = playable(ir);
  const quick = new Set(quickActions(ir).actions.map((a) => a.id));
  const named = new Set(acts.map((a) => sameName(a.name)));
  const toUse = acts.filter((a) => !quick.has(a.id) && !isEvent(a));
  const events = acts.filter((a) => !quick.has(a.id) && isEvent(a));
  const toRead = (ir.features || []).filter((f) => f.active && !named.has(sameName(f.name)));
  const adding = opts.onAdd ? h('div', { class: 'cc-form-buttons' }, addButton('feature', opts), addButton('action', opts)) : null;
  const eventFold = events.length ? bigFold(`${ir.id}:events`, 'Events', events.map((a) => a.name),
    h('div', { class: 'cc-action-list cc-quick-list' }, ...events.map((a) => withFeatures(ir, a, opts)))) : null;
  if (toUse.length + toRead.length === 0) return (adding || eventFold) && h('div', {}, sectionHeader('Features'), eventFold, adding);
  const list = h('div', { class: 'cc-action-list' },
    ...toUse.map((a) => withFeatures(ir, a, opts)),
    ...toRead.map((f) => {
      const desc = h('div', { class: 'cc-action-desc', style: 'display:none;' }, h('div', { class: 'cc-detail-desc', text: (f.description || '').trim() || 'No description.' }));
      return h('div', { class: 'cc-action cc-action-feature', dataset: { name: f.name.toLowerCase(), id: f.id } },
        h('div', { class: 'cc-action-row' },
          h('span', { class: 'cc-action-name', text: f.name }),
          h('div', { class: 'cc-action-controls' }, detailsButton(desc), editButton('feature', f.id, f.name, opts))),
        desc);
    }));
  const timings = [['Action', 'action'], ['Bonus', 'bonus'], ['Reaction', 'reaction'], ['Free', 'free']]
    .map(([label, val]) => ({ label, val })).filter(({ val }) => toUse.some((a) => a.actionType === val));
  return h('div', {}, sectionHeader('Features'), filterControls(list, 'Search features...', timings.length ? [{ key: 'timing', chips: timings }] : []), list, eventFold, adding);
}

/** Languages, tool, armour and weapon proficiencies, and damage resistances. */
function proficienciesSection(ir: IRCharacter): HTMLElement | null {
  const named = (type: string) => [...new Set(ir.skills
    .filter((s) => s.skillType === type && s.active && s.proficiency > 0 && s.name)
    .map((s) => s.name))];
  const d = ir.defenses;
  const rows: [string, string[]][] = [
    ['Languages', named('language')],
    ['Tools', named('tool')],
    ['Armor', named('armor')],
    ['Weapons', named('weapon')],
    ['Resistant to', d?.resistances || []],
    ['Immune to', d?.immunities || []],
    ['Vulnerable to', d?.vulnerabilities || []],
  ];
  const shown = rows.filter(([, items]) => items.length > 0);
  if (shown.length === 0) return null;
  return h('div', {}, sectionHeader('Proficiencies & Defenses'),
    h('div', { class: 'cc-detail-grid' }, ...shown.map(([k, items]) => h('div', { class: 'cc-detail-row' },
      h('span', { class: 'cc-detail-key', text: k }),
      h('span', { class: 'cc-detail-val', text: items.join(', ') })))));
}

/**
 * Put new current values into a rendered sheet without rebuilding it, so
 * searches, filters and open details stay as they are.
 */
export function updateLiveValues(root: Element, ir: IRCharacter): void {
  const attrs = new Map(ir.attributes.map((a) => [a.id, a]));
  for (const row of Array.from(root.querySelectorAll<HTMLElement>('.cc-resource[data-attr-id]'))) {
    const a = attrs.get(row.dataset.attrId || '');
    if (!a) continue;
    const current = row.querySelector('.cc-pool-current');
    const max = row.querySelector('.cc-pool-max');
    if (current) current.textContent = String(a.total - a.damage);
    if (max) max.textContent = String(a.total);
  }
  const actions = new Map(ir.actions.map((a) => [a.id, a]));
  for (const row of Array.from(root.querySelectorAll<HTMLElement>('.cc-action[data-id]'))) {
    const uses = actions.get(row.dataset.id || '')?.uses;
    const current = row.querySelector('.cc-action-uses .cc-pool-current');
    if (uses && current) current.textContent = String(uses.current);
  }
}

/** Inventory list with quantity + equipped marker. */
function inventorySection(ir: IRCharacter): HTMLElement | null {
  if (ir.inventory.length === 0) return null;
  const list = h('div', { class: 'cc-item-list' });
  for (const item of ir.inventory) {
    const rows: [string, string][] = [];
    if (item.weight) rows.push(['Weight', `${item.weight} lb`]);
    if (item.value) rows.push(['Value', `${item.value} gp`]);
    const text = (item.description || '').trim();
    const details = rows.length || text
      ? h('div', { class: 'cc-action-desc', style: 'display:none;' },
        rows.length ? h('div', { class: 'cc-detail-grid' }, ...rows.map(([k, v]) => h('div', { class: 'cc-detail-row' },
          h('span', { class: 'cc-detail-key', text: k }),
          h('span', { class: 'cc-detail-val', text: v })))) : null,
        text ? h('div', { class: 'cc-detail-desc', text }) : null)
      : null;
    list.appendChild(
      h('div', {
          class: 'cc-item cc-item-edit' + (item.equipped ? ' cc-equipped' : ''),
          dataset: { name: item.name.toLowerCase(), equip: item.equipped ? 'equipped' : '' },
        },
        h('div', {
            class: 'cc-item-row',
            style: details ? 'cursor: pointer;' : undefined,
            title: details ? 'Show details' : undefined,
            onClick: () => { if (details) details.style.display = details.style.display === 'none' ? 'block' : 'none'; },
          },
          item.equipped ? h('span', { class: 'cc-equipped-dot', title: 'Equipped' }) : null,
          h('span', { class: 'cc-item-name', text: item.name }),
          item.attuned ? h('span', { class: 'cc-action-tag', text: 'Attuned' }) : null,
          item.quantity !== 1 ? h('span', { class: 'cc-item-qty', text: `x${item.quantity}` }) : null),
        details),
    );
  }
  const controls = filterControls(list, 'Search inventory...', [
    { key: 'equip', chips: [{ label: 'Equipped', val: 'equipped' }] },
  ]);
  return h('div', {}, sectionHeader('Inventory'), controls, list);
}

/** Build the full character sheet element from an IR. */
export function renderCharacterSheet(ir: IRCharacter, opts: RenderOpts = {}): HTMLElement {
  // Class/level subtitle, e.g. "Cleric 6 / Wizard 2" (empty for classless systems).
  const classLine = (ir.classes || [])
    .map((c) => (c.level ? `${c.name} ${c.level}` : c.name))
    .join(' / ');

  const header = h('div', { class: 'cc-header' },
    ir.portrait ? h('img', { class: 'cc-portrait', src: ir.portrait, alt: ir.name }) : null,
    h('div', { class: 'cc-title' },
      h('div', { class: 'cc-name', text: ir.name || 'Unnamed' }),
      classLine ? h('div', { class: 'cc-classes', text: classLine }) : null,
      h('span', { class: 'cc-system', text: ir.systemHint })));

  // Order for play: identity, combat stats, the rollable ability/skill blocks,
  // then current effects + resources, then the action lists, then inventory.
  const show = { header: true, combat: true, conditions: true, inventory: true, proficiencies: true, ...opts.sections };
  return h('div', { class: 'cc-sheet', dataset: { system: ir.systemHint } },
    show.header ? header : null,
    show.combat ? combatStats(ir) : null,
    quickSection(ir, opts),
    abilityGrid(ir, opts),
    skillsSection(ir, opts),
    show.conditions ? conditionsSection(ir) : null,
    switchesSection(ir, opts),
    resourcesSection(ir, opts),
    attributesSection(ir),
    featuresSection(ir, opts),
    spellsSection(ir, opts),
    show.proficiencies ? proficienciesSection(ir) : null,
    show.inventory ? inventorySection(ir) : null,
    notesSection(ir));
}
