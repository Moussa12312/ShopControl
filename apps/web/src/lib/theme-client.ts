'use client';

import {
  buildThemeCssVars,
  DEFAULT_THEME_COLOR,
  normalizeThemeColor,
} from '@shopcontrol/shared';

function rgbTripletToHex(triplet: string): string {
  const parts = triplet.split(/\s+/).map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return '#0C2221';
  }
  return `#${parts.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Applique instantanément toutes les variables CSS RGB de la palette choisie
 * sur `document.documentElement` sans affecter la mise en page des fiches.
 */
export function applyThemeColorToDocument(rawColor?: string | null): string {
  const normalized = normalizeThemeColor(rawColor);
  const vars = buildThemeCssVars(normalized);

  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement.style;
    for (const [key, value] of Object.entries(vars)) {
      rootStyle.setProperty(key, value);
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && vars['--sc-forest-950']) {
      metaTheme.setAttribute('content', rgbTripletToHex(vars['--sc-forest-950']));
    }
  }

  return normalized ?? DEFAULT_THEME_COLOR;
}
