# System Architecture

## Architectural Style

TabMind follows **Hexagonal Architecture (Ports and Adapters)** to keep browser-independent business logic strictly separated from Chrome Extension APIs and UI frameworks.

```text
+-------------------------------------------------------------------+
|                        Chrome Browser                             |
|   chrome.tabs / chrome.tabGroups / chrome.storage / IndexedDB     |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                apps/chrome-extension (Adapters & UI)              |
|  - Background Service Worker (src/background/service-worker.ts)   |
|  - Popup UI (src/popup/App.tsx)                                   |
|  - Future Chrome Adapters (Phase 1+)                              |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|                packages/core (Browser-Independent Core)           |
|  - Domain Models: BrowserTab, Workspace, Classification,          |
|    UserPreferences                                                |
|  - Future Ports, Context, Classification, & Workspace Engines     |
+-------------------------------------------------------------------+
```

## Architectural Boundary Enforcement

`@tabmind/core` (`packages/core`) must never import or reference Chrome globals (`chrome.*`) or DOM APIs (`window`, `document`). This boundary is enforced at two levels:

1. **TypeScript**: `packages/core/tsconfig.json` sets `"types": []` and uses only `"ES2022"` in `lib`.
2. **ESLint**: `eslint.config.mjs` applies `no-restricted-globals: ["error", "chrome", "window", "document"]` to `packages/core/**/*.ts`.

## MVP Architecture Summary (Phases 0–8)

All MVP layers strictly follow Hexagonal Architecture:

- **`packages/core` (Browser-Independent Core):**
  - `domain/` (`models.ts`, `events.ts`, `context.ts`): Domain entities and URL safety guards.
  - `ports/` (`browser-adapter.ts`, `tab-state-store.ts`, `workspace-store.ts`, `logger.ts`): Pure interfaces decoupled from Chrome APIs.
  - `context/` (`url-normalizer.ts`, `domain-extractor.ts`, `keyword-extractor.ts`, `context-collector.ts`): Tracking-param stripping, `tldts` public-suffix parsing, keyword extraction, and bounded LRU cache.
  - `intelligence/` (`categories.ts`, `rules.ts`, `confidence.ts`, `classifier.ts`, `classification-service.ts`): Multi-signal deterministic classifier and confidence policy.
  - `workspace/` (`grouping-policy.ts`, `workspace-matcher.ts`, `workspace-manager.ts`, `workspace-engine.ts`, `group-reconciler.ts`, `workspace-coordinator.ts`): Hysteresis stability, cross-domain workspace matching, per-window Chrome tab group binding reconciliation, and serialized state coordination.
- **`apps/chrome-extension` (Adapters, Storage & UI):**
  - `browser/` (`chrome-adapter.ts`, `chrome-tabs.ts`, `chrome-tab-groups.ts`): Chrome Tabs + Tab Groups API adapter with echo suppression.
  - `storage/` (`database.ts`, `migrations.ts`, `chrome-tab-state-store.ts`, `repositories/`): IndexedDB workspace state store (with `chrome.storage.local` fallback) and `chrome.storage.local` preferences repository.
  - `background/` (`service-worker.ts`, `initialization.ts`, `event-handler.ts`): Synchronous MV3 listener registration, debounced event batching, and typed popup message handling.
  - `popup/` (`App.tsx`, `components/`): Minimal React UI for toggling automatic grouping, organizing open tabs, renaming workspaces, manually assigning/ungrouping tabs, excluding domains, and clearing local data.
