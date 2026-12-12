import type { TabContext } from '../domain/context.js';
import type { BrowserTab, Classification } from '../domain/models.js';
import { ContextCollector } from '../context/context-collector.js';
import { CLASSIFICATION_CATEGORIES } from './categories.js';
import { clampConfidence } from './confidence.js';
import {
  DEFAULT_DOMAIN_RULES,
  DEFAULT_KEYWORD_RULES,
  DEFAULT_PATH_RULES,
  DEFAULT_SUBDOMAIN_RULES,
  type DomainRule,
  type KeywordRuleSet,
  type PathPatternRule,
  type SubdomainPatternRule,
} from './rules.js';

export interface WorkspaceContextHint {
  id: string;
  name: string;
  category: string;
  keywords: readonly string[];
  domains?: readonly string[];
}

export interface ClassifyOptions {
  context?: TabContext;
  existingWorkspaces?: readonly WorkspaceContextHint[];
}

/**
 * Classifier port contract (Section 8 Phase 3).
 */
export interface Classifier {
  classify(tab: BrowserTab, options?: ClassifyOptions): Promise<Classification>;
}

export interface RuleClassifierConfig {
  domainRules?: readonly DomainRule[];
  subdomainRules?: readonly SubdomainPatternRule[];
  pathRules?: readonly PathPatternRule[];
  keywordRules?: readonly KeywordRuleSet[];
  contextCollector?: ContextCollector;
}

interface CategoryEvidence {
  score: number;
  reasons: string[];
  matchedWorkspaceId?: string;
  matchedWorkspaceScore: number;
}

function getOrInitEvidence(map: Map<string, CategoryEvidence>, category: string): CategoryEvidence {
  const existing = map.get(category);
  if (existing) {
    return existing;
  }
  const created: CategoryEvidence = {
    score: 0,
    reasons: [],
    matchedWorkspaceScore: 0,
  };
  map.set(category, created);
  return created;
}

function matchesSubdomain(subdomain: string, prefix: string): boolean {
  return subdomain === prefix || subdomain.startsWith(`${prefix}.`);
}

function matchesPath(pathname: string, prefix: string): boolean {
  const lowerPath = pathname.toLowerCase();
  const lowerPrefix = prefix.toLowerCase();
  return lowerPath === lowerPrefix || lowerPath.startsWith(lowerPrefix);
}

function matchesKeyword(keywordSet: ReadonlySet<string>, token: string): boolean {
  return keywordSet.has(token) || keywordSet.has(`${token}s`);
}

function getStructuralKeywordSet(context: TabContext): Set<string> {
  const titleAndUrl = new Set([...context.titleKeywords, ...context.urlKeywords]);
  const lowerSubdomain = context.subdomain.toLowerCase();
  const snippetOnly = new Set(
    (context.snippetKeywords ?? []).filter(
      (kw) => !titleAndUrl.has(kw) && !lowerSubdomain.includes(kw),
    ),
  );
  return new Set(context.keywords.filter((kw) => !snippetOnly.has(kw)));
}

function getNormalizedPathname(normalizedUrl: string): string {
  try {
    return new URL(normalizedUrl).pathname;
  } catch {
    return '/';
  }
}

/**
 * Deterministic multi-signal rule-based classifier combining domain/subdomain/path rules,
 * title & URL keywords, and existing workspace context hints.
 */
export class RuleClassifier implements Classifier {
  private readonly domainRules: readonly DomainRule[];
  private readonly subdomainRules: readonly SubdomainPatternRule[];
  private readonly pathRules: readonly PathPatternRule[];
  private readonly keywordRules: readonly KeywordRuleSet[];
  private readonly contextCollector: ContextCollector;

  constructor(config: RuleClassifierConfig = {}) {
    this.domainRules = config.domainRules ?? DEFAULT_DOMAIN_RULES;
    this.subdomainRules = config.subdomainRules ?? DEFAULT_SUBDOMAIN_RULES;
    this.pathRules = config.pathRules ?? DEFAULT_PATH_RULES;
    this.keywordRules = config.keywordRules ?? DEFAULT_KEYWORD_RULES;
    this.contextCollector = config.contextCollector ?? new ContextCollector();
  }

  classify(tab: BrowserTab, options: ClassifyOptions = {}): Promise<Classification> {
    const context = options.context ?? this.contextCollector.collect(tab);
    return Promise.resolve(this.classifyContext(context, options.existingWorkspaces));
  }

  classifyContext(
    context: TabContext,
    existingWorkspaces: readonly WorkspaceContextHint[] = [],
  ): Classification {
    if (!context.supported) {
      return {
        category: CLASSIFICATION_CATEGORIES.UNCATEGORIZED,
        confidence: 0,
        source: 'rule',
        reason: 'Unsupported or restricted URL',
      };
    }

    const evidenceMap = new Map<string, CategoryEvidence>();
    const pathname = getNormalizedPathname(context.normalizedUrl);

    this.applyDomainRules(context, pathname, evidenceMap);
    this.applyKeywordRules(context, evidenceMap);
    this.applyWorkspaceHints(context, existingWorkspaces, evidenceMap);

    if (evidenceMap.size === 0) {
      return {
        category: CLASSIFICATION_CATEGORIES.UNCATEGORIZED,
        confidence: 0,
        source: 'rule',
        reason: 'No matching domain, keyword, or workspace signals',
      };
    }

    const ranked = Array.from(evidenceMap.entries()).sort((a, b) => b[1].score - a[1].score);
    const topEntry = ranked[0];
    if (!topEntry || topEntry[1].score <= 0) {
      return {
        category: CLASSIFICATION_CATEGORIES.UNCATEGORIZED,
        confidence: 0,
        source: 'rule',
        reason: 'Insufficient classification evidence',
      };
    }

    const [topCategory, topEvidence] = topEntry;
    const secondScore = ranked[1]?.[1].score ?? 0;

    // Penalize confidence slightly when a competing category has substantial evidence
    let adjustedScore = topEvidence.score;
    if (secondScore > 0.25) {
      const margin = topEvidence.score - secondScore;
      if (margin < 0.25) {
        adjustedScore -= (0.25 - margin) * 0.45;
      }
    }

    const confidence = clampConfidence(adjustedScore);
    if (confidence < 0.25) {
      return {
        category: CLASSIFICATION_CATEGORIES.UNCATEGORIZED,
        confidence,
        source: 'rule',
        reason: 'Low signal confidence',
      };
    }

    const classification: Classification = {
      category: topCategory,
      confidence,
      source: 'rule',
      reason: topEvidence.reasons.join(' + '),
    };

    if (topEvidence.matchedWorkspaceId && confidence >= 0.6) {
      classification.workspaceId = topEvidence.matchedWorkspaceId;
    }

    return classification;
  }

  private applyDomainRules(
    context: TabContext,
    pathname: string,
    evidenceMap: Map<string, CategoryEvidence>,
  ): void {
    let bestSpecificity = 0;
    const matched: Array<{ rule: DomainRule; specificity: number }> = [];

    for (const rule of this.domainRules) {
      if (rule.domain !== context.registrableDomain) {
        continue;
      }

      if (rule.subdomainPrefix && !matchesSubdomain(context.subdomain, rule.subdomainPrefix)) {
        continue;
      }

      if (rule.pathPrefix && !matchesPath(pathname, rule.pathPrefix)) {
        continue;
      }

      const specificity = 1 + (rule.subdomainPrefix ? 1 : 0) + (rule.pathPrefix ? 1 : 0);

      if (specificity > bestSpecificity) {
        bestSpecificity = specificity;
      }
      matched.push({ rule, specificity });
    }

    // Only apply rules at the highest matched specificity so generic domain defaults
    // do not override specific subdomain or URL-path rules.
    let matchedSpecificDomain = false;
    for (const entry of matched) {
      if (entry.specificity !== bestSpecificity) {
        continue;
      }
      matchedSpecificDomain = true;
      const evidence = getOrInitEvidence(evidenceMap, entry.rule.category);
      evidence.score += entry.rule.weight;
      evidence.reasons.push(`domain(${entry.rule.label ?? entry.rule.domain})`);
    }

    // Apply domain-agnostic subdomain/path pattern rules when no exact domain rule matched
    if (!matchedSpecificDomain) {
      for (const subRule of this.subdomainRules) {
        if (matchesSubdomain(context.subdomain, subRule.subdomain)) {
          const evidence = getOrInitEvidence(evidenceMap, subRule.category);
          evidence.score += subRule.weight;
          evidence.reasons.push(`subdomain(${subRule.subdomain})`);
        }
      }

      for (const pathRule of this.pathRules) {
        if (matchesPath(pathname, pathRule.pathPrefix)) {
          const evidence = getOrInitEvidence(evidenceMap, pathRule.category);
          evidence.score += pathRule.weight;
          evidence.reasons.push(`path(${pathRule.pathPrefix})`);
        }
      }
    }
  }

  private applyKeywordRules(context: TabContext, evidenceMap: Map<string, CategoryEvidence>): void {
    const keywordSet = getStructuralKeywordSet(context);
    const pathSegmentSet = new Set(context.pathSegments.map((s) => s.toLowerCase()));

    for (const ruleSet of this.keywordRules) {
      const strongHits = ruleSet.strongKeywords.filter((kw) => matchesKeyword(keywordSet, kw));
      const supportHits = ruleSet.supportingKeywords.filter((kw) => matchesKeyword(keywordSet, kw));
      const pathHits = ruleSet.pathHints.filter((hint) => pathSegmentSet.has(hint));

      const strongScore = Math.min(0.66, strongHits.length * 0.28);
      const supportScore = Math.min(0.32, supportHits.length * 0.14);
      const pathScore = Math.min(0.3, pathHits.length * 0.22);
      const totalKeywordScore = Math.min(0.92, strongScore + supportScore + pathScore);

      if (totalKeywordScore <= 0) {
        continue;
      }

      const evidence = getOrInitEvidence(evidenceMap, ruleSet.category);
      evidence.score += totalKeywordScore;

      const sampleHits = [...new Set([...strongHits, ...supportHits, ...pathHits])].slice(0, 4);
      evidence.reasons.push(`keywords(${sampleHits.join(',')})`);
    }
  }

  private applyWorkspaceHints(
    context: TabContext,
    workspaces: readonly WorkspaceContextHint[],
    evidenceMap: Map<string, CategoryEvidence>,
  ): void {
    if (workspaces.length === 0) {
      return;
    }

    const tabKeywordSet = getStructuralKeywordSet(context);

    for (const workspace of workspaces) {
      const sharedKeywords = workspace.keywords.filter((kw) => matchesKeyword(tabKeywordSet, kw));
      const domainMatch = workspace.domains?.includes(context.registrableDomain) ?? false;

      if (sharedKeywords.length < 2 && !(domainMatch && sharedKeywords.length >= 1)) {
        continue;
      }

      const boost = Math.min(0.38, sharedKeywords.length * 0.14 + (domainMatch ? 0.12 : 0));
      const evidence = getOrInitEvidence(evidenceMap, workspace.category);
      evidence.score += boost;

      if (boost > evidence.matchedWorkspaceScore) {
        evidence.matchedWorkspaceScore = boost;
        evidence.matchedWorkspaceId = workspace.id;
      }

      evidence.reasons.push(`workspace(${workspace.name})`);
    }
  }
}
