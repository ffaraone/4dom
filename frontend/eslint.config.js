// Flat config with a single job (F1): catch user-visible strings that skip the translations.
// Text in JSX and in the attributes people read must come from `t()`. Formatting is prettier's.
import i18next from "eslint-plugin-i18next";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "scripts/"] },
  // Untitled UI React components (src/components/{base,application,foundations}) are copied
  // into the project and owned by it: the same rule applies, labels come in through props.
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": { include: ["title", "placeholder", "aria-label", "alt"] },
          // translation calls (Table.tsx names `t` `tx`, since `t` is a tile there)
          callees: {
            exclude: ["i18n(ext)?", "t", "tx", "require", "addEventListener", "includes"],
          },
          // symbols, tile notation, the thinking letters (never translated) and brand names
          words: {
            exclude: ["^[\\s\\d·×→←▶●|/&()\\-–—:.,+%*]*$", "^[NSML]$", "^4dom$", "^SVG$", "^PNG.*$"],
          },
        },
      ],
    },
  },
  {
    files: ["src/**/*.test.ts"],
    rules: { "i18next/no-literal-string": "off" },
  },
);
