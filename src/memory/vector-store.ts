import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { Message } from '../types/message';
import { cosineSimilarity } from '../embedding/embedding-engine';
import { logger } from '../utils/logger';

interface VectorEntry {
  id: string;
  vector: number[];
  timestamp: number;
}

export class VectorStore {
  private storePath: string;
  private vectors: Map<string, VectorEntry> = new Map();
  private loaded: boolean = false;
  private dirty: boolean = false;
  private saveInterval: ReturnType<typeof setInterval> | null = null;

  constructor(storePath: string) {
    this.storePath = storePath;
    this.ensureDirectory();
  }

  private ensureDirectory(): void {
    if (!existsSync(this.storePath)) {
      mkdirSync(this.storePath, { recursive: true });
    }
  }

  load(): void {
    if (this.loaded) return;
    
    try {
      const files = readdirSync(this.storePath).filter(f => f.endsWith('.json'));
      
      for (const file of files) {
        try {
          const content = readFileSync(join(this.storePath, file), 'utf-8');
          const entries = JSON.parse(content) as VectorEntry[];
          
          for (const entry of entries) {
            this.vectors.set(entry.id, entry);
          }
        } catch (error) {
          logger.warn(`Failed to load vector file ${file}:`, error);
        }
      }
      
      this.loaded = true;
      logger.info(`Loaded ${this.vectors.size} vectors from store`);
    } catch (error) {
      logger.warn('Failed to load vectors:', error);
      this.loaded = true;
    }
  }

  async add(id: string, vector: number[]): Promise<void> {
    this.load();
    
    this.vectors.set(id, {
      id,
      vector,
      timestamp: Date.now(),
    });
    
    this.dirty = true;
  }

  async addBatch(entries: Array<{ id: string; vector: number[] }>): Promise<void> {
    this.load();
    
    for (const entry of entries) {
      this.vectors.set(entry.id, {
        id: entry.id,
        vector: entry.vector,
        timestamp: Date.now(),
      });
    }
    
    this.dirty = true;
  }

  get(id: string): number[] | null {
    this.load();
    return this.vectors.get(id)?.vector || null;
  }

  delete(id: string): boolean {
    this.load();
    const result = this.vectors.delete(id);
    if (result) {
      this.dirty = true;
    }
    return result;
  }

  search(query: number[], k: number = 10, filter?: (id: string) => boolean): Array<{ id: string; score: number }> {
    this.load();
    
    const scores: Array<{ id: string; score: number }> = [];
    
    for (const [id, entry] of this.vectors) {
      if (filter && !filter(id)) continue;
      
      const score = cosineSimilarity(query, entry.vector);
      scores.push({ id, score });
    }
    
    scores.sort((a, b) => b.score - a.score);
    
    return scores.slice(0, k);
  }

  searchWithThreshold(
    query: number[],
    threshold: number = 0.7,
    maxResults: number = 100
  ): Array<{ id: string; score: number }> {
    this.load();
    
    const scores: Array<{ id: string; score: number }> = [];
    
    for (const [id, entry] of this.vectors) {
      const score = cosineSimilarity(query, entry.vector);
      if (score >= threshold) {
        scores.push({ id, score });
      }
    }
    
    scores.sort((a, b) => b.score - a.score);
    
    return scores.slice(0, maxResults);
  }

  count(): number {
    this.load();
    return this.vectors.size;
  }

  has(id: string): boolean {
    this.load();
    return this.vectors.has(id);
  }

  clear(): void {
    this.vectors.clear();
    this.dirty = true;
  }

  save(): void {
    if (!this.dirty) return;
    
    try {
      const entries = Array.from(this.vectors.values());
      const chunkSize = 10000;
      
      for (let i = 0; i < entries.length; i += chunkSize) {
        const chunk = entries.slice(i, i + chunkSize);
        const fileName = `vectors_${Math.floor(i / chunkSize)}.json`;
        writeFileSync(join(this.storePath, fileName), JSON.stringify(chunk, null, 2));
      }
      
      this.dirty = false;
      logger.debug(`Saved ${this.vectors.size} vectors to store`);
    } catch (error) {
      logger.error('Failed to save vectors:', error);
    }
  }

  startAutoSave(intervalMs: number = 30000): void {
    if (this.saveInterval) {
      clearInterval(this.saveInterval);
    }
    
    this.saveInterval = setInterval(() => {
      this.save();
    }, intervalMs);
  }

  stopAutoSave(): void {
    if (this.saveInterval) {
      clearInterval(this.saveInterval);
      this.saveInterval = null;
    }
  }

  close(): void {
    this.stopAutoSave();
    this.save();
  }

  getStats(): { count: number; memoryEstimateMB: number } {
    this.load();
    
    let vectorSize = 0;
    for (const entry of this.vectors.values()) {
      vectorSize += entry.vector.length * 8;
    }
    
    return {
      count: this.vectors.size,
      memoryEstimateMB: vectorSize / (1024 * 1024),
    };
  }
}
