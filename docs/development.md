# Local Development Guide

## Prerequisites

- **Node.js:** v22+ (tested with v24.19.0)
- **npm:** v10+ (tested with 11.17.0)
- **Browser:** Google Chrome on Linux/Ubuntu, macOS, or Windows

## Setup

```bash
npm install
```

## Common Commands

| Command                                             | Purpose                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run build`                                     | Type-check/build `@tabmind/core` and build the extension bundle into `apps/chrome-extension/dist` |
| `npm run dev --workspace=@tabmind/chrome-extension` | Rebuild extension in watch mode on file changes                                                   |
| `npm run typecheck`                                 | Run strict TypeScript type checking across all workspaces                                         |
| `npm run lint`                                      | Run ESLint across all packages and extension files                                                |
| `npm run format`                                    | Format files with Prettier                                                                        |
| `npm run format:check`                              | Verify Prettier formatting                                                                        |
| `npm test`                                          | Run Vitest unit tests                                                                             |

## Loading in Google Chrome (Ubuntu)

1. Build the extension:
   ```bash
   npm run build
   ```
2. Launch Google Chrome and open `chrome://extensions`.
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked**.
5. Navigate to `<repo>/apps/chrome-extension/dist` and click **Open**.
6. Verify **TabMind 0.1.0** appears with no errors and no service worker registration issues.
7. Click the TabMind toolbar icon to verify the popup renders.

## Reloading After Changes

When rebuilding with `npm run build` (or `npm run dev`), click the **Reload** icon on the TabMind card in `chrome://extensions` to pick up service worker and manifest updates.
