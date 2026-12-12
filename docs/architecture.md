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

## Current Phase 1 Scope

In Phase 1, the extension integrates with Chrome's tab and lifecycle APIs while preserving strict hexagonal boundaries:

- **Core Ports (`packages/core/src/ports/`):** `BrowserAdapter`, `TabStateStore`, `CoreLogger`.
- **Core Services (`packages/core/src/services/`):**
  - `InitializationService`: Reconstructs and reconciles live browser tabs against persisted `TabStateSnapshot` on startup, install, or worker wake-up.
  - `TabEventProcessor`: Debounces, coalesces, and idempotently batches tab/window events before persistence.
- **Chrome Adapters (`apps/chrome-extension/src/`):**
  - `ChromeBrowserAdapter` & `mapChromeTabToBrowserTab`: Safely map Chrome tabs, including `pendingUrl`, missing URLs, and restricted schemes (`chrome://`, `about:`, `devtools://`, etc.).
  - `ChromeTabStateStore`: Persists validated tab snapshots in `chrome.storage.local` to survive MV3 service worker suspension.
  - `registerBrowserEventHandlers`: Synchronously attaches `runtime.onInstalled`, `runtime.onStartup`, `tabs.onCreated`, `tabs.onUpdated`, `tabs.onActivated`, `tabs.onRemoved`, and `windows.onFocusChanged` at worker top-level evaluation.
