# Testing Strategy

## Test Runner

TabMind uses **Vitest** configured via `vitest.config.ts` at the repository root.

## Test Layers

### Phase 3 (Current)

- **Core Classification Tests (`packages/core/tests/`):**
  - `confidence.test.ts`: Confidence clamping/rounding and threshold policy mapping (`auto_group`, `suggest_or_match`, `ungrouped`).
  - `classifier.test.ts`: Representative MVP dataset across categories, same-domain context differentiation (`stripe.com`, `amazon.com`, `linkedin.com`), context-dependent `youtube.com` classification, `WorkspaceContextHint` cross-domain boosts, unknown/restricted fallback, and `ClassificationService` aggregate-only logging.

- **Core Context Collection Tests (`packages/core/tests/`):**
  - `url-normalizer.test.ts`: Tracking parameter removal, meaningful parameter preservation/sorting, default port/slash normalization, SPA `#/` preservation, and unsupported scheme exclusion.
  - `domain-extractor.test.ts`: Multi-part public suffixes (`.co.uk`, `.com.au`), apex/subdomain correlation (`docs.stripe.com` and `stripe.com`), `www` stripping, and `localhost`/IP handling.
  - `keyword-extractor.test.ts`: Unicode NFKC normalization, camelCase/snake/kebab splitting, stopword filtering, UUID/hash stripping, and title+URL keyword merging.
  - `context-collector.test.ts`: End-to-end `TabContext` collection, cache hits across tracking param variants, mutable metadata rebinding, LRU eviction, and restricted URL handling.
- **Extension Integration & Phase 1 Tests (`apps/chrome-extension/tests/`):**
  - Updated `chrome-adapter.test.ts` verifying `BrowserTab.domain` uses public-suffix registrable domains (`stripe.com`).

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
