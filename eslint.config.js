import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "dist/",
    "data/",
    "infra/",
    "tests/fixtures/",
    ".claude/",
    ".superpowers/",
    ".remember/",
    "node_modules/",
  ]),
  tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    ignores: ["src/live/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          globals: [{ name: "fetch", message: "Network calls only in src/live/**" }],
          // also catches globalThis.fetch
          checkGlobalObject: true,
        },
      ],
    },
  },
);
