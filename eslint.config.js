import playwright from 'eslint-plugin-playwright';
import parser from '@babel/eslint-parser';

export default [{
  files: ['tests/**/*.ts'],
  languageOptions: {
    parser,
    parserOptions: { requireConfigFile: false, babelOptions: { plugins: ['@babel/plugin-syntax-typescript'] } },
  },
  plugins: { playwright },
  rules: { 'playwright/no-wait-for-timeout': 'error' },
}];
