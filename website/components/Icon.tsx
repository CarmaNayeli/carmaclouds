// Small line icons as inline SVG, drawn in the text color and sized to the text.
// The same shapes as the extension's icons (packages/core/src/common/icons.js).

const PATHS = {
  'arrow-left': 'M13 8H3M7 4L3 8l4 4',
  'arrow-right': 'M3 8h10M9 4l4 4-4 4',
  'chevron-down': 'M4 6l4 4 4-4',
} as const;

export type IconName = keyof typeof PATHS | 'dot';

export default function Icon({ name, label, className = '' }: { name: IconName; label?: string; className?: string }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <svg {...a11y} focusable="false" viewBox="0 0 16 16" width="1em" height="1em" className={`inline-block align-[-0.125em] shrink-0 ${className}`}>
      {name === 'dot'
        ? <circle cx="8" cy="8" r="3" fill="currentColor" />
        : <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
