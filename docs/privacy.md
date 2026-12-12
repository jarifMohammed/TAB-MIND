# Privacy Architecture

TabMind is designed around **local-first processing** and **privacy by design**.

## Core Privacy Principles

1. **Local-only processing:** All tab metadata processing happens locally inside the browser extension. No backend, authentication, telemetry, or remote AI inference is used.
2. **Minimal data scope (MVP):** Future phases will inspect only tab URL, title, domain, tab ID, and Chrome group ID. Full page contents, passwords, and form inputs are never collected.
3. **Minimal Chrome permissions:** Phase 1 requests only `tabs` (to read tab metadata and listen to tab lifecycle events) and `storage` (to persist tracked tab snapshots locally across service worker suspension). No host permissions (`<all_urls>`) or content scripts are used.
4. **Safe logging & restricted schemes:** The extension logger (`apps/chrome-extension/src/shared/logger.ts`) and core `TabEventProcessor` log only structural metadata (`tabId`, `windowId`, `status`, `restricted` flag, counts) and never log raw tab URLs or page titles. Restricted schemes (`chrome://`, `about:`, `devtools://`, `chrome-extension://`, `file://`, etc.) are sanitized and never stored with URLs or titles.
5. **User control:** Users will be able to pause automatic grouping, exclude domains, manually organize tabs, and clear local workspace data.
