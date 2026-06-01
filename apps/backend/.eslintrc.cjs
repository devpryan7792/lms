module.exports = {
  ...require('@lms/config/eslint/base.cjs'),
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    tsconfigRootDir: __dirname,
    project: ['./tsconfig.json'],
  },
}
