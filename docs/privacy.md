# Privacy Architecture

TabMind is designed around **local-first processing** and **privacy by design**.

## Core Privacy Principles

1. **Local-only processing:** All tab metadata processing happens locally inside the browser extension. No backend, authentication, telemetry, or remote AI inference is used.
2. **Minimal data scope (MVP):** Future phases will inspect only tab URL, title, domain, tab ID, and Chrome group ID. Full page contents, passwords, and form inputs are never collected.
3. **Minimal Chrome permissions:** MVP requests only `tabs`, `storage`, and `tabGroups`. No host permissions (`<all_urls>`), `history`, `bookmarks`, or content scripts are used.
4. **Safe logging & restricted schemes:** The extension logger (`apps/chrome-extension/src/shared/logger.ts`) and core services log only structural/aggregate metadata (`tabId`, `windowId`, counts) and never log raw tab URLs or page titles. Restricted schemes (`chrome://`, `about:`, `devtools://`, `chrome-extension://`, `file://`, etc.) are sanitized and never stored with URLs or titles.
5. **User control & deletion:** Via the popup UI, users can disable automatic grouping, exclude specific domains, manually assign/ungroup tabs, rename workspaces, and delete all local workspace data (`Clear local workspace data`).
