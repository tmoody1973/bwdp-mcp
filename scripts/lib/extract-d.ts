const MARKERS = { D: /const D\s*=\s*\{/, NEW: /const NEW\s*=\s*\{/ } as const;
type Name = keyof typeof MARKERS;

/** Index just past the brace closing the one at `start`, or -1. Braces inside strings are skipped. */
function objectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** Parses a `const NAME={...}` blob out of the site page. The page is untrusted: JSON.parse only. */
function extract(html: string, name: Name): unknown {
  try {
    return parseBlob(html, name);
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`The site's page changed shape, so nothing was updated. Detail: ${detail}`, { cause });
  }
}

/** The site's main data. */
export const extractD = (html: string): unknown => extract(html, "D");
/** The home page's newest figures, which the site keeps apart from `const D`. */
export const extractNewest = (html: string): unknown => extract(html, "NEW");

function parseBlob(html: string, name: Name): unknown {
  const match = MARKERS[name].exec(html);
  if (!match) throw new Error(`const ${name} not found`);
  const start = match.index + match[0].length - 1;
  const end = objectEnd(html, start);
  if (end === -1) throw new Error(`const ${name} is not balanced`);
  return JSON.parse(html.slice(start, end));
}
