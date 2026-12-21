/** A DiceCloud character for the Foundry tests: a sorcerer and paladin with a bit of everything. */
export const computed = (value) => ({ calculation: String(value), value });
const child = (type, parent, more) => ({ _id: `${parent}-${type}-${more.name || ''}`, type, parent: { id: parent }, ancestors: [{ id: parent }], ...more });
const skill = (variableName, name, skillType, value, proficiency, more = {}) => ({ _id: `sk-${name}`, type: 'skill', name, variableName, skillType, value, proficiency, ancestors: [], ...more });
const attribute = (id, name, variableName, attributeType, total, more = {}) => ({ _id: id, type: 'attribute', name, variableName, attributeType, total, value: total, ancestors: [], ...more });
export const raw = () => ({
  creature: { _id: 'abc', name: 'Mira', picture: 'https://example.com/mira.png', description: { text: 'A **bold** <bard>' } },
  variables: {
    strength: { total: 8 }, dexterity: { total: 16 }, constitution: { total: 14 },
    intelligence: { total: 6 }, wisdom: { total: 10 }, charisma: { total: 18 },
    charismaSave: { total: 7 }, strengthSave: { total: -1 },
    stealth: { total: 9 }, perception: { total: 3 }, arcana: { total: -2 },
    proficiencyBonus: { total: 3 }, armorClass: { total: 17 }, initiative: { total: 5 },
    hitPoints: { total: 38, value: 20 }, speed: { total: 30 }, flySpeed: { value: 60 }, level: { value: 5 },
  },
  properties: [
    attribute('slot1', '1st', 'slotLevel1', 'spellSlot', 4, { value: 1, damage: 3, spellSlotLevel: { value: 1 } }),
    attribute('res', 'Sorcery Points', 'sorceryPoints', 'resource', 5, { value: 2, damage: 3, reset: 'longRest' }),
    attribute('loh', 'Lay on Hands', 'layOnHands', 'healthBar', 10, { reset: 'longRest' }),
    attribute('luck', 'Luck Points', 'luckPoints', 'resource', 3, { reset: 'longRest' }),
    attribute('fey', 'Fey Step', 'feyStep', 'resource', 2, { reset: 'longRest' }),
    attribute('d6', 'd6 Hit Dice', 'd6HitDice', 'hitDice', 3, { hitDiceSize: 'd6', value: 2, damage: 1 }),
    attribute('d10', 'd10 Hit Dice', 'd10HitDice', 'hitDice', 2, { hitDiceSize: 'd10' }),
    { _id: 'sorc', type: 'class', name: 'Sorcerer', level: 3, variableName: 'sorcerer', ancestors: [] },
    { _id: 'pala', type: 'class', name: 'Paladin', level: 2, variableName: 'paladin', ancestors: [] },
    skill('charismaSave', 'Charisma Save', 'save', 8, 1), // a ring of protection on top
    skill('stealth', 'Stealth', 'skill', 9, 2, { ability: 'dexterity' }),
    skill('perception', 'Perception', 'skill', 1, 0.5, { ability: 'wisdom', advantage: 1 }),
    skill('commonLanguage', 'Common', 'language', 0, 1), skill('modron', 'Modron', 'language', 0, 1),
    skill('lightArmor', 'Light Armor', 'armor', 0, 1), skill('rapiers', 'Rapiers', 'weapon', 0, 1),
    skill('thievesTools', "Thieves' Tools", 'tool', 6, 1, { ability: 'dexterity' }),
    { _id: 'fire', type: 'spell', name: 'Fire Bolt', level: 1, school: 'evocation', range: '120 feet', castingTime: 'action', duration: '1 minute', verbal: true, somatic: true, material: 'a bit of ash', concentration: true, ancestors: [] },
    child('damage', 'fire', { amount: computed('2d10+4'), damageType: 'fire' }),
    child('savingThrow', 'fire', { dc: computed(15), stat: 'dexterity' }),
    attribute('acAttr', 'Armor Class', 'armorClass', 'stat', 17, { baseValue: computed(17) }),
    { _id: 'bark', type: 'toggle', name: 'Barkskin', variableName: 'barkskin', showUI: true, disabled: true, deactivatedBySelf: true, inactive: true, ancestors: [] },
    { _id: 'barkAC', type: 'effect', name: 'Barkskin', operation: 'add', stats: ['armorClass'], amount: computed(2), parent: { id: 'bark' }, ancestors: [{ id: 'bark' }], inactive: true, deactivatedByToggle: true, deactivatingToggleId: 'bark' },
    { _id: 'known', type: 'spellList', name: 'Paladin Spells', maxPrepared: computed(1), ancestors: [] },
    child('spell', 'known', { _id: 'bless', name: 'Bless', level: 1, prepared: true }),
    child('spell', 'known', { _id: 'bane', name: 'Bane', level: 1, prepared: false, deactivatedBySelf: true, inactive: true }),
    child('spell', 'known', { _id: 'aid', name: 'Aid', level: 2, prepared: false, deactivatedBySelf: true, inactive: true }),
    child('spell', 'known', { _id: 'smite', name: 'Divine Smite', level: 1, alwaysPrepared: true }),
    { _id: 'rapier', type: 'action', name: 'Rapier', actionType: 'attack', attackRoll: computed(6), uses: computed(3), usesUsed: 1, reset: 'shortRest', tags: [], ancestors: [] },
    child('damage', 'rapier', { amount: computed('1d8+3'), damageType: 'piercing' }),
    { _id: 'wings', type: 'feature', name: 'Dragon Wings', description: { text: 'You can fly.' }, ancestors: [] },
    { _id: 'rope', type: 'item', name: 'Rope', quantity: 2, weight: 10, ancestors: [] },
    { _id: 'potion', type: 'item', name: 'Potion of Healing', quantity: 3, weight: 0.5, value: 50, ancestors: [] },
    { _id: 'gold', type: 'item', name: 'Gold piece', quantity: 12, ancestors: [] },
  ],
});
