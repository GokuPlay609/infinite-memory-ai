import { MemoryManager } from './memory/memory-manager';
import { LLMClient } from './llm/llm-client';
import { PersonalityEngine } from './personality/personality-engine';
import { ProactiveEngine } from './proactive/proactive-engine';
import { join } from 'path';
import { rmSync } from 'fs';

const TEST_DIR = join(process.cwd(), 'test-run');

async function testCore() {
  console.log('🧪 Testing Core Functionality\n');
  
  const config = {
    llm: {
      provider: 'groq' as const,
      model: 'moonshotai/kimi-k2-instruct-0905',
      max_tokens: 100,
      temperature: 0.7,
      system_prompt: 'You are a helpful assistant. Be concise.',
      streaming: false,
      api_key: process.env.GROQ_API_KEY || '',
    },
    embedding: {
      provider: 'local' as const,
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
      min_time_between_actions_ms: 500,
    },
    log_level: 'info' as const,
    data_dir: TEST_DIR,
  };

  console.log('1. Initializing Memory Manager...');
  const memoryManager = new MemoryManager(config);
  await memoryManager.initialize();
  console.log('   ✅ Memory Manager initialized\n');

  console.log('2. Creating conversation...');
  const conv = memoryManager.createConversation({ title: 'Test Conversation' });
  console.log(`   ✅ Created conversation: ${conv.id}\n`);

  console.log('3. Creating messages...');
  const userMsg = memoryManager.createMessage({
    conversation_id: conv.id,
    role: 'user',
    content: 'Hello, my name is Alex and I love TypeScript!',
    tokens: 10,
  });
  console.log(`   ✅ Created user message: ${userMsg.id}`);

  const assistantMsg = memoryManager.createMessage({
    conversation_id: conv.id,
    role: 'assistant',
    content: 'Hello Alex! Nice to meet you. I\'ll remember you love TypeScript.',
    tokens: 12,
  });
  console.log(`   ✅ Created assistant message: ${assistantMsg.id}\n`);

  console.log('4. Testing embeddings...');
  await memoryManager.embedAndStore(userMsg.id, userMsg.content);
  console.log('   ✅ Embedding stored for user message');
  
  await memoryManager.embedAndStore(assistantMsg.id, assistantMsg.content);
  console.log('   ✅ Embedding stored for assistant message\n');

  console.log('5. Testing search...');
  const searchResults = await memoryManager.search('TypeScript', 5);
  console.log(`   ✅ Found ${searchResults.length} results for 'TypeScript'\n`);

  console.log('6. Testing entity creation...');
  const entity = memoryManager.createEntity({ name: 'TypeScript', type: 'thing' });
  memoryManager.recordEntityMention(entity.id, userMsg.id);
  console.log(`   ✅ Created entity: ${entity.name}\n`);

  console.log('7. Testing LLM connection...');
  const llmClient = new LLMClient(config.llm);
  const response = await llmClient.complete([
    { role: 'user', content: 'Say "LLM test successful" and nothing else.' }
  ], { maxTokens: 20 });
  console.log(`   ✅ LLM response: ${response.content}\n`);

  console.log('8. Testing personality engine...');
  const personalityEngine = new PersonalityEngine(config.personality);
  const profile = personalityEngine.getProfile();
  console.log(`   ✅ Personality profile confidence: ${profile.confidence}\n`);

  console.log('9. Testing proactive engine...');
  const proactiveEngine = new ProactiveEngine(config.proactive);
  const triggers = proactiveEngine.getTriggers();
  console.log(`   ✅ Proactive triggers: ${triggers.length} active\n`);

  console.log('10. Testing stats...');
  const stats = memoryManager.getStats();
  console.log(`   ✅ Stats:
      - Messages: ${stats.total_messages}
      - Conversations: ${stats.total_conversations}
      - Entities: ${stats.total_entities}
      - Vectors: ${stats.vector_count}\n`);

  console.log('11. Testing export...');
  const exported = await memoryManager.exportData();
  console.log(`   ✅ Exported ${exported.messages.length} messages, ${exported.conversations.length} conversations\n`);

  memoryManager.close();
  rmSync(TEST_DIR, { recursive: true, force: true });

  console.log('='.repeat(50));
  console.log('✅ ALL CORE TESTS PASSED!');
  console.log('='.repeat(50));
}

testCore().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
