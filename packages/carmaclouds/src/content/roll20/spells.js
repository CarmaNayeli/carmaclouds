/** Spells cast from the sheet, posted with their attack and damage rolls. */
import { debug } from './env.js';
import { formatRollForRoll20, getColorEmoji, postChatMessage } from './chat.js';

/**
 * Normalizes popup/character sheet spell data into a common format for posting to Roll20
 * @param {Object} eventData - Raw spell data from popup sheet postMessage event
 * @returns {Object} Normalized spell data
 */
export function normalizePopupSpellData(eventData) {
  const spell = eventData.spellData || {};
  // Extract numeric level from "pact:X" format if needed
  let castLevel = eventData.castLevel || parseInt(spell.level) || 0;
  if (typeof castLevel === 'string' && castLevel.startsWith('pact:')) {
    castLevel = parseInt(castLevel.split(':')[1]) || 0;
  } else {
    castLevel = parseInt(castLevel) || 0;
  }
  const spellLevel = parseInt(spell.level) || 0;
  const characterName = eventData.characterName || 'Character';
  const notificationColor = eventData.color || eventData.notificationColor || '#3498db';

  return {
    // Basic spell info
    name: spell.name || eventData.spellName || 'Unknown Spell',
    characterName: characterName,
    level: spellLevel,
    castLevel: castLevel,
    school: spell.school,

    // Spell details
    castingTime: spell.castingTime,
    range: spell.range,
    duration: spell.duration,
    components: spell.components,
    source: spell.source,
    summary: spell.summary,
    description: spell.description,

    // Tags and modifiers
    concentration: spell.concentration,
    ritual: spell.ritual,
    isCantrip: spellLevel === 0,
    isFreecast: false,
    isUpcast: castLevel > spellLevel,

    // Metamagic and effects (popup doesn't send these yet, but prepared for future)
    metamagicUsed: eventData.metamagicUsed || [],
    effects: eventData.effects || [],

    // Resource usage (popup doesn't send these yet, but prepared for future)
    slotUsed: eventData.slotUsed,
    resourceChanges: eventData.resourceChanges || [],

    // Rolls (popup sends these separately via roll() function, but prepared for future)
    attackRoll: spell.attackRoll,
    damageRolls: spell.damageRolls || [],
    fallbackDamage: spell.damage,
    fallbackDamageType: spell.damageType,

    // Visual
    notificationColor: notificationColor
  };
}

/**
 * Posts a spell to Roll20 chat with full formatting
 * @param {Object} normalizedSpellData - Normalized spell data from normalizePopupSpellData()
 */
export function postSpellToRoll20(normalizedSpellData) {
  const {
    name,
    characterName,
    level,
    castLevel,
    school,
    castingTime,
    range,
    duration,
    components,
    source,
    summary,
    description,
    concentration,
    ritual,
    isCantrip,
    isFreecast,
    isUpcast,
    metamagicUsed,
    effects,
    slotUsed,
    resourceChanges,
    attackRoll,
    damageRolls,
    fallbackDamage,
    fallbackDamageType,
    notificationColor
  } = normalizedSpellData;

  // Get color emoji banner
  const colorEmoji = getColorEmoji(notificationColor);

  // Build tags string
  let tags = '';
  if (concentration) tags += ' 🧠 Concentration';
  if (ritual) tags += ' 📖 Ritual';
  if (metamagicUsed && metamagicUsed.length > 0) {
    const metamagicNames = metamagicUsed.map(m => m.name).join(', ');
    tags += ` ✨ ${metamagicNames}`;
  }
  if (isCantrip) tags += ' 🎯 Cantrip';
  if (isFreecast) tags += ' 🆓 Free Cast';
  if (isUpcast) tags += ` ⬆️ Upcast to Level ${castLevel}`;

  // Build announcement message
  let announcement = `&{template:default} {{name=${colorEmoji} ${characterName} casts ${name}!${tags}}}`;

  // Add spell level and school
  if (level > 0) {
    let levelText = `Level ${level}`;
    if (school) levelText += ` ${school}`;
    if (isUpcast) {
      levelText += ` (Upcast to Level ${castLevel})`;
    }
    announcement += ` {{Level=${levelText}}}`;
  } else if (school) {
    announcement += ` {{Level=${school} cantrip}}`;
  }

  // Add spell details
  if (castingTime) announcement += ` {{Casting Time=${castingTime}}}`;
  if (range) announcement += ` {{Range=${range}}}`;
  if (duration) announcement += ` {{Duration=${duration}}}`;
  if (components) announcement += ` {{Components=${components}}}`;
  if (source) announcement += ` {{Source=${source}}}`;

  // Add slot usage
  if (slotUsed && !isCantrip && !isFreecast) {
    announcement += ` {{Slot Used=${slotUsed.level} (${slotUsed.remaining}/${slotUsed.total} remaining)}}`;
  }

  // Add resource changes
  if (resourceChanges && resourceChanges.length > 0) {
    const resourceText = resourceChanges.map(change =>
      `${change.resource}: ${change.current}/${change.max}`
    ).join(', ');
    announcement += ` {{Resources=${resourceText}}}`;
  }

  // Add effects
  if (effects && effects.length > 0) {
    const effectsText = effects.map(effect => effect.description || effect.type).join(', ');
    announcement += ` {{Effects=${effectsText}}}`;
  }

  // Add summary and description
  if (summary) {
    announcement += ` {{Summary=${summary}}}`;
  }
  if (description) {
    announcement += ` {{Description=${description}}}`;
  }

  // Post the announcement
  postChatMessage(announcement);

  // Helper function to scale damage formula for upcasting
  const scaleFormulaForUpcast = (formula, baseLevel, actualCastLevel) => {
    if (!formula || baseLevel <= 0 || actualCastLevel <= baseLevel) return formula;

    // Replace slotLevel placeholder if present
    let scaledFormula = formula.replace(/slotLevel/gi, actualCastLevel);

    // If formula doesn't have slotLevel, try to scale it automatically
    if (scaledFormula === formula) {
      const levelDiff = actualCastLevel - baseLevel;
      const diceMatch = formula.match(/^(\d+)d(\d+)/);
      if (diceMatch && levelDiff > 0) {
        const baseDice = parseInt(diceMatch[1]);
        const dieSize = parseInt(diceMatch[2]);
        const scaledDice = baseDice + levelDiff;
        scaledFormula = formula.replace(/^(\d+)d(\d+)/, `${scaledDice}d${dieSize}`);
        debug.log(`📈 Scaled formula from ${formula} to ${scaledFormula} (upcast by ${levelDiff} levels)`);
      }
    }

    return scaledFormula;
  };

  // Roll attack if spell has attack roll
  if (attackRoll && attackRoll !== '(none)') {
    setTimeout(() => {
      try {
        const attackMsg = formatRollForRoll20({
          name: `${name} - Attack`,
          formula: attackRoll,
          characterName: characterName
        });
        postChatMessage(attackMsg);
      } catch (attackError) {
        debug.error(`❌ Failed to roll attack for ${name}:`, attackError);
        postChatMessage(`&{template:default} {{name=⚠️ Roll Failed}} {{error=Attack roll for ${name} failed: ${attackError.message}}}`);
      }
    }, 100);
  }

  // Roll damage(s) from damageRolls array - scale for upcasting
  if (damageRolls && Array.isArray(damageRolls) && damageRolls.length > 0) {
    damageRolls.forEach((roll, index) => {
      if (roll.damage) {
        setTimeout(() => {
          try {
            const damageType = roll.damageType || 'damage';
            const isHealing = damageType.toLowerCase() === 'healing';
            const isTempHP = damageType.toLowerCase().includes('temp');
            let rollName;
            if (isHealing) {
              rollName = `${name} - Healing`;
            } else if (isTempHP) {
              rollName = `${name} - Temp HP`;
            } else {
              rollName = roll.name || `${name} - ${damageType}`;
            }

            // Scale formula for upcasting
            const scaledFormula = scaleFormulaForUpcast(roll.damage, level, castLevel);

            const damageMsg = formatRollForRoll20({
              name: rollName,
              formula: scaledFormula,
              characterName: characterName
            });
            postChatMessage(damageMsg);
          } catch (damageError) {
            debug.error(`❌ Failed to roll damage for ${name}:`, damageError);
            postChatMessage(`&{template:default} {{name=⚠️ Roll Failed}} {{error=Damage roll ${index + 1} for ${name} failed: ${damageError.message}}}`);
          }
        }, 200 + (index * 100));
      }
    });
  } else if (fallbackDamage) {
    // Fallback to single damage field for backward compatibility
    setTimeout(() => {
      try {
        const damageType = fallbackDamageType || 'damage';
        const isHealing = damageType.toLowerCase() === 'healing';
        const rollName = isHealing ? `${name} - Healing` : `${name} - ${damageType}`;

        // Scale formula for upcasting
        const scaledFormula = scaleFormulaForUpcast(fallbackDamage, level, castLevel);

        const damageMsg = formatRollForRoll20({
          name: rollName,
          formula: scaledFormula,
          characterName: characterName
        });
        postChatMessage(damageMsg);
      } catch (damageError) {
        debug.error(`❌ Failed to roll damage for ${name}:`, damageError);
        postChatMessage(`&{template:default} {{name=⚠️ Roll Failed}} {{error=Damage roll for ${name} failed: ${damageError.message}}}`);
      }
    }, 200);
  }
}
