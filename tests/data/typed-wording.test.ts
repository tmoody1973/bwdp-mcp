/** Guard: the site's wording comes from the data, never from a string typed under src/ (MOO-1018). */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ds } from "../helpers/ds.js";

/** Source text with string literals split by `+` joined back up. */
const source = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => readFileSync(join("src", name), "utf8").replace(/["'`]\s*\+\s*["'`]/g, ""))
  .join("\n");

const { measures, ...sentences } = ds.bwdp.pageNotes;

test.each([...Object.values(measures), ...Object.values(sentences), "also another race"])(
  "is not typed under src: %s",
  (wording) => expect(source).not.toContain(wording),
);
