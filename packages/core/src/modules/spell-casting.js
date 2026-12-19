/**
 * Spell Casting Module
 *
 * Handles all spell casting logic including:
 * - Main casting function with slot management
 * - Resource usage (spell slots, class resources, Pact Magic)
 * - Concentration tracking
 * - Metamagic cost calculation
 * - Spell announcements to chat
 * - Spell recovery mechanics
 *
 * Loaded as a plain script (no ES6 modules) to export to globalThis.
 */

(function() {
  'use strict';

  // ===== CORE CASTING FUNCTIONS =====

  /**
   * Main spell casting function
   * Handles slot consumption, resource management, and executes afterCast callback
   *
   * @param {object} spell - Spell object
   * @param {number} index - Spell index
   * @param {function} afterCast - Callback to execute after casting (receives spell and slot)
   * @param {number|string|null} selectedSlotLevel - Level to cast at (or "pact:X" for Pact Magic)
   * @param {Array} selectedMetamagic - Array of metamagic options
   * @param {boolean} skipSlotConsumption - Whether to skip consuming a slot (concentration recast)
   * @param {boolean} skipAnnouncement - Whether to skip announcing the cast
   */
  function castSpell(spell, index, afterCast = null, selectedSlotLevel = null, selectedMetamagic = [], skipSlotConsumption = false, skipAnnouncement = false) {
    const debug = window.debug || console;
    debug.log('Attempting to cast:', spell.name, spell, 'at level:', selectedSlotLevel, 'with metamagic:', selectedMetamagic, 'skipSlot:', skipSlotConsumption, 'skipAnnouncement:', skipAnnouncement);

    if (!characterData) {
      if (typeof showNotification === 'function') {
        showNotification('Character data not available', 'error');
      }
      return;
    }

    // Cast without a slot: DiceCloud says so, or an item gives the spell.
    const isFreeSpell = spell.castWithoutSpellSlots === true;

    // Cantrips (level 0), free spells, or concentration recast don't need slots
    if (!spell.level || spell.level === 0 || spell.level === '0' || isFreeSpell || skipSlotConsumption) {
      const reason = skipSlotConsumption ? 'concentration recast' : (isFreeSpell ? 'free spell' : 'cantrip');
      const metamagic = skipSlotConsumption ? [] : selectedMetamagic;
      if (!canPayMetamagic(metamagic)) return false;
      if (!skipSlotConsumption && !payForSpell(spell)) return false;
      payMetamagic(metamagic);
      debug.log(`Casting ${reason} (no spell slot needed)`);

      // Mark action economy as used based on casting time
      if (!skipSlotConsumption) markCastingTime(spell);
      if (!skipSlotConsumption) window.ActionGains?.give(spell, spell.level);

      if (!skipAnnouncement && typeof announceSpellCast === 'function') {
        announceSpellCast(spell, skipSlotConsumption ? 'concentration recast (no slot)' : (isFreeSpell ? `${spell.source ? `${spell.source} ` : ''}(no slot)` : null));
      }

      if (typeof showNotification === 'function') {
        showNotification(`${skipSlotConsumption ? 'Using' : 'Cast'} ${spell.name}!`);
      }

      // Handle concentration
      if (spell.concentration && !skipSlotConsumption && typeof setConcentration === 'function') {
        setConcentration(spell.name);
      }

      // Track reuseable spells
      const shouldTrackAsReusable = typeof isReuseableSpell === 'function' && isReuseableSpell(spell.name, characterData);
      if (shouldTrackAsReusable && !skipSlotConsumption) {
        const castSpellsKey = `castSpells_${characterData.name}`;
        const castSpells = JSON.parse(localStorage.getItem(castSpellsKey) || '[]');
        if (!castSpells.includes(spell.name)) {
          castSpells.push(spell.name);
          localStorage.setItem(castSpellsKey, JSON.stringify(castSpells));
          debug.log(`Tracked reuseable spell: ${spell.name}`);
        }
      }

      // Execute afterCast with a fake slot for magic items and free spells
      if (afterCast && typeof afterCast === 'function') {
        setTimeout(() => {
          const fakeSlotLevel = skipSlotConsumption && selectedSlotLevel ? selectedSlotLevel : spell.level;
          const fakeSlot = ((isFreeSpell || skipSlotConsumption) && fakeSlotLevel) ? { level: parseInt(fakeSlotLevel) } : null;
          afterCast(spell, fakeSlot);
        }, 300);
      }
      return true;
    }

    const spellLevel = parseInt(spell.level);

    // If slot level was selected in modal, use it directly
    if (selectedSlotLevel !== null) {
      const slotsObject = characterData.spellSlots || characterData;

      // Check if this is a Pact Magic slot (format: "pact:${level}")
      const isPactMagicSlot = typeof selectedSlotLevel === 'string' && selectedSlotLevel.startsWith('pact:');
      let actualLevel, slotVar, currentSlots, slotLabel;

      if (isPactMagicSlot) {
        // Parse pact magic slot level
        actualLevel = parseInt(selectedSlotLevel.split(':')[1]);
        slotVar = 'pactMagicSlots';
        currentSlots = slotsObject.pactMagicSlots ?? characterData.otherVariables?.pactMagicSlots ?? 0;
        // Pact Magic always casts at the pact slot level - no "upcasting" terminology
        slotLabel = `Pact Magic (level ${actualLevel})`;
        debug.log(`Using Pact Magic slot at level ${actualLevel}, current=${currentSlots}`);
      } else {
        // Regular spell slot
        actualLevel = parseInt(selectedSlotLevel);
        slotVar = `level${actualLevel}SpellSlots`;
        currentSlots = slotsObject[slotVar] || 0;
        const isUpcast = actualLevel > spellLevel;
        slotLabel = isUpcast ? `level ${actualLevel} slot (upcast from ${spellLevel})` : `level ${actualLevel} slot`;
      }

      if (currentSlots <= 0 && typeof showNotification === 'function') {
        showNotification(`No ${slotLabel} remaining!`, 'error');
        return false;
      }
      if (!canPayMetamagic(selectedMetamagic)) return false;
      if (!payForSpell(spell)) return false;

      // Consume the slot
      if (currentSlots > 0) {
        if (isPactMagicSlot) {
          if (slotsObject.pactMagicSlots !== undefined) {
            slotsObject.pactMagicSlots = currentSlots - 1;
          }
          if (characterData.otherVariables?.pactMagicSlots !== undefined) {
            characterData.otherVariables.pactMagicSlots = currentSlots - 1;
          }
          debug.log(`Consumed Pact Magic slot: ${currentSlots} -> ${currentSlots - 1}`);
        } else {
          slotsObject[slotVar] = currentSlots - 1;
        }

        if (typeof saveCharacterData === 'function') {
          saveCharacterData();
        }
        if (typeof buildSheet === 'function') {
          buildSheet(characterData);
        }
      }

      payMetamagic(selectedMetamagic);
      markCastingTime(spell);
      window.ActionGains?.give(spell, actualLevel);

      // Update selectedSlotLevel to actual level for formula resolution
      selectedSlotLevel = actualLevel;

      if (!skipAnnouncement && typeof announceSpellCast === 'function') {
        announceSpellCast(spell, slotLabel);
      }

      if (typeof showNotification === 'function') {
        showNotification(`Cast ${spell.name} using ${slotLabel}!`);
      }

      // Handle concentration
      if (spell.concentration && typeof setConcentration === 'function') {
        setConcentration(spell.name);
      }

      // Track reuseable spells
      const shouldTrackAsReusable = typeof isReuseableSpell === 'function' && isReuseableSpell(spell.name, characterData);
      if (shouldTrackAsReusable) {
        const castSpellsKey = `castSpells_${characterData.name}`;
        const castSpells = JSON.parse(localStorage.getItem(castSpellsKey) || '[]');
        if (!castSpells.includes(spell.name)) {
          castSpells.push(spell.name);
          localStorage.setItem(castSpellsKey, JSON.stringify(castSpells));
          debug.log(`Tracked reuseable spell: ${spell.name}`);
        }
      }

      // Execute afterCast
      if (afterCast && typeof afterCast === 'function') {
        setTimeout(() => {
          afterCast(spell, { level: selectedSlotLevel });
        }, 300);
      }
      return true;
    }

    // No slot level selected - check for Divine Smite or show upcast choice
    if (spell.name.toLowerCase().includes('divine smite') && typeof showDivineSmiteModal === 'function') {
      debug.log(`Divine Smite spell detected, showing custom modal`);
      showDivineSmiteModal(spell);
      return true;
    }

    if (typeof showUpcastChoice === 'function') {
      showUpcastChoice(spell, spellLevel, afterCast);
    }
    return true;
  }

  /** Take one of a spell's own uses and the resources it costs. False, with a message, when it can't. */
  function payForSpell(spell) {
    const entry = (characterData.spells || []).find((s) => s.id && s.id === spell.id) || spell;
    const max = Number(entry.uses) || 0;
    if (max > 0 && (entry.usesUsed || 0) >= max) {
      if (typeof showNotification === 'function') showNotification(`No uses of ${entry.name} left`, 'error');
      return false;
    }
    if (typeof decrementActionResources === 'function' && !decrementActionResources(entry)) return false;
    if (max > 0) {
      entry.usesUsed = (entry.usesUsed || 0) + 1;
      if (spell !== entry) spell.usesUsed = entry.usesUsed;
      if (typeof saveCharacterData === 'function') saveCharacterData();
    }
    return true;
  }

  const metamagicCost = (options) => (options || []).reduce((sum, meta) => sum + (Number(meta.cost) || 0), 0);

  function canPayMetamagic(options) {
    const cost = metamagicCost(options);
    const points = cost && getSorceryPointsResource();
    if (!cost || (points && points.current >= cost)) return true;
    if (typeof showNotification === 'function') showNotification(`Not enough Sorcery Points! Need ${cost}, have ${points ? points.current : 0}`, 'error');
    return false;
  }

  function payMetamagic(options) {
    const cost = metamagicCost(options);
    if (!cost) return;
    const points = getSorceryPointsResource();
    spendResource(points, cost);
    const names = options.map((meta) => meta.name).join(', ');
    if (typeof saveCharacterData === 'function') saveCharacterData();
    if (typeof buildSheet === 'function') buildSheet(characterData);
    sendToRoll20({
      action: 'announceSpell',
      message: `&{template:default} {{name=${characterData.name} uses Metamagic}} {{Metamagic=${names}}} {{Sorcery Points=${points.current}/${points.max} left}}`,
      color: characterData.notificationColor,
    });
  }

  function markCastingTime(spell) {
    if (typeof window.markActionEconomyUsed !== 'function') return;
    const time = `${spell.castingTime || ''} ${spell.actionType || ''}`.toLowerCase();
    window.markActionEconomyUsed(time.includes('bonus') ? 'bonus' : time.includes('reaction') ? 'reaction' : 'action');
  }

  /**
   * Cast spell with a specific slot
   * @param {object} spell - Spell object
   * @param {object} slot - Slot object with level, current, max, slotVar, noSlotUsed
   * @param {Array} metamagicOptions - Selected metamagic options
   * @param {function} afterCast - Callback after casting
   */
  function castWithSlot(spell, slot, metamagicOptions = [], afterCast = null) {
    const debug = window.debug || console;

    if (!payForSpell(spell)) return;
    debug.log(`castWithSlot called for "${spell.name}"`, {
      slotLevel: slot.level,
      slotVar: slot.slotVar,
      currentSlots: slot.current,
      maxSlots: slot.max,
      noSlotUsed: slot.noSlotUsed,
      isPactMagic: slot.isPactMagic
    });

    // Deduct spell slot (unless casting without a slot)
    if (!slot.noSlotUsed && slot.slotVar) {
      const beforeDecrement = characterData.spellSlots[slot.slotVar];
      characterData.spellSlots[slot.slotVar] = slot.current - 1;
      const afterDecrement = characterData.spellSlots[slot.slotVar];
      
      debug.log(`Decremented ${slot.slotVar}: ${beforeDecrement} → ${afterDecrement}`);

      // Also update otherVariables for Pact Magic to keep in sync
      if (slot.isPactMagic && characterData.otherVariables?.pactMagicSlots !== undefined) {
        characterData.otherVariables.pactMagicSlots = slot.current - 1;
        debug.log(`Also decremented pactMagicSlots in otherVariables`);
      }
    } else {
      debug.warn(`Spell slot NOT decremented (noSlotUsed=${slot.noSlotUsed}, slotVar=${slot.slotVar})`);
    }

    // Deduct sorcery points for metamagic
    let totalMetamagicCost = 0;
    let metamagicNames = [];

    if (metamagicOptions && metamagicOptions.length > 0 && typeof getSorceryPointsResource === 'function') {
      const sorceryPoints = getSorceryPointsResource();
      if (sorceryPoints) {
        metamagicOptions.forEach(meta => {
          totalMetamagicCost += meta.cost;
          metamagicNames.push(meta.name);
        });

        // Deduct sorcery points
        spendResource(sorceryPoints, totalMetamagicCost);
        debug.log(`Used ${totalMetamagicCost} sorcery points for metamagic. Remaining: ${sorceryPoints.current}/${sorceryPoints.max}`);
      }
    }

    if (typeof saveCharacterData === 'function') {
      saveCharacterData();
    }

    // Mark action economy as used based on casting time
    if (typeof window.markActionEconomyUsed === 'function') {
      const castingTime = (spell.castingTime || '').toLowerCase();
      if (castingTime.includes('bonus')) {
        window.markActionEconomyUsed('bonus');
      } else if (castingTime.includes('reaction')) {
        window.markActionEconomyUsed('reaction');
      } else {
        window.markActionEconomyUsed('action');
      }
    }

    window.ActionGains?.give(spell, slot.level);

    let resourceText;
    let notificationText;

    if (slot.noSlotUsed) {
      resourceText = `Level ${slot.level} (NO SLOT USED - slot not decremented)`;
      notificationText = `Cast ${spell.name}! (no spell slot decremented)`;
      debug.log(`Cast without slot - no slot decremented`);
    } else if (slot.isPactMagic) {
      resourceText = `Pact Magic (Level ${slot.level})`;
      debug.log(`Used Pact Magic slot. Remaining: ${characterData.spellSlots[slot.slotVar]}/${slot.max}`);
      notificationText = `Cast ${spell.name}! (${characterData.spellSlots[slot.slotVar]}/${slot.max} Pact slots left)`;
    } else if (slot.level > parseInt(spell.level)) {
      resourceText = `Level ${slot.level} slot (upcast from ${spell.level})`;
      debug.log(`Used spell slot. Remaining: ${characterData.spellSlots[slot.slotVar]}/${slot.max}`);
      notificationText = `Cast ${spell.name}! (${characterData.spellSlots[slot.slotVar]}/${slot.max} slots left)`;
    } else {
      resourceText = `Level ${slot.level} slot`;
      debug.log(`Used spell slot. Remaining: ${characterData.spellSlots[slot.slotVar]}/${slot.max}`);
      notificationText = `Cast ${spell.name}! (${characterData.spellSlots[slot.slotVar]}/${slot.max} slots left)`;
    }

    // Add metamagic to resource text
    if (metamagicNames.length > 0) {
      resourceText += ` + ${metamagicNames.join(', ')} (${totalMetamagicCost} SP)`;
      const sorceryPoints = getSorceryPointsResource();
      notificationText += ` with ${metamagicNames.join(', ')}! (${sorceryPoints.current}/${sorceryPoints.max} SP left)`;
    }

    if (typeof announceSpellCast === 'function') {
      announceSpellCast(spell, resourceText);
    }
    if (typeof showNotification === 'function') {
      showNotification(notificationText);
    }

    // Handle concentration
    if (spell.concentration && typeof setConcentration === 'function') {
      setConcentration(spell.name);
    }

    // Track reuseable spells
    const shouldTrackAsReusable = typeof isReuseableSpell === 'function' && isReuseableSpell(spell.name, characterData);
    if (shouldTrackAsReusable) {
      const castSpellsKey = `castSpells_${characterData.name}`;
      const castSpells = JSON.parse(localStorage.getItem(castSpellsKey) || '[]');
      if (!castSpells.includes(spell.name)) {
        castSpells.push(spell.name);
        localStorage.setItem(castSpellsKey, JSON.stringify(castSpells));
        debug.log(`Tracked reuseable spell: ${spell.name}`);
      }
    }

    // Update the display
    if (typeof buildSheet === 'function') {
      buildSheet(characterData);
    }

    // Execute after-cast callback
    if (afterCast && typeof afterCast === 'function') {
      setTimeout(() => {
        afterCast(spell, slot);
      }, 300);
    }
  }

  /**
   * Use a class resource to cast a spell
   * @param {object} resource - Resource object with name, current, max, varName
   * @param {object} spell - Spell object
   * @returns {boolean} Whether the resource was successfully used
   */
  function useClassResource(resource, spell) {
    if (resource.current <= 0) {
      if (typeof showNotification === 'function') {
        showNotification(`No ${resource.name} remaining!`, 'error');
      }
      return false;
    }

    // `resource` is a copy made from otherVariables: change the sheet's own one, too.
    const own = (characterData.resources || []).find((r) => r.variableName === resource.varName);
    if (own) spendResource(own, 1);
    characterData.otherVariables[resource.varName] = resource.current - 1;
    if (resource.varName === 'pactMagicSlots' && characterData.spellSlots?.pactMagicSlots !== undefined) {
      characterData.spellSlots.pactMagicSlots = resource.current - 1;
    }

    if (typeof saveCharacterData === 'function') {
      saveCharacterData();
    }

    const debug = window.debug || console;
    debug.log(`Used ${resource.name}. Remaining: ${characterData.otherVariables[resource.varName]}/${resource.max}`);

    if (typeof showNotification === 'function') {
      showNotification(`Cast ${spell.name}! (${characterData.otherVariables[resource.varName]}/${resource.max} ${resource.name} left)`);
    }

    // Handle concentration
    if (spell.concentration && typeof setConcentration === 'function') {
      setConcentration(spell.name);
    }

    // Track reuseable spells
    const shouldTrackAsReusable = typeof isReuseableSpell === 'function' && isReuseableSpell(spell.name, characterData);
    if (shouldTrackAsReusable) {
      const castSpellsKey = `castSpells_${characterData.name}`;
      const castSpells = JSON.parse(localStorage.getItem(castSpellsKey) || '[]');
      if (!castSpells.includes(spell.name)) {
        castSpells.push(spell.name);
        localStorage.setItem(castSpellsKey, JSON.stringify(castSpells));
        debug.log(`Tracked reuseable spell: ${spell.name}`);
      }
    }

    if (typeof buildSheet === 'function') {
      buildSheet(characterData);
    }

    return true;
  }

  /**
   * Detect available class resources that can be used for spell casting
   * @param {object} spell - Spell object
   * @returns {Array} Array of available class resources
   */
  function detectClassResources(spell) {
    if (typeof executorDetectClassResources === 'function') {
      return executorDetectClassResources(characterData);
    }
    return [];
  }

  // ===== SPELL ANNOUNCEMENTS =====

  /**
   * Announce spell description to chat
   * @param {object} spell - Spell object
   * @param {number|null} castLevel - Level the spell is being cast at
   */
  function announceSpellDescription(spell, castLevel = null) {
    // Resolve DiceCloud inline calculations ({#spellList.dc}, {max(slotLevel,1)},
    // etc.) before sending so the Roll20 chat card shows real numbers, not raw
    // template text. The sheet display resolves separately; this is the chat path.
    const rv = (t) => (t && typeof resolveVariablesInFormula === 'function')
      ? resolveVariablesInFormula(String(t))
      : t;
    const resolvedSpell = {
      ...spell,
      summary: rv(spell.summary),
      description: rv(spell.description),
      range: rv(spell.range),
      duration: rv(spell.duration),
      castingTime: rv(spell.castingTime),
    };

    const messageData = {
      action: 'announceSpell',
      spellName: spell.name,
      characterName: characterData.name,
      color: characterData.notificationColor,
      spellData: resolvedSpell,
      castLevel: castLevel
    };

    const debug = window.debug || console;

    sendToRoll20(messageData);
    debug.log('Spell data sent to Roll20');
  }

  /**
   * Announce spell cast with resource usage
   * @param {object} spell - Spell object
   * @param {string|null} resourceUsed - Description of resource used
   */
  function announceSpellCast(spell, resourceUsed) {
    const debug = window.debug || console;

    // Check if spell has damage rolls (buttons will be shown)
    const hasDamageRolls = spell.damageRolls && spell.damageRolls.length > 0;

    // Build the announcement message
    let message = `&{template:default} {{name=${characterData.name} casts ${spell.name}!}}`;

    // Add resource usage if specified
    if (resourceUsed) {
      message += ` {{Resource Used=${resourceUsed}}}`;
    }

    const messageData = {
      action: 'announceSpell',
      spellName: spell.name,
      characterName: characterData.name,
      message: message,
      color: characterData.notificationColor
    };

    // Send announcement to Roll20
    sendToRoll20(messageData);
    debug.log('Spell announcement sent to Roll20');

    // Only auto-roll if there are NO damage rolls (no buttons)
    // If there are damage rolls, the modal will handle rolling when buttons are clicked
    if (spell.formula && typeof roll === 'function' && !hasDamageRolls) {
      debug.log('Auto-rolling spell formula (no damage rolls - no buttons)', spell.name);
      setTimeout(() => {
        roll(spell.name, spell.formula);
      }, 500);
    } else if (hasDamageRolls) {
      debug.log('Spell has damage rolls - skipping auto-roll, modal buttons will handle it', spell.name);
    }
  }

  // ===== SPELL HELPERS =====

  /**
   * Get spellcasting ability modifier based on character class
   * @returns {number} Spellcasting ability modifier
   */
  function getSpellcastingAbilityMod() {
    if (!characterData || !characterData.attributeMods) {
      return 0;
    }

    const charClass = (characterData.class || '').toLowerCase();

    // Map classes to their spellcasting abilities
    // Wisdom-based: Cleric, Druid, Ranger, Monk
    if (charClass.includes('cleric') || charClass.includes('druid') ||
        charClass.includes('ranger') || charClass.includes('monk')) {
      return characterData.attributeMods.wisdom || 0;
    }
    // Intelligence-based: Wizard, Artificer, Eldritch Knight, Arcane Trickster
    else if (charClass.includes('wizard') || charClass.includes('artificer') ||
             charClass.includes('eldritch knight') || charClass.includes('arcane trickster')) {
      return characterData.attributeMods.intelligence || 0;
    }
    // Charisma-based: Sorcerer, Bard, Warlock, Paladin
    else if (charClass.includes('sorcerer') || charClass.includes('bard') ||
             charClass.includes('warlock') || charClass.includes('paladin')) {
      return characterData.attributeMods.charisma || 0;
    }

    // Default to highest mental stat
    const intMod = characterData.attributeMods.intelligence || 0;
    const wisMod = characterData.attributeMods.wisdom || 0;
    const chaMod = characterData.attributeMods.charisma || 0;
    return Math.max(intMod, wisMod, chaMod);
  }

  /**
   * Calculate spell attack bonus
   * @returns {number} Spell attack bonus
   */
  function getSpellAttackBonus() {
    if (typeof characterData.spellAttackBonus === 'number') return characterData.spellAttackBonus;
    const spellMod = getSpellcastingAbilityMod();
    const profBonus = characterData.proficiencyBonus || 0;
    return spellMod + profBonus;
  }

  /**
   * Calculate metamagic cost for a given metamagic option and spell level
   * @param {string} metamagicName - Name of the metamagic
   * @param {number} spellLevel - Level of the spell
   * @returns {number} Cost in sorcery points
   */
  function calculateMetamagicCost(metamagicName, spellLevel) {
    // Use executor function if available
    if (typeof executorCalculateMetamagicCost === 'function') {
      return executorCalculateMetamagicCost(metamagicName, spellLevel);
    }

    // Fallback implementation
    switch (metamagicName) {
      case 'Twinned Spell':
        return spellLevel === 0 ? 1 : spellLevel; // Cantrips cost 1, leveled spells cost spell level
      case 'Heightened Spell':
        return 3;
      case 'Quickened Spell':
        return 2;
      case 'Careful Spell':
      case 'Distant Spell':
      case 'Extended Spell':
      case 'Subtle Spell':
        return 1;
      case 'Empowered Spell':
        return 1;
      default:
        return 0;
    }
  }

  /**
   * Get available metamagic options for character
   * @returns {Array} Array of available metamagic options
   */
  function getAvailableMetamagic() {
    // Call the global getAvailableMetamagic from action-executor.js
    if (typeof executorGetAvailableMetamagic === 'function') {
      return executorGetAvailableMetamagic(characterData);
    }
    return [];
  }

  /**
   * Handle recover spell slot (Arcane Recovery, etc.)
   * @param {object} action - Action object
   */
  function handleRecoverSpellSlot(action) {
    // Calculate max recoverable level from proficiency bonus
    const profBonus = characterData.proficiencyBonus || 2;
    const maxLevel = Math.ceil(profBonus / 2);

    const debug = window.debug || console;
    debug.log(`Recover Spell Slot: proficiencyBonus=${profBonus}, maxLevel=${maxLevel}`);

    // Find available spell slots of eligible levels
    const eligibleSlots = [];
    for (let level = 1; level <= maxLevel && level <= 9; level++) {
      const slotKey = `level${level}SpellSlots`;
      const maxKey = `level${level}SpellSlotsMax`;

      if (characterData.spellSlots?.[slotKey] !== undefined && characterData.spellSlots[maxKey] !== undefined) {
        const current = characterData.spellSlots[slotKey];
        const max = characterData.spellSlots[maxKey];

        if (current < max) {
          eligibleSlots.push({ level, current, max, slotKey, maxKey });
        }
      }
    }

    if (eligibleSlots.length === 0) {
      if (typeof showNotification === 'function') {
        showNotification(`No spell slots to recover (max level: ${maxLevel})`, 'error');
      }
      return;
    }

    // If only one eligible slot, recover it automatically
    if (eligibleSlots.length === 1) {
      recoverSpellSlot(eligibleSlots[0], action, maxLevel);
      return;
    }

    // If multiple slots, let user choose
    let message = `Recover Spell Slot (max level: ${maxLevel})\n\nChoose which spell slot to recover:\n\n`;
    eligibleSlots.forEach((slot, index) => {
      message += `${index + 1}. Level ${slot.level}: ${slot.current}/${slot.max}\n`;
    });

    const choice = prompt(message);
    if (choice === null) return; // Cancelled

    const choiceIndex = parseInt(choice) - 1;
    if (isNaN(choiceIndex) || choiceIndex < 0 || choiceIndex >= eligibleSlots.length) {
      if (typeof showNotification === 'function') {
        showNotification('Invalid choice', 'error');
      }
      return;
    }

    recoverSpellSlot(eligibleSlots[choiceIndex], action, maxLevel);
  }

  /**
   * Recover a spell slot
   * @param {object} slot - Slot object with level, current, max, slotKey
   * @param {object} action - Action object
   * @param {number} maxLevel - Maximum level that can be recovered
   */
  function recoverSpellSlot(slot, action, maxLevel) {
    // Increment the spell slot
    characterData.spellSlots[slot.slotKey] = Math.min(characterData.spellSlots[slot.slotKey] + 1, characterData.spellSlots[slot.maxKey]);

    if (typeof saveCharacterData === 'function') {
      saveCharacterData();
    }

    // Create description with resolved formula
    const description = `You expend a use of your Channel Divinity to fuel your spells. As a bonus action, you touch your holy symbol, utter a prayer, and regain one expended spell slot, the level of which can be no higher than ${maxLevel}.`;

    // Announce the action
    if (typeof announceAction === 'function') {
      announceAction({
        name: action.name,
        description: description,
        actionType: action.actionType || 'bonus'
      });
    }

    if (typeof showNotification === 'function') {
      showNotification(`Recovered Level ${slot.level} Spell Slot (${characterData.spellSlots[slot.slotKey]}/${characterData.spellSlots[slot.maxKey]})`, 'success');
    }

    // Refresh display
    if (typeof buildSheet === 'function') {
      buildSheet(characterData);
    }
  }

  // Export functions to globalThis
  Object.assign(globalThis, {
    // Core casting
    castSpell,
    castWithSlot,
    useClassResource,
    detectClassResources,

    // Announcements
    announceSpellDescription,
    announceSpellCast,

    // Helpers
    getSpellcastingAbilityMod,
    getSpellAttackBonus,
    calculateMetamagicCost,
    getAvailableMetamagic,
    handleRecoverSpellSlot,
    recoverSpellSlot
  });

  debug.log('Spell Casting module loaded');

})();
