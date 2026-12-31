import type { Unit } from "./types.js";

export const NOT_AVAILABLE = "Not published for this place";

// Same rules as the site: counts and dollars rounded to whole units, rates to one decimal.
export const num = (n: number): string => Math.round(n).toLocaleString("en-US");
export const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;
// Sign goes before the dollar sign; a value that rounds to zero never prints a minus.
export const usd = (n: number): string => {
  const whole = Math.round(n);
  if (whole === 0) return "$0";
  const digits = Math.abs(whole).toLocaleString("en-US");
  return whole < 0 ? `-$${digits}` : `$${digits}`;
};

// A rate difference (0.018) shown as percentage points ("+1.8 points").
// A change that rounds to 0.0 prints unsigned.
export const points = (delta: number): string => {
  const tenths = (delta * 100).toFixed(1);
  if (Number(tenths) === 0) return "0.0 points";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${tenths} points`;
};

// Published figures are shown exactly as stored: no extra rounding.
const asStored = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 20 });

export function formatValue(v: number | null, unit: Unit): string {
  if (v === null) return NOT_AVAILABLE;
  switch (unit) {
    case "rate":
      return pct(v);
    case "usd":
      return usd(v);
    case "count":
      return num(v);
    case "percent":
      return `${asStored(v)}%`;
    case "usd_millions":
      return `$${asStored(v)} million`;
    case "number":
      return asStored(v);
    default: {
      const exhaustive: never = unit;
      throw new Error(`Unknown unit: ${String(exhaustive)}`);
    }
  }
}

export const noFigure = (what: string, place: string): string =>
  `No figure is published for ${what} in ${place}.`;
