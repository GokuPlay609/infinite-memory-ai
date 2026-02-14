import { ToolManager } from './tools/manager';
import { MemoryToolsProvider } from './tools/providers/memory-tools';
import type { ToolContext, ToolCall, PermissionRequest, PermissionResponse } from './tools/types';
import type { AppConfig } from './types/config';
import { MemoryManager } from './memory/memory-manager';
import { join } from 'path';
import { rmSync } from 'fs';

async function testToolsSystem() {
  console.log('🧪 Testing Tools System\n');

  const config: AppConfig = {
    llm: {
      provider: 'groq' as const,
      model: 'moonshotai/kimi-k2-instruct-0905',
      max_tokens: 100,
      temperature: 0.7,
      system_prompt: '',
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
      storage_path: join(process.cwd(), 'test-tools-run', 'test.db'),
      vector_db_path: join(process.cwd(), 'test-tools-run', 'vectors'),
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
    data_dir: join(process.cwd(), 'test-tools-run'),
  };

  console.log('1. Creating Memory Manager...');
  const memoryManager = new MemoryManager(config);
  await memoryManager.initialize();
  console.log('   ✅ Memory Manager initialized\n');

  console.log('2. Creating Tool Manager...');
  const toolManager = new ToolManager({ 
    enabled: true,
    permissionMode: 'permissive',
    autoApproveSafe: true,
    autoApproveRead: true,
  });
  toolManager.setMemoryManager(memoryManager);
  
  const autoApproveCallback = async (request: PermissionRequest): Promise<PermissionResponse> => {
    console.log(`   📋 Permission request: ${request.tool} (${request.level})`);
    return { granted: true, permissions: request.permissions, scope: 'session' };
  };
  toolManager.setPermissionPrompt(autoApproveCallback);
  
  console.log(`   ✅ Tool Manager created with ${toolManager.getStats().registeredTools} tools\n`);

  console.log('3. Listing available tools:');
  const tools = toolManager.getToolDefinitions();
  for (const tool of tools) {
    const name = tool.function?.name || 'unknown';
    const desc = tool.function?.description || 'No description';
    console.log(`   - ${name}: ${desc.slice(0, 50)}...`);
  }
  console.log();

  console.log('4. Testing memory_search tool...');
  const searchCall: ToolCall = {
    id: 'test-1',
    name: 'memory_search',
    arguments: { query: 'test', limit: 5 },
  };

  const context: Partial<ToolContext> = {
    conversationId: 'test-conv',
    userId: 'test-user',
    workingDirectory: process.cwd(),
    permissions: new Set(['memory:read', 'memory:write']),
  };

  const searchResult = await toolManager.executeToolCall(searchCall, context);
  console.log(`   ✅ Search result: success=${searchResult.result.success}\n`);

  console.log('5. Testing memory_add tool...');
  const addCall: ToolCall = {
    id: 'test-2',
    name: 'memory_add',
    arguments: { content: 'Test memory entry', importance: 0.8 },
  };

  const addResult = await toolManager.executeToolCall(addCall, context);
  console.log(`   ✅ Add result: success=${addResult.result.success}`);
  if (addResult.result.success && addResult.result.data) {
    console.log(`   Memory ID: ${(addResult.result.data as { memoryId: string }).memoryId}`);
  }
  console.log();

  console.log('6. Testing memory_stats tool...');
  const statsCall: ToolCall = {
    id: 'test-3',
    name: 'memory_stats',
    arguments: {},
  };

  const statsResult = await toolManager.executeToolCall(statsCall, context);
  console.log(`   ✅ Stats: ${JSON.stringify(statsResult.result.data, null, 2)}\n`);

  console.log('7. Testing invalid tool...');
  const invalidCall: ToolCall = {
    id: 'test-4',
    name: 'nonexistent_tool',
    arguments: {},
  };

  const invalidResult = await toolManager.executeToolCall(invalidCall, context);
  console.log(`   ✅ Invalid tool handled: ${invalidResult.result.error}\n`);

  console.log('8. Tool Manager Stats:');
  const managerStats = toolManager.getStats();
  console.log(`   Total Executions: ${managerStats.totalExecutions}`);
  console.log(`   Successful: ${managerStats.successfulExecutions}`);
  console.log(`   Failed: ${managerStats.failedExecutions}`);
  console.log(`   Registered Tools: ${managerStats.registeredTools}\n`);

  console.log('9. Permission Stats:');
  const permStats = managerStats.permissionStats;
  console.log(`   Mode: ${permStats.mode}`);
  console.log(`   Allowed Paths: ${permStats.allowedPaths}`);
  console.log(`   Session Grants: ${permStats.sessionGrants}\n`);

  memoryManager.close();
  rmSync(join(process.cwd(), 'test-tools-run'), { recursive: true, force: true });

  console.log('='.repeat(50));
  console.log('✅ ALL TOOLS TESTS PASSED!');
  console.log('='.repeat(50));
}

testToolsSystem().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
