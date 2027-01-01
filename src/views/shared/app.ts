/** What every panel shares: the link to the chat app, the host's look, and the states with nothing to draw. */
import {
  App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables, type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { Envelope } from "../../core/types.js";
import { el } from "./dom.js";

export type ViewCtx = {
  displayMode: "inline" | "fullscreen";
  /** What this host can do. A control for something it cannot is not drawn. */
  canFullscreen: boolean; canOpen: boolean; canSay: boolean; canCall: boolean;
  requestFullscreen(): Promise<void>;
  say(text: string): Promise<void>;
  open(url: string): Promise<void>;
  /** Calls the panel's own tool. Rejects when the tool refuses or the host cannot reach it. */
  callTool(args: Record<string, unknown>): Promise<Envelope>;
  /** Draws a new answer in place of the one on screen. */
  show(env: Envelope): void;
};

export type Handlers = {
  tool: string;
  skeleton(root: HTMLElement): void;
  render(root: HTMLElement, env: Envelope, ctx: ViewCtx): void;
};

export type HostApp = Pick<App,
  | "connect" | "callServerTool" | "sendMessage" | "openLink" | "requestDisplayMode" | "getHostContext"
  | "getHostCapabilities" | "ontoolinput" | "ontoolresult" | "ontoolcancelled" | "onhostcontextchanged">;

export const RESULT_TIMEOUT_MS = 20_000;

const NO_RESULT = "No result arrived. See the written answer in the chat.";
const CANCELLED = "This request was cancelled.";
const BROKEN = "This panel could not be drawn. See the written answer in the chat.";

const isEnvelope = (value: unknown): value is Envelope =>
  typeof value === "object" && value !== null && "headline" in value && "view" in value;

type Result = Awaited<ReturnType<App["callServerTool"]>>;

const firstText = ({ content }: Result): string => {
  const [block] = content ?? [];
  return block?.type === "text" ? block.text : "";
};

const newApp = (name: string): HostApp =>
  new App({ name: `BWDP ${name}`, version: "1" }, { availableDisplayModes: ["inline", "fullscreen"] });

export function createView(name: string, handlers: Handlers, app: HostApp = newApp(name)): void {
  const root = document.getElementById("app");
  if (!root) return;
  let host: McpUiHostContext = {};
  let current: Envelope | null = null;

  const message = (text: string) => root.replaceChildren(el("p", { class: "notice", role: "status", text }));
  const draw = () => {
    if (!current) return;
    try {
      handlers.render(root, current, context());
    } catch (error) {
      console.error(error);
      message(BROKEN);
    }
  };

  function apply(next: McpUiHostContext): void {
    host = { ...host, ...next };
    if (next.theme) applyDocumentTheme(next.theme);
    if (next.styles?.variables) applyHostStyleVariables(next.styles.variables);
    if (next.styles?.css?.fonts) applyHostFonts(next.styles.css.fonts);
    const insets = next.safeAreaInsets;
    if (insets) root!.style.padding = `${insets.top}px ${insets.right}px ${insets.bottom}px ${insets.left}px`;
  }

  function context(): ViewCtx {
    const can = app.getHostCapabilities() ?? {};
    return {
      displayMode: host.displayMode === "fullscreen" ? "fullscreen" : "inline",
      canFullscreen: host.availableDisplayModes?.includes("fullscreen") === true,
      canOpen: can.openLinks !== undefined,
      canSay: can.message !== undefined,
      canCall: can.serverTools !== undefined,
      async requestFullscreen() {
        const { mode } = await app.requestDisplayMode({ mode: "fullscreen" });
        apply({ displayMode: mode });
        draw();
      },
      async say(text) {
        const { isError } = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
        if (isError) throw new Error("The host did not take the message");
      },
      async open(url) {
        if (URL.parse(url)?.protocol !== "https:") throw new Error("Only https links are opened");
        const { isError } = await app.openLink({ url });
        if (isError) throw new Error("The host did not open the link");
      },
      async callTool(args) {
        const result = await app.callServerTool({ name: handlers.tool, arguments: args });
        if (result.isError || !isEnvelope(result.structuredContent)) throw new Error(firstText(result) || "Call failed");
        return result.structuredContent;
      },
      show(env) {
        current = env;
        draw();
      },
    };
  }

  handlers.skeleton(root);
  const timer = setTimeout(() => message(NO_RESULT), RESULT_TIMEOUT_MS);
  // Every handler is set before connect(), or the first result is missed.
  app.ontoolinput = () => { if (!current) handlers.skeleton(root); };
  app.ontoolresult = (result) => {
    clearTimeout(timer);
    if (!isEnvelope(result.structuredContent)) return void message(firstText(result) || BROKEN);
    current = result.structuredContent;
    draw();
  };
  app.ontoolcancelled = () => {
    if (current) return;
    clearTimeout(timer);
    message(CANCELLED);
  };
  app.onhostcontextchanged = (next) => {
    apply(next);
    draw();
  };
  app.connect().then(() => {
    apply(app.getHostContext() ?? {});
    draw();
  }).catch((error: unknown) => {
    console.error(error);
    clearTimeout(timer);
    message(BROKEN);
  });
}
