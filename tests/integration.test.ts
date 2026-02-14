import { join } from 'path';
import { rmSync, mkdirSync, existsSync } from 'fs';
import { MemoryManager } from '../src/memory/memory-manager';
import { ConversationEngine } from '../src/core/conversation-engine';
import { LLMClient } from '../src/llm/llm-client';
import { PersonalityEngine } from '../src/personality/personality-engine';
import { ProactiveEngine } from '../src/proactive/proactive-engine';
import type { AppConfig } from '../src/types/config';

const TEST_DIR = join(process.cwd(), 'test-data-integration');
const TEST_CONFIG: AppConfig = {
  llm: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    max_tokens: 300,
    temperature: 0.7,
    system_prompt: 'You are a helpful AI assistant with perfect memory. Be conversational and concise.',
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
    storage_path: join(TEST_DIR, 'integration.db'),
    vector_db_path: join(TEST_DIR, 'vectors'),
    max_hot_cache_size_mb: 50,
    default_retrieval_limit: 10,
    importance_decay_rate: 0.01,
  },
  personality: {
    learning_rate: 0.08,
    min_samples_for_confidence: 3,
    adaptation_threshold: 0.05,
  },
  proactive: {
    enabled: true,
    check_interval_ms: 1000,
    max_actions_per_session: 5,
    min_time_between_actions_ms: 500,
  },
  log_level: 'info',
  data_dir: TEST_DIR,
};

async function simulateConversation() {
  console.log('\n🧪 Running Full Integration Test\n');
  console.log('='.repeat(50));

  if (!existsSync(TEST_DIR)) {
    mkdirSync(TEST_DIR, { recursive: true });
  }

  console.log('\n📦 Initializing components...');
  
  const memoryManager = new MemoryManager(TEST_CONFIG);
  await memoryManager.initialize();
  console.log('✅ Memory Manager initialized');

  const llmClient = new LLMClient(TEST_CONFIG.llm);
  console.log('✅ LLM Client initialized');

  const personalityEngine = new PersonalityEngine(TEST_CONFIG.personality);
  console.log('✅ Personality Engine initialized');

  const proactiveEngine = new ProactiveEngine(TEST_CONFIG.proactive);
  console.log('✅ Proactive Engine initialized');

  const conversationEngine = new ConversationEngine(
    memoryManager['messageStore'],
    memoryManager['conversationStore'],
    memoryManager['entityStore'],
    memoryManager['vectorStore'],
    memoryManager['retriever'],
    memoryManager['embeddingEngine'],
    llmClient,
    personalityEngine,
    proactiveEngine,
    TEST_CONFIG
  );
  console.log('✅ Conversation Engine initialized');

  console.log('\n💬 Starting conversation simulation...\n');

  const conversations: Array<{ input: string; expectMemory?: boolean }> = [
    { input: 'Hi, my name is Alex and I love programming in TypeScript.' },
    { input: 'What programming language did I say I love?', expectMemory: true },
    { input: 'Can you help me with a React project?' },
    { input: 'I also enjoy playing chess on weekends.' },
    { input: 'What hobbies did I mention?', expectMemory: true },
    { input: 'My favorite color is blue and I have a dog named Max.' },
    { input: 'Tell me what you know about my preferences.', expectMemory: true },
    { input: 'I prefer concise responses over lengthy explanations.' },
    { input: 'Summarize our conversation so far.' },
  ];

  const conv = await conversationEngine.startConversation('Integration Test Conversation');
  console.log(`📌 Conversation ID: ${conv.id}\n`);

  for (let i = 0; i < conversations.length; i++) {
    const { input, expectMemory } = conversations[i];
    
    console.log(`\n[Turn ${i + 1}]`);
    console.log(`👤 User: ${input}`);
    
    const startTime = Date.now();
    const result = await conversationEngine.sendMessage(input);
    const duration = Date.now() - startTime;
    
    console.log(`🤖 Assistant: ${result.response.slice(0, 200)}${result.response.length > 200 ? '...' : ''}`);
    console.log(`⏱️  Time: ${duration}ms | Tokens: ${result.tokensUsed} | Memories: ${result.memoriesUsed.length}`);
    
    if (expectMemory) {
      console.log(`🔍 Memory check: ${result.memoriesUsed.length > 0 ? '✅ Used memory' : '⚠️ No memory used'}`);
    }

    const stats = memoryManager.getStats();
    console.log(`📊 Stats: ${stats.total_messages} messages, ${stats.vector_count} vectors`);
  }

  console.log('\n\n📋 Testing Memory Retrieval...\n');

  const queries = [
    'TypeScript',
    'chess',
    'dog',
    'favorite color',
    'programming',
  ];

  for (const query of queries) {
    console.log(`\n🔎 Searching for: "${query}"`);
    const results = await memoryManager.search(query, 3);
    console.log(`   Found ${results.length} results:`);
    results.slice(0, 2).forEach((r, i) => {
      console.log(`   ${i + 1}. [${r.role}] ${r.content.slice(0, 50)}... (score: ${r.relevance_score.toFixed(3)})`);
    });
  }

  console.log('\n\n🎭 Testing Personality Adaptation...\n');

  const profile = personalityEngine.getProfile();
  console.log('Personality Profile:');
  console.log(`   Formality: ${(profile.formality * 100).toFixed(0)}%`);
  console.log(`   Technical Depth: ${(profile.technical_depth * 100).toFixed(0)}%`);
  console.log(`   Confidence: ${(profile.confidence * 100).toFixed(0)}%`);
  console.log(`   Sample Size: ${profile.sample_size}`);
  console.log(`   Traits Adapted: ${profile.trait_history.length}`);

  console.log('\n\n📚 Testing Data Export...\n');

  const exportedData = await memoryManager.exportData();
  console.log(`Exported ${exportedData.conversations.length} conversations`);
  console.log(`Exported ${exportedData.messages.length} messages`);
  console.log(`Exported ${exportedData.entities.length} entities`);

  console.log('\n\n📈 Final Statistics...\n');

  const finalStats = memoryManager.getStats();
  console.log('Final Memory Statistics:');
  console.log(`   Total Messages: ${finalStats.total_messages}`);
  console.log(`   Total Conversations: ${finalStats.total_conversations}`);
  console.log(`   Total Entities: ${finalStats.total_entities}`);
  console.log(`   Total Tokens: ${finalStats.total_tokens}`);
  console.log(`   Vector Count: ${finalStats.vector_count}`);
  console.log(`   Storage Size: ${finalStats.storage_size_mb.toFixed(2)} MB`);

  console.log('\n\n🧹 Cleanup...\n');

  memoryManager.close();
  rmSync(TEST_DIR, { recursive: true, force: true });

  console.log('='.repeat(50));
  console.log('\n✅ Full Integration Test Complete!\n');

  const allPassed = finalStats.total_messages >= conversations.length * 2;
  process.exit(allPassed ? 0 : 1);
}

simulateConversation().catch(err => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
