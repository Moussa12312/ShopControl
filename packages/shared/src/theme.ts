import { z } from 'zod';

export const DEFAULT_THEME_COLOR = '#0b6654';

export interface ThemeColorPreset {
  id: string;
  label: string;
  hex: string;
  accentHex: string;
}

export const THEME_COLOR_PRESETS: readonly ThemeColorPreset[] = [
  { id: 'emerald', label: 'Émeraude (Défaut)', hex: '#0b6654', accentHex: '#a3e635' },
  { id: 'royal_blue', label: 'Bleu Royal', hex: '#1d4ed8', accentHex: '#38bdf8' },
  { id: 'indigo', label: 'Indigo & Violet', hex: '#6d28d9', accentHex: '#c084fc' },
  { id: 'ruby', label: 'Bordeaux & Rubis', hex: '#be123c', accentHex: '#fda4af' },
  { id: 'amber', label: 'Ambre & Cuivre', hex: '#b45309', accentHex: '#fcd34d' },
  { id: 'teal_ocean', label: 'Océan & Cyan', hex: '#0e7490', accentHex: '#67e8f9' },
  { id: 'slate_dark', label: 'Anthracite & Or', hex: '#334155', accentHex: '#facc15' },
  { id: 'magenta', label: 'Rose & Prune', hex: '#be185d', accentHex: '#f9a8d4' },
] as const;

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const themeColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, 'Couleur hexadécimale invalide (format attendu : #RRGGBB).')
  .transform((v) => v.toLowerCase())
  .nullable()
  .optional();

export function normalizeThemeColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!HEX_COLOR_REGEX.test(clean)) return null;
  if (clean === DEFAULT_THEME_COLOR) return null;
  return clean;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l * 100];
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  return [h * 60, s * 100, l * 100];
}

function hslToRgbTuple(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hue < 60) {
    rp = c;
    gp = x;
  } else if (hue < 120) {
    rp = x;
    gp = c;
  } else if (hue < 180) {
    gp = c;
    bp = x;
  } else if (hue < 240) {
    gp = x;
    bp = c;
  } else if (hue < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  const r = Math.round((rp + m) * 255);
  const g = Math.round((gp + m) * 255);
  const b = Math.round((bp + m) * 255);
  return `${r} ${g} ${b}`;
}

/**
 * Palette RGB par défaut d'origine exacte ShopControl (Émeraude & Obsidian Forest).
 */
export const DEFAULT_THEME_CSS_VARS: Record<string, string> = {
  '--sc-brand-50': '238 250 246',
  '--sc-brand-100': '212 243 232',
  '--sc-brand-200': '169 230 210',
  '--sc-brand-300': '109 212 183',
  '--sc-brand-400': '53 186 153',
  '--sc-brand-500': '20 158 127',
  '--sc-brand-600': '13 126 103',
  '--sc-brand-700': '11 102 84',
  '--sc-brand-800': '10 81 68',
  '--sc-brand-900': '9 34 32',
  '--sc-forest-950': '5 20 19',
  '--sc-forest-900': '9 31 30',
  '--sc-forest-850': '13 41 39',
  '--sc-forest-800': '18 51 48',
  '--sc-forest-700': '26 66 62',
  '--sc-forest-600': '36 86 81',
  '--sc-emerald-50': '236 253 245',
  '--sc-emerald-100': '209 250 229',
  '--sc-emerald-200': '167 243 208',
  '--sc-emerald-300': '110 231 183',
  '--sc-emerald-400': '52 211 153',
  '--sc-emerald-500': '16 185 129',
  '--sc-emerald-600': '5 150 105',
  '--sc-emerald-700': '4 120 87',
  '--sc-emerald-800': '6 95 70',
  '--sc-emerald-900': '6 78 59',
  '--sc-emerald-950': '2 44 34',
  '--sc-limeglow-300': '190 242 100',
  '--sc-limeglow-400': '163 230 53',
  '--sc-limeglow-500': '132 204 22',
  '--sc-porcelain-50': '247 251 249',
  '--sc-porcelain-100': '235 242 239',
  '--sc-porcelain-200': '220 231 227',
};

/**
 * Calcule dynamiquement toutes les variables CSS RGB harmonieuses à partir
 * d'une couleur choisie (#RRGGBB). Retourne exactement la palette verte d'origine si
 * la couleur est vide ou égale au défaut.
 */
export function buildThemeCssVars(rawColor?: string | null): Record<string, string> {
  const normalized = normalizeThemeColor(rawColor);
  if (!normalized) {
    return { ...DEFAULT_THEME_CSS_VARS };
  }

  const [r, g, b] = hexToRgb(normalized);
  const [h, s] = rgbToHsl(r, g, b);
  const isNeutral = s < 14;
  const baseSat = isNeutral ? s : Math.max(46, Math.min(82, s));
  const deepSat = isNeutral ? Math.min(24, s + 4) : Math.max(38, Math.min(64, s * 0.85));

  const presetMatch = THEME_COLOR_PRESETS.find((p) => p.hex.toLowerCase() === normalized);
  const accentRgb = presetMatch
    ? hexToRgb(presetMatch.accentHex)
    : null;
  const [accentH, accentS] = accentRgb
    ? rgbToHsl(accentRgb[0], accentRgb[1], accentRgb[2])
    : isNeutral
      ? [45, 93]
      : [h, Math.min(92, Math.max(68, baseSat + 14))];

  return {
    '--sc-brand-50': hslToRgbTuple(h, Math.min(baseSat, 85), 96),
    '--sc-brand-100': hslToRgbTuple(h, Math.min(baseSat, 80), 91),
    '--sc-brand-200': hslToRgbTuple(h, Math.min(baseSat, 78), 81),
    '--sc-brand-300': hslToRgbTuple(h, Math.min(baseSat, 76), 67),
    '--sc-brand-400': hslToRgbTuple(h, baseSat, 54),
    '--sc-brand-500': hslToRgbTuple(h, baseSat, 44),
    '--sc-brand-600': hslToRgbTuple(h, baseSat, 36),
    '--sc-brand-700': `${r} ${g} ${b}`,
    '--sc-brand-800': hslToRgbTuple(h, Math.max(baseSat * 0.9, 25), 24),
    '--sc-brand-900': hslToRgbTuple(h, deepSat, 12),

    '--sc-forest-950': hslToRgbTuple(h, deepSat, 6),
    '--sc-forest-900': hslToRgbTuple(h, deepSat, 10),
    '--sc-forest-850': hslToRgbTuple(h, deepSat, 13),
    '--sc-forest-800': hslToRgbTuple(h, deepSat, 16),
    '--sc-forest-700': hslToRgbTuple(h, deepSat, 21),
    '--sc-forest-600': hslToRgbTuple(h, deepSat, 27),

    // Synchronise aussi toutes les surfaces `emerald-*` ("partout où on a du vert")
    '--sc-emerald-50': hslToRgbTuple(h, Math.min(baseSat, 85), 96),
    '--sc-emerald-100': hslToRgbTuple(h, Math.min(baseSat, 80), 91),
    '--sc-emerald-200': hslToRgbTuple(h, Math.min(baseSat, 76), 82),
    '--sc-emerald-300': hslToRgbTuple(h, Math.min(baseSat, 74), 70),
    '--sc-emerald-400': hslToRgbTuple(h, baseSat, 56),
    '--sc-emerald-500': hslToRgbTuple(h, baseSat, 46),
    '--sc-emerald-600': hslToRgbTuple(h, baseSat, 38),
    '--sc-emerald-700': `${r} ${g} ${b}`,
    '--sc-emerald-800': hslToRgbTuple(h, Math.max(baseSat * 0.9, 25), 25),
    '--sc-emerald-900': hslToRgbTuple(h, deepSat, 14),
    '--sc-emerald-950': hslToRgbTuple(h, deepSat, 8),

    '--sc-limeglow-300': hslToRgbTuple(accentH, accentS, 80),
    '--sc-limeglow-400': hslToRgbTuple(accentH, accentS, 68),
    '--sc-limeglow-500': hslToRgbTuple(accentH, accentS, 56),

    '--sc-porcelain-50': hslToRgbTuple(h, Math.min(28, baseSat * 0.35), 98),
    '--sc-porcelain-100': hslToRgbTuple(h, Math.min(26, baseSat * 0.32), 94),
    '--sc-porcelain-200': hslToRgbTuple(h, Math.min(26, baseSat * 0.32), 89),
  };
}
