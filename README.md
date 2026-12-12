# TabMind

**Local-first, context-aware Chrome extension (Manifest V3) that automatically organizes browser tabs into meaningful task-level groups.**

> Current Status: **v0.2 — Hybrid Semantic AI & Page Context** (MVP + local `Transformers.js` `all-MiniLM-L6-v2` offscreen embeddings, safe public page snippet extraction, subdomain/path rules, and `openerTabId` context inheritance).

## Overview

TabMind is designed to understand what you are working on across different websites and group related tabs into stable workspaces using Chrome's native Tab Groups API—without sending browsing data to any remote server.

## Project Structure

```text
tabmind/
├── apps/
│   └── chrome-extension/   # Chrome MV3 extension (React popup + service worker + Vite)
├── packages/
│   └── core/               # Browser-independent domain models and core engine
├── docs/                   # Architecture, ADRs, privacy, development, testing, roadmap
├── package.json            # npm workspace root scripts and shared dev tooling
├── tsconfig.base.json      # Shared strict TypeScript compiler configuration
└── vitest.config.ts        # Workspace unit test configuration
```

## Quick Start

### Prerequisites

- Node.js 22+ (verified on v24.19.0)
- npm 10+ (verified on 11.17.0)
- Google Chrome (Desktop)

### Install, Test, and Build

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

The production extension bundle is emitted to:

```text
apps/chrome-extension/dist/
```

### Load in Google Chrome (Ubuntu)

1. Run `npm run build`.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked**.
5. Select `apps/chrome-extension/dist`.
6. Pin **TabMind** from the Extensions toolbar menu and click it to open the popup shell.

## Documentation

- [Architecture](docs/architecture.md)
- [Architectural Decisions](docs/decisions.md)
- [Privacy Design](docs/privacy.md)
- [Development Guide](docs/development.md)
- [Testing Strategy](docs/testing.md)
- [Roadmap](docs/roadmap.md)
