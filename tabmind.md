# TabMind — Complete Product & Engineering Implementation Roadmap

**Document type:** Product Requirements + Technical Design + Implementation Plan  
**Project:** TabMind  
**Version:** 0.1 — Initial MVP Specification  
**Primary target:** Google Chrome Extension (Manifest V3)  
**Primary language:** TypeScript  
**Architecture:** Modular, Hexagonal Architecture (Ports and Adapters)  
**Intelligence strategy:** Local-first, rules initially, semantic embeddings later  
**Long-term vision:** A context-aware, intelligent tab-management experience that could eventually become a native browser capability.

---

# 1. Instructions to the AI Coding Agent

You are the lead software architect and implementation engineer responsible for building TabMind.

Your responsibility is not simply to generate code. You must design, implement, test, document, and progressively deliver a reliable browser extension.

Follow these rules:

1. Understand the complete specification before implementing.
2. Work incrementally. Do not generate the entire application in one enormous implementation.
3. Use TypeScript with strict type checking.
4. Apply clean architecture and separation of concerns.
5. Keep the core intelligence engine independent of Chrome APIs.
6. Do not introduce unnecessary dependencies or infrastructure.
7. Do not introduce a backend, authentication, or cloud services in the MVP.
8. Do not use an LLM for the initial classification engine.
9. Prioritize reliable browser behavior over sophisticated AI features.
10. Write unit tests for important business logic.
11. Never silently discard user-created groups or manual organization.
12. Do not automatically move tabs repeatedly because of small changes in classification.
13. Respect browser privacy and minimize permissions.
14. Document architectural decisions and important trade-offs.
15. After completing each phase, report what was implemented, what was tested, known limitations, and the next phase.

**Important:** Before writing code, inspect the available project environment and identify the installed Node.js, npm, and browser versions. Do not overwrite existing files without inspecting them.

# 2. Product Vision

## 2.1 What is TabMind?

TabMind is a local-first, context-aware browser tab organization system.

Its purpose is to automatically understand what a user is working on and organize browser tabs into meaningful groups.

Traditional tab management relies on users manually creating groups, naming them, moving tabs, and maintaining their organization.

TabMind should minimize or eliminate that manual work.

The system should understand relationships between tabs using:

- Website domain.
- Page title.
- URL structure.
- Relevant keywords.
- Browsing activity.
- Semantic similarity.
- Existing workspace context.
- User corrections and preferences.

The long-term objective is to make the browser understand the user's browsing context rather than requiring the user to organize everything manually.

## 2.2 Example scenario

A developer opens these websites:

| Website | Page context |
|---|---|
| GitHub | Payment service repository |
| Stripe | PaymentIntent documentation |
| Stack Overflow | Payment integration discussion |
| PostgreSQL | Transaction isolation documentation |
| YouTube | Music video |
| LinkedIn | Job search |

A traditional domain-based organizer might create groups based on GitHub, Stripe, Stack Overflow, and YouTube.

TabMind should recognize that the first four websites may belong to the same task.

Expected result:

**Workspace: Payment Integration**
- GitHub
- Stripe
- Stack Overflow
- PostgreSQL

**Workspace: Entertainment**
- YouTube

**Workspace: Career**
- LinkedIn

The main differentiator is task-level context understanding, not just domain categorization.

## 2.3 Product principles

1. Automatic by default.
2. Manual control remains available.
3. Local-first intelligence.
4. Privacy by design.
5. Stable and predictable grouping.
6. Minimal resource consumption.
7. Context-aware rather than domain-only classification.
8. Browser-independent core architecture.

# 3. Product Scope

## 3.1 MVP features

Implement these features first:

| Feature | Priority |
|---|---|
| Detect newly opened tabs | P0 |
| Detect tab navigation | P0 |
| Extract tab title and URL | P0 |
| Normalize URLs | P0 |
| Identify domains | P0 |
| Basic rule-based classification | P0 |
| Create native Chrome tab groups | P0 |
| Update existing tab groups | P0 |
| Persist workspace state | P0 |
| Restore state after browser restart | P0 |
| Prevent duplicate groups | P0 |
| Preserve manual overrides | P0 |
| Basic popup interface | P1 |
| Enable/disable automatic organization | P1 |
| Manual workspace assignment | P1 |
| Rename workspace | P1 |
| Semantic embeddings | P2 |
| Context-aware task clustering | P2 |
| Natural-language tab search | P3 |
| Advanced personalization | P3 |

Do not implement P2 and P3 features before the MVP is stable.

## 3.2 Explicitly excluded from MVP

Do not implement:

- User authentication.
- Cloud database.
- Subscription system.
- Multi-device synchronization.
- Browser history ingestion.
- Full-page scraping.
- Remote AI inference.
- Autonomous browsing.
- Browser replacement.
- Chromium fork.
- Complex analytics dashboard.

These features are outside the first release.

# 4. Technology Stack

## 4.1 Core application

| Technology | Purpose |
|---|---|
| TypeScript | Application language |
| React | Popup and future side panel |
| Vite | Build tooling |
| Chrome Manifest V3 | Extension platform |
| Chrome Tabs API | Tab management |
| Chrome Tab Groups API | Native tab grouping |
| Chrome Storage API | Persistent extension settings |
| IndexedDB | Structured local workspace data |
| Vitest | Unit testing |
| ESLint | Code quality |
| Prettier | Formatting |

## 4.2 Future intelligence stack

| Technology | Purpose |
|---|---|
| Transformers.js | Local inference |
| all-MiniLM-L6-v2 | Initial embedding model candidate |
| WebGPU | Potential hardware acceleration |
| WASM | Compatibility fallback |
| Cosine similarity | Semantic similarity calculation |

Do not assume WebGPU is available or fast on every device. Benchmark on supported hardware and retain a WASM fallback where feasible.

# 5. Architecture

## 5.1 Architectural approach

Use Hexagonal Architecture (Ports and Adapters).

The business logic should not depend directly on Chrome APIs.

The system should have three primary layers:

1. Domain and application core.
2. Infrastructure adapters.
3. User interface.

The intelligence engine should also be independently replaceable.

## 5.2 High-level architecture

```text
                  CHROME BROWSER
                        |
                        |
                 Chrome Extension
                        |
             Background Service Worker
                        |
                Browser Event Adapter
                        |
                Application Services
                        |
          +-------------+-------------+
          |             |             |
      Context       Workspace      Storage
     Collector       Engine        Repository
          |             |             |
          +-------------+-------------+
                        |
                Intelligence Engine
                        |
              +---------+---------+
              |                   |
          Rule Engine        Semantic Engine
          (MVP)              (Future)
              |                   |
              +---------+---------+
                        |
                 Classification
                        |
                 Grouping Policy
                        |
                 Browser Adapter
                        |
                Chrome Tab Groups
```

## 5.3 Important architectural requirement

The core application must never directly import:

- `chrome.tabs`
- `chrome.tabGroups`
- `chrome.storage`

Instead, define interfaces and implement Chrome-specific adapters.

Example:

```ts
export interface BrowserAdapter {
  getTabs(): Promise<BrowserTab[]>;

  createGroup(tabIds: number[]): Promise<string>;

  moveTab(
    tabId: number,
    groupId: string
  ): Promise<void>;

  updateGroup(
    groupId: string,
    options: GroupOptions
  ): Promise<void>;

  getGroup(groupId: string): Promise<BrowserGroup | null>;
}
```

The Chrome implementation will use the corresponding Chrome APIs.

Later, a different browser adapter or native Chromium integration can implement the same contract.

# 6. Project Structure

Use a modular structure that supports future expansion.

```text
tabmind/
│
├── apps/
│   └── chrome-extension/
│       │
│       ├── public/
│       │   └── manifest.json
│       │
│       ├── src/
│       │   │
│       │   ├── background/
│       │   │   ├── service-worker.ts
│       │   │   ├── event-handler.ts
│       │   │   └── initialization.ts
│       │   │
│       │   ├── browser/
│       │   │   ├── chrome-adapter.ts
│       │   │   ├── chrome-tabs.ts
│       │   │   └── chrome-tab-groups.ts
│       │   │
│       │   ├── context/
│       │   │   ├── context-collector.ts
│       │   │   ├── url-normalizer.ts
│       │   │   ├── domain-extractor.ts
│       │   │   └── keyword-extractor.ts
│       │   │
│       │   ├── intelligence/
│       │   │   ├── classifier.ts
│       │   │   ├── rules.ts
│       │   │   ├── similarity.ts
│       │   │   ├── confidence.ts
│       │   │   └── embedding-provider.ts
│       │   │
│       │   ├── workspace/
│       │   │   ├── workspace-engine.ts
│       │   │   ├── grouping-policy.ts
│       │   │   ├── workspace-manager.ts
│       │   │   └── workspace-matcher.ts
│       │   │
│       │   ├── storage/
│       │   │   ├── database.ts
│       │   │   ├── repositories/
│       │   │   └── migrations/
│       │   │
│       │   ├── popup/
│       │   │   ├── App.tsx
│       │   │   └── components/
│       │   │
│       │   ├── shared/
│       │   │   ├── constants.ts
│       │   │   └── logger.ts
│       │   │
│       │   └── main.tsx
│       │
│       ├── tests/
│       │
│       ├── package.json
│       └── vite.config.ts
│
├── packages/
│   └── core/
│       ├── src/
│       │   ├── domain/
│       │   ├── ports/
│       │   ├── services/
│       │   └── types/
│       └── package.json
│
├── docs/
│   ├── architecture.md
│   ├── decisions.md
│   ├── privacy.md
│   └── development.md
│
├── package.json
├── tsconfig.json
└── README.md
```

This structure can be adjusted if implementation reveals a simpler solution. Avoid creating empty abstractions without a concrete purpose.

# 7. Domain Models

Create strongly typed domain entities.

## 7.1 BrowserTab

```ts
export interface BrowserTab {
  id: number;
  url: string;
  title: string;
  domain: string;
  lastAccessed?: number;
  createdAt?: number;
  pinned: boolean;
  existingGroupId?: number;
}
```

Do not assume every browser tab has a URL or title. Handle undefined and restricted browser pages safely.

## 7.2 Workspace

```ts
export interface Workspace {
  id: string;
  name: string;
  category: string;

  tabIds: number[];

  description?: string;

  createdAt: number;
  updatedAt: number;

  color?: string;

  manuallyManaged: boolean;
}
```

## 7.3 Classification

```ts
export interface Classification {
  category: string;

  workspaceId?: string;

  confidence: number;

  source:
    | "rule"
    | "semantic"
    | "user";

  reason?: string;
}
```

## 7.4 User preferences

```ts
export interface UserPreferences {
  automaticGrouping: boolean;

  minimumConfidence: number;

  preserveManualGroups: boolean;

  allowSemanticClassification: boolean;

  excludedDomains: string[];
}
```

Keep configuration extensible without introducing unnecessary complexity.

# 8. Development Phases

Follow the phases in order.

## PHASE 0 — Environment and Project Initialization

### Objectives

Prepare the repository and build environment.

### Tasks

1. Inspect Node.js and npm versions.
2. Create the project repository.
3. Initialize TypeScript.
4. Set up React and Vite.
5. Configure ESLint and Prettier.
6. Configure Vitest.
7. Set up strict TypeScript rules.
8. Configure Vite for a multi-entry Chrome extension build.
9. Create a valid Manifest V3 file.
10. Create initial documentation.

Suggested commands:

```bash
mkdir tabmind
cd tabmind

npm create vite@latest . -- --template react-ts

npm install

npm install -D \
  @types/chrome \
  vitest \
  eslint \
  prettier
```

### Important build requirement

A standard Vite React build is not sufficient for a complete Chrome extension.

Configure Vite to build:

- Popup HTML and JavaScript.
- Background service worker as a separate entry.
- Any required extension assets.
- Correct manifest output.

Use a suitable multi-entry build configuration. Do not assume the development server can directly load as an extension.

### Deliverables

- Working repository.
- TypeScript configuration.
- Vite configuration.
- Manifest V3.
- Initial README.
- Successful production build.

### Acceptance criteria

The extension can be loaded through Chrome's `chrome://extensions` page with Developer Mode enabled.

No build errors or manifest errors.

---

## PHASE 1 — Browser Integration

### Objectives

Connect the extension to Chrome's tab management APIs.

### Tasks

1. Implement Chrome browser adapter.
2. Implement tab retrieval.
3. Listen for tab creation.
4. Listen for tab updates.
5. Listen for tab activation.
6. Listen for tab removal.
7. Listen for window changes where needed.
8. Handle browser startup.
9. Handle existing tabs during extension initialization.
10. Handle missing URLs and restricted pages.

Important Chrome events include:

```ts
chrome.tabs.onCreated
chrome.tabs.onUpdated
chrome.tabs.onActivated
chrome.tabs.onRemoved
chrome.runtime.onStartup
chrome.runtime.onInstalled
```

Do not perform expensive classification directly inside every event callback.

Use an event-processing layer with debouncing and batching.

### Service worker reliability

Manifest V3 service workers can be suspended when idle.

Therefore:

- Do not rely on in-memory state as permanent storage.
- Persist important workspace decisions.
- Reconstruct application state after worker startup.
- Make event handling idempotent.
- Prevent duplicate operations.
- Avoid keeping unnecessary long-running processes alive.

### Deliverables

- Browser adapter.
- Event handler.
- Initialization service.
- Logging for browser events.

### Acceptance criteria

Opening, navigating, activating, and closing tabs are detected correctly.

Restarting the service worker does not corrupt application state.

---

## PHASE 2 — Context Collection

### Objectives

Extract useful information from tabs without collecting unnecessary personal data.

### Initial data

Only collect:

- Tab URL.
- Tab title.
- Domain.
- Tab ID.
- Existing Chrome group ID.
- Basic tab state.

Do not read full page content.

Do not collect passwords, form contents, or sensitive page information.

### Tasks

1. Implement URL normalization.
2. Remove tracking query parameters where appropriate.
3. Extract registrable domains safely.
4. Handle subdomains.
5. Extract useful title keywords.
6. Normalize text.
7. Exclude unsupported protocols.
8. Cache previously processed context.

Use a public suffix-aware domain parser rather than assuming the final two hostname segments always represent a registrable domain.

Example:

```text
https://docs.stripe.com/payments
https://stripe.com/docs/payments
```

These should be recognized as belonging to the same broader domain context when appropriate.

### Important

URL normalization must not destroy meaningful URL paths or query parameters needed to distinguish different tasks.

### Deliverables

- Context collector.
- URL normalizer.
- Domain extractor.
- Keyword extractor.
- Unit tests.

### Acceptance criteria

The system can reliably normalize and extract information from ordinary HTTP and HTTPS tabs.

---

## PHASE 3 — Rule-Based Classification Engine

### Objectives

Create the first working intelligence engine without AI models.

### Initial categories

- Development
- Research
- Education
- Career
- Shopping
- Entertainment
- Communication
- Finance
- Uncategorized

These are initial suggestions, not permanent hard-coded product limitations.

### Classification inputs

Use:

- Domain.
- Page title.
- URL path.
- Keywords.
- Existing workspace information.

### Example rules

| Signal | Classification |
|---|---|
| github.com | Development |
| stackoverflow.com | Development |
| docs.stripe.com | Development / Finance |
| linkedin.com/jobs | Career |
| coursera.org | Education |
| youtube.com | Context-dependent |
| amazon.com | Shopping |

Do not rely on domain alone.

For example, YouTube can contain educational, entertainment, or technical content.

The title and URL path can improve classification.

### Suggested interface

```ts
export interface Classifier {
  classify(
    tab: BrowserTab
  ): Promise<Classification>;
}
```

### Confidence strategy

Use an initial confidence policy:

| Confidence | Behavior |
|---|---|
| 0.85–1.00 | Eligible for automatic grouping |
| 0.60–0.84 | Consider existing context or suggest |
| Below 0.60 | Leave ungrouped |

These are starting thresholds, not validated performance guarantees. Tune them using test cases.

### Deliverables

- Rule classifier.
- Classification service.
- Confidence scoring.
- Unit tests.

### Acceptance criteria

The engine produces predictable classification results for a representative test dataset.

It must not classify every tab from the same domain identically without considering context.

---

## PHASE 4 — Workspace Engine

### Objectives

Convert classification results into meaningful, stable workspaces.

This is the most important MVP component.

### Responsibilities

1. Find an existing matching workspace.
2. Determine whether a new workspace is necessary.
3. Add tabs to existing workspaces.
4. Prevent duplicate workspaces.
5. Avoid unnecessary movement.
6. Respect manually managed groups.
7. Maintain workspace metadata.
8. Handle tab closure.
9. Handle group deletion.
10. Reconcile stored state with actual Chrome state.

### Example

A user opens:

```text
GitHub - payment-service
Stripe - PaymentIntent docs
Stack Overflow - Stripe integration
PostgreSQL - Transactions
```

The engine should determine whether these tabs belong to an existing workspace or a new task.

The engine should not create four different groups simply because the domains differ.

### Grouping policy

Implement clear rules:

- Only group when confidence is sufficiently high.
- Prefer an existing matching workspace.
- Do not create a workspace for every new tab.
- Do not repeatedly move a tab between groups.
- Do not group pinned tabs automatically.
- Do not override a user's manual assignment.
- Do not automatically merge two established workspaces without strong evidence.
- Allow the user to exclude specific domains.

### Stability requirement

Once a tab is assigned to a workspace, small changes in its classification should not immediately move it.

Introduce a stability policy with hysteresis or a minimum evidence threshold for changing an existing assignment.

### Deliverables

- Workspace engine.
- Workspace matcher.
- Grouping policy.
- Workspace manager.
- Tests for edge cases.

### Acceptance criteria

Related tabs are assigned to consistent workspaces without constant reorganization.

---

## PHASE 5 — Chrome Tab Group Integration

### Objectives

Represent application workspaces using native Chrome tab groups.

### Tasks

1. Create native tab groups.
2. Assign tabs to groups.
3. Rename groups.
4. Update group colors.
5. Track Chrome group IDs.
6. Reconcile deleted groups.
7. Reconcile moved tabs.
8. Restore application state after browser restart.

Use Chrome's Tab Groups API rather than building a separate visual tab system.

### Important distinction

Maintain separate identifiers:

- Internal workspace ID.
- Chrome tab group ID.

Chrome group IDs should not be treated as permanent application identifiers.

### Deliverables

- Chrome tab group adapter.
- Workspace-to-browser-group mapping.
- Group reconciliation service.
- Integration tests.

### Acceptance criteria

Opening related tabs results in actual native Chrome tab groups.

Closing and reopening Chrome does not create duplicate groups or lose valid assignments.

---

## PHASE 6 — Persistence and State Management

### Objectives

Maintain stable workspace state across browser and service worker restarts.

### Storage strategy

Use:

- `chrome.storage.local` for settings and small application state.
- IndexedDB for structured workspace data if required.

Avoid introducing a remote database.

### Persist

- Workspace definitions.
- Internal workspace IDs.
- Chrome group mappings.
- User preferences.
- Manual overrides.
- Classification cache.
- Schema version.

### Tasks

1. Implement storage interfaces.
2. Implement repositories.
3. Add schema versioning.
4. Implement migrations.
5. Add recovery and reconciliation.
6. Handle invalid or stale records.
7. Test browser restart behavior.

### Acceptance criteria

The extension recovers its previous workspace organization without duplicating or losing data.

---

## PHASE 7 — Basic User Interface

### Objectives

Give users control without making manual organization necessary.

### Initial popup

Show:

- Automatic grouping enabled/disabled.
- Current workspaces.
- Number of tabs per workspace.
- Workspace names.
- Rename option.
- Manual assignment option.
- Excluded domains.
- Basic settings.

### UX principles

- Minimal interface.
- Clear visual hierarchy.
- Native Chrome behavior should remain familiar.
- Do not overwhelm users with configuration.
- Automatic grouping should be the default.
- Manual control should always be available.

### Future side panel

A side panel can eventually provide:

- Workspace descriptions.
- Context summaries.
- Tab search.
- Workspace history.
- Task switching.

Do not build the full side panel in the first release.

### Acceptance criteria

A user can enable or disable automatic grouping and manually correct a workspace assignment.

---

## PHASE 8 — Integration and Reliability Testing

### Objectives

Verify that the complete system works under realistic browser usage.

### Test scenarios

1. Open ten tabs about one topic.
2. Open ten tabs across three unrelated topics.
3. Open several pages from the same domain with different contexts.
4. Open duplicate URLs.
5. Open pinned tabs.
6. Navigate an existing tab to a different topic.
7. Close a tab inside a group.
8. Close an entire group.
9. Manually move a tab.
10. Rename a group manually.
11. Restart Chrome.
12. Restart the service worker.
13. Disable and re-enable the extension.
14. Open restricted browser pages.
15. Open many tabs rapidly.

### Performance tests

Measure:

- Classification latency.
- Group creation latency.
- CPU usage.
- Memory usage.
- Number of classification operations.
- Number of unnecessary tab movements.

Test with:

- 10 tabs.
- 30 tabs.
- 50 tabs.
- 100 tabs.

These are test sizes, not performance guarantees.

### Reliability requirements

- No infinite event loops.
- No duplicate group creation.
- No repeated classification of unchanged tabs without reason.
- No loss of manual overrides.
- No uncontrolled tab movement.
- No persistent service-worker state assumptions.

### Acceptance criteria

The extension remains stable during realistic tab usage and browser restarts.

---

# 9. Future AI Intelligence — Phase 2 of the Product

Do not begin this phase until the rule-based MVP is stable.

## 9.1 Why embeddings?

Rules can recognize obvious domains and keywords.

However, they struggle to understand relationships across different websites.

Consider:

- GitHub: payment-service repository.
- Stripe: payment documentation.
- PostgreSQL: transaction isolation.
- Stack Overflow: idempotency implementation.

These pages have different domains but share a common topic.

Semantic embeddings can represent their textual context as numerical vectors.

## 9.2 Model candidate

Start by evaluating:

`sentence-transformers/all-MiniLM-L6-v2`

A compatible Transformers.js model may be available as:

`Xenova/all-MiniLM-L6-v2`

Verify current model compatibility, licensing, and distribution before adoption.

Do not assume the model will run efficiently on all browsers or hardware.

## 9.3 Model execution

Preferred approach:

Run inference locally inside the browser extension.

Possible execution paths:

1. WebGPU.
2. WASM fallback.

Keep inference outside the popup UI thread, using an appropriate worker architecture.

Do not send browsing data to a remote inference API.

## 9.4 Embedding workflow

```text
Tab URL + Title
       |
       v
Text Normalization
       |
       v
Embedding Model
       |
       v
Vector Representation
       |
       v
Cosine Similarity
       |
       v
Workspace Matching
       |
       v
Confidence Policy
       |
       v
Grouping Decision
```

## 9.5 Embedding provider abstraction

```ts
export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
}
```

Implement the local model behind this interface.

The application should not depend directly on Transformers.js.

## 9.6 Similarity

Use cosine similarity:

```ts
function cosineSimilarity(
  a: number[],
  b: number[]
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (
    Math.sqrt(normA) * Math.sqrt(normB)
  );
}
```

Validate vector dimensions and finite values before comparison.

## 9.7 Hybrid intelligence

The eventual classifier should combine:

- Domain rules.
- Keyword matching.
- Semantic similarity.
- Existing workspace context.
- User corrections.
- Confidence scoring.

Do not replace deterministic rules with AI unnecessarily.

The objective is reliable organization, not maximum AI usage.

---

# 10. Privacy and Security Requirements

Privacy is a core product feature.

### Mandatory principles

1. Process tab metadata locally.
2. Do not transmit browsing information to a backend.
3. Do not collect full page contents in the MVP.
4. Do not collect passwords or form values.
5. Minimize Chrome permissions.
6. Provide an automatic organization toggle.
7. Provide domain exclusions.
8. Allow users to delete local workspace data.
9. Explain what information is stored.
10. Avoid unnecessary analytics or telemetry.

### Extension security

- Use Manifest V3.
- Avoid remote executable JavaScript.
- Avoid `eval`.
- Validate data read from storage.
- Avoid unsafe DOM injection.
- Keep permissions minimal.
- Do not expose sensitive browsing information in logs.

### Model security

When adding model downloads:

- Verify model source and version.
- Review model licenses.
- Cache model assets safely.
- Avoid dynamically executing downloaded code.
- Document the inference runtime and data flow.

Create `docs/privacy.md` documenting the privacy architecture.

---

# 11. User Experience and Product Behavior

The user should not need to configure workspaces manually before using TabMind.

### Desired experience

1. User installs TabMind.
2. User opens Chrome normally.
3. TabMind observes new tabs.
4. It extracts basic context.
5. It classifies the tabs.
6. It identifies existing workspace relationships.
7. It creates or updates groups.
8. The user continues working.

### Manual control

Users must be able to:

- Move tabs manually.
- Rename workspaces.
- Disable automation.
- Exclude websites.
- Correct incorrect assignments.

Manual actions should be treated as strong signals for future decisions.

Never fight the user for control of their browser.

# 12. Product Quality Metrics

Measure the following during beta testing.

| Metric | Purpose |
|---|---|
| Classification accuracy | Are tabs categorized correctly? |
| Grouping precision | Are grouped tabs actually related? |
| Incorrect movement rate | How often does automation move tabs incorrectly? |
| Manual correction rate | How frequently do users correct the system? |
| Processing latency | How quickly does it classify tabs? |
| Resource consumption | CPU and memory usage |
| Retention | Do users continue using it? |
| Manual organization reduction | How much work does it eliminate? |

The most important product metric should be:

**Manual tab-management actions eliminated per user per week.**

Do not optimize for the number of tabs grouped. Optimize for useful organization.

# 13. Suggested Development Timeline

This is a suggested sequence, not a fixed deadline.

| Phase | Estimated duration |
|---|---|
| Project initialization | 1 day |
| Browser integration | 1–2 days |
| Context extraction | 1–2 days |
| Rule-based classification | 2 days |
| Workspace engine | 2–3 days |
| Native Chrome grouping | 1–2 days |
| Persistence | 1–2 days |
| Basic UI | 1–2 days |
| Testing and stabilization | 3–5 days |

The first objective is a functional extension, not a polished commercial product.

# 14. Future Product Roadmap

After the MVP:

### Version 0.2 — Semantic Intelligence

- Local embeddings.
- Cross-domain task detection.
- Better workspace matching.
- Improved confidence scoring.
- User correction feedback.

### Version 0.3 — Context-Aware Workspaces

- Workspace descriptions.
- Task switching.
- Session restoration.
- Duplicate tab detection.
- Natural-language tab search.

### Version 0.4 — Personalization

- Learn from user corrections.
- Recognize recurring workflows.
- Better workspace naming.
- Adaptive grouping preferences.

### Version 1.0 — Public Beta

- Polished popup and side panel.
- Documentation.
- Privacy explanation.
- Performance benchmarks.
- User onboarding.
- Chrome Web Store preparation.

# 15. Long-Term Goal: Native Chrome Integration

The ultimate ambition is to make context-aware tab management a native Chrome capability.

An independent extension cannot directly modify Google's official Chrome browser.

Google would need to accept and implement any native integration proposal.

Therefore, build the product in a way that makes future integration technically possible.

### Keep these components independent:

- Domain models.
- Context extraction.
- Classification engine.
- Embedding provider.
- Workspace engine.
- Grouping policy.
- Storage interfaces.

### Future integration possibilities

1. Continue as a Chrome extension.
2. Open-source the core intelligence engine.
3. Build a Chromium proof of concept.
4. Contribute relevant changes to Chromium.
5. Demonstrate the product to the Chrome product team.
6. Explore licensing or commercial collaboration.

### Evidence to prepare before approaching Google

- Working extension.
- Product demo video.
- Architecture documentation.
- Privacy design.
- Performance benchmarks.
- Classification evaluation dataset.
- Real user feedback.
- Measurable reduction in manual tab organization.

Do not approach Google with only an idea. Build evidence first.

# 16. Required Documentation

Maintain these documents throughout development:

| File | Contents |
|---|---|
| README.md | Installation and project overview |
| architecture.md | System architecture |
| decisions.md | Architectural decision records |
| privacy.md | Data collection and privacy design |
| development.md | Local development instructions |
| testing.md | Test strategy and scenarios |
| roadmap.md | Completed and planned milestones |

Document important architectural decisions, including why an approach was chosen and what alternatives were rejected.

# 17. Definition of Done for MVP

The MVP is considered complete only when:

- [ ] The extension builds successfully.
- [ ] It loads in Chrome without errors.
- [ ] It detects newly opened tabs.
- [ ] It detects navigation.
- [ ] It extracts titles and URLs safely.
- [ ] It normalizes domains.
- [ ] It classifies tabs using rules.
- [ ] It recognizes related tabs across different websites when context supports it.
- [ ] It creates native Chrome tab groups.
- [ ] It updates existing groups.
- [ ] It avoids duplicate groups.
- [ ] It preserves manual assignments.
- [ ] It persists workspace data.
- [ ] It survives service-worker restarts.
- [ ] It survives browser restarts.
- [ ] It handles unsupported URLs.
- [ ] It has unit tests for core business logic.
- [ ] It has integration tests for browser behavior.
- [ ] It does not transmit browsing data to a remote server.
- [ ] It performs acceptably with 50 or more open tabs.

# 18. Immediate Execution Instructions

Start with Phase 0.

Do not implement all phases in one response.

For each phase:

1. Inspect the existing repository.
2. Explain the proposed implementation briefly.
3. Implement the phase.
4. Run the relevant tests.
5. Run the production build when applicable.
6. Fix discovered issues.
7. Update documentation.
8. Report completed work and remaining limitations.
9. Wait for approval before proceeding to the next major phase.

If you identify an architectural problem, explain it and propose a correction rather than blindly following the document.

Do not introduce a dependency, service, model, or infrastructure component without explaining why it is needed.

**First assignment: Build the initial TabMind repository, configure the Manifest V3 multi-entry Vite build, and make an empty but valid Chrome extension load successfully.**

The next assignment begins only after this first milestone is verified.

---

# Final Product Direction

TabMind should not become another extension that simply groups tabs by domain.

Its purpose is to understand the user's browsing activity at a task level and reduce the mental effort of managing browser tabs.

The product should be:

- Automatic.
- Context-aware.
- Local-first.
- Lightweight.
- Predictable.
- User-controlled.
- Architecturally independent of any single browser.

