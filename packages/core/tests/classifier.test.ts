import { describe, expect, it, vi } from 'vitest';
import {
  CLASSIFICATION_CATEGORIES,
  ClassificationService,
  RuleClassifier,
  type BrowserTab,
  type CoreLogger,
  type WorkspaceContextHint,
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

describe('RuleClassifier', () => {
  const classifier = new RuleClassifier();

  it('classifies representative MVP tabs accurately with calibrated confidence', async () => {
    const cases: Array<{
      tab: BrowserTab;
      expectedCategory: string;
      minConfidence: number;
    }> = [
      {
        tab: makeTab(
          1,
          'https://github.com/acme/payment-service/pull/42',
          'Fix webhook idempotency',
        ),
        expectedCategory: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(
          2,
          'https://stackoverflow.com/questions/12345/stripe-payment-intent',
          'Stripe PaymentIntent integration in Node.js',
        ),
        expectedCategory: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(
          3,
          'https://postgresql.org/docs/current/transaction-iso.html',
          'PostgreSQL: Documentation: Transaction Isolation',
        ),
        expectedCategory: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(
          4,
          'https://www.coursera.org/learn/machine-learning',
          'Machine Learning Specialization Course',
        ),
        expectedCategory: CLASSIFICATION_CATEGORIES.EDUCATION,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(
          5,
          'https://arxiv.org/abs/2401.00001',
          'Attention Is All You Need — Research Paper',
        ),
        expectedCategory: CLASSIFICATION_CATEGORIES.RESEARCH,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(6, 'https://mail.google.com/mail/u/0/#inbox', 'Inbox (3) - Gmail'),
        expectedCategory: CLASSIFICATION_CATEGORIES.COMMUNICATION,
        minConfidence: 0.85,
      },
      {
        tab: makeTab(7, 'https://www.fidelity.com/portfolio', 'Portfolio Positions & Balances'),
        expectedCategory: CLASSIFICATION_CATEGORIES.FINANCE,
        minConfidence: 0.85,
      },
    ];

    for (const testCase of cases) {
      const result = await classifier.classify(testCase.tab);
      expect(result.category).toBe(testCase.expectedCategory);
      expect(result.confidence).toBeGreaterThanOrEqual(testCase.minConfidence);
      expect(result.source).toBe('rule');
      expect(result.reason).toBeTruthy();
    }
  });

  it('distinguishes tabs on the same registrable domain based on subdomain, path, and title context', async () => {
    // Stripe: docs -> Development vs dashboard -> Finance
    const stripeDocs = await classifier.classify(
      makeTab(
        10,
        'https://docs.stripe.com/payments/payment-intents',
        'Stripe PaymentIntent API Docs',
      ),
    );
    const stripeBilling = await classifier.classify(
      makeTab(11, 'https://dashboard.stripe.com/invoices', 'Billing & Invoices — Stripe'),
    );
    expect(stripeDocs.category).toBe(CLASSIFICATION_CATEGORIES.DEVELOPMENT);
    expect(stripeDocs.confidence).toBeGreaterThanOrEqual(0.85);
    expect(stripeBilling.category).toBe(CLASSIFICATION_CATEGORIES.FINANCE);
    expect(stripeBilling.confidence).toBeGreaterThanOrEqual(0.85);

    // Amazon: retail -> Shopping vs AWS -> Development
    const amazonRetail = await classifier.classify(
      makeTab(12, 'https://www.amazon.com/dp/B09XYZ123', 'Mechanical Keyboard — Add to Cart'),
    );
    const amazonAws = await classifier.classify(
      makeTab(13, 'https://aws.amazon.com/rds/postgresql/', 'Amazon RDS for PostgreSQL'),
    );
    expect(amazonRetail.category).toBe(CLASSIFICATION_CATEGORIES.SHOPPING);
    expect(amazonAws.category).toBe(CLASSIFICATION_CATEGORIES.DEVELOPMENT);

    // LinkedIn: jobs -> Career vs learning -> Education vs messaging -> Communication
    const liJobs = await classifier.classify(
      makeTab(14, 'https://www.linkedin.com/jobs/view/999', 'Senior Backend Engineer Job'),
    );
    const liLearning = await classifier.classify(
      makeTab(
        15,
        'https://www.linkedin.com/learning/typescript-essential-training',
        'TypeScript Course',
      ),
    );
    const liMessages = await classifier.classify(
      makeTab(16, 'https://www.linkedin.com/messaging/thread/123', 'Messages — LinkedIn'),
    );
    expect(liJobs.category).toBe(CLASSIFICATION_CATEGORIES.CAREER);
    expect(liLearning.category).toBe(CLASSIFICATION_CATEGORIES.EDUCATION);
    expect(liMessages.category).toBe(CLASSIFICATION_CATEGORIES.COMMUNICATION);
  });

  it('classifies YouTube tabs dynamically using title context rather than domain alone', async () => {
    const ytMusic = await classifier.classify(
      makeTab(
        20,
        'https://www.youtube.com/watch?v=abc',
        'Lofi Hip Hop Radio - Beats Music Playlist',
      ),
    );
    const ytDev = await classifier.classify(
      makeTab(
        21,
        'https://www.youtube.com/watch?v=def',
        'TypeScript & PostgreSQL Backend API Programming',
      ),
    );
    const ytEdu = await classifier.classify(
      makeTab(
        22,
        'https://www.youtube.com/watch?v=ghi',
        'MIT University Distributed Systems Lecture 4',
      ),
    );
    const ytHome = await classifier.classify(makeTab(23, 'https://www.youtube.com/', 'YouTube'));

    expect(ytMusic.category).toBe(CLASSIFICATION_CATEGORIES.ENTERTAINMENT);
    expect(ytMusic.confidence).toBeGreaterThanOrEqual(0.85);

    expect(ytDev.category).toBe(CLASSIFICATION_CATEGORIES.DEVELOPMENT);
    expect(ytEdu.category).toBe(CLASSIFICATION_CATEGORIES.EDUCATION);

    // Generic YouTube home page should remain below the auto-group threshold (0.85)
    expect(ytHome.confidence).toBeLessThan(0.6);
  });

  it('incorporates existing workspace context hints for cross-domain task tabs', async () => {
    const workspaces: WorkspaceContextHint[] = [
      {
        id: 'ws-payment',
        name: 'Payment Integration',
        category: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
        keywords: ['payment', 'stripe', 'idempotency', 'postgresql', 'webhook'],
        domains: ['github.com', 'stripe.com'],
      },
    ];

    const blogTab = makeTab(
      30,
      'https://medium.com/@engineering/designing-idempotency-keys-for-stripe-webhooks',
      'Designing Idempotency Keys for Payment Webhooks',
    );

    const classified = await classifier.classify(blogTab, { existingWorkspaces: workspaces });

    expect(classified.category).toBe(CLASSIFICATION_CATEGORIES.DEVELOPMENT);
    expect(classified.workspaceId).toBe('ws-payment');
    expect(classified.confidence).toBeGreaterThanOrEqual(0.85);
    expect(classified.reason).toContain('workspace(Payment Integration)');
  });

  it('returns Uncategorized with zero confidence for unknown or restricted tabs', async () => {
    const unknown = await classifier.classify(
      makeTab(40, 'https://example.org/', 'Example Domain'),
    );
    expect(unknown.category).toBe(CLASSIFICATION_CATEGORIES.UNCATEGORIZED);
    expect(unknown.confidence).toBe(0);

    const restricted = await classifier.classify(
      makeTab(41, 'chrome://settings', 'Settings', { restricted: true }),
    );
    expect(restricted.category).toBe(CLASSIFICATION_CATEGORIES.UNCATEGORIZED);
    expect(restricted.confidence).toBe(0);
  });
});

describe('ClassificationService', () => {
  it('classifies batches, computes confidence policy actions, and logs only aggregate counts', async () => {
    const infoSpy = vi.fn();
    const logger: CoreLogger = {
      info: infoSpy,
      warn: vi.fn(),
      error: vi.fn(),
    };

    const service = new ClassificationService({ logger });
    const results = await service.classifyBatch([
      makeTab(1, 'https://github.com/org/secret-repo', 'Secret Payment Repo'),
      makeTab(2, 'https://example.org/', 'Example Domain'),
    ]);

    expect(results).toHaveLength(2);
    expect(results[0]?.action).toBe('auto_group');
    expect(results[1]?.action).toBe('ungrouped');

    const logOutput = infoSpy.mock.calls.flat().join('\n');
    expect(logOutput).toContain('classified count=2 autoGroup=1 suggest=0 ungrouped=1');
    expect(logOutput).not.toContain('secret-repo');
    expect(logOutput).not.toContain('Secret Payment Repo');
  });
});
