# Testing Strategy

## Test Runner

TabMind uses **Vitest** configured via `vitest.config.ts` at the repository root.

## Test Layers

### Phase 0 (Current)

- **Core Domain Tests (`packages/core/tests/`):** Verify exported domain defaults and metadata constants.
- **Extension Configuration & Manifest Tests (`apps/chrome-extension/tests/`):**
  - Validate `public/manifest.json` conforms to Chrome Manifest V3 schema requirements (`manifest_version === 3`, valid entry paths, existing icon assets).
  - Verify shared logger and constants modules.
- **Build Artifact Verification:** Confirm `npm run build` produces `dist/manifest.json`, `dist/popup.html`, `dist/background/service-worker.js`, popup JS/CSS assets, and PNG icons.

### Planned Test Layers (Phases 1–8)

- Unit tests for URL normalization, domain extraction, keyword extraction, rule classification, confidence scoring, and workspace hysteresis policy.
- Mocked Chrome adapter integration tests for tab lifecycle events, tab group reconciliation, and service worker restarts.
- Realistic manual browser verification scenarios in Google Chrome (10–100 tabs, pinned tabs, restricted pages, browser restart).

## Running Tests

```bash
npm test
```
