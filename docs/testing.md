# Testing Strategy

## Test Runner

TabMind uses **Vitest** configured via `vitest.config.ts` at the repository root.

## Test Layers

### MVP Test Suite (Phases 0–8)

- **Core Unit & Integration Tests (`packages/core/tests/`):**
  - `domain.test.ts`, `events.test.ts`, `initialization.test.ts`, `tab-event-processor.test.ts`: Domain contracts, restricted URLs, service worker state reconstruction, debouncing, and idempotency.
  - `url-normalizer.test.ts`, `domain-extractor.test.ts`, `keyword-extractor.test.ts`, `context-collector.test.ts`: URL canonicalization, `tldts` public-suffix parsing, keyword extraction, and LRU caching.
  - `confidence.test.ts`, `classifier.test.ts`: Multi-signal rule classification, same-domain context splits, `youtube.com` dynamic classification, and workspace hint boosts.
  - `workspace-engine.test.ts`: Cross-domain consolidation (`GitHub` + `Stripe` + `Stack Overflow` + `PostgreSQL`), pinned/excluded/manual overrides, and hysteresis stability.
  - `integration-scenarios.test.ts`: End-to-end `FakeChromeSimulator` covering all 15 Phase 8 reliability scenarios (single-topic, 3-topic split, duplicate URLs, pinned, closures, group deletion, manual moves/renames, browser/SW restarts, automation toggle, restricted pages) plus 10/30/50/100-tab multi-window batch scale tests.
- **Extension Adapter, Storage & Handler Tests (`apps/chrome-extension/tests/`):**
  - `manifest.test.ts`, `shared.test.ts`, `chrome-adapter.test.ts`, `chrome-tab-state-store.test.ts`, `event-handler.test.ts`, `repositories.test.ts`: MV3 manifest validation, Chrome Tabs/Tab Groups adapter + echo suppression, IndexedDB migrations + storage validation, and listener lifecycle.

### Planned Test Layers (Phases 1–8)

- Unit tests for URL normalization, domain extraction, keyword extraction, rule classification, confidence scoring, and workspace hysteresis policy.
- Mocked Chrome adapter integration tests for tab lifecycle events, tab group reconciliation, and service worker restarts.
- Realistic manual browser verification scenarios in Google Chrome (10–100 tabs, pinned tabs, restricted pages, browser restart).

## Running Tests

```bash
npm test
```
