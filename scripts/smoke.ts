/**
 * Connect a real MCP client to a running server and print what it finds.
 *   pnpm smoke                              http://localhost:3001
 *   pnpm smoke https://bwdp.moodyco.dev     the live server
 * Exits 1 if the health check, the lists or one real tool call fail.
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const EXPECTED_TOOLS = 13;

async function main(base: string): Promise<void> {
  const health = await fetch(new URL("/healthz", base));
  if (!health.ok) throw new Error(`/healthz answered ${health.status}`);
  console.log("healthz:", JSON.stringify(await health.json()));

  const client = new Client({ name: "bwdp-smoke", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", base)));
  try {
    const { tools } = await client.listTools();
    const { prompts } = await client.listPrompts();
    const { resources } = await client.listResources();
    console.log(`tools: ${tools.length}  prompts: ${prompts.length}  resources: ${resources.length}`);
    if (tools.length !== EXPECTED_TOOLS) throw new Error(`expected ${EXPECTED_TOOLS} tools, got ${tools.length}`);

    const result = await client.callTool({ name: "get_measure", arguments: { measures: ["own"], places: ["state"] } });
    const first = Array.isArray(result.content) ? result.content[0] : undefined;
    const text = first?.type === "text" ? first.text : "";
    if (result.isError === true || text === "") throw new Error("get_measure returned an error or no text");
    console.log("get_measure own/state:", text.split("\n")[0]);
    console.log("structuredContent present:", result.structuredContent !== undefined);
  } finally {
    await client.close();
  }
}

main(process.argv[2] ?? "http://localhost:3001").catch((error: unknown) => {
  console.error("SMOKE FAILED:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
