import { readFileSync } from "node:fs";

/** The page's own lines that carry wording outside `const D`, written by `pnpm extract`. */
export const NOTES_HTML = readFileSync(new URL("../fixtures/site-notes.html", import.meta.url), "utf8");

/** A page shaped like the site's, holding `d` as its data. */
export const pageWith = (d: unknown): string => `<script>const D=${JSON.stringify(d)};</script>\n${NOTES_HTML}`;
