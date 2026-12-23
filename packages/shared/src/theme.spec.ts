import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThemeCssVars,
  DEFAULT_THEME_COLOR,
  DEFAULT_THEME_CSS_VARS,
  normalizeThemeColor,
  THEME_COLOR_PRESETS,
} from './index';

test('normalise la couleur thème et conserve la palette émeraude exacte par défaut', () => {
  assert.equal(normalizeThemeColor(null), null);
  assert.equal(normalizeThemeColor(DEFAULT_THEME_COLOR), null);
  assert.equal(normalizeThemeColor('#1D4ED8'), '#1d4ed8');
  assert.equal(normalizeThemeColor('not-a-color'), null);

  assert.deepEqual(buildThemeCssVars(null), DEFAULT_THEME_CSS_VARS);
  assert.deepEqual(buildThemeCssVars(DEFAULT_THEME_COLOR), DEFAULT_THEME_CSS_VARS);
});

test('génère des variables CSS RGB valides pour chaque preset et couleur personnalisée', () => {
  for (const preset of THEME_COLOR_PRESETS) {
    const vars = buildThemeCssVars(preset.hex);
    for (const [k, v] of Object.entries(vars)) {
      assert.match(v, /^\d{1,3} \d{1,3} \d{1,3}$/, `Variable ${k} invalide: ${v}`);
    }
  }

  const customVars = buildThemeCssVars('#7c3aed');
  assert.notDeepEqual(customVars, DEFAULT_THEME_CSS_VARS);
  assert.equal(customVars['--sc-brand-700'], '124 58 237');
  assert.equal(customVars['--sc-emerald-700'], '124 58 237');
});
