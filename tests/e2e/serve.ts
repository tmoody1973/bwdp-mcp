/** The same HTTP app as `pnpm start`, with the per-minute limit raised: one test run makes more calls than a person. */
import { fileURLToPath } from "node:url";
import { loadDataset } from "../../src/data/load.js";
import { createHttpApp } from "../../src/server/http.js";
import { loadViews } from "../../src/server/views.js";

const views = loadViews(fileURLToPath(new URL("../../dist/views", import.meta.url)));
const port = Number(process.env.PORT ?? 3001);
createHttpApp(loadDataset(), { views, limitPerMinute: 10_000 }).listen(port, "127.0.0.1", () => {
  console.error(`bwdp test server on ${port}`);
});
