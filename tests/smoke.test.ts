import { expect, test } from "vitest";
import pkg from "../package.json" with { type: "json" };

test("check script runs typecheck, lint and tests", () => {
  expect(pkg.scripts.check).toBe("tsc --noEmit && eslint . && vitest run");
});
