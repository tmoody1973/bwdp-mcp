/**
 * The panel in a real chat-host frame, run by hand (`pnpm test:views`), never by `pnpm check` or CI.
 * BASIC_HOST_DIR is a built copy of examples/basic-host from modelcontextprotocol/ext-apps, outside this repo:
 *   npm install --ignore-scripts && INPUT=index.html npx vite build && INPUT=sandbox.html npx vite build
 * It is started with `bun serve.ts`. Its sandbox port, 8081, is fixed in the host's own code.
 */
import { defineConfig } from "@playwright/test";

const hostDir = process.env.BASIC_HOST_DIR;
if (!hostDir) throw new Error("Set BASIC_HOST_DIR to a built copy of ext-apps examples/basic-host (see playwright.config.ts).");

const hostPort = process.env.HOST_PORT ?? "8090";
const serverPort = process.env.PORT ?? "3001";
const server = `http://localhost:${serverPort}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${hostPort}` },
  metadata: { origins: [`http://localhost:${hostPort}`, "http://localhost:8081", server], server },
  webServer: [
    { command: "pnpm -s build:views && pnpm exec tsx tests/e2e/serve.ts", url: `${server}/healthz`, env: { PORT: serverPort }, reuseExistingServer: false },
    {
      command: "bun serve.ts", cwd: hostDir, url: `http://localhost:${hostPort}/index.html`, reuseExistingServer: false,
      env: { HOST_PORT: hostPort, SERVERS: JSON.stringify([`${server}/mcp`]) },
    },
  ],
});
