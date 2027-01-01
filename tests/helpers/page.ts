import { readFileSync } from "node:fs";

/** The page's own lines that carry wording outside `const D`, written by `pnpm extract`. */
export const NOTES_HTML = readFileSync(new URL("../fixtures/site-notes.html", import.meta.url), "utf8");

/** The home page's newest figures, written by `pnpm extract`. The page also lists their sources, which are left out. */
export const NEWEST: Record<string, unknown> = {
  ...JSON.parse(readFileSync(new URL("../fixtures/site-newest.json", import.meta.url), "utf8")), sources: [],
};

/** A page shaped like the site's, holding `d` as its data. */
export const pageWith = (d: unknown, newest: unknown = NEWEST): string =>
  `<script>const NEW=${JSON.stringify(newest)};\nconst D=${JSON.stringify(d)};</script>\n${NOTES_HTML}`;
