import Database from 'better-sqlite3';
import { join } from 'path';
import { rmSync, mkdirSync, existsSync, writeFileSync } from 'fs';
import { MessageStore } from '../src/memory/message-store';
import { ConversationStore } from '../src/memory/conversation-store';
import { EntityStore } from '../src/memory/entity-store';
import { VectorStore } from '../src/memory/vector-store';
import { HybridRetriever } from '../src/memory/hybrid-retriever';
import { EmbeddingEngine } from '../src/embedding/embedding-engine';
import { PersonalityEngine } from '../src/personality/personality-engine';
import { ProactiveEngine } from '../src/proactive/proactive-engine';
import { LLMClient } from '../src/llm/llm-client';
import { MemoryManager } from '../src/memory/memory-manager';
import { createDatabase } from '../src/storage/database';
import type { AppConfig } from '../src/types/config';
import { cosineSimilarity } from '../src/embedding/embedding-engine';

const TEST_DIR = join(process.cwd(), 'test-data');
const TEST_CONFIG: AppConfig = {
  llm: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    max_tokens: 100,
    temperature: 0.7,
    system_prompt: 'You are a test assistant. Respond briefly.',
    streaming: false,
    api_key: process.env.GROQ_API_KEY || '',
  },
  embedding: {
    provider: 'local',
    model: 'Xenova/paraphrase-MiniLM-L3-v2',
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

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  duration?: number;
}

const results: TestResult[] = [];

function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  return Promise.resolve()
    .then(async () => {
      const start = Date.now();
      try {
        await fn();
        results.push({ name, passed: true, duration: Date.now() - start });
        console.log(`  ✅ ${name} (${Date.now() - start}ms)`);
      } catch (err) {
        results.push({ name, passed: false, error: String(err), duration: Date.now() - start });
        console.log(`  ❌ ${name} (${Date.now() - start}ms)`);
        console.log(`     Error: ${err}`);
      }
    });
}

function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg || 'Assertion failed'}: expected ${expected}, got ${actual}`);
  }
}

function assertContains(arr: string[], item: string, msg?: string) {
  if (!arr.includes(item)) {
    throw new Error(`${msg || 'Array does not contain'}: ${item}`);
  }
}

function assertNotNull<T>(value: T | null, msg?: string): asserts value is T {
  if (value === null) {
    throw new Error(msg || 'Value is null');
  }
}

function assertGreaterThan(value: number, threshold: number, msg?: string) {
  if (value <= threshold) {
    throw new Error(`${msg || 'Value not greater'}: ${value} <= ${threshold}`);
  }
}

function assertArrayLength(arr: unknown[], expected: number, msg?: string) {
  if (arr.length !== expected) {
    throw new Error(`${msg || 'Array length mismatch'}: expected ${expected}, got ${arr.length}`);
  }
}

async function runTests() {
  console.log('\n🧪 Running Infinite Memory AI Test Suite\n');

  if (!existsSync(TEST_DIR)) {
    mkdirSync(TEST_DIR, { recursive: true });
  }

  console.log('📦 Testing Database Layer...');
  await test('creates all required tables', async () => {
    const db = createDatabase(TEST_CONFIG);
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as { name: string }[];
    const tableNames = tables.map(t => t.name);
    assertContains(tableNames, 'conversations', 'Missing conversations table');
    assertContains(tableNames, 'messages', 'Missing messages table');
    assertContains(tableNames, 'entities', 'Missing entities table');
    assertContains(tableNames, 'relationships', 'Missing relationships table');
    assertContains(tableNames, 'personality_profiles', 'Missing personality_profiles table');
    assertContains(tableNames, 'triggers', 'Missing triggers table');
    db.close();
  });

  await test('creates FTS5 virtual tables', async () => {
    const db = createDatabase(TEST_CONFIG);
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%_fts'`).all() as { name: string }[];
    const tableNames = tables.map(t => t.name);
    assertContains(tableNames, 'messages_fts', 'Missing messages_fts');
    assertContains(tableNames, 'entities_fts', 'Missing entities_fts');
    db.close();
  });

  console.log('\n💬 Testing Message Store...');
  let db: Database.Database;
  let messageStore: MessageStore;
  let conversationStore: ConversationStore;

  await test('initializes message store', async () => {
    db = createDatabase(TEST_CONFIG);
    messageStore = new MessageStore(db);
    conversationStore = new ConversationStore(db);
  });

  let testMsgId: string;
  await test('creates a message', async () => {
    const conv = conversationStore.create({ title: 'Test' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Hello, this is a comprehensive test message.',
      tokens: 10,
    });
    testMsgId = msg.id;
    assertEqual(msg.content, 'Hello, this is a comprehensive test message.');
    assertEqual(msg.role, 'user');
    assertEqual(msg.tokens, 10);
  });

  await test('retrieves message by id', async () => {
    const retrieved = messageStore.getById(testMsgId);
    assertNotNull(retrieved);
    assertEqual(retrieved.content, 'Hello, this is a comprehensive test message.');
  });

  await test('updates message', async () => {
    const updated = messageStore.update(testMsgId, { 
      content: 'Updated content for testing',
      importance_score: 0.9,
      topics: ['test', 'update'],
    });
    assertNotNull(updated);
    assertEqual(updated.content, 'Updated content for testing');
    assertEqual(updated.importance_score, 0.9);
    assertContains(updated.topics, 'test');
  });

  await test('records recall count', async () => {
    messageStore.recordRecall(testMsgId);
    messageStore.recordRecall(testMsgId);
    const retrieved = messageStore.getById(testMsgId);
    assertNotNull(retrieved);
    assertEqual(retrieved.recall_count, 2);
  });

  await test('performs full-text search', async () => {
    const conv = conversationStore.create({ title: 'FTS' });
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'The quick brown fox jumps over lazy dog', tokens: 8 });
    messageStore.create({ conversation_id: conv.id, role: 'user', content: 'Quick thinking saves lives', tokens: 4 });
    
    const results = messageStore.searchFullText('quick');
    assertGreaterThan(results.length, 0, 'FTS should find results');
  });

  console.log('\n📚 Testing Conversation Store...');
  
  await test('creates conversation', async () => {
    const conv = conversationStore.create({ title: 'New Test Conversation' });
    assertNotNull(conv.id);
    assertEqual(conv.title, 'New Test Conversation');
    assertEqual(conv.message_count, 0);
  });

  await test('ends conversation', async () => {
    const conv = conversationStore.create({ title: 'To End' });
    assertEqual(conv.ended_at, null);
    const ended = conversationStore.end(conv.id);
    assertNotNull(ended?.ended_at);
  });

  await test('adds topics to conversation', async () => {
    const conv = conversationStore.create({ title: 'Topic Test' });
    conversationStore.addTopic(conv.id, 'programming');
    conversationStore.addTopic(conv.id, 'typescript');
    const retrieved = conversationStore.getById(conv.id);
    assertNotNull(retrieved);
    assertContains(retrieved.topics, 'programming');
    assertContains(retrieved.topics, 'typescript');
  });

  console.log('\n🔗 Testing Entity Store...');
  let entityStore: EntityStore;
  
  await test('initializes entity store', async () => {
    entityStore = new EntityStore(db);
  });

  await test('creates entity', async () => {
    const entity = entityStore.create({ name: 'John Doe', type: 'person' });
    assertNotNull(entity.id);
    assertEqual(entity.name, 'John Doe');
    assertEqual(entity.type, 'person');
  });

  await test('finds or creates entity', async () => {
    const e1 = entityStore.findOrCreate('UniquePerson', 'person');
    const e2 = entityStore.findOrCreate('UniquePerson', 'person');
    assertEqual(e1.id, e2.id, 'Should return same entity for same name');
  });

  await test('records entity mentions', async () => {
    const entity = entityStore.create({ name: 'MentionTest', type: 'person' });
    const conv = conversationStore.create({ title: 'Entity' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'MentionTest is here',
      tokens: 3,
    });
    entityStore.recordMention(entity.id, msg.id, 0.95);
    
    const messages = entityStore.getMessagesForEntity(entity.id);
    assertContains(messages, msg.id);
  });

  await test('creates relationships between entities', async () => {
    const e1 = entityStore.create({ name: 'RelA', type: 'person' });
    const e2 = entityStore.create({ name: 'RelB', type: 'person' });
    const rel = entityStore.createRelationship(e1.id, e2.id, 'friend', 0.8);
    assertEqual(rel.entity_a, e1.id);
    assertEqual(rel.entity_b, e2.id);
    assertEqual(rel.type, 'friend');
  });

  console.log('\n📐 Testing Vector Store...');
  let vectorStore: VectorStore;
  
  await test('initializes vector store', async () => {
    vectorStore = new VectorStore(TEST_CONFIG.memory.vector_db_path);
    vectorStore.load();
  });

  await test('adds and retrieves vectors', async () => {
    const embedding = new Array(384).fill(0).map(() => Math.random());
    await vectorStore.add('test-vec-1', embedding);
    const retrieved = vectorStore.get('test-vec-1');
    assertNotNull(retrieved);
    assertEqual(retrieved.length, 384);
  });

  await test('searches similar vectors', async () => {
    const baseVector = new Array(384).fill(0).map((_, i) => i / 384);
    const similarVector = baseVector.map(v => v + 0.01);
    
    await vectorStore.add('base-search', baseVector);
    await vectorStore.add('similar-search', similarVector);
    
    const results = vectorStore.search(baseVector, 2);
    assertGreaterThan(results.length, 0);
  });

  await test('deletes vectors', async () => {
    await vectorStore.add('to-delete', new Array(384).fill(0));
    assertEqual(vectorStore.has('to-delete'), true);
    vectorStore.delete('to-delete');
    assertEqual(vectorStore.has('to-delete'), false);
  });

  console.log('\n🧮 Testing Embedding Engine...');
  let embeddingEngine: EmbeddingEngine;
  
  await test('initializes embedding engine', async () => {
    embeddingEngine = new EmbeddingEngine(TEST_CONFIG.embedding);
    await embeddingEngine.initialize();
    assertEqual(embeddingEngine.isInitialized(), true);
  });

  await test('generates embeddings', async () => {
    const result = await embeddingEngine.embed('Hello, world!');
    assertNotNull(result.embedding);
    assertGreaterThan(result.embedding.length, 0);
    assertEqual(result.model, TEST_CONFIG.embedding.model);
  });

  await test('generates consistent embeddings (cache)', async () => {
    const text = 'Consistency test';
    const r1 = await embeddingEngine.embed(text);
    const r2 = await embeddingEngine.embed(text);
    assertEqual(r1.embedding.length, r2.embedding.length);
  });

  await test('generates batch embeddings', async () => {
    const texts = ['First', 'Second', 'Third'];
    const results = await embeddingEngine.embedBatch(texts);
    assertArrayLength(results, 3);
  });

  console.log('\n🔍 Testing Hybrid Retriever...');
  let retriever: HybridRetriever;
  
  await test('initializes retriever', async () => {
    retriever = new HybridRetriever(messageStore, vectorStore, entityStore, embeddingEngine);
  });

  await test('retrieves by vector similarity', async () => {
    const conv = conversationStore.create({ title: 'Retrieval' });
    const content = 'The capital of Japan is Tokyo.';
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content,
      tokens: 7,
    });
    const emb = await embeddingEngine.embed(content);
    await vectorStore.add(msg.id, emb.embedding);
    
    const result = await retriever.retrieve({
      query: 'What is the capital of Japan?',
      types: ['vector'],
      limit: 3,
    });
    assertGreaterThan(result.messages.length, 0);
    assertContains(result.retrieval_types_used, 'vector');
  });

  await test('retrieves by full-text search', async () => {
    const result = await retriever.retrieve({
      query: 'Tokyo',
      types: ['fulltext'],
      limit: 5,
    });
    assertGreaterThan(result.total_found, 0);
  });

  console.log('\n🎭 Testing Personality Engine...');
  let personalityEngine: PersonalityEngine;
  
  await test('initializes personality engine', async () => {
    personalityEngine = new PersonalityEngine(TEST_CONFIG.personality);
    const profile = personalityEngine.getProfile();
    assertEqual(profile.user_id, 'default');
  });

  await test('analyzes message for signals', async () => {
    const conv = conversationStore.create({ title: 'Personality' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Hello! Could you please help me with this? Thank you!',
      tokens: 10,
    });
    
    const analysis = personalityEngine.analyzeMessage(msg);
    assertNotNull(analysis.traits);
    assertNotNull(analysis.emotional_state);
  });

  await test('adapts personality based on messages', async () => {
    const conv = conversationStore.create({ title: 'Adapt' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Yo! What\'s up? Wanna help me out?',
      tokens: 8,
    });
    
    const changes = personalityEngine.adapt(msg);
    const profile = personalityEngine.getProfile();
    assertGreaterThan(profile.sample_size, 0);
  });

  await test('generates style instructions', async () => {
    const instructions = personalityEngine.generateStyleInstructions();
    assertNotNull(instructions);
  });

  console.log('\n🚀 Testing Proactive Engine...');
  let proactiveEngine: ProactiveEngine;
  
  await test('initializes proactive engine', async () => {
    proactiveEngine = new ProactiveEngine(TEST_CONFIG.proactive);
    const triggers = proactiveEngine.getTriggers();
    assertGreaterThan(triggers.length, 0);
  });

  await test('evaluates triggers', async () => {
    const conv = conversationStore.create({ title: 'Proactive' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Please remind me to check this later',
      tokens: 6,
    });
    
    const messages = [msg];
    const action = proactiveEngine.evaluateTriggers(messages);
    assertNotNull(action);
  });

  await test('creates and schedules actions', async () => {
    const action = proactiveEngine.createAction('reminder', {
      message_template: 'Remember to test!',
      priority: 5,
    });
    assertNotNull(action.id);
    assertEqual(action.type, 'reminder');
  });

  console.log('\n🤖 Testing LLM Client (Groq)...');
  let llmClient: LLMClient;
  
  await test('initializes LLM client', async () => {
    llmClient = new LLMClient(TEST_CONFIG.llm);
    assertEqual(llmClient.getProviderName(), 'groq');
  });

  if (process.env.GROQ_API_KEY) {
    await test('completes chat request', async () => {
      const result = await llmClient.complete([
        { role: 'user', content: 'Say "test successful" and nothing else.' }
      ], { maxTokens: 20 });
      
      assertNotNull(result.content);
      assertGreaterThan(result.content.length, 0);
    });

    await test('handles multi-turn conversation', async () => {
      const result = await llmClient.complete([
        { role: 'user', content: 'My name is TestBot.' },
        { role: 'assistant', content: 'Hello TestBot!' },
        { role: 'user', content: 'What is my name?' }
      ], { maxTokens: 30 });
      
      assertNotNull(result.content);
    });
  } else {
    console.log('  ⚠️  Skipping LLM tests (no API key)');
  }

  console.log('\n🗄️ Testing Memory Manager Integration...');
  let memoryManager: MemoryManager;
  
  await test('initializes memory manager', async () => {
    memoryManager = new MemoryManager(TEST_CONFIG);
    await memoryManager.initialize();
    const stats = memoryManager.getStats();
    assertNotNull(stats);
  });

  await test('creates and retrieves messages', async () => {
    const conv = memoryManager.createConversation({ title: 'Integration' });
    const msg = memoryManager.createMessage({
      conversation_id: conv.id,
      role: 'user',
      content: 'Integration test message',
      tokens: 3,
    });
    
    const retrieved = memoryManager.getMessage(msg.id);
    assertNotNull(retrieved);
    assertEqual(retrieved.content, 'Integration test message');
  });

  await test('searches memories', async () => {
    const results = await memoryManager.search('test');
    assertNotNull(results);
  });

  await test('exports data', async () => {
    const data = await memoryManager.exportData();
    assertNotNull(data.conversations);
    assertNotNull(data.messages);
    assertNotNull(data.entities);
  });

  await test('provides statistics', async () => {
    const stats = memoryManager.getStats();
    assertGreaterThan(stats.total_messages, 0);
    assertGreaterThan(stats.total_conversations, 0);
  });

  console.log('\n📊 Testing Cosine Similarity...');
  
  await test('calculates similarity for identical vectors', async () => {
    const v = [1, 2, 3, 4, 5];
    const sim = cosineSimilarity(v, v);
    assertEqual(Math.round(sim * 1000) / 1000, 1);
  });

  await test('calculates similarity for orthogonal vectors', async () => {
    const v1 = [1, 0, 0];
    const v2 = [0, 1, 0];
    const sim = cosineSimilarity(v1, v2);
    assertEqual(sim, 0);
  });

  await test('calculates similarity for similar vectors', async () => {
    const v1 = [1, 1, 1];
    const v2 = [2, 2, 2];
    const sim = cosineSimilarity(v1, v2);
    assertEqual(Math.round(sim * 1000) / 1000, 1);
  });

  db?.close();
  vectorStore?.close();
  memoryManager?.close();
  
  rmSync(TEST_DIR, { recursive: true, force: true });

  console.log('\n' + '='.repeat(50));
  console.log('📊 TEST RESULTS');
  console.log('='.repeat(50));
  
  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  const total = results.length;
  
  console.log(`\n✅ Passed: ${passed}/${total}`);
  console.log(`❌ Failed: ${failed}/${total}`);
  console.log(`📈 Success Rate: ${((passed / total) * 100).toFixed(1)}%`);
  
  if (failed > 0) {
    console.log('\n❌ Failed Tests:');
    for (const r of results.filter(r => !r.passed)) {
      console.log(`   - ${r.name}: ${r.error}`);
    }
  }
  
  console.log('\n');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
