/** Prints the PRD Case 7 answer: Black poverty in all 72 counties. */
import { loadDataset } from "../src/data/load.js";
import { compareCounties } from "../src/server/tools/compare-counties.js";

console.log(compareCounties.run(loadDataset(), { measure: "poverty", limit: 72, minBlack: 0 }).text);
