---
paths:
  - "src/server/**/*.ts"
---
- Use `registerAppTool` only when a view exists; otherwise `server.registerTool`.
- The first sentence of every tool description must stand alone, because models see it without the rest.
- Annotate read-only tools with `readOnlyHint: true` and `openWorldHint: true`.
- Return envelopes built by `src/server/envelope.ts`; do not hand-build `structuredContent`.
- View resource URIs are versioned (`ui://bwdp/<view>-v1.html`).
