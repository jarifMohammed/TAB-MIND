import { CLASSIFICATION_CATEGORIES } from './categories.js';

export interface DomainRule {
  /** Exact registrable domain (e.g. "github.com", "stripe.com") */
  domain: string;
  /** Optional subdomain match (e.g. "docs", "aws", "scholar", "mail") */
  subdomainPrefix?: string;
  /** Optional URL path prefix match (e.g. "/jobs", "/learning", "/r/programming") */
  pathPrefix?: string;
  /** Target category when rule matches */
  category: string;
  /** Additive evidence score (typically 0.25–0.90) */
  weight: number;
  /** Optional human-readable signal description */
  label?: string;
}

export interface KeywordRuleSet {
  category: string;
  /** Strong domain-independent keywords (+0.26 each, capped) */
  strongKeywords: readonly string[];
  /** Supporting keywords (+0.14 each, capped) */
  supportingKeywords: readonly string[];
  /** Path-segment hints (+0.22 when present in URL path) */
  pathHints: readonly string[];
}

const C = CLASSIFICATION_CATEGORIES;

/**
 * Context-aware domain, subdomain, and path rules.
 * More specific rules (subdomain + path) carry higher weights than broad domain defaults,
 * and context-dependent platforms (YouTube, Reddit, Medium, Google) avoid rigid fixed priors.
 */
export const DEFAULT_DOMAIN_RULES: readonly DomainRule[] = [
  // Development
  { domain: 'github.com', category: C.DEVELOPMENT, weight: 0.86, label: 'github.com' },
  { domain: 'gitlab.com', category: C.DEVELOPMENT, weight: 0.86, label: 'gitlab.com' },
  { domain: 'bitbucket.org', category: C.DEVELOPMENT, weight: 0.86, label: 'bitbucket.org' },
  {
    domain: 'stackoverflow.com',
    category: C.DEVELOPMENT,
    weight: 0.86,
    label: 'stackoverflow.com',
  },
  {
    domain: 'stackexchange.com',
    category: C.DEVELOPMENT,
    weight: 0.72,
    label: 'stackexchange.com',
  },
  { domain: 'npmjs.com', category: C.DEVELOPMENT, weight: 0.85, label: 'npmjs.com' },
  { domain: 'pypi.org', category: C.DEVELOPMENT, weight: 0.85, label: 'pypi.org' },
  { domain: 'crates.io', category: C.DEVELOPMENT, weight: 0.85, label: 'crates.io' },
  {
    domain: 'mozilla.org',
    subdomainPrefix: 'developer',
    category: C.DEVELOPMENT,
    weight: 0.88,
    label: 'developer.mozilla.org',
  },
  { domain: 'postgresql.org', category: C.DEVELOPMENT, weight: 0.86, label: 'postgresql.org' },
  {
    domain: 'typescriptlang.org',
    category: C.DEVELOPMENT,
    weight: 0.88,
    label: 'typescriptlang.org',
  },
  { domain: 'react.dev', category: C.DEVELOPMENT, weight: 0.88, label: 'react.dev' },
  { domain: 'vite.dev', category: C.DEVELOPMENT, weight: 0.88, label: 'vite.dev' },
  { domain: 'docker.com', category: C.DEVELOPMENT, weight: 0.82, label: 'docker.com' },
  { domain: 'kubernetes.io', category: C.DEVELOPMENT, weight: 0.86, label: 'kubernetes.io' },
  { domain: 'localhost', category: C.DEVELOPMENT, weight: 0.72, label: 'localhost' },
  { domain: '127.0.0.1', category: C.DEVELOPMENT, weight: 0.72, label: 'loopback' },

  // Stripe: context-split between developer docs and billing/finance dashboard
  {
    domain: 'stripe.com',
    subdomainPrefix: 'docs',
    category: C.DEVELOPMENT,
    weight: 0.82,
    label: 'docs.stripe.com',
  },
  {
    domain: 'stripe.com',
    pathPrefix: '/docs',
    category: C.DEVELOPMENT,
    weight: 0.82,
    label: 'stripe.com/docs',
  },
  {
    domain: 'stripe.com',
    subdomainPrefix: 'dashboard',
    category: C.FINANCE,
    weight: 0.82,
    label: 'dashboard.stripe.com',
  },
  {
    domain: 'stripe.com',
    pathPrefix: '/pricing',
    category: C.FINANCE,
    weight: 0.65,
    label: 'stripe.com/pricing',
  },

  // Amazon: AWS console/docs vs retail shopping
  {
    domain: 'amazon.com',
    subdomainPrefix: 'aws',
    category: C.DEVELOPMENT,
    weight: 0.84,
    label: 'aws.amazon.com',
  },
  {
    domain: 'amazon.com',
    subdomainPrefix: 'docs.aws',
    category: C.DEVELOPMENT,
    weight: 0.88,
    label: 'docs.aws.amazon.com',
  },
  {
    domain: 'amazon.com',
    subdomainPrefix: 'console.aws',
    category: C.DEVELOPMENT,
    weight: 0.86,
    label: 'console.aws.amazon.com',
  },
  { domain: 'amazon.com', category: C.SHOPPING, weight: 0.86, label: 'amazon.com' },

  // LinkedIn: context-split across Career, Education, and Communication
  {
    domain: 'linkedin.com',
    pathPrefix: '/jobs',
    category: C.CAREER,
    weight: 0.9,
    label: 'linkedin.com/jobs',
  },
  {
    domain: 'linkedin.com',
    pathPrefix: '/learning',
    category: C.EDUCATION,
    weight: 0.9,
    label: 'linkedin.com/learning',
  },
  {
    domain: 'linkedin.com',
    pathPrefix: '/messaging',
    category: C.COMMUNICATION,
    weight: 0.86,
    label: 'linkedin.com/messaging',
  },
  {
    domain: 'linkedin.com',
    pathPrefix: '/in/',
    category: C.CAREER,
    weight: 0.72,
    label: 'linkedin.com/in',
  },
  { domain: 'linkedin.com', category: C.CAREER, weight: 0.68, label: 'linkedin.com' },

  // Career
  { domain: 'indeed.com', category: C.CAREER, weight: 0.88, label: 'indeed.com' },
  { domain: 'glassdoor.com', category: C.CAREER, weight: 0.86, label: 'glassdoor.com' },
  { domain: 'greenhouse.io', category: C.CAREER, weight: 0.86, label: 'greenhouse.io' },
  { domain: 'lever.co', category: C.CAREER, weight: 0.86, label: 'lever.co' },
  { domain: 'ashbyhq.com', category: C.CAREER, weight: 0.88, label: 'ashbyhq.com' },
  { domain: 'workable.com', category: C.CAREER, weight: 0.86, label: 'workable.com' },
  { domain: 'smartrecruiters.com', category: C.CAREER, weight: 0.86, label: 'smartrecruiters.com' },
  { domain: 'myworkdayjobs.com', category: C.CAREER, weight: 0.88, label: 'myworkdayjobs.com' },
  { domain: 'wellfound.com', category: C.CAREER, weight: 0.86, label: 'wellfound.com' },
  { domain: 'levels.fyi', category: C.CAREER, weight: 0.85, label: 'levels.fyi' },

  // Research
  { domain: 'arxiv.org', category: C.RESEARCH, weight: 0.92, label: 'arxiv.org' },
  {
    domain: 'google.com',
    subdomainPrefix: 'scholar',
    category: C.RESEARCH,
    weight: 0.9,
    label: 'scholar.google.com',
  },
  {
    domain: 'nih.gov',
    subdomainPrefix: 'pubmed.ncbi.nlm',
    category: C.RESEARCH,
    weight: 0.92,
    label: 'pubmed',
  },
  { domain: 'nih.gov', category: C.RESEARCH, weight: 0.8, label: 'nih.gov' },
  { domain: 'wikipedia.org', category: C.RESEARCH, weight: 0.76, label: 'wikipedia.org' },
  { domain: 'ietf.org', category: C.RESEARCH, weight: 0.8, label: 'ietf.org' },

  // Education / Courses
  { domain: 'coursera.org', category: C.EDUCATION, weight: 0.9, label: 'coursera.org' },
  { domain: 'edx.org', category: C.EDUCATION, weight: 0.9, label: 'edx.org' },
  { domain: 'udemy.com', category: C.EDUCATION, weight: 0.88, label: 'udemy.com' },
  { domain: 'khanacademy.org', category: C.EDUCATION, weight: 0.9, label: 'khanacademy.org' },
  {
    domain: 'frontendmasters.com',
    category: C.EDUCATION,
    weight: 0.9,
    label: 'frontendmasters.com',
  },
  { domain: 'egghead.io', category: C.EDUCATION, weight: 0.88, label: 'egghead.io' },
  { domain: 'pluralsight.com', category: C.EDUCATION, weight: 0.88, label: 'pluralsight.com' },
  { domain: 'codecademy.com', category: C.EDUCATION, weight: 0.88, label: 'codecademy.com' },
  { domain: 'teachable.com', category: C.EDUCATION, weight: 0.86, label: 'teachable.com' },
  {
    domain: 'mit.edu',
    subdomainPrefix: 'ocw',
    category: C.EDUCATION,
    weight: 0.92,
    label: 'ocw.mit.edu',
  },

  // Shopping
  { domain: 'ebay.com', category: C.SHOPPING, weight: 0.88, label: 'ebay.com' },
  { domain: 'etsy.com', category: C.SHOPPING, weight: 0.88, label: 'etsy.com' },
  { domain: 'bestbuy.com', category: C.SHOPPING, weight: 0.88, label: 'bestbuy.com' },
  { domain: 'walmart.com', category: C.SHOPPING, weight: 0.86, label: 'walmart.com' },
  { domain: 'target.com', category: C.SHOPPING, weight: 0.86, label: 'target.com' },

  // Entertainment (non-YouTube platforms; YouTube stays weak so context decides)
  { domain: 'netflix.com', category: C.ENTERTAINMENT, weight: 0.92, label: 'netflix.com' },
  { domain: 'spotify.com', category: C.ENTERTAINMENT, weight: 0.9, label: 'spotify.com' },
  { domain: 'twitch.tv', category: C.ENTERTAINMENT, weight: 0.85, label: 'twitch.tv' },
  { domain: 'imdb.com', category: C.ENTERTAINMENT, weight: 0.86, label: 'imdb.com' },
  {
    domain: 'youtube.com',
    pathPrefix: '/shorts',
    category: C.ENTERTAINMENT,
    weight: 0.72,
    label: 'youtube.com/shorts',
  },
  {
    domain: 'youtube.com',
    category: C.ENTERTAINMENT,
    weight: 0.3,
    label: 'youtube.com (weak prior)',
  },

  // Communication
  {
    domain: 'google.com',
    subdomainPrefix: 'mail',
    category: C.COMMUNICATION,
    weight: 0.92,
    label: 'mail.google.com',
  },
  {
    domain: 'google.com',
    subdomainPrefix: 'meet',
    category: C.COMMUNICATION,
    weight: 0.9,
    label: 'meet.google.com',
  },
  { domain: 'slack.com', category: C.COMMUNICATION, weight: 0.9, label: 'slack.com' },
  { domain: 'discord.com', category: C.COMMUNICATION, weight: 0.86, label: 'discord.com' },
  { domain: 'zoom.us', category: C.COMMUNICATION, weight: 0.9, label: 'zoom.us' },
  {
    domain: 'proton.me',
    subdomainPrefix: 'mail',
    category: C.COMMUNICATION,
    weight: 0.9,
    label: 'mail.proton.me',
  },

  // Finance
  { domain: 'paypal.com', category: C.FINANCE, weight: 0.88, label: 'paypal.com' },
  { domain: 'wise.com', category: C.FINANCE, weight: 0.88, label: 'wise.com' },
  { domain: 'chase.com', category: C.FINANCE, weight: 0.9, label: 'chase.com' },
  { domain: 'fidelity.com', category: C.FINANCE, weight: 0.9, label: 'fidelity.com' },
  {
    domain: 'yahoo.com',
    subdomainPrefix: 'finance',
    category: C.FINANCE,
    weight: 0.88,
    label: 'finance.yahoo.com',
  },
];

export interface SubdomainPatternRule {
  subdomain: string;
  category: string;
  weight: number;
}

/**
 * Domain-agnostic subdomain signals (e.g. jobs.company.com, academy.vendor.com).
 */
export const DEFAULT_SUBDOMAIN_RULES: readonly SubdomainPatternRule[] = [
  { subdomain: 'jobs', category: C.CAREER, weight: 0.86 },
  { subdomain: 'job', category: C.CAREER, weight: 0.86 },
  { subdomain: 'careers', category: C.CAREER, weight: 0.86 },
  { subdomain: 'career', category: C.CAREER, weight: 0.86 },
  { subdomain: 'academy', category: C.EDUCATION, weight: 0.86 },
  { subdomain: 'courses', category: C.EDUCATION, weight: 0.86 },
  { subdomain: 'learn', category: C.EDUCATION, weight: 0.82 },
  { subdomain: 'training', category: C.EDUCATION, weight: 0.82 },
  { subdomain: 'docs', category: C.DEVELOPMENT, weight: 0.68 },
  { subdomain: 'developer', category: C.DEVELOPMENT, weight: 0.78 },
  { subdomain: 'shop', category: C.SHOPPING, weight: 0.78 },
  { subdomain: 'store', category: C.SHOPPING, weight: 0.78 },
  { subdomain: 'mail', category: C.COMMUNICATION, weight: 0.8 },
  { subdomain: 'webmail', category: C.COMMUNICATION, weight: 0.82 },
  { subdomain: 'billing', category: C.FINANCE, weight: 0.78 },
];

export interface PathPatternRule {
  pathPrefix: string;
  category: string;
  weight: number;
}

/**
 * Domain-agnostic URL path signals (e.g. anydomain.com/courses/..., anydomain.com/jobs/...).
 */
export const DEFAULT_PATH_RULES: readonly PathPatternRule[] = [
  { pathPrefix: '/courses', category: C.EDUCATION, weight: 0.86 },
  { pathPrefix: '/course', category: C.EDUCATION, weight: 0.82 },
  { pathPrefix: '/lessons', category: C.EDUCATION, weight: 0.76 },
  { pathPrefix: '/jobs', category: C.CAREER, weight: 0.86 },
  { pathPrefix: '/job', category: C.CAREER, weight: 0.82 },
  { pathPrefix: '/careers', category: C.CAREER, weight: 0.86 },
  { pathPrefix: '/career', category: C.CAREER, weight: 0.86 },
  { pathPrefix: '/checkout', category: C.SHOPPING, weight: 0.76 },
  { pathPrefix: '/cart', category: C.SHOPPING, weight: 0.76 },
];

export const DEFAULT_KEYWORD_RULES: readonly KeywordRuleSet[] = [
  {
    category: C.DEVELOPMENT,
    strongKeywords: [
      'api',
      'sdk',
      'typescript',
      'javascript',
      'postgresql',
      'paymentintent',
      'idempotency',
      'webhook',
      'oauth',
      'graphql',
      'docker',
      'kubernetes',
      'react',
      'vite',
      'webpack',
      'programming',
      'debugging',
      'repository',
      'pull',
      'commit',
      'backend',
      'frontend',
      'database',
      'transaction',
      'isolation',
      'sql',
      'python',
      'rust',
      'golang',
      'compiler',
    ],
    supportingKeywords: [
      'docs',
      'documentation',
      'reference',
      'integration',
      'endpoint',
      'schema',
      'error',
      'bug',
      'code',
      'service',
      'repo',
      'cli',
      'deploy',
      'server',
      'issue',
      'dev',
    ],
    pathHints: ['docs', 'api', 'sdk', 'issues', 'pull', 'blob', 'tree', 'reference', 'dev'],
  },
  {
    category: C.RESEARCH,
    strongKeywords: [
      'paper',
      'abstract',
      'methodology',
      'citation',
      'whitepaper',
      'arxiv',
      'benchmark',
      'empirical',
      'hypothesis',
      'literature',
      'journal',
      'preprint',
      'rfc',
      'specification',
    ],
    supportingKeywords: [
      'research',
      'study',
      'analysis',
      'report',
      'survey',
      'findings',
      'dataset',
    ],
    pathHints: ['abs', 'pdf', 'paper', 'papers', 'research', 'wiki', 'rfc'],
  },
  {
    category: C.EDUCATION,
    strongKeywords: [
      'course',
      'courses',
      'academy',
      'lecture',
      'syllabus',
      'curriculum',
      'bootcamp',
      'university',
      'opencourseware',
      'lesson',
      'assignment',
      'homework',
      'exam',
      'certificate',
      'certification',
      'classroom',
    ],
    supportingKeywords: [
      'tutorial',
      'learn',
      'learning',
      'study',
      'guide',
      'explained',
      'beginner',
      'training',
      'workshop',
      'module',
    ],
    pathHints: [
      'course',
      'courses',
      'learn',
      'learning',
      'lecture',
      'lectures',
      'tutorial',
      'academy',
    ],
  },
  {
    category: C.CAREER,
    strongKeywords: [
      'jobs',
      'hiring',
      'career',
      'careers',
      'resume',
      'interview',
      'recruiter',
      'salary',
      'compensation',
      'applicant',
      'candidate',
      'application',
      'opening',
      'vacancy',
      'qualifications',
      'responsibilities',
    ],
    supportingKeywords: [
      'job',
      'role',
      'position',
      'apply',
      'talent',
      'remote',
      'employment',
      'cv',
    ],
    pathHints: ['jobs', 'job', 'careers', 'career', 'apply', 'hiring', 'positions'],
  },
  {
    category: C.SHOPPING,
    strongKeywords: [
      'cart',
      'checkout',
      'wishlist',
      'add-to-cart',
      'discount',
      'coupon',
      'shipping',
      'prime',
      'buy',
    ],
    supportingKeywords: ['price', 'deal', 'deals', 'shop', 'store', 'order', 'product', 'review'],
    pathHints: ['cart', 'checkout', 'dp', 'product', 'products', 'shop', 'store', 'buy'],
  },
  {
    category: C.ENTERTAINMENT,
    strongKeywords: [
      'music',
      'movie',
      'trailer',
      'episode',
      'playlist',
      'lofi',
      'soundtrack',
      'gaming',
      'gameplay',
      'podcast',
      'comedy',
      'livestream',
      'concert',
      'highlights',
    ],
    supportingKeywords: ['video', 'watch', 'stream', 'song', 'album', 'official', 'remix', 'vlog'],
    pathHints: ['music', 'movies', 'gaming', 'shorts', 'playlist', 'live'],
  },
  {
    category: C.COMMUNICATION,
    strongKeywords: [
      'inbox',
      'email',
      'webmail',
      'messaging',
      'messenger',
      'chat',
      'meeting',
      'conference',
      'voicemail',
    ],
    supportingKeywords: ['mail', 'message', 'messages', 'thread', 'reply', 'channel', 'call'],
    pathHints: ['inbox', 'mail', 'messages', 'messaging', 'chat', 'meet', 'channels'],
  },
  {
    category: C.FINANCE,
    strongKeywords: [
      'invoice',
      'billing',
      'payroll',
      'banking',
      'mortgage',
      'portfolio',
      'ledger',
      'tax',
      'dividend',
      'treasury',
      'payouts',
    ],
    supportingKeywords: [
      'bank',
      'finance',
      'financial',
      'expense',
      'budget',
      'statement',
      'balance',
      'stock',
      'invest',
    ],
    pathHints: ['billing', 'invoices', 'payouts', 'banking', 'accounts', 'portfolio', 'tax'],
  },
];
