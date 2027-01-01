import { expect, test } from "vitest";
import { reduceCiteOnly } from "../../scripts/lib/cite-only.js";

const d = {
  sources: [],
  tables: {
    faith: [{ t: "A", v: 44, y: "2023-2024", s: "Pew", u: "https://pew" }],
    lgbtq: [{ t: "B", v: 6.4, y: "2021-2023", s: "Williams", u: "https://w" }],
    deaths: [{ t: "C", v: 227.5, y: "2024", s: "DHS", u: "https://d" }],
  },
  lists: {
    sections: {
      faith: [{ title: "L", heads: ["h"], rows: [["x", "1"]], sources: [] }],
      jobs: [{ title: "J", heads: ["h"], rows: [["y", "2"]], sources: [] }],
    },
    infant: [68, "2024"],
  },
};

test("drops values from cite-only tables, keeps the citation", () => {
  const out = reduceCiteOnly(d as never);
  expect(out.tables.faith).toEqual([{ t: "A", y: "2023-2024", s: "Pew", u: "https://pew" }]);
  expect(out.tables.lgbtq[0]).not.toHaveProperty("v");
});
test("leaves other tables alone", () => {
  expect(reduceCiteOnly(d as never).tables.deaths[0]!.v).toBe(227.5);
});
test("empties rows of cite-only lists", () => {
  const out = reduceCiteOnly(d as never);
  expect(out.lists.sections.faith![0]!.rows).toEqual([]);
  expect(out.lists.sections.jobs[0]!.rows).toEqual([["y", "2"]]);
});
test("does not mutate its input", () => {
  reduceCiteOnly(d as never);
  expect(d.tables.faith[0]!.v).toBe(44);
  expect(d.lists.sections.faith[0]!.rows).toEqual([["x", "1"]]);
});
