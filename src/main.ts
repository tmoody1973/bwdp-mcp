/** Entry point: `--stdio` for desktop hosts, otherwise HTTP. Everything written here goes to stderr. */
import { fileURLToPath } from "node:url";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { loadDataset, type Dataset } from "./data/load.js";
import { createServer } from "./server/createServer.js";
import { createHttpApp, hardenServer, logSafe, readConfig } from "./server/http.js";
import { loadViews } from "./server/views.js";

/** Beside src/ and dist/ alike, so the folder a host starts us from does not matter. */
const DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
/** `pnpm build:views` writes here; the path is the same from src/ and dist/. */
const VIEWS_DIR = fileURLToPath(new URL("../dist/views", import.meta.url));
const HOST = "0.0.0.0";
const SHUTDOWN_GRACE_MS = 5_000;

const onStop = (stop: () => void) => {
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
};

function fail(error: unknown): never {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

function runStdio(ds: Dataset): void {
  const opts = { views: loadViews(VIEWS_DIR), publicServerUrl: null };
  const handle = serveStdio(() => createServer(ds, opts), { onerror: (error) => console.error(`stdio: ${logSafe(error.message, 200)}`) });
  onStop(() => void handle.close().then(() => process.exit(0), fail));
}

function runHttp(ds: Dataset): void {
  const { port, ...options } = readConfig(process.env);
  const server = createHttpApp(ds, { ...options, views: loadViews(VIEWS_DIR) }).listen(port, HOST, (error?: Error) => {
    if (error) fail(error);
    const address = server.address();
    const bound = typeof address === "object" && address !== null ? address.port : port;
    console.error(`bwdp listening on http://${HOST}:${bound}/mcp (data build ${ds.build.buildId})`);
  });
  hardenServer(server);
  onStop(() => {
    server.close(() => process.exit(0)); // stops accepting; exits once in-flight requests finish
    setTimeout(() => server.closeAllConnections(), SHUTDOWN_GRACE_MS).unref();
  });
}

try {
  const run = process.argv.includes("--stdio") ? runStdio : runHttp;
  run(loadDataset(DATA_DIR));
} catch (error) {
  fail(error);
}
