import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

const prohibitedDomainImports = [
  {
    group: [
      "react",
      "react-dom",
      "react/**",
      "react-dom/**",
      "@tauri-apps/**",
    ],
    message: "The domain package must stay independent of React and Tauri.",
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/dist-e2e/**",
      "**/node_modules/**",
      "**/coverage/**",
      "app/src-tauri/gen/**",
      "app/src-tauri/target/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,tsx,mts,cts}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "no-alert": "error",
    },
  },
  {
    files: ["packages/domain/**/*.{js,mjs,cjs,jsx,ts,tsx,mts,cts}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: prohibitedDomainImports }],
      "no-restricted-properties": [
        "error",
        {
          object: "Date",
          property: "now",
          message: "Inject a clock instead of reading wall-clock time.",
        },
        {
          object: "Math",
          property: "random",
          message: "Inject a random source instead of using ambient randomness.",
        },
        {
          object: "performance",
          property: "now",
          message: "Inject a clock instead of reading wall-clock time.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "Inject a clock instead of reading wall-clock time.",
        },
        {
          selector:
            "NewExpression[callee.object.name='globalThis'][callee.property.name='Date'][arguments.length=0]",
          message: "Inject a clock instead of reading wall-clock time.",
        },
        {
          selector:
            "CallExpression[callee.object.object.name='globalThis'][callee.object.property.name='Date'][callee.property.name='now']",
          message: "Inject a clock instead of reading wall-clock time.",
        },
        {
          selector:
            "ImportExpression[source.value=/^(react|react-dom)(\\/|$)/]",
          message: "The domain package must not dynamically import React.",
        },
        {
          selector: "ImportExpression[source.value=/^@tauri-apps\\//]",
          message: "The domain package must not dynamically import Tauri.",
        },
      ],
    },
  },
);
