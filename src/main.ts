/** Entry point: `--stdio` for desktop hosts, otherwise HTTP. Everything written here goes to stderr. */
import { fileURLToPath } from "node:url";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { loadDataset, type Dataset } from "./data/load.js";
import { createServer } from "./server/createServer.js";
import { createHttpApp, readConfig } from "./server/http.js";

/** Beside src/ and dist/ alike, so the folder a host starts us from does not matter. */
const DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
const HOST = "0.0.0.0";
const RECEIVE_TIMEOUT_MS = 30_000;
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
  const handle = serveStdio(() => createServer(ds), { onerror: (error) => console.error(`stdio: ${error.message}`) });
  onStop(() => void handle.close().then(() => process.exit(0), fail));
}

function runHttp(ds: Dataset): void {
  const { port } = readConfig(process.env);
  const server = createHttpApp(ds).listen(port, HOST, (error?: Error) => {
    if (error) fail(error);
    const address = server.address();
    const bound = typeof address === "object" && address !== null ? address.port : port;
    console.error(`bwdp listening on http://${HOST}:${bound}/mcp (data build ${ds.build.buildId})`);
  });
  server.requestTimeout = RECEIVE_TIMEOUT_MS; // a slow sender cannot hold a connection open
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
