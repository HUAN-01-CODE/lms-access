const PALETTE_STORAGE_KEY = 'access_plus_palette_v1';

export const PALETTE_PRESETS = {
  ink: {
    id: 'ink',
    label: 'Ink Navy',
    desc: 'Cool slate desk and deep navy rail',
    navy: '#1B2A4A',
    navy2: '#2A3D63',
    navyInk: '#AFC0DE',
    ground: '#E6EAF0',
    ground2: '#D9DFE8',
  },
  pine: {
    id: 'pine',
    label: 'Pine Archive',
    desc: 'Botanical forest rail and sage desk',
    navy: '#19382E',
    navy2: '#264F42',
    navyInk: '#B2D4C8',
    ground: '#E4ECE8',
    ground2: '#D5E1DB',
  },
  walnut: {
    id: 'walnut',
    label: 'Warm Library',
    desc: 'Espresso binding and warm linen desk',
    navy: '#3A261D',
    navy2: '#52382C',
    navyInk: '#D9C3B6',
    ground: '#ECE6DF',
    ground2: '#DFD6CC',
  },
  harbor: {
    id: 'harbor',
    label: 'Harbor Slate',
    desc: 'Deep maritime teal and mist desk',
    navy: '#163847',
    navy2: '#234F63',
    navyInk: '#B0D0DE',
    ground: '#E3ECF0',
    ground2: '#D4E0E6',
  },
};

function parseHex(hex) {
  const match = String(hex || '').trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!match) return null;
  const raw = match[1];
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

function toHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function relativeLuminance([r, g, b]) {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function mixRgb(rgbA, rgbB, weightB) {
  const wA = 1 - weightB;
  return [
    rgbA[0] * wA + rgbB[0] * weightB,
    rgbA[1] * wA + rgbB[1] * weightB,
    rgbA[2] * wA + rgbB[2] * weightB,
  ];
}

/**
 * Derives an accessible dark-ink palette from any 6-digit hex, darkening light picks so white text stays >= 4.5:1.
 */
export function deriveCustomPalette(hex) {
  let rgb = parseHex(hex);
  if (!rgb) return PALETTE_PRESETS.ink;

  // Enforce luminance <= 0.17 so white foreground (#FFFFFF) keeps >= 4.5:1 WCAG AA contrast
  let guard = 0;
  while (relativeLuminance(rgb) > 0.17 && guard < 40) {
    rgb = rgb.map((c) => c * 0.9);
    guard += 1;
  }

  const white = [255, 255, 255];
  const baseGround = [234, 236, 239];
  const baseTrack = [223, 227, 232];

  return {
    id: 'custom',
    label: 'Custom Ink',
    desc: 'Derived accessible surface tokens',
    navy: toHex(rgb),
    navy2: toHex(mixRgb(rgb, white, 0.14)),
    navyInk: toHex(mixRgb(rgb, white, 0.72)),
    ground: toHex(mixRgb(baseGround, rgb, 0.1)),
    ground2: toHex(mixRgb(baseTrack, rgb, 0.16)),
  };
}

export function resolvePaletteTokens(prefs) {
  if (prefs?.presetId === 'custom' && prefs?.customHex) {
    return deriveCustomPalette(prefs.customHex);
  }
  return PALETTE_PRESETS[prefs?.presetId] || PALETTE_PRESETS.ink;
}

export function loadPalettePrefs() {
  try {
    if (typeof localStorage === 'undefined') {
      return { presetId: 'ink', customHex: '#1B2A4A' };
    }
    const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (!raw) return { presetId: 'ink', customHex: '#1B2A4A' };
    const parsed = JSON.parse(raw);
    return {
      presetId: parsed?.presetId === 'custom' || PALETTE_PRESETS[parsed?.presetId] ? parsed.presetId : 'ink',
      customHex: parseHex(parsed?.customHex) ? parsed.customHex : '#1B2A4A',
    };
  } catch {
    return { presetId: 'ink', customHex: '#1B2A4A' };
  }
}

export function savePalettePrefs(prefs) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage errors
  }
}

export function applyPaletteToDocument(prefs) {
  if (typeof document === 'undefined') return;
  const tokens = resolvePaletteTokens(prefs);
  const root = document.documentElement.style;
  root.setProperty('--navy', tokens.navy);
  root.setProperty('--navy-2', tokens.navy2);
  root.setProperty('--navy-ink', tokens.navyInk);
  root.setProperty('--ground', tokens.ground);
  root.setProperty('--ground-2', tokens.ground2);
}
