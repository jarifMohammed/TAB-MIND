import type { TabContext } from '../domain/context.js';
import type { BrowserTab, Classification } from '../domain/models.js';
import type { CoreLogger } from '../ports/logger.js';
import { ContextCollector } from '../context/context-collector.js';
import {
  RuleClassifier,
  type Classifier,
  type ClassifyOptions,
  type WorkspaceContextHint,
} from './classifier.js';
import { evaluateConfidence, type ConfidencePolicyAction } from './confidence.js';

export interface ClassificationResultItem {
  tabId: number;
  context: TabContext;
  classification: Classification;
  action: ConfidencePolicyAction;
}

export interface ClassificationServiceOptions {
  classifier?: Classifier;
  contextCollector?: ContextCollector;
  logger?: CoreLogger;
}

/**
 * Coordinates context extraction, classification, and confidence evaluation
 * across batches of tabs while keeping logs free of sensitive browsing data.
 */
export class ClassificationService {
  private readonly classifier: Classifier;
  private readonly contextCollector: ContextCollector;
  private readonly logger?: CoreLogger;

  constructor(options: ClassificationServiceOptions = {}) {
    this.contextCollector = options.contextCollector ?? new ContextCollector();
    this.classifier =
      options.classifier ?? new RuleClassifier({ contextCollector: this.contextCollector });
    this.logger = options.logger;
  }

  async classifyTab(
    tab: BrowserTab,
    existingWorkspaces: readonly WorkspaceContextHint[] = [],
  ): Promise<ClassificationResultItem> {
    const context = this.contextCollector.collect(tab);
    const classifyOpts: ClassifyOptions = {
      context,
      existingWorkspaces,
    };
    const classification = await this.classifier.classify(tab, classifyOpts);
    const action = evaluateConfidence(classification.confidence);

    return {
      tabId: tab.id,
      context,
      classification,
      action,
    };
  }

  async classifyBatch(
    tabs: readonly BrowserTab[],
    existingWorkspaces: readonly WorkspaceContextHint[] = [],
  ): Promise<ClassificationResultItem[]> {
    const results: ClassificationResultItem[] = [];
    let autoGroupCount = 0;
    let suggestCount = 0;
    let ungroupedCount = 0;

    for (const tab of tabs) {
      const item = await this.classifyTab(tab, existingWorkspaces);
      results.push(item);

      if (item.action === 'auto_group') {
        autoGroupCount++;
      } else if (item.action === 'suggest_or_match') {
        suggestCount++;
      } else {
        ungroupedCount++;
      }
    }

    if (this.logger && results.length > 0) {
      this.logger.info(
        `classified count=${String(results.length)} autoGroup=${String(autoGroupCount)} suggest=${String(suggestCount)} ungrouped=${String(ungroupedCount)}`,
      );
    }

    return results;
  }
}
