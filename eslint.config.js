/**
 * ESLint (flat config): regras recomendadas, sem estilo.
 * - Servidor (src/, database/, test/): Node, CommonJS
 * - Navegador (src/public/js/): scripts clássicos carregados por <script src>
 */
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      // "_" no início marca parâmetro ignorado de propósito; ignoreRestSiblings
      // permite omitir campos com rest (ex.: const { senha_hash, ...sem } = admin)
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/public/js/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser },
    },
  },
];
