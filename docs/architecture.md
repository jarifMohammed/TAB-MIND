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

## Current Phase 0 Scope

In Phase 0, only the workspace boundaries, shared domain types (`packages/core`), MV3 service worker shell, React popup shell, and multi-entry Vite build pipeline exist. Browser event listeners, context extraction, classification, workspace grouping, and persistence will be added incrementally in Phases 1–6.
