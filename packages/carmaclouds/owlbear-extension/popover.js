/**
 * OwlCloud Owlbear Extension - Popover Script
 *
 * This script runs inside the Owlbear extension popover and:
 * 1. Communicates with the browser extension via window.postMessage
 * 2. Uses the Owlbear SDK to interact with the scene
 * 3. Displays character information and controls
 */

// Small line icons as inline SVG in the text color, sized to the text. The same
// shapes as core's common/icons.js, which this page doesn't load.
const ICON_PATHS = { 'chevron-down': 'M4 6l4 4 4-4', 'chevron-up': 'M4 10l4-4 4 4', 'chevron-right': 'M6 4l4 4-4 4' };
function ccIcon(name) {
  return `<svg class="cc-icon" aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="1em" height="1em" style="vertical-align: -0.125em;"><path d="${ICON_PATHS[name] || ICON_PATHS['chevron-down']}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// Detailed logs, off by default because they can include character data. Turn on with
// localStorage.setItem('carmaclouds_debug', 'on') and reload.
function debugLog(...args) {
  try {
    if (localStorage.getItem('carmaclouds_debug') === 'on') console.log(...args);
  } catch { /* storage blocked */ }
}

/* global OBR, buildImage */

// ============== State ==============

let currentCharacter = null;
let allCharacters = [];
let isOwlbearReady = false;
let sheetView = null; // the standard view, made below by sheet-view.js
let rollMode = 'normal'; // 'advantage', 'normal', or 'disadvantage'

// Dice+ integration
const OWLCLOUD_EXTENSION_ID = 'com.owlcloud.extension';

// Supabase configuration
const SUPABASE_URL = 'https://luiesmfjdcmpywavvfqm.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U';
const SUPABASE_HEADERS = {
  'apikey': SUPABASE_ANON_KEY,
  'Content-Type': 'application/json'
};

// Supabase Auth
let supabase = null;
let currentUser = null;

/**
 * Headers for calls that touch the user's data. The server identifies the caller
 * from this session token alone, never from ids in the URL or body.
 */
async function getAuthHeaders() {
  const { data } = supabase ? await supabase.auth.getSession() : { data: null };
  const token = data?.session?.access_token;
  if (!token) throw new Error('Please sign in first.');
  return { ...SUPABASE_HEADERS, 'Authorization': `Bearer ${token}` };
}

// ============== DOM Elements ==============

const statusText = document.getElementById('status-text');
const characterSection = document.getElementById('character-section');
const noCharacterSection = document.getElementById('no-character-section');
const characterInfo = document.getElementById('character-info');
const syncCharacterBtn = document.getElementById('sync-character-btn');
const linkExtensionBtn = document.getElementById('link-extension-btn');
const openChatWindowBtn = document.getElementById('open-chat-window-btn');

// ============== Theme Management ==============

/**
 * Helper function to generate complementary background colors
 * This creates a harmonious color palette based on the primary color
 */
function generateComplementaryBackgrounds(primaryColor) {
  // Convert hex to RGB
  const hex = primaryColor.replace('#', '');
  const r = parseInt(hex.substr(0, 2), 16);
  const g = parseInt(hex.substr(2, 2), 16);
  const b = parseInt(hex.substr(4, 2), 16);
  
  // Create complementary background variations
  // These are carefully crafted to provide good contrast and harmony
  const backgrounds = {
    // Dark gradient background (complementary to primary)
    bgPrimary: `linear-gradient(135deg, 
      rgba(${Math.max(0, r - 80)}, ${Math.max(0, g - 80)}, ${Math.max(0, b - 80)}, 1) 0%, 
      rgba(${Math.max(0, r - 60)}, ${Math.max(0, g - 60)}, ${Math.max(0, b - 60)}, 1) 50%, 
      rgba(${Math.max(0, r - 40)}, ${Math.max(0, g - 40)}, ${Math.max(0, b - 40)}, 1) 100%)`,
    
    // Semi-transparent secondary background
    bgSecondary: `rgba(${Math.max(0, r - 100)}, ${Math.max(0, g - 100)}, ${Math.max(0, b - 100)}, 0.8)`,
    
    // Light accent background
    bgAccent: `rgba(${r}, ${g}, ${b}, 0.15)`,
    
    // Card background
    bgCard: `rgba(${r}, ${g}, ${b}, 0.1)`,
    
    // Hover state
    bgHover: `rgba(${r}, ${g}, ${b}, 0.2)`
  };
  
  return backgrounds;
}

/**
 * Theme manager for OBR extension
 */
const ThemeManager = {
  // Predefined themes
  themes: {
    purple: {
      name: 'Purple',
      primary: '#8B5CF6',
      primaryLight: '#A78BFA',
      primaryLighter: '#C4B5FD',
      gradient: 'linear-gradient(135deg, #8B5CF6 0%, #A78BFA 100%)',
      background: 'rgba(139, 92, 246, 0.1)',
      border: 'rgba(139, 92, 246, 0.3)',
      shadow: 'rgba(139, 92, 246, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
      bgSecondary: 'rgba(26, 26, 46, 0.8)',
      bgAccent: 'rgba(139, 92, 246, 0.15)',
      bgCard: 'rgba(139, 92, 246, 0.1)',
      bgHover: 'rgba(139, 92, 246, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    blue: {
      name: 'Blue',
      primary: '#3B82F6',
      primaryLight: '#60A5FA',
      primaryLighter: '#93C5FD',
      gradient: 'linear-gradient(135deg, #3B82F6 0%, #60A5FA 100%)',
      background: 'rgba(59, 130, 246, 0.1)',
      border: 'rgba(59, 130, 246, 0.3)',
      shadow: 'rgba(59, 130, 246, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)',
      bgSecondary: 'rgba(15, 23, 42, 0.8)',
      bgAccent: 'rgba(59, 130, 246, 0.15)',
      bgCard: 'rgba(59, 130, 246, 0.1)',
      bgHover: 'rgba(59, 130, 246, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    green: {
      name: 'Green',
      primary: '#10B981',
      primaryLight: '#34D399',
      primaryLighter: '#6EE7B7',
      gradient: 'linear-gradient(135deg, #10B981 0%, #34D399 100%)',
      background: 'rgba(16, 185, 129, 0.1)',
      border: 'rgba(16, 185, 129, 0.3)',
      shadow: 'rgba(16, 185, 129, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #052e16 0%, #0a4d2a 50%, #0f6b3e 100%)',
      bgSecondary: 'rgba(5, 46, 22, 0.8)',
      bgAccent: 'rgba(16, 185, 129, 0.15)',
      bgCard: 'rgba(16, 185, 129, 0.1)',
      bgHover: 'rgba(16, 185, 129, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    red: {
      name: 'Red',
      primary: '#EF4444',
      primaryLight: '#F87171',
      primaryLighter: '#FCA5A5',
      gradient: 'linear-gradient(135deg, #EF4444 0%, #F87171 100%)',
      background: 'rgba(239, 68, 68, 0.1)',
      border: 'rgba(239, 68, 68, 0.3)',
      shadow: 'rgba(239, 68, 68, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #991b1b 100%)',
      bgSecondary: 'rgba(69, 10, 10, 0.8)',
      bgAccent: 'rgba(239, 68, 68, 0.15)',
      bgCard: 'rgba(239, 68, 68, 0.1)',
      bgHover: 'rgba(239, 68, 68, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    orange: {
      name: 'Orange',
      primary: '#F97316',
      primaryLight: '#FB923C',
      primaryLighter: '#FDBA74',
      gradient: 'linear-gradient(135deg, #F97316 0%, #FB923C 100%)',
      background: 'rgba(249, 115, 22, 0.1)',
      border: 'rgba(249, 115, 22, 0.3)',
      shadow: 'rgba(249, 115, 22, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #431407 0%, #7c2d12 50%, #9a3412 100%)',
      bgSecondary: 'rgba(67, 20, 7, 0.8)',
      bgAccent: 'rgba(249, 115, 22, 0.15)',
      bgCard: 'rgba(249, 115, 22, 0.1)',
      bgHover: 'rgba(249, 115, 22, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    yellow: {
      name: 'Gold',
      primary: '#EAB308',
      primaryLight: '#FACC15',
      primaryLighter: '#FDE047',
      gradient: 'linear-gradient(135deg, #EAB308 0%, #FACC15 100%)',
      background: 'rgba(234, 179, 8, 0.1)',
      border: 'rgba(234, 179, 8, 0.3)',
      shadow: 'rgba(234, 179, 8, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #422006 0%, #713f12 50%, #854d0e 100%)',
      bgSecondary: 'rgba(66, 34, 6, 0.8)',
      bgAccent: 'rgba(234, 179, 8, 0.15)',
      bgCard: 'rgba(234, 179, 8, 0.1)',
      bgHover: 'rgba(234, 179, 8, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    pink: {
      name: 'Pink',
      primary: '#EC4899',
      primaryLight: '#F472B6',
      primaryLighter: '#F9A8D4',
      gradient: 'linear-gradient(135deg, #EC4899 0%, #F472B6 100%)',
      background: 'rgba(236, 72, 153, 0.1)',
      border: 'rgba(236, 72, 153, 0.3)',
      shadow: 'rgba(236, 72, 153, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #500724 0%, #831843 50%, #9f1239 100%)',
      bgSecondary: 'rgba(80, 7, 36, 0.8)',
      bgAccent: 'rgba(236, 72, 153, 0.15)',
      bgCard: 'rgba(236, 72, 153, 0.1)',
      bgHover: 'rgba(236, 72, 153, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    brown: {
      name: 'Brown',
      primary: '#92400E',
      primaryLight: '#B45309',
      primaryLighter: '#D97706',
      gradient: 'linear-gradient(135deg, #92400E 0%, #B45309 100%)',
      background: 'rgba(146, 64, 14, 0.1)',
      border: 'rgba(146, 64, 14, 0.3)',
      shadow: 'rgba(146, 64, 14, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #1c0f0a 0%, #442c1e 50%, #5c341e 100%)',
      bgSecondary: 'rgba(28, 15, 10, 0.8)',
      bgAccent: 'rgba(146, 64, 14, 0.15)',
      bgCard: 'rgba(146, 64, 14, 0.1)',
      bgHover: 'rgba(146, 64, 14, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    grey: {
      name: 'Grey',
      primary: '#6B7280',
      primaryLight: '#9CA3AF',
      primaryLighter: '#D1D5DB',
      gradient: 'linear-gradient(135deg, #6B7280 0%, #9CA3AF 100%)',
      background: 'rgba(107, 114, 128, 0.1)',
      border: 'rgba(107, 114, 128, 0.3)',
      shadow: 'rgba(107, 114, 128, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #1f2937 0%, #374151 50%, #4b5563 100%)',
      bgSecondary: 'rgba(31, 41, 55, 0.8)',
      bgAccent: 'rgba(107, 114, 128, 0.15)',
      bgCard: 'rgba(107, 114, 128, 0.1)',
      bgHover: 'rgba(107, 114, 128, 0.2)',
      // Text colors with proper contrast
      textPrimary: '#e0e0e0',
      textSecondary: '#c0c0c0',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    black: {
      name: 'Black',
      primary: '#1F2937',
      primaryLight: '#374151',
      primaryLighter: '#4B5563',
      gradient: 'linear-gradient(135deg, #1F2937 0%, #374151 100%)',
      background: 'rgba(31, 41, 55, 0.1)',
      border: 'rgba(31, 41, 55, 0.3)',
      shadow: 'rgba(31, 41, 55, 0.4)',
      // Complementary background colors
      bgPrimary: 'linear-gradient(135deg, #000000 0%, #111827 50%, #1f2937 100%)',
      bgSecondary: 'rgba(0, 0, 0, 0.8)',
      bgAccent: 'rgba(31, 41, 55, 0.15)',
      bgCard: 'rgba(31, 41, 55, 0.1)',
      bgHover: 'rgba(31, 41, 55, 0.2)',
      // Text colors with proper contrast (dark theme - white text)
      textPrimary: '#ffffff',
      textSecondary: '#e5e7eb',
      textMuted: '#9ca3af',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    },
    white: {
      name: 'White',
      primary: '#F9FAFB',
      primaryLight: '#F3F4F6',
      primaryLighter: '#E5E7EB',
      gradient: 'linear-gradient(135deg, #F9FAFB 0%, #F3F4F6 100%)',
      background: 'rgba(249, 250, 251, 0.1)',
      border: 'rgba(249, 250, 251, 0.3)',
      shadow: 'rgba(249, 250, 251, 0.4)',
      // Complementary background colors (light theme)
      bgPrimary: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 50%, #e2e8f0 100%)',
      bgSecondary: 'rgba(248, 250, 252, 0.9)',
      bgAccent: 'rgba(249, 250, 251, 0.5)',
      bgCard: 'rgba(249, 250, 251, 0.8)',
      bgHover: 'rgba(241, 245, 249, 0.9)',
      // Text colors with proper contrast (light theme - dark text)
      textPrimary: '#1f2937',
      textSecondary: '#374151',
      textMuted: '#6b7280',
      textOnPrimary: '#ffffff',
      textOnLight: '#1f2937'
    }
  },

  // Current active theme
  currentTheme: 'purple',

  /**
   * Initialize theme manager
   */
  init() {
    // Load saved theme from localStorage
    const savedTheme = localStorage.getItem('owlcloud-theme');
    if (savedTheme && this.themes[savedTheme]) {
      this.currentTheme = savedTheme;
    }
    this.applyTheme();
  },

  /**
   * Apply current theme to all elements
   */
  applyTheme() {
    const theme = this.themes[this.currentTheme];
    if (!theme) return;

    // Update CSS variables
    this.updateCSSVariables(theme);
    
    // Update inline styles in JavaScript
    this.updateInlineStyles(theme);
    
    // Handle special text color adjustments for light themes
    this.updateTextColors(theme);
    
    // Save to localStorage
    localStorage.setItem('owlcloud-theme', this.currentTheme);
    
    debugLog(`Applied theme: ${theme.name}`);
  },

  /**
   * Update text colors for light themes to ensure readability
   */
  updateTextColors(theme) {
    const root = document.documentElement;
    
    // Adjust text colors for specific themes
    if (theme.name === 'White') {
      // Light theme - use dark text throughout
      root.style.setProperty('--theme-text-primary', '#1f2937');
      root.style.setProperty('--theme-text-secondary', '#374151');
      root.style.setProperty('--theme-text-muted', '#6b7280');
      root.style.setProperty('--theme-text-on-primary', '#ffffff');
      root.style.setProperty('--theme-text-on-light', '#1f2937');
    } else if (theme.name === 'Black') {
      // Dark theme - use white text throughout
      root.style.setProperty('--theme-text-primary', '#ffffff');
      root.style.setProperty('--theme-text-secondary', '#e5e7eb');
      root.style.setProperty('--theme-text-muted', '#9ca3af');
      root.style.setProperty('--theme-text-on-primary', '#ffffff');
      root.style.setProperty('--theme-text-on-light', '#1f2937');
    } else if (theme.name === 'Gold') {
      // Gold theme - use dark text for readability
      root.style.setProperty('--theme-text-primary', '#1f2937');
      root.style.setProperty('--theme-text-secondary', '#374151');
      root.style.setProperty('--theme-text-muted', '#6b7280');
      root.style.setProperty('--theme-text-on-primary', '#ffffff');
      root.style.setProperty('--theme-text-on-light', '#1f2937');
    } else {
      // All other themes - use light text on dark backgrounds
      root.style.setProperty('--theme-text-primary', '#e0e0e0');
      root.style.setProperty('--theme-text-secondary', '#c0c0c0');
      root.style.setProperty('--theme-text-muted', '#9ca3af');
      root.style.setProperty('--theme-text-on-primary', '#ffffff');
      root.style.setProperty('--theme-text-on-light', '#1f2937');
    }
  },

  /**
   * Update CSS custom properties
   */
  updateCSSVariables(theme) {
    const root = document.documentElement;
    root.style.setProperty('--theme-primary', theme.primary);
    root.style.setProperty('--theme-primary-light', theme.primaryLight);
    root.style.setProperty('--theme-primary-lighter', theme.primaryLighter);
    root.style.setProperty('--theme-gradient', theme.gradient);
    root.style.setProperty('--theme-background', theme.background);
    root.style.setProperty('--theme-border', theme.border);
    root.style.setProperty('--theme-shadow', theme.shadow);
    
    // Apply complementary background colors
    if (theme.bgPrimary) {
      root.style.setProperty('--theme-bg-primary', theme.bgPrimary);
      document.body.style.background = theme.bgPrimary;
    }
    if (theme.bgSecondary) {
      root.style.setProperty('--theme-bg-secondary', theme.bgSecondary);
      // Update container background
      const container = document.querySelector('.container');
      if (container) {
        container.style.background = theme.bgSecondary;
      }
    }
    if (theme.bgAccent) {
      root.style.setProperty('--theme-bg-accent', theme.bgAccent);
    }
    if (theme.bgCard) {
      root.style.setProperty('--theme-bg-card', theme.bgCard);
    }
    if (theme.bgHover) {
      root.style.setProperty('--theme-bg-hover', theme.bgHover);
    }
    
    // Apply text colors with proper contrast
    if (theme.textPrimary) {
      root.style.setProperty('--theme-text-primary', theme.textPrimary);
      document.body.style.color = theme.textPrimary;
    }
    if (theme.textSecondary) {
      root.style.setProperty('--theme-text-secondary', theme.textSecondary);
    }
    if (theme.textMuted) {
      root.style.setProperty('--theme-text-muted', theme.textMuted);
    }
    if (theme.textOnPrimary) {
      root.style.setProperty('--theme-text-on-primary', theme.textOnPrimary);
    }
    if (theme.textOnLight) {
      root.style.setProperty('--theme-text-on-light', theme.textOnLight);
    }
  },

  /**
   * Update inline styles that use hardcoded colors
   */
  updateInlineStyles(theme) {
    // This will be expanded to update all hardcoded color references
    // For now, we'll focus on the most common ones
    this.updateCharacterPortraits(theme);
    this.updateCircularImageBorders(theme);
  },

  /**
   * Update character portrait borders
   */
  updateCharacterPortraits(theme) {
    const portraits = document.querySelectorAll('#settings-portrait, .character-portrait');
    portraits.forEach(portrait => {
      if (portrait) {
        portrait.style.borderColor = theme.primary;
        portrait.style.boxShadow = `0 4px 12px ${theme.shadow}`;
      }
    });
  },

  /**
   * Update circular image borders (for tokens)
   */
  updateCircularImageBorders(theme) {
    // This will be called when creating circular images
    // The actual border color will be updated in the createCircularImage function
  },

  /**
   * Switch to a different theme
   */
  switchTheme(themeName) {
    if (this.themes[themeName]) {
      this.currentTheme = themeName;
      this.applyTheme();
      return true;
    }
    return false;
  },

  /**
   * Get current theme
   */
  getCurrentTheme() {
    return this.themes[this.currentTheme];
  },

  /**
   * Get all available themes
   */
  getAvailableThemes() {
    return Object.keys(this.themes).map(key => ({
      key,
      ...this.themes[key]
    }));
  }
};

/**
 * Initialize theme selector
 */
function initializeThemeSelector() {
  const themeSelector = document.getElementById('theme-selector');
  if (!themeSelector) return;

  const themes = ThemeManager.getAvailableThemes();
  const currentTheme = ThemeManager.getCurrentTheme();

  themes.forEach(theme => {
    const themeOption = document.createElement('div');
    themeOption.className = `theme-option ${theme.key === ThemeManager.currentTheme ? 'active' : ''}`;
    themeOption.dataset.theme = theme.key;
    
    themeOption.innerHTML = `
      <div class="theme-color-preview" style="background: ${theme.primary}"></div>
      <div class="theme-name">${theme.name}</div>
    `;

    themeOption.addEventListener('click', () => {
      // Remove active class from all options
      document.querySelectorAll('.theme-option').forEach(opt => opt.classList.remove('active'));
      
      // Add active class to clicked option
      themeOption.classList.add('active');
      
      // Switch theme
      ThemeManager.switchTheme(theme.key);
    });

    themeSelector.appendChild(themeOption);
  });
  
  // Initialize collapsible theme section
  initializeCollapsibleThemeSection();
}

/**
 * Initialize collapsible theme section
 */
function initializeCollapsibleThemeSection() {
  const themeHeader = document.getElementById('theme-section-header');
  const themeContent = document.getElementById('theme-section-content');
  
  if (!themeHeader || !themeContent) return;
  
  // Set initial state (collapsed by default)
  let isExpanded = false;
  themeContent.classList.add('collapsed');
  themeHeader.classList.add('collapsed');
  
  // Set initial arrow state (pointing right when collapsed)
  const arrow = themeHeader.querySelector('span');
  if (arrow) {
    arrow.style.transform = 'rotate(-90deg)';
  }
  
  themeHeader.addEventListener('click', () => {
    isExpanded = !isExpanded;
    
    if (isExpanded) {
      themeContent.classList.remove('collapsed');
      themeHeader.classList.remove('collapsed');
      if (arrow) {
        arrow.style.transform = 'rotate(0deg)';
      }
    } else {
      themeContent.classList.add('collapsed');
      themeHeader.classList.add('collapsed');
      if (arrow) {
        arrow.style.transform = 'rotate(-90deg)';
      }
    }
  });
}

// ============== Tab Management ==============

/**
 * Initialize tab switching functionality
 */
function initializeTabs() {
  const tabButtons = document.querySelectorAll('.tab-button');
  const tabsNav = document.querySelector('.tabs-nav');

  // Add mouse wheel scrolling to tab navigation
  if (tabsNav) {
    tabsNav.addEventListener('wheel', (e) => {
      e.preventDefault();
      tabsNav.scrollLeft += e.deltaY;
    });
  }

  tabButtons.forEach(button => button.addEventListener('click', () => {
    tabPicked = true;
    showTab(button.getAttribute('data-tab'));
  }));
}

let tabPicked = false; // the player has chosen a tab since the panel opened

/** Show one tab. 'sheet' is the standard view, whose tabs sheet-view.js makes. */
function showTab(tabName) {
  document.querySelectorAll('.tab-button').forEach((button) => button.classList.toggle('active', button.dataset.tab === tabName));
  document.querySelectorAll('.tab-content').forEach((content) => content.classList.toggle('active', content.id === `tab-${tabName}`));
  const inSettings = tabName === 'settings';
  document.getElementById('branding-header').style.display = inSettings ? 'block' : 'none';
  document.getElementById('character-header').style.display = inSettings ? 'none' : 'block';
  sheetView?.shownTab(tabName);
}

// Initialize tabs when DOM is ready
initializeTabs();

// ============== Owlbear SDK Initialization ==============

OBR.onReady(async () => {
  isOwlbearReady = true;
  debugLog('Owlbear SDK ready');
  if (statusText) statusText.textContent = 'Connected to Owlbear Rodeo';

  // Fit the sheet (and the chat window) to Owlbear's window, now and when it changes.
  await fitPanels();
  setInterval(fitPanels, 3000);

  roller = OwlDice.createRoller(OBR, OWLCLOUD_EXTENSION_ID);
  postToRoom = OwlRoomChat.createSender(OBR);

  // Restore the session first: characters are loaded by account.
  await initializeSupabaseAuth();

  // Check for active character
  checkForActiveCharacter();

  // Note: We don't auto-refresh character data because the local sheet state
  // is the source of truth during gameplay. Only sync when user explicitly requests it.

  // 3D dice, if the room has Dice+. Extensions load in any order, so ask twice.
  for (const delay of [500, 5000]) {
    setTimeout(() => { if (!roller.isReady()) roller.askReady(); }, delay);
  }
});

// ============== Supabase Auth ==============

/**
 * Initialize Supabase Auth client and check for existing session
 */
async function initializeSupabaseAuth() {
  try {
    // Initialize Supabase client (createSupabaseClient is loaded from popover.html)
    supabase = window.createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });

    // Check for existing session
    const { data: { session } } = await supabase.auth.getSession();

    if (session) {
      currentUser = session.user;
      debugLog('User already signed in:', currentUser.email);
      updateAuthUI();
    } else {
      debugLog('No active session');
      updateAuthUI();
    }

    // Listen for auth state changes
    supabase.auth.onAuthStateChange((event, session) => {
      debugLog('Auth state changed:', event);
      currentUser = session?.user || null;
      updateAuthUI();

      // Refresh character data when user signs in/out. Deferred because
      // supabase-js deadlocks if auth methods are called inside this callback.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        setTimeout(checkForActiveCharacter, 0);
      }
    });
  } catch (error) {
    console.error('Failed to initialize Supabase Auth:', error);
    // Still show the auth UI even if initialization fails
    updateAuthUI();
  }
}

/**
 * Sign in with email/password
 */
async function signIn(email, password) {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    debugLog('Signed in successfully');
    return { success: true };
  } catch (error) {
    console.error('Sign in error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Sign up with email/password
 */
async function signUp(email, password) {
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: 'https://carmaclouds.com/confirmed' }
    });

    if (error) throw error;

    debugLog('Signed up successfully');
    return { success: true, confirm: !data?.session };
  } catch (error) {
    console.error('Sign up error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Sign out
 */
async function signOut() {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;

    debugLog('Signed out successfully');
    return { success: true };
  } catch (error) {
    console.error('Sign out error:', error);
    return { success: false, error: error.message };
  }
}

// Expose signOut to window for onclick handler
window.signOut = signOut;

/**
 * Update auth UI based on current user state
 */
function updateAuthUI() {
  debugLog('[Owlbear] Updating auth UI, currentUser:', currentUser);
  const authSection = document.getElementById('auth-section');
  debugLog('[Owlbear] auth-section element:', authSection);
  if (!authSection) {
    console.error('[Owlbear] auth-section element not found!');
    return;
  }

  if (currentUser) {
    // User is signed in
    debugLog('[Owlbear] User signed in, showing logged in view');
    authSection.innerHTML = `
      <div style="padding: 16px; background: var(--theme-background); border-radius: 8px; border: 1px solid var(--theme-border);">
        <div style="margin-bottom: 12px;">
          <div style="font-size: 12px; color: var(--theme-primary-light); margin-bottom: 4px;">Signed in as</div>
          <div style="font-weight: 600; color: #e0e0e0;">${escapeAttr(currentUser.email)}</div>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <button
            onclick="handleFetchCharacter()"
            id="fetch-character-btn"
            style="width: 100%; padding: 8px; background: var(--theme-gradient); border: none; border-radius: 6px; color: white; font-weight: 600; cursor: pointer; transition: all 0.2s;">
            Fetch Character
          </button>
          ${currentCharacter ? `
          <button
            onclick="handleUnsyncCharacter()"
            id="unsync-character-btn"
            style="width: 100%; padding: 8px; background: rgba(251, 146, 60, 0.2); border: 1px solid #FB923C; border-radius: 6px; color: #FB923C; font-weight: 600; cursor: pointer; transition: all 0.2s;">
            Unsync from Owlbear
          </button>
          ` : ''}
          <button
            onclick="signOut()"
            style="width: 100%; padding: 8px; background: rgba(239, 68, 68, 0.2); border: 1px solid #EF4444; border-radius: 6px; color: #EF4444; font-weight: 600; cursor: pointer; transition: all 0.2s;">
            Sign Out
          </button>
        </div>
        <div id="fetch-status" style="margin-top: 8px; font-size: 12px; display: none;"></div>
      </div>
    `;
  } else {
    // User is not signed in
    authSection.innerHTML = `
      <div style="padding: 16px; background: rgba(59, 130, 246, 0.1); border-radius: 8px; border: 1px solid rgba(59, 130, 246, 0.3);">
        <div style="font-weight: 600; color: var(--theme-primary-light); font-size: 14px; margin-bottom: 8px;">
          Cross-Device Character Sync
        </div>
        <div style="margin-bottom: 12px; color: #c0c0c0; font-size: 12px; line-height: 1.4;">
          Create a free account to access your characters from any device. This is separate from your DiceCloud login.
        </div>
        <form id="auth-form" onsubmit="event.preventDefault(); handleSignIn(); return false;" style="display: flex; flex-direction: column; gap: 8px;">
          <input
            type="email"
            id="auth-email"
            placeholder="Email"
            required
            autocomplete="email"
            style="padding: 8px 12px; background: rgba(255, 255, 255, 0.05); border: 1px solid var(--theme-border); border-radius: 6px; color: #e0e0e0; font-size: 14px;">
          <div style="position: relative;">
            <input
              type="password"
              id="auth-password"
              placeholder="Password (min 6 characters)"
              required
              autocomplete="current-password"
              style="padding: 8px 12px; padding-right: 40px; background: rgba(255, 255, 255, 0.05); border: 1px solid var(--theme-border); border-radius: 6px; color: #e0e0e0; font-size: 14px; width: 100%;">
            <button
              type="button"
              onclick="togglePasswordVisibility('auth-password', 'toggle-password-btn')"
              id="toggle-password-btn"
              aria-label="Toggle password visibility"
              style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%); background: transparent; border: none; color: #888; cursor: pointer; padding: 4px; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
            </button>
          </div>
          <div style="display: flex; gap: 8px;">
            <button
              type="submit"
              style="flex: 1; padding: 8px; background: var(--theme-gradient); border: none; border-radius: 6px; color: white; font-weight: 600; cursor: pointer; transition: all 0.2s;">
              Sign In
            </button>
            <button
              type="button"
              onclick="handleSignUp()"
              style="flex: 1; padding: 8px; background: var(--theme-background); border: 1px solid var(--theme-primary); border-radius: 6px; color: var(--theme-primary-light); font-weight: 600; cursor: pointer; transition: all 0.2s;">
              Sign Up
            </button>
          </div>
          <div style="color: #888; font-size: 11px; margin-top: 4px; text-align: center;">
            New? Click <strong>Sign Up</strong> to create an account
          </div>
          <div style="font-size: 11px; text-align: center;">
            <a href="https://carmaclouds.com/reset-password" target="_blank" rel="noopener noreferrer" style="color: var(--theme-primary-light);">Forgot your password?</a>
          </div>
          <div id="auth-error" style="color: #EF4444; font-size: 12px; margin-top: 4px; display: none;"></div>
          <div id="auth-success" style="color: #10B981; font-size: 12px; margin-top: 4px; padding: 8px; background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 4px; display: none; transition: opacity 0.3s ease-out;"></div>
        </form>
      </div>
    `;
  }
}

/**
 * Format Supabase auth errors to be more user-friendly
 */
function formatAuthError(error) {
  const message = error?.message || '';

  if (message.includes('Invalid login credentials')) {
    return 'Incorrect email or password. Try again, or use "Forgot your password?" below.';
  }
  if (message.includes('Email not confirmed')) {
    return 'Please check your email and click the confirmation link before signing in.';
  }
  if (message.includes('User already registered')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (message.includes('Password should be at least 6 characters')) {
    return 'Password must be at least 6 characters long.';
  }
  if (message.includes('invalid format') || message.includes('Unable to validate email')) {
    return 'Please enter a valid email address.';
  }
  if (message.includes('rate limit') || message.includes('Email rate limit exceeded')) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (message.includes('Signup requires email')) {
    return 'Please enter your email address.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Network error. Please check your connection and try again.';
  }

  // Fallback to generic message
  return 'Authentication failed. Please try again.';
}

/**
 * Show success message that fades out after 2 seconds
 */
function showAuthSuccess(message, ms = 2000) {
  const successDiv = document.getElementById('auth-success');
  const errorDiv = document.getElementById('auth-error');

  if (!successDiv) return;

  // Hide error message
  if (errorDiv) errorDiv.style.display = 'none';

  // Show success message
  successDiv.textContent = message;
  successDiv.style.display = 'block';
  successDiv.style.opacity = '1';

  // Fade out after 2 seconds
  setTimeout(() => {
    successDiv.style.opacity = '0';
    setTimeout(() => {
      successDiv.style.display = 'none';
    }, 300); // Wait for fade animation to complete
  }, ms);
}

/**
 * Toggle password visibility
 */
window.togglePasswordVisibility = function(passwordFieldId, toggleButtonId) {
  const passwordField = document.getElementById(passwordFieldId);
  const toggleButton = document.getElementById(toggleButtonId);

  if (!passwordField || !toggleButton) return;

  const eyeIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const eyeSlashIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

  if (passwordField.type === 'password') {
    passwordField.type = 'text';
    toggleButton.innerHTML = eyeSlashIcon;
    toggleButton.setAttribute('aria-label', 'Hide password');
  } else {
    passwordField.type = 'password';
    toggleButton.innerHTML = eyeIcon;
    toggleButton.setAttribute('aria-label', 'Show password');
  }
};

/**
 * Handle sign in button click
 */
window.handleSignIn = async function() {
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errorDiv = document.getElementById('auth-error');
  const signInBtn = document.querySelector('#auth-form button[type="submit"]');

  if (!email || !password) {
    errorDiv.textContent = 'Please enter email and password';
    errorDiv.style.display = 'block';
    return;
  }

  // Disable button and show loading state
  if (signInBtn) {
    signInBtn.disabled = true;
    signInBtn.textContent = 'Signing in...';
  }

  const result = await signIn(email, password);

  // Re-enable button
  if (signInBtn) {
    signInBtn.disabled = false;
    signInBtn.textContent = 'Sign In';
  }

  if (!result.success) {
    errorDiv.textContent = formatAuthError(result);
    errorDiv.style.display = 'block';
  } else {
    errorDiv.style.display = 'none';
    showAuthSuccess('Signed in successfully!');
  }
};

/**
 * Handle sign up button click
 */
window.handleSignUp = async function() {
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errorDiv = document.getElementById('auth-error');
  const signUpBtn = document.querySelector('button[onclick="handleSignUp()"]');

  // Reset error styling
  errorDiv.style.color = '#EF4444';

  if (!email || !password) {
    errorDiv.textContent = 'Please enter email and password';
    errorDiv.style.display = 'block';
    return;
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    errorDiv.textContent = 'Please enter a valid email address';
    errorDiv.style.display = 'block';
    return;
  }

  if (password.length < 6) {
    errorDiv.textContent = 'Password must be at least 6 characters long';
    errorDiv.style.display = 'block';
    return;
  }

  // Disable button and show loading state
  if (signUpBtn) {
    signUpBtn.disabled = true;
    signUpBtn.textContent = 'Creating account...';
  }

  const result = await signUp(email, password);

  // Re-enable button
  if (signUpBtn) {
    signUpBtn.disabled = false;
    signUpBtn.textContent = 'Sign Up';
  }

  if (!result.success) {
    errorDiv.textContent = formatAuthError(result);
    errorDiv.style.display = 'block';
  } else {
    errorDiv.style.display = 'none';
    showAuthSuccess(result.confirm ? 'Check your email and click the link from CarmaClouds to finish making your account. Then sign in here.' : 'Account created successfully!', result.confirm ? 20000 : 2000);
  }
};

/**
 * Handle fetch character button click
 */
window.handleFetchCharacter = async function() {
  const fetchBtn = document.getElementById('fetch-character-btn');
  const statusDiv = document.getElementById('fetch-status');

  if (!fetchBtn || !statusDiv) return;

  if (currentCharacter && !await OwlDialogs.confirm(
    'Load this character again from DiceCloud?',
    'HP, spell slots and used resources go back to what DiceCloud last synced.',
    'Load it again',
  )) return;

  // Show loading state
  fetchBtn.disabled = true;
  fetchBtn.textContent = 'Fetching...';
  statusDiv.style.display = 'block';
  statusDiv.style.color = 'var(--theme-primary-light)';
  statusDiv.textContent = 'Loading character...';

  try {
    await checkForActiveCharacter({ fresh: true });
    await fetchAllCharacters();

    // Success
    statusDiv.style.color = '#10B981';
    statusDiv.textContent = 'Character loaded successfully!';

    // Hide status after 3 seconds
    setTimeout(() => {
      statusDiv.style.display = 'none';
    }, 3000);
  } catch (error) {
    console.error('Fetch character error:', error);
    statusDiv.style.color = '#EF4444';
    statusDiv.textContent = `Error: ${error.message || 'Failed to fetch character'}`;
  } finally {
    // Reset button state
    fetchBtn.disabled = false;
    fetchBtn.textContent = 'Fetch Character';
  }
};

/**
 * Handle unsync character button click
 * Clears the Owlbear sync for the current character, allowing a new character to be synced
 */
window.handleUnsyncCharacter = async function() {
  if (!currentCharacter) {
    console.warn('No character to unsync');
    return;
  }

  const unsyncBtn = document.getElementById('unsync-character-btn');
  const statusDiv = document.getElementById('fetch-status');

  if (!unsyncBtn || !statusDiv) return;

  // Confirm with user
  if (!await OwlDialogs.confirm(`Unsync ${currentCharacter.name}?`,
    'This disconnects the character from this room. You can sync a different character afterwards.', 'Unsync')) return;

  // Show loading state
  unsyncBtn.disabled = true;
  unsyncBtn.textContent = 'Unsyncing...';
  statusDiv.style.display = 'block';
  statusDiv.style.color = '#FB923C';
  statusDiv.textContent = 'Unsyncing character...';

  try {
    const playerId = await OBR.player.getId();
    let cloudUnsyncSuccess = false;

    // Try to unsync from cloud if authenticated
    if (currentUser && SUPABASE_HEADERS) {
      try {
        // Call Supabase function to clear the owlbear_player_id
        const response = await fetch(
          `${SUPABASE_URL}/functions/v1/unsync-character`,
          {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              supabaseUserId: currentUser.id // only read by the previous server version
            })
          }
        );

        if (response.ok) {
          const result = await response.json();
          cloudUnsyncSuccess = result.success;
          debugLog('Character unsynced from cloud');
        } else {
          console.warn('Failed to unsync from cloud, continuing with local unsync');
        }
      } catch (cloudError) {
        console.warn('Cloud unsync failed, continuing with local unsync:', cloudError);
      }
    } else {
      debugLog('Not authenticated, skipping cloud unsync');
    }

    // Always clear local cache regardless of cloud unsync result
    const cacheKey = currentUser
      ? `owlcloud_char_${currentUser.id}`
      : `owlcloud_char_${playerId}`;
    const versionKey = `${cacheKey}_version`;
    localStorage.removeItem(cacheKey);
    localStorage.removeItem(versionKey);

    // Clear current character state
    if (currentCharacter) OwlLiveState.forget(localStorage, currentUser?.id, currentCharacter);
    currentCharacter = null;
    allCharacters = [];

    // Show success with appropriate message
    statusDiv.style.color = '#10B981';
    if (cloudUnsyncSuccess) {
      statusDiv.textContent = 'Character unsynced! You can now sync a different character.';
    } else if (currentUser) {
      statusDiv.textContent = 'Character disconnected locally (cloud unsync unavailable)';
    } else {
      statusDiv.textContent = 'Character disconnected locally';
    }

    // Show notification
    if (isOwlbearReady) {
      OBR.notification.show(cloudUnsyncSuccess ? 'Character unsynced from Owlbear session' : 'Character disconnected locally', 'SUCCESS');
    }

    // Update UI to show no character
    showNoCharacter();

    // Update auth UI to remove the unsync button
    updateAuthUI();

    // Hide status after 5 seconds
    setTimeout(() => {
      statusDiv.style.display = 'none';
    }, 5000);
  } catch (error) {
    console.error('Unsync error:', error);
    statusDiv.style.color = '#EF4444';
    statusDiv.textContent = `Error: ${error.message || 'Failed to unsync character'}`;

    if (isOwlbearReady) {
      OBR.notification.show(`Error unsyncing character: ${error.message}`, 'ERROR');
    }

    // Re-enable button
    unsyncBtn.disabled = false;
    unsyncBtn.textContent = 'Unsync from Owlbear';
  }
};

// ============== Character Management ==============

/**
 * Clean DiceCloud description text for display:
 * - Unwrap rich text objects { text: '...' }
 * - Resolve {{variable}} references against provided variables map
 * - Strip unresolvable {#formula} expressions
 * - Convert **bold** and *italic* markdown to HTML
 * - Remove ___ placeholder blanks
 */
function formatDCText(field) {
  return escapeAttr(plainDCText(field))
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(\S(?:.*?\S)?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
}

/** The text of a DiceCloud field, markdown still in. DiceCloud's `value` has its calculations worked out. */
function plainDCText(field, variables) {
  if (!field) return '';
  let text = typeof field === 'string' ? field : (field.value || field.text || '');
  if (!text) return '';

  // Resolve {{variableName}} against variables if available
  if (variables) {
    text = text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
      const v = variables[name] || variables[name.toLowerCase()];
      if (!v) return `[${name}]`;
      return v.total ?? v.value ?? v.currentValue ?? `[${name}]`;
    });
  } else {
    // No variables; just label them
    text = text.replace(/\{\{(\w+)\}\}/g, (_, name) => `[${name}]`);
  }

  // Strip {#expression} formula references (can't evaluate without context)
  text = text.replace(/\{#[^}]*\}/g, '…');

  // Remove ___ placeholder blanks
  text = text.replace(/_{3,}/g, '');

  return text.replace(/\r/g, '').replace(/[ \t]{2,}/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

/** Features from raw_dicecloud_data for the Features tab. */
function extractFeaturesFromRaw(rawDiceCloudData) {
  const properties = rawDiceCloudData?.properties || [];
  const variables = rawDiceCloudData?.variables || null;
  function dcText(field) {
    return plainDCText(field, variables);
  }
  return properties
    .filter(p => p && p.type === 'feature' && p.name &&
      !p.inactive && !p.disabled && !p.removed && !p.soft_removed)
    .map(p => ({
      name: p.name,
      description: dcText(p.description),
      summary: dcText(p.summary),
      source: Array.isArray(p.tags) ? p.tags.join(', ') : '',
      uses: (p.uses && (p.uses.max ?? 0) > 0)
        ? { current: p.uses.value ?? p.uses.currentValue ?? 0, max: p.uses.max ?? 0 }
        : undefined,
    }));
}

/**
 * Parse a raw DiceCloud {creature, variables, properties} object into the
 * OwlCloud display format expected by populate*Tab functions.
 * Used as fallback when owlcloud_parsed_data / foundcloud_parsed_data are unavailable.
 */
function parseRawDiceCloudData(db) {
  const raw = db.raw_dicecloud_data || {};
  const creature = raw.creature || {};
  const variables = raw.variables || {};
  const properties = raw.properties || [];

  // Helper: get a numeric value from a DiceCloud variable object
  function getVar(name) {
    const v = variables[name];
    if (!v) return 0;
    return v.total ?? v.value ?? v.currentValue ?? 0;
  }

  const abilityNames = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];

  const attributes = {};
  abilityNames.forEach(a => { attributes[a] = getVar(a) || 10; });

  const attributeMods = {};
  abilityNames.forEach(a => { attributeMods[a] = Math.floor((attributes[a] - 10) / 2); });

  const savingThrows = {};
  abilityNames.forEach(a => { savingThrows[a] = getVar(`${a}Save`) || attributeMods[a]; });

  const SKILL_NAMES = ['acrobatics','animalHandling','arcana','athletics','deception',
    'history','insight','intimidation','investigation','medicine','nature','perception',
    'performance','persuasion','religion','sleightOfHand','stealth','survival'];
  const skills = {};
  SKILL_NAMES.forEach(s => { const v = getVar(s); if (v) skills[s] = v; });

  const hp = variables.hitPoints || {};
  const hitPoints = {
    current: hp.currentValue ?? hp.value ?? 0,
    max: hp.total ?? hp.max ?? 0,
  };

  // Extract spells, actions from properties; features via helper
  const spells = [], actions = [], resources = [], inventory = [];
  const features = extractFeaturesFromRaw(raw);
  properties.forEach(p => {
    if (!p || !p.name) return;
    if (p.type === 'spell') {
      spells.push({ name: p.name, level: p.level ?? 0, description: p.description || '' });
    } else if (p.type === 'action') {
      actions.push({ name: p.name, description: p.description || '', actionType: p.actionType || 'Action' });
    } else if (p.type === 'item' && p.quantity > 0) {
      inventory.push({ name: p.name, quantity: p.quantity || 1, description: p.description || '' });
    }
  });

  const level = db.level || creature.level || getVar('level') || 1;
  const classLower = (db.class || '').toLowerCase();
  const hitDieMap = { barbarian: 12, fighter: 10, paladin: 10, ranger: 10,
    bard: 8, cleric: 8, druid: 8, monk: 8, rogue: 8, warlock: 8, sorcerer: 6, wizard: 6 };
  let hitDieType = 8;
  for (const [cls, die] of Object.entries(hitDieMap)) {
    if (classLower.includes(cls)) { hitDieType = die; break; }
  }

  return {
    id: db.dicecloud_character_id,
    dicecloud_character_id: db.dicecloud_character_id,
    name: creature.name || db.character_name,
    race: db.race,
    class: db.class,
    level,
    hitPoints,
    temporaryHP: getVar('temporaryHitPoints'),
    armorClass: getVar('armorClass') || 10,
    speed: getVar('speed') || 30,
    initiative: getVar('initiative') || 0,
    proficiencyBonus: getVar('proficiencyBonus') || 2,
    hitDice: { current: level, max: level, type: `d${hitDieType}` },
    attributes,
    attributeMods,
    savingThrows,
    skills,
    spells,
    spellSlots: {},
    actions,
    features,
    resources,
    inventory,
    picture: creature.picture || creature.avatarPicture || null,
  };
}

const CASTS_WITH = {
  wizard: 'intelligence', artificer: 'intelligence', fighter: 'intelligence', rogue: 'intelligence',
  cleric: 'wisdom', druid: 'wisdom', ranger: 'wisdom', monk: 'wisdom',
  bard: 'charisma', sorcerer: 'charisma', warlock: 'charisma', paladin: 'charisma',
};

/** What spell attacks and damage add: from DiceCloud's spell list, else by class. */
function spellcastingOf(raw, character) {
  const list = (raw?.properties || []).find((p) => p?.type === 'spellList' && !p.inactive && !p.disabled && !p.removed);
  const className = String(character.class || '').toLowerCase();
  const ability = list?.ability || Object.entries(CASTS_WITH).find(([name]) => className.includes(name))?.[1];
  const abilityMod = Number(character.attributeMods?.[ability]) || 0;
  const listed = list?.attackRollBonus?.value;
  const bonus = listed === undefined || listed === null || listed === '' ? NaN : Number(listed);
  return { abilityMod, attackBonus: Number.isFinite(bonus) ? bonus : abilityMod + (Number(character.proficiencyBonus) || 2) };
}

/**
 * Turn a cloud row into the format the tabs display. Prefers owlcloud_parsed_data
 * (made for this), then foundcloud_parsed_data, then the raw DiceCloud data.
 */
function buildCharacter(db, stored = null) {
  let characterData;

  if (db.owlcloud_parsed_data && db.owlcloud_parsed_data.name) {
    // Best case: owlcloud_parsed_data already in the exact format we need
    characterData = {
      ...db.owlcloud_parsed_data,
      id: db.dicecloud_character_id,
      dicecloud_character_id: db.dicecloud_character_id,
      // Ensure name/race/class from DB row in case parsed data is stale
      name: db.owlcloud_parsed_data.name || db.character_name,
      race: db.owlcloud_parsed_data.race || db.race,
      class: db.owlcloud_parsed_data.class || db.class,
      level: db.owlcloud_parsed_data.level || db.level,
    };
    debugLog('Using owlcloud_parsed_data for display');
  } else if (db.foundcloud_parsed_data && db.foundcloud_parsed_data.name) {
    // Fallback: map foundcloud_parsed_data (Foundry format) to OwlCloud display format
    const fp = db.foundcloud_parsed_data;
    const attrs = fp.attributes || {};
    const abilityNames = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
    const attributeMods = {};
    abilityNames.forEach(a => { attributeMods[a] = Math.floor(((attrs[a] || 10) - 10) / 2); });
    const savingThrows = {};
    abilityNames.forEach(a => { savingThrows[a] = fp.saves?.[`${a}Save`] ?? attributeMods[a]; });
    characterData = {
      id: db.dicecloud_character_id,
      dicecloud_character_id: db.dicecloud_character_id,
      name: fp.name || db.character_name,
      race: fp.race || db.race,
      class: fp.class || db.class,
      level: fp.level || db.level,
      hitPoints: fp.hit_points || { current: 0, max: 0 },
      temporaryHP: fp.temporary_hp || 0,
      armorClass: fp.armor_class || 10,
      speed: fp.speed ?? 30,
      initiative: fp.initiative || 0,
      proficiencyBonus: fp.proficiency_bonus || 2,
      attributes: attrs,
      attributeMods,
      savingThrows,
      skills: fp.skills || {},
      spells: fp.spells || [],
      spellSlots: fp.spell_slots || {},
      actions: fp.actions || [],
      features: fp.features?.length ? fp.features : extractFeaturesFromRaw(db.raw_dicecloud_data),
      resources: fp.resources || [],
      inventory: fp.inventory || [],
      picture: fp.raw_dicecloud_data?.picture || null,
    };
    debugLog('owlcloud_parsed_data missing, fell back to foundcloud_parsed_data mapping');
  } else {
    // Last resort: parse raw_dicecloud_data inline
    characterData = parseRawDiceCloudData(db);
    debugLog('No parsed data available, parsed raw_dicecloud_data inline');
  }
  characterData.ir = pickIR(stored, db.raw_dicecloud_data);
  // What the sheet is worked out from again when the player flips a switch here.
  const rollcloud = db.live_state?.rollcloud?.state?.lists;
  setSource(characterData, {
    raw: db.raw_dicecloud_data,
    edits: rollcloud && rollcloud.share !== false ? rollcloud.edits || null : null,
  });
  fixSlots(characterData);
  characterData.spellcasting = spellcastingOf(db.raw_dicecloud_data, characterData);
  // What another device saved during play. Not cached or sent with the character.
  Object.defineProperty(characterData, 'cloudLiveState', {
    value: db.live_state?.owlcloud || null, enumerable: false, configurable: true,
  });
  return characterData;
}

/**
 * Show a character with its saved HP, spell slots and resources.
 * `fresh` starts over from DiceCloud's values.
 */
function displaySavedCharacter(character, options = {}) {
  const restored = OwlLiveState.restore(localStorage, currentUser?.id, character, {
    ...options, cloud: character?.cloudLiveState,
  });
  applyChoices(restored);
  displayCharacter(restored);
  showSyncSetting();
  // Not for a cached copy: saving now would outrank HP another device saved since.
  if (options.cached) othersCheckedAt = Date.now();
  else checkOthers();
  // A fresh start replaces what other devices saved, too.
  if (options.fresh) saveLiveState();
}

/** Save the current character's HP, spell slots and resources. Call after every change. */
function saveLiveState(savedAt = Date.now()) {
  sheetView.update();
  const record = OwlLiveState.save(localStorage, currentUser?.id, currentCharacter, savedAt);
  if (record && canChoose(currentCharacter)) {
    // The same for the other sheets to read (src/common/sheet-sync.js).
    try { record.play = playNow(currentCharacter); } catch (error) { console.warn('Could not work out what the other sheets need:', error); }
  }
  if (record) queueCloudLiveState(currentCharacter.dicecloud_character_id || currentCharacter.id, record);
}

// Saves reach the cloud a moment after the last change, so a burst of clicks
// is one request. Leaving the page sends what is still waiting.
const LIVE_STATE_DELAY_MS = 2000;
const pendingLiveStates = new Map(); // character id -> { record, headers }
let liveStateTimer = null;

function queueCloudLiveState(characterId, record) {
  if (!currentUser || !characterId) return;
  // Ask for the session now, so leaving the page doesn't have to wait for it.
  pendingLiveStates.set(characterId, { record, headers: getAuthHeaders().catch(() => null) });
  clearTimeout(liveStateTimer);
  liveStateTimer = setTimeout(() => sendCloudLiveState(), LIVE_STATE_DELAY_MS);
}

async function sendCloudLiveState({ leaving = false } = {}) {
  clearTimeout(liveStateTimer);
  const pending = [...pendingLiveStates];
  pendingLiveStates.clear();
  await Promise.all(pending.map(async ([characterId, { record, headers }]) => {
    try {
      const auth = await headers;
      if (!auth) return;
      const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_live_state`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ p_dicecloud_character_id: characterId, p_app: 'owlcloud', p_state: record }),
        keepalive: leaving,
      });
      if (!response.ok) console.warn('Could not save HP and resources to the cloud:', response.status);
    } catch (error) {
      console.warn('Could not save HP and resources to the cloud:', error);
    }
  }));
}

window.addEventListener('pagehide', () => { sendCloudLiveState({ leaving: true }); });

let loadCount = 0; // a newer load or switch makes an older answer out of date

/**
 * Load the active character from the cloud. `fresh` drops what was saved during play.
 * Returns whether the cloud answered with a character.
 */
async function checkForActiveCharacter({ fresh = false } = {}) {
  const thisLoad = ++loadCount;
  try {
    if (!currentUser) {
      allCharacters = [];
      displayCharacterList();
      showNoCharacter();
      return;
    }

    // Fetch all characters (list fields only); pick active one, fall back to first, then load full data.
    // The server ignores supabase_user_id; it's only read by the previous server version.
    const queryParam = `supabase_user_id=${encodeURIComponent(currentUser.id)}&fields=list`;
    const cacheKey = `owlcloud_char_${currentUser.id}`;

    // Check localStorage cache first
    const versionKey = `${cacheKey}_version`;
    const cachedChar = localStorage.getItem(cacheKey);
    const cachedVersion = localStorage.getItem(versionKey);

    // Display cached data immediately for better UX
    let cached = null;
    if (cachedChar) {
      try {
        cached = JSON.parse(cachedChar);
        try {
          setSource(cached, JSON.parse(localStorage.getItem(`owlcloud_source_${currentUser.id}`) || 'null'));
        } catch { /* shown without switches */ }
        displaySavedCharacter(cached, { cached: true });
      } catch (e) {
        console.warn('Failed to parse cached character:', e);
      }
    }

    // Prepare headers for conditional fetch
    const headers = await getAuthHeaders();
    // Without the sheet, or with one read by an older version, get it all again.
    if (cachedVersion && !fresh && isCurrentIR(cached?.ir)) {
      headers['If-None-Match'] = cachedVersion;
    }

    // Call unified characters edge function with conditional request
    const fetchUrl = `${SUPABASE_URL}/functions/v1/characters?${queryParam}`;
    debugLog('Fetching character from:', fetchUrl);

    const response = await fetch(fetchUrl, { headers });

    debugLog('Response received:', response.status, response.statusText);

    // Handle 304 Not Modified - character hasn't changed
    if (response.status === 304) {
      debugLog('Character unchanged, using cache');
      checkOthers();
      await fetchAllCharacters(); // Still check for other characters
      return true;
    }

    if (!response.ok) {
      console.error('Failed to get character:', response.statusText);
      if (!cachedChar) {
        showNoCharacter();
      }
      return;
    }

    const data = await response.json();
    const etag = response.headers.get('etag');

    debugLog('Response data:', data);

    // Handle both single character and characters array responses
    const dbChar = data.character ||
      (data.characters && (data.characters.find(c => c.is_active) || data.characters[0]));

    if (data.success && dbChar) {
      // If we got list-format data (no raw_dicecloud_data), fetch full data by character_id
      let fullDbChar = dbChar;
      let stored = null;
      if (!dbChar.raw_dicecloud_data && dbChar.dicecloud_character_id) {
        debugLog('Fetching full character data for:', dbChar.dicecloud_character_id);
        try {
          const [fullResp, ir] = await Promise.all([
            fetch(
              `${SUPABASE_URL}/functions/v1/characters?character_id=${encodeURIComponent(dbChar.dicecloud_character_id)}&fields=full`,
              { headers: await getAuthHeaders() }
            ),
            storedIR(dbChar.dicecloud_character_id),
          ]);
          stored = ir;
          const fullData = await fullResp.json();
          if (fullData.success && fullData.character) fullDbChar = fullData.character;
        } catch (e) {
          console.warn('Failed to fetch full character data:', e);
        }
      }

      debugLog('Character data received:', fullDbChar);

      if (thisLoad !== loadCount) return true;
      const characterData = buildCharacter(fullDbChar, stored);

      debugLog('Final character data for display:', characterData);

      // Update cache
      if (cacheCharacter(characterData) && etag) localStorage.setItem(versionKey, etag);
      else localStorage.removeItem(versionKey);

      displaySavedCharacter(characterData, { fresh });
      await fetchAllCharacters();

      // Update auth UI to show unsync button if user is signed in
      updateAuthUI();
      return true;
    } else {
      debugLog('No character found in response - showing no character message');
      localStorage.removeItem(cacheKey);
      localStorage.removeItem(versionKey);
      showNoCharacter();
      await fetchAllCharacters(); // Populate the character list so user can select one
    }
  } catch (error) {
    console.error('Error checking for active character:', error);
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    // Offline, say: what's on screen is still good.
    if (!currentCharacter) showNoCharacter();
  }
}

/**
 * Fetch all available characters for the current player
 */
async function fetchAllCharacters() {
  try {
    if (!currentUser) return;

    const response = await fetch(
      `${SUPABASE_URL}/functions/v1/characters?supabase_user_id=${encodeURIComponent(currentUser.id)}&fields=list`,
      { headers: await getAuthHeaders() }
    );

    if (!response.ok) {
      console.error('Failed to get characters:', response.statusText);
      return;
    }

    const data = await response.json();

    if (data.success && data.characters && data.characters.length > 0) {
      allCharacters = data.characters;
      displayCharacterList();
    }
  } catch (error) {
    console.error('Error fetching all characters:', error);
  }
}

/**
 * Display the character list in the Settings tab
 */
function displayCharacterList() {
  const characterListSection = document.getElementById('character-list-section');
  const characterList = document.getElementById('character-list');

  if (!allCharacters || allCharacters.length === 0) {
    characterList.textContent = '';
    characterListSection.style.display = 'none';
    return;
  }

  characterListSection.style.display = 'block';

  let html = '';
  allCharacters.forEach((character) => {
    const charId = character.dicecloud_character_id || character.id;
    const charName = character.character_name || character.name || 'Unknown Character';
    const currentId = currentCharacter && (currentCharacter.dicecloud_character_id || currentCharacter.id);
    const isActive = character.is_active || (currentId && charId === currentId);
    html += `
      <div class="character-list-item ${isActive ? 'active' : ''}" data-id="${escapeAttr(charId)}" onclick="switchToCharacter(${jsArg(charId)})">
        <div class="character-list-item-name">${escapeAttr(charName)}</div>
        <div class="character-list-item-details">
          ${escapeAttr(`Level ${character.level || '?'} ${character.race || ''} ${character.class || ''}`)}
          ${isActive ? '• Active' : ''}
        </div>
      </div>
    `;
  });

  characterList.innerHTML = html;
}

/**
 * Switch to a different character
 */
window.switchToCharacter = async function(characterId) {
  const character = allCharacters.find(c => (c.dicecloud_character_id || c.id) === characterId);
  if (!character) {
    console.error('Character not found:', characterId);
    return;
  }

  const charName = character.character_name || character.name;
  const thisLoad = ++loadCount;
  const before = currentCharacter;
  // Not switched after all: show the character we had, not the empty placeholder.
  const goBack = (message) => {
    if (thisLoad !== loadCount) return;
    notify(message, 'ERROR');
    if (before) displayCharacter(before); else showNoCharacter();
    displayCharacterList();
  };

  // --- Immediate feedback: update list UI and show skeleton stats ---
  // Mark clicked item as loading in the list
  document.querySelectorAll('.character-list-item').forEach(el => {
    el.classList.remove('active');
    el.style.opacity = '1';
  });
  const clickedItem = [...document.querySelectorAll('.character-list-item')]
    .find(el => el.dataset.id === characterId);
  if (clickedItem) {
    clickedItem.classList.add('active');
    clickedItem.style.opacity = '0.6';
    clickedItem.querySelector('.character-list-item-details').textContent = 'Loading...';
  }

  // Show partial character info immediately from list data (name/level/race/class)
  const partialChar = {
    id: characterId,
    dicecloud_character_id: characterId,
    name: charName,
    race: character.race || '',
    class: character.class || '',
    level: character.level || '?',
    hitPoints: { current: 0, max: 0 },
    armorClass: 10,
    speed: 30,
    initiative: 0,
    proficiencyBonus: 2,
    attributes: {},
    attributeMods: {},
    savingThrows: {},
    skills: {},
    spells: [],
    actions: [],
    features: [],
    resources: [],
    loading: true,
  };
  displayCharacter(partialChar);

  try {
    if (!currentUser) throw new Error('Please sign in first.');

    // characterId is what counts; the other two are for the previous server version.
    const requestBody = { characterId, characterName: charName, supabaseUserId: currentUser.id };

    const [response, stored] = await Promise.all([
      fetch(`${SUPABASE_URL}/functions/v1/characters`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(requestBody)
      }),
      storedIR(characterId),
    ]);

    const result = await response.json();
    if (thisLoad !== loadCount) return;

    if (response.ok && result.success) {
      // Use the character data from the POST response directly (saves a second round trip)
      if (result.character) {
        const characterData = buildCharacter(result.character, stored);
        cacheCharacter(characterData);
        displaySavedCharacter(characterData);
        await fetchAllCharacters(); // Refresh list (background, non-blocking)
      } else {
        await checkForActiveCharacter();
      }
      if (isOwlbearReady) {
        OBR.notification.show(`Switched to ${charName}`, 'SUCCESS');
      }
    } else {
      console.error('Failed to switch character:', result.error);
      goBack('Failed to switch character');
    }
  } catch (error) {
    console.error('Error switching character:', error);
    goBack('Error switching character');
  }
};

/**
 * Display character information
 */
function displayCharacter(character) {
  currentCharacter = character;

  // Save to localStorage so chat window can access it (include stats for !roll variable substitution)
  try {
    localStorage.setItem('owlcloud-active-character', JSON.stringify({
      id: character.id || character.dicecloud_character_id,
      name: character.name || character.character_name || character.creature?.name,
      race: character.race,
      class: character.class,
      level: character.level,
      proficiencyBonus: character.proficiencyBonus || 2,
      attributeMods: character.attributeMods || {},
      savingThrows: character.savingThrows || {},
      skills: character.skills || {}
    }));
    debugLog('Saved active character to localStorage for chat window');
  } catch (e) {
    console.warn('Failed to save character to localStorage:', e);
  }

  // Update UI
  characterSection.style.display = 'block';
  noCharacterSection.style.display = 'none';

  // Get portrait URL for use in multiple places
  // Portrait data is stored in rawDiceCloudData.creature
  debugLog('Checking for portrait in character data:');
  debugLog('  character.picture:', character.picture);
  debugLog('  character.avatarPicture:', character.avatarPicture);
  debugLog('  character.rawDiceCloudData?.creature?.picture:', character.rawDiceCloudData?.creature?.picture);
  debugLog('  character.rawDiceCloudData?.creature?.avatarPicture:', character.rawDiceCloudData?.creature?.avatarPicture);

  // Try top-level fields first, then check inside rawDiceCloudData.creature
  const portraitUrl = character.picture ||
                      character.avatarPicture ||
                      character.rawDiceCloudData?.creature?.picture ||
                      character.rawDiceCloudData?.creature?.avatarPicture;

  // Populate character info in Settings tab
  characterInfo.innerHTML = `
    <div style="display: flex; align-items: center; gap: 16px;">
      ${portraitUrl ? `<img id="settings-portrait" src="${escapeAttr(portraitUrl)}" alt="Character Portrait" style="width: 80px; height: 80px; border-radius: 50%; border: 3px solid var(--theme-primary); object-fit: cover; box-shadow: 0 4px 12px var(--theme-shadow);">` : ''}
      <div style="flex: 1;">
        <div class="character-name">${escapeAttr(character.name || 'Unknown Character')}</div>
        <div class="character-detail">${escapeAttr(`Level ${character.level || '?'} ${character.race || ''} ${character.class || ''}`)}</div>
        <div class="character-detail">HP: ${character.hitPoints?.current || 0} / ${character.hitPoints?.max || 0}</div>
      </div>
    </div>
  `;

  // Set up drag-and-drop for settings tab portrait
  const settingsPortrait = document.getElementById('settings-portrait');
  if (settingsPortrait && portraitUrl) {
    setupPortraitDrag(settingsPortrait, character, portraitUrl);
  }

  // Update character header for other tabs
  const characterHeaderName = document.getElementById('character-header-name');
  const characterHeaderDetails = document.getElementById('character-header-details');
  const characterPortrait = document.getElementById('character-portrait');

  if (characterHeaderName && characterHeaderDetails) {
    characterHeaderName.textContent = character.name || 'Unknown Character';
    characterHeaderDetails.textContent = `Level ${character.level || '?'} ${character.race || ''} ${character.class || ''}`;
  }

  // Set character portrait if available
  if (characterPortrait) {
    if (portraitUrl) {
      characterPortrait.src = portraitUrl;
      characterPortrait.style.display = 'block';
      debugLog('Portrait loaded from:', portraitUrl);

      // Set up drag-and-drop to create token
      setupPortraitDrag(characterPortrait, character, portraitUrl);
    } else {
      characterPortrait.style.display = 'none';
      debugLog('No portrait found');
    }
  }

  // Populate other tabs
  populateStatsTab(character);
  populateAbilitiesTab(character);
  populateFeaturesTab(character);
  populateActionsTab(character);
  populateSpellsTab(character);
  populateInventoryTab(character);

  sheetView.render();
  // Open on the character, not on Settings.
  if (!tabPicked) showTab(document.body.classList.contains('sheet-mode') ? 'sheet' : 'stats');

  debugLog('Displaying character:', character.name);
}

// ============== The standard view ==============

/**
 * The character as DiceCloud describes it. The one stored in the cloud also has
 * what was changed on the Roll20 sheet; one stored by an older sync reads worse
 * than DiceCloud's own data read here.
 */
async function storedIR(characterId) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return await CarmaCloudsCore.fetchCharacterIR(characterId, { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY }, { accessToken: session?.access_token || null });
  } catch (error) {
    console.warn('Could not get the stored sheet:', error);
    return null;
  }
}

const isCurrentIR = (ir) => ir?.version >= CarmaCloudsCore.NORMALIZE_VERSION && Array.isArray(ir.attributes);

function pickIR(stored, raw) {
  if (isCurrentIR(stored)) return stored;
  try {
    if (Array.isArray(raw?.properties) || Array.isArray(raw?.creatureProperties)) return CarmaCloudsCore.normalize(raw);
  } catch (error) {
    console.warn('Could not read the DiceCloud data:', error);
  }
  return Array.isArray(stored?.attributes) && Array.isArray(stored.actions) ? stored : null;
}

// ============== Switches and prepared spells ==============

/** DiceCloud's copy and the Roll20 sheet's changes to it. Not part of the character's data. */
function setSource(character, source) {
  const ok = Array.isArray(source?.raw?.properties);
  Object.defineProperty(character, 'sheetSource', { value: ok ? source : null, enumerable: false, configurable: true, writable: true });
}

const canChoose = (character) => !!character?.sheetSource && !!character.ir;

const numberOf = (v) => {
  const n = v && typeof v === 'object' ? v.total ?? v.value : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** The patched DiceCloud copy for these choices: { ir, before, after, kept }, or null. */
function workOut(source, choices) {
  const core = CarmaCloudsCore;
  const start = source.edits || core.emptyEdits();
  let edits = structuredClone(start);
  const kept = [];
  for (const [op, id, on] of choices) {
    try {
      edits = core.applyOp(edits, source.raw, { op, id, on, label: id });
      kept.push([op, id, on]);
    } catch { /* no longer on the character */ }
  }
  const after = core.applyEdits(source.raw, edits).raw;
  return { ir: core.normalize(after), before: core.applyEdits(source.raw, start).raw, after, kept };
}

/**
 * The sheet with the player's switches and prepared spells from here in: the IR
 * worked out again, and armor class, speed, initiative and maximum HP moved by
 * as much as the changes move them.
 */
function applyChoices(character) {
  if (!character) return;
  const base = character.sheetBase || {
    ir: character.ir, armorClass: character.armorClass, speed: character.speed, initiative: character.initiative, hpMax: character.hitPoints?.max,
  };
  Object.defineProperty(character, 'sheetBase', { value: base, enumerable: false, configurable: true });
  Object.assign(character, { ir: base.ir, armorClass: base.armorClass, speed: base.speed, initiative: base.initiative });
  if (character.hitPoints && base.hpMax != null) character.hitPoints.max = base.hpMax;
  const choices = character.sheetChoices || [];
  if (!choices.length || !character.sheetSource) return;
  try {
    const { ir, before, after, kept } = workOut(character.sheetSource, choices);
    OwlLiveState.setChoices(character, kept);
    const change = (...names) => {
      const name = names.find((n) => numberOf(before.variables?.[n]) !== null);
      return name ? (numberOf(after.variables?.[name]) ?? 0) - numberOf(before.variables[name]) : 0;
    };
    character.ir = ir;
    character.armorClass = (Number(base.armorClass) || 10) + change('armor', 'armorClass');
    character.speed = (base.speed ?? 30) + change('speed');
    character.initiative = (Number(base.initiative) || 0) + change('initiative');
    if (character.hitPoints && base.hpMax != null) {
      character.hitPoints.max = Math.max(1, base.hpMax + change('hitPoints'));
      character.hitPoints.current = Math.min(character.hitPoints.current, character.hitPoints.max);
    }
  } catch (error) {
    console.warn('Could not put the switches in:', error);
  }
}

/** Put these choices, [[op, id, on]], among the character's. Returns whether they could be worked out. */
function putChoices(character, choices) {
  // A switch can change what another does, so those go one at a time.
  const switches = choices.filter(([op]) => op === 'switch');
  if (switches.length && choices.length > 1) {
    const spells = choices.filter(([op]) => op !== 'switch');
    return [...switches.map((c) => [c]), ...(spells.length ? [spells] : [])].map((list) => putChoices(character, list)).every(Boolean);
  }
  const chosen = new Set(choices.map(([op, id]) => `${op} ${id}`));
  const others = (character.sheetChoices || []).filter(([op, id]) => !chosen.has(`${op} ${id}`));
  try {
    // Back to what the sheet says without it: nothing to keep.
    const { ir } = workOut(character.sheetSource, others);
    const state = (op, id) => (op === 'switch' ? !!ir.conditions.find((c) => c.id === id)?.active : !!ir.actions.find((a) => a.id === id)?.spell?.prepared);
    OwlLiveState.setChoices(character, [...others, ...choices.filter(([op, id, on]) => state(op, id) !== on)]);
  } catch (error) {
    console.warn('Could not work out that change:', error);
    return false;
  }
  return true;
}

/** Note that the player chose these here, now. */
const noteChoices = (character, choices) => OwlLiveState.setSync(character, {
  chosen: choices.reduce((chosen, [op, id, on]) => CarmaCloudsCore.noteChosen(chosen, op, id, on), character.sheetChosen),
});

/** Flip a switch or prepare spells (op 'switch' | 'prepare') on this sheet. */
function chooseOnSheet(op, ids, on) {
  const character = currentCharacter;
  const choices = ids.map((id) => [op, id, on]);
  if (!canChoose(character) || !putChoices(character, choices)) return;
  noteChoices(character, choices);
  applyChoices(character);
  saveLiveState();
  sheetView.render();
}

// The same switches and prepared spells on the Roll20 sheet (and spells in Foundry), if the character's
// setting says so. Each sheet saves what was chosen on it; the later choice counts.
const SYNC_MS = 8000;
let checkingOthers = false;
let othersCheckedAt = 0;

/** What the player last chose on the Roll20 and Foundry sheets, when Sync was last pressed, and what we have saved; or null. */
async function readOtherChoices(id) {
  const lists = 'live_state->rollcloud->state->lists';
  const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${encodeURIComponent(currentUser.id)}`
    + `&dicecloud_character_id=eq.${encodeURIComponent(id)}&select=chosen:${lists}->chosen,sync:${lists}->switchSync`
    + ',foundryChosen:live_state->foundcloud->state->chosen,foundrySync:live_state->foundcloud->state->sync'
    + ',sharedAt:live_state->shared->at,savedAt:live_state->owlcloud->savedAt,offered:live_state->owlcloud->play->hp', { headers: await getAuthHeaders() });
  return response.ok ? (await response.json())[0] || null : null;
}

async function checkOthers() {
  const character = currentCharacter;
  const id = character?.dicecloud_character_id || character?.id;
  if (checkingOthers || !currentUser || !id || !canChoose(character) || document.hidden) return;
  checkingOthers = true;
  othersCheckedAt = Date.now();
  try {
    const theirs = await readOtherChoices(id);
    if (!theirs || currentCharacter !== character) return;
    if (theirs.sharedAt > (character.sheetSynced || 0)) {
      await takeShared(character);
      return;
    }
    // Nothing saved that the other sheets can read yet: save this sheet as it is.
    if (!theirs.offered && (theirs.savedAt || 0) <= (character.liveSavedAt || 0) && !offered.has(character)) {
      offered.add(character);
      saveLiveState(character.liveSavedAt || 0);
    }
    const core = CarmaCloudsCore;
    const { sync, choices, from } = core.fromOthers(character.sheetChosen, character.sheetSync, [
      { name: 'Roll20', chosen: theirs.chosen, sync: theirs.sync },
      { name: 'Foundry', chosen: theirs.foundryChosen, sync: theirs.foundrySync },
    ]);
    const turned = JSON.stringify(sync) !== JSON.stringify(character.sheetSync || null);
    if (turned) useSync(character, sync);
    if (!turned && !choices.length) return;
    if (choices.length) putChoices(character, choices.map(([op, item, on]) => [op, item, on]));
    OwlLiveState.setSync(character, { chosen: core.keepChosen(character.sheetChosen, choices) });
    if (choices.length) {
      applyChoices(character);
      displayCharacter(character);
      const names = new Map(character.sheetSource.raw.properties.map((p) => [p._id, p.name]));
      const said = core.describeChosen(choices, (item) => names.get(item));
      if (said) notify(`From ${from}: ${said}`, 'INFO');
    }
    saveLiveState();
  } catch (error) {
    console.warn('Could not read the switches from Roll20:', error);
  } finally {
    checkingOthers = false;
    // Switched character meanwhile: that one still needs its look.
    if (currentCharacter && currentCharacter !== character) checkOthers();
  }
}

// ============== Sync: HP, slots, resources and the rest, the same on every sheet ==============

const offered = new WeakSet();

/** What this sheet has, for the others (src/common/sheet-sync.js). */
function playNow(character) {
  const core = CarmaCloudsCore;
  return core.playOf(character, character.ir, core.owlbearUses(character), {
    choices: core.choicesOf(character.sheetSource.raw, character.sheetSource.edits, character.sheetChoices), synced: character.sheetSynced,
  });
}

/** Put what another sheet has on this one (null: nothing), and note which sync that was. */
function takePlay(character, play, at) {
  if (currentCharacter !== character) throw new Error('another character was opened meanwhile');
  const core = CarmaCloudsCore;
  if (play) {
    const choices = core.choicesToTake(playNow(character), play);
    if (choices.length && putChoices(character, choices)) noteChoices(character, choices);
    applyChoices(character);
    core.writePlay(character, character.ir, core.owlbearUses(character), play);
  }
  if (at) OwlLiveState.setSync(character, { synced: at });
  if (play) displayCharacter(character);
  saveLiveState();
}

async function readLiveState(id) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/clouds_characters?supabase_user_id=eq.${encodeURIComponent(currentUser.id)}`
    + `&dicecloud_character_id=eq.${encodeURIComponent(id)}&select=live_state`, { headers: await getAuthHeaders() });
  if (!response.ok) throw new Error(`the cloud answered HTTP ${response.status}`);
  return (await response.json())[0]?.live_state || {};
}

/** Sync was pressed on another sheet: take what it sent. */
async function takeShared(character) {
  const state = await readLiveState(character.dicecloud_character_id || character.id);
  const shared = CarmaCloudsCore.waitingSync(state, character.sheetSynced);
  if (!shared || currentCharacter !== character) return;
  takePlay(character, shared.from === 'owlcloud' ? null : shared.play, shared.at);
  notify(`Synced with ${CarmaCloudsCore.SHEETS[shared.from] || 'your other sheets'}.`, 'INFO');
}

/** The Sync button. */
async function syncSheets() {
  const character = currentCharacter;
  if (!currentUser) { notify('Sign in to sync with your other sheets.', 'ERROR'); return; }
  if (!canChoose(character)) { notify('Push this character from the CarmaClouds extension again to sync it.', 'ERROR'); return; }
  const id = character.dicecloud_character_id || character.id;
  await CarmaCloudsCore.syncSheets({
    app: 'owlcloud', name: character.name || 'This character', h: CarmaCloudsCore.h,
    notify: (text, kind) => notify(text, kind.toUpperCase()),
    playNow: () => playNow(character),
    read: () => readLiveState(id),
    share: async (shared) => {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_live_state`, {
        method: 'POST', headers: await getAuthHeaders(),
        body: JSON.stringify({ p_dicecloud_character_id: id, p_app: 'shared', p_state: shared }),
      });
      if (!response.ok || await response.json() !== true) throw new Error('the cloud did not save it');
    },
    take: (play, at) => takePlay(character, play, at),
  });
}
document.getElementById('sync-sheets-btn')?.addEventListener('click', () => syncSheets());

/** The setting as it now is. Choices from before times were kept count as the oldest. */
function useSync(character, sync) {
  OwlLiveState.setSync(character, {
    sync, chosen: sync?.[0] ? CarmaCloudsCore.seedChosen(character.sheetChosen, character.sheetChoices || []) : character.sheetChosen,
  });
  showSyncSetting();
}

function showSyncSetting() {
  const row = document.getElementById('switch-sync-row');
  if (!row) return;
  row.hidden = !canChoose(currentCharacter);
  document.getElementById('switch-sync').checked = !!currentCharacter?.sheetSync?.[0];
  document.getElementById('switch-sync-name').textContent = currentCharacter?.name || 'this character';
}

document.getElementById('switch-sync')?.addEventListener('change', (event) => {
  if (!canChoose(currentCharacter)) return;
  useSync(currentCharacter, CarmaCloudsCore.setSync(currentCharacter.sheetSync, event.target.checked));
  saveLiveState();
  checkOthers();
});

setInterval(checkOthers, SYNC_MS);
const backToPanel = () => { if (Date.now() - othersCheckedAt > SYNC_MS) checkOthers(); };
window.addEventListener('focus', backToPanel);
document.addEventListener('visibilitychange', backToPanel);

/** Syncs before 2.8.21 could save a level's slots as 0 when a switched-off class had some, too. */
function fixSlots(character) {
  if (!character.ir) return;
  character.spellSlots = character.spellSlots || {};
  for (let level = 1; level <= 9; level++) {
    const slot = CarmaCloudsCore.mainSlot(character.ir, level);
    const saved = character.spellSlots[`level${level}`];
    const max = character.spellSlots[`level${level}SpellSlotsMax`] ?? saved?.max ?? 0;
    if (slot?.total > 0 && !(max > 0)) character.spellSlots[`level${level}`] = { current: slot.total - slot.damage, max: slot.total };
  }
}

/** Keep the character for the next time the panel opens. */
function cacheCharacter(character) {
  try {
    localStorage.setItem(`owlcloud_char_${currentUser.id}`, JSON.stringify(character));
    // Kept apart: a big character's copy may not fit, and the rest still should.
    try {
      if (character.sheetSource) localStorage.setItem(`owlcloud_source_${currentUser.id}`, JSON.stringify(character.sheetSource));
      else localStorage.removeItem(`owlcloud_source_${currentUser.id}`);
    } catch {
      localStorage.removeItem(`owlcloud_source_${currentUser.id}`);
    }
    return true;
  } catch (error) {
    console.warn('Could not keep this character on the device:', error);
    return false;
  }
}

const sheetHost = {
  getCharacter: () => currentCharacter,
  rollDie: (formula) => roller?.roll(formula),
  save: () => saveLiveState(),
  showTab,
  rollD20: (...args) => rollD20(...args),
  rollAndShow: (...args) => rollAndShow(...args),
  canRoll: (formula) => !!OwlDice.parse(formula),
  cast: (...args) => castFromSheet(...args),
  canChoose,
  choose: (...args) => chooseOnSheet(...args),
  say: (text, type, details) => addChatMessage(text, type, currentCharacter?.name, details || null),
  notify: (text, variant) => notify(text, variant),
  adjustHP: () => adjustHP(),
  rollDeathSave: () => rollDeathSave(),
  syncSheets: () => syncSheets(),
  shortRest: () => takeShortRest(),
  longRest: () => takeLongRest(),
};
sheetView = OwlSheetView.create(sheetHost);

const oldTabsBox = document.getElementById('use-old-tabs');
if (oldTabsBox) {
  oldTabsBox.checked = sheetView.getView() === 'tabs';
  oldTabsBox.addEventListener('change', () => sheetView.setView(oldTabsBox.checked ? 'tabs' : 'sheet'));
}

/**
 * Upload circular token image to Supabase Storage and return public URL
 */
async function uploadCircularTokenToSupabase(dataUrl, characterId) {
  try {
    // Convert data URL to blob
    const response = await fetch(dataUrl);
    const blob = await response.blob();

    // Create unique filename
    const filename = `token-${characterId}-${Date.now()}.png`;

    // Upload to Supabase Storage
    const formData = new FormData();
    formData.append('file', blob, filename);
    formData.append('characterId', characterId);

    // No Content-Type here: the browser sets the multipart boundary itself.
    const { Authorization, apikey } = await getAuthHeaders();
    const uploadResponse = await fetch(
      `${SUPABASE_URL}/functions/v1/upload-token-image`,
      {
        method: 'POST',
        headers: { apikey, Authorization },
        body: formData
      }
    );

    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.statusText}`);
    }

    const data = await uploadResponse.json();
    return data.url;
  } catch (error) {
    console.error('Failed to upload token image:', error);
    throw error;
  }
}

/**
 * Create a circular version of an image using Canvas
 */
async function createCircularImage(imageUrl, size) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // Handle CORS

    img.onload = () => {
      // Create canvas with extra space for border
      const borderWidth = Math.max(8, size * 0.04); // 4% of size, minimum 8px
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      // Save context before clipping
      ctx.save();

      // Draw circular clip (slightly smaller to account for border)
      const radius = (size / 2) - (borderWidth / 2);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // Draw image centered and scaled to fill circle
      const scale = Math.max(size / img.width, size / img.height);
      const x = (size / 2) - (img.width / 2) * scale;
      const y = (size / 2) - (img.height / 2) * scale;
      ctx.drawImage(img, x, y, img.width * scale, img.height * scale);

      // Restore context to remove clipping
      ctx.restore();

      // Draw theme-colored outline
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      const theme = ThemeManager.getCurrentTheme();
      ctx.strokeStyle = theme ? theme.primary : '#8B5CF6'; // Use theme color or fallback purple
      ctx.lineWidth = borderWidth;
      ctx.stroke();

      // Convert to data URL
      resolve(canvas.toDataURL('image/png'));
    };

    img.onerror = () => {
      console.warn('Failed to load image for circular crop, using original');
      resolve(imageUrl); // Fallback to original if loading fails
    };

    img.src = imageUrl;
  });
}

/**
 * Set up click handler for character portrait to create tokens
 */
function setupPortraitDrag(portraitElement, character, portraitUrl) {
  if (!isOwlbearReady) return;

  // Click to add a properly-sized token (1 grid square = 5ft×5ft)
  portraitElement.style.cursor = 'pointer';
  portraitElement.title = 'Click to add token to map (1 grid square)';

  portraitElement.onclick = async (e) => {
    // Prevent drag from also triggering click
    if (e.detail === 0) return;

    try {
      debugLog('Creating token for', character.name);

      // Get grid DPI for sizing (1 grid square)
      const dpi = await OBR.scene.grid.getDpi();

      // Create circular version and upload to Supabase
      debugLog('Creating circular token image...');
      const circularDataUrl = await createCircularImage(portraitUrl, dpi * 2); // 2x for quality

      debugLog('Uploading to Supabase...');
      const circularImageUrl = await uploadCircularTokenToSupabase(circularDataUrl, character.id);

      // Get current player ID to set ownership
      const playerId = await OBR.player.getId();

      // Build token using buildImage with circular image.
      // Image was created at dpi*2 pixels for quality; grid.dpi must also be dpi*2
      // so OBR renders it as exactly 1 grid square (5ft × 5ft).
      const imgSize = dpi * 2;
      const token = buildImage(
        {
          height: imgSize,
          width: imgSize,
          url: circularImageUrl,
          mime: 'image/png'
        },
        {
          dpi: imgSize,
          offset: { x: imgSize / 2, y: imgSize / 2 }
        }
      )
        .layer('CHARACTER')
        .locked(false)
        .name(character.name || 'Character')
        .plainText(character.name || 'Character')
        .metadata({
          owlcloud: {
            characterId: character.id,
            characterName: character.name,
            diceCloudId: character.diceCloudId,
            playerId: playerId
          }
        })
        .build();

      debugLog('Token built:', token);

      // Add to scene
      await OBR.scene.items.addItems([token]);

      // Notify user
      OBR.notification.show(`Added ${character.name} to map`, 'SUCCESS');
      debugLog('Token created successfully with metadata:', token.metadata);
    } catch (error) {
      console.error('Error creating token:', error);
      OBR.notification.show(`Failed to create token: ${error.message}`, 'ERROR');
    }
  };
}

/**
 * Populate Stats & Resources tab (combined)
 */
function populateStatsTab(character) {
  const statsContent = document.getElementById('stats-content');

  const hp = character.hitPoints || {};
  const tempHP = character.temporaryHP || 0;
  const ac = character.armorClass || 10;
  const speed = character.speed ?? 30;
  const initiative = character.initiative || 0;
  const proficiencyBonus = character.proficiencyBonus || Math.floor((character.level || 1) / 4) + 2;

  // Build core stats section
  let html = `
    <div class="stat-grid">
      <div class="stat-box" style="cursor: pointer;" onclick="adjustHP()" title="Click to adjust HP">
        <div class="stat-label">HP</div>
        <div class="stat-value">${hp.current || 0}</div>
        <div class="stat-modifier">/ ${hp.max || 0}</div>
      </div>

      ${tempHP > 0 ? `
      <div class="stat-box">
        <div class="stat-label">Temp HP</div>
        <div class="stat-value" style="color: #60A5FA;">${tempHP}</div>
      </div>
      ` : ''}

      <div class="stat-box">
        <div class="stat-label">AC</div>
        <div class="stat-value">${ac}</div>
      </div>

      <div class="stat-box">
        <div class="stat-label">Speed</div>
        <div class="stat-value">${speed}</div>
        <div class="stat-modifier">ft</div>
      </div>

      <div class="stat-box" style="cursor: pointer;" onclick="rollInitiative(${initiative})" title="Click to roll initiative">
        <div class="stat-label">Initiative</div>
        <div class="stat-value">${initiative >= 0 ? '+' : ''}${initiative}</div>
      </div>

      <div class="stat-box">
        <div class="stat-label">Prof Bonus</div>
        <div class="stat-value">+${proficiencyBonus}</div>
      </div>
    </div>
  `;

  // Hit Dice section
  if (character.hitDice) {
    const hitDice = character.hitDice;
    // hitDice.type may already include the leading "d" (e.g. "d6"); normalize so
    // we never render "dd6".
    const dieLabel = `d${String(hitDice.type ?? '8').replace(/^d/i, '')}`;
    html += `
      <div class="section-header">Hit Dice</div>
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-label">Hit Dice</div>
          <div class="stat-value">${hitDice.current || 0}</div>
          <div class="stat-modifier">/ ${hitDice.max || 0} ${dieLabel}</div>
        </div>
      </div>
    `;
  }

  // Death saves, while the character is down
  if (hp.max > 0 && !hp.current) {
    const { successes = 0, failures = 0 } = character.deathSaves || {};
    html += `
      <div class="section-header">Death Saves</div>
      <div class="stat-grid">
        <div class="stat-box" style="border-color: #10B981;">
          <div class="stat-label">Successes</div>
          <div class="stat-value" style="color: #10B981;">${successes}</div>
        </div>
        <div class="stat-box" style="border-color: #EF4444;">
          <div class="stat-label">Failures</div>
          <div class="stat-value" style="color: #EF4444;">${failures}</div>
        </div>
      </div>
      ${successes < 3 && failures < 3 ? '<button class="rest-btn" onclick="rollDeathSave()" style="margin-top: 8px;">Roll Death Save</button>' : ''}
    `;
  }

  // === RESOURCES SECTION ===

  // Spell Slots Section
  const hasSpellSlots = character.spellSlots && Object.keys(character.spellSlots).some(key =>
    key.includes('Max') && character.spellSlots[key] > 0
  );

  if (hasSpellSlots) {
    html += '<div class="section-header">Spell Slots</div>';
    html += '<div class="spell-slots-grid">';

    // Regular spell slots (levels 1-9)
    for (let level = 1; level <= 9; level++) {
      const current = character.spellSlots[`level${level}SpellSlots`] || 0;
      const max = character.spellSlots[`level${level}SpellSlotsMax`] || 0;

      if (max > 0) {
        html += `
          <div class="slot-card ${current === 0 ? 'empty' : ''}" style="cursor: pointer;" onclick="adjustSpellSlot(${level})" title="Click to adjust spell slots">
            <div class="slot-level">Level ${level}</div>
            <div class="slot-count">${current}/${max}</div>
          </div>
        `;
      }
    }

    // Pact Magic slots (Warlock)
    const pactCurrent = character.spellSlots.pactMagicSlots || 0;
    const pactMax = character.spellSlots.pactMagicSlotsMax || 0;
    const pactLevel = character.spellSlots.pactMagicSlotLevel || 1;

    if (pactMax > 0) {
      html += `
        <div class="slot-card pact-magic ${pactCurrent === 0 ? 'empty' : ''}" style="cursor: pointer;" onclick="adjustSpellSlot(null, true)" title="Click to adjust pact magic slots">
          <div class="slot-level">Pact ${pactLevel}</div>
          <div class="slot-count">${pactCurrent}/${pactMax}</div>
        </div>
      `;
    }

    html += '</div>';
  }

  // Class Resources Section
  if (character.resources && character.resources.length > 0) {
    const filteredResources = character.resources.filter(r => {
      if (r.max === 0) return false;
      const lowerName = r.name.toLowerCase().trim();
      if (lowerName.includes('lucky point') || lowerName === 'lucky') return false;
      if (lowerName.includes('hit point') || lowerName === 'hp') return false;
      if (lowerName === 'spell level') return false;
      return true;
    });

    if (filteredResources.length > 0) {
      html += '<div class="section-header">Class Resources</div>';
      html += '<div class="resource-grid">';

      filteredResources.forEach(resource => {
        html += `
          <div class="resource-card" style="cursor: pointer;" onclick="adjustResource(${jsArg(resource.name)})" title="Click to adjust ${escapeAttr(resource.name)}">
            <div class="resource-name">${escapeAttr(resource.name)}</div>
            <div class="resource-value">${resource.current || 0}</div>
            <div class="resource-max">/ ${resource.max || 0}</div>
          </div>
        `;
      });

      html += '</div>';
    }
  }

  // Rest Buttons
  html += `
    <div class="rest-buttons">
      <button class="rest-btn" onclick="takeShortRest()">
        Short Rest
      </button>
      <button class="rest-btn" onclick="takeLongRest()">
        Long Rest
      </button>
    </div>
  `;

  statsContent.innerHTML = html;
}


/**
 * Populate Abilities & Saves tab
 */
function populateAbilitiesTab(character) {
  const abilitiesContent = document.getElementById('abilities-content');

  // Ability scores and modifiers
  const abilityNames = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
  const abilityShortNames = { strength: 'STR', dexterity: 'DEX', constitution: 'CON', intelligence: 'INT', wisdom: 'WIS', charisma: 'CHA' };

  let html = '<div class="section-header">Ability Scores & Saving Throws</div>';
  html += '<div class="ability-grid">';

  abilityNames.forEach(abilityName => {
    const score = character.attributes?.[abilityName] || 10;
    const modifier = character.attributeMods?.[abilityName] ?? Math.floor((score - 10) / 2);
    const saveMod = character.savingThrows?.[abilityName] ?? modifier;
    const isProficient = saveMod !== modifier;
    const abilityLabel = abilityShortNames[abilityName];
    const checkOwn = character.rollModes?.[abilityName]?.advantage || 0;
    const saveOwn = character.rollModes?.[`${abilityName}Save`]?.advantage || 0;

    html += `
      <div class="ability-box ${isProficient ? 'save-proficient' : ''}">
        <div style="padding: 8px; text-align: center;">
          <div class="ability-name">${abilityLabel}</div>
          <div class="ability-score" style="font-size: 18px; font-weight: bold;">${score}</div>
        </div>
        <div style="display: flex; border-top: 1px solid var(--theme-border);">
          <div style="flex: 1; padding: 6px; cursor: pointer; text-align: center; border-right: 1px solid var(--theme-border);" onclick="event.stopPropagation(); event.preventDefault(); rollAbilityCheck('${abilityLabel}', ${modifier}, ${checkOwn})" title="Roll ${abilityLabel} check">
            <div style="font-size: 11px; color: var(--theme-primary-light); pointer-events: none;">Check</div>
            <div style="font-weight: bold; pointer-events: none;">${modifier >= 0 ? '+' : ''}${modifier}${modeMark(checkOwn)}</div>
          </div>
          <div style="flex: 1; padding: 6px; cursor: pointer; text-align: center;" onclick="event.stopPropagation(); event.preventDefault(); rollSavingThrow('${abilityLabel}', ${saveMod}, ${saveOwn})" title="Roll ${abilityLabel} save">
            <div style="font-size: 11px; color: ${isProficient ? '#10B981' : 'var(--theme-primary-light)'}; pointer-events: none;">Save</div>
            <div style="font-weight: bold; color: ${isProficient ? '#10B981' : 'inherit'}; pointer-events: none;">${saveMod >= 0 ? '+' : ''}${saveMod}${modeMark(saveOwn)}</div>
          </div>
        </div>
      </div>
    `;
  });

  html += '</div>';

  // Skills Section
  if (character.skills && Object.keys(character.skills).length > 0) {
    html += '<div class="section-header">Skills</div>';
    html += '<div class="skill-list">';

    const skillNames = {
      acrobatics: 'Acrobatics', animalHandling: 'Animal Handling', arcana: 'Arcana',
      athletics: 'Athletics', deception: 'Deception', history: 'History',
      insight: 'Insight', intimidation: 'Intimidation', investigation: 'Investigation',
      medicine: 'Medicine', nature: 'Nature', perception: 'Perception',
      performance: 'Performance', persuasion: 'Persuasion', religion: 'Religion',
      sleightOfHand: 'Sleight of Hand', stealth: 'Stealth', survival: 'Survival'
    };

    Object.entries(character.skills).forEach(([skillKey, bonus]) => {
      const skillName = skillNames[skillKey] || skillKey;

      // Determine proficiency level by comparing to base ability modifier
      const skillAbilityMap = {
        acrobatics: 'dexterity', animalHandling: 'wisdom', arcana: 'intelligence',
        athletics: 'strength', deception: 'charisma', history: 'intelligence',
        insight: 'wisdom', intimidation: 'charisma', investigation: 'intelligence',
        medicine: 'wisdom', nature: 'intelligence', perception: 'wisdom',
        performance: 'charisma', persuasion: 'charisma', religion: 'intelligence',
        sleightOfHand: 'dexterity', stealth: 'dexterity', survival: 'wisdom'
      };

      const baseAbility = skillAbilityMap[skillKey] || 'strength';
      const own = character.rollModes?.[skillKey] || {};
      const baseMod = character.attributeMods?.[baseAbility] || 0;
      const profBonus = character.proficiencyBonus || 2;

      let proficiencyClass = '';
      if (bonus === baseMod + profBonus) {
        proficiencyClass = 'skill-proficient';
      } else if (bonus === baseMod + (profBonus * 2)) {
        proficiencyClass = 'skill-expert';
      }

      html += `
        <div class="skill-item ${proficiencyClass}" onclick="rollSkillCheck(${jsArg(skillName)}, ${bonus}, ${own.advantage || 0}, ${own.fail || 0})" title="${escapeAttr(['Click to roll ' + skillName, ...(own.notes || [])].join('\n'))}">
          <span class="skill-name">${escapeAttr(skillName)}${own.notes?.length ? ' *' : ''}</span>
          <span class="skill-bonus">${bonus >= 0 ? '+' : ''}${bonus}${modeMark(own.advantage || 0)}${own.fail ? ' <span class="roll-mode-mark dis">Fails</span>' : ''}</span>
        </div>
      `;
    });

    html += '</div>';
  }

  abilitiesContent.innerHTML = html;
}

/**
 * Populate Features & Traits tab
 */
function populateFeaturesTab(character) {
  const featuresContent = document.getElementById('features-content');

  let html = '';

  // Features & Traits Section
  if (character.features && character.features.length > 0) {
    // Filter out generic spellcasting features
    const filteredFeatures = character.features.filter(feature => {
      const name = (feature.name || '').toLowerCase();
      // Exclude generic spellcasting features
      return !name.match(/^spellcasting\s*\[/i) && name !== 'spellcasting';
    });

    if (filteredFeatures.length > 0) {
      html += '<div class="feature-list">';

      filteredFeatures.forEach((feature, index) => {
        const featureId = `feature-${index}`;
        const uses = feature.uses;

        // Infer resource usage from feature name (for class resources)
        let resourceName = null;
        const featureName = (feature.name || '').toLowerCase();
        if (featureName.includes('channel divinity')) {
          resourceName = 'Channel Divinity';
        } else if (featureName.includes('ki point') || featureName.includes('ki ')) {
          resourceName = 'Ki Points';
        } else if (featureName.includes('bardic inspiration')) {
          resourceName = 'Bardic Inspiration';
        } else if (featureName.includes('superiority')) {
          resourceName = 'Superiority Dice';
        } else if (featureName.includes('sorcery point')) {
          resourceName = 'Sorcery Points';
        }

        // Create Use button if feature has uses OR matches a known resource
        let useButtonHtml = '';
        if (uses && uses.value !== undefined) {
          // Feature has its own uses tracking
          useButtonHtml = `<button class="rest-btn" style="margin-top: 8px; width: 100%;" onclick="event.stopPropagation(); useFeatureWithUses(${jsArg(feature.name || 'Feature')})">Use (${uses.value}/${uses.max || uses.value})</button>`;
        } else if (resourceName) {
          // Feature uses a class resource
          useButtonHtml = `<button class="rest-btn" style="margin-top: 8px; width: 100%;" onclick="event.stopPropagation(); useFeature(${jsArg(feature.name || 'Feature')}, '${resourceName}')">Use</button>`;
        }

        // Combine summary and description (already cleaned by formatDCText at extraction time)
        let featureText = '';
        if (feature.summary) {
          featureText += `<div class="feature-description">${formatDCText(feature.summary)}</div>`;
        }
        if (feature.description) {
          featureText += `<div class="feature-description">${formatDCText(feature.description)}</div>`;
        }

        html += `
          <div class="feature-card">
            <div class="feature-header" onclick="toggleFeatureCard('${featureId}')" style="cursor: pointer;">
              <div class="feature-name">${escapeAttr(feature.name || 'Unknown Feature')}</div>
              <span class="expand-icon">${ccIcon('chevron-down')}</span>
            </div>
            <div id="${featureId}" class="feature-details">
              ${featureText}
              ${feature.source ? `<div class="feature-metadata"><div class="feature-meta-item"><span class="feature-meta-label">Source:</span> ${escapeAttr(feature.source)}</div></div>` : ''}
              ${useButtonHtml}
            </div>
          </div>
        `;
      });

      html += '</div>';
    } else {
      html = '<div class="empty-state">No features available</div>';
    }
  } else {
    html = '<div class="empty-state">No features available</div>';
  }

  featuresContent.innerHTML = html;
}

/**
 * Populate Actions & Attacks tab
 */
function populateActionsTab(character) {
  const actionsContent = document.getElementById('actions-content');

  let html = '';

  // Actions Section
  if (character.actions && character.actions.length > 0) {
    // Deduplicate and filter actions
    const deduplicatedActions = deduplicateActions(character.actions);

    html += '<div class="feature-list">';

    deduplicatedActions.forEach((action, index) => {
      const actionId = `action-${index}`;
      const actionType = action.actionType || 'Action';
      const damage = action.damage || '';
      const attackRoll = action.attackRoll || '';
      const uses = action.uses;

      const attackBonus = OwlDice.attackBonus(attackRoll, character.spellcasting?.attackBonus);
      const attackOwn = action.attackMode || {};
      const damageRoll = formulaFor(character, damage);

      // Create separate attack and damage buttons
      const hasAttack = attackBonus !== null;
      const hasDamage = damage && damageRoll.canRoll;

      let rollButtonHtml = '';
      if (hasAttack || hasDamage) {
        rollButtonHtml = '<div style="display: flex; gap: 8px; margin-top: 8px;">';

        if (hasAttack) {
          rollButtonHtml += `<button class="rest-btn" style="flex: 1;" onclick="event.stopPropagation(); rollAttackOnly(${jsArg(action.name || 'Action')}, ${attackBonus}, ${Number(attackOwn.advantage) || 0}, ${Number(attackOwn.fail) || 0})">Attack ${signedText(attackBonus)}${modeMark(attackOwn.advantage)}</button>`;
        }

        if (hasDamage) {
          rollButtonHtml += `<button class="rest-btn" style="flex: 1;" onclick="event.stopPropagation(); rollDamageOnly(${jsArg(action.name || 'Action')}, ${jsArg(damageRoll.text)})">Damage</button>`;
        }

        rollButtonHtml += '</div>';
      }

      // Add Use button if action has uses
      const gives = irActionNamed(character, action.name, false);
      const useButtonHtml = ((uses && uses.value !== undefined) || gives?.gains || gives?.choices) ?
        `<button class="rest-btn" style="margin-top: 8px; width: 100%;" onclick="event.stopPropagation(); useAction(${jsArg(action.name || 'Action')})">Use</button>` : '';

      const hasRollAction = hasAttack || hasDamage;

      // Determine full action type (e.g., "attack | action" or "utility | bonus action")
      const attackTypePrefix = hasRollAction ? 'attack' : 'utility';
      const fullActionType = `${attackTypePrefix} | ${actionType.toLowerCase()}`;

      // Combine summary and description
      let actionText = '';
      if (action.summary) {
        actionText += `<div class="feature-description">${formatDCText(action.summary)}</div>`;
      }
      if (action.description) {
        actionText += `<div class="feature-description">${formatDCText(action.description)}</div>`;
      }

      html += `
        <div class="feature-card">
          <div class="feature-header" onclick="toggleFeatureCard('${actionId}')" style="cursor: pointer;">
            <div class="feature-name">${escapeAttr(action.name || 'Unknown Action')}</div>
            <span class="expand-icon">${ccIcon('chevron-down')}</span>
          </div>
          <div id="${actionId}" class="feature-details">
            <div class="feature-metadata">
              <div class="feature-meta-item"><span class="feature-meta-label">Type:</span> ${escapeAttr(fullActionType)}</div>
              ${hasAttack ? `<div class="feature-meta-item"><span class="feature-meta-label">Attack:</span> ${signedText(attackBonus)}</div>` : ''}
              ${damage ? `<div class="feature-meta-item"><span class="feature-meta-label">Damage:</span> ${escapeAttr(`${damageRoll.text} ${action.damageType || ''}`)}</div>` : ''}
              ${uses && uses.value !== undefined ? `<div class="feature-meta-item"><span class="feature-meta-label">Uses:</span> ${uses.value}/${uses.max || uses.value}</div>` : ''}
            </div>
            ${actionText}
            ${rollButtonHtml}
            ${useButtonHtml}
          </div>
        </div>
      `;
    });

    html += '</div>';
  } else {
    html = '<div class="empty-state">No actions available</div>';
  }

  actionsContent.innerHTML = html;
}

/**
 * Deduplicate actions by normalized name
 */
function deduplicateActions(actions) {
  const normalizeActionName = (name) => {
    if (!name) return '';
    const suffixPatterns = [
      /\s*\(free\)$/i,
      /\s*\(free action\)$/i,
      /\s*\(bonus action\)$/i,
      /\s*\(bonus\)$/i,
      /\s*\(reaction\)$/i,
      /\s*\(action\)$/i,
      /\s*\(no spell slot\)$/i,
      /\s*\(at will\)$/i
    ];

    let normalized = name.trim();
    for (const pattern of suffixPatterns) {
      normalized = normalized.replace(pattern, '');
    }
    return normalized.trim();
  };

  const deduplicatedActions = [];
  const actionsByNormalizedName = {};

  // Sort actions: prefer shorter names (base versions)
  const sortedActions = [...actions].sort((a, b) => {
    const normA = normalizeActionName(a.name || '');
    const normB = normalizeActionName(b.name || '');
    if (normA !== normB) return normA.localeCompare(normB);
    return (a.name || '').length - (b.name || '').length;
  });

  sortedActions.forEach(action => {
    const normalizedName = normalizeActionName(action.name || '');
    if (!normalizedName) return;

    // Filter out duplicate Divine Smite variants
    const actionLower = (action.name || '').toLowerCase();
    if (actionLower.includes('divine smite') && actionLower !== 'divine smite') {
      return;
    }

    if (!actionsByNormalizedName[normalizedName]) {
      actionsByNormalizedName[normalizedName] = action;
      deduplicatedActions.push(action);
    } else {
      // Merge duplicate action properties
      const existing = actionsByNormalizedName[normalizedName];
      if (action.source && !existing.source?.includes(action.source)) {
        existing.source = existing.source ? existing.source + '; ' + action.source : action.source;
      }
      if (action.damage && !existing.damage) existing.damage = action.damage;
      if (action.attackRoll && !existing.attackRoll) existing.attackRoll = action.attackRoll;
      if (action.uses && !existing.uses) existing.uses = action.uses;
    }
  });

  return deduplicatedActions;
}

/**
 * Populate Spells tab
 */
function populateSpellsTab(character) {
  const spellsContent = document.getElementById('spells-content');

  if (!character.spells || character.spells.length === 0) {
    spellsContent.innerHTML = '<div class="empty-state">No spells available</div>';
    return;
  }

  // Filter out Divine Smite duplicates
  const filteredSpells = character.spells.filter(spell => {
    const spellName = (spell.name || '').toLowerCase();
    if (spellName.includes('divine smite') && spellName !== 'divine smite') {
      return false;
    }
    return true;
  });

  // Group spells by level
  const spellsByLevel = {};
  filteredSpells.forEach(spell => {
    const spellLevel = parseInt(spell.level) || 0;
    const levelKey = spellLevel === 0 ? 'Cantrips' : `Level ${spellLevel}`;

    if (!spellsByLevel[levelKey]) {
      spellsByLevel[levelKey] = [];
    }
    spellsByLevel[levelKey].push(spell);
  });

  // Build HTML
  let html = '';

  // Order levels properly (Cantrips, then 1-9)
  const levelOrder = ['Cantrips', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Level 8', 'Level 9'];

  levelOrder.forEach((levelKey, index) => {
    if (!spellsByLevel[levelKey]) return;

    const spells = spellsByLevel[levelKey];
    const spellLevelId = 'spell-level-' + index + '-' + Date.now();

    html += `<div class="spell-level-group">`;
    html += `<div class="spell-level-header collapsible" onclick="toggleCollapsible('${spellLevelId}')" style="cursor: pointer; user-select: none; display: flex; justify-content: space-between; align-items: center;">${levelKey} (${spells.length})<span style="display: inline-flex; font-size: 12px; transition: transform 0.2s ease;">${ccIcon('chevron-down')}</span></div>`;
    html += `<div id="${spellLevelId}" class="collapsible-content">`;
    html += `<div class="spell-list">`;

    spells.forEach((spell, spellIndex) => {
      const spellCardId = `spell-${index}-${spellIndex}`;
      const isConcentration = spell.concentration || false;
      const isRitual = spell.ritual || false;
      const castingTime = spell.castingTime || '';
      const range = spell.range || '';
      const components = spell.components || '';
      const duration = spell.duration || '';
      const spellLevel = parseInt(spell.level) || 0;
      const attackRoll = spell.attackRoll || spell.attack || '';
      const healing = spell.healing || '';
      const attackBonus = OwlDice.attackBonus(attackRoll, character.spellcasting?.attackBonus);

      // Create spell buttons - always include Cast, plus Attack/Damage/Healing as needed
      let spellButtonsHtml = '<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px;">';

      // Cast button (always present)
      spellButtonsHtml += `<button class="rest-btn" style="flex: 1; min-width: 100px;" onclick="event.stopPropagation(); castSpell(${jsArg(spell.name || 'Unknown Spell')}, ${spellLevel})">Cast</button>`;

      // Attack button (if spell has attack roll)
      if (attackBonus !== null) {
        spellButtonsHtml += `<button class="rest-btn" style="flex: 1; min-width: 100px;" onclick="event.stopPropagation(); rollAttackOnly(${jsArg(spell.name || 'Unknown Spell')}, ${attackBonus})">Attack ${signedText(attackBonus)}</button>`;
      }

      // Detect if this is a healing spell by checking name and description
      const spellNameLower = (spell.name || '').toLowerCase();
      const spellTextLower = ((spell.summary || '') + ' ' + (spell.description || '')).toLowerCase();
      const isHealingSpell = spellNameLower.includes('cure') ||
                            spellNameLower.includes('heal') ||
                            spellNameLower.includes('restoration') ||
                            spellNameLower.includes('revivify') ||
                            spellNameLower.includes('regenerate') ||
                            spellTextLower.includes('regain') ||
                            spellTextLower.includes('regains') ||
                            spellTextLower.includes('restores') ||
                            (spellTextLower.includes('hit points') && !spellTextLower.includes('damage'));

      // A button for each thing the spell rolls
      const spellRolls = [
        ...(spell.damageRolls?.length ? spell.damageRolls : [{ formula: spell.damage, type: spell.damageType }]),
        { formula: healing, type: 'healing' },
      ].filter((roll) => roll.formula).map((roll) => ({
        ...formulaFor(character, roll.formula, spellLevel),
        type: roll.type || '',
        // DiceCloud says so with the type; sheets without types need the guess.
        heals: roll.type ? /heal/i.test(roll.type) : isHealingSpell,
      }));
      for (const roll of spellRolls) {
        if (!roll.canRoll) continue;
        const kind = roll.heals ? 'Healing' : 'Damage';
        const label = spellRolls.length > 1 && !roll.heals && roll.type ? `${kind} (${roll.type})` : kind;
        spellButtonsHtml += `<button class="rest-btn" style="flex: 1; min-width: 100px;" onclick="event.stopPropagation(); ${roll.heals ? 'rollHealing' : 'rollDamageOnly'}(${jsArg(spell.name || 'Unknown Spell')}, ${jsArg(roll.text)})">${escapeAttr(label)}</button>`;
      }

      spellButtonsHtml += '</div>';

      // Combine summary and description
      let spellText = '';
      if (spell.summary) {
        spellText += `<div class="spell-description">${formatDCText(spell.summary)}</div>`;
      }
      if (spell.description) {
        spellText += `<div class="spell-description">${formatDCText(spell.description)}</div>`;
      }

      html += `
        <div class="spell-card ${isConcentration ? 'concentration' : ''} ${isRitual ? 'ritual' : ''}">
          <div class="spell-card-header" onclick="toggleFeatureCard('${spellCardId}')" style="cursor: pointer;">
            <span class="spell-name">${escapeAttr(spell.name || 'Unknown Spell')}</span>
            <div class="spell-badges">
              ${isConcentration ? '<span class="spell-concentration-badge">C</span>' : ''}
              ${isRitual ? '<span class="spell-ritual-badge">R</span>' : ''}
              <span class="expand-icon">${ccIcon('chevron-down')}</span>
            </div>
          </div>
          <div id="${spellCardId}" class="spell-details">
            <div class="feature-metadata">
              ${castingTime ? `<div class="feature-meta-item"><span class="feature-meta-label">Casting Time:</span> ${escapeAttr(castingTime)}</div>` : ''}
              ${range ? `<div class="feature-meta-item"><span class="feature-meta-label">Range:</span> ${escapeAttr(range)}</div>` : ''}
              ${components ? `<div class="feature-meta-item"><span class="feature-meta-label">Components:</span> ${escapeAttr(components)}</div>` : ''}
              ${duration ? `<div class="feature-meta-item"><span class="feature-meta-label">Duration:</span> ${escapeAttr(duration)}</div>` : ''}
              ${isConcentration ? '<div class="feature-meta-item"><span class="feature-meta-label">Concentration:</span> Yes</div>' : ''}
              ${isRitual ? '<div class="feature-meta-item"><span class="feature-meta-label">Ritual:</span> Yes</div>' : ''}
              ${attackBonus !== null ? `<div class="feature-meta-item"><span class="feature-meta-label">Attack:</span> ${signedText(attackBonus)}</div>` : ''}
              ${spellRolls.map((roll) => `<div class="feature-meta-item"><span class="feature-meta-label">${roll.heals ? 'Healing' : 'Damage'}:</span> ${escapeAttr(`${roll.text} ${roll.heals ? '' : roll.type}`)}</div>`).join('')}
            </div>
            ${spellText}
            ${spellButtonsHtml}
          </div>
        </div>
      `;
    });

    html += `</div></div></div>`;
  });

  spellsContent.innerHTML = html;
}

/**
 * Populate Inventory tab
 */
function populateInventoryTab(character) {
  const inventoryContent = document.getElementById('inventory-content');

  if (!character.inventory || character.inventory.length === 0) {
    inventoryContent.innerHTML = '<div class="empty-state">No items in inventory</div>';
    return;
  }

  // Filter out coins
  const coinPatterns = ['platinum piece', 'gold piece', 'silver piece', 'copper piece', 'electrum piece',
                        'platinum coin', 'gold coin', 'silver coin', 'copper coin', 'electrum coin',
                        'pp', 'gp', 'sp', 'cp', 'ep'];

  const filteredInventory = character.inventory.filter(item => {
    const lowerName = (item.name || '').toLowerCase();
    const isCoin = coinPatterns.some(pattern => {
      if (pattern.length <= 2) {
        return lowerName === pattern || lowerName === pattern + 's' || lowerName.match(new RegExp(`^\\d+\\s*${pattern}s?$`));
      }
      return lowerName.includes(pattern);
    });
    return !isCoin;
  });

  if (filteredInventory.length === 0) {
    inventoryContent.innerHTML = '<div class="empty-state">No items in inventory</div>';
    return;
  }

  // Sort: equipped first, then alphabetically
  filteredInventory.sort((a, b) => {
    if (a.equipped && !b.equipped) return -1;
    if (!a.equipped && b.equipped) return 1;
    return (a.name || '').localeCompare(b.name || '');
  });

  let html = '<div class="inventory-grid">';

  filteredInventory.forEach(item => {
    const itemClass = item.equipped ? 'equipped' : (item.attuned ? 'attuned' : '');
    const tags = [];

    if (item.equipped) tags.push('Equipped');
    if (item.attuned) tags.push('Attuned');
    if (item.type) tags.push(item.type);

    html += `
      <div class="item-card ${itemClass}">
        <div class="item-info">
          <div class="item-name">
            ${escapeAttr(item.name || 'Unknown Item')}
            ${item.quantity > 1 ? `<span class="item-quantity">×${item.quantity}</span>` : ''}
          </div>
          ${tags.length > 0 ? `<div class="item-tags">${escapeAttr(tags.join(' • '))}</div>` : ''}
        </div>
      </div>
    `;
  });

  html += '</div>';

  inventoryContent.innerHTML = html;
}

/**
 * Show no character state
 */
function showNoCharacter() {
  // Nothing of the character that was here stays on screen.
  currentCharacter = null;
  for (const tab of ['stats', 'abilities', 'features', 'actions', 'spells', 'inventory']) {
    document.getElementById(`${tab}-content`).innerHTML = '<div class="empty-state">No character to show</div>';
  }
  sheetView.render();
  showTab('settings');
  characterSection.style.display = 'none';
  noCharacterSection.style.display = 'block';
  if (statusText) statusText.textContent = 'No character selected';
  const message = noCharacterSection.querySelector('.error');
  if (message) {
    message.textContent = currentUser
      ? 'No character found on your account. Sync one from the CarmaClouds browser extension, signed in with the same account.'
      : 'Sign in to load your characters. Use the same account as in the CarmaClouds browser extension.';
  }
  linkExtensionBtn.textContent = currentUser ? 'Check Again' : 'Sign In';
}

// ============== Event Handlers ==============

/** Get the newest synced copy from the cloud. What happened during play stays. */
syncCharacterBtn.addEventListener('click', async () => {
  syncCharacterBtn.disabled = true;
  try {
    if (await checkForActiveCharacter()) notify('Showing the latest synced character', 'SUCCESS');
    else notify('Could not get the latest synced character', 'ERROR');
  } finally {
    syncCharacterBtn.disabled = false;
  }
});

/**
 * Toggle chat window
 */
const isChatOpen = () => localStorage.getItem('owlcloud-chat-open') === '1';
const CHAT_POPOVER = 'com.owlcloud.chat';

/**
 * How tall the sheet and the chat window can be in Owlbear's window. The sheet
 * opens under the toolbar at the top and the chat sits at the bottom left, so
 * with the chat open they share the height.
 */
async function panelHeights(chatOpen = isChatOpen()) {
  const room = Math.max(0, (await OBR.viewport.getHeight()) - 90); // the toolbar above, a margin below
  if (!chatOpen) return { sheet: Math.min(1000, Math.max(320, room)), chat: 0 };
  const half = Math.floor((room - 12) / 2);
  return { sheet: Math.min(1000, Math.max(300, half)), chat: Math.min(700, Math.max(240, half)) };
}

let fitted = { sheet: 0, chat: 0 };
/** Size the sheet and the chat window to Owlbear's window, when that has changed. */
async function fitPanels() {
  if (!isOwlbearReady) return;
  try {
    const chatOpen = isChatOpen();
    const want = await panelHeights(chatOpen);
    if (want.sheet !== fitted.sheet) await OBR.action.setHeight(want.sheet);
    if (chatOpen && want.chat !== fitted.chat) await OBR.popover.setHeight(CHAT_POPOVER, want.chat);
    fitted = { sheet: want.sheet, chat: chatOpen ? want.chat : 0 };
  } catch (error) {
    console.warn('Could not size the panels:', error);
  }
}
const labelChatButton = () => { openChatWindowBtn.textContent = isChatOpen() ? 'Close Chat Window' : 'Open Chat Window'; };
labelChatButton();
// The chat window says when it opens and closes, also by its own close button.
window.addEventListener('storage', (event) => {
  if (event.key !== 'owlcloud-chat-open') return;
  labelChatButton();
  fitPanels();
});

openChatWindowBtn.addEventListener('click', async () => {
  if (!isOwlbearReady) {
    notify('Owlbear is not ready yet. Try again in a moment.', 'WARNING');
    return;
  }

  if (isChatOpen()) {
    // Close the chat window
    await OBR.popover.close(CHAT_POPOVER);
    localStorage.removeItem('owlcloud-chat-open');
    labelChatButton();
    fitPanels();
  } else {
    // Open chat as a persistent popover at bottom-left, the sheet making room
    const { chat: chatHeight } = await panelHeights(true);
    await OBR.popover.open({
      id: CHAT_POPOVER,
      url: '/extension/owlbear-extension/chat.html',
      height: chatHeight,
      width: 400,
      anchorOrigin: { horizontal: 'LEFT', vertical: 'BOTTOM' },
      transformOrigin: { horizontal: 'LEFT', vertical: 'BOTTOM' },
      disableClickAway: true
    });
  }
});

/**
 * Load the signed-in user's characters, or take them to the sign-in form.
 */
linkExtensionBtn.addEventListener('click', async () => {
  if (currentUser) {
    linkExtensionBtn.disabled = true;
    try {
      await checkForActiveCharacter();
    } finally {
      linkExtensionBtn.disabled = false;
    }
    return;
  }
  document.querySelector('.tab-button[data-tab="settings"]')?.click();
  const email = document.getElementById('auth-email');
  email?.scrollIntoView({ block: 'center' });
  email?.focus();
});

// ============== Chat ==============

let postToRoom = null; // made once Owlbear is ready

/**
 * Add a message to the chat everyone in the room sees.
 * @param {string} text - Plain text
 * @param {string} type - 'system', 'roll', 'action', 'spell', 'combat', 'damage', 'healing' or 'user'
 * @param {string} details - Shown when the message is clicked (plain text)
 */
async function addChatMessage(text, type = 'system', author = null, details = null) {
  if (!postToRoom) return;
  try {
    await postToRoom({
      text, type, details,
      author: author || currentCharacter?.name || 'Character',
      playerId: await OBR.player.getId(),
      themeColor: ThemeManager.getCurrentTheme()?.primary,
    });
  } catch (error) {
    console.error('Error adding chat message:', error);
  }
}

/** A notification in Owlbear, only this player sees it. */
function notify(text, variant = 'INFO') {
  if (isOwlbearReady) OBR.notification.show(text, variant);
}

// ============== Dice ==============

let roller = null; // made once Owlbear is ready
const { signedText } = OwlDice;

/** Text from DiceCloud made safe in HTML and in a quoted attribute. */
const escapeAttr = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A value as an argument inside an onclick="..." attribute, whatever letters it has. */
const jsArg = (value) => escapeAttr(JSON.stringify(value ?? ''));

/** "Adv" or "Dis" after a bonus when the character's effects give it. */
const modeMark = (own) => (own > 0 ? ' <span class="roll-mode-mark adv">Adv</span>' : own < 0 ? ' <span class="roll-mode-mark dis">Dis</span>' : '');

/** Set roll mode (advantage, normal, disadvantage) */
window.setRollMode = async function(mode) {
  rollMode = mode;
  for (const name of ['advantage', 'normal', 'disadvantage']) {
    document.getElementById(`roll-${name}-btn`)?.classList.toggle('active', name === mode);
  }
  // The chat window shows the mode, too.
  if (isOwlbearReady) {
    try {
      await OBR.player.setMetadata({ 'owlcloud.rollMode': mode });
    } catch (error) {
      console.error('Failed to set roll mode metadata:', error);
    }
  }
};

/**
 * The mode a d20 is rolled with: what the player picked, and `own`, what the
 * character's effects give this roll (1 advantage, -1 disadvantage). As in 5e,
 * any advantage and any disadvantage together cancel out.
 */
function modeFor(own = 0) {
  const picked = rollMode === 'advantage' ? 1 : rollMode === 'disadvantage' ? -1 : 0;
  const sign = Math.sign(Number(own) || 0);
  const result = picked && sign && picked !== sign ? 0 : picked || sign;
  return result === 1 ? 'advantage' : result === -1 ? 'disadvantage' : 'normal';
}

/**
 * Roll a formula and show the result to the player and in the chat.
 * `outcome(total)` may give text to show after the total.
 */
async function rollAndShow(label, formula, { type = 'roll', mode = 'normal', fail = false, outcome = null } = {}) {
  if (!roller) return null;
  const who = currentCharacter?.name || 'Character';
  const result = await roller.roll(formula);
  if (!result) {
    notify(`${label} can't be rolled here: ${formula}`, 'WARNING');
    return null;
  }
  const d20 = type === 'damage' || type === 'healing' ? null : OwlDice.keptD20(result.groups);
  const natural = d20 === 20 || d20 === 1 ? ` (natural ${d20})` : '';
  const shown = outcome
    ? `${result.total}. ${outcome(result.total)}`
    : `${result.total}${natural}${fail ? ' (fails automatically)' : ''}`;
  const details = [
    `${result.notation} = ${result.total}`,
    mode === 'normal' ? '' : `Rolled with ${mode}`,
    OwlDice.describe(result.groups),
  ].filter(Boolean).join('\n');

  notify(`${who}: ${label} = ${shown}`);
  await addChatMessage(`${label}: ${shown}`, type, who, details);
  return result;
}

/**
 * Roll a d20 plus a modifier, e.g. ("Stealth", 5). Then the character's traits
 * (Halfling Luck, Lucky, Elven Accuracy) may offer to change it.
 */
async function rollD20(label, modifier = 0, { own = 0, fail = false, type = 'roll' } = {}) {
  const bonus = Math.trunc(Number(modifier)) || 0;
  const mode = modeFor(own);
  const dice = { advantage: '2d20kh1', disadvantage: '2d20kl1', normal: '1d20' }[mode];
  const shown = `${label} (${signedText(bonus)})`;
  const character = currentCharacter;
  const result = await rollAndShow(shown, `${dice}${bonus ? signedText(bonus) : ''}`, { type, mode, fail: !!fail });
  if (result && !fail && character?.ir) {
    // Not awaited: whatever rolled this goes on while the player decides.
    OwlSheetView.afterD20(sheetHost, character, { label: shown, bonus, mode, type, groups: result.groups })
      .catch((error) => console.warn('Trait offer failed:', error));
  }
  return result;
}

window.rollAbilityCheck = (abilityName, modifier, own = 0) => rollD20(`${abilityName} Check`, modifier, { own });
window.rollSavingThrow = (abilityName, modifier, own = 0) => rollD20(`${abilityName} Save`, modifier, { own });
window.rollSkillCheck = (skillName, bonus, own = 0, fail = 0) => rollD20(skillName, bonus, { own, fail });
window.rollInitiative = (bonus) => rollD20('Initiative', bonus);
window.rollAttackOnly = (actionName, bonus, own = 0, fail = 0) => rollD20(`${actionName} Attack`, bonus, { own, fail, type: 'action' });
window.rollDamageOnly = (actionName, formula) => rollForSelf(actionName, formula, 'damage');
window.rollHealing = (spellName, formula) => rollForSelf(spellName, formula, 'healing');

/** The action or spell of this name as DiceCloud describes it, or null. */
const irActionNamed = (character, name, spell) => (character?.ir?.actions || [])
  .find((a) => a.active && a.name === name && (spell === undefined || (a.kind === 'spell') === spell)) || null;

/** A damage or healing roll from the old tabs; healing or temporary HP for the character itself goes on. */
async function rollForSelf(name, formula, type) {
  const character = currentCharacter;
  const self = irActionNamed(character, name)?.damage.find((d) => d.self);
  const heals = self && /heal/i.test(self.type || '');
  const result = await rollAndShow(`${name} ${self ? (heals ? 'Healing' : 'Temp HP') : type === 'healing' ? 'Healing' : 'Damage'}`, formula, { type: self ? 'healing' : type });
  if (!result || !self || currentCharacter !== character) return result;
  const now = heals ? CarmaCloudsCore.healSelf(character, result.total) : CarmaCloudsCore.giveTempHP(character, result.total);
  await tellGiven(character, name, now);
  return result;
}

/** Save and show what an action or spell gave. */
async function tellGiven(character, name, text) {
  if (!text || currentCharacter !== character) return;
  saveLiveState();
  populateStatsTab(character);
  notify(`${name}: ${text}`, 'SUCCESS');
  await addChatMessage(`${name}: ${text}`, 'healing', character.name);
}

/** What a spell cast from the old tabs gives the character. */
async function giveForSpell(character, spellName, slotLevel) {
  const spell = irActionNamed(character, spellName, true);
  if (!spell?.gains) return;
  const done = await CarmaCloudsCore.applyGains(character, character.ir, spell.gains, {
    slotLevel, roll: async (what, formula) => (await rollAndShow(`${spellName} ${what}`, formula, { type: 'healing' }))?.total ?? null,
  });
  await tellGiven(character, spellName, done.join(', '));
}

/** Roll a death save and count it. */
window.rollDeathSave = async function() {
  const character = currentCharacter;
  if (!character) return;
  const own = character.ir?.deathSave || {};
  const mode = modeFor(own.advantage);
  if (own.notes?.length) notify(own.notes.join(' '));
  const result = await rollAndShow('Death Save', { advantage: '2d20kh1', disadvantage: '2d20kl1', normal: '1d20' }[mode], {
    type: 'combat',
    mode,
    // The player may have switched characters while the dice rolled.
    outcome: (total) => (currentCharacter === character ? OwlLiveState.deathSave(character, total) : ''),
  });
  if (result && currentCharacter === character) {
    saveLiveState();
    populateStatsTab(character);
  }
};

/** A DiceCloud formula with this character's numbers in, e.g. "2d8 + #spellList.abilityMod". */
function formulaFor(character, formula, slotLevel = 1) {
  const filled = OwlDice.fillIn(formula, { abilityMod: character.spellcasting?.abilityMod, slotLevel });
  const parsed = OwlDice.parse(filled);
  return { text: parsed?.notation || filled, canRoll: !!parsed };
}

// ============== Spell Casting ==============

/** Take a slot for a spell. Gives what to say about it. */
function spendSlot(character, slot) {
  character.spellSlots[slot.key] -= 1;
  return `${slot.pact ? 'Pact Magic' : `Level ${slot.level}`} slot used, ${character.spellSlots[slot.key]} left`;
}

async function announceCast(character, spellName, levelText, details) {
  notify(`${character.name || 'Character'} casts ${spellName}`);
  await addChatMessage(`Casts ${spellName} (${levelText})`, 'spell', character.name, details);
}

/** Cast from the old tabs, spending the slot that fits best. */
window.castSpell = async function(spellName, level) {
  const character = currentCharacter;
  if (!character) return;
  const spell = (character.spells || []).find((s) => s.name === spellName);
  const levelText = level === 0 ? 'Cantrip' : `Level ${level} Spell`;
  let details = levelText;
  let slotLevel = level;

  if (level > 0 && !spell?.castWithoutSpellSlots) {
    const slot = OwlLiveState.slotFor(character, level);
    if (!slot) {
      notify(`No spell slots left for ${spellName}!`, 'ERROR');
      return;
    }
    if (slot.level > level && !slot.pact
      && !await OwlDialogs.confirm(`Cast ${spellName}?`, `No level ${level} slots left. Use a level ${slot.level} slot?`, 'Cast')) return;
    if (currentCharacter !== character) return;

    details += `\n${spendSlot(character, slot)}`;
    slotLevel = slot.level;
    saveLiveState();
    populateStatsTab(character);
  }
  await announceCast(character, spellName, levelText, details);
  await giveForSpell(character, spellName, slotLevel);
};

/** Cast from the sheet with the slot picked there (or none). Gives what it cost, or null. */
async function castFromSheet(action, slot, costOf) {
  const character = currentCharacter;
  if (!character) return null;
  const cost = costOf(character, action);
  const problem = cost.problem || (slot && !(character.spellSlots?.[slot.key] > 0) ? 'No slots of that level left' : '');
  if (problem) {
    notify(problem, 'ERROR');
    return problem;
  }
  const level = action.spell?.level || 0;
  const levelText = level === 0 ? 'Cantrip' : slot && slot.level > level ? `Level ${level} Spell at level ${slot.level}` : `Level ${level} Spell`;
  const taken = [slot && spendSlot(character, slot), cost.pay()].filter(Boolean).join(', ');
  if (taken) saveLiveState();
  await announceCast(character, action.name, levelText, [levelText, taken, CarmaCloudsCore.saveText(action) && `Save: ${CarmaCloudsCore.saveText(action)}`].filter(Boolean).join('\n'));
  const given = await cost.give(rollAndShow, slot?.level || level);
  if (given && currentCharacter === character) {
    saveLiveState();
    notify(`${action.name}: ${given}`, 'SUCCESS');
    await addChatMessage(`${action.name}: ${given}`, 'healing', character.name);
  }
  if (currentCharacter === character) await OwlSheetView.afterCast(sheetHost, character, action, level);
  return [taken || 'Cast', given].filter(Boolean).join(', ');
}

// ============== HP & Resource Management ==============

/** Adjust HP */
window.adjustHP = async function() {
  if (!currentCharacter) return;
  const character = currentCharacter;
  const before = character.hitPoints || { current: 0, max: 0 };
  const temp = character.temporaryHP ? ` (+${character.temporaryHP} temporary)` : '';

  const answer = await OwlDialogs.amount('Hit Points', `${before.current || 0}/${before.max || 0}${temp}`, [
    { id: 'damage', label: 'Take damage', kind: 'attack' },
    { id: 'heal', label: 'Heal' },
    { id: 'temp', label: 'Set temporary HP' },
  ]);
  if (!answer || currentCharacter !== character) return;

  if (answer.choice === 'temp') {
    character.temporaryHP = answer.amount;
    saveLiveState();
    populateStatsTab(character);
    const text = `${character.name} has ${answer.amount} temporary HP`;
    notify(text);
    await addChatMessage(text, 'healing', character.name);
    return;
  }
  if (!answer.amount) return;
  const amount = answer.choice === 'damage' ? -answer.amount : answer.amount;

  const absorbed = OwlLiveState.changeHP(character, amount);
  saveLiveState();
  populateStatsTab(character);

  const now = `${character.hitPoints.current}/${character.hitPoints.max}`;
  const message = amount > 0
    ? `${character.name} heals ${amount} HP (${now})`
    : `${character.name} takes ${-amount} damage${absorbed ? `, ${absorbed} of it from temporary HP` : ''} (${now})`;
  notify(message, amount > 0 ? 'SUCCESS' : 'WARNING');
  await addChatMessage(message, amount > 0 ? 'healing' : 'damage', character.name);
};

/** Ask how many to use or get back. Gives the change, or null. */
async function askChange(name, current, max) {
  const answer = await OwlDialogs.amount(name, `${current}/${max} left`, [
    { id: 'use', label: 'Use', kind: 'attack' },
    { id: 'restore', label: 'Get back' },
  ], { start: '1' });
  if (!answer?.amount) return null;
  return answer.choice === 'use' ? -answer.amount : answer.amount;
}

/**
 * Adjust spell slot count
 */
window.adjustSpellSlot = async function(level, isPactMagic = false) {
  const character = currentCharacter;
  if (!character?.spellSlots) return;
  const key = isPactMagic ? 'pactMagicSlots' : `level${level}SpellSlots`;
  const max = character.spellSlots[`${key}Max`] || 0;
  const name = isPactMagic ? 'Pact Magic' : `Level ${level} Spell Slots`;
  const change = await askChange(name, character.spellSlots[key] || 0, max);
  if (change === null || currentCharacter !== character) return;

  character.spellSlots[key] = Math.max(0, Math.min(max, (character.spellSlots[key] || 0) + change));
  saveLiveState();
  populateStatsTab(character);
  notify(`${name}: ${character.spellSlots[key]}/${max}`);
};

/**
 * Adjust class resource (like Channel Divinity, Ki Points, etc.)
 */
window.adjustResource = async function(resourceName) {
  const character = currentCharacter;
  const resource = (character?.resources || []).find(r => r.name === resourceName);
  if (!resource) return;
  const max = resource.max || 0;
  const change = await askChange(resourceName, resource.current || 0, max);
  if (change === null || currentCharacter !== character) return;

  resource.current = Math.max(0, Math.min(max, (resource.current || 0) + change));
  saveLiveState();
  populateStatsTab(character);
  notify(`${resourceName}: ${resource.current}/${max}`);
};

/**
 * Use a feature or action (decrements uses or associated resource and announces in chat)
 */
window.useFeature = async function(featureName, resourceName = null) {
  if (!currentCharacter) return;

  // If it has an associated resource, decrement it
  if (resourceName && currentCharacter.resources) {
    const resource = currentCharacter.resources.find(r => r.name === resourceName);
    if (resource && resource.current > 0) {
      resource.current -= 1;
      saveLiveState();
      populateStatsTab(currentCharacter);
    } else if (resource && resource.current === 0) {
      if (isOwlbearReady) {
        OBR.notification.show(`No ${resourceName} remaining!`, 'ERROR');
      }
      return;
    }
  }

  // Announce in chat
  const message = `Uses ${featureName}${resourceName ? ` (${resourceName})` : ''}`;
  await addChatMessage(message, 'action', currentCharacter.name);

  if (isOwlbearReady) {
    OBR.notification.show(`${currentCharacter.name} uses ${featureName}`, 'INFO');
  }
};

/**
 * Use a feature that has its own uses tracking
 */
window.useFeatureWithUses = async function(featureName) {
  if (!currentCharacter || !currentCharacter.features) return;

  // Find the feature by name
  const feature = currentCharacter.features.find(f => f.name === featureName);
  if (!feature) {
    console.warn(`Feature "${featureName}" not found`);
    return;
  }

  // Check if feature has uses
  if (!feature.uses || feature.uses.value === undefined) {
    console.warn(`Feature "${featureName}" has no uses tracking`);
    return;
  }

  // Check if uses remaining
  if (feature.uses.value <= 0) {
    if (isOwlbearReady) {
      OBR.notification.show(`No uses of ${featureName} remaining!`, 'ERROR');
    }
    return;
  }

  // Decrement uses
  feature.uses.value -= 1;
  saveLiveState();

  // Refresh the features tab to show updated uses
  populateFeaturesTab(currentCharacter);

  // Announce in chat
  const message = `Uses ${featureName} (${feature.uses.value}/${feature.uses.max || feature.uses.value + 1} remaining)`;
  await addChatMessage(message, 'action', currentCharacter.name);

  if (isOwlbearReady) {
    OBR.notification.show(`${currentCharacter.name} uses ${featureName}`, 'INFO');
  }
};

/**
 * Use an action that has limited uses
 */
window.useAction = async function(actionName) {
  if (!currentCharacter || !currentCharacter.actions) return;
  // As the sheet does it: costs, and what it gives.
  const fromSheet = irActionNamed(currentCharacter, actionName, false);
  if (fromSheet) {
    const character = currentCharacter;
    await sheetView.useAction(fromSheet);
    if (currentCharacter === character) populateActionsTab(character);
    return;
  }

  // Find the action by name
  const action = currentCharacter.actions.find(a => a.name === actionName);
  if (!action) {
    console.warn(`Action "${actionName}" not found`);
    return;
  }

  // Check if action has uses
  if (!action.uses || action.uses.value === undefined) {
    console.warn(`Action "${actionName}" has no uses tracking`);
    return;
  }

  // Check if uses remaining
  if (action.uses.value <= 0) {
    if (isOwlbearReady) {
      OBR.notification.show(`No uses of ${actionName} remaining!`, 'ERROR');
    }
    return;
  }

  // Decrement uses
  action.uses.value -= 1;
  saveLiveState();

  // Refresh the actions tab to show updated uses
  populateActionsTab(currentCharacter);

  // Announce in chat
  const message = `Uses ${actionName} (${action.uses.value}/${action.uses.max || action.uses.value + 1} remaining)`;
  await addChatMessage(message, 'action', currentCharacter.name);

  if (isOwlbearReady) {
    OBR.notification.show(`${currentCharacter.name} uses ${actionName}`, 'INFO');
  }
};

// ============== Rest System ==============

/** The hit dice that can be spent: [{ id, size, left, max }], biggest first. */
function hitDiceLeft(character) {
  const { ir } = character;
  const pools = ir ? CarmaCloudsCore.hitDicePools(ir).map((pool) => ({
    id: pool.id,
    size: parseInt(String(pool.hitDiceSize || '').replace(/\D/g, ''), 10) || 8,
    left: CarmaCloudsCore.currentOf(character, ir, pool),
    max: pool.total,
  })) : [];
  if (pools.length) return pools;
  const dice = character.hitDice;
  if (!dice?.max) return [];
  // hitDice.type may be "d6" or "6"
  return [{ id: null, size: parseInt(String(dice.type ?? '8').replace(/^d/i, ''), 10) || 8, left: dice.current || 0, max: dice.max }];
}

/** Ask for a short rest and the hit dice to spend. Gives [{ pool, count }], or null. */
function askShortRest(character) {
  const { h } = CarmaCloudsCore;
  const pools = hitDiceLeft(character).filter((pool) => pool.left > 0);
  return new Promise((resolve) => {
    const inputs = pools.map((pool) => h('input', { class: 'cc-input cc-modal-number', type: 'number', min: '0', max: String(pool.left), step: '1', value: '0', 'aria-label': `d${pool.size} hit dice to spend` }));
    const close = OwlDialogs.open('Take a Short Rest?', [
      h('div', { class: 'cc-modal-sub', text: pools.length ? 'Some resources come back. Hit dice to spend:' : 'Some resources come back. No hit dice left to spend.' }),
      ...pools.map((pool, i) => h('label', { class: 'cc-modal-row' }, h('span', { text: `d${pool.size} (${pool.left}/${pool.max} left)` }), inputs[i])),
      h('div', { class: 'cc-modal-choices' }, h('button', {
        class: 'cc-modal-choice cc-modal-use', text: 'Rest',
        onClick: () => close(pools.map((pool, i) => ({ pool, count: Math.max(0, Math.min(pool.left, Math.trunc(Number(inputs[i].value)) || 0)) })).filter((x) => x.count)),
      })),
    ], { onClose: (value) => resolve(value || null) });
  });
}

/** What both rests do for resources, and show afterwards. Gives the names of what came back. */
function finishRest(character, kind) {
  const refilled = OwlLiveState.rest(character, kind);
  if (character.ir) refilled.push(...CarmaCloudsCore.restPools(character, character.ir, kind, OwlSheetView.usesOfIn(character)));
  saveLiveState();
  populateStatsTab(character);
  populateActionsTab(character);
  populateFeaturesTab(character);
  return [...new Set(refilled)];
}

/**
 * Take a short rest
 */
window.takeShortRest = async function() {
  const character = currentCharacter;
  if (!character) return;
  const spending = await askShortRest(character);
  if (!spending) return;

  const con = character.attributeMods?.constitution || 0;
  for (const { pool, count } of spending) {
    if (currentCharacter !== character) return;
    const bonus = con * count;
    const result = await rollAndShow(`${count} Hit ${count === 1 ? 'Die' : 'Dice'}`, `${count}d${pool.size}${bonus ? signedText(bonus) : ''}`, { type: 'healing' });
    if (!result || currentCharacter !== character) return;
    OwlLiveState.changeHP(character, Math.max(0, result.total));
    if (pool.id) CarmaCloudsCore.adjustPool(character, character.ir, pool.id, -count);
    else character.hitDice.current -= count;
    saveLiveState();
  }

  const refilled = finishRest(character, 'short');
  notify(`${character.name} takes a short rest${refilled.length ? ` and gets back ${refilled.join(', ')}` : ''}`, 'SUCCESS');
  await addChatMessage('Takes a short rest', 'system', character.name, refilled.length ? `Got back: ${refilled.join(', ')}` : null);
};

/**
 * Take a long rest
 */
window.takeLongRest = async function() {
  const character = currentCharacter;
  if (!character) return;
  // House rule from the Roll20 sheet's Settings: every hit die back
  const allHitDice = character.houseRules?.longRestHitDice === 'all';
  if (!await OwlDialogs.confirm('Take a Long Rest?', `All HP, spell slots and resources come back, and ${allHitDice ? 'all' : 'half'} of the hit dice.`, 'Rest')) return;
  if (currentCharacter !== character) return;

  // Recover HP to max
  if (character.hitPoints) character.hitPoints.current = character.hitPoints.max || 0;

  // Recover hit dice: half of the total, or all by house rule
  if (character.hitDice) {
    const recovered = allHitDice ? character.hitDice.max : Math.max(1, Math.floor(character.hitDice.max / 2));
    character.hitDice.current = Math.min(character.hitDice.max, character.hitDice.current + recovered);
  }

  // Recover spell slots, resources and limited uses; temporary HP ends
  finishRest(character, 'long');
  notify(`${character.name} is fully rested!`, 'SUCCESS');
  await addChatMessage('Takes a long rest', 'system', character.name);
  if (currentCharacter === character && canChoose(character)) CarmaCloudsCore.offerPrepare(character.ir, () => document.getElementById('sheet-content'));
};

// ============== Collapsible Sections ==============

/**
 * Toggle a collapsible section
 */
window.toggleCollapsible = function(elementId) {
  const element = document.getElementById(elementId);
  const header = element.previousElementSibling;

  if (element && header) {
    element.classList.toggle('collapsed');
    header.classList.toggle('collapsed');

    // Handle arrow rotation for spell level headers
    const arrow = header.querySelector('span[style*="transition"]');
    if (arrow) {
      const isCollapsed = element.classList.contains('collapsed');
      arrow.style.transform = isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)';
    }
  }
};

/**
 * Toggle expansion of a feature/action/spell card
 */
window.toggleFeatureCard = function(cardId) {
  const card = document.getElementById(cardId);
  if (!card) return;

  // Find the parent card element
  const parentCard = card.parentElement;
  if (parentCard) {
    parentCard.classList.toggle('expanded');
  }
};

// ============== Initialization ==============

debugLog('OwlCloud Owlbear extension popover loaded');
if (statusText) statusText.textContent = 'Initializing...';

// Wait for DOM to be ready before initializing themes
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    // Initialize theme manager
    ThemeManager.init();
    initializeThemeSelector();
  });
} else {
  // DOM is already ready
  // Initialize theme manager
  ThemeManager.init();
  initializeThemeSelector();
}

// Initial check for character (will happen after OBR.onReady)
setTimeout(() => {
  if (!isOwlbearReady && statusText) {
    statusText.textContent = 'Waiting for Owlbear SDK...';
  }
}, 1000);

debugLog('OwlCloud popover initialized');
