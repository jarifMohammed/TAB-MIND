import { describe, expect, it, vi } from 'vitest';
import {
  CLASSIFICATION_CATEGORIES,
  ClassificationService,
  cosineSimilarity,
  createEmptyWorkspaceState,
  DEFAULT_USER_PREFERENCES,
  HybridClassifier,
  isValidEmbeddingVector,
  RuleClassifier,
  WorkspaceEngine,
  type BrowserTab,
  type EmbeddingProvider,
} from '../src/index.js';

function makeTab(
  id: number,
  url: string,
  title: string,
  overrides: Partial<BrowserTab> = {},
): BrowserTab {
  return {
    id,
    windowId: 1,
    url,
    title,
    domain: '',
    pinned: false,
    active: false,
    ...overrides,
  };
}

describe('cosineSimilarity & vector validation', () => {
  it('computes accurate cosine similarity and rejects invalid vectors', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([Number.NaN, 1], [1, 1])).toBe(0);

    expect(isValidEmbeddingVector([])).toBe(false);
    expect(isValidEmbeddingVector([0.1, Number.POSITIVE_INFINITY])).toBe(false);
    expect(isValidEmbeddingVector([0.1, -0.2, 0.3])).toBe(true);
  });
});

describe('v0.2 Real-world URLs, Page Snippets, Opener Inheritance & HybridClassifier', () => {
  it('classifies ashbyhq jobs, amd academy, and master.dev/courses accurately', async () => {
    const classifier = new RuleClassifier();

    const ashby = await classifier.classify(
      makeTab(
        1,
        'https://jobs.ashbyhq.com/workos/5e650527-d8dd-413a-9cfb-d7d68143274b',
        'WorkOS — Software Engineer',
      ),
    );
    expect(ashby.category).toBe(CLASSIFICATION_CATEGORIES.CAREER);
    expect(ashby.confidence).toBeGreaterThanOrEqual(0.85);

    const amdAcademy = await classifier.classify(
      makeTab(2, 'https://academy.amd.com/#:cs166340', 'AMD Academy'),
    );
    expect(amdAcademy.category).toBe(CLASSIFICATION_CATEGORIES.EDUCATION);
    expect(amdAcademy.confidence).toBeGreaterThanOrEqual(0.85);

    const masterDevCourse = await classifier.classify(
      makeTab(
        3,
        'https://master.dev/courses/dev-tools-v4/lighthouse-reports-device-simulation/',
        'Lighthouse Reports & Device Simulation',
      ),
    );
    expect(masterDevCourse.category).toBe(CLASSIFICATION_CATEGORIES.EDUCATION);
    expect(masterDevCourse.confidence).toBeGreaterThanOrEqual(0.85);

    // Engine names Education workspaces "Courses" and consolidates both under Courses
    const engine = new WorkspaceEngine({ now: () => 100 });
    const state = createEmptyWorkspaceState(100);
    await engine.processTabs(
      [
        makeTab(
          1,
          'https://jobs.ashbyhq.com/workos/5e650527-d8dd-413a-9cfb-d7d68143274b',
          'WorkOS',
        ),
        makeTab(2, 'https://academy.amd.com/#:cs166340', 'AMD Academy'),
        makeTab(
          3,
          'https://master.dev/courses/dev-tools-v4/lighthouse-reports-device-simulation/',
          'Lighthouse Reports',
        ),
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );

    const names = Object.values(state.workspaces)
      .map((w) => w.name)
      .sort();
    expect(names).toEqual(['Career', 'Courses']);
    const coursesWs = Object.values(state.workspaces).find((w) => w.name === 'Courses');
    expect(coursesWs?.tabIds).toEqual([2, 3]);
  });

  it('inherits opener workspace for an ambiguous Airtable application form opened from a job tab', async () => {
    const engine = new WorkspaceEngine({ now: () => 200 });
    const state = createEmptyWorkspaceState(200);

    await engine.processTabs(
      [
        makeTab(
          10,
          'https://jobs.ashbyhq.com/workos/5e650527-d8dd-413a-9cfb-d7d68143274b',
          'WorkOS Role',
        ),
        makeTab(
          11,
          'https://airtable.com/appI91wOcp27EW2gi/pagW5Q8nqyGzNefQE/form',
          'Airtable Form',
          { openerTabId: 10 },
        ),
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );

    const careerWs = Object.values(state.workspaces).find((w) => w.name === 'Career');
    expect(careerWs?.tabIds).toEqual([10, 11]);
  });

  it('classifies singular /career paths (bjitgroup.com/career) as Career and does not pull YouTube Home into Courses', async () => {
    const classifier = new RuleClassifier();
    const bjit = await classifier.classify(
      makeTab(20, 'https://bjitgroup.com/career', 'BJIT Group — Watch Company Highlights Video'),
    );
    expect(bjit.category).toBe(CLASSIFICATION_CATEGORIES.CAREER);
    expect(bjit.confidence).toBeGreaterThanOrEqual(0.85);

    const engine = new WorkspaceEngine({ now: () => 300 });
    const state = createEmptyWorkspaceState(300);
    await engine.processTabs(
      [
        makeTab(21, 'https://academy.amd.com/#:cs166340', 'AMD Academy'),
        makeTab(22, 'https://www.youtube.com/', 'YouTube', { openerTabId: 21 }),
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );

    const coursesWs = Object.values(state.workspaces).find((w) => w.name === 'Courses');
    expect(coursesWs?.tabIds).toEqual([21]);
    expect(state.assignments[22]).toBeUndefined();
  });

  it('uses EmbeddingProvider + pageSnippet for unclear tabs while short-circuiting confident rules', async () => {
    const careerVec = [1, 0, 0, 0];
    const otherVec = [0, 1, 0, 0];

    const embedSpy = vi.fn((text: string) => {
      const lower = text.toLowerCase();
      if (
        lower.includes('job posting') ||
        lower.includes('candidate') ||
        lower.includes('resume') ||
        lower.includes('workos')
      ) {
        return Promise.resolve(careerVec);
      }
      return Promise.resolve(otherVec);
    });

    const provider: EmbeddingProvider = {
      embed: embedSpy,
    };

    const hybrid = new HybridClassifier({ embeddingProvider: provider });

    // Confident rule match short-circuits semantic model without calling embed()
    const github = await hybrid.classify(makeTab(1, 'https://github.com/org/repo', 'GitHub Repo'));
    expect(github.source).toBe('rule');
    expect(embedSpy).not.toHaveBeenCalled();

    // Ambiguous Airtable form enriched with page snippet gets classified via semantic AI
    const airtable = await hybrid.classify(
      makeTab(2, 'https://airtable.com/appI91wOcp27EW2gi/pagW5Q8nqyGzNefQE/form', 'Questionnaire', {
        pageSnippet:
          'Apply for Engineering Role | Please submit your resume and candidate details below',
      }),
    );
    expect(embedSpy).toHaveBeenCalled();
    expect(airtable.category).toBe(CLASSIFICATION_CATEGORIES.CAREER);
    expect(airtable.confidence).toBeGreaterThanOrEqual(0.85);
    expect(airtable.source).toBe('semantic');
  });

  it('falls back gracefully to rule results when embedding provider fails', async () => {
    const failingProvider: EmbeddingProvider = {
      embed: vi.fn().mockRejectedValue(new Error('Model offline')),
    };
    const hybrid = new HybridClassifier({ embeddingProvider: failingProvider });

    const res = await hybrid.classify(makeTab(1, 'https://example.org/unknown', 'Unknown Page'));
    expect(res.category).toBe(CLASSIFICATION_CATEGORIES.UNCATEGORIZED);
    expect(res.source).toBe('rule');
  });

  it('does not force generic company homepages (www.amd.com/en.html) into Career on weak semantic or snippet signals', async () => {
    // Orthogonal basis except AMD homepage has weak (0.28) cosine overlap with Career prototype
    // and existing Career workspace has higher (0.50) tech-keyword overlap.
    const provider: EmbeddingProvider = {
      embed: vi.fn((text: string) => {
        const lower = text.toLowerCase();
        if (lower.includes('amd.com') || lower.includes('together we advance')) {
          return Promise.resolve([0.28, 0.96, 0, 0]);
        }
        if (
          lower.includes('job posting') ||
          lower.includes('candidate') ||
          lower.includes('career')
        ) {
          return Promise.resolve([1, 0, 0, 0]);
        }
        return Promise.resolve([0, 0, 1, 0]);
      }),
    };

    const hybrid = new HybridClassifier({ embeddingProvider: provider });
    const amdHomeTab = makeTab(30, 'https://www.amd.com/en.html', 'AMD | together we advance_AI', {
      pageSnippet:
        'AMD delivers leadership high-performance computing and AI solutions | Explore Careers',
    });

    const directClassification = await hybrid.classify(amdHomeTab);
    expect(directClassification.confidence).toBeLessThan(0.85);

    const engine = new WorkspaceEngine({
      now: () => 400,
      classificationService: new ClassificationService({ classifier: hybrid }),
    });
    const state = createEmptyWorkspaceState(400);
    await engine.processTabs(
      [
        makeTab(
          31,
          'https://bjitgroup.com/career',
          'BJIT Group Careers — Software & AI Solutions',
          {
            pageSnippet: 'Engineering platform solutions and global software careers',
          },
        ),
        amdHomeTab,
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );

    const careerWs = Object.values(state.workspaces).find((w) => w.name === 'Career');
    expect(careerWs?.tabIds).toEqual([31]);
    expect(state.assignments[30]).toBeUndefined();
  });
});
