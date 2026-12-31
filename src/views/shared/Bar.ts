/** One horizontal bar with its margin of error and an optional reference mark, described in words. */
const SVG = "http://www.w3.org/2000/svg";

export type BarOpts = {
  label: string; value: number; max: number;
  /** The margin in the value's units, or null when none is published. */
  margin: number | null;
  /** The margin as the reader sees it, for the text alternative. */
  marginText: string;
  mark?: { value: number; label: string };
  display: string;
};

function shape(tag: "rect" | "line", attributes: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

export function bar({ label, value, max, margin, marginText, mark, display }: BarOpts): SVGElement {
  // Clipped to the track, so a wide margin cannot spill out of a narrow panel.
  const at = (n: number): string => `${max > 0 ? Math.min(100, Math.max(0, (n / max) * 100)) : 100}%`;
  const said = margin === null ? marginText : `margin of error ${marginText}`;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "bar");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${label}: ${display}, ${said}${mark ? `. ${mark.label}` : ""}`);
  svg.append(
    shape("rect", { class: "track", x: 0, y: 3, width: "100%", height: 18, rx: 3 }),
    shape("rect", { class: "fill", x: 0, y: 3, width: at(value), height: 18, rx: 3 }),
  );
  if (margin !== null) {
    const ends = { x1: at(value - margin), x2: at(value + margin), y1: 12, y2: 12 };
    svg.append(shape("line", { class: "casing", ...ends }), shape("line", { class: "margin", ...ends }));
  }
  if (mark) {
    const ends = { x1: at(mark.value), x2: at(mark.value), y1: 0, y2: 24 };
    svg.append(shape("line", { class: "mark-casing", ...ends }), shape("line", { class: "mark", ...ends }));
  }
  return svg;
}
