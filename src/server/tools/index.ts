/** Every tool the server offers, in the order clients see them. */
import { calculateGap } from "./calculate-gap.js";
import { compareCounties } from "./compare-counties.js";
import { explainChange } from "./explain-change.js";
import { findBusinessSupport } from "./find-business-support.js";
import { findHelp } from "./find-help.js";
import { getDataStatus } from "./get-data-status.js";
import { getMeasure } from "./get-measure.js";
import { getNewestFigures } from "./get-newest-figures.js";
import { getSource } from "./get-source.js";
import { getTopicBrief } from "./get-topic-brief.js";
import { listCatalog } from "./list-catalog.js";
import { searchClinicalTrials } from "./search-clinical-trials.js";
import { searchLibrary } from "./search-library.js";
import { searchSources } from "./search-sources.js";
import type { ToolDef } from "./tool-def.js";

export const TOOLS: readonly ToolDef[] = [
  listCatalog, getMeasure, explainChange, compareCounties, calculateGap,
  findHelp, findBusinessSupport, searchSources, getSource, getDataStatus, searchLibrary,
  searchClinicalTrials, getTopicBrief, getNewestFigures,
];
