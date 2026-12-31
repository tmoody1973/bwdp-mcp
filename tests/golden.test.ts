/** Runs every entry in golden-questions.yaml against the real tool and data. Tool tasks add entries. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { z } from "zod";
import type { ToolOutput } from "../src/core/types.js";
import { TOOLS } from "../src/server/tools/index.js";
import { ds } from "./helpers/ds.js";

const text = z.string().min(1);
const Expect = z.strictObject({
  headlineIncludes: text,
  textIncludes: z.array(text).min(1),
  textOrder: z.array(text).min(2),
  values: z.array(z.strictObject({ measure: text, place: text, group: text, display: text, period: text.optional() })).min(1),
  change: z.strictObject({ significant: z.boolean().nullable(), deltaDisplay: text }),
  target: z.strictObject({ label: text, estimateDisplay: text }),
  isError: z.boolean(),
}).partial().refine((e) => Object.keys(e).length > 0, "expect has no assertions");
const Entry = z.strictObject({ id: text, q: text, tool: text, args: z.record(z.string(), z.unknown()), expect: Expect });
const Entries = z.array(Entry).min(1);
type Entry = z.infer<typeof Entry>;

async function run({ id, tool: name, args }: Entry): Promise<ToolOutput> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`${id}: no tool named "${name}" in TOOLS`);
  return tool.run(ds, tool.inputSchema.parse(args));
}

function checkText(out: ToolOutput, want: Entry["expect"]): void {
  if (want.headlineIncludes) expect(out.envelope.headline).toContain(want.headlineIncludes);
  for (const part of want.textIncludes ?? []) expect(out.text).toContain(part);
  let from = 0;
  for (const part of want.textOrder ?? []) {
    const at = out.text.indexOf(part, from);
    expect(at, `"${part}" missing or out of order`).toBeGreaterThanOrEqual(0);
    from = at + part.length;
  }
}

function checkFigures({ envelope }: ToolOutput, want: Entry["expect"]): void {
  for (const { measure, place, group, display, period } of want.values ?? []) {
    const found = envelope.values.find((v) => v.measureId === measure && v.placeId === place && v.group === group);
    expect(found, `no value for ${measure}/${place}/${group}`).toBeDefined();
    expect(found!.display).toBe(display);
    if (period) expect(found!.source.period).toBe(period);
  }
  if (want.change) expect(envelope.change).toMatchObject(want.change);
  if (want.target) expect(envelope.targets ?? []).toContainEqual(expect.objectContaining(want.target));
}

const entries = Entries.parse(parse(readFileSync(new URL("./golden-questions.yaml", import.meta.url), "utf8")));

describe("golden questions", () => {
  test.each(entries)("$id $q", async (entry) => {
    const out = await run(entry);
    expect(Boolean(out.isError)).toBe(entry.expect.isError ?? false);
    checkText(out, entry.expect);
    checkFigures(out, entry.expect);
  });
});

describe("the runner refuses entries that check nothing", () => {
  const entry = { id: "x", q: "x", tool: "list_catalog", args: {} };

  test.each([{}, { headline: "x" }, { textIncludes: [] }])("expect %j", (bad) => {
    expect(Entry.safeParse({ ...entry, expect: bad }).success).toBe(false);
  });

  test("an empty file", () => {
    expect(Entries.safeParse([]).success).toBe(false);
  });

  test("an unknown tool", async () => {
    await expect(run({ ...entry, tool: "nope", expect: { isError: false } })).rejects.toThrow('no tool named "nope"');
  });

  test("a misspelt argument", async () => {
    const misspelt = { ...entry, args: { topic: ["housing"] }, expect: { isError: false } };
    await expect(run(misspelt)).rejects.toThrow(/Unrecognized key/);
  });
});
