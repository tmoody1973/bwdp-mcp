/** The HTTP app: `/mcp` behind a rate limit, `/healthz`, and nothing else (TECH_SPEC 7.1). */
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, localhostAllowedHostnames, validateHostHeader, type McpServer } from "@modelcontextprotocol/server";
import cors from "cors";
import type { Server } from "node:http";
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from "express";
import { z } from "zod";
import { logSafe, MAX_CLIENT_TEXT } from "./log-safe.js";
import type { Dataset } from "../data/load.js";
import { createServer } from "./createServer.js";
import { TOOLS } from "./tools/index.js";
import type { ViewHtml } from "./views.js";

const DEFAULT_PORT = 3001;
const BODY_LIMIT_BYTES = 1024 * 1024;
const WINDOW_MS = 60_000;
const LIMIT_PER_MINUTE = 60;
const MAX_TRACKED_KEYS = 10_000;
const MAX_ERROR_TEXT = 200;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const LOGGED_METHODS: ReadonlySet<string> = new Set(["GET", "POST", "DELETE", "OPTIONS", "HEAD"]);
const ALLOWED_METHODS = "POST, OPTIONS"; // OPTIONS is answered by cors, before the route

export { logSafe };

/** Node answers 408 when headers or the whole request are late. It only checks every 30 s, so cuts come later. */
export function hardenServer(server: Server): void {
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
}

type Config = { port: number; publicServerUrl: string | null; trustProxyHops: number; commit: string };

const NO_COMMIT = "unknown";
/** Which build is running. Coolify sets SOURCE_COMMIT. A value that is not a git hash is never repeated. */
function readCommit(env: NodeJS.ProcessEnv): string {
  const value = env.GIT_COMMIT || env.SOURCE_COMMIT || "";
  return /^[0-9a-f]{7,40}$/i.test(value) ? value.slice(0, 7) : NO_COMMIT;
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const hopsText = env.TRUST_PROXY_HOPS || "0";
  if (!/^[0-2]$/.test(hopsText)) throw new Error("TRUST_PROXY_HOPS must be a whole number from 0 to 2");
  const portText = env.PORT || String(DEFAULT_PORT);
  const port = Number(portText);
  if (!/^\d{1,5}$/.test(portText) || port > 65_535) throw new Error("PORT must be a whole number from 0 to 65535");
  const publicServerUrl = env.PUBLIC_SERVER_URL || null;
  const protocol = publicServerUrl === null ? null : URL.parse(publicServerUrl)?.protocol;
  if (env.NODE_ENV === "production" && protocol !== "https:")
    throw new Error("PUBLIC_SERVER_URL is required in production (for example https://bwdp.moodyco.dev/mcp)");
  if (publicServerUrl !== null && protocol !== "https:" && protocol !== "http:")
    throw new Error("PUBLIC_SERVER_URL must be an http: or https: address");
  return { port, publicServerUrl, trustProxyHops: Number(hopsText), commit: readCommit(env) };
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
    hit(clientKey: string): number {
      const key = clientKey.slice(0, MAX_CLIENT_TEXT);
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
const RPC_METHODS: ReadonlySet<string> = new Set(["initialize", "ping", "tools/list", "tools/call", "prompts/list",
  "prompts/get", "resources/list", "resources/read", "resources/templates/list"]);
const TOOL_NAMES: ReadonlySet<unknown> = new Set(TOOLS.map((tool) => tool.name));

/** Only fixed words reach the log: the body is the caller's text, and arguments are never written. */
function describe(body: unknown): string {
  const rpc = RpcBody.safeParse(body).data;
  if (!rpc) return "- -";
  const known = rpc.method.startsWith("notifications/") ? "notifications" : rpc.method;
  const method = known === "notifications" || RPC_METHODS.has(known) ? known : "OTHER";
  const name = rpc.method === "tools/call" && TOOL_NAMES.has(rpc.params?.name) ? String(rpc.params?.name) : "-";
  return `${method} ${name}`;
}

const logRequest: RequestHandler = (req, res, next) => {
  const started = performance.now();
  const { socket } = req;
  const sentBefore = socket.bytesWritten;
  res.on("close", () => {
    const ms = Math.round(performance.now() - started);
    const method = LOGGED_METHODS.has(req.method) ? req.method : "OTHER";
    console.error(`mcp ${method} ${describe(req.body)} ${res.statusCode} ${ms}ms ${socket.bytesWritten - sentBefore}B`);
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

const logSdkError = (error: Error) => console.error(`MCP: ${logSafe(error.message, MAX_ERROR_TEXT)}`);

const allowedHostnames = (publicServerUrl: string | null): string[] =>
  [...(publicServerUrl === null ? [] : [new URL(publicServerUrl).hostname]), ...localhostAllowedHostnames()];

/**
 * Stops DNS rebinding: a hostile page whose own domain name is pointed at our address still sends that name as Host.
 * The SDK's middleware repeats the caller's Host in its answer and logs nothing, so only its check is used.
 */
/** A Host is a name and an optional port. The SDK reads it as an address, so `localhost/x` would pass as localhost. */
const NOT_A_HOST = /[/\\?#@]/;

function checkHost(hostnames: string[]): RequestHandler {
  return (req, res, next) => {
    const host = req.headers.host ?? "";
    if (!NOT_A_HOST.test(host) && validateHostHeader(host, hostnames).ok) return next();
    console.error(`Host refused: ${logSafe(host)}`);
    res.status(403).json(jsonRpcError(-32000, "Host not allowed"));
  };
}

/** The SDK's app does the JSON parsing. Origin is not checked, on purpose: decision 010. */
function mcpRoute(factory: () => McpServer, allowedHosts: string[]): Express {
  const options = { maxRequestBodySize: BODY_LIMIT_BYTES };
  const handler = createMcpHandler(factory, { ...options, onerror: logSdkError });
  const node = toNodeHandler(handler, { ...options, onerror: logSdkError });
  // checkHost has already run; without this list the SDK warns at start-up that nothing checks the Host.
  const app = createMcpExpressApp({ host: "0.0.0.0", allowedHosts, jsonLimit: "1mb" });
  app.disable("x-powered-by");
  app.all("/mcp", (req, res) => {
    if (req.method !== "POST")
      return void res.status(405).set("Allow", ALLOWED_METHODS).json(jsonRpcError(-32000, "Method not allowed."));
    // One parser, ours. A body it skipped would be read again by the SDK, which is more lenient about headers.
    const body: unknown = req.body;
    if (body === undefined) return void res.status(415).json(jsonRpcError(-32000, "Unsupported request body"));
    // The SDK would run up to 100 calls from one array, and the rate limit counts requests.
    if (typeof body !== "object" || body === null || Array.isArray(body))
      return void res.status(400).json(jsonRpcError(-32600, "Invalid request"));
    // Returning the promise lets Express send a rejection to the error handler.
    return node(req, res, body);
  });
  return app;
}

type AppOptions = { views: ViewHtml; limitPerMinute?: number; now?: () => number } & Partial<Omit<Config, "port">>;

export function createHttpApp(ds: Dataset, opts: AppOptions): Express {
  const { limitPerMinute = LIMIT_PER_MINUTE, now = () => performance.now() } = opts;
  const { views, publicServerUrl = null, trustProxyHops = 0, commit = NO_COMMIT } = opts;
  const factory = () => createServer(ds, { views, publicServerUrl });
  const hostnames = allowedHostnames(publicServerUrl);
  const app = express();
  app.disable("x-powered-by");
  app.enable("strict routing");
  app.enable("case sensitive routing");
  // 0 keys the limit on the socket address: X-Forwarded-For is the caller's text unless a proxy adds to it.
  app.set("trust proxy", trustProxyHops);
  const openCors = cors({ origin: "*", allowedHeaders: ["*"], exposedHeaders: ["Mcp-Session-Id"] });
  const { buildId, siteBuilt } = ds.build;
  const health = { ok: true, buildId, siteBuilt, tools: TOOLS.length, commit };
  app.get("/healthz", openCors, (_req, res) => void res.json(health));
  // The Host check is first, so a preflight is covered. The limit comes before the body is read, so unreadable
  // requests count too.
  app.all("/mcp", checkHost(hostnames), openCors, logRequest, rateLimit(limitPerMinute, now), mcpRoute(factory, hostnames));
  app.use((_req, res) => void res.status(404).type("text").send("Not found"));
  app.use(failed);
  return app;
}
