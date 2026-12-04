// ESLint mit den Regeln von Obsidian (eslint-plugin-obsidianmd, recommended). Dieselben Regeln nutzt das
// automatische Review im Obsidian Community Directory; was hier grün ist, besteht dort die Code-Prüfung.
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  // Build-Ergebnisse und Node-Skripte sind kein Plugin-Code und stehen nicht in tsconfig.json.
  globalIgnores([
    "node_modules",
    "main.js",
    "styles.css",
    "dev/preview.js",
    "esbuild.config.mjs",
    "vitest.config.mjs",
    "scripts/**",
    "dist/**",
    "dev/fixture.mjs",
    "dev/simulateFetchRun.mjs",
    "dev/e2e/**",
  ]),
  ...obsidianmd.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    // Dieselben typgeprüften Regeln, die der Scanner des Community Directory meldet.
    rules: {
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-misused-promises": "error",
    },
  },
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.mjs"],
        },
      },
    },
  },
]);
