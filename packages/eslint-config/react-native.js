const baseConfig = require('./base');

module.exports = [
  ...baseConfig,
  {
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
];

