// Small Indian road signs used as map markers and list icons.
// Warning signs are red-bordered triangles; "road closed" is the red no-entry disc.
const GLYPH = {
  warn: '<rect x="15" y="12" width="4" height="10" rx="1"/><circle cx="17" cy="26" r="2.2"/>',
  accident: '<path d="M9 23l3-6h6l3 6v3H9z"/><circle cx="12" cy="26.5" r="1.6" fill="#fff"/><circle cx="18" cy="26.5" r="1.6" fill="#fff"/><path d="M19 12l2 3m4-3l-2 3m-1-5v3"/>',
  jam: '<rect x="9" y="14" width="5" height="3.4" rx="1"/><rect x="15" y="14" width="5" height="3.4" rx="1"/><rect x="21" y="14" width="4" height="3.4" rx="1"/><rect x="9" y="20" width="5" height="3.4" rx="1"/><rect x="15" y="20" width="5" height="3.4" rx="1"/><rect x="21" y="20" width="4" height="3.4" rx="1"/>',
  works: '<circle cx="19" cy="12.5" r="2"/><path d="M18 15l-3 6 3 2-1 4h2l1.5-5-2-2 1-3 2 2 2-1-2.5-3z"/><path d="M10 27l5-3h3l-1 3z"/>',
  lane: '<rect x="11" y="12" width="3" height="15"/><rect x="20" y="12" width="3" height="15"/><path d="M18 14l6 6m0-6l-6 6" stroke="#22262B" stroke-width="2"/>',
  weather: '<path d="M10 18c2-3 4-3 6 0s4 3 6 0 4-3 4 0"/><path d="M10 24c2-3 4-3 6 0s4 3 6 0 4-3 4 0"/>',
  flood: '<path d="M9 17c2-2 4-2 6 0s4 2 6 0 4-2 5 0M9 22c2-2 4-2 6 0s4 2 6 0 4-2 5 0M9 27c2-2 4-2 6 0s4 2 6 0 4-2 5 0" fill="none" stroke="#22262B" stroke-width="1.8"/>',
};

export function signSVG(kind, size = 30) {
  if (kind === 'closed') {
    return `<svg viewBox="0 0 34 34" width="${size}" height="${size}" aria-hidden="true">
      <circle cx="17" cy="17" r="15" fill="#D8402A" stroke="#fff" stroke-width="2"/>
      <rect x="8" y="14.5" width="18" height="5" rx="1" fill="#fff"/></svg>`;
  }
  const g = GLYPH[kind] || GLYPH.warn;
  const stroke = (kind === 'accident' || kind === 'weather') ? ' stroke="#22262B" stroke-width="1.6" stroke-linecap="round"' : '';
  return `<svg viewBox="0 0 34 34" width="${size}" height="${size}" aria-hidden="true">
    <path d="M17 2.5L32 30H2z" fill="#fff" stroke="#D8402A" stroke-width="3.2" stroke-linejoin="round"/>
    <g fill="#22262B"${stroke} transform="translate(0 1.5) scale(.94) translate(1 1)">${g}</g></svg>`;
}

// Stat tile (iOS widget style): small caption with a coloured dot, big number, short label.
export function milestone({ cap, value, label, tone = 'yellow' }) {
  return `<div class="tile tile--${tone}">
    <span class="tile__cap">${cap}</span>
    <span class="tile__value">${value}</span>
    <span class="tile__label">${label}</span></div>`;
}
