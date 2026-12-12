# Privacy Architecture

TabMind is designed around **local-first processing** and **privacy by design**.

## Core Privacy Principles

1. **Local-only processing:** All tab metadata processing happens locally inside the browser extension. No backend, authentication, telemetry, or remote AI inference is used.
2. **Minimal data scope (v0.2):** TabMind inspects tab URL, title, domain, `openerTabId`, tab ID, and Chrome group ID. For ambiguous tabs below rule confidence (when enabled), TabMind extracts a short snippet of `<meta name="description">`, headings (`h1`/`h2`), and visible non-form text (`<main>`/`<article>`/`body`) while explicitly skipping `<input>`, `<textarea>`, `<select>`, `[contenteditable]`, and `[type="password"]`. Form values and passwords are never read or persisted.
3. **Minimal Chrome permissions:** v0.2 requests `tabs`, `storage`, `tabGroups`, `scripting` (with `http://*/*`, `https://*/*` for on-demand public snippet extraction on unclear tabs), and `offscreen` (to run local `Transformers.js` WASM/WebGPU inference outside the UI/SW threads). Model weights (`Xenova/all-MiniLM-L6-v2`) are fetched once from Hugging Face and cached locally; no browsing data is ever sent to a remote server.
4. **Safe logging & restricted schemes:** The extension logger (`apps/chrome-extension/src/shared/logger.ts`) and core services log only structural/aggregate metadata (`tabId`, `windowId`, counts) and never log raw tab URLs, page titles, or page snippets. Restricted schemes (`chrome://`, `about:`, `devtools://`, `chrome-extension://`, `file://`, etc.) are sanitized and never scripted.
5. **User control & deletion:** Via the popup UI, users can disable automatic grouping, exclude specific domains, manually assign/ungroup tabs, rename workspaces, and delete all local workspace data (`Clear local workspace data`).
