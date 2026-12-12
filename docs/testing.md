# Testing Strategy

## Test Runner

TabMind uses **Vitest** configured via `vitest.config.ts` at the repository root.

## Test Layers

### Phase 1 (Current)

- **Core Domain & Service Tests (`packages/core/tests/`):**
  - Restricted URL detection and basic hostname extraction (`events.test.ts`).
  - `InitializationService` live-tab reconciliation, stale tab cleanup, and concurrent-call deduplication (`initialization.test.ts`).
  - `TabEventProcessor` debouncing, coalescing, removal precedence, idempotency, window-scoped activation, and privacy-safe logging (`tab-event-processor.test.ts`).
- **Extension Adapter & Handler Tests (`apps/chrome-extension/tests/`):**
  - Manifest V3 structure, icon validation, and Phase 1 minimal permissions (`manifest.test.ts`).
  - `ChromeBrowserAdapter` and `mapChromeTabToBrowserTab` mapping for `pendingUrl`, restricted schemes, missing IDs, and `groupId` (`chrome-adapter.test.ts`).
  - `ChromeTabStateStore` persistence and corrupted-schema recovery (`chrome-tab-state-store.test.ts`).
  - `registerBrowserEventHandlers` listener registration, noise filtering, and disposal (`event-handler.test.ts`).

### Planned Test Layers (Phases 1–8)

- Unit tests for URL normalization, domain extraction, keyword extraction, rule classification, confidence scoring, and workspace hysteresis policy.
- Mocked Chrome adapter integration tests for tab lifecycle events, tab group reconciliation, and service worker restarts.
- Realistic manual browser verification scenarios in Google Chrome (10–100 tabs, pinned tabs, restricted pages, browser restart).

## Running Tests

```bash
npm test
```
