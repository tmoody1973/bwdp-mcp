---
paths:
  - "**/*.test.ts"
  - "tests/**"
---
- Parity tests compare against `tests/fixtures/site-D.json`, the committed extract of the site's data (cite-only tables reduced).
- Golden cases for `change`, `gap`, and `compare` live in `tests/golden-questions.yaml`. Add a case with every logic change.
- Live connectors are tested with recorded fixtures; CI never calls the network.
