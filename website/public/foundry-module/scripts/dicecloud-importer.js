/**
 * DiceCloud Character Importer
 * Makes a Foundry character from a character in the CarmaClouds cloud, and brings
 * it up to date on later imports.
 *
 * What changes during play (HP, slots, uses, what's equipped, notes) stays as it
 * is in Foundry, unless DiceCloud's own value changed since the last import or
 * the "Replace what changed in Foundry" setting is on.
 */
import { actionItem, featureItem, inventoryItem, isCoin, itemChanges, periodOf, spellItem, systemFeatures, toHtml } from './foundry-items.js';
import { irOf } from './stored-ir.js';

const NO_PICTURE = 'icons/svg/mystery-man.svg';

/**
 * A picture Foundry accepts. It refuses the whole character when the address
 * doesn't end in a picture's extension, as many image hosts' don't. What follows
 * a # stays in the browser, so the same picture loads with one added there.
 */
export function pictureFor(address) {
  const url = String(address || '').trim();
  if (!/^https?:\/\/\S+$/i.test(url)) return NO_PICTURE;
  return /\.(apng|avif|bmp|gif|jpe?g|png|svg|tiff|webp)(\?.*)?$/i.test(url) ? url : `${url.split('#')[0]}#portrait.png`;
}
const INVENTORY = ['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack'];

// DiceCloud's names for proficiencies, as Foundry knows them.
const LANGUAGES = {
  'common sign language': 'sign', "thieves' cant": 'cant', 'thieves cant': 'cant', 'thieves’ cant': 'cant', 'deep speech': 'deep',
  ...Object.fromEntries(['common', 'draconic', 'dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc', 'aarakocra', 'abyssal',
    'celestial', 'druidic', 'gith', 'gnoll', 'infernal', 'primordial', 'aquan', 'auran', 'ignan', 'terran', 'sylvan', 'undercommon'].map((l) => [l, l])),
};
const ARMOR = { 'light armor': 'lgt', light: 'lgt', 'medium armor': 'med', medium: 'med', 'heavy armor': 'hvy', heavy: 'hvy', shield: 'shl', shields: 'shl' };
const WEAPONS = { 'simple weapons': 'sim', 'simple weapon': 'sim', simple: 'sim', 'martial weapons': 'mar', 'martial weapon': 'mar', martial: 'mar' };
const TOOLS = [
  [/thie(f|ves)/, 'thief', 'dex'], [/disguise/, 'disg', 'cha'], [/forgery/, 'forg', 'dex'], [/herbalis/, 'herb', 'int'], [/navigat/, 'navg', 'wis'], [/poison/, 'pois', 'int'],
  [/alchemi/, 'alchemist', 'int'], [/brewer/, 'brewer', 'int'], [/calligraph/, 'calligrapher', 'dex'], [/carpenter/, 'carpenter', 'str'], [/cartograph/, 'cartographer', 'wis'],
  [/cobbler/, 'cobbler', 'dex'], [/cook/, 'cook', 'wis'], [/glassblow/, 'glassblower', 'int'], [/jewel/, 'jeweler', 'int'], [/leather/, 'leatherworker', 'dex'], [/mason/, 'mason', 'str'],
  [/painter/, 'painter', 'wis'], [/potter/, 'potter', 'int'], [/smith/, 'smith', 'str'], [/tinker/, 'tinker', 'dex'], [/weaver/, 'weaver', 'dex'], [/wood\s?carv/, 'woodcarver', 'dex'],
  [/bagpipe/, 'bagpipes', 'cha'], [/drum/, 'drum', 'cha'], [/dulcimer/, 'dulcimer', 'cha'], [/pan\s?flute/, 'panflute', 'cha'], [/flute/, 'flute', 'cha'], [/horn/, 'horn', 'cha'],
  [/lute/, 'lute', 'cha'], [/lyre/, 'lyre', 'cha'], [/shawm/, 'shawm', 'cha'], [/viol/, 'viol', 'cha'], [/dragonchess/, 'chess', 'wis'], [/\bcards?\b/, 'card', 'wis'], [/\bdice\b/, 'dice', 'wis'],
];
const DAMAGE = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
const CONDITIONS = ['blinded', 'charmed', 'deafened', 'diseased', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];

// DiceCloud's skills, as Foundry knows them.
const SKILLS = {
  acrobatics: 'acr',
  animalHandling: 'ani',
  arcana: 'arc',
  athletics: 'ath',
  deception: 'dec',
  history: 'his',
  insight: 'ins',
  intimidation: 'itm',
  investigation: 'inv',
  medicine: 'med',
  nature: 'nat',
  perception: 'prc',
  performance: 'prf',
  persuasion: 'per',
  religion: 'rel',
  sleightOfHand: 'slt',
  stealth: 'ste',
  survival: 'sur'
};
const ABILITY_KEYS = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };

/** Names Foundry knows as its own ids, the rest as text: { value, custom }. */
function trait(names, known) {
  const value = [];
  const custom = [];
  for (const name of names) {
    const id = Array.isArray(known) ? known.find((k) => k === name.trim().toLowerCase()) : known[name.trim().toLowerCase()];
    if (!id) custom.push(name.trim());
    else if (!value.includes(id)) value.push(id);
  }
  return { value, custom: custom.join('; ') };
}

const textOf = (value) => (typeof value === 'string' ? value : value?.text || value?.value || '');

/**
 * The resources that get Foundry's three places: those with something to spend.
 * "Spell Level" is a number some DiceCloud libraries work out, not a resource.
 */
const placed = (parsed) => (parsed?.resources || [])
  .filter((r) => (r.max || r.total) > 0 && !/^spell level$/i.test(String(r.name || r.label || '').trim())).slice(0, 3);

export class DiceCloudImporter {
  constructor(bridge, loadCore = () => import('./cc-core.js')) {
    this.bridge = bridge; // SupabaseBridge instance
    this.loadCore = loadCore;
  }

  /**
   * Import a character, or bring the one that's here up to date.
   * @param {string} diceCloudId - DiceCloud character ID
   * @param {{spells?: boolean, items?: boolean, features?: boolean}} what - Instead of the import settings
   * @returns {Promise<Actor>}
   */
  async importCharacter(diceCloudId, what = {}) {
    const row = await this.bridge.getCharacter(diceCloudId);
    if (!row) throw new Error('Character not found in the cloud');
    const actor = game.actors.find((a) => a.getFlag('foundcloud', 'diceCloudId') === diceCloudId);
    return actor ? this.updateActor(actor, row, what) : this.createActor(row, what);
  }

  /** The character as DiceCloud describes it (the IR), or null when the row has no DiceCloud data. */
  async readIR(sb) {
    const raw = sb.foundcloud_parsed_data?.raw_dicecloud_data;
    if (!raw?.properties?.length) return null;
    const { normalize } = await this.loadCore();
    return normalize(raw);
  }

  /** What we keep with the actor: whose it is, its description, and what DiceCloud said this time. */
  async flagsFor(sb, ir) {
    const parsed = sb.foundcloud_parsed_data || {};
    const core = ir && await this.loadCore();
    return {
      diceCloudId: sb.dicecloud_character_id,
      supabaseId: sb.id,
      className: parsed.class || sb.class || 'Unknown',
      lastSync: Date.now(),
      supabaseUpdatedAt: sb.updated_at || null,
      // The table's house rules (ammunition, components and the rest), as text.
      rules: JSON.stringify(this.rulesOf(sb)),
      // As text, so Foundry doesn't look for changes inside it on every update.
      ...(ir ? { ir: JSON.stringify(ir), dc: JSON.stringify({ play: core.diceCloudPlay(ir, parsed), fields: this.ownFields(sb, ir) }) } : {}),
    };
  }

  /** The house rules the extension's sheet set for this character; they travel with Owlbear's copy. */
  rulesOf(sb) {
    const rules = sb?.owlcloud_parsed_data?.houseRules;
    return rules && typeof rules === 'object' ? rules : {};
  }

  /** Fields people also change in Foundry. */
  ownFields(sb, ir) {
    const { img, system } = this.mapSupabaseToFoundryActor(sb, ir);
    const { details } = system;
    return {
      img, biography: details.biography.value, currency: system.currency, xp: details.xp.value, inspiration: system.attributes.inspiration,
      race: details.race, background: details.background, alignment: details.alignment,
    };
  }

  async createActor(sb, what) {
    const ir = await this.readIR(sb);
    const data = this.mapSupabaseToFoundryActor(sb, ir);
    data.flags = { core: { sheetClass: 'foundcloud.FoundCloudSheetSimple' }, foundcloud: { ...await this.flagsFor(sb, ir), pools: '{}' } };
    const actor = await Actor.create(data);
    if (!actor) throw new Error('Foundry did not create the character');
    await this.syncClassItems(actor, sb, ir);
    if (ir) {
      await this.syncItems(actor, sb, ir, what, true);
      const core = await this.loadCore();
      await this.applyPlay(actor, core, ir, core.diceCloudPlay(ir, sb.foundcloud_parsed_data));
    }
    return actor;
  }

  /**
   * `what.keep`: keep what was played even when the setting says to replace it
   * (a switch was flipped here, nothing new came from DiceCloud).
   */
  async updateActor(actor, sb, what = {}) {
    const replace = !what.keep && !!game.settings.get('foundcloud', 'overrideExisting');
    // The switches flipped in Foundry, on what came from the cloud.
    const switched = (await this.loadCore()).withSwitches(sb, (await this.loadCore()).switchesOf(actor));
    sb = switched.row;
    const ir = await this.readIR(sb);
    const core = ir && await this.loadCore();
    const before = irOf(actor);
    let was = {};
    try { was = JSON.parse(actor.getFlag('foundcloud', 'dc') || '{}'); } catch { /* from an older version */ }
    const now = ir && before ? core.actorPlay(actor, before) : null;

    const data = this.mapSupabaseToFoundryActor(sb, ir);
    const { system } = data;
    const dice = this.ownFields(sb, ir);
    // Leave what DiceCloud says the same about as last time, and never replace
    // something with nothing.
    const leave = (key, empty) => !replace && (was.fields ? JSON.stringify(was.fields[key]) === JSON.stringify(dice[key]) : empty);
    if (leave('img', dice.img === NO_PICTURE)) delete data.img;
    if (leave('biography', !dice.biography)) delete system.details.biography;
    if (leave('currency', false)) delete system.currency;
    if (leave('xp', !dice.xp)) delete system.details.xp;
    // Foundry's own species and background items are there by now, perhaps.
    for (const key of ['race', 'background', 'alignment']) if (leave(key, !dice[key])) delete system.details[key];
    if (leave('inspiration', false)) delete system.attributes.inspiration;

    await actor.update({
      name: data.name, ...(data.img ? { img: data.img } : {}), system,
      'flags.foundcloud': { ...await this.flagsFor(sb, ir), pools: '{}', switches: JSON.stringify(switched.kept) },
    });
    await this.syncClassItems(actor, sb, ir);
    if (ir) {
      await this.syncItems(actor, sb, ir, what, replace);
      const fresh = core.diceCloudPlay(ir, sb.foundcloud_parsed_data);
      await this.applyPlay(actor, core, ir, replace ? fresh : core.keepPlayed(now, was.play, fresh));
    }
    return actor;
  }

  /** Put current values (HP, slots, hit dice, uses) on the actor. */
  async applyPlay(actor, core, ir, play) {
    const { actor: update, items } = core.actorUpdates(actor, ir, play);
    await actor.update(update);
    if (items.length) await actor.updateEmbeddedDocuments('Item', items, { foundcloud: true });
  }

  /**
   * Map Supabase data to Foundry actor structure
   * @param {object} sb - clouds_characters row
   * @param {object|null} ir - The same character as readIR gives it, for what the row doesn't say exactly
   * @returns {object} Foundry actor data
   */
  mapSupabaseToFoundryActor(sb, ir = null) {
    const parsed = sb.foundcloud_parsed_data || {};
    const data = {
      name: sb.character_name || 'Unnamed Character',
      type: 'character',
      img: pictureFor(parsed.raw_dicecloud_data?.picture || parsed.raw_dicecloud_data?.creature?.picture),
      system: {
        abilities: this.mapAbilitiesFromSupabase(sb),
        attributes: this.mapAttributesFromSupabase(sb),
        details: this.mapDetailsFromSupabase(sb),
        traits: this.mapTraitsFromSupabase(sb),
        currency: this.mapCurrencyFromSupabase(sb),
        skills: this.mapSkillsFromSupabase(sb),
        spells: this.mapSpellSlotsFromSupabase(sb),
        resources: this.mapResourcesFromSupabase(sb)
      }
    };
    if (ir) this.addFromIR(data.system, sb, ir);
    return data;
  }

  /** What DiceCloud says exactly and the row doesn't: proficiency, bonuses, languages, tools, defenses. */
  addFromIR(system, sb, ir) {
    const parsed = sb.foundcloud_parsed_data || {};
    const level = ir.classes.reduce((sum, c) => sum + c.level, 0) || parsed.level || 1;
    // What Foundry adds for being proficient, at this level.
    const prof = Math.floor((level + 7) / 4);
    const find = (variableName) => ir.skills.find((s) => s.active && s.variableName === variableName);
    const mod = (key) => Math.floor((system.abilities[key].value - 10) / 2);
    const times = (p) => (p >= 2 ? 2 : p >= 1 ? 1 : p > 0 ? 0.5 : 0);
    // Anything on top (a magic item's bonus) as the skill's own bonus.
    const extra = (skill, own) => { const n = skill.value - own; return n ? String(n) : ''; };

    for (const [name, key] of [['strength', 'str'], ['dexterity', 'dex'], ['constitution', 'con'], ['intelligence', 'int'], ['wisdom', 'wis'], ['charisma', 'cha']]) {
      const save = find(`${name}Save`);
      if (!save) continue;
      const proficient = Number(save.proficiency >= 1);
      system.abilities[key].proficient = proficient;
      system.abilities[key].bonuses = { save: extra(save, mod(key) + proficient * prof) };
    }
    for (const [name, key] of Object.entries(SKILLS)) {
      const skill = find(name);
      if (!skill) continue;
      const value = times(skill.proficiency);
      const ability = ABILITY_KEYS[skill.ability] || this.getSkillAbility(key);
      Object.assign(system.skills[key], { value, ability, bonuses: { check: extra(skill, mod(ability) + Math.floor(value * prof)) } });
    }

    const named = (type) => ir.skills.filter((s) => s.active && s.skillType === type && s.proficiency > 0).map((s) => s.name);
    system.traits.languages = trait(named('language'), LANGUAGES);
    system.traits.armorProf = trait(named('armor'), ARMOR);
    system.traits.weaponProf = trait(named('weapon'), WEAPONS);
    const tools = {};
    for (const skill of ir.skills.filter((s) => s.active && s.skillType === 'tool' && s.proficiency > 0)) {
      const [, key, ability] = TOOLS.find(([words]) => words.test(skill.name.toLowerCase())) || [];
      if (key) tools[key] = { value: times(skill.proficiency), ability: ABILITY_KEYS[skill.ability] || ability };
    }
    if (Object.keys(tools).length) system.tools = tools;

    const { resistances = [], immunities = [], vulnerabilities = [] } = ir.defenses || {};
    system.traits.dr = trait(resistances, DAMAGE);
    system.traits.dv = trait(vulnerabilities, DAMAGE);
    const isCondition = (name) => CONDITIONS.includes(name.trim().toLowerCase());
    system.traits.di = trait(immunities.filter((i) => !isCondition(i)), DAMAGE);
    system.traits.ci = trait(immunities.filter(isCondition), CONDITIONS);

    const caster = [...ir.classes].sort((a, b) => b.level - a.level).map((c) => this.getSpellcastingConfig(c.name)).find(Boolean);
    if (caster) system.attributes.spellcasting = caster.ability;
    const initiative = find('initiative');
    if (initiative?.advantage) system.attributes.init.roll = { mode: initiative.advantage };
    if (ir.deathSave?.advantage) system.attributes.death.roll = { mode: ir.deathSave.advantage };

    const notes = (ir.notes || []).map((n) => `<h2>${toHtml(n.name).replace(/<\/?p>/g, '')}</h2>${toHtml(n.text)}`);
    system.details.biography.value += notes.join('');
  }

  /**
   * Map abilities from foundcloud_parsed_data (including save proficiency)
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapAbilitiesFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const attrs = parsed.attributes || {};
    const saves = parsed.saves || {};

    // Determine save proficiency by comparing save total to ability modifier
    // If save total > ability mod, the character is likely proficient
    const profBonus = parsed.proficiency_bonus || 2;
    const getSaveProficiency = (abilityName, abilityValue) => {
      if (saves[abilityName] === undefined) return 0;
      const mod = Math.floor((abilityValue - 10) / 2);
      const saveTotal = saves[abilityName] || 0;
      // If save total >= mod + proficiency bonus, they're proficient
      return (saveTotal >= mod + profBonus && saveTotal > mod) ? 1 : 0;
    };

    const strVal = attrs.strength || attrs.STR || 10;
    const dexVal = attrs.dexterity || attrs.DEX || 10;
    const conVal = attrs.constitution || attrs.CON || 10;
    const intVal = attrs.intelligence || attrs.INT || 10;
    const wisVal = attrs.wisdom || attrs.WIS || 10;
    const chaVal = attrs.charisma || attrs.CHA || 10;

    // Advantage (1) or disadvantage (-1) from DiceCloud, as dnd5e's roll mode
    const modes = parsed.roll_modes || {};
    const ability = (name, value) => ({
      value,
      proficient: getSaveProficiency(name, value),
      check: { roll: { mode: modes[name]?.advantage || 0 } },
      save: { roll: { mode: modes[`${name}Save`]?.advantage || 0 } },
    });

    return {
      str: ability('strength', strVal),
      dex: ability('dexterity', dexVal),
      con: ability('constitution', conVal),
      int: ability('intelligence', intVal),
      wis: ability('wisdom', wisVal),
      cha: ability('charisma', chaVal)
    };
  }

  /**
   * Map attributes (HP, AC, etc.) from foundcloud_parsed_data
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapAttributesFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const hp = parsed.hit_points || {};
    const extracted = parsed.raw_dicecloud_data || {};
    const dexterity = parsed.attributes?.dexterity || parsed.attributes?.DEX || 10;
    const dexMod = Math.floor((dexterity - 10) / 2);

    // A speed nothing sets can be an empty entry in DiceCloud.
    const speed = (value) => Math.max(0, Number(typeof value === 'object' ? value?.value : value) || 0);

    const attributes = {
      hp: {
        value: hp.current || 0,
        max: hp.max || 0,
        temp: parsed.temporary_hp || 0
      },
      ac: {
        value: parsed.armor_class || 10,
        // dnd5e works AC out from armour unless it's told the number.
        flat: parsed.armor_class || 10,
        calc: 'flat'
      },
      init: {
        // DiceCloud's initiative includes Dexterity, and Foundry adds that itself.
        bonus: parsed.initiative ? parsed.initiative - dexMod : 0
      },
      movement: {
        walk: parsed.speed ?? 30,
        fly: speed(extracted.flySpeed),
        swim: speed(extracted.swimSpeed),
        climb: speed(extracted.climbSpeed)
      },
      death: {
        success: parsed.death_saves?.successes || 0,
        failure: parsed.death_saves?.failures || 0
      },
      inspiration: !!parsed.inspiration
    };

    return attributes;
  }

  /**
   * Get hit die denomination based on class
   * @param {string} className - Character class name
   * @returns {number}
   */
  getHitDieDenomination(className) {
    const hitDice = {
      'barbarian': 12,
      'fighter': 10,
      'paladin': 10,
      'ranger': 10,
      'bard': 8,
      'cleric': 8,
      'druid': 8,
      'monk': 8,
      'rogue': 8,
      'warlock': 8,
      'sorcerer': 6,
      'wizard': 6
    };
    return hitDice[className?.toLowerCase()] || 8;
  }

  /**
   * Get spellcasting configuration for a class
   * @param {string} className - Character class name
   * @returns {object|null} Spellcasting config or null if not a caster
   */
  getSpellcastingConfig(className) {
    const classLower = className?.toLowerCase();

    // Full casters (9th level spells at 17)
    const fullCasters = {
      'bard': 'cha',
      'cleric': 'wis',
      'druid': 'wis',
      'sorcerer': 'cha',
      'wizard': 'int'
    };

    // Half casters (5th level spells at 17)
    const halfCasters = {
      'paladin': 'cha',
      'ranger': 'wis',
      'artificer': 'int'
    };

    // Third casters (4th level spells at 19)
    const thirdCasters = {
      'eldritch knight': 'int',
      'arcane trickster': 'int'
    };

    // Pact casters
    const pactCasters = {
      'warlock': 'cha'
    };

    if (fullCasters[classLower]) {
      return {
        progression: 'full',
        ability: fullCasters[classLower]
      };
    } else if (halfCasters[classLower]) {
      return {
        progression: 'half',
        ability: halfCasters[classLower]
      };
    } else if (thirdCasters[classLower]) {
      return {
        progression: 'third',
        ability: thirdCasters[classLower]
      };
    } else if (pactCasters[classLower]) {
      return {
        progression: 'pact',
        ability: pactCasters[classLower]
      };
    }

    return null; // Not a spellcasting class
  }

  /**
   * Map character details from Supabase
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapDetailsFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const details = {
      biography: {
        value: toHtml(textOf(parsed.raw_dicecloud_data?.description)),
        public: ''
      },
      alignment: parsed.alignment || sb.alignment || '',
      race: parsed.race || sb.race || '',
      background: parsed.background || '',
      level: parsed.level || sb.level || 1,
      xp: {
        value: parsed.raw_dicecloud_data?.experiencePoints || 0
      }
    };
    return details;
  }

  /**
   * Map traits from Supabase
   * Extracted trait values are in foundcloud_parsed_data.raw_dicecloud_data (pre-extracted)
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapTraitsFromSupabase(sb) {
    // The extracted fields (size, damageImmunities, etc.) are stored in
    // foundcloud_parsed_data.raw_dicecloud_data by parseForFoundCloud
    const parsed = sb.foundcloud_parsed_data || {};
    const extracted = parsed.raw_dicecloud_data || {};

    return {
      size: this.mapSize(extracted.size || 'medium'),
      di: { value: extracted.damageImmunities || [] },
      dr: { value: extracted.damageResistances || [] },
      dv: { value: extracted.damageVulnerabilities || [] },
      ci: { value: extracted.conditionImmunities || [] },
      languages: {
        value: extracted.languages || []
      }
    };
  }

  /**
   * Map size to Foundry size code
   * @param {string} size - Size name
   * @returns {string}
   */
  mapSize(size) {
    const sizeMap = {
      'tiny': 'tiny',
      'small': 'sm',
      'medium': 'med',
      'large': 'lg',
      'huge': 'huge',
      'gargantuan': 'grg'
    };
    return sizeMap[size?.toLowerCase()] || 'med';
  }

  /**
   * Map currency from Supabase
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapCurrencyFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const extracted = parsed.raw_dicecloud_data || {};
    const currency = extracted.currency || {};

    return {
      pp: currency.pp || 0,
      gp: currency.gp || 0,
      ep: currency.ep || 0,
      sp: currency.sp || 0,
      cp: currency.cp || 0
    };
  }

  /**
   * Map skills from foundcloud_parsed_data
   * DiceCloud stores skills as full camelCase names (e.g. 'acrobatics', 'animalHandling')
   * Foundry D&D 5e expects abbreviated keys (e.g. 'acr', 'ani')
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapSkillsFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const skills = {};
    const skillData = parsed.skills || {};


    // Determine skill proficiency by comparing total to base ability mod
    const attrs = parsed.attributes || {};
    const profBonus = parsed.proficiency_bonus || 2;
    const abilityForSkill = {
      acr: 'dexterity', ani: 'wisdom', arc: 'intelligence', ath: 'strength',
      dec: 'charisma', his: 'intelligence', ins: 'wisdom', itm: 'charisma',
      inv: 'intelligence', med: 'wisdom', nat: 'intelligence', prc: 'wisdom',
      prf: 'charisma', per: 'charisma', rel: 'intelligence', slt: 'dexterity',
      ste: 'dexterity', sur: 'wisdom'
    };

    for (const [fullName, abbr] of Object.entries(SKILLS)) {
      const total = skillData[fullName] ?? skillData[abbr] ?? -Infinity; // not listed: not proficient
      const abilityName = abilityForSkill[abbr];
      const abilityVal = attrs[abilityName] || 10;
      const abilityMod = Math.floor((abilityVal - 10) / 2);

      // Determine proficiency level: 0 = none, 1 = proficient, 2 = expertise
      let profValue = 0;
      if (total >= abilityMod + (profBonus * 2)) {
        profValue = 2; // expertise
      } else if (total >= abilityMod + profBonus) {
        profValue = 1; // proficient
      }

      skills[abbr] = {
        value: profValue,
        ability: this.getSkillAbility(abbr),
        roll: { mode: parsed.roll_modes?.[fullName]?.advantage || 0 }
      };
    }

    return skills;
  }

  /**
   * Get ability for a skill
   * @param {string} skill - Skill code
   * @returns {string}
   */
  getSkillAbility(skill) {
    const skillAbilities = {
      acr: 'dex', ani: 'wis', arc: 'int', ath: 'str', dec: 'cha',
      his: 'int', ins: 'wis', itm: 'cha', inv: 'int', med: 'wis',
      nat: 'int', prc: 'wis', prf: 'cha', per: 'cha', rel: 'int',
      slt: 'dex', ste: 'dex', sur: 'wis'
    };
    return skillAbilities[skill] || 'int';
  }

  /**
   * Map spell slots from Supabase
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapSpellSlotsFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};
    const spells = {};
    const spellSlots = parsed.spell_slots || {};
    const hasSlots = Object.values(spellSlots).some((slot) => (slot?.max ?? slot) > 0);

    for (let i = 1; i <= 9; i++) {
      const levelKey = `level${i}`;
      const slot = spellSlots[levelKey] || {};

      spells[`spell${i}`] = {
        value: slot.current || 0,
        max: slot.max || 0,
        // Foundry works the maximum out from class levels, which are a guess for
        // multiclass characters, so give it DiceCloud's number.
        override: slot.max || (hasSlots ? 0 : null)
      };
    }

    // Warlocks' Pact Magic
    if (spellSlots.pactMagicSlotsMax) {
      spells.pact = {
        value: spellSlots.pactMagicSlots || 0,
        max: spellSlots.pactMagicSlotsMax,
        override: spellSlots.pactMagicSlotsMax
      };
    }

    return spells;
  }

  /**
   * Map resources from Supabase
   * @param {object} sb - Supabase data
   * @returns {object}
   */
  mapResourcesFromSupabase(sb) {
    const parsed = sb.foundcloud_parsed_data || {};

    const resourcesMap = {
      primary: { value: 0, max: 0, sr: false, lr: false, label: '' },
      secondary: { value: 0, max: 0, sr: false, lr: false, label: '' },
      tertiary: { value: 0, max: 0, sr: false, lr: false, label: '' }
    };

    const slots = ['primary', 'secondary', 'tertiary'];
    placed(parsed).forEach((res, index) => {
      resourcesMap[slots[index]] = {
        value: res.current || res.value || 0,
        max: res.max || res.total || 0,
        // A long rest brings back what comes at dawn, too.
        sr: periodOf(res.reset) === 'sr',
        lr: !!periodOf(res.reset),
        label: res.name || res.label || `Resource ${index + 1}`
      };
    });

    return resourcesMap;
  }

  /** The character's classes: [{ name, level, die, spent }]. */
  classesOf(sb, ir) {
    const parsed = sb.foundcloud_parsed_data || {};
    const total = parsed.level || sb.level || 1;
    const names = String(parsed.class || sb.class || 'Unknown').split(/\s*\/\s*/).filter(Boolean);
    // DiceCloud lists the levels of each class. Without them, share them out.
    const classes = ir?.classes.filter((c) => c.level > 0).length
      ? ir.classes.filter((c) => c.level > 0).map(({ name, level }) => ({ name, level }))
      : names.map((name, i) => ({ name, level: Math.floor(total / names.length) + (i === 0 ? total % names.length : 0) }));
    const dice = (ir?.attributes || []).filter((a) => a.type === 'hitDice' && a.active && a.total > 0)
      .map((a) => ({ size: parseInt(String(a.hitDiceSize || '').replace(/\D/g, ''), 10) || 0, left: a.total }));
    const take = (c, pool) => { c.die = pool.size; pool.left -= c.level; };
    const usual = (c) => this.getHitDieDenomination(c.name);
    for (const c of classes) {
      const pool = dice.find((d) => d.size === usual(c) && d.left >= c.level);
      if (pool) take(c, pool);
    }
    for (const c of classes.filter((x) => !x.die)) {
      const pool = dice.find((d) => d.size && d.left >= c.level);
      if (pool) take(c, pool);
      else c.die = usual(c);
    }
    return classes;
  }

  /**
   * Create or update class Items on the actor
   * D&D 5e derives level, proficiency, hit dice from class Items
   */
  async syncClassItems(actor, sb, ir) {
    const has = systemFeatures();
    const existing = [...actor.items].filter((i) => i.type === 'class');
    const create = [];
    const update = [];
    for (const { name, level, die } of this.classesOf(sb, ir)) {
      const spellcasting = this.getSpellcastingConfig(name);
      const system = {
        levels: level,
        ...(has.classDice ? { hd: { denomination: `d${die}` } } : { hitDice: `d${die}` }),
        ...(spellcasting ? { spellcasting } : {}),
      };
      const at = existing.findIndex((i) => i.name.toLowerCase() === name.toLowerCase());
      if (at >= 0) update.push({ _id: existing.splice(at, 1)[0].id, system });
      else create.push({ name, type: 'class', system, flags: { foundcloud: { id: `class-${name.toLowerCase()}` } } });
    }
    // A class DiceCloud doesn't have: dropped there, or renamed.
    if (existing.length) await actor.deleteEmbeddedDocuments('Item', existing.map((i) => i.id));
    if (update.length) await actor.updateEmbeddedDocuments('Item', update, { foundcloud: true });
    if (create.length) await actor.createEmbeddedDocuments('Item', create);
  }

  /**
   * Everything DiceCloud lists, as Foundry items: [[kind, data]], where kind is
   * 'feat', 'spell' or 'equipment'.
   */
  itemsFor(sb, ir, { spells = true, items = true, features = true } = {}, itemIds = {}) {
    const has = systemFeatures();
    const more = { itemIds: items ? itemIds : {}, rules: this.rulesOf(sb) };
    const resources = {};
    placed(sb.foundcloud_parsed_data).forEach((r, i) => { if (r.variableName) resources[r.variableName] = ['primary', 'secondary', 'tertiary'][i]; });
    const list = [];
    if (features) {
      const texts = new Map((ir.features || []).filter((f) => f.active).map((f) => [f.name.toLowerCase(), f]));
      // DiceCloud events (a rest, a level up) that roll or spend nothing: Foundry has its own.
      const idle = (x) => x.actionType === 'event' && !x.attack && !x.save && !x.damage?.length && !x.uses && !x.consumes?.length;
      for (const a of ir.actions.filter((x) => x.active && x.kind !== 'spell' && x.name && !idle(x))) {
        // The feature an action belongs to often has the text.
        const feature = texts.get(a.name.toLowerCase());
        texts.delete(a.name.toLowerCase());
        list.push(['feat', actionItem({ ...a, description: a.description || feature?.description }, has, resources, more)]);
      }
      for (const feature of texts.values()) if (feature.name) list.push(['feat', featureItem(feature)]);
    }
    if (spells) {
      for (const s of ir.actions.filter((x) => x.kind === 'spell' && x.name && (x.active || x.spell?.prepared === false))) {
        list.push(['spell', spellItem(s, has, resources, more)]);
      }
    }
    // Coins are the actor's currency.
    if (items) for (const item of ir.inventory.filter((x) => x.name && !isCoin(x))) list.push(['equipment', inventoryItem(item, has)]);
    return list;
  }

  async syncItems(actor, sb, ir, what, replace) {
    const setting = (name) => game.settings.get('foundcloud', name);
    const wanted = {
      spells: what.spells ?? setting('importSpells'), items: what.items ?? setting('importItems'), features: what.features ?? setting('importFeatures'),
    };
    const kindOf = (item) => (INVENTORY.includes(item.type) ? 'equipment' : item.type);
    const left = new Set([...actor.items].filter((i) => i.type !== 'class'));
    const create = [];
    const update = [];
    // The actor's copies of DiceCloud's items, for the arrows an attack uses up.
    const itemIdsOf = () => Object.fromEntries([...actor.items].filter((i) => i.flags?.foundcloud?.id).map((i) => [i.flags.foundcloud.id, i.id]));
    const itemIds = itemIdsOf();
    const list = this.itemsFor(sb, ir, wanted, itemIds);
    const found = new Map();
    // By DiceCloud's id first; older imports only have the name.
    const look = (test) => {
      for (const entry of list) {
        if (found.has(entry)) continue;
        const item = [...left].find((i) => test(i, entry));
        if (item) { found.set(entry, item); left.delete(item); }
      }
    };
    look((i, [, data]) => i.flags?.foundcloud?.id === data.flags.foundcloud.id);
    look((i, [kind, data]) => !i.flags?.foundcloud?.id && kindOf(i) === kind && i.name === data.name);
    for (const entry of list) {
      const item = found.get(entry);
      if (item) update.push(itemChanges(item, entry[1], replace));
      else create.push(entry[1]);
    }
    const kinds = { feat: wanted.features, spell: wanted.spells, equipment: wanted.items };
    const gone = [...left].filter((i) => i.flags?.foundcloud?.id && kinds[kindOf(i)]);
    if (gone.length) await actor.deleteEmbeddedDocuments('Item', gone.map((i) => i.id));
    if (update.length) await actor.updateEmbeddedDocuments('Item', update, { foundcloud: true });
    if (create.length) await actor.createEmbeddedDocuments('Item', create);

    // Arrows made just now: point what uses them up at them.
    const now = itemIdsOf();
    const late = (ir.actions || []).filter((a) => (a.itemsConsumed || []).some((c) => now[c.itemId] && !itemIds[c.itemId]));
    if (!late.length) return;
    const lateIds = new Set(late.map((a) => a.id));
    const again = this.itemsFor(sb, ir, wanted, now).filter(([, data]) => lateIds.has(data.flags.foundcloud.id));
    const mine = new Map([...actor.items].filter((i) => i.flags?.foundcloud?.id).map((i) => [i.flags.foundcloud.id, i]));
    const fix = again.map(([, data]) => mine.get(data.flags.foundcloud.id) && itemChanges(mine.get(data.flags.foundcloud.id), data, replace)).filter(Boolean);
    if (fix.length) await actor.updateEmbeddedDocuments('Item', fix, { foundcloud: true });
  }
}
