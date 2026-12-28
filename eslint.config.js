import js from '@eslint/js';
import globals from 'globals';
import noUnsanitized from 'eslint-plugin-no-unsanitized';

const { browser, bunBuiltin, node, webextensions } = globals;

export default [
  { ignores: ['dist/', 'release/', 'tv/**/build/'] },
  js.configs.recommended,
  noUnsanitized.configs.recommended, // text from a page must never become HTML
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  { files: ['src/*.js', 'icon/*.js'], languageOptions: { sourceType: 'commonjs', globals: node } },
  { files: ['src/preload.js', 'src/pane-preload.js'], languageOptions: { globals: browser } },
  { files: ['src/ui/*.js'], languageOptions: { sourceType: 'script', globals: { ...browser, browser: 'readonly' } } },
  { files: ['extension/*.js'], languageOptions: { globals: { ...browser, ...webextensions } } },
  { files: ['tv/app/src/main/assets/remote/*.js'], languageOptions: { globals: browser } },
  { files: ['scripts/*.js', 'test/*.js'], languageOptions: { globals: { ...node, ...bunBuiltin } } },
  { files: ['test/*.js'], rules: { 'no-script-url': 'off' } }, // the tests check that these are refused
];
