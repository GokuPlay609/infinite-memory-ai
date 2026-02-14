import type { Message, MessageSearchResult } from '../types/message';
import type { RetrievalOptions, RetrievalResult } from '../types/memory';
import { MessageStore } from './message-store';
import { VectorStore } from './vector-store';
import { EntityStore } from './entity-store';
import { EmbeddingEngine } from '../embedding/embedding-engine';
import { logger } from '../utils/logger';

export class HybridRetriever {
  constructor(
    private messageStore: MessageStore,
    private vectorStore: VectorStore,
    private entityStore: EntityStore,
    private embeddingEngine: EmbeddingEngine
  ) {}

  async retrieve(options: RetrievalOptions): Promise<RetrievalResult> {
    const {
      query,
      types = ['hybrid'],
      limit = 20,
      min_score = 0.1,
      include_context = false,
      context_window = 2,
      date_range,
      entity_filter,
      conversation_filter,
      importance_weight = 0.3,
      recency_weight = 0.2,
    } = options;

    const results: Map<string, MessageSearchResult> = new Map();
    const typesUsed: RetrievalResult['retrieval_types_used'] = [];
    
    let queryEmbedding: number[] | undefined;
    let expandedQuery = query;

    const useVector = types.includes('vector') || types.includes('hybrid');
    const useFullText = types.includes('fulltext') || types.includes('hybrid');
    const useEntity = types.includes('entity');
    const useTemporal = types.includes('temporal');

    if (useVector) {
      try {
        const embeddingResult = await this.embeddingEngine.embed(query);
        queryEmbedding = embeddingResult.embedding;
        typesUsed.push('vector');
        
        const vectorResults = this.vectorStore.search(queryEmbedding, limit * 2);
        
        for (const result of vectorResults) {
          if (result.score < min_score) continue;
          
          const message = this.messageStore.getById(result.id);
          if (!message) continue;
          
          if (date_range) {
            if (date_range.start && message.timestamp < date_range.start) continue;
            if (date_range.end && message.timestamp > date_range.end) continue;
          }
          
          if (conversation_filter && !conversation_filter.includes(message.conversation_id)) continue;
          
          const finalScore = this.applyWeights(
            result.score,
            message.importance_score,
            message.timestamp,
            importance_weight,
            recency_weight
          );
          
          const existing = results.get(message.id);
          if (!existing || finalScore > existing.relevance_score) {
            results.set(message.id, {
              ...message,
              relevance_score: finalScore,
              search_type: 'vector',
            });
          }
        }
      } catch (error) {
        logger.warn('Vector search failed:', error);
      }
    }

    if (useFullText) {
      try {
        typesUsed.push('fulltext');
        
        const ftsQuery = this.expandQuery(query);
        expandedQuery = ftsQuery;
        
        const ftsResults = this.messageStore.searchFullText(ftsQuery, limit * 2);
        
        for (const result of ftsResults) {
          if (date_range) {
            if (date_range.start && result.timestamp < date_range.start) continue;
            if (date_range.end && result.timestamp > date_range.end) continue;
          }
          
          if (conversation_filter && !conversation_filter.includes(result.conversation_id)) continue;
          
          const normalizedScore = Math.max(0, Math.min(1, result.relevance_score + 1));
          const finalScore = this.applyWeights(
            normalizedScore,
            result.importance_score,
            result.timestamp,
            importance_weight,
            recency_weight
          );
          
          const existing = results.get(result.id);
          if (!existing) {
            results.set(result.id, {
              ...result,
              relevance_score: finalScore,
              search_type: 'fulltext',
            });
          } else if (existing.search_type === 'vector') {
            results.set(result.id, {
              ...result,
              relevance_score: (existing.relevance_score + finalScore) / 2,
              search_type: 'vector',
            });
          }
        }
      } catch (error) {
        logger.warn('Full-text search failed:', error);
      }
    }

    if (useEntity && entity_filter && entity_filter.length > 0) {
      try {
        typesUsed.push('entity');
        
        for (const entityName of entity_filter) {
          const entity = this.entityStore.getByName(entityName);
          if (!entity) continue;
          
          const messageIds = this.entityStore.getMessagesForEntity(entity.id, limit);
          
          for (const messageId of messageIds) {
            const message = this.messageStore.getById(messageId);
            if (!message) continue;
            
            if (date_range) {
              if (date_range.start && message.timestamp < date_range.start) continue;
              if (date_range.end && message.timestamp > date_range.end) continue;
            }
            
            if (conversation_filter && !conversation_filter.includes(message.conversation_id)) continue;
            
            const existing = results.get(message.id);
            const score = existing ? existing.relevance_score + 0.3 : 0.7;
            
            results.set(message.id, {
              ...message,
              relevance_score: Math.min(1, score),
              search_type: 'entity',
            });
          }
        }
      } catch (error) {
        logger.warn('Entity search failed:', error);
      }
    }

    if (useTemporal && date_range) {
      try {
        typesUsed.push('temporal');
        
        const temporalResults = this.messageStore.searchByDateRange(
          date_range.start || new Date(0),
          date_range.end || new Date(),
          limit * 2
        );
        
        for (const message of temporalResults) {
          if (conversation_filter && !conversation_filter.includes(message.conversation_id)) continue;
          
          const recencyScore = this.calculateRecencyScore(message.timestamp);
          const finalScore = this.applyWeights(
            recencyScore,
            message.importance_score,
            message.timestamp,
            importance_weight,
            recency_weight
          );
          
          const existing = results.get(message.id);
          if (!existing || finalScore > existing.relevance_score) {
            results.set(message.id, {
              ...message,
              relevance_score: finalScore,
              search_type: 'temporal',
            });
          }
        }
      } catch (error) {
        logger.warn('Temporal search failed:', error);
      }
    }

    let sortedResults = Array.from(results.values())
      .sort((a, b) => b.relevance_score - a.relevance_score)
      .slice(0, limit);

    if (include_context && sortedResults.length > 0) {
      sortedResults = this.expandContext(sortedResults, context_window);
    }

    for (const result of sortedResults) {
      this.messageStore.recordRecall(result.id);
    }

    return {
      messages: sortedResults,
      total_found: results.size,
      retrieval_types_used: typesUsed,
      query_embedding: queryEmbedding,
      expanded_query: expandedQuery,
    };
  }

  private expandQuery(query: string): string {
    const words = query.split(/\s+/);
    const expanded = words.map(word => {
      if (word.length > 3) {
        return `${word}*`;
      }
      return word;
    });
    return expanded.join(' ');
  }

  private applyWeights(
    baseScore: number,
    importance: number,
    timestamp: Date,
    importanceWeight: number,
    recencyWeight: number
  ): number {
    const recencyScore = this.calculateRecencyScore(timestamp);
    
    const baseWeight = 1 - importanceWeight - recencyWeight;
    
    return (
      baseScore * baseWeight +
      importance * importanceWeight +
      recencyScore * recencyWeight
    );
  }

  private calculateRecencyScore(timestamp: Date): number {
    const now = Date.now();
    const messageTime = timestamp.getTime();
    const ageMs = now - messageTime;
    const ageDays = ageMs / (1000 * 60 * 60 * 24);
    
    if (ageDays < 1) return 1;
    if (ageDays < 7) return 0.9;
    if (ageDays < 30) return 0.7;
    if (ageDays < 90) return 0.5;
    if (ageDays < 365) return 0.3;
    return 0.1;
  }

  private expandContext(results: MessageSearchResult[], windowSize: number): MessageSearchResult[] {
    const expanded: Map<string, MessageSearchResult> = new Map();
    
    for (const result of results) {
      expanded.set(result.id, result);
      
      let currentId: string | null = result.id;
      for (let i = 0; i < windowSize; i++) {
        const msg = this.messageStore.getById(currentId);
        if (!msg || !msg.prev_msg_id) break;
        
        const prevMsg = this.messageStore.getById(msg.prev_msg_id);
        if (prevMsg && !expanded.has(prevMsg.id)) {
          expanded.set(prevMsg.id, {
            ...prevMsg,
            relevance_score: result.relevance_score * 0.5,
            search_type: result.search_type,
          });
        }
        currentId = msg.prev_msg_id;
      }
      
      currentId = result.id;
      for (let i = 0; i < windowSize; i++) {
        const msg = this.messageStore.getById(currentId);
        if (!msg || !msg.next_msg_id) break;
        
        const nextMsg = this.messageStore.getById(msg.next_msg_id);
        if (nextMsg && !expanded.has(nextMsg.id)) {
          expanded.set(nextMsg.id, {
            ...nextMsg,
            relevance_score: result.relevance_score * 0.5,
            search_type: result.search_type,
          });
        }
        currentId = msg.next_msg_id;
      }
    }
    
    return Array.from(expanded.values()).sort((a, b) => 
      a.timestamp.getTime() - b.timestamp.getTime()
    );
  }

  async findSimilarMessages(messageId: string, limit: number = 10): Promise<MessageSearchResult[]> {
    const message = this.messageStore.getById(messageId);
    if (!message) {
      throw new Error(`Message not found: ${messageId}`);
    }

    const embedding = this.vectorStore.get(messageId);
    if (!embedding) {
      throw new Error(`Embedding not found for message: ${messageId}`);
    }

    const results = this.vectorStore.search(embedding, limit + 1);
    
    return results
      .filter(r => r.id !== messageId)
      .slice(0, limit)
      .map(result => {
        const msg = this.messageStore.getById(result.id);
        if (!msg) throw new Error(`Message not found: ${result.id}`);
        return {
          ...msg,
          relevance_score: result.score,
          search_type: 'vector' as const,
        };
      });
  }

  async searchByEmbedding(
    embedding: number[],
    limit: number = 20,
    minScore: number = 0.5
  ): Promise<MessageSearchResult[]> {
    const results = this.vectorStore.searchWithThreshold(embedding, minScore, limit);
    
    return results.map(result => {
      const msg = this.messageStore.getById(result.id);
      if (!msg) throw new Error(`Message not found: ${result.id}`);
      return {
        ...msg,
        relevance_score: result.score,
        search_type: 'vector' as const,
      };
    });
  }
}
