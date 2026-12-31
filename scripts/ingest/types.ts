/** The shape every source connector follows (TECH_SPEC 6.2). */

/**
 * A figure as a connector worked it out. There is no reliability flag: the site publishes
 * that, and this project does not recompute it.
 */
export type Value = { v: number; m: number | null; n?: number };

export type FetchCtx = {
  /** The key for sources that need one. Never logged, never written to a file. */
  apiKey?: string;
  now: Date;
};

/**
 * One answer from a source, as received. `url` is the address WITHOUT its query: keys travel
 * in the query, and this value ends up in reports and links.
 */
export type RawArtifact = { url: string; body: string; fetchedAt: string };

export type Group = "b" | "pb" | "all" | "h" | "a" | "w" | "us";

/** One place and measure, in the site's shape. */
export type NormalizedRecord = {
  placeId: string;
  measureId: string;
  values: Partial<Record<Group, Value>>;
  period: string;
  year: string;
  source: { id: string; table?: string; url: string };
};

export type ValidationReport = { ok: boolean; problems: string[] };

export interface SourceConnector {
  id: string;
  /** Tracked source ids this connector fills. */
  sourceIds: string[];
  mode: "bulk" | "live";
  schedule: "daily" | "monthly" | "quarterly" | "annual";
  fetch(ctx: FetchCtx): Promise<RawArtifact[]>;
  parse(artifact: RawArtifact): Promise<NormalizedRecord[]>;
  validate(records: NormalizedRecord[]): ValidationReport;
}
