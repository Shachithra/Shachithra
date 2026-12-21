import * as simpleIcons from 'simple-icons';

// Build fast lookup map by simple-icons slug
const SLUG_MAP = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === 'object' && value.slug && value.path) {
    SLUG_MAP.set(value.slug.toLowerCase(), value);
  }
}

// Clean 24x24 stroke-based fallback line icons when simple-icons does not include a brand/generic icon
const LINE_ICONS = {
  linkedin: `
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M8 11v5" />
    <path d="M8 8v.01" />
    <path d="M12 16v-5" />
    <path d="M16 16v-3a2 2 0 0 0-4 0" />
  `,
  globe: `
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a13.5 13.5 0 0 1 0 18" />
    <path d="M12 3a13.5 13.5 0 0 0 0 18" />
  `,
  mail: `
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M3.5 7l8.5 6 8.5-6" />
  `,
  link: `
    <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 1 0-7.07-7.07L10.5 5.4" />
    <path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 1 0 7.07 7.07L13.5 18.6" />
  `,
  code: `
    <path d="M8 7l-5 5 5 5" />
    <path d="M16 7l5 5-5 5" />
    <path d="M14 4l-4 16" />
  `,
  terminal: `
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M7 9l3 3-3 3" />
    <path d="M13 15h4" />
  `,
  repo: `
    <path d="M5 4h11a2 2 0 0 1 2 2v14l-4-2.5L10 20V6" />
    <path d="M5 4v14a2 2 0 0 0 2 2h3" />
    <path d="M5 15h5" />
  `,
  aws: `
    <path d="M4 15.5c2.5 2 6 3 8 3s5.5-1 8-3" />
    <path d="M18 14.5l2.5 1-1 2.5" />
    <path d="M6 12l2.5-6 2.5 6" />
    <path d="M7 10h3" />
    <path d="M13 6l1.5 6 1.5-4 1.5 4L19 6" />
  `,
  java: `
    <path d="M6 12h10v3a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4v-3z" />
    <path d="M16 13h2a2 2 0 0 1 0 4h-2" />
    <path d="M9 5c1 1.2-1 2.4 0 3.6" />
    <path d="M13 5c1 1.2-1 2.4 0 3.6" />
  `,
  default: `
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  `,
};

/**
 * Returns inner SVG markup positioned inside a 24x24 coordinate space.
 * Uses simple-icons when available; falls back to crisp stroke line icons.
 */
export function renderIconMarkup(slug, color, { x = 0, y = 0, size = 24 } = {}) {
  const key = String(slug ?? '').toLowerCase().trim();
  const scale = size / 24;
  const si = SLUG_MAP.get(key);

  if (si) {
    return `<g transform="translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${color}" /></g>`;
  }

  const lineSvg = LINE_ICONS[key] ?? LINE_ICONS.default;
  return `<g transform="translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${lineSvg.trim()}</g>`;
}
