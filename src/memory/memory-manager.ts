import Database from 'better-sqlite3';
import type { AppConfig, MemoryStats } from '../types/config';
import type { Message, MessageInsert, MessageFilter, MessageSearchResult } from '../types/message';
import type { Conversation, ConversationInsert, ConversationFilter } from '../types/conversation';
import type { Entity, EntityInsert, EntityFilter, Relationship } from '../types/entity';
import type { RetrievalOptions, RetrievalResult } from '../types/memory';
import { createDatabase } from '../storage/database';
import { MessageStore } from './message-store';
import { ConversationStore } from './conversation-store';
import { EntityStore } from './entity-store';
import { VectorStore } from './vector-store';
import { HybridRetriever } from './hybrid-retriever';
import { EmbeddingEngine } from '../embedding/embedding-engine';
import { logger } from '../utils/logger';

export class MemoryManager {
  private db: Database.Database;
  private messageStore: MessageStore;
  private conversationStore: ConversationStore;
  private entityStore: EntityStore;
  private vectorStore: VectorStore;
  private embeddingEngine: EmbeddingEngine;
  private retriever: HybridRetriever;
  private config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
    this.db = createDatabase(config);
    
    this.messageStore = new MessageStore(this.db);
    this.conversationStore = new ConversationStore(this.db);
    this.entityStore = new EntityStore(this.db);
    this.vectorStore = new VectorStore(config.memory.vector_db_path);
    this.embeddingEngine = new EmbeddingEngine(config.embedding);
    this.retriever = new HybridRetriever(
      this.messageStore,
      this.vectorStore,
      this.entityStore,
      this.embeddingEngine
    );

    this.vectorStore.load();
    this.vectorStore.startAutoSave(30000);
    
    logger.info('Memory manager initialized');
  }

  async initialize(): Promise<void> {
    await this.embeddingEngine.initialize();
    logger.info('Memory manager fully initialized');
  }

  // Message operations
  createMessage(data: MessageInsert): Message {
    return this.messageStore.create(data);
  }

  getMessage(id: string): Message | null {
    return this.messageStore.getById(id);
  }

  getMessages(filter: MessageFilter): Message[] {
    return this.messageStore.getByFilter(filter);
  }

  getConversationMessages(conversationId: string, limit?: number): Message[] {
    return this.messageStore.getByConversation(conversationId, limit);
  }

  updateMessage(id: string, updates: Partial<MessageInsert>): Message | null {
    return this.messageStore.update(id, updates);
  }

  deleteMessage(id: string): boolean {
    this.vectorStore.delete(id);
    return this.messageStore.delete(id);
  }

  // Conversation operations
  createConversation(data?: ConversationInsert): Conversation {
    return this.conversationStore.create(data);
  }

  getConversation(id: string): Conversation | null {
    return this.conversationStore.getById(id);
  }

  getConversations(filter?: ConversationFilter): Conversation[] {
    return filter 
      ? this.conversationStore.getByFilter(filter)
      : this.conversationStore.getRecent(100);
  }

  getActiveConversation(): Conversation | null {
    return this.conversationStore.getActive();
  }

  updateConversation(id: string, updates: Partial<ConversationInsert>): Conversation | null {
    return this.conversationStore.update(id, updates);
  }

  endConversation(id: string): Conversation | null {
    return this.conversationStore.end(id);
  }

  deleteConversation(id: string): boolean {
    const messages = this.messageStore.getByConversation(id);
    for (const msg of messages) {
      this.vectorStore.delete(msg.id);
    }
    return this.conversationStore.delete(id);
  }

  // Entity operations
  createEntity(data: EntityInsert): Entity {
    return this.entityStore.create(data);
  }

  getEntity(id: string): Entity | null {
    return this.entityStore.getById(id);
  }

  getEntityByName(name: string): Entity | null {
    return this.entityStore.getByName(name);
  }

  getEntities(filter?: EntityFilter): Entity[] {
    return filter 
      ? this.entityStore.getByFilter(filter)
      : this.entityStore.getByType('other', 100);
  }

  updateEntity(id: string, updates: Partial<EntityInsert>): Entity | null {
    return this.entityStore.update(id, updates);
  }

  deleteEntity(id: string): boolean {
    return this.entityStore.delete(id);
  }

  recordEntityMention(entityId: string, messageId: string, confidence?: number, context?: string): void {
    this.entityStore.recordMention(entityId, messageId, confidence, context);
  }

  getEntityRelationships(entityId: string): Relationship[] {
    return this.entityStore.getRelationships(entityId);
  }

  createRelationship(entityAId: string, entityBId: string, type: string, strength?: number, context?: string): Relationship {
    return this.entityStore.createRelationship(entityAId, entityBId, type, strength, context);
  }

  // Embedding operations
  async generateEmbedding(text: string): Promise<{ embedding: number[]; model: string }> {
    const result = await this.embeddingEngine.embed(text);
    return { embedding: result.embedding, model: result.model };
  }

  async embedAndStore(messageId: string, text: string): Promise<void> {
    const result = await this.embeddingEngine.embed(text);
    await this.vectorStore.add(messageId, result.embedding);
    this.messageStore.updateEmbedding(messageId, result.embedding, result.model);
  }

  // Retrieval operations
  async retrieve(options: RetrievalOptions): Promise<RetrievalResult> {
    return this.retriever.retrieve(options);
  }

  async search(query: string, limit: number = 20): Promise<MessageSearchResult[]> {
    const result = await this.retriever.retrieve({ query, limit });
    return result.messages;
  }

  searchFullText(query: string, limit: number = 20): MessageSearchResult[] {
    return this.messageStore.searchFullText(query, limit);
  }

  async findSimilarMessages(messageId: string, limit: number = 10): Promise<MessageSearchResult[]> {
    return this.retriever.findSimilarMessages(messageId, limit);
  }

  // Statistics
  getStats(): MemoryStats {
    const vectorStats = this.vectorStore.getStats();
    
    let oldestMessage: Date | null = null;
    let newestMessage: Date | null = null;
    
    try {
      const oldestRow = this.db.prepare('SELECT MIN(timestamp) as oldest FROM messages').get() as { oldest: string } | undefined;
      const newestRow = this.db.prepare('SELECT MAX(timestamp) as newest FROM messages').get() as { newest: string } | undefined;
      
      if (oldestRow?.oldest) oldestMessage = new Date(oldestRow.oldest);
      if (newestRow?.newest) newestMessage = new Date(newestRow.newest);
    } catch {
      // Ignore
    }

    const totalTokens = (this.db.prepare('SELECT SUM(total_tokens) as total FROM conversations').get() as { total: number | null })?.total || 0;
    
    let dbSize = 0;
    try {
      const stat = this.db.prepare('SELECT page_count * page_size as size FROM pragma_page_count(), pragma_page_size()').get() as { size: number };
      dbSize = stat.size;
    } catch {
      // Ignore
    }

    return {
      total_messages: this.messageStore.count(),
      total_conversations: this.conversationStore.count(),
      total_entities: this.entityStore.count(),
      total_tokens: totalTokens,
      oldest_message: oldestMessage,
      newest_message: newestMessage,
      average_messages_per_conversation: this.conversationStore.count() > 0
        ? Math.round(this.messageStore.count() / this.conversationStore.count())
        : 0,
      storage_size_mb: dbSize / (1024 * 1024) + vectorStats.memoryEstimateMB,
      vector_count: vectorStats.count,
    };
  }

  // Import/Export
  async exportData(): Promise<{
    conversations: Conversation[];
    messages: Message[];
    entities: Entity[];
    config: AppConfig;
  }> {
    const conversations = this.conversationStore.getRecent(10000);
    const entities = this.entityStore.getByFilter({ limit: 10000 });
    const messages: Message[] = [];
    
    for (const conv of conversations) {
      messages.push(...this.messageStore.getByConversation(conv.id));
    }

    return {
      conversations,
      messages,
      entities,
      config: this.config,
    };
  }

  async importData(data: {
    conversations?: Conversation[];
    messages?: Message[];
    entities?: Entity[];
  }): Promise<{ imported: { conversations: number; messages: number; entities: number } }> {
    let importedConversations = 0;
    let importedMessages = 0;
    let importedEntities = 0;

    if (data.entities) {
      for (const entity of data.entities) {
        try {
          this.entityStore.create({
            name: entity.name,
            type: entity.type,
            aliases: entity.aliases,
            attributes: entity.attributes,
          });
          importedEntities++;
        } catch (error) {
          logger.warn(`Failed to import entity ${entity.name}:`, error);
        }
      }
    }

    if (data.conversations) {
      for (const conv of data.conversations) {
        try {
          this.conversationStore.create({
            title: conv.title,
            started_at: conv.started_at,
            ended_at: conv.ended_at,
            topics: conv.topics,
            participants: conv.participants,
            metadata: conv.metadata,
          });
          importedConversations++;
        } catch (error) {
          logger.warn(`Failed to import conversation ${conv.id}:`, error);
        }
      }
    }

    if (data.messages) {
      for (const msg of data.messages) {
        try {
          const created = this.messageStore.create({
            conversation_id: msg.conversation_id,
            role: msg.role,
            content: msg.content,
            tokens: msg.tokens,
            timestamp: msg.timestamp,
            topics: msg.topics,
            entities: msg.entities,
            sentiment: msg.sentiment,
            importance_score: msg.importance_score,
            metadata: msg.metadata,
          });
          
          if (msg.embedding) {
            await this.vectorStore.add(created.id, msg.embedding);
          }
          
          importedMessages++;
        } catch (error) {
          logger.warn(`Failed to import message ${msg.id}:`, error);
        }
      }
    }

    return {
      imported: {
        conversations: importedConversations,
        messages: importedMessages,
        entities: importedEntities,
      },
    };
  }

  // Cleanup
  close(): void {
    this.vectorStore.close();
    this.db.close();
    logger.info('Memory manager closed');
  }

  vacuum(): void {
    this.db.pragma('vacuum');
    logger.info('Database vacuumed');
  }

  clearCache(): void {
    this.embeddingEngine.clearCache();
    logger.info('Embedding cache cleared');
  }
}
