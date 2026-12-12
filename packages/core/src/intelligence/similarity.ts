/**
 * Vector similarity utilities for local semantic tab classification (Product v0.2).
 */

export function isValidEmbeddingVector(vector: readonly number[]): boolean {
  if (vector.length === 0) {
    return false;
  }
  for (let i = 0; i < vector.length; i++) {
    const val = vector[i];
    if (val === undefined || !Number.isFinite(val)) {
      return false;
    }
  }
  return true;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    if (va === undefined || vb === undefined || !Number.isFinite(va) || !Number.isFinite(vb)) {
      return 0;
    }
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
