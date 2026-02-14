import { pipeline, env } from '@huggingface/transformers';
import type { EmbeddingConfig } from '../types/config';
import { logger } from '../utils/logger';

env.allowLocalModels = false;
env.useBrowserCache = false;

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  dimensions: number;
  tokens: number;
}

class EmbeddingCache {
  private cache: Map<string, number[]> = new Map();
  private maxSize: number;
  private hits: number = 0;
  private misses: number = 0;

  constructor(maxSizeMB: number = 100) {
    this.maxSize = maxSizeMB * 1024 * 1024;
  }

  private estimateSize(embedding: number[]): number {
    return embedding.length * 8;
  }

  private getCurrentSize(): number {
    let size = 0;
    for (const embedding of this.cache.values()) {
      size += this.estimateSize(embedding);
    }
    return size;
  }

  get(key: string): number[] | null {
    const result = this.cache.get(key);
    if (result) {
      this.hits++;
      return result;
    }
    this.misses++;
    return null;
  }

  set(key: string, embedding: number[]): void {
    const size = this.estimateSize(embedding);
    while (this.getCurrentSize() + size > this.maxSize && this.cache.size > 0) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, embedding);
  }

  has(key: string): boolean {
    return this.cache.has(key);
  }

  clear(): void {
    this.cache.clear();
  }

  stats(): { size: number; hits: number; misses: number; hitRate: number } {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
    };
  }
}

export class EmbeddingEngine {
  private config: EmbeddingConfig;
  private extractor: Awaited<ReturnType<typeof pipeline>> | null = null;
  private cache: EmbeddingCache;
  private initialized: boolean = false;
  private initPromise: Promise<void> | null = null;

  constructor(config: EmbeddingConfig) {
    this.config = config;
    this.cache = new EmbeddingCache(config.cache_size_mb);
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.doInitialize();
    await this.initPromise;
  }

  private async doInitialize(): Promise<void> {
    logger.info(`Initializing embedding model: ${this.config.model}`);
    
    try {
      this.extractor = await pipeline('feature-extraction', this.config.model, {
        progress_callback: (progress: { status: string; progress?: number }) => {
          if (progress.status === 'progress' && progress.progress) {
            logger.debug(`Model loading: ${Math.round(progress.progress)}%`);
          }
        },
      });
      
      this.initialized = true;
      logger.info('Embedding model initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize embedding model:', error);
      throw error;
    }
  }

  async embed(text: string): Promise<EmbeddingResult> {
    await this.initialize();
    
    if (!this.extractor) {
      throw new Error('Embedding model not initialized');
    }

    const cacheKey = this.hashText(text);
    
    if (this.config.cache_enabled) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        logger.debug('Embedding cache hit');
        return {
          embedding: cached,
          model: this.config.model,
          dimensions: cached.length,
          tokens: 0,
        };
      }
    }

    logger.debug('Generating embedding for text');
    const output = await this.extractor(text, {
      pooling: 'mean',
      normalize: true,
    });

    let embedding: number[];
    if (output && typeof output === 'object' && 'data' in output) {
      embedding = Array.from(output.data as Float32Array);
    } else if (output instanceof Float32Array) {
      embedding = Array.from(output);
    } else {
      const tensor = output as { toArray?: () => number[] };
      embedding = tensor.toArray ? tensor.toArray() : [];
    }

    if (this.config.cache_enabled) {
      this.cache.set(cacheKey, embedding);
    }

    return {
      embedding,
      model: this.config.model,
      dimensions: embedding.length,
      tokens: 0,
    };
  }

  async embedBatch(texts: string[]): Promise<EmbeddingResult[]> {
    await this.initialize();
    
    const results: EmbeddingResult[] = [];
    const toEmbed: { index: number; text: string; cacheKey: string }[] = [];
    
    for (let i = 0; i < texts.length; i++) {
      const text = texts[i];
      const cacheKey = this.hashText(text);
      
      if (this.config.cache_enabled) {
        const cached = this.cache.get(cacheKey);
        if (cached) {
          results[i] = {
            embedding: cached,
            model: this.config.model,
            dimensions: cached.length,
            tokens: 0,
          };
          continue;
        }
      }
      
      toEmbed.push({ index: i, text, cacheKey });
    }

    if (toEmbed.length > 0) {
      logger.debug(`Generating embeddings for ${toEmbed.length} texts`);
      
      for (const item of toEmbed) {
        const result = await this.embed(item.text);
        results[item.index] = result;
      }
    }

    return results;
  }

  private hashText(text: string): string {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return `${this.config.model}-${hash.toString(16)}`;
  }

  getDimensions(): number {
    return this.config.dimensions;
  }

  getModel(): string {
    return this.config.model;
  }

  getCacheStats(): ReturnType<EmbeddingCache['stats']> {
    return this.cache.stats();
  }

  clearCache(): void {
    this.cache.clear();
  }

  isInitialized(): boolean {
    return this.initialized;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error('Vectors must have the same length');
  }
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  
  if (normA === 0 || normB === 0) {
    return 0;
  }
  
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error('Vectors must have the same length');
  }
  
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  
  return Math.sqrt(sum);
}
