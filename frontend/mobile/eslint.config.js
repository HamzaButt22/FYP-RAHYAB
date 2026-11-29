// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Apna Mela's screens and animation hooks are ported from the standalone game (G2), where they were written
    // and tested without the React Compiler lint rules. They keep mutable values in refs during render and set
    // state from effects on purpose (animation timers, the app controller). Rewriting them would change
    // behaviour that was verified in the original project, so these four rules are off for this folder only.
    // The apostrophes are in the game's own story text.
    files: ['src/game/mela/**'],
    rules: {
      'react-hooks/refs': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react/no-unescaped-entities': 'off',
    },
  },
]);
