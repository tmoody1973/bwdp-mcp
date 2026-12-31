/** The panels a host can draw in the chat: their addresses, their files and how they are served. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";

/** The version is the host's cache key: a change that breaks the panel's data gets a new address. */
export const VIEW_URIS = { "county-compare": "ui://bwdp/county-compare-v1.html" } as const;

export type ViewName = keyof typeof VIEW_URIS;
export type ViewHtml = Readonly<Record<ViewName, string>>;
export type ViewOptions = { views: ViewHtml; publicServerUrl: string | null };

const LABELS: Record<ViewName, { title: string; description: string }> = {
  "county-compare": { title: "County ranking panel", description: "The panel that draws a county ranking in the chat." },
};

function readView(dir: string, name: ViewName): string {
  const file = join(dir, `${name}.html`);
  try {
    return readFileSync(file, "utf8");
  } catch (cause) {
    throw new Error(`Cannot read the view file ${file}. Run pnpm build:views.`, { cause });
  }
}

/** Read once at start-up, so a missing build stops the server instead of failing a chat later. */
export const loadViews = (dir: string): ViewHtml => ({ "county-compare": readView(dir, "county-compare") });

/** Claude's format for a remote connector's view origin (TECH_SPEC 9.5). */
export function uiDomain(publicServerUrl: string | null): string | undefined {
  if (publicServerUrl === null) return undefined;
  return `${createHash("sha256").update(publicServerUrl).digest("hex").slice(0, 32)}.claudemcpcontent.com`;
}

export function registerViews(server: McpServer, { views, publicServerUrl }: ViewOptions): void {
  const domain = uiDomain(publicServerUrl);
  const ui = { prefersBorder: true, csp: {}, ...(domain !== undefined && { domain }) };
  for (const name of Object.keys(VIEW_URIS) as ViewName[]) {
    const uri = VIEW_URIS[name];
    registerAppResource(server, name, uri, LABELS[name], () =>
      ({ contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: views[name], _meta: { ui } }] }));
  }
}
