/** The MCP server: identity, instructions, tools, prompts and resources. */
import { readFileSync } from "node:fs";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { z } from "zod";
import { logSafe } from "./log-safe.js";
import type { Dataset } from "../data/load.js";
import { CATALOG_HELP, errorOutput, SOURCE_DATA_NOTE, toToolResult, UNOFFICIAL } from "./envelope.js";
import { registerPrompts } from "./prompts.js";
import { registerResources } from "./resources.js";
import { TOOLS } from "./tools/index.js";
import { ANNOTATIONS, type ToolDef } from "./tools/tool-def.js";
import { registerViews, VIEW_URIS, type ViewOptions } from "./views.js";

const { version } = z.object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")));

/** TECH_SPEC 7.2. */
const GUIDANCE = "Figures describe Black residents of Wisconsin unless stated. "
  + "Always call `get_measure`, `compare_counties`, `calculate_gap`, or `get_topic_brief` for numbers. "
  + "Never estimate, extrapolate, or forecast. Show the source link and data period for every number. "
  + "Values marked `care` need \"use with caution\"; values marked `low` are unavailable. "
  + "Start with `list_catalog` if you are unsure which measure or place id to use.";

export function instructions(ds: Dataset): string {
  return [GUIDANCE, UNOFFICIAL, SOURCE_DATA_NOTE, `Data build ${ds.build.buildId}.`].join(" ");
}

const MAX_REFUSAL = 300;

/** One bounded line: an unknown argument's name is the caller's own text. */
function refusal(tool: ToolDef, error: z.ZodError): string {
  const issues = error.issues.map(({ path, message }) => (path.length > 0 ? `${path.join(".")}: ${message}` : message));
  const line = `Input validation error: Invalid arguments for tool ${tool.name}: ${issues.join(", ")}`;
  return logSafe(line.replace(/\s+/g, " "), MAX_REFUSAL);
}

/**
 * Clients see the strict schema, but the SDK passes arguments through unchecked. Its own refusal would lack the
 * unofficial notice, so `call` does the check, for every tool.
 */
const listedOnly = (schema: z.ZodObject): StandardSchemaWithJSON =>
  ({ "~standard": { ...schema["~standard"], validate: (value) => ({ value }) } });

/** Every tool call goes through here. The real error goes to the log only: its message can hold file paths. */
async function call(ds: Dataset, tool: ToolDef, input: unknown) {
  const refuse = (message: string) =>
    toToolResult(errorOutput(ds, {}, message, [], [...(tool.always ?? []), CATALOG_HELP]));
  try {
    const args = tool.inputSchema.safeParse(input);
    return args.success ? toToolResult(await tool.run(ds, args.data)) : refuse(refusal(tool, args.error));
  } catch (error) {
    console.error(`Tool ${tool.name} failed:`, error);
    return refuse("Something went wrong inside the server.");
  }
}

export function createServer(ds: Dataset, opts: ViewOptions, tools: readonly ToolDef[] = TOOLS): McpServer {
  const server = new McpServer(
    { name: "bwdp", title: "Black Wisconsin Data", version },
    { instructions: instructions(ds) },
  );
  for (const tool of tools) {
    const { name, title, description, inputSchema, view } = tool;
    const config = { title, description, inputSchema: listedOnly(inputSchema), annotations: ANNOTATIONS };
    const run = (input: unknown) => call(ds, tool, input);
    if (view) registerAppTool(server, name, { ...config, _meta: { ui: { resourceUri: VIEW_URIS[view] } } }, run);
    else server.registerTool(name, config, run);
  }
  registerPrompts(server);
  registerResources(server, ds);
  registerViews(server, opts);
  return server;
}
