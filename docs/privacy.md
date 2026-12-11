# Privacy Architecture

TabMind is designed around **local-first processing** and **privacy by design**.

## Core Privacy Principles

1. **Local-only processing:** All tab metadata processing happens locally inside the browser extension. No backend, authentication, telemetry, or remote AI inference is used.
2. **Minimal data scope (MVP):** Future phases will inspect only tab URL, title, domain, tab ID, and Chrome group ID. Full page contents, passwords, and form inputs are never collected.
3. **Minimal Chrome permissions:** Phase 0 requests zero host or API permissions. Permissions (`tabs`, `tabGroups`, `storage`) will be requested only as corresponding phases are implemented.
4. **Safe logging:** The extension logger (`apps/chrome-extension/src/shared/logger.ts`) is restricted to lifecycle and diagnostic messages and must never log tab URLs, page titles, or browsing history.
5. **User control:** Users will be able to pause automatic grouping, exclude domains, manually organize tabs, and clear local workspace data.
