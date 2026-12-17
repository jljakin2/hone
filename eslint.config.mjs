import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import outtrue from "outtrue";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Outtrue's recommended rules. docs/checks.md gives the reason for each rule turned off.
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { outtrue },
    rules: {
      ...outtrue.configs.recommended.rules,
      "outtrue/index-in-sync": "off",
    },
    settings: { outtrue: { primitives: "src/components/ui" } },
  },
  {
    files: ["src/components/ui/**"],
    rules: {
      "outtrue/layout-only-classname": "off",
      "outtrue/no-important": "off",
      "outtrue/no-reach-in-selectors": "off",
      "outtrue/no-raw-values": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test output, and the owner's agent files, which hold vendored code.
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    ".claude/**",
    // The desktop shell's compiled output and packaged app.
    "desktop/dist/**",
    "desktop/release/**",
    "desktop/playwright-report/**",
    "desktop/test-results/**",
  ]),
]);

export default eslintConfig;
