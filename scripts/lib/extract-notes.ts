/** Reads the wording the site's page prints outside `const D`. The page is untrusted: text matching only. */
import { PageNotes } from "../../src/data/schema.js";

interface Found {
  /** The page's own text around the value, kept as the test fixture. */
  slice: string;
  value: string;
}

/** Each pattern captures the wording; none lets markup, escapes or `${...}` into it. */
const SENTENCES = {
  residentsIncludingOtherRaces: ["the residents sentence",
    /const PP=D\.people,PN=`\$\{esc\(PP\.period\)\}\. (Black residents, [^.`$<\\]+\.)/],
  countingOtherRaces: ["the larger statewide count phrase",
    /Black residents, (counting [^(`<$\\]+?) \(\$\{link\(D\.more\.anyLink/],
  whoIsCounted: ["Who is counted", /<strong>Who is counted\.<\/strong> ([^<$\\]+)<\/p>/],
  reliability: ["Reliability", /<strong>Reliability\.<\/strong> ([^<$\\]+)<\/p>/],
} as const;

function problem(what: string): Error {
  return new Error(`The site's page changed shape, so nothing was updated. Detail: ${what}`);
}

function find(html: string, name: string, pattern: RegExp): Found {
  const match = pattern.exec(html);
  if (!match) throw problem(`${name} not found`);
  return { slice: match[0], value: match[1]! };
}

/** The per-measure footnotes. The whole object must be read, so none is skipped quietly. */
function footnotes(html: string): { slice: string; value: Record<string, string> } {
  const { slice, value: body } = find(html, "const NOTE", /const NOTE=\{([^{}\n]*)\};/);
  const entries = [...body.matchAll(/(\w+):'([^'\\]*)'/g)];
  if (entries.map((e) => e[0]).join(",") !== body) throw problem("const NOTE holds something other than plain strings");
  return { slice, value: Object.fromEntries(entries.map((e) => [e[1]!, e[2]!])) };
}

/** `slices` holds only the lines the notes came from, and gives the same notes when read again. */
export function extractNotes(html: string): { notes: PageNotes; slices: string } {
  const measures = footnotes(html);
  const sentences = Object.entries(SENTENCES).map(([key, [name, pattern]]) => [key, find(html, name, pattern)] as const);
  const parsed = PageNotes.safeParse({
    measures: measures.value,
    ...Object.fromEntries(sentences.map(([key, found]) => [key, found.value])),
  });
  if (!parsed.success) {
    throw problem(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const slices = [measures.slice, ...sentences.map(([, found]) => found.slice)].join("\n") + "\n";
  return { notes: parsed.data, slices };
}
