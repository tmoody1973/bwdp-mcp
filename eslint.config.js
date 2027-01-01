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
  {
    // A panel draws source text and must never reach the network or write markup.
    files: ["src/views/**/*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          globals: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"]
            .map((name) => ({ name, message: "Network calls only in src/live/**" })),
          checkGlobalObject: true,
        },
      ],
      "no-restricted-properties": [
        "error",
        { property: "innerHTML" }, { property: "outerHTML" }, { property: "insertAdjacentHTML" },
        { property: "sendBeacon" }, { object: "document", property: "write" },
      ],
    },
  },
);
