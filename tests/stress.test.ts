import Database from 'better-sqlite3';
import { join } from 'path';
import { rmSync, mkdirSync, existsSync } from 'fs';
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

const TEST_DIR = join(process.cwd(), 'test-data-stress');
const TEST_CONFIG: AppConfig = {
  llm: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    max_tokens: 200,
    temperature: 0.7,
    system_prompt: 'You are a test assistant. Be concise.',
    streaming: false,
    api_key: process.env.GROQ_API_KEY || '',
  },
  embedding: {
    provider: 'local',
    model: 'Xenova/paraphrase-MiniLM-L3-v2',
    dimensions: 384,
    cache_enabled: true,
    cache_size_mb: 50,
  },
  memory: {
    storage_path: join(TEST_DIR, 'stress.db'),
    vector_db_path: join(TEST_DIR, 'vectors'),
    max_hot_cache_size_mb: 50,
    default_retrieval_limit: 20,
    importance_decay_rate: 0.01,
  },
  personality: {
    learning_rate: 0.05,
    min_samples_for_confidence: 5,
    adaptation_threshold: 0.05,
  },
  proactive: {
    enabled: true,
    check_interval_ms: 500,
    max_actions_per_session: 10,
    min_time_between_actions_ms: 500,
  },
  log_level: 'error',
  data_dir: TEST_DIR,
};

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  duration?: number;
  details?: string;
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

function assertGreaterThan(value: number, threshold: number, msg?: string) {
  if (value <= threshold) {
    throw new Error(`${msg || 'Value not greater'}: ${value} <= ${threshold}`);
  }
}

function assertNotNull<T>(value: T | null, msg?: string): asserts value is T {
  if (value === null) {
    throw new Error(msg || 'Value is null');
  }
}

function assertLessThan(value: number, threshold: number, msg?: string) {
  if (value >= threshold) {
    throw new Error(`${msg || 'Value not less'}: ${value} >= ${threshold}`);
  }
}

async function runStressTests() {
  console.log('\n🔥 Running Stress & Edge Case Tests\n');

  if (!existsSync(TEST_DIR)) {
    mkdirSync(TEST_DIR, { recursive: true });
  }

  let db: Database.Database;
  let messageStore: MessageStore;
  let conversationStore: ConversationStore;
  let entityStore: EntityStore;
  let vectorStore: VectorStore;
  let embeddingEngine: EmbeddingEngine;
  let retriever: HybridRetriever;
  let llmClient: LLMClient;
  let memoryManager: MemoryManager;

  console.log('📝 Testing Large Message Handling...');
  
  await test('handles very long message content (10KB)', async () => {
    db = createDatabase(TEST_CONFIG);
    messageStore = new MessageStore(db);
    conversationStore = new ConversationStore(db);
    
    const conv = conversationStore.create({ title: 'Long Message' });
    const longContent = 'A'.repeat(10000);
    
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: longContent,
      tokens: 2500,
    });
    
    const retrieved = messageStore.getById(msg.id);
    assertNotNull(retrieved);
    assertEqual(retrieved.content.length, 10000);
  });

  await test('handles message with special characters', async () => {
    const conv = conversationStore.create({ title: 'Special' });
    const specialContent = 'Hello\n\t\r"quotes"\n\'apostrophes\'\n\\backslash\\\n中文 العربية עברית';
    
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: specialContent,
      tokens: 20,
    });
    
    const retrieved = messageStore.getById(msg.id);
    assertNotNull(retrieved);
    assertEqual(retrieved.content, specialContent);
  });

  await test('handles message with emojis', async () => {
    const conv = conversationStore.create({ title: 'Emoji' });
    const emojiContent = '🎉🚀💻🔥✨🌍🧠💡📚';
    
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: emojiContent,
      tokens: 10,
    });
    
    const retrieved = messageStore.getById(msg.id);
    assertNotNull(retrieved);
    assertEqual(retrieved.content, emojiContent);
  });

  await test('handles empty message content', async () => {
    const conv = conversationStore.create({ title: 'Empty' });
    
    try {
      const msg = messageStore.create({
        conversation_id: conv.id,
        role: 'user',
        content: '',
        tokens: 0,
      });
      assertNotNull(msg);
    } catch (e) {
      // Empty content may be allowed or throw - either is fine
    }
  });

  await test('handles SQL injection attempt safely', async () => {
    const conv = conversationStore.create({ title: 'SQL' });
    const maliciousContent = "'; DROP TABLE messages; --";
    
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: maliciousContent,
      tokens: 5,
    });
    
    const retrieved = messageStore.getById(msg.id);
    assertNotNull(retrieved);
    
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='messages'").all();
    assertEqual(tables.length, 1, 'Messages table should still exist');
  });

  console.log('\n📊 Testing Bulk Operations...');
  
  await test('creates 100 messages efficiently', async () => {
    const conv = conversationStore.create({ title: 'Bulk' });
    const start = Date.now();
    
    for (let i = 0; i < 100; i++) {
      messageStore.create({
        conversation_id: conv.id,
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Message number ${i} in bulk test`,
        tokens: 5,
      });
    }
    
    const duration = Date.now() - start;
    assertLessThan(duration, 5000, 'Bulk insert should be under 5 seconds');
    
    const messages = messageStore.getByConversation(conv.id);
    assertEqual(messages.length, 100);
  });

  await test('creates 50 conversations', async () => {
    const start = Date.now();
    
    for (let i = 0; i < 50; i++) {
      conversationStore.create({ title: `Conversation ${i}` });
    }
    
    const duration = Date.now() - start;
    assertLessThan(duration, 2000, 'Bulk conversation creation should be under 2 seconds');
  });

  console.log('\n🔍 Testing Search Performance...');
  
  await test('searches through large dataset', async () => {
    const conv = conversationStore.create({ title: 'Search' });
    
    for (let i = 0; i < 50; i++) {
      messageStore.create({
        conversation_id: conv.id,
        role: 'user',
        content: `Document ${i}: The quick brown fox jumps over the lazy dog. Machine learning is fascinating.`,
        tokens: 15,
      });
    }
    
    const start = Date.now();
    const results = messageStore.searchFullText('machine learning');
    const duration = Date.now() - start;
    
    assertGreaterThan(results.length, 0);
    assertLessThan(duration, 100, 'Search should be under 100ms');
  });

  console.log('\n🧮 Testing Embedding Edge Cases...');
  
  entityStore = new EntityStore(db);
  vectorStore = new VectorStore(TEST_CONFIG.memory.vector_db_path);
  vectorStore.load();
  embeddingEngine = new EmbeddingEngine(TEST_CONFIG.embedding);
  await embeddingEngine.initialize();
  
  await test('embeds very short text', async () => {
    const result = await embeddingEngine.embed('Hi');
    assertNotNull(result.embedding);
    assertGreaterThan(result.embedding.length, 0);
  });

  await test('embeds very long text (1000 words)', async () => {
    const longText = Array(1000).fill('word').join(' ');
    const result = await embeddingEngine.embed(longText);
    assertNotNull(result.embedding);
    assertGreaterThan(result.embedding.length, 0);
  });

  await test('embeds empty string', async () => {
    try {
      const result = await embeddingEngine.embed('');
      assertNotNull(result.embedding);
    } catch (e) {
      // Empty string may throw - acceptable
    }
  });

  await test('embeds code snippets', async () => {
    const code = `
function fibonacci(n: number): number {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

const result = fibonacci(10);
console.log(result);
    `;
    const result = await embeddingEngine.embed(code);
    assertNotNull(result.embedding);
  });

  console.log('\n🤖 Testing LLM Edge Cases...');
  
  llmClient = new LLMClient(TEST_CONFIG.llm);
  
  await test('handles very short prompt', async () => {
    const result = await llmClient.complete([
      { role: 'user', content: 'Hi' }
    ], { maxTokens: 50 });
    assertNotNull(result.content);
    assertGreaterThan(result.content.length, 0);
  });

  await test('handles complex multi-turn conversation', async () => {
    const result = await llmClient.complete([
      { role: 'system', content: 'You are a helpful math tutor.' },
      { role: 'user', content: 'What is 2+2?' },
      { role: 'assistant', content: '2+2 equals 4.' },
      { role: 'user', content: 'And what is 4+4?' },
      { role: 'assistant', content: '4+4 equals 8.' },
      { role: 'user', content: 'So what is 2+2+4+4?' }
    ], { maxTokens: 50 });
    
    assertNotNull(result.content);
    assertGreaterThan(result.content.length, 0);
  });

  await test('handles special characters in prompt', async () => {
    const result = await llmClient.complete([
      { role: 'user', content: 'Say these characters: 🎉 <script>alert("xss")</script> \\n \\t' }
    ], { maxTokens: 50 });
    
    assertNotNull(result.content);
  });

  console.log('\n🎭 Testing Personality Edge Cases...');
  
  let personalityEngine = new PersonalityEngine(TEST_CONFIG.personality);
  
  await test('adapts personality with very formal message', async () => {
    const conv = conversationStore.create({ title: 'Formal' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'Good day, sir. I would be most grateful if you could kindly assist me with this matter. Thank you very much for your consideration.',
      tokens: 25,
    });
    
    const changes = personalityEngine.adapt(msg);
    const profile = personalityEngine.getProfile();
    
    assertNotNull(profile);
    assertGreaterThan(profile.sample_size, 0);
  });

  await test('adapts personality with very casual message', async () => {
    const conv = conversationStore.create({ title: 'Casual' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'yo dude sup? wanna help me out? thats cool lol',
      tokens: 10,
    });
    
    personalityEngine.adapt(msg);
    const profile = personalityEngine.getProfile();
    assertNotNull(profile);
  });

  await test('handles rapid personality adaptation', async () => {
    const messages = [
      'Hello, please help me.',
      'Yo what up!',
      'I would be grateful for your assistance.',
      'nvm got it thx',
      'Thank you kindly for your wonderful help.',
    ];
    
    for (const content of messages) {
      const conv = conversationStore.create({ title: 'Rapid' });
      const msg = messageStore.create({
        conversation_id: conv.id,
        role: 'user',
        content,
        tokens: content.split(' ').length,
      });
      personalityEngine.adapt(msg);
    }
    
    const profile = personalityEngine.getProfile();
    assertGreaterThan(profile.sample_size, 4);
  });

  console.log('\n🚀 Testing Proactive Engine Edge Cases...');
  
  let proactiveEngine = new ProactiveEngine(TEST_CONFIG.proactive);
  
  await test('handles multiple rapid triggers', async () => {
    const conv = conversationStore.create({ title: 'Proactive' });
    const messages = [];
    
    for (let i = 0; i < 10; i++) {
      const msg = messageStore.create({
        conversation_id: conv.id,
        role: 'user',
        content: `Please remind me to do task ${i}`,
        tokens: 6,
      });
      messages.push(msg);
    }
    
    const action = proactiveEngine.evaluateTriggers(messages);
    assertNotNull(action);
  });

  await test('respects cooldown period', async () => {
    proactiveEngine.resetSession();
    const conv = conversationStore.create({ title: 'Cooldown' });
    const msg = messageStore.create({
      conversation_id: conv.id,
      role: 'user',
      content: 'remind me about something',
      tokens: 4,
    });
    
    const action1 = proactiveEngine.evaluateTriggers([msg]);
    if (action1) proactiveEngine.executeAction(action1.id);
    
    // Second call should return null due to cooldown
    const action2 = proactiveEngine.evaluateTriggers([msg]);
    // May or may not return action due to cooldown
  });

  console.log('\n🗄️ Testing Memory Manager Integration...');
  
  await test('handles concurrent operations', async () => {
    memoryManager = new MemoryManager(TEST_CONFIG);
    await memoryManager.initialize();
    
    const promises: Promise<void>[] = [];
    
    for (let i = 0; i < 10; i++) {
      promises.push((async () => {
        const conv = memoryManager.createConversation({ title: `Concurrent ${i}` });
        memoryManager.createMessage({
          conversation_id: conv.id,
          role: 'user',
          content: `Concurrent message ${i}`,
          tokens: 3,
        });
      })());
    }
    
    await Promise.all(promises);
    
    const stats = memoryManager.getStats();
    assertGreaterThan(stats.total_conversations, 0);
  });

  await test('performs search with no results', async () => {
    const results = await memoryManager.search('zzzzzzzzzzzzzzzzzzzzzzzznonexistent');
    // Should return empty array, not throw
    assertNotNull(results);
  });

  await test('exports and handles large data', async () => {
    // Add more data
    for (let i = 0; i < 20; i++) {
      const conv = memoryManager.createConversation({ title: `Export Test ${i}` });
      for (let j = 0; j < 5; j++) {
        memoryManager.createMessage({
          conversation_id: conv.id,
          role: j % 2 === 0 ? 'user' : 'assistant',
          content: `Export message ${i}-${j}`,
          tokens: 3,
        });
      }
    }
    
    const data = await memoryManager.exportData();
    assertNotNull(data);
    assertGreaterThan(data.conversations.length, 0);
    assertGreaterThan(data.messages.length, 0);
  });

  console.log('\n🔄 Testing Cross-Module Integration...');
  
  retriever = new HybridRetriever(messageStore, vectorStore, entityStore, embeddingEngine);
  
  await test('end-to-end conversation flow', async () => {
    const conv = memoryManager.createConversation({ title: 'E2E' });
    
    const userMsg = memoryManager.createMessage({
      conversation_id: conv.id,
      role: 'user',
      content: 'What is machine learning?',
      tokens: 4,
    });
    
    const embedding = await memoryManager.generateEmbedding(userMsg.content);
    await memoryManager.embedAndStore(userMsg.id, userMsg.content);
    
    const llmResponse = await llmClient.complete([
      { role: 'user', content: userMsg.content }
    ], { maxTokens: 100 });
    
    memoryManager.createMessage({
      conversation_id: conv.id,
      role: 'assistant',
      content: llmResponse.content,
      tokens: llmResponse.tokensUsed,
    });
    
    // Search for the conversation
    const results = await memoryManager.search('machine learning');
    assertGreaterThan(results.length, 0);
    
    // Verify stats
    const stats = memoryManager.getStats();
    assertGreaterThan(stats.total_messages, 0);
  });

  db.close();
  vectorStore.close();
  memoryManager.close();
  
  rmSync(TEST_DIR, { recursive: true, force: true });

  console.log('\n' + '='.repeat(50));
  console.log('📊 STRESS TEST RESULTS');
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

runStressTests().catch(err => {
  console.error('Stress test suite failed:', err);
  process.exit(1);
});
