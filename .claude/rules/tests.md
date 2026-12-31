---
paths:
  - "**/*.test.ts"
  - "tests/**"
---
- Parity tests compare against `data/raw/site-D.json`, the last extracted copy of the site's data.
- Golden cases for `change`, `gap`, and `compare` live in `tests/golden-questions.yaml`. Add a case with every logic change.
- Live connectors are tested with recorded fixtures; CI never calls the network.
