import { MemoryManager } from './memory/memory-manager';
import { LLMClient } from './llm/llm-client';
import { PersonalityEngine } from './personality/personality-engine';
import { ProactiveEngine } from './proactive/proactive-engine';
import { ConversationEngine } from './core/conversation-engine';
import { ToolManager } from './tools/manager';
import { FileToolsProvider } from './tools/providers/file-tools';
import type { PermissionRequest, PermissionResponse } from './tools/types';
import { join } from 'path';
import { rmSync, existsSync, readFileSync } from 'fs';

const TEST_DIR = join(process.cwd(), 'test-e2e-run');

async function testEndToEnd() {
  console.log('🧪 End-to-End Tool Test\n');

  const config = {
    llm: {
      provider: 'groq' as const,
      model: 'moonshotai/kimi-k2-instruct-0905',
      max_tokens: 2048,
      temperature: 0.7,
      system_prompt: 'You are a helpful assistant with file and memory tools. When asked to create files, use the file_write tool.',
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
    log_level: 'error' as const,
    data_dir: TEST_DIR,
  };

  try {
    console.log('1. Initializing...');
    const memoryManager = new MemoryManager(config);
    await memoryManager.initialize();
    
    const llmClient = new LLMClient(config.llm);
    const personalityEngine = new PersonalityEngine(config.personality);
    const proactiveEngine = new ProactiveEngine(config.proactive);
    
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

    const toolManager = new ToolManager({
      permissionMode: 'full',
    });
    toolManager.setMemoryManager(memoryManager);
    toolManager.registerProvider(new FileToolsProvider());
    
    const autoApprove = async (req: PermissionRequest): Promise<PermissionResponse> => {
      console.log(`   📋 Permission: ${req.tool} (${req.level}) - AUTO APPROVED`);
      return { granted: true, permissions: req.permissions, scope: 'session' };
    };
    toolManager.setPermissionPrompt(autoApprove);
    
    conversationEngine.setToolManager(toolManager);
    
    const conv = await conversationEngine.startConversation('E2E Test');
    console.log('   ✅ Initialized\n');

    console.log('2. Testing file creation...');
    const result1 = await conversationEngine.sendMessage(
      'Use the file_write tool to create a file called "test_hello.txt" with content "Hello World!"',
      { conversationId: conv.id }
    );
    
    console.log('   Tool calls:', result1.toolCalls?.length || 0);
    
    if (result1.toolCalls && result1.toolCalls.length > 0) {
      for (const tc of result1.toolCalls) {
        console.log(`   - ${tc.name}: ${tc.success ? '✓' : '✗'} path=${tc.arguments?.path || 'N/A'}`);
        if (!tc.success) {
          console.log(`     Error: ${tc.result.error}`);
        }
      }
    }
    
    const helloPath = join(process.cwd(), 'test_hello.txt');
    if (existsSync(helloPath)) {
      const content = readFileSync(helloPath, 'utf-8');
      console.log(`   ✅ File created! Content: "${content}"`);
      rmSync(helloPath, { force: true });
    } else {
      console.log('   ❌ File was NOT created');
    }
    console.log();

    console.log('3. Testing memory_stats tool...');
    const result2 = await conversationEngine.sendMessage(
      'Use memory_stats to check my memory statistics',
    );
    console.log('   Tool calls:', result2.toolCalls?.length || 0);
    if (result2.toolCalls && result2.toolCalls.length > 0) {
      for (const tc of result2.toolCalls) {
        console.log(`   - ${tc.name}: ${tc.success ? '✓' : '✗'}`);
      }
    }
    console.log();

    console.log('5. Stats:');
    const stats = toolManager.getStats();
    console.log(`   Total executions: ${stats.totalExecutions}`);
    console.log(`   Successful: ${stats.successfulExecutions}`);
    console.log(`   Failed: ${stats.failedExecutions}`);
    console.log();

    await memoryManager.close();
    rmSync(TEST_DIR, { recursive: true, force: true });

    console.log('==================================================');
    console.log('✅ END-TO-END TEST COMPLETE');
    console.log('==================================================');
  } catch (error) {
    console.error('❌ Test failed:', error);
    rmSync(TEST_DIR, { recursive: true, force: true });
    process.exit(1);
  }
}

testEndToEnd();
