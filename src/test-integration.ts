import { MemoryManager } from './memory/memory-manager';
import { LLMClient } from './llm/llm-client';
import { PersonalityEngine } from './personality/personality-engine';
import { ProactiveEngine } from './proactive/proactive-engine';
import { ConversationEngine } from './core/conversation-engine';
import { ToolManager } from './tools/manager';
import type { PermissionRequest, PermissionResponse } from './tools/types';
import { logger } from './utils/logger';
import { join } from 'path';
import { rmSync } from 'fs';

const TEST_DIR = join(process.cwd(), 'test-integration-run');

async function testIntegration() {
  console.log('🧪 Testing Tool Integration with Conversation Engine\n');

  const config = {
    llm: {
      provider: 'groq' as const,
      model: 'moonshotai/kimi-k2-instruct-0905',
      max_tokens: 1024,
      temperature: 0.7,
      system_prompt: 'You are a helpful assistant. Be concise. You have access to memory tools.',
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

  try {
    console.log('1. Initializing Memory Manager...');
    const memoryManager = new MemoryManager(config);
    await memoryManager.initialize();
    console.log('   ✅ Memory Manager initialized\n');

    console.log('2. Creating LLM Client...');
    const llmClient = new LLMClient(config.llm);
    console.log('   ✅ LLM Client created\n');

    console.log('3. Creating Personality Engine...');
    const personalityEngine = new PersonalityEngine(config.personality);
    console.log('   ✅ Personality Engine created\n');

    console.log('4. Creating Proactive Engine...');
    const proactiveEngine = new ProactiveEngine(config.proactive);
    console.log('   ✅ Proactive Engine created\n');

    console.log('5. Creating Conversation Engine...');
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
      config
    );
    console.log('   ✅ Conversation Engine created\n');

    console.log('6. Creating Tool Manager...');
    const toolManager = new ToolManager({
      permissionMode: 'permissive',
      autoApproveSafe: true,
      autoApproveRead: true,
    });
    toolManager.setMemoryManager(memoryManager);
    
    const autoApproveCallback = async (request: PermissionRequest): Promise<PermissionResponse> => {
      return { granted: true, permissions: request.permissions, scope: 'session' };
    };
    toolManager.setPermissionPrompt(autoApproveCallback);
    
    console.log('   ✅ Tool Manager created with', toolManager.getStats().registeredTools, 'tools\n');

    console.log('7. Integrating tools with Conversation Engine...');
    conversationEngine.setToolManager(toolManager);
    console.log('   ✅ Tools integrated\n');

    console.log('8. Testing conversation with tool use...');
    const conv = await conversationEngine.startConversation('Tool Test');
    const result = await conversationEngine.sendMessage(
      'Use the memory_stats tool to check my memory statistics and tell me what you find.',
      { conversationId: conv.id }
    );
    console.log('   ✅ Response received');
    console.log('   Response:', result.response.substring(0, 300) + (result.response.length > 300 ? '...' : ''));
    console.log('   Tool calls:', result.toolCalls?.length || 0);
    if (result.toolCalls && result.toolCalls.length > 0) {
      console.log('   Tools used:', result.toolCalls.map(t => `${t.name}(${t.success ? 'success' : 'failed'})`).join(', '));
    }
    console.log();

    console.log('9. Testing search tool...');
    const result2 = await conversationEngine.sendMessage(
      'Use memory_search to search my memory for anything about TypeScript.',
    );
    console.log('   ✅ Response received');
    console.log('   Tool calls:', result2.toolCalls?.length || 0);
    if (result2.toolCalls && result2.toolCalls.length > 0) {
      console.log('   Tools used:', result2.toolCalls.map(t => `${t.name}(${t.success ? 'success' : 'failed'})`).join(', '));
    }
    console.log();

    console.log('10. Tool Manager Stats:');
    const stats = toolManager.getStats();
    console.log('   Total Executions:', stats.totalExecutions);
    console.log('   Successful:', stats.successfulExecutions);
    console.log('   Failed:', stats.failedExecutions);
    console.log();

    await memoryManager.close();
    rmSync(TEST_DIR, { recursive: true, force: true });

    console.log('==================================================');
    console.log('✅ ALL INTEGRATION TESTS PASSED!');
    console.log('==================================================');
  } catch (error) {
    console.error('❌ Test failed:', error);
    rmSync(TEST_DIR, { recursive: true, force: true });
    process.exit(1);
  }
}

testIntegration();
