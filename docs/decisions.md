# Architectural Decision Records (ADRs)

## ADR-001: Monorepo with npm Workspaces (`packages/core` + `apps/chrome-extension`)

- **Status:** Accepted (Phase 0)
- **Context:** TabMind requires strict separation between browser-independent core logic and Chrome Extension adapters/UI, with long-term potential for native browser integration or reuse outside Chrome.
- **Decision:** Structure the repository using npm workspaces with `@tabmind/core` in `packages/core` and `@tabmind/chrome-extension` in `apps/chrome-extension`.
- **Alternatives Considered:** A single flat `src/` folder inside the extension root. Rejected because it makes enforcing zero Chrome/DOM imports in the core module harder over time.
- **Consequences:** Requires workspace-aware TypeScript project references and Vite resolution, while enabling compiler- and linter-enforced isolation of `@tabmind/core`.

## ADR-002: Multi-Entry Vite Build without External Extension Bundler Plugins

- **Status:** Accepted (Phase 0)
- **Context:** Manifest V3 Chrome extensions require separate build outputs for the React popup (`popup.html` + bundled assets), the background service worker (`background/service-worker.js`), and static `manifest.json` + icons.
- **Decision:** Configure Vite's native Rollup `input` and `output.entryFileNames` options directly in `apps/chrome-extension/vite.config.ts` with `public/` static assets, keeping `manifest.json` explicit and hand-maintained.
- **Alternatives Considered:** Adding third-party extension plugins such as `@crxjs/vite-plugin`. Rejected for MVP to minimize dependencies, avoid plugin version coupling with Vite 6, and maintain full deterministic control over `dist/` paths.
- **Consequences:** Extension developers run `vite build` (or `vite build --watch`) and load `apps/chrome-extension/dist` as an unpacked extension rather than using Vite's dev HTTP server.

## ADR-003: Strict TypeScript and Linter Boundary for Core Independence

- **Status:** Accepted (Phase 0)
- **Context:** Keeping the core engine independent of Chrome APIs is a primary architectural rule.
- **Decision:** Enable strict TypeScript compiler flags (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`) in `tsconfig.base.json`, omit `chrome` and `DOM` types from `packages/core/tsconfig.json`, and configure ESLint `no-restricted-globals` on `packages/core`.
- **Consequences:** Any accidental usage of `chrome`, `window`, or `document` in `@tabmind/core` fails both `npm run typecheck` and `npm run lint`.

## ADR-004: Minimal Permissions Strategy Across Phases

- **Status:** Updated (Phase 1)
- **Context:** TabMind follows privacy by design and minimal Chrome permissions. Phase 1 requires reading tab URLs/titles during `tabs.query` and `tabs.onUpdated` as well as persisting tracked tab state across MV3 service worker suspension.
- **Decision:** Request only `["tabs", "storage"]` in Phase 1 `manifest.json` (up from `[]` in Phase 0), and query active window focus via `chrome.tabs.query` + `chrome.windows.onFocusChanged` rather than adding extra permissions. `tabGroups` remains deferred until Phase 5.
- **Consequences:** Keeps permissions minimal while enabling reliable tab event tracking and state persistence.

## ADR-005: Debounced, Coalescing Event Processor & Storage-Backed Worker Reconstruction

- **Status:** Accepted (Phase 1)
- **Context:** Chrome Manifest V3 service workers can suspend when idle and fire rapid bursts of `tabs.onUpdated` events during page loads.
- **Decision:** Attach Chrome listeners synchronously at worker top-level evaluation, coalesce/debounce bursts in `TabEventProcessor` (150ms default window), compare incoming snapshots for idempotency, and reconstruct live state via `InitializationService` + `ChromeTabStateStore` (`chrome.storage.local`) rather than relying on permanent in-memory state.
- **Consequences:** Prevents redundant processing, survives worker suspension/restart cleanly, and decouples future classification/grouping from raw Chrome event callbacks.

## ADR-006: Public Suffix Domain Parsing via `tldts`

- **Status:** Accepted (Phase 2)
- **Context:** Splitting hostnames on the last two dot-separated segments misclassifies multi-part public suffixes (such as `bbc.co.uk` → `co.uk`) and breaks subdomain grouping.
- **Decision:** Add `tldts` (`MIT`, TypeScript-native, `tldts-core` only) to `@tabmind/core` for Mozilla Public Suffix List parsing inside `extractDomainInfo` / `extractRegistrableDomain`, with `allowPrivateDomains: false` and explicit `localhost`/IP handling.
- **Alternatives Considered:** Maintaining a custom hard-coded suffix list or naive `split('.').slice(-2)`. Rejected because custom lists drift and naive splitting fails on `.co.uk`, `.com.au`, etc.
- **Consequences:** Adds ~1 runtime dependency (`tldts` + `tldts-core`) inside `@tabmind/core` while keeping `@tabmind/core` 100% browser- and DOM-independent.

## ADR-007: Allow-Preservation URL Normalization & Bounded Context Cache

- **Status:** Accepted (Phase 2)
- **Context:** Tracking query parameters (`utm_*`, `fbclid`, `gclid`) create artificial URL differences, whereas blindly stripping all query strings or hashes destroys task context (such as YouTube `?v=`, search `?q=`, or SPA `#/` routes).
- **Decision:** Strip a curated blocklist of tracking/attribution parameters while preserving and sorting all other query parameters, preserving SPA `#/` hash routes, and caching computed `TabContext` in a bounded 500-entry LRU `Map` keyed by normalized URL and normalized title.
- **Consequences:** Related tabs remain distinguishable by task parameters while avoiding redundant text/URL processing and unbounded memory growth.

## ADR-008: Specificity-Precedence Multi-Signal Rule Classifier

- **Status:** Accepted (Phase 3)
- **Context:** Naive domain-to-category lookup tables misclassify multi-purpose domains (e.g., `aws.amazon.com` vs `amazon.com`, `docs.stripe.com` vs `dashboard.stripe.com`, `linkedin.com/jobs` vs `linkedin.com/learning`, `youtube.com` tutorials vs music).
- **Decision:** Group domain rules by specificity (`domain + subdomain + path` > `domain + subdomain/path` > `apex domain`) so only the highest-specificity match applies, assign a weak prior (`0.30`) to context-dependent platforms like `youtube.com` so title/URL keywords decide, apply a competing-category margin penalty, and boost matching `WorkspaceContextHint` categories.
- **Consequences:** Same-domain tabs with distinct contexts classify differently and reproducibly without requiring an LLM or remote API.

## ADR-009: Window-Scoped Chrome Group Bindings & Hysteresis Reassignment

- **Status:** Accepted (Phases 4–5)
- **Context:** Chrome tab groups belong to a single browser window (`chrome.tabs.group` rejects cross-window tab arrays), Chrome assigns new numeric `groupId` values on session restore, and noisy SPA title updates can otherwise bounce tabs between groups.
- **Decision:** Keep internal workspace IDs (`string`) separate from Chrome group IDs (`number`), bind `(workspaceId, windowId) -> chromeGroupId` in `WorkspaceGroupBinding`, re-link bindings by window + title on session restore, suppress self-initiated mutation echoes, and enforce a 2-observation hysteresis streak + confidence delta before moving an already-assigned tab.
- **Consequences:** Multi-window workspaces never throw cross-window errors, restarts do not duplicate groups, and manual overrides are never overwritten.

## ADR-010: Serialized `WorkspaceCoordinator` with IndexedDB + `chrome.storage.local`

- **Status:** Accepted (Phase 6)
- **Context:** Concurrent Chrome tab events, group events, and popup actions in an MV3 service worker can race on read-modify-write storage cycles.
- **Decision:** Serialize all workspace state mutations through `WorkspaceCoordinator.enqueueExclusive`, store structured workspace state and classification cache in IndexedDB (`tabmind_db` v1 with schema validation and migrations, plus `chrome.storage.local` fallback), and store `UserPreferences` in `chrome.storage.local`.
- **Consequences:** Prevents lost updates, survives service worker and browser restarts cleanly, and lets users clear all local workspace data on demand.

## ADR-011: Local Semantic Inference via Offscreen Document + Safe Public Snippet Fallback (v0.2)

- **Status:** Accepted (v0.2)
- **Context:** Generic domains (e.g., `airtable.com/.../form`) or unlisted platforms (`jobs.ashbyhq.com`, `academy.amd.com`, `master.dev/courses/...`) can lack sufficient literal rule signals in URL/title alone, while MV3 service workers cannot reliably spawn ONNX/WASM worker pools and full-page scraping poses privacy risks.
- **Decision:** Keep `@tabmind/core` independent behind `EmbeddingProvider` and `HybridClassifier`, run `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2`, WebGPU with single-threaded WASM fallback using bundled `dist/ort/` assets and `'wasm-unsafe-eval'`) inside a Chrome MV3 Offscreen Document (`offscreen.html`), apply domain-agnostic subdomain/path rules + `openerTabId` workspace inheritance, and read only non-input visible text snippets on demand when deterministic rules fall below the confidence threshold.
- **Consequences:** Ambiguous tabs are understood semantically 100% locally without leaking form inputs or sending browsing data to remote LLMs, while confident rule matches still execute with zero model overhead.
