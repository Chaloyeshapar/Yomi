// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*'] },
  {
    // These rules assume the React Compiler, which this app does not enable.
    // expo-video is also designed to be driven by assigning to the player object.
    rules: {
      'react-hooks/immutability': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      // The player effects are keyed on the queue and settings on purpose.
      'react-hooks/exhaustive-deps': 'off',
    },
  },
]);
