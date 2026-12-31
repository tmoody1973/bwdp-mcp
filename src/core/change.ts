/** The only arithmetic on a change over time: the difference, and whether it exceeds the margin. */
import { points, usd } from "./format.js";
import type { Unit } from "./types.js";

type Figure = { v: number; m: number | null };

/**
 * With a margin missing or exactly zero the change cannot be tested: `significant` is null, never a guess.
 * A stored zero is not evidence of certainty (the estimate can rest on a handful of households).
 */
export function testChange(now: Figure, prior: Figure):
  { delta: number; combinedMargin: number | null; significant: boolean | null; untested?: "no-margin" | "zero-margin" } {
  const delta = now.v - prior.v;
  const untested = { delta, combinedMargin: null, significant: null };
  if (now.m === null || prior.m === null) return { ...untested, untested: "no-margin" };
  if (now.m === 0 || prior.m === 0) return { ...untested, untested: "zero-margin" };
  const combinedMargin = Math.hypot(now.m, prior.m);
  return { delta, combinedMargin, significant: Math.abs(delta) > combinedMargin };
}

/** Signed, at most one decimal; whatever rounds to zero prints unsigned. */
const signed = (n: number): string =>
  n.toLocaleString("en-US", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

/** A difference of two percentages is in percentage points. */
export function formatDelta(delta: number, unit: Unit): string {
  switch (unit) {
    case "rate":
      return points(delta);
    case "percent":
      return points(delta / 100);
    case "usd":
      return Math.round(delta) > 0 ? `+${usd(delta)}` : usd(delta);
    case "usd_millions":
      return `${signed(delta).replace(/^([+-]?)/, "$1$$")} million`;
    case "count":
      return signed(Math.round(delta));
    case "number":
      return signed(delta);
    default: {
      const exhaustive: never = unit;
      throw new Error(`Unknown unit: ${String(exhaustive)}`);
    }
  }
}
