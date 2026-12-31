/** Each panel is one self-contained HTML file in dist/views: the host loads it with no network. */
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const VIEW = "county-compare";

/** Vite names the page index.html; the server reads it by the panel's own name. */
const named: Plugin = {
  name: "bwdp-view-name",
  enforce: "post",
  generateBundle(_options, bundle) {
    bundle["index.html"]!.fileName = `${VIEW}.html`;
  },
};

// ponytail: one panel, one build. A second panel needs a loop over names (singlefile takes one page per build).
export default defineConfig({
  root: here(`src/views/${VIEW}`),
  // The first versions with light-dark(): older targets rewrite it into something the host's theme cannot switch.
  build: {
    outDir: here("dist/views"), emptyOutDir: false,
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
  },
  plugins: [viteSingleFile(), named],
});
