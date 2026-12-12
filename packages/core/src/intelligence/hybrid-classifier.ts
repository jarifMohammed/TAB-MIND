import type { TabContext } from '../domain/context.js';
import type { BrowserTab, Classification } from '../domain/models.js';
import { ContextCollector } from '../context/context-collector.js';
import { CLASSIFICATION_CATEGORIES } from './categories.js';
import {
  RuleClassifier,
  type Classifier,
  type ClassifyOptions,
  type WorkspaceContextHint,
} from './classifier.js';
import { clampConfidence, DEFAULT_CONFIDENCE_THRESHOLDS } from './confidence.js';
import type { EmbeddingProvider } from './embedding-provider.js';
import { cosineSimilarity, isValidEmbeddingVector } from './similarity.js';

export interface CategoryPrototype {
  category: string;
  description: string;
}

const DEFAULT_CATEGORY_PROTOTYPES: readonly CategoryPrototype[] = [
  // Development
  {
    category: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
    description:
      'Software engineering, programming code, GitHub pull request, repository, API documentation, developer SDK, debugging',
  },
  {
    category: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
    description:
      'Database SQL query, backend architecture, frontend React TypeScript framework, Docker Kubernetes DevOps cloud console',
  },
  // Research
  {
    category: CLASSIFICATION_CATEGORIES.RESEARCH,
    description:
      'Academic research paper, scientific study, arXiv preprint, citations, technical RFC specification, whitepaper',
  },
  {
    category: CLASSIFICATION_CATEGORIES.RESEARCH,
    description:
      'Encyclopedia reference article, empirical benchmark evaluation, literature survey, clinical or laboratory findings',
  },
  // Education / Courses
  {
    category: CLASSIFICATION_CATEGORIES.EDUCATION,
    description:
      'Online course syllabus, academic curriculum, academy training portal, enroll in course, certification module',
  },
  {
    category: CLASSIFICATION_CATEGORIES.EDUCATION,
    description:
      'University lecture notes, bootcamp lesson, interactive learning platform, workshop exercises, study guide',
  },
  // Career
  {
    category: CLASSIFICATION_CATEGORIES.CAREER,
    description:
      'Job posting, open engineering position, hiring company careers page, responsibilities, qualifications, benefits',
  },
  {
    category: CLASSIFICATION_CATEGORIES.CAREER,
    description:
      'Job application form, submit resume CV and LinkedIn profile, candidate questionnaire, apply for role, recruiter interview',
  },
  // Shopping
  {
    category: CLASSIFICATION_CATEGORIES.SHOPPING,
    description:
      'Online ecommerce store, product price, add to cart, checkout shipping, discount coupon, customer product reviews',
  },
  // Entertainment
  {
    category: CLASSIFICATION_CATEGORIES.ENTERTAINMENT,
    description:
      'Music playlist, official video, movie trailer, streaming series episode, gaming livestream, podcast comedy entertainment',
  },
  // Communication
  {
    category: CLASSIFICATION_CATEGORIES.COMMUNICATION,
    description:
      'Email inbox, webmail messages, team chat Slack Discord channel, video meeting call, calendar scheduling',
  },
  // Finance
  {
    category: CLASSIFICATION_CATEGORIES.FINANCE,
    description:
      'Bank account balance, credit card statement, invoice billing, payroll tax filing, stock investment portfolio',
  },
];

export interface HybridClassifierOptions {
  ruleClassifier?: RuleClassifier;
  embeddingProvider?: EmbeddingProvider;
  contextCollector?: ContextCollector;
  prototypes?: readonly CategoryPrototype[];
  /** Rule confidence at or above which semantic inference is skipped */
  ruleShortCircuitConfidence?: number;
}

function buildSemanticInput(context: TabContext): string {
  const parts: string[] = [];
  if (context.normalizedTitle) {
    parts.push(context.normalizedTitle);
  }
  if (context.hostname) {
    parts.push(context.hostname);
  }
  if (context.pathSegments.length > 0) {
    parts.push(context.pathSegments.slice(0, 6).join(' '));
  }
  if (context.pageSnippet) {
    parts.push(context.pageSnippet.slice(0, 800));
  }
  return parts.join(' | ');
}

function computeSoftmaxProbabilities(scores: readonly number[], temperature = 0.08): number[] {
  if (scores.length === 0) {
    return [];
  }
  const maxScore = Math.max(...scores);
  const exps = scores.map((s) => Math.exp((s - maxScore) / temperature));
  const sum = exps.reduce((acc, val) => acc + val, 0);
  if (sum <= 0 || !Number.isFinite(sum)) {
    return scores.map(() => 0);
  }
  return exps.map((e) => e / sum);
}

/**
 * Hybrid intelligence classifier (Section 9.7):
 * Uses fast deterministic rules first, and falls back to local semantic embeddings
 * + multi-anchor cosine similarity with softmax calibration when rules are unsure.
 */
export class HybridClassifier implements Classifier {
  private readonly ruleClassifier: RuleClassifier;
  private readonly embeddingProvider?: EmbeddingProvider;
  private readonly contextCollector: ContextCollector;
  private readonly prototypes: readonly CategoryPrototype[];
  private readonly ruleShortCircuitConfidence: number;

  private prototypeVectorsPromise: Promise<Array<{ category: string; vector: number[] }>> | null =
    null;

  constructor(options: HybridClassifierOptions = {}) {
    this.contextCollector = options.contextCollector ?? new ContextCollector();
    this.ruleClassifier =
      options.ruleClassifier ?? new RuleClassifier({ contextCollector: this.contextCollector });
    this.embeddingProvider = options.embeddingProvider;
    this.prototypes = options.prototypes ?? DEFAULT_CATEGORY_PROTOTYPES;
    this.ruleShortCircuitConfidence =
      options.ruleShortCircuitConfidence ?? DEFAULT_CONFIDENCE_THRESHOLDS.autoGroupMin;
  }

  async classify(tab: BrowserTab, options: ClassifyOptions = {}): Promise<Classification> {
    const context = options.context ?? this.contextCollector.collect(tab);
    const ruleResult = this.ruleClassifier.classifyContext(context, options.existingWorkspaces);

    if (
      !context.supported ||
      !this.embeddingProvider ||
      ruleResult.confidence >= this.ruleShortCircuitConfidence
    ) {
      return ruleResult;
    }

    const semanticText = buildSemanticInput(context);
    if (!semanticText) {
      return ruleResult;
    }

    try {
      const [tabVector, prototypeVectors] = await Promise.all([
        this.embeddingProvider.embed(semanticText),
        this.getPrototypeVectors(),
      ]);

      if (!isValidEmbeddingVector(tabVector) || prototypeVectors.length === 0) {
        return ruleResult;
      }

      // 1. Compute max similarity per category across multi-anchor prototypes
      const categoryMaxSim = new Map<string, number>();
      for (const proto of prototypeVectors) {
        const sim = cosineSimilarity(tabVector, proto.vector);
        const prev = categoryMaxSim.get(proto.category);
        if (prev === undefined || sim > prev) {
          categoryMaxSim.set(proto.category, sim);
        }
      }

      const categories = Array.from(categoryMaxSim.keys());
      const rawSims = categories.map((cat) => categoryMaxSim.get(cat) ?? 0);
      const probs = computeSoftmaxProbabilities(rawSims, 0.08);

      let bestCategory = CLASSIFICATION_CATEGORIES.UNCATEGORIZED as string;
      let bestSimilarity = -1;
      let bestProb = 0;

      for (let i = 0; i < categories.length; i++) {
        const sim = rawSims[i] ?? 0;
        const prob = probs[i] ?? 0;
        const cat = categories[i];
        if (cat && sim > bestSimilarity) {
          bestSimilarity = sim;
          bestProb = prob;
          bestCategory = cat;
        }
      }

      // 2. Score existing workspaces semantically in one batched call
      const wsMatch = await this.matchWorkspaceSemantically(
        tabVector,
        options.existingWorkspaces ?? [],
      );

      // Calibrate confidence from absolute cosine floor + softmax margin.
      // Weak cosine matches (< 0.36) stay below auto-group confidence so generic
      // company/product homepages (e.g. amd.com/en.html) are not forced into a group.
      let semanticConfidence = 0;
      if (bestSimilarity >= 0.36) {
        semanticConfidence = clampConfidence(
          Math.max(bestProb * 0.98, 0.56 + (bestSimilarity - 0.36) * 1.4),
        );
      } else if (bestSimilarity >= 0.2) {
        semanticConfidence = clampConfidence(0.42 + (bestSimilarity - 0.2) * 1.4);
      }

      // Boost when weak rule signal and semantic model agree on the same category
      if (ruleResult.category === bestCategory && ruleResult.confidence > 0) {
        semanticConfidence = clampConfidence(
          Math.max(semanticConfidence, ruleResult.confidence + 0.35),
        );
      }

      if (wsMatch && wsMatch.similarity >= 0.56) {
        const categoryAligned =
          wsMatch.workspace.category === bestCategory ||
          wsMatch.workspace.category === ruleResult.category ||
          (wsMatch.workspace.domains?.includes(context.registrableDomain) ?? false);

        if (categoryAligned || wsMatch.similarity >= 0.65) {
          const wsConfidence = clampConfidence(0.75 + (wsMatch.similarity - 0.56) * 1.15);
          if (wsConfidence >= semanticConfidence && wsConfidence > ruleResult.confidence) {
            return {
              category: wsMatch.workspace.category,
              workspaceId: wsMatch.workspace.id,
              confidence: wsConfidence,
              source: 'semantic',
              reason: `semantic_workspace(${wsMatch.workspace.name}, sim=${wsMatch.similarity.toFixed(2)})`,
            };
          }
        }
      }

      if (semanticConfidence > ruleResult.confidence && semanticConfidence >= 0.55) {
        return {
          category: bestCategory,
          confidence: semanticConfidence,
          source: 'semantic',
          reason: `semantic(${bestCategory}, sim=${bestSimilarity.toFixed(2)}, p=${bestProb.toFixed(2)})`,
        };
      }

      return ruleResult;
    } catch {
      return ruleResult;
    }
  }

  private async getPrototypeVectors(): Promise<Array<{ category: string; vector: number[] }>> {
    const provider = this.embeddingProvider;
    if (!provider) {
      return [];
    }

    if (!this.prototypeVectorsPromise) {
      this.prototypeVectorsPromise = (async () => {
        const texts = this.prototypes.map((p) => p.description);
        const vectors = provider.embedBatch
          ? await provider.embedBatch(texts)
          : await Promise.all(texts.map((t) => provider.embed(t)));

        const valid: Array<{ category: string; vector: number[] }> = [];
        for (let i = 0; i < this.prototypes.length; i++) {
          const proto = this.prototypes[i];
          const vec = vectors[i];
          if (proto && vec && isValidEmbeddingVector(vec)) {
            valid.push({ category: proto.category, vector: vec });
          }
        }
        return valid;
      })().catch(() => {
        this.prototypeVectorsPromise = null;
        return [];
      });
    }

    return this.prototypeVectorsPromise;
  }

  private async matchWorkspaceSemantically(
    tabVector: readonly number[],
    workspaces: readonly WorkspaceContextHint[],
  ): Promise<{ workspace: WorkspaceContextHint; similarity: number } | null> {
    const provider = this.embeddingProvider;
    if (!provider || workspaces.length === 0) {
      return null;
    }

    const candidates: Array<{ workspace: WorkspaceContextHint; text: string }> = [];
    for (const ws of workspaces) {
      const wsText = `${ws.name} ${ws.category} ${ws.keywords.slice(0, 12).join(' ')}`.trim();
      if (wsText) {
        candidates.push({ workspace: ws, text: wsText });
      }
    }
    if (candidates.length === 0) {
      return null;
    }

    const texts = candidates.map((c) => c.text);
    const vectors = provider.embedBatch
      ? await provider.embedBatch(texts)
      : await Promise.all(texts.map((t) => provider.embed(t)));

    let best: { workspace: WorkspaceContextHint; similarity: number } | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      const wsVector = vectors[i];
      if (!candidate || !wsVector || !isValidEmbeddingVector(wsVector)) {
        continue;
      }
      const sim = cosineSimilarity(tabVector, wsVector);
      if (!best || sim > best.similarity) {
        best = { workspace: candidate.workspace, similarity: sim };
      }
    }

    return best;
  }
}
