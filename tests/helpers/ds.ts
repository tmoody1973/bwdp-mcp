import { loadDataset, type Dataset } from "../../src/data/load.js";

/** No checks, so a data pull request that fills data/checks.json cannot move any pinned text. */
export const ds: Dataset = { ...loadDataset(), checks: new Map() };
