#!/usr/bin/env node

import React from 'react';
import { render } from 'ink';
import { ChatApp } from './cli/app';
import { MemoryManager } from './memory/memory-manager';
import { ConversationEngine } from './core/conversation-engine';
import { LLMClient } from './llm/llm-client';
import { PersonalityEngine } from './personality/personality-engine';
import { ProactiveEngine } from './proactive/proactive-engine';
import { ToolManager } from './tools/manager';
import { FileToolsProvider } from './tools/providers/file-tools';
import { getConfigManager } from './utils/config';
import { logger } from './utils/logger';
import type { AppConfig } from './types/config';

async function main() {
  const configManager = getConfigManager('data');
  const config = configManager.get();
  
  logger.setLevel(config.log_level);
  
  console.log('🧠 Infinite Memory AI - Starting...');
  console.log('');
  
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
    enabled: true,
    allowedPaths: [process.cwd()],
    requirePermissions: false,
    logExecutions: true,
    defaultTimeout: 30000,
  });
  toolManager.setMemoryManager(memoryManager);
  toolManager.registerProvider(new FileToolsProvider([process.cwd()]));
  conversationEngine.setToolManager(toolManager);
  
  (conversationEngine as unknown as Record<string, unknown>).memoryManager = memoryManager;
  
  await conversationEngine.startConversation();
  
  const getStats = () => memoryManager.getStats();
  
  const onExit = () => {
    memoryManager.close();
    console.log('\n👋 Goodbye! Your memories are safe with me.');
  };
  
  const { waitUntilExit } = render(
    React.createElement(ChatApp, {
      engine: conversationEngine,
      getStats,
      onExit,
    })
  );
  
  await waitUntilExit();
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
