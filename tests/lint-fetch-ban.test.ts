import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();
const BAN = "Network calls only in src/live/**";
const bare = 'export const x = () => fetch("https://example.com");';
const viaGlobal = 'export const x = () => globalThis.fetch("https://example.com");';

async function lint(code: string, filePath: string) {
  const results = await eslint.lintText(code, { filePath, warnIgnored: true });
  // one result with no "file ignored" or parse problem means the file was really linted
  expect(results).toHaveLength(1);
  return results[0]!.messages;
}

describe("fetch ban", () => {
  it.each([
    ["src/a.ts", bare],
    ["src/views/a.tsx", bare],
    ["src/a.mts", bare],
    ["src/a.cts", bare],
    ["src/a.ts", viaGlobal],
  ])("errors in %s: %s", async (filePath, code) => {
    const messages = await lint(code, filePath);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.severity).toBe(2);
    expect(messages[0]!.message).toContain(BAN);
  });

  it.each(["src/live/a.ts", "scripts/a.ts"])("allows %s", async (filePath) => {
    expect(await lint(bare, filePath)).toHaveLength(0);
  });
});

describe("view bans", () => {
  it.each([
    "export const x = (n: Element) => { n.innerHTML = \"<b>\"; };",
    "export const x = (n: Element) => n.outerHTML;",
    "export const x = (n: Element) => n.insertAdjacentHTML(\"beforeend\", \"<b>\");",
    "export const x = () => document.write(\"<b>\");",
    "export const x = () => new XMLHttpRequest();",
    "export const x = () => new WebSocket(\"wss://example.com\");",
    "export const x = () => new EventSource(\"https://example.com\");",
    "export const x = () => navigator.sendBeacon(\"https://example.com\");",
  ])("errors in src/views: %s", async (code) => {
    expect((await lint(code, "src/views/a.ts")).map((m) => m.severity)).toEqual([2]);
  });

  it("leaves the server's code alone", async () => {
    expect(await lint("export const x = (n: { innerHTML: string }) => n.innerHTML;", "src/a.ts")).toHaveLength(0);
  });
});
