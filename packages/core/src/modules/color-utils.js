/**
 * Color Utilities
 * Functions for handling character notification colors and color names
 */

/**
 * Get human-readable name for a color
 * @param {string} hexColor - Hex color code
 * @returns {string} Color name
 */
function getColorName(hexColor) {
  const colorMap = {
    '#3498db': 'Blue',
    '#e74c3c': 'Red',
    '#27ae60': 'Green',
    '#9b59b6': 'Purple',
    '#e67e22': 'Orange',
    '#f1c40f': 'Yellow',
    '#95a5a6': 'Grey',
    '#34495e': 'Black',
    '#8b4513': 'Brown'
  };
  return colorMap[hexColor] || 'Blue';
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getColorName };
}

// Make available globally for popup-sheet.js (both as ColorUtils namespace and individual functions)
if (typeof window !== 'undefined') {
  window.ColorUtils = { getColorName };
  // Also export individual functions to globalThis for direct access
  window.getColorName = getColorName;
}
