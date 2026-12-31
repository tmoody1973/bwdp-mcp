/** Every tool the server offers, in the order clients see them. */
import { getMeasure } from "./get-measure.js";
import { listCatalog } from "./list-catalog.js";
import type { ToolDef } from "./tool-def.js";

export const TOOLS: readonly ToolDef[] = [listCatalog, getMeasure];
