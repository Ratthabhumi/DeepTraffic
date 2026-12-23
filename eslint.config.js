import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  { files: ["web/js/**"], languageOptions: { globals: globals.browser } },
  { files: ["tests/web/**", "*.config.js"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
