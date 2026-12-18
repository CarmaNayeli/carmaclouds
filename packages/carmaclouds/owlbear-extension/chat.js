/**
 * OwlCloud Chat Window Script
 *
 * Standalone chat interface for OwlCloud
 */

// Detailed logs, off by default because they can include character data. Turn on with
// localStorage.setItem('carmaclouds_debug', 'on') and reload.
function debugLog(...args) {
  try {
    if (localStorage.getItem('carmaclouds_debug') === 'on') console.log(...args);
  } catch { /* storage blocked */ }
}

/* global OBR */

// ============== State ==============

let currentCharacter = null;
let isOwlbearReady = false;
let currentPlayerId = null;

// ============== Theme Synchronization ==============

/**
 * Apply theme from sheet popover to chat window
 */
function applyThemeFromSheet() {
  try {
    // Get current theme from localStorage (set by sheet popover)
    const currentTheme = localStorage.getItem('owlcloud-theme');
    if (!currentTheme) return;

    // Define theme colors (same as sheet popover)
    const themes = {
      purple: {
        primary: '#8B5CF6',
        primaryLight: '#A78BFA',
        primaryLighter: '#C4B5FD',
        gradient: 'linear-gradient(135deg, #8B5CF6 0%, #A78BFA 100%)',
        bgPrimary: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
        bgSecondary: 'rgba(26, 26, 46, 0.8)',
        bgAccent: 'rgba(139, 92, 246, 0.15)',
        bgCard: 'rgba(139, 92, 246, 0.1)',
        bgHover: 'rgba(139, 92, 246, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      blue: {
        primary: '#3B82F6',
        primaryLight: '#60A5FA',
        primaryLighter: '#93C5FD',
        gradient: 'linear-gradient(135deg, #3B82F6 0%, #60A5FA 100%)',
        bgPrimary: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)',
        bgSecondary: 'rgba(15, 23, 42, 0.8)',
        bgAccent: 'rgba(59, 130, 246, 0.15)',
        bgCard: 'rgba(59, 130, 246, 0.1)',
        bgHover: 'rgba(59, 130, 246, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      green: {
        primary: '#10B981',
        primaryLight: '#34D399',
        primaryLighter: '#6EE7B7',
        gradient: 'linear-gradient(135deg, #10B981 0%, #34D399 100%)',
        bgPrimary: 'linear-gradient(135deg, #052e16 0%, #0a4d2a 50%, #0f6b3e 100%)',
        bgSecondary: 'rgba(5, 46, 22, 0.8)',
        bgAccent: 'rgba(16, 185, 129, 0.15)',
        bgCard: 'rgba(16, 185, 129, 0.1)',
        bgHover: 'rgba(16, 185, 129, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      red: {
        primary: '#EF4444',
        primaryLight: '#F87171',
        primaryLighter: '#FCA5A5',
        gradient: 'linear-gradient(135deg, #EF4444 0%, #F87171 100%)',
        bgPrimary: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #991b1b 100%)',
        bgSecondary: 'rgba(69, 10, 10, 0.8)',
        bgAccent: 'rgba(239, 68, 68, 0.15)',
        bgCard: 'rgba(239, 68, 68, 0.1)',
        bgHover: 'rgba(239, 68, 68, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      orange: {
        primary: '#F97316',
        primaryLight: '#FB923C',
        primaryLighter: '#FDBA74',
        gradient: 'linear-gradient(135deg, #F97316 0%, #FB923C 100%)',
        bgPrimary: 'linear-gradient(135deg, #431407 0%, #7c2d12 50%, #9a3412 100%)',
        bgSecondary: 'rgba(67, 20, 7, 0.8)',
        bgAccent: 'rgba(249, 115, 22, 0.15)',
        bgCard: 'rgba(249, 115, 22, 0.1)',
        bgHover: 'rgba(249, 115, 22, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      yellow: {
        primary: '#EAB308',
        primaryLight: '#FACC15',
        primaryLighter: '#FDE047',
        gradient: 'linear-gradient(135deg, #EAB308 0%, #FACC15 100%)',
        bgPrimary: 'linear-gradient(135deg, #422006 0%, #713f12 50%, #854d0e 100%)',
        bgSecondary: 'rgba(66, 34, 6, 0.8)',
        bgAccent: 'rgba(234, 179, 8, 0.15)',
        bgCard: 'rgba(234, 179, 8, 0.1)',
        bgHover: 'rgba(234, 179, 8, 0.2)',
        textPrimary: '#1f2937',
        textSecondary: '#374151',
        textMuted: '#6b7280',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      pink: {
        primary: '#EC4899',
        primaryLight: '#F472B6',
        primaryLighter: '#F9A8D4',
        gradient: 'linear-gradient(135deg, #EC4899 0%, #F472B6 100%)',
        bgPrimary: 'linear-gradient(135deg, #500724 0%, #831843 50%, #9f1239 100%)',
        bgSecondary: 'rgba(80, 7, 36, 0.8)',
        bgAccent: 'rgba(236, 72, 153, 0.15)',
        bgCard: 'rgba(236, 72, 153, 0.1)',
        bgHover: 'rgba(236, 72, 153, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      brown: {
        primary: '#92400E',
        primaryLight: '#B45309',
        primaryLighter: '#D97706',
        gradient: 'linear-gradient(135deg, #92400E 0%, #B45309 100%)',
        bgPrimary: 'linear-gradient(135deg, #1c0f0a 0%, #442c1e 50%, #5c341e 100%)',
        bgSecondary: 'rgba(28, 15, 10, 0.8)',
        bgAccent: 'rgba(146, 64, 14, 0.15)',
        bgCard: 'rgba(146, 64, 14, 0.1)',
        bgHover: 'rgba(146, 64, 14, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      grey: {
        primary: '#6B7280',
        primaryLight: '#9CA3AF',
        primaryLighter: '#D1D5DB',
        gradient: 'linear-gradient(135deg, #6B7280 0%, #9CA3AF 100%)',
        bgPrimary: 'linear-gradient(135deg, #1f2937 0%, #374151 50%, #4b5563 100%)',
        bgSecondary: 'rgba(31, 41, 55, 0.8)',
        bgAccent: 'rgba(107, 114, 128, 0.15)',
        bgCard: 'rgba(107, 114, 128, 0.1)',
        bgHover: 'rgba(107, 114, 128, 0.2)',
        textPrimary: '#e0e0e0',
        textSecondary: '#c0c0c0',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      black: {
        primary: '#1F2937',
        primaryLight: '#374151',
        primaryLighter: '#4B5563',
        gradient: 'linear-gradient(135deg, #1F2937 0%, #374151 100%)',
        bgPrimary: 'linear-gradient(135deg, #000000 0%, #111827 50%, #1f2937 100%)',
        bgSecondary: 'rgba(0, 0, 0, 0.8)',
        bgAccent: 'rgba(31, 41, 55, 0.15)',
        bgCard: 'rgba(31, 41, 55, 0.1)',
        bgHover: 'rgba(31, 41, 55, 0.2)',
        textPrimary: '#ffffff',
        textSecondary: '#e5e7eb',
        textMuted: '#9ca3af',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      },
      white: {
        primary: '#F9FAFB',
        primaryLight: '#F3F4F6',
        primaryLighter: '#E5E7EB',
        gradient: 'linear-gradient(135deg, #F9FAFB 0%, #F3F4F6 100%)',
        bgPrimary: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 50%, #e2e8f0 100%)',
        bgSecondary: 'rgba(248, 250, 252, 0.9)',
        bgAccent: 'rgba(249, 250, 251, 0.5)',
        bgCard: 'rgba(249, 250, 251, 0.8)',
        bgHover: 'rgba(241, 245, 249, 0.9)',
        textPrimary: '#1f2937',
        textSecondary: '#374151',
        textMuted: '#6b7280',
        textOnPrimary: '#ffffff',
        textOnLight: '#1f2937'
      }
    };

    const theme = themes[currentTheme];
    if (!theme) return;

    const root = document.documentElement;
    
    // Update CSS variables
    root.style.setProperty('--theme-primary', theme.primary);
    root.style.setProperty('--theme-primary-light', theme.primaryLight);
    root.style.setProperty('--theme-primary-lighter', theme.primaryLighter);
    root.style.setProperty('--theme-gradient', theme.gradient);
    root.style.setProperty('--theme-bg-primary', theme.bgPrimary);
    root.style.setProperty('--theme-bg-secondary', theme.bgSecondary);
    root.style.setProperty('--theme-bg-accent', theme.bgAccent);
    root.style.setProperty('--theme-bg-card', theme.bgCard);
    root.style.setProperty('--theme-bg-hover', theme.bgHover);
    root.style.setProperty('--theme-text-primary', theme.textPrimary);
    root.style.setProperty('--theme-text-secondary', theme.textSecondary);
    root.style.setProperty('--theme-text-muted', theme.textMuted);
    root.style.setProperty('--theme-text-on-primary', theme.textOnPrimary);
    root.style.setProperty('--theme-text-on-light', theme.textOnLight);
    
    // Update body background and color
    document.body.style.background = theme.bgPrimary;
    document.body.style.color = theme.textPrimary;
    
    debugLog(`Chat applied theme: ${currentTheme}`);
  } catch (error) {
    console.error('Failed to apply theme to chat:', error);
  }
}

/**
 * Listen for theme changes from sheet popover
 */
function setupThemeListener() {
  // Listen for storage changes (when theme changes in sheet popover)
  window.addEventListener('storage', (e) => {
    if (e.key === 'owlcloud-theme') {
      applyThemeFromSheet();
    }
  });
  
  // Also check periodically for theme changes
  setInterval(() => {
    applyThemeFromSheet();
  }, 1000);
}

// ============== DOM Elements ==============

const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const chatSendBtn = document.getElementById('chat-send-btn');
const chatCloseBtn = document.getElementById('chat-close-btn');
const characterNameEl = document.getElementById('character-name');

// ============== Owlbear SDK Initialization ==============

OBR.onReady(async () => {
  isOwlbearReady = true;
  debugLog('Owlbear SDK ready in chat window');

  // Initialize theme synchronization
  setupThemeListener();
  applyThemeFromSheet();

  unseen = OwlRoomChat.createReader();
  postToRoom = OwlRoomChat.createSender(OBR);

  // !roll uses Dice+ when the room has it.
  roller = OwlDice.createRoller(OBR, 'com.owlcloud.extension');
  for (const delay of [500, 5000]) {
    setTimeout(() => { if (!roller.isReady()) roller.askReady(); }, delay);
  }

  // Get player ID
  currentPlayerId = await OBR.player.getId();

  // The sheet's character, also when the player switches to another
  await checkForActiveCharacter();
  window.addEventListener('storage', (event) => {
    if (event.key === 'owlcloud-active-character') checkForActiveCharacter();
  });

  // Load chat history from metadata
  await loadChatHistory();

  // Messages from everyone in the room, the sheet's rolls among them
  OBR.room.onMetadataChange(showNewMessages);

  // Listen for roll mode changes from popover
  OBR.player.onChange(async (player) => {
    const rollMode = player.metadata?.['owlcloud.rollMode'];
    updateRollModeIndicator(rollMode || 'normal');
  });

  // Set initial roll mode
  const player = await OBR.player.getMetadata();
  updateRollModeIndicator(player['owlcloud.rollMode'] || 'normal');
});

// ============== Character Management ==============

/**
 * Check for active character
 */
async function checkForActiveCharacter() {
  try {
    // First try to get from localStorage (set by popover)
    const storedCharacter = localStorage.getItem('owlcloud-active-character');
    if (storedCharacter) {
      try {
        currentCharacter = JSON.parse(storedCharacter);
        characterNameEl.textContent = currentCharacter.name || 'Unknown Character';
        debugLog('Chat: Loaded character from localStorage:', currentCharacter.name);
        return;
      } catch (e) {
        console.warn('Failed to parse stored character:', e);
      }
    }

  } catch (error) {
    console.error('Error checking for active character:', error);
  }
}

// ============== Message Handling ==============

let unseen = null; // made once Owlbear is ready, like the next two
let postToRoom = null;
let roller = null;

/** Show the messages in the room that aren't shown yet. */
function showNewMessages(metadata) {
  const messages = unseen(metadata);
  for (const msg of messages) {
    displayChatMessage(msg.text, msg.type, msg.author, msg.timestamp, msg.details, msg.themeColor);
  }
  if (messages.length > 0) scrollChatToBottom();
}

async function loadChatHistory() {
  try {
    showNewMessages(await OBR.room.getMetadata());
  } catch (error) {
    console.error('Error loading chat history:', error);
  }
}

// ============== Chat Functions ==============

/**
 * Scroll chat to bottom
 */
function scrollChatToBottom() {
  setTimeout(() => {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }, 100);
}

/**
 * Display a message in the chat UI (local only, doesn't save to metadata)
 * @param {string} text - Message text
 * @param {string} type - Message type: 'system', 'roll', 'action', 'spell', 'combat', 'user'
 * @param {string} author - Message author (optional)
 * @param {number} timestamp - Message timestamp (optional)
 * @param {object} details - Message details (optional)
 * @param {string} themeColor - Theme color for author name (optional)
 */
function displayChatMessage(text, type = 'system', author = null, timestamp = null, details = null, themeColor = null) {
  const messageDiv = document.createElement('div');
  messageDiv.className = `chat-message ${/^[a-z]+$/.test(type) ? type : 'system'}`;

  const now = timestamp ? new Date(timestamp) : new Date();
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  // Messages come from room metadata, which every player in the room can write.
  // Build them as text nodes only: never put any of these values through innerHTML.
  const el = (tag, cls, content) => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = content;
    return node;
  };

  if (author) {
    const header = document.createElement('div');
    header.className = 'chat-message-header';
    const authorEl = el('span', 'chat-message-author', String(author));
    if (typeof themeColor === 'string' && /^#[0-9a-f]{6}$/i.test(themeColor)) authorEl.style.color = themeColor;
    header.append(authorEl, el('span', 'chat-message-time', timeStr));
    messageDiv.append(header);
  }
  messageDiv.append(el('div', 'chat-message-text', String(text ?? '')));

  // Add expandable details if present
  if (details) {
    const detailsEl = el('div', 'chat-message-details', typeof details === 'string' ? details : JSON.stringify(details, null, 2));
    detailsEl.style.cssText = 'display: none; white-space: pre-line; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--theme-border); font-size: 12px; color: var(--theme-text-muted);';
    messageDiv.append(detailsEl);

    // Make message clickable to toggle details
    messageDiv.style.cursor = 'pointer';
    messageDiv.title = 'Click to expand details';
    messageDiv.onclick = () => {
      const isHidden = detailsEl.style.display === 'none';
      detailsEl.style.display = isHidden ? 'block' : 'none';
      messageDiv.title = isHidden ? 'Click to collapse' : 'Click to expand details';
    };
  }

  chatMessages.appendChild(messageDiv);

  // Limit chat history to last 100 messages
  const messages = chatMessages.querySelectorAll('.chat-message');
  if (messages.length > 100) {
    messages[0].remove();
  }

  scrollChatToBottom();
}

/**
 * Add a message to chat and save to room metadata (shared with all players)
 * @param {string} text - Message text
 * @param {string} type - Message type: 'system', 'roll', 'action', 'spell', 'combat', 'user'
 * @param {string} author - Message author (optional)
 */
async function addChatMessageToMetadata(text, type = 'system', author = null, details = null) {
  if (!isOwlbearReady) return;

  try {
    // Get current theme color
    const currentTheme = localStorage.getItem('owlcloud-theme') || 'purple';
    const themeColors = {
      purple: '#8B5CF6',
      blue: '#3B82F6', 
      green: '#10B981',
      red: '#EF4444',
      orange: '#F97316',
      yellow: '#EAB308',
      pink: '#EC4899',
      brown: '#92400E',
      grey: '#6B7280',
      black: '#1F2937',
      white: '#F9FAFB'
    };
    const themeColor = themeColors[currentTheme] || themeColors.purple;

    await postToRoom({ text, type, author, details, playerId: currentPlayerId, themeColor });
  } catch (error) {
    console.error('Error adding message to metadata:', error);
  }
}

// ============== Dice Rolling ==============

/**
 * Build a stat lookup map from the stored character data.
 * Supports: {STR}, {DEX}, {CON}, {INT}, {WIS}, {CHA}, {PROF},
 *           {STR_SAVE} etc., and full skill names like {PERCEPTION}.
 */
function buildStatLookup(char) {
  if (!char) return {};
  const mods = char.attributeMods || {};
  const saves = char.savingThrows || {};
  const skills = char.skills || {};
  const prof = char.proficiencyBonus || 2;

  // Abbreviation → full name map
  const abilityMap = {
    STR: 'strength', DEX: 'dexterity', CON: 'constitution',
    INT: 'intelligence', WIS: 'wisdom', CHA: 'charisma'
  };

  const lookup = { PROF: prof, PROFICIENCY: prof };

  // Ability mod abbreviations and full names
  for (const [abbr, full] of Object.entries(abilityMap)) {
    const val = mods[full] ?? 0;
    lookup[abbr] = val;
    lookup[full.toUpperCase()] = val;
  }

  // Saving throws: {STR_SAVE}, {STRENGTH_SAVE}
  for (const [abbr, full] of Object.entries(abilityMap)) {
    const val = saves[full] ?? mods[full] ?? 0;
    lookup[`${abbr}_SAVE`] = val;
    lookup[`${full.toUpperCase()}_SAVE`] = val;
  }

  // Skills (camelCase keys from owlcloud_parsed_data)
  for (const [key, val] of Object.entries(skills)) {
    if (typeof val === 'number') {
      lookup[key.toUpperCase()] = val;
    } else if (val && typeof val.modifier === 'number') {
      lookup[key.toUpperCase()] = val.modifier;
    }
  }

  return lookup;
}

/**
 * Substitute {VAR} tokens in a formula string.
 * Returns the substituted formula, or null if an unknown variable is used.
 */
function substituteVars(formula, lookup) {
  let resolved = formula;
  const unknowns = [];

  resolved = resolved.replace(/\{([^}]+)\}/g, (_, name) => {
    const key = name.trim().toUpperCase();
    if (key in lookup) {
      const val = lookup[key];
      // Render negative modifiers with parentheses so they parse cleanly
      return val < 0 ? `(${val})` : String(val);
    }
    unknowns.push(name);
    return `{${name}}`;
  });

  return { resolved, unknowns };
}

/**
 * Send a user message
 */
async function sendChatMessage() {
  const text = chatInput.value.trim();
  if (!text) return;

  const characterName = currentCharacter?.name || 'You';

  // Handle !roll / !r command
  const rollMatch = text.match(/^!r(?:oll)?\s+(.+)/i);
  if (rollMatch) {
    chatInput.value = '';
    const rawFormula = rollMatch[1].trim();

    // Substitute {VAR} tokens with character stats
    const lookup = buildStatLookup(currentCharacter);
    const { resolved, unknowns } = substituteVars(rawFormula, lookup);

    if (!roller) return;
    if (unknowns.length > 0) {
      displayChatMessage(`Unknown variable(s): ${unknowns.map(u => `{${u}}`).join(', ')}`, 'system');
      return;
    }

    // "!roll 1d20+3 perception": words after the dice name the roll.
    const label = OwlDice.parse(resolved) ? '' : (resolved.match(/\s+([a-z][\w' -]*)$/i)?.[1] || '');
    const formula = label ? resolved.slice(0, -label.length).trim() : resolved;
    const result = await roller.roll(formula);
    if (!result) {
      displayChatMessage(`Invalid dice formula: ${rawFormula}`, 'system');
      return;
    }

    const d20 = OwlDice.keptD20(result.groups);
    const natural = d20 === 20 || d20 === 1 ? ` (natural ${d20})` : '';
    await addChatMessageToMetadata(
      `${label ? `${label}: ` : ''}${result.notation} = ${result.total}${natural}`, 'roll', characterName,
      [rawFormula === resolved ? '' : rawFormula, OwlDice.describe(result.groups)].filter(Boolean).join('\n'),
    );
    return;
  }

  // Add regular user message to shared chat
  chatInput.value = '';
  await addChatMessageToMetadata(text, 'user', characterName);
}

// ============== Event Listeners ==============

// Tells the sheet's chat button whether this window is open.
localStorage.setItem('owlcloud-chat-open', '1');
window.addEventListener('pagehide', () => localStorage.removeItem('owlcloud-chat-open'));

chatSendBtn.addEventListener('click', sendChatMessage);

chatInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    sendChatMessage();
  }
});

chatCloseBtn.addEventListener('click', async () => {
  if (isOwlbearReady) {
    try {
      await OBR.popover.close('com.owlcloud.chat');
    } catch (error) {
      console.error('Error closing chat:', error);
    }
  }
});

// ============== Roll Mode Indicator ==============

/**
 * Update the roll mode indicator badge
 */
function updateRollModeIndicator(mode) {
  const indicator = document.getElementById('roll-mode-indicator');
  if (!indicator) return;

  // Remove all mode classes
  indicator.classList.remove('advantage', 'disadvantage');

  // Set appropriate class and text
  if (mode === 'advantage') {
    indicator.classList.add('advantage');
    indicator.textContent = 'ADV';
  } else if (mode === 'disadvantage') {
    indicator.classList.add('disadvantage');
    indicator.textContent = 'DIS';
  } else {
    // Normal mode - hide indicator
    indicator.textContent = '';
  }
}

debugLog('Chat window initialized');
