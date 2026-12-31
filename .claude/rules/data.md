---
paths:
  - "src/data/**"
  - "scripts/ingest/**"
---
- Every connector implements `SourceConnector` (`scripts/ingest/types.ts`) and is registered in `run.ts`.
- Validate with zod before writing. Write to `data/candidate/` first, never to `data/bwdp.json`.
- Update `data/sources.json` (`lastIngested`, `newestData`) in the same commit as the data change.
- A change larger than 5 times the margin of error, or any change in the reported period, needs a Linear issue before merge.
- Live sources are defined only in `src/live/registry.ts`.
