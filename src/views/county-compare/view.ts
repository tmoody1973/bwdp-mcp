/** The county ranking panel: one Envelope in, DOM out. It draws the rows it is given and never re-ranks them. */
import { formatValue, NOT_AVAILABLE, num } from "../../core/format.js";
import type { Envelope, EnvelopeValue } from "../../core/types.js";
import type { ViewCtx } from "../shared/app.js";
import { bar } from "../shared/Bar.js";
import { el, type Props } from "../shared/dom.js";

type Row = NonNullable<Envelope["rankings"]>[number];
type Source = EnvelopeValue["source"];

const INLINE_ROWS = 5;
const ALL_COUNTIES = 72;
const MIN_BLACK = 1000;
const FLAG_COLUMN = 5;
const LOAD_FAILED = "Could not load that. The rows shown are unchanged.";
const BASE_NOTE = "Base is the number of people the figure is measured on. "
  + "It is not the county's Black population, which decides whether a county is ranked.";
const DIFFERS = "Some figures here differ from the Census Bureau's data. See the written answer.";

/** Answers already asked to fill out, so a redraw or a failure does not ask again. */
const filled = new WeakSet<Envelope>();

type Panel = {
  env: Envelope; ctx: ViewCtx; rows: Row[]; byPlace: ReadonlyMap<string, EnvelopeValue>;
  title: string; state: EnvelopeValue | undefined;
  /** The statewide figure and the rows on screen: what the checked line and the sources speak for. */
  shown: EnvelopeValue[];
  /** True when those figures do not all come from one source and period. */
  mixed: boolean;
  status: HTMLElement;
};

const sourceName = ({ name, table, period }: Source): string =>
  [name, ...(table ? [`table ${table}`] : []), period].join(", ");

function panel(env: Envelope, ctx: ViewCtx): Panel {
  const rankings = env.rankings!;
  const rows = ctx.displayMode === "fullscreen"
    ? rankings : rankings.filter((r) => r.rank !== null).slice(0, INLINE_ROWS);
  const byPlace = new Map(env.values.map((v) => [v.placeId, v]));
  const state = byPlace.get("state");
  const shown = [...(state && state.value !== null ? [state] : []), ...rows.flatMap((r) => byPlace.get(r.placeId) ?? [])];
  return {
    env, ctx, rows, byPlace, state, shown,
    title: env.values[0]?.measureTitle ?? String(env.query.measure),
    mixed: new Set(shown.map((v) => sourceName(v.source))).size > 1,
    status: el("p", { class: "status", role: "status" }),
  };
}

const marginText = (margin: number | null, value: EnvelopeValue): string =>
  margin === null ? "margin not published" : `±${formatValue(margin, value.unit)}`;

/** A button's key lets a redraw give it the focus back. */
function button(label: string, onClick: () => void, props: Props = {}): HTMLButtonElement {
  return el("button", { type: "button", "data-key": label, ...props, on: { click: onClick } }, label);
}

const ask = (p: Panel, work: Promise<void>): void => {
  work.catch(() => { p.status.textContent = "The chat app did not accept that."; });
};

/** Calls the tool again with the same query and one thing changed. */
function recall(p: Panel, root: HTMLElement, change: Record<string, unknown>): void {
  const switches = [...root.querySelectorAll<HTMLButtonElement>(".controls button")];
  const disable = (on: boolean) => switches.forEach((b) => { b.disabled = on; });
  disable(true);
  p.status.textContent = "Loading";
  p.ctx.callTool({ ...p.env.query, limit: ALL_COUNTIES, ...change }).then(p.ctx.show).catch(() => {
    disable(false);
    p.status.textContent = LOAD_FAILED;
  });
}

function heading(p: Panel): HTMLElement[] {
  const county = p.shown.find((v) => v.placeId !== "state" && v.value !== null);
  const periods = new Set(p.shown.filter((v) => v.placeId !== "state").map((v) => v.source.period));
  const period = periods.size > 1 ? undefined : county?.source.period ?? p.state?.source.period;
  const direction = p.env.caveats.find((c) => /^(Lower|Higher) is better/.test(c));
  return [
    el("p", { class: "eyebrow", text: ["Black residents", ...(period ? [period] : [])].join(" · ") }),
    el("h2", { text: `${p.title}, by county` }),
    el("p", { class: "lead", text: [p.env.headline, ...(direction ? [direction] : [])].join(" ") }),
  ];
}

/** The statewide mark, named with its year when the county figures are from another. */
function markLabel(p: Panel): string | undefined {
  if (!p.state || p.state.value === null) return undefined;
  const other = p.shown.some((v) => v.placeId !== "state" && v.source.period !== p.state!.source.period);
  return `Wisconsin, ${p.state.display}${other ? ` (${p.state.source.period})` : ""}`;
}

function legend(p: Panel): HTMLElement {
  const key = (name: string, label: string) =>
    el("span", {}, el("i", { class: `key ${name}`, "aria-hidden": "true" }), label);
  const mark = markLabel(p);
  return el("div", { class: "legend" },
    key("fill", "County figure"),
    ...(p.rows.some((r) => r.margin !== null) ? [key("margin", "Margin of error")] : []),
    ...(mark ? [key("mark", mark)] : []));
}

const caution = (r: Row): HTMLElement[] => r.reliability === "care"
  ? [el("span", { class: "flag", title: "Use with caution", text: "caution" })] : [];

function barRows(p: Panel): HTMLElement {
  const stateValue = p.state?.value ?? null;
  // One scale for every row, from zero to the longest thing on screen.
  const max = Math.max(...p.rows.map((r) => r.value! + (r.margin ?? 0)), stateValue ?? 0);
  return el("ol", { class: "rows" }, ...p.rows.map((r) => {
    const value = p.byPlace.get(r.placeId)!;
    const margin = marginText(r.margin, value);
    const row = el("li", { class: "row" },
      el("span", { class: "rank", text: String(r.rank) }),
      el("span", { class: "name" }, r.placeName, ...caution(r),
        ...(p.mixed ? [el("span", { class: "from", text: sourceName(value.source) })] : [])));
    row.append(bar({
      label: r.placeName, value: r.value!, max, margin: r.margin, marginText: margin, display: r.display,
      ...(stateValue === null ? {} : { mark: { value: stateValue, label: `Wisconsin ${p.state!.display}` } }),
    }));
    row.append(el("span", { class: "value" }, r.display, el("span", { class: "moe", text: margin })));
    return row;
  }));
}

/** How one left-out reason reads after its count. The reasons are the tool's own words. */
function leftOut(reason: string, n: number): string {
  const [has, is] = n === 1 ? ["has", "is"] : ["have", "are"];
  if (reason === "not published for this place") return `${num(n)} ${has} no published figure for this measure.`;
  if (reason.startsWith("with ")) return `${num(n)} ${has} ${reason.slice("with ".length)}.`;
  if (reason.startsWith("marked ")) return `${num(n)} ${is} ${reason}.`;
  return `${num(n)} ${reason}.`;
}

function heldBox(p: Panel): HTMLElement {
  const counts = (p.env.tables?.[0]?.rows ?? []).map(([status, n]) => [String(status), Number(n)] as const);
  const total = counts.reduce((sum, [, n]) => sum + n, 0);
  const ranked = counts.find(([status]) => status === "Ranked")?.[1] ?? 0;
  const lead = ranked === 0
    ? "No county is ranked for this measure."
    : `${num(ranked)} of ${num(total)} counties ${ranked === 1 ? "is" : "are"} ranked.`;
  const reasons = counts.filter(([status, n]) => status !== "Ranked" && n > 0).map(([status, n]) => leftOut(status, n));
  // Asked for counties under the site's minimum: the warning comes with them.
  const small = p.ctx.displayMode === "inline" ? p.env.caveats.filter((c) => c.includes("are included because")) : [];
  return el("p", { class: "held" }, el("strong", { text: lead }), ["", ...reasons, ...small].join(" "));
}

function openButton(p: Panel, source: Source): HTMLElement[] {
  if (!p.ctx.canOpen || !source.url.startsWith("https:")) return [];
  return [button("open table", () => ask(p, p.ctx.open(source.url)), { class: "link", "data-key": source.url })];
}

function table(p: Panel): HTMLElement {
  const heads = ["Rank", "County", "Figure", "Margin", "Base", "Flag", ...(p.mixed ? ["Source"] : [])];
  const body = p.rows.map((r) => {
    const value = p.byPlace.get(r.placeId);
    const withheld = r.value === null;
    // Built twice: in its own column, and under the name where a narrow screen drops that column.
    const flag = () => (r.excludedReason === undefined ? caution(r) : withheld ? [] : [r.excludedReason]);
    const flags = flag();
    const cells: Array<Array<Node | string>> = [
      [r.rank === null ? "" : String(r.rank)],
      [r.placeName, ...(flags.length > 0 ? [el("span", { class: "narrow" }, ...flag())] : [])],
      [withheld ? NOT_AVAILABLE : r.display],
      [withheld || !value ? "" : marginText(r.margin, value)],
      [r.base === null ? "" : num(r.base)],
      flags,
      ...(p.mixed ? [value && !withheld ? [sourceName(value.source), ...openButton(p, value.source)] : []] : []),
    ];
    return el("tr", {}, ...cells.map((content, i) =>
      (i === 1 ? el("th", { scope: "row" }, ...content)
        : el("td", i === FLAG_COLUMN ? { class: "flag-column" } : {}, ...content))));
  });
  return el("div", { class: "table" }, el("table", {},
    el("thead", {}, el("tr", {}, ...heads.map((head, i) =>
      el("th", { scope: "col", text: head, ...(i === FLAG_COLUMN ? { class: "flag-column" } : {}) })))),
    el("tbody", {}, ...body)));
}

/** Which way the rows run: what was asked, else read off the ranked rows. */
function order(p: Panel): "asc" | "desc" {
  if (p.env.query.sort === "asc" || p.env.query.sort === "desc") return p.env.query.sort;
  const ranked = p.env.rankings!.filter((r) => r.rank !== null);
  return (ranked[0]?.value ?? 0) <= (ranked.at(-1)?.value ?? 0) ? "asc" : "desc";
}

function controls(p: Panel, root: HTMLElement): HTMLElement {
  const toggle = (label: string, on: boolean, change: Record<string, unknown>) =>
    button(label, () => recall(p, root, change), { "aria-pressed": String(on) });
  const sort = order(p);
  const reliable = p.env.query.onlyReliable === true;
  const minimum = p.env.query.minBlack === MIN_BLACK;
  return el("div", { class: "controls" },
    el("div", { class: "segmented", role: "group", "aria-label": "Sort order" },
      toggle("Lowest first", sort === "asc", { sort: "asc" }),
      toggle("Highest first", sort === "desc", { sort: "desc" })),
    toggle("Only reliable", reliable, { onlyReliable: !reliable }),
    toggle(`At least ${num(MIN_BLACK)} Black residents`, minimum, { minBlack: minimum ? 0 : MIN_BLACK }));
}

function actions(p: Panel): HTMLElement {
  const full = p.ctx.displayMode === "fullscreen";
  // With no county ranked and no statewide figure there is nothing to open or to ask about.
  const ranked = p.env.rankings!.some((r) => r.rank !== null);
  const known = ranked || markLabel(p) !== undefined;
  const say = (label: string, text: string) =>
    (p.ctx.canSay && known ? [button(label, () => ask(p, p.ctx.say(text)))] : []);
  return el("div", { class: "actions" },
    ...(!full && ranked && p.ctx.canFullscreen
      ? [button(`See all ${ALL_COUNTIES} counties`, () => ask(p, p.ctx.requestFullscreen()), { class: "primary" })] : []),
    ...say("What would it take?",
      `What would it take to close the gap on "${p.title}" for Black residents of Wisconsin?`),
    ...(full ? say("Find help for this need", `Find help for Black Wisconsin residents related to "${p.title}".`) : []));
}

/** Green only when every checked figure on screen matched; nothing when none was checked. */
function checkedLine(p: Panel): HTMLElement[] {
  const checks = p.shown.flatMap((v) => v.check ?? []);
  if (checks.length === 0) return [];
  if (checks.some((c) => c.outcome !== "match")) return [el("p", { class: "differs", text: DIFFERS })];
  const day = checks.map((c) => c.checkedAt.slice(0, 10)).sort()[0];
  return [el("p", { class: "ok", text: `✓ Checked against the Census Bureau's own data on ${day}` })];
}

function sourceLine(p: Panel): HTMLElement[] {
  const [first] = p.shown;
  if (!first) return [];
  if (!p.mixed) {
    const { name, table: id, url } = first.source;
    const label = `Source: ${[name, ...(id ? [`table ${id}`] : [])].join(", ")} `;
    return [el("p", {}, label, ...openButton(p, { ...first.source, url }))];
  }
  if (!p.state || p.state.value === null) return [el("p", { text: "Each row names its own source." })];
  return [el("p", {}, `Each row names its own source. Statewide figure: ${sourceName(p.state.source)} `,
    ...openButton(p, p.state.source))];
}

const footer = (p: Panel): HTMLElement =>
  el("footer", { class: "foot" }, ...checkedLine(p), ...sourceLine(p), el("p", { text: p.env.unofficial }));

/** The count line is for the written answer; the rest explain the table. */
const notes = (p: Panel): HTMLElement =>
  el("ul", { class: "notes" }, ...p.env.caveats.slice(1).map((text) => el("li", { text })));

function body(p: Panel, root: HTMLElement): HTMLElement[] {
  if (p.ctx.displayMode === "fullscreen") {
    return [...(p.ctx.canCall ? [controls(p, root)] : []), p.status, table(p),
      el("p", { class: "base-note", text: BASE_NOTE }), heldBox(p), notes(p), actions(p)];
  }
  const drawn = p.rows.length > 0 ? [legend(p), barRows(p)] : [];
  return [...drawn, heldBox(p), actions(p), p.status];
}

export function render(root: HTMLElement, env: Envelope, ctx: ViewCtx): void {
  // An unknown measure and the like: the tool's own words, and nothing to chart.
  if (!env.rankings) return void root.replaceChildren(el("p", { class: "notice", text: env.headline }));
  const p = panel(env, ctx);
  const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
  root.replaceChildren(el("div", { class: "card" }, ...heading(p), ...body(p, root), footer(p)));
  if (focused) [...root.querySelectorAll("button")].find((b) => b.dataset.key === focused)?.focus();

  const short = env.rankings.length < (env.tables?.[0]?.rows ?? []).reduce((sum, [, n]) => sum + Number(n), 0);
  if (ctx.displayMode === "fullscreen" && ctx.canCall && short && !filled.has(env)) {
    filled.add(env);
    recall(p, root, {});
  }
}

export function skeleton(root: HTMLElement): void {
  const block = (name: string) => el("div", { class: `ghost ${name}` });
  root.replaceChildren(el("div", { class: "card", "aria-busy": "true", role: "status", "aria-label": "Loading" },
    block("eyebrow"), block("title"), block("lead"),
    ...Array.from({ length: INLINE_ROWS }, () => block("line")), block("box")));
}
