/** How each core figure is built from a Census table. Proven in docs/research/acs-recipes.md. */
export type Recipe = {
  measureId: string;
  table: string;
  /** Table rows added together. */
  top: readonly string[];
  /** The rows of the bottom number. None means the published figure is used as it is. */
  bottom: readonly string[];
};

const recipe = (measureId: string, table: string, top: string, bottom = ""): Recipe =>
  ({ measureId, table, top: top.split(" "), bottom: bottom ? bottom.split(" ") : [] });

export const RECIPES: readonly Recipe[] = [
  recipe("own", "B25003B", "002", "001"),
  recipe("poverty", "B17001B", "002", "001"),
  recipe("childpov", "B17020B", "003 004 005", "003 004 005 011 012 013"),
  recipe("bachelors", "C15002B", "006 011", "001"),
  recipe("nodiploma", "C15002B", "003 008", "001"),
  recipe("uninsured", "C27001B", "004 007 010", "001"),
  recipe("nobroadband", "B28009B", "003 005 006", "001"),
  recipe("unemployed", "C23002B", "008 013 021 026", "007 008 012 013 020 021 025 026"),
  recipe("income", "B19013B", "001"),
];

/** Every row each table is asked for, in table order. */
export const TABLE_ROWS: ReadonlyMap<string, readonly string[]> = new Map(
  RECIPES.map(({ table }) => {
    const rows = RECIPES.filter((r) => r.table === table).flatMap((r) => [...r.top, ...r.bottom]);
    return [table, [...new Set(rows)].sort()];
  }),
);

/** The two survey years the site publishes, and the site group each one fills. */
export const YEARS = [
  { year: "2024", group: "b", period: "2020-2024" },
  { year: "2019", group: "pb", period: "2015-2019" },
] as const;

/** The site shows no earlier median: the Census one is in that year's dollars. */
export const isCompared = (measureId: string, group: "b" | "pb"): boolean => !(measureId === "income" && group === "pb");

/** The years above are fixed to two periods. If the site moves on, the job must stop, not compare across periods. */
export function assertPeriods(meta: { period: string; prior: string }): void {
  const [current, earlier] = YEARS;
  if (meta.period === current.period && meta.prior === earlier.period) return;
  throw new Error(
    `The Census check knows the periods ${current.period} and ${earlier.period}, but the data set has ` +
    `${meta.period} and ${meta.prior}. Update scripts/ingest/acs-recipes.ts.`,
  );
}
