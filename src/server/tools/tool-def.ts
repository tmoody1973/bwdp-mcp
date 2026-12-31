/** The shape every tool is declared in. createServer and the golden runner both work from it. */
import type { z } from "zod";
import type { ToolOutput } from "../../core/types.js";
import type { Dataset } from "../../data/load.js";
import type { ViewName } from "../views.js";

/**
 * `inputSchema` must be a z.strictObject, so a misspelt argument is refused; create-server.test.ts checks it.
 * A typed tool is synchronous unless it names `R`; the bare `ToolDef` used by TOOLS may be either, so await it.
 */
export type ToolDef<
  S extends z.ZodObject = z.ZodObject,
  R extends ToolOutput | Promise<ToolOutput> =
    z.ZodObject extends S ? ToolOutput | Promise<ToolOutput> : ToolOutput,
> = {
  name: string; title: string; description: string; inputSchema: S;
  /** Lines that belong on every answer, so createServer adds them to the errors it writes itself. */
  always?: readonly string[];
  /** The panel a host may draw this answer with. Only a tool whose panel exists names one. */
  view?: ViewName;
  run(ds: Dataset, input: z.infer<S>): R; // method syntax: lets a typed tool sit in ToolDef[]
};

export const ANNOTATIONS = { readOnlyHint: true, openWorldHint: true, idempotentHint: true } as const;
