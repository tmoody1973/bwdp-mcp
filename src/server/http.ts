/** The HTTP app: `/mcp` behind a rate limit, `/healthz`, and nothing else (TECH_SPEC 7.1). */
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from "express";
import { z } from "zod";
import type { Dataset } from "../data/load.js";
import { createServer } from "./createServer.js";
import { TOOLS } from "./tools/index.js";

const DEFAULT_PORT = 3001;
const BODY_LIMIT_BYTES = 1024 * 1024;
const WINDOW_MS = 60_000;
const LIMIT_PER_MINUTE = 60;
const MAX_TRACKED_KEYS = 10_000;

export function readConfig(env: NodeJS.ProcessEnv): { port: number; publicServerUrl: string | null } {
  const portText = env.PORT || String(DEFAULT_PORT);
  const port = Number(portText);
  if (!/^\d{1,5}$/.test(portText) || port > 65_535) throw new Error("PORT must be a whole number from 0 to 65535");
  const publicServerUrl = env.PUBLIC_SERVER_URL || null;
  const protocol = publicServerUrl === null ? null : URL.parse(publicServerUrl)?.protocol;
  if (env.NODE_ENV === "production" && protocol !== "https:")
    throw new Error("PUBLIC_SERVER_URL is required in production (for example https://bwdp.moodyco.dev/mcp)");
  if (publicServerUrl !== null && protocol !== "https:" && protocol !== "http:")
    throw new Error("PUBLIC_SERVER_URL must be an http: or https: address");
  return { port, publicServerUrl };
}

// ponytail: in-memory fixed window, one process. Move to a shared store if this ever runs as more than one instance.
export function createRateLimiter(limit: number, now: () => number, maxKeys = MAX_TRACKED_KEYS) {
  // Insertion order is window-start order, so the oldest entries are always at the front.
  const windows = new Map<string, Readonly<{ windowStart: number; count: number }>>();
  const dropExpired = (time: number) => {
    for (const [key, { windowStart }] of windows) {
      if (time - windowStart < WINDOW_MS) return;
      windows.delete(key);
    }
  };
  return {
    size: () => windows.size,
    /** 0 when the request may go ahead, otherwise the seconds to wait. */
    hit(key: string): number {
      const time = now();
      dropExpired(time);
      const current = windows.get(key);
      if (!current && windows.size >= maxKeys) windows.delete(windows.keys().next().value ?? key);
      const next = { windowStart: current?.windowStart ?? time, count: (current?.count ?? 0) + 1 };
      windows.set(key, next);
      return next.count <= limit ? 0 : Math.ceil((next.windowStart + WINDOW_MS - time) / 1000);
    },
  };
}

const jsonRpcError = (code: number, message: string, data?: object) =>
  ({ jsonrpc: "2.0", error: { code, message, ...(data && { data }) }, id: null });

function rateLimit(limit: number, now: () => number): RequestHandler {
  const limiter = createRateLimiter(limit, now);
  return (req, res, next) => {
    const retryAfter = limiter.hit(req.ip ?? "unknown");
    if (retryAfter === 0) return next();
    res.status(429).set("Retry-After", String(retryAfter))
      .json(jsonRpcError(-32000, "Rate limit exceeded. Try again shortly.", { retryAfter }));
  };
}

const RpcBody = z.object({ method: z.string(), params: z.object({ name: z.unknown() }).partial().optional() });
const TOOL_NAMES: ReadonlySet<unknown> = new Set(TOOLS.map((tool) => tool.name));

/** Only fixed words reach the log: the body is the caller's text, and arguments are never written. */
function describe(body: unknown): string {
  const rpc = RpcBody.safeParse(body).data;
  if (!rpc || !/^[a-zA-Z_/]{1,40}$/.test(rpc.method)) return "- -";
  const name = rpc.method === "tools/call" && TOOL_NAMES.has(rpc.params?.name) ? String(rpc.params?.name) : "-";
  return `${rpc.method} ${name}`;
}

const logRequest: RequestHandler = (req, res, next) => {
  const started = performance.now();
  const { socket } = req;
  const sentBefore = socket.bytesWritten;
  res.on("close", () => {
    const ms = Math.round(performance.now() - started);
    console.error(`mcp ${req.method} ${describe(req.body)} ${res.statusCode} ${ms}ms ${socket.bytesWritten - sentBefore}B`);
  });
  next();
};

const ClientError = z.object({ status: z.int().min(400).max(499), type: z.string().optional() });
const CLIENT_ERRORS: Record<number, [code: number, message: string]> = {
  400: [-32700, "Parse error"],
  413: [-32000, "Request body too large"],
  415: [-32000, "Unsupported request body"],
};

/** The caller gets a fixed sentence. A parser error holds the body, so only its type is logged. */
const failed: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  const client = ClientError.safeParse(error).data;
  if (client) console.error(`Request refused: ${client.status} ${client.type ?? ""}`);
  else console.error("Request failed:", error);
  if (res.headersSent) return next(error);
  const status = client?.status ?? 500;
  const [code, message] = CLIENT_ERRORS[status] ?? (client ? [-32600, "Bad request"] : [-32603, "Internal server error"]);
  res.status(status).json(jsonRpcError(code, message));
};

const logSdkError = (error: Error) => console.error(`MCP: ${error.message.slice(0, 200)}`);

/** The SDK's app does the JSON parsing. No Host or Origin check in S1: the data is public and read-only. */
function mcpRoute(ds: Dataset): Express {
  const options = { maxRequestBodySize: BODY_LIMIT_BYTES };
  const handler = createMcpHandler(() => createServer(ds), { ...options, onerror: logSdkError });
  const node = toNodeHandler(handler, { ...options, onerror: logSdkError });
  const app = createMcpExpressApp({ host: "0.0.0.0", jsonLimit: "1mb" });
  app.disable("x-powered-by");
  // Returning the promise lets Express send a rejection to the error handler.
  app.all("/mcp", (req, res) => node(req, res, req.body));
  return app;
}

export function createHttpApp(ds: Dataset, opts: { limitPerMinute?: number; now?: () => number } = {}): Express {
  const { limitPerMinute = LIMIT_PER_MINUTE, now = () => performance.now() } = opts;
  const app = express();
  app.disable("x-powered-by");
  app.enable("strict routing");
  app.enable("case sensitive routing");
  app.set("trust proxy", 1); // one proxy (Coolify's) sits in front
  const openCors = cors({ origin: "*", allowedHeaders: ["*"], exposedHeaders: ["Mcp-Session-Id"] });
  const health = { ok: true, buildId: ds.build.buildId, siteBuilt: ds.build.siteBuilt, tools: TOOLS.length };
  app.get("/healthz", openCors, (_req, res) => void res.json(health));
  // The limit comes before the body is read, so unreadable requests count too.
  app.all("/mcp", openCors, logRequest, rateLimit(limitPerMinute, now), mcpRoute(ds));
  app.use((_req, res) => void res.status(404).type("text").send("Not found"));
  app.use(failed);
  return app;
}
