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
