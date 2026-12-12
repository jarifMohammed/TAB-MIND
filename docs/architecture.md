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

## Current Phase 2 Scope

In Phase 2, browser-independent context extraction lives inside `@tabmind/core` (`packages/core/src/context/`):

- **`url-normalizer.ts` (`normalizeUrl`):** Canonicalizes HTTP/HTTPS URLs, strips default ports and marketing/tracking query parameters (`utm_*`, `fbclid`, `gclid`, `si`, etc.) while preserving meaningful paths, query params, and SPA `#/` routes, and excludes unsupported schemes.
- **`domain-extractor.ts` (`extractDomainInfo`, `extractRegistrableDomain`):** Uses Mozilla Public Suffix List parsing via `tldts` so multi-part suffixes (`.co.uk`, `.com.au`) and subdomains (`docs.stripe.com` → `stripe.com`) resolve accurately.
- **`keyword-extractor.ts`:** Applies Unicode NFKC normalization, camelCase/kebab/snake splitting, stopword filtering, and ID/hash stripping across titles and URL path segments.
- **`context-collector.ts` (`ContextCollector`):** Produces `TabContext` records with bounded LRU caching (default 500 entries) and integrates into the extension's `TabEventProcessor` batch hook without logging sensitive browsing metadata.
