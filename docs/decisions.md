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

## ADR-004: Minimal Permissions in Phase 0 Manifest V3

- **Status:** Accepted (Phase 0)
- **Context:** TabMind follows privacy by design and minimal Chrome permissions.
- **Decision:** Omit `tabs`, `tabGroups`, and `storage` permissions in Phase 0 while the extension is an empty shell. Permissions will be added incrementally only in the phases that require them.
- **Consequences:** Keeps the initial extension footprint minimal and verifiable in `chrome://extensions`.
