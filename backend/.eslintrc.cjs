module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  parserOptions: { ecmaVersion: 2022, sourceType: "module" },
  plugins: ["@typescript-eslint"],
  env: { node: true, es2022: true },
  extends: ["eslint:recommended"],
  ignorePatterns: ["dist/", "node_modules/", "coverage/"],
  rules: {
    "no-undef": "off",
    "no-unused-vars": "off",
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
    "no-empty": ["error", { allowEmptyCatch: true }],
    "no-control-regex": "off"
  }
};
