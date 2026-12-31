/** The MCP server: identity, instructions, tools, prompts and resources. */
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Dataset } from "../data/load.js";
import { errorOutput, SOURCE_DATA_NOTE, toToolResult, UNOFFICIAL } from "./envelope.js";
import { registerPrompts } from "./prompts.js";
import { registerResources } from "./resources.js";
import { TOOLS } from "./tools/index.js";
import { ANNOTATIONS, type ToolDef } from "./tools/tool-def.js";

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

/** The real error goes to the log only: its message can hold file paths. */
async function call(ds: Dataset, tool: ToolDef, input: unknown) {
  try {
    return toToolResult(await tool.run(ds, tool.inputSchema.parse(input)));
  } catch (error) {
    console.error(`Tool ${tool.name} failed:`, error);
    return toToolResult(errorOutput(ds, {}, "Something went wrong inside the server."));
  }
}

export function createServer(ds: Dataset, tools: readonly ToolDef[] = TOOLS): McpServer {
  const server = new McpServer(
    { name: "bwdp", title: "Black Wisconsin Data", version },
    { instructions: instructions(ds) },
  );
  for (const tool of tools) {
    const { name, title, description, inputSchema } = tool;
    server.registerTool(name, { title, description, inputSchema, annotations: ANNOTATIONS },
      (input: unknown) => call(ds, tool, input));
  }
  registerPrompts(server);
  registerResources(server, ds);
  return server;
}
