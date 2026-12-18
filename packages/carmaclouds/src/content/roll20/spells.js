/** Spells cast from the sheet. Their attack and damage rolls come one by one from its dialog. */
import { postChatMessage } from './chat.js';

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
    resourceChanges
  } = normalizedSpellData;

  // What's special about this casting, shown after the spell's name
  const notes = [
    concentration && 'Concentration',
    ritual && 'Ritual',
    metamagicUsed?.length > 0 && metamagicUsed.map(m => m.name).join(', '),
    isCantrip && 'Cantrip',
    isFreecast && 'Free Cast',
    isUpcast && `Upcast to Level ${castLevel}`,
  ].filter(Boolean);
  const tags = notes.length > 0 ? ` (${notes.join(', ')})` : '';

  // Build announcement message
  let announcement = `&{template:default} {{name=${characterName} casts ${name}!${tags}}}`;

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
}
