---
paths:
  - "src/views/**/*"
---
- Use `src/views/shared/app.ts`; never call `new App()` directly in a view.
- Charts are SVG bars in `shared/Bar.ts` (no JSX: views are plain TypeScript) with `role="img"` and an `aria-label` that lists the values.
- No external origins: no CDN scripts, fonts, images, or `fetch`. `ui.csp` stays `{}`.
- Test with the ext-apps `examples/basic-host` (run `npm start` in `examples/basic-host`, then open localhost:8080).
