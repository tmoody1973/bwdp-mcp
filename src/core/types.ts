import type { Finding } from "../data/checks-schema.js";

export type Unit = "rate" | "usd" | "count" | "percent" | "usd_millions" | "number";
export type Group = "black" | "prior" | "all" | "hispanic" | "asian" | "white" | "us";
export type EnvelopeValue = {
  placeId: string; placeName: string; measureId: string; measureTitle: string; group: Group;
  value: number | null; unit: Unit; display: string;
  margin: number | null; reliability: "ok" | "care" | "low" | "unflagged"; base: number | null;
  source: { id: string; name: string; url: string; table?: string; period: string;
            lastIngested: string; ingestKind: "site-copy" | "connector" };
  /** Present only when the scheduled check has a result for exactly this figure. */
  check?: {
    outcome: Finding["outcome"]; checkedAt: string;
    /** Only where the two differ: what the Census Bureau's data gives. `value` above stays the site's. */
    census?: { value: number; margin: number | null };
  };
};
export type Cell = string | { t: string; u: string };   // a cell is text, or a link
export type Envelope = {
  view: "brief" | "county-compare" | "find-help" | "gap-calculator" | "sources" | "none";
  query: Record<string, unknown>; headline: string; values: EnvelopeValue[];
  change?: { delta: number; deltaDisplay: string; combinedMargin: number | null; significant: boolean | null; verdict: string };
  rankings?: Array<{ rank: number | null; placeId: string; placeName: string; display: string; value: number | null;
                     margin: number | null; reliability: string; base: number | null; excludedReason?: string }>;
  targets?: Array<{ label: string; display: string; estimate: number | null; estimateDisplay: string; alreadyThere: boolean }>;
  programs?: Array<{ area: string; need: string; name: string; link: string; whatItDoes: string; whoCanUse: string; cost: string; checked: string }>;
  sources?: Array<Record<string, unknown>>;
  tables?: Array<{ title: string; heads: string[]; rows: Cell[][]; note?: string; sources?: Array<{ t: string; u: string }> }>;
  studies?: Array<{ nctId: string; title: string; conditions: string[]; url: string; sites: Array<{ name: string; city: string }> }>;
  caveats: string[];
  dataStatus: { buildId: string; siteBuilt: string; copiedAt: string; stale: string[] };
  unofficial: string;
  isForecast: false;
};
export type ToolOutput = { text: string; envelope: Envelope; isError?: boolean };
