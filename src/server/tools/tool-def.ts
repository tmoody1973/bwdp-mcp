/** The shape every tool is declared in. createServer and the golden runner both work from it. */
import type { z } from "zod";
import type { ToolOutput } from "../../core/types.js";
import type { Dataset } from "../../data/load.js";

export type ToolDef<S extends z.ZodObject = z.ZodObject> = {
  name: string; title: string; description: string; inputSchema: S;
  run(ds: Dataset, input: z.infer<S>): ToolOutput; // method syntax: lets a typed tool sit in ToolDef[]
};

export const ANNOTATIONS = { readOnlyHint: true, openWorldHint: true, idempotentHint: true } as const;
