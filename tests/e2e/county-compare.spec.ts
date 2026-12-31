import { mkdirSync } from "node:fs";
import { expect, test, type BrowserContext, type FrameLocator, type Page } from "@playwright/test";

const SHOTS = process.env.VIEW_SHOTS ?? "tests/e2e/screenshots";
const MIN_TARGET = 44;
const MIN_CONTRAST = 4.5;
const FAILED = "Could not load that. The rows shown are unchanged.";

test.beforeAll(() => { mkdirSync(SHOTS, { recursive: true }); });

type Seen = { errors: string[]; csp: string[]; foreign: string[]; external: string[]; host: string[]; calls: object[] };

/** Watches the page and every frame in it. Nothing may leave this machine. */
async function watch(page: Page, context: BrowserContext): Promise<Seen> {
  const { origins, server } = test.info().config.metadata as { origins: string[]; server: string };
  const seen: Seen = { errors: [], csp: [], foreign: [], external: [], host: [], calls: [] };
  const local = (url: string) => !/^https?:/.test(url) || origins.includes(new URL(url).origin);
  await context.route((url) => !local(url.href), (route) => {
    seen.external.push(route.request().url());
    return route.abort();
  });
  page.on("console", (message) => {
    const text = message.text();
    if (/Content Security Policy/i.test(text)) seen.csp.push(text);
    // The sample host asks for an optional server-to-client stream; this server answers 405, as the protocol allows.
    const noStream = text.includes("405") && message.location().url === `${server}/mcp`;
    if (message.type() === "error" && !noStream) seen.errors.push(text);
    if (text.startsWith("[HOST]")) seen.host.push(text);
  });
  page.on("pageerror", (error) => seen.errors.push(String(error)));
  page.on("request", (request) => {
    if (!local(request.url())) seen.foreign.push(request.url());
    const body = request.url().startsWith(server) ? request.postData() : null;
    const sent = body ? JSON.parse(body) : undefined;
    if (sent?.method === "tools/call") seen.calls.push(sent.params.arguments);
  });
  return seen;
}

/**
 * The sample host handles messages from a panel but never says it accepts them, so the panel rightly draws
 * no button for it. These runs add that one line to the host's page as it loads.
 */
async function acceptMessages(page: Page): Promise<void> {
  // An edited page counts as coming from outside this machine, so Chrome asks before it may call localhost.
  await page.context().grantPermissions(["local-network-access"]);
  await page.route("**/index.html*", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    expect(body).toContain("openLinks:{},");
    await route.fulfill({ response, body: body.replace("openLinks:{},", "openLinks:{},message:{text:{}},") });
  });
}

type Look = { width: number; theme: "light" | "dark"; measure?: string };

async function open(page: Page, { width, theme, measure = "childpov" }: Look): Promise<FrameLocator> {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/index.html");
  await page.getByLabel("Tool", { exact: true }).selectOption("compare_counties");
  await page.getByLabel("Input").fill(JSON.stringify({ measure }));
  await page.getByRole("button", { name: "Call Tool" }).click();
  const panel = page.frameLocator("iframe").frameLocator("iframe");
  await expect(panel.locator("h2")).toBeVisible();
  await settled(page, panel);
  return panel;
}

/** The host animates the frame to the height the panel reports. */
async function settled(page: Page, panel: FrameLocator): Promise<void> {
  await expect.poll(async () => {
    const frame = (await page.locator("iframe").boundingBox())!.height;
    const content = await panel.locator("#app").evaluate((app) => app.scrollHeight);
    return frame >= Math.min(content, page.viewportSize()!.height) - 1;
  }).toBe(true);
  await page.waitForTimeout(400);
}

/** Anything wider than the panel, and every button too small to tap. */
const layout = (panel: FrameLocator) => panel.locator("#app").evaluate((app, min) => {
  const doc = document.documentElement;
  const wide = [doc, ...app.querySelectorAll(".card, .table")]
    .filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => `${node.tagName}.${node.className}`);
  const drawn = [...app.querySelectorAll("button")].filter((button) => button.getClientRects().length > 0);
  const small = drawn.flatMap((button) => {
    const { width, height } = button.getBoundingClientRect();
    return width < min || height < min ? [`${button.textContent} ${width}x${height}`] : [];
  });
  const texts = [...app.querySelectorAll("p")].flatMap((p) => [...p.childNodes])
    .filter((node) => node.nodeType === Node.TEXT_NODE).flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    });
  const covered = drawn.filter((button) => {
    const b = button.getBoundingClientRect();
    return texts.some((t) => b.left < t.right - 1 && t.left < b.right - 1 && b.top < t.bottom - 1 && t.top < b.bottom - 1);
  }).map((button) => button.textContent);
  return { wide, small, covered };
}, MIN_TARGET);

/** Every piece of text against what is painted behind it, from the computed colours. */
const lowContrast = (panel: FrameLocator) => panel.locator("#app").evaluate((app, min) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const paint = canvas.getContext("2d", { willReadFrequently: true })!;
  const over = (...colours: string[]) => {
    for (const colour of colours) {
      paint.fillStyle = colour;
      paint.fillRect(0, 0, 1, 1);
    }
    return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };
  const luminance = (rgb: number[]) => rgb
    .map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  const found = new Map<string, string>();
  for (const node of app.querySelectorAll<HTMLElement>("*")) {
    const own = [...node.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent!.trim());
    if (!own || node.getClientRects().length === 0 || node.closest("svg")) continue;
    const behind: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
    const back = over("white", ...behind);
    const fore = over(`rgb(${back.join(" ")})`, getComputedStyle(node).color);
    const [hi, lo] = [luminance(back), luminance(fore)].sort((a, b) => b - a);
    const ratio = (hi! + 0.05) / (lo! + 0.05);
    if (ratio < min) found.set(node.className || node.tagName, `${ratio.toFixed(2)} "${node.textContent!.slice(0, 30)}"`);
  }
  return [...found].map(([what, how]) => `${what}: ${how}`);
}, MIN_CONTRAST);

/** The mark against the track, against its own casing (what it sits on over a bar), and the casing against the bar. */
const markContrast = (panel: FrameLocator) => panel.locator("svg.bar").first().evaluate((svg) => {
  const paint = Object.assign(document.createElement("canvas"), { width: 1, height: 1 })
    .getContext("2d", { willReadFrequently: true })!;
  const luminance = (part: string, property: "fill" | "stroke") => {
    paint.fillStyle = getComputedStyle(svg.querySelector(part)!)[property];
    paint.fillRect(0, 0, 1, 1);
    return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      .map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  };
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const [mark, casing] = [luminance(".mark", "stroke"), luminance(".mark-casing", "stroke")];
  return { track: ratio(mark, luminance(".track", "fill")), casing: ratio(mark, casing),
    bar: ratio(casing, luminance(".fill", "fill")) };
});

async function sound(panel: FrameLocator, seen: Seen): Promise<void> {
  expect.soft(await layout(panel)).toEqual({ wide: [], small: [], covered: [] });
  expect.soft(await lowContrast(panel)).toEqual([]);
  expect.soft({ errors: seen.errors, csp: seen.csp, foreign: seen.foreign }).toEqual({ errors: [], csp: [], foreign: [] });
}

const press = (panel: FrameLocator, name: string) => panel.getByRole("button", { name, exact: true }).click();

async function fullScreen(page: Page, panel: FrameLocator): Promise<void> {
  await press(panel, "See all 72 counties");
  await expect(page.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
  await expect(panel.locator("tbody tr")).toHaveCount(72);
  await page.waitForTimeout(400);
}

for (const width of [360, 1280]) {
  for (const theme of ["light", "dark"] as const) {
    test(`inline, ${width}px, ${theme}`, async ({ page, context }) => {
      const seen = await watch(page, context);
      const panel = await open(page, { width, theme });
      await expect(panel.locator(".row")).toHaveCount(5);
      await expect(panel.locator(".flag").first()).toHaveText("caution");
      await page.locator("iframe").screenshot({ path: `${SHOTS}/inline-${width}-${theme}.png` });
      for (const [against, ratio] of Object.entries(await markContrast(panel))) {
        expect.soft(ratio, `statewide mark, ${against}`).toBeGreaterThanOrEqual(3);
      }
      await sound(panel, seen);
    });
  }

  test(`full screen, ${width}px, light`, async ({ page, context }) => {
    const seen = await watch(page, context);
    const panel = await open(page, { width, theme: "light" });
    await fullScreen(page, panel);
    await page.screenshot({ path: `${SHOTS}/full-${width}-light.png` });
    await sound(panel, seen);
  });
}

test("full screen is sound in dark too", async ({ page, context }) => {
  const seen = await watch(page, context);
  const panel = await open(page, { width: 360, theme: "dark" });
  await fullScreen(page, panel);
  await sound(panel, seen);
});

test("a button focused from the keyboard shows a ring", async ({ page }) => {
  const panel = await open(page, { width: 1280, theme: "light" });
  await panel.locator("h2").click();
  await page.keyboard.press("Tab");
  const ring = await panel.locator("button:focus-visible").evaluate((button) => {
    const style = getComputedStyle(button);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style).toBe("solid");
  expect(ring.width).toBeGreaterThanOrEqual(2);
});

test("a host that does not say it takes messages gets no button for one", async ({ page }) => {
  const panel = await open(page, { width: 1280, theme: "light" });
  await expect(panel.getByRole("button", { name: "See all 72 counties" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "What would it take?" })).toHaveCount(0);
});

test("asking and opening the source go through the host", async ({ page, context }) => {
  const seen = await watch(page, context);
  await acceptMessages(page);
  const panel = await open(page, { width: 1280, theme: "light" });
  await press(panel, "What would it take?");
  await expect(page.getByText("1 message")).toBeVisible();
  await press(panel, "open table");
  await expect.poll(() => seen.external.length).toBeGreaterThan(0);
  expect(seen.external[0]).toMatch(/^https:\/\/data\.census\.gov\//);
  expect(seen.host.some((line) => line.startsWith("[HOST] Open link request"))).toBe(true);
  expect(seen.foreign).toEqual([]);
});

test("each switch calls the tool again, and the table changes only when the answer arrives", async ({ page, context }) => {
  const seen = await watch(page, context);
  const panel = await open(page, { width: 1280, theme: "light" });
  await fullScreen(page, panel);
  const table = panel.locator("tbody");
  const { server } = test.info().config.metadata as { server: string };
  for (const [name, change] of [
    ["Highest first", { sort: "desc" }],
    ["Only reliable", { onlyReliable: true }],
    ["At least 1,000 Black residents", { minBlack: 0 }],
  ] as const) {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`${server}/mcp`, async (route) => {
      if (route.request().postData()?.includes('"tools/call"')) await held;
      await route.continue();
    });
    const before = await table.innerText();
    const calls = seen.calls.length;
    const answered = page.waitForResponse((r) => r.request().postData()?.includes('"tools/call"') === true);
    await press(panel, name);
    await expect.poll(() => seen.calls.length).toBe(calls + 1);
    expect(seen.calls.at(-1)).toMatchObject({ measure: "childpov", limit: 72, ...change });
    expect(await table.innerText()).toBe(before);
    release();
    await expect.poll(() => table.innerText()).not.toBe(before);
    const body = await (await answered).text();
    const { result } = JSON.parse(body.slice(body.indexOf("{"))) as
      { result: { structuredContent: { rankings: { placeName: string }[] } } };
    await expect(table.locator("tr").first().locator("th"))
      .toContainText(result.structuredContent.rankings[0]!.placeName);
    await page.unrouteAll({ behavior: "wait" });
  }
  await sound(panel, seen);
});

test("a failed call keeps the rows and says so", async ({ page }) => {
  const panel = await open(page, { width: 1280, theme: "light" });
  await fullScreen(page, panel);
  const before = await panel.locator("tbody").innerText();
  const { server } = test.info().config.metadata as { server: string };
  await page.route(`${server}/mcp`, (route) =>
    (route.request().postData()?.includes('"tools/call"') ? route.abort() : route.continue()));
  await press(panel, "Only reliable");
  await expect(panel.getByText(FAILED)).toBeVisible();
  expect(await panel.locator("tbody").innerText()).toBe(before);
});

test("a tool that answers with an error keeps the rows and says so", async ({ page }) => {
  const panel = await open(page, { width: 1280, theme: "light" });
  await fullScreen(page, panel);
  const before = await panel.locator("tbody").innerText();
  const { server } = test.info().config.metadata as { server: string };
  let refused = false;
  // The real server refuses the call: the measure is swapped for one that does not exist.
  await page.route(`${server}/mcp`, (route) => {
    const body = route.request().postData();
    if (!body?.includes('"tools/call"')) return route.continue();
    refused = true;
    return route.continue({ postData: body.replace('"childpov"', '"no such measure"') });
  });
  await press(panel, "Only reliable");
  await expect(panel.getByText(FAILED)).toBeVisible();
  expect(refused).toBe(true);
  expect(await panel.locator("tbody").innerText()).toBe(before);
});

test("a switch used from the keyboard keeps the focus", async ({ page }) => {
  const panel = await open(page, { width: 1280, theme: "light" });
  await fullScreen(page, panel);
  const table = panel.locator("tbody");
  for (const name of ["Highest first", "Only reliable"]) {
    const before = await table.innerText();
    await panel.getByRole("button", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => table.innerText()).not.toBe(before);
    await expect(panel.getByRole("button", { name, exact: true })).toBeFocused();
  }
});

test("a measure with two sources fits a phone, with each source link in reach", async ({ page, context }) => {
  const seen = await watch(page, context);
  const panel = await open(page, { width: 360, theme: "light", measure: "p:babies-born-at-a-low-weight" });
  await page.locator("iframe").screenshot({ path: `${SHOTS}/mixed-inline-360.png` });
  await sound(panel, seen);
  await fullScreen(page, panel);
  await page.screenshot({ path: `${SHOTS}/mixed-full-360.png` });
  const link = panel.locator("tbody tr").first().getByRole("button", { name: "open table" });
  await expect(link).toBeInViewport();
  const box = (await link.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(MIN_TARGET);
  expect((await panel.locator("tbody tr").first().boundingBox())!.height).toBeLessThan(200);
  await sound(panel, seen);
});

test("a measure that ranks no county offers no table", async ({ page, context }) => {
  const seen = await watch(page, context);
  await acceptMessages(page);
  const panel = await open(page, { width: 1280, theme: "light", measure: "p:adults-who-smoke" });
  await expect(panel.getByText("No county is ranked for this measure.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "See all 72 counties" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "What would it take?" })).toBeVisible();
  await page.locator("iframe").screenshot({ path: `${SHOTS}/no-county-1280-light.png` });
  await sound(panel, seen);
});
