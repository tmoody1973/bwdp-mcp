const MARKER = /const D\s*=\s*\{/;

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

/** Parses the `const D={...}` blob out of the site page. The page is untrusted: JSON.parse only. */
export function extractD(html: string): unknown {
  try {
    return parseD(html);
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`The site's page changed shape, so nothing was updated. Detail: ${detail}`, { cause });
  }
}

function parseD(html: string): unknown {
  const match = MARKER.exec(html);
  if (!match) throw new Error("const D not found");
  const start = match.index + match[0].length - 1;
  const end = objectEnd(html, start);
  if (end === -1) throw new Error("const D is not balanced");
  return JSON.parse(html.slice(start, end));
}
