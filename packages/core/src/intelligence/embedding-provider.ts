/**
 * Abstraction for local semantic embedding providers (e.g. Transformers.js all-MiniLM-L6-v2).
 * Keeps @tabmind/core decoupled from any specific ML runtime.
 */
export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  embedBatch?(texts: readonly string[]): Promise<number[][]>;
  isReady?(): boolean;
}
