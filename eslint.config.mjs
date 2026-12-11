import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const tsFiles = ["**/*.{ts,tsx}"];

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "public/**", "coverage/**"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
  ...tseslint.configs.recommended.map((config) => ({ ...config, files: tsFiles })),
  // Full React Compiler ruleset (rules-of-hooks, exhaustive-deps, refs, purity,
  // set-state-in-effect, preserve-manual-memoization) — kept at zero findings.
  reactHooks.configs.flat["recommended-latest"],
  {
    files: tsFiles,
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "warn",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["server.ts", "src/server/**/*.ts", "scripts/**/*.ts", "tests/**/*.ts", "**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
);
