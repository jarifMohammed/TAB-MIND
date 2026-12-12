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
  {
    category: CLASSIFICATION_CATEGORIES.DEVELOPMENT,
    description:
      'Software engineering, programming, source code, GitHub repository, API documentation, developer tools, database, debugging',
  },
  {
    category: CLASSIFICATION_CATEGORIES.RESEARCH,
    description:
      'Academic research paper, scientific study, technical specification, whitepaper, citations, Wikipedia reference, benchmarks',
  },
  {
    category: CLASSIFICATION_CATEGORIES.EDUCATION,
    description:
      'Online course, academy training, tutorial lesson, lecture, certification module, syllabus, learning platform',
  },
  {
    category: CLASSIFICATION_CATEGORIES.CAREER,
    description:
      'Job posting, career opportunity, employment application form, resume, hiring recruiter, candidate questionnaire, interview',
  },
  {
    category: CLASSIFICATION_CATEGORIES.SHOPPING,
    description:
      'Online shopping, ecommerce product page, price comparison, add to cart, checkout, order shipping, retail store',
  },
  {
    category: CLASSIFICATION_CATEGORIES.ENTERTAINMENT,
    description:
      'Music playlist, movie trailer, streaming video, gaming, podcast, comedy, television show, live entertainment',
  },
  {
    category: CLASSIFICATION_CATEGORIES.COMMUNICATION,
    description:
      'Email inbox, team chat, video meeting, messaging thread, calendar invite, collaboration channel',
  },
  {
    category: CLASSIFICATION_CATEGORIES.FINANCE,
    description:
      'Banking account, invoice billing, payroll, stock portfolio, tax statement, financial ledger, payments dashboard',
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
    parts.push(context.pageSnippet.slice(0, 400));
  }
  return parts.join(' | ');
}

/**
 * Hybrid intelligence classifier (Section 9.7):
 * Uses fast deterministic rules first, and falls back to local semantic embeddings
 * + cosine similarity when rule confidence is below the auto-group threshold.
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

      // 1. Score category prototypes via cosine similarity
      let bestCategory = CLASSIFICATION_CATEGORIES.UNCATEGORIZED as string;
      let bestSimilarity = -1;
      let secondSimilarity = -1;

      for (const proto of prototypeVectors) {
        const sim = cosineSimilarity(tabVector, proto.vector);
        if (sim > bestSimilarity) {
          secondSimilarity = bestSimilarity;
          bestSimilarity = sim;
          bestCategory = proto.category;
        } else if (sim > secondSimilarity) {
          secondSimilarity = sim;
        }
      }

      // 2. Score existing workspaces semantically if available
      const wsMatch = await this.matchWorkspaceSemantically(
        tabVector,
        options.existingWorkspaces ?? [],
      );

      // Map cosine similarity (~0.20–0.65 typical for MiniLM) to calibrated [0, 1] confidence
      const margin = bestSimilarity - Math.max(0, secondSimilarity);
      let semanticConfidence = 0;
      if (bestSimilarity >= 0.22) {
        semanticConfidence = clampConfidence(0.45 + (bestSimilarity - 0.22) * 1.45 + margin * 0.5);
      }

      // Combine modest rule agreement when rule & semantic agree on the same category
      if (ruleResult.category === bestCategory && ruleResult.confidence > 0) {
        semanticConfidence = clampConfidence(
          Math.max(semanticConfidence, ruleResult.confidence + 0.28),
        );
      }

      if (wsMatch && wsMatch.similarity >= 0.35) {
        const wsConfidence = clampConfidence(0.55 + (wsMatch.similarity - 0.35) * 1.2);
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

      if (semanticConfidence > ruleResult.confidence && semanticConfidence >= 0.55) {
        return {
          category: bestCategory,
          confidence: semanticConfidence,
          source: 'semantic',
          reason: `semantic(${bestCategory}, sim=${bestSimilarity.toFixed(2)})`,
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

    let best: { workspace: WorkspaceContextHint; similarity: number } | null = null;
    for (const ws of workspaces) {
      const wsText = `${ws.name} ${ws.category} ${ws.keywords.slice(0, 12).join(' ')}`.trim();
      if (!wsText) {
        continue;
      }
      const wsVector = await provider.embed(wsText);
      if (!isValidEmbeddingVector(wsVector)) {
        continue;
      }
      const sim = cosineSimilarity(tabVector, wsVector);
      if (!best || sim > best.similarity) {
        best = { workspace: ws, similarity: sim };
      }
    }

    return best;
  }
}
