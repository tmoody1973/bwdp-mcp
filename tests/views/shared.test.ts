// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Envelope } from "../../src/core/types.js";
import { createView, RESULT_TIMEOUT_MS, type HostApp, type ViewCtx } from "../../src/views/shared/app.js";
import { bar } from "../../src/views/shared/Bar.js";
import { el } from "../../src/views/shared/dom.js";

test("markup in data is text, never elements", () => {
  for (const node of [el("p", {}, "<b>x</b>"), el("p", { text: "<b>x</b>" })]) {
    expect(node.children).toHaveLength(0);
    expect(node.textContent).toBe("<b>x</b>");
  }
});

test("el takes only the listed props, and listeners only as functions", () => {
  const clicked = vi.fn();
  const button = el("button", { type: "button", disabled: false, "aria-pressed": "true", on: { click: clicked } }, "go");
  button.click();
  expect(clicked).toHaveBeenCalledOnce();
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(button.hasAttribute("disabled")).toBe(false);
  for (const bad of [{ href: "https://x" }, { onclick: "x()" }, { style: "color:red" }, { innerHTML: "<b>" }]) {
    expect(() => el("a", bad as never)).toThrow(/not allowed/);
  }
  expect(() => el("a", { on: { click: "x()" } } as never)).toThrow(/function/);
});

const chart = (over: Partial<Parameters<typeof bar>[0]> = {}) => bar({
  label: "Dane County", value: 0.219, max: 0.5, margin: 0.05, marginText: "±5.0%", display: "21.9%", ...over,
});

test("a bar says its figure, margin and statewide mark in words", () => {
  const svg = chart({ mark: { value: 0.345, label: "Wisconsin 34.5%" } });
  expect(svg.getAttribute("role")).toBe("img");
  expect(svg.getAttribute("aria-label")).toBe("Dane County: 21.9%, margin of error ±5.0%. Wisconsin 34.5%");
  expect(svg.querySelectorAll(".margin")).toHaveLength(1);
  expect(svg.querySelectorAll(".mark")).toHaveLength(1);
});

test("the margin line sits on a band of page colour, so it shows where it crosses the bar", () => {
  const svg = chart();
  const [casing, line] = [svg.querySelector(".casing")!, svg.querySelector(".margin")!];
  expect(casing.nextElementSibling).toBe(line);
  for (const name of ["x1", "x2", "y1", "y2"]) expect(casing.getAttribute(name)).toBe(line.getAttribute(name));
  expect(chart({ margin: null }).querySelector(".casing")).toBeNull();
});

test("the statewide mark sits on the same kind of band", () => {
  const svg = chart({ mark: { value: 0.345, label: "Wisconsin 34.5%" } });
  const [casing, mark] = [svg.querySelector(".mark-casing")!, svg.querySelector(".mark")!];
  expect(casing.nextElementSibling).toBe(mark);
  for (const name of ["x1", "x2", "y1", "y2"]) expect(casing.getAttribute(name)).toBe(mark.getAttribute(name));
  expect(chart().querySelector(".mark-casing")).toBeNull();
});

test("a null margin draws no margin line, and no mark without a statewide figure", () => {
  const svg = chart({ margin: null, marginText: "margin not published" });
  expect(svg.querySelectorAll(".margin, .mark")).toHaveLength(0);
  expect(svg.getAttribute("aria-label")).toBe("Dane County: 21.9%, margin not published");
});

test("a margin wider than the scale is clipped to the track", () => {
  const line = chart({ value: 0.4, margin: 0.9 }).querySelector(".margin")!;
  expect([line.getAttribute("x1"), line.getAttribute("x2")]).toEqual(["0%", "100%"]);
  expect(chart({ value: 2, max: 0 }).querySelector(".fill")!.getAttribute("width")).toBe("100%");
});

const css = (path: string) => readFileSync(`src/views/${path}`, "utf8");

test("the only hex colours are the accent's, and every host token has a fallback", () => {
  for (const file of ["shared/tokens.css", "county-compare/style.css"]) {
    const outside = css(file).split("\n").filter((line) => !line.trim().startsWith("--bwdp-accent:"));
    expect(outside.join("\n"), file).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css(file), file).not.toMatch(/var\(--(color|font|border-radius|shadow)-[a-z0-9-]+\)/);
  }
});

test("no text takes the host's tertiary colour, and text on the soft box is primary", () => {
  // Measured in the ext-apps host: tertiary is 2.5:1 on white, secondary on the soft background 4.4:1.
  const styles = css("shared/tokens.css") + css("county-compare/style.css");
  expect(styles).not.toMatch(/--text-3|--color-text-tertiary/);
  expect(css("county-compare/style.css").match(/^\.held \{[^}]*\}/m)![0]).toContain("color: var(--text);");
});

const envelope = { view: "county-compare", headline: "h", values: [], caveats: [] } as unknown as Envelope;

type Fake = HostApp & { context: object; capabilities: object };
function fakeApp(): Fake {
  const app = {
    context: {}, capabilities: {},
    connect: vi.fn(async () => {}),
    getHostContext: (): object => app.context,
    getHostCapabilities: (): object => app.capabilities,
    callServerTool: vi.fn(async () => ({ content: [], structuredContent: envelope })),
    sendMessage: vi.fn(async () => ({})),
    openLink: vi.fn(async () => ({})),
    requestDisplayMode: vi.fn(async () => ({ mode: "fullscreen" })),
  } as unknown as Fake;
  return app;
}

function start(app: Fake) {
  const seen: ViewCtx[] = [];
  const root = () => document.getElementById("app")!;
  createView("test", {
    tool: "compare_counties",
    skeleton: (node) => node.replaceChildren("skeleton"),
    render: (node, env, ctx) => { seen.push(ctx); node.replaceChildren(`drawn ${env.headline}`); },
  }, app);
  const send = (structuredContent: unknown = envelope) =>
    app.ontoolresult!({ content: [{ type: "text", text: "the written answer" }], structuredContent } as never);
  return { seen, root, send, ctx: () => seen.at(-1)! };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren(el("main", { class: "root" }));
  document.body.firstElementChild!.id = "app";
});
afterEach(() => vi.useRealTimers());

test("handlers are set before connect, and the skeleton shows until the result draws", () => {
  const app = fakeApp();
  app.connect = vi.fn(async () => {
    for (const handler of [app.ontoolinput, app.ontoolresult, app.ontoolcancelled, app.onhostcontextchanged]) {
      expect(handler).toBeTypeOf("function");
    }
  });
  const { root, send } = start(app);
  expect(app.connect).toHaveBeenCalledOnce();
  expect(root().textContent).toBe("skeleton");
  send();
  expect(root().textContent).toBe("drawn h");
  vi.advanceTimersByTime(RESULT_TIMEOUT_MS);
  expect(root().textContent).toBe("drawn h");
});

test("no result in 20 seconds, or a cancel, ends the skeleton with a plain message", () => {
  const late = start(fakeApp());
  vi.advanceTimersByTime(19_999);
  expect(late.root().textContent).toBe("skeleton");
  vi.advanceTimersByTime(1);
  expect(late.root().textContent).toMatch(/No result arrived/);
  const app = fakeApp();
  const gone = start(app);
  app.ontoolcancelled!({});
  expect(gone.root().textContent).toMatch(/cancelled/);
});

test("a result with no Envelope shows its own text, and a draw that throws shows a message", () => {
  const { root, send } = start(fakeApp());
  send(null);
  expect(root().textContent).toBe("the written answer");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = fakeApp();
  createView("test", { tool: "t", skeleton: () => {}, render: () => { throw new Error("boom"); } }, app);
  app.ontoolresult!({ content: [], structuredContent: envelope } as never);
  expect(document.getElementById("app")!.textContent).toMatch(/could not be drawn/);
});

test("the host context is read after connect and again on change", async () => {
  const app = fakeApp();
  app.context = { theme: "dark", safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
    availableDisplayModes: ["inline", "fullscreen"] };
  app.capabilities = { openLinks: {}, message: {}, serverTools: {} };
  const { root, send, ctx } = start(app);
  await vi.advanceTimersByTimeAsync(0);
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  expect(root().style.padding).toBe("1px 2px 3px 4px");
  send();
  expect(ctx()).toMatchObject({ displayMode: "inline", canFullscreen: true, canOpen: true, canSay: true, canCall: true });
  app.onhostcontextchanged!({ theme: "light" });
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  await ctx().requestFullscreen();
  expect(ctx().displayMode).toBe("fullscreen");
});

test("a host with no capabilities offers none; open takes https only; a failed call rejects", async () => {
  const app = fakeApp();
  const { send, ctx } = start(app);
  send();
  expect(ctx()).toMatchObject({ canFullscreen: false, canOpen: false, canSay: false, canCall: false });
  for (const url of ["http://data.census.gov", "javascript:alert(1)", "not a url"]) {
    await expect(ctx().open(url)).rejects.toThrow(/https/);
  }
  expect(app.openLink).not.toHaveBeenCalled();
  await ctx().open("https://data.census.gov/");
  expect(app.openLink).toHaveBeenCalledWith({ url: "https://data.census.gov/" });
  await expect(ctx().callTool({ measure: "own" })).resolves.toBe(envelope);
  expect(app.callServerTool).toHaveBeenCalledWith({ name: "compare_counties", arguments: { measure: "own" } });
  app.callServerTool = vi.fn(async () => ({ isError: true, content: [], structuredContent: envelope })) as never;
  await expect(ctx().callTool({})).rejects.toThrow();
  app.sendMessage = vi.fn(async () => ({ isError: true })) as never;
  await expect(ctx().say("hi")).rejects.toThrow();
});
