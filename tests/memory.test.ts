import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import Database from 'better-sqlite3';
import { join } from 'path';
import { rmSync, mkdirSync, existsSync } from 'fs';
import { MessageStore } from '../src/memory/message-store';
import { ConversationStore } from '../src/memory/conversation-store';
import { EntityStore } from '../src/memory/entity-store';
import { VectorStore } from '../src/memory/vector-store';
import { HybridRetriever } from '../src/memory/hybrid-retriever';
import { EmbeddingEngine } from '../src/embedding/embedding-engine';
import { createDatabase } from '../src/storage/database';
import type { AppConfig } from '../src/types/config';

const TEST_DIR = join(process.cwd(), 'test-data');
const TEST_CONFIG: AppConfig = {
  llm: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    max_tokens: 100,
    temperature: 0.7,
    system_prompt: 'You are a test assistant.',
    streaming: false,
    api_key: process.env.GROQ_API_KEY,
  },
  embedding: {
    provider: 'local',
    model: 'Xenova/all-MiniLM-L6-v2',
    dimensions: 384,
    cache_enabled: true,
    cache_size_mb: 10,
  },
  memory: {
    storage_path: join(TEST_DIR, 'test.db'),
    vector_db_path: join(TEST_DIR, 'vectors'),
    max_hot_cache_size_mb: 10,
    default_retrieval_limit: 10,
    importance_decay_rate: 0.01,
  },
  personality: {
    learning_rate: 0.1,
    min_samples_for_confidence: 5,
    adaptation_threshold: 0.05,
  },
  proactive: {
    enabled: true,
    check_interval_ms: 1000,
    max_actions_per_session: 5,
    min_time_between_actions_ms: 1000,
  },
  log_level: 'error',
  data_dir: TEST_DIR,
};

describe('Database Layer', () => {
  let db: Database.Database;

  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    db = createDatabase(TEST_CONFIG);
  });

  afterAll(() => {
    db.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should create all required tables', () => {
    const tables = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table'
    `).all() as { name: string }[];
    
    const tableNames = tables.map(t => t.name);
    expect(tableNames).toContain('conversations');
    expect(tableNames).toContain('messages');
    expect(tableNames).toContain('entities');
    expect(tableNames).toContain('relationships');
    expect(tableNames).toContain('message_entities');
    expect(tableNames).toContain('personality_profiles');
    expect(tableNames).toContain('triggers');
    expect(tableNames).toContain('proactive_actions');
    expect(tableNames).toContain('conversation_summaries');
  });

  test('should have FTS5 virtual tables', () => {
    const tables = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%_fts'
    `).all() as { name: string }[];
    
    const tableNames = tables.map(t => t.name);
    expect(tableNames).toContain('messages_fts');
    expect(tableNames).toContain('entities_fts');
  });

  test('should have proper indexes', () => {
    const indexes = db.pragma('index_list(messages)') as { name: string }[];
    expect(indexes.length).toBeGreaterThan(0);
  });
});

describe('MessageStore', () => {
  let db: Database.Database;
  let messageStore: MessageStore;
  let conversationStore: ConversationStore;

  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    db = createDatabase(TEST_CONFIG);
    messageStore = new MessageStore(db);
    conversationStore = new ConversationStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should create a message', () => {
    const conv = conversationStore.create({ title: 'Test Conversation' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Hello, this is a test message.',
      tokens: 10,
    });

    expect(msg.id).toBeDefined();
    expect(msg.content).toBe('Hello, this is a test message.');
    expect(msg.role).toBe('user');
    expect(msg.tokens).toBe(10);
  });

  test('should retrieve message by id', () => {
    const conv = conversationStore.create({ title: 'Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'assistant',
      content: 'Test response',
      tokens: 5,
    });

    const retrieved = messageStore.getById(msg.id);
    expect(retrieved).not.toBeNull();
    expect(retrieved?.content).toBe('Test response');
  });

  test('should get messages by conversation', () => {
    const conv = conversationStore.create({ title: 'Multi-message' });
    
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'Msg 1', tokens: 1 });
    messageStore.create({ conversation_id: conv.id, role: 'assistant', content: 'Msg 2', tokens: 1 });
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'Msg 3', tokens: 1 });

    const messages = messageStore.getByConversation(conv.id);
    expect(messages.length).toBe(3);
  });

  test('should update message', () => {
    const conv = conversationStore.create({ title: 'Update Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Original content',
      tokens: 5,
    });

    const updated = messageStore.update(msg.id, { 
      content: 'Updated content',
      importance_score: 0.9,
    });

    expect(updated?.content).toBe('Updated content');
    expect(updated?.importance_score).toBe(0.9);
  });

  test('should delete message', () => {
    const conv = conversationStore.create({ title: 'Delete Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'To be deleted',
      tokens: 3,
    });

    const result = messageStore.delete(msg.id);
    expect(result).toBe(true);

    const retrieved = messageStore.getById(msg.id);
    expect(retrieved).toBeNull();
  });

  test('should perform full-text search', () => {
    const conv = conversationStore.create({ title: 'FTS Test' });
    
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'The quick brown fox jumps', tokens: 5 });
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'Lazy dog sleeps', tokens: 3 });
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'Quick thinking required', tokens: 3 });

    const results = messageStore.searchFullText('quick');
    expect(results.length).toBeGreaterThan(0);
  });

  test('should record recall count', () => {
    const conv = conversationStore.create({ title: 'Recall Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Recall test message',
      tokens: 3,
    });

    messageStore.recordRecall(msg.id);
    messageStore.recordRecall(msg.id);
    messageStore.recordRecall(msg.id);

    const retrieved = messageStore.getById(msg.id);
    expect(retrieved?.recall_count).toBe(3);
  });
});

describe('ConversationStore', () => {
  let db: Database.Database;
  let conversationStore: ConversationStore;

  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    db = createDatabase(TEST_CONFIG);
    conversationStore = new ConversationStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should create conversation', () => {
    const conv = conversationStore.create({ title: 'New Conversation' });
    expect(conv.id).toBeDefined();
    expect(conv.title).toBe('New Conversation');
    expect(conv.message_count).toBe(0);
  });

  test('should end conversation', () => {
    const conv = conversationStore.create({ title: 'To End' });
    expect(conv.ended_at).toBeNull();

    const ended = conversationStore.end(conv.id);
    expect(ended?.ended_at).not.toBeNull();
  });

  test('should update conversation summary', () => {
    const conv = conversationStore.create({ title: 'Summary Test' });
    conversationStore.updateSummary(conv.id, 'This is a summary of the conversation.');

    const retrieved = conversationStore.getById(conv.id);
    expect(retrieved?.summary).toBe('This is a summary of the conversation.');
  });

  test('should add topics', () => {
    const conv = conversationStore.create({ title: 'Topics Test' });
    conversationStore.addTopic(conv.id, 'programming');
    conversationStore.addTopic(conv.id, 'typescript');

    const retrieved = conversationStore.getById(conv.id);
    expect(retrieved?.topics).toContain('programming');
    expect(retrieved?.topics).toContain('typescript');
  });
});

describe('EntityStore', () => {
  let db: Database.Database;
  let entityStore: EntityStore;
  let messageStore: MessageStore;
  let conversationStore: ConversationStore;

  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    db = createDatabase(TEST_CONFIG);
    entityStore = new EntityStore(db);
    messageStore = new MessageStore(db);
    conversationStore = new ConversationStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should create entity', () => {
    const entity = entityStore.create({ name: 'John Doe', type: 'person' });
    expect(entity.id).toBeDefined();
    expect(entity.name).toBe('John Doe');
    expect(entity.type).toBe('person');
  });

  test('should find or create entity', () => {
    const entity1 = entityStore.findOrCreate('Alice', 'person');
    const entity2 = entityStore.findOrCreate('Alice', 'person');
    
    expect(entity1.id).toBe(entity2.id);
  });

  test('should record entity mentions', () => {
    const entity = entityStore.create({ name: 'Bob', type: 'person' });
    const conv = conversationStore.create({ title: 'Entity Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Bob is here',
      tokens: 3,
    });

    entityStore.recordMention(entity.id, msg.id, 0.95, 'Bob is here');

    const messages = entityStore.getMessagesForEntity(entity.id);
    expect(messages).toContain(msg.id);
  });

  test('should create relationships', () => {
    const entityA = entityStore.create({ name: 'Person A', type: 'person' });
    const entityB = entityStore.create({ name: 'Person B', type: 'person' });

    const rel = entityStore.createRelationship(entityA.id, entityB.id, 'friend', 0.8, 'They are friends');

    expect(rel.entity_a).toBe(entityA.id);
    expect(rel.entity_b).toBe(entityB.id);
    expect(rel.type).toBe('friend');
    expect(rel.strength).toBe(0.8);
  });

  test('should get related entities', () => {
    const entityA = entityStore.create({ name: 'Node A', type: 'concept' });
    const entityB = entityStore.create({ name: 'Node B', type: 'concept' });
    const entityC = entityStore.create({ name: 'Node C', type: 'concept' });

    entityStore.createRelationship(entityA.id, entityB.id, 'related', 0.7);
    entityStore.createRelationship(entityB.id, entityC.id, 'related', 0.7);

    const related = entityStore.getRelatedEntities(entityA.id, 1);
    expect(related.length).toBeGreaterThan(0);
  });
});

describe('VectorStore', () => {
  let vectorStore: VectorStore;

  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    vectorStore = new VectorStore(TEST_CONFIG.memory.vector_db_path);
    vectorStore.load();
  });

  afterAll(() => {
    vectorStore.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should add and retrieve vectors', async () => {
    const embedding = new Array(384).fill(0).map(() => Math.random());
    await vectorStore.add('test-1', embedding);

    const retrieved = vectorStore.get('test-1');
    expect(retrieved).not.toBeNull();
    expect(retrieved?.length).toBe(384);
  });

  test('should search similar vectors', async () => {
    const baseVector = new Array(384).fill(0).map((_, i) => i / 384);
    const similarVector = baseVector.map(v => v + 0.01);
    const differentVector = new Array(384).fill(0).map(() => Math.random());

    await vectorStore.add('similar', similarVector);
    await vectorStore.add('different', differentVector);

    const results = vectorStore.search(baseVector, 2);
    expect(results.length).toBe(2);
    expect(results[0].id).toBe('similar');
    expect(results[0].score).toBeGreaterThan(results[1].score);
  });

  test('should delete vectors', async () => {
    const embedding = new Array(384).fill(0);
    await vectorStore.add('to-delete', embedding);

    expect(vectorStore.has('to-delete')).toBe(true);

    vectorStore.delete('to-delete');
    expect(vectorStore.has('to-delete')).toBe(false);
  });

  test('should provide statistics', async () => {
    const stats = vectorStore.getStats();
    expect(stats.count).toBeGreaterThanOrEqual(0);
    expect(stats.memoryEstimateMB).toBeGreaterThanOrEqual(0);
  });
});

describe('EmbeddingEngine', () => {
  let embeddingEngine: EmbeddingEngine;

  beforeAll(async () => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    embeddingEngine = new EmbeddingEngine(TEST_CONFIG.embedding);
    await embeddingEngine.initialize();
  });

  test('should initialize successfully', () => {
    expect(embeddingEngine.isInitialized()).toBe(true);
  });

  test('should generate embeddings', async () => {
    const result = await embeddingEngine.embed('Hello, world!');
    
    expect(result.embedding).toBeDefined();
    expect(result.embedding.length).toBeGreaterThan(0);
    expect(result.model).toBe(TEST_CONFIG.embedding.model);
    expect(result.dimensions).toBe(result.embedding.length);
  });

  test('should generate consistent embeddings for same text', async () => {
    const text = 'Consistent test';
    const result1 = await embeddingEngine.embed(text);
    const result2 = await embeddingEngine.embed(text);

    expect(result1.embedding).toEqual(result2.embedding);
  });

  test('should use cache', async () => {
    await embeddingEngine.embed('Cache test');
    const stats = embeddingEngine.getCacheStats();
    expect(stats.size).toBeGreaterThan(0);
  });

  test('should generate batch embeddings', async () => {
    const texts = ['First text', 'Second text', 'Third text'];
    const results = await embeddingEngine.embedBatch(texts);

    expect(results.length).toBe(3);
    for (const result of results) {
      expect(result.embedding.length).toBeGreaterThan(0);
    }
  });
});

describe('HybridRetriever', () => {
  let db: Database.Database;
  let messageStore: MessageStore;
  let conversationStore: ConversationStore;
  let entityStore: EntityStore;
  let vectorStore: VectorStore;
  let embeddingEngine: EmbeddingEngine;
  let retriever: HybridRetriever;

  beforeAll(async () => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
    db = createDatabase(TEST_CONFIG);
    messageStore = new MessageStore(db);
    conversationStore = new ConversationStore(db);
    entityStore = new EntityStore(db);
    vectorStore = new VectorStore(TEST_CONFIG.memory.vector_db_path);
    vectorStore.load();
    embeddingEngine = new EmbeddingEngine(TEST_CONFIG.embedding);
    await embeddingEngine.initialize();
    retriever = new HybridRetriever(messageStore, vectorStore, entityStore, embeddingEngine);

    const conv = conversationStore.create({ title: 'Retrieval Test' });
    
    const messages = [
      'The capital of France is Paris.',
      'Python is a popular programming language.',
      'Machine learning is a subset of artificial intelligence.',
      'The Eiffel Tower is in Paris, France.',
      'TypeScript adds types to JavaScript.',
    ];

    for (const content of messages) {
      const msg = messageStore.create({
        conversation_id: conv.id,
        role: 'user',
        content,
        tokens: content.split(' ').length,
      });
      
      const embedding = await embeddingEngine.embed(content);
      await vectorStore.add(msg.id, embedding.embedding);
    }
  });

  afterAll(() => {
    vectorStore.close();
    db.close();
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  test('should retrieve by vector similarity', async () => {
    const result = await retriever.retrieve({
      query: 'What is the capital of France?',
      types: ['vector'],
      limit: 3,
    });

    expect(result.messages.length).toBeGreaterThan(0);
    expect(result.retrieval_types_used).toContain('vector');
  });

  test('should retrieve by full-text search', async () => {
    const result = await retriever.retrieve({
      query: 'Paris',
      types: ['fulltext'],
      limit: 5,
    });

    expect(result.messages.length).toBeGreaterThan(0);
    expect(result.retrieval_types_used).toContain('fulltext');
  });

  test('should do hybrid retrieval', async () => {
    const result = await retriever.retrieve({
      query: 'programming language',
      types: ['hybrid'],
      limit: 5,
    });

    expect(result.retrieval_types_used.length).toBeGreaterThan(0);
    expect(result.total_found).toBeGreaterThan(0);
  });

  test('should include context when requested', async () => {
    const result = await retriever.retrieve({
      query: 'France',
      include_context: true,
      context_window: 2,
      limit: 3,
    });

    expect(result.messages.length).toBeGreaterThan(0);
  });
});

console.log('All test modules loaded successfully!');
