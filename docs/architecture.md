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

## Current Phase 3 Scope

In Phase 3, the deterministic rule-based intelligence layer lives inside `@tabmind/core` (`packages/core/src/intelligence/`):

- **`categories.ts`:** Defines open string-based initial categories (`Development`, `Research`, `Education`, `Career`, `Shopping`, `Entertainment`, `Communication`, `Finance`, `Uncategorized`).
- **`rules.ts`:** Data-driven `DEFAULT_DOMAIN_RULES` (domain, subdomain, and path rules) and `DEFAULT_KEYWORD_RULES` (strong keywords, supporting keywords, path hints).
- **`confidence.ts`:** Confidence clamping and policy bands (`auto_group` ≥ `0.85`, `suggest_or_match` `0.60–0.84`, `ungrouped` < `0.60`).
- **`classifier.ts` (`Classifier` / `RuleClassifier`):** Specificity-aware domain matching (so `aws.amazon.com` and `linkedin.com/learning` override broad apex defaults), context-dependent platform scoring (`youtube.com`, `stripe.com`), keyword scoring, margin ambiguity penalty, and `WorkspaceContextHint` boosts.
- **`classification-service.ts` (`ClassificationService`):** Integrates `ContextCollector`, `RuleClassifier`, and `evaluateConfidence` into `TabEventProcessor` batch flushes with aggregate-only privacy-safe logging.
