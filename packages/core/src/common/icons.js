/**
 * Small line icons as inline SVG, drawn in the text color and sized to the text
 * (1em). They stand in for the characters some buttons used as icons (arrows,
 * triangles, dots), which looked different on every system.
 *
 * A plain script: pages load it with a script tag, and bundled code imports it
 * for its side effect. Either way it sets globalThis.ccIcon.
 *
 *   ccIcon('chevron-down')                  // decorative, hidden from screen readers
 *   ccIcon('arrow-left', { label: 'Back' }) // stands alone, so it is named
 *
 * The Owlbear Rodeo page has its own copy of these shapes (popover.js).
 */
(function () {
  const PATHS = {
    'chevron-down': 'M4 6l4 4 4-4',
    'chevron-up': 'M4 10l4-4 4 4',
    'chevron-right': 'M6 4l4 4-4 4',
    'chevron-left': 'M10 4l-4 4 4 4',
    'arrow-left': 'M13 8H3M7 4L3 8l4 4',
    'arrow-right': 'M3 8h10M9 4l4 4-4 4',
    'external': 'M9 3h4v4M13 3L7 9M11 9v4H3V5h4',
    'minus': 'M4 8h8',
    'close': 'M4 4l8 8M12 4l-8 8',
  };
  const DOTS = { dot: 3 };

  function ccIcon(name, { label = '', size = '1em', className = '' } = {}) {
    const named = label
      ? `role="img" aria-label="${String(label).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}"`
      : 'aria-hidden="true"';
    const shape = DOTS[name]
      ? `<circle cx="8" cy="8" r="${DOTS[name]}" fill="currentColor"/>`
      : `<path d="${PATHS[name] || PATHS['chevron-down']}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    return `<svg class="cc-icon${className ? ` ${className}` : ''}" ${named} focusable="false" viewBox="0 0 16 16" width="${size}" height="${size}" style="vertical-align: -0.125em; flex: none;">${shape}</svg>`;
  }

  globalThis.ccIcon = ccIcon;
}());
