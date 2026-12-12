/**
 * Text normalization and keyword extraction for tab titles and URL path segments.
 */

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'com',
  'for',
  'from',
  'how',
  'http',
  'https',
  'in',
  'into',
  'is',
  'it',
  'its',
  'loading',
  'my',
  'new',
  'of',
  'on',
  'or',
  'org',
  'page',
  'tab',
  'that',
  'the',
  'this',
  'to',
  'untitled',
  'was',
  'were',
  'what',
  'when',
  'where',
  'who',
  'why',
  'will',
  'with',
  'www',
  'your',
]);

const FILE_EXTENSION_SUFFIX = /\.(html?|php|aspx?|jsp|json|xml|md)$/i;
const PURE_NUMBER_OR_HEX = /^(?:\d+|[0-9a-f]{8,})$/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalizes arbitrary page title or text using Unicode NFKC normalization,
 * collapsed whitespace, and lowercase conversion.
 */
export function normalizeText(raw: string | undefined): string {
  if (!raw) {
    return '';
  }
  return raw.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function splitTokens(text: string): string[] {
  // Split camelCase boundaries while keeping uppercase acronyms like PostgreSQL/GraphQL intact
  const camelSplit = text.normalize('NFKC').replace(/([a-z0-9])([A-Z][a-z])/g, '$1 $2');
  const normalized = camelSplit.toLowerCase();

  return normalized
    .split(/[^a-z0-9+.#]+/i)
    .map((token) => token.replace(/^[.#+]+|[.#+]+$/g, ''))
    .filter((token) => token.length >= 2);
}

function filterMeaningfulKeywords(tokens: string[], maxKeywords: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of tokens) {
    if (
      STOPWORDS.has(token) ||
      PURE_NUMBER_OR_HEX.test(token) ||
      UUID_PATTERN.test(token) ||
      seen.has(token)
    ) {
      continue;
    }

    seen.add(token);
    result.push(token);
    if (result.length >= maxKeywords) {
      break;
    }
  }

  return result;
}

export function extractTitleKeywords(title: string | undefined, maxKeywords = 16): string[] {
  if (!title || title.trim().length === 0) {
    return [];
  }
  return filterMeaningfulKeywords(splitTokens(title), maxKeywords);
}

export function extractUrlKeywords(pathSegments: readonly string[], maxKeywords = 12): string[] {
  if (pathSegments.length === 0) {
    return [];
  }

  const tokens: string[] = [];
  for (const segment of pathSegments) {
    if (UUID_PATTERN.test(segment) || PURE_NUMBER_OR_HEX.test(segment)) {
      continue;
    }
    const cleaned = segment.replace(FILE_EXTENSION_SUFFIX, '');
    tokens.push(...splitTokens(cleaned));
  }

  return filterMeaningfulKeywords(tokens, maxKeywords);
}

export function mergeKeywords(
  titleKeywords: readonly string[],
  urlKeywords: readonly string[],
  maxKeywords = 24,
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const kw of [...titleKeywords, ...urlKeywords]) {
    if (!seen.has(kw)) {
      seen.add(kw);
      merged.push(kw);
      if (merged.length >= maxKeywords) {
        break;
      }
    }
  }

  return merged;
}
