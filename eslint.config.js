import tseslint from "typescript-eslint";
import openDwarf from "./lint/plugin.ts";

export default [
  {
    ignores: [
      "**/node_modules/",
      ".fallow/",
      ".vercel/",
      "_fresh/",
      "art/",
      "exports/",
      "media/",
    ],
  },
  {
    files: ["**/*.{js,ts}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin, "open-dwarf": openDwarf },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrors: "none",
          varsIgnorePattern: "^_",
        },
      ],
      "no-debugger": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-unsafe-finally": "error",
      "no-var": "error",
      "open-dwarf/jsdoc-no-any": "error",
      "prefer-const": "error",
    },
  },
];
