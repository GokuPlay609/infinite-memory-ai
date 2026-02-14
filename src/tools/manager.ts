import { ToolRegistry, getToolRegistry, resetToolRegistry } from './registry';
import { ToolExecutor, PermissionCallback } from './executor';
import type { Tool, ToolProvider, ToolCall, ToolCallResult, ToolContext, ToolPermission } from './types';
import { MemoryToolsProvider } from './providers/memory-tools';
import { FileToolsProvider } from './providers/file-tools';
import type { MemoryManager } from '../memory/memory-manager';
import type { LLMClient } from '../llm/llm-client';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export interface ToolManagerConfig {
  enabled: boolean;
  allowedPaths: string[];
  requirePermissions: boolean;
  logExecutions: boolean;
  defaultTimeout: number;
}

const DEFAULT_CONFIG: ToolManagerConfig = {
  enabled: true,
  allowedPaths: [],
  requirePermissions: true,
  logExecutions: true,
  defaultTimeout: 30000,
};

export class ToolManager {
  private registry: ToolRegistry;
  private executor: ToolExecutor;
  private config: ToolManagerConfig;
  private memoryManager?: MemoryManager;
  private permissionCallback?: PermissionCallback;

  constructor(config: Partial<ToolManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    resetToolRegistry();
    this.registry = getToolRegistry();
    this.executor = new ToolExecutor(this.registry, {
      defaultTimeout: this.config.defaultTimeout,
      requirePermissions: this.config.requirePermissions,
      logExecutions: this.config.logExecutions,
    });
  }

  setMemoryManager(manager: MemoryManager): void {
    this.memoryManager = manager;
    this.registerProvider(new MemoryToolsProvider(manager));
  }

  setPermissionCallback(callback: PermissionCallback): void {
    this.permissionCallback = callback;
    this.executor.setPermissionCallback(callback);
  }

  register(tool: Tool): void {
    this.registry.register(tool);
  }

  registerProvider(provider: ToolProvider): void {
    this.registry.registerProvider(provider);
  }

  getToolDefinitions(): Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }> {
    return this.registry.toOpenAITools();
  }

  hasTools(): boolean {
    return this.registry.count() > 0;
  }

  async executeToolCall(
    toolCall: ToolCall,
    context: Partial<ToolContext>
  ): Promise<ToolCallResult> {
    const fullContext: ToolContext = {
      conversationId: context.conversationId || 'unknown',
      userId: context.userId || 'default',
      workingDirectory: context.workingDirectory || process.cwd(),
      memoryManager: this.memoryManager,
      permissions: context.permissions || new Set([
        'memory:read',
        'memory:write',
        'file:read',
      ]),
      requestId: generateId(),
      timestamp: new Date(),
    };

    return this.executor.execute(toolCall, fullContext);
  }

  async executeToolCalls(
    toolCalls: ToolCall[],
    context: Partial<ToolContext>,
    parallel: boolean = false
  ): Promise<ToolCallResult[]> {
    return this.executor.executeBatch(toolCalls, {
      conversationId: context.conversationId || 'unknown',
      userId: context.userId || 'default',
      workingDirectory: context.workingDirectory || process.cwd(),
      memoryManager: this.memoryManager,
      permissions: context.permissions || new Set([
        'memory:read',
        'memory:write',
        'file:read',
      ]),
      requestId: generateId(),
      timestamp: new Date(),
    }, parallel);
  }

  formatResultForLLM(result: ToolCallResult): string {
    if (result.result.success) {
      const data = result.result.data;
      if (typeof data === 'string') return data;
      return JSON.stringify(data, null, 2);
    }
    
    return `Error: ${result.result.error || 'Unknown error'}`;
  }

  formatResultsForLLM(results: ToolCallResult[]): string {
    return results.map(r => {
      const status = r.result.success ? '✓' : '✗';
      const content = this.formatResultForLLM(r);
      return `${status} ${r.name}: ${content}`;
    }).join('\n\n');
  }

  getStats(): {
    totalExecutions: number;
    successfulExecutions: number;
    failedExecutions: number;
    averageDuration: number;
    cacheHits: number;
    cacheSize: number;
    registeredTools: number;
  } {
    const execStats = this.executor.getStats();
    return {
      ...execStats,
      registeredTools: this.registry.count(),
    };
  }

  clearCache(): void {
    this.executor.clearCache();
  }

  clearLogs(): void {
    this.executor.clearLogs();
  }
}

// Singleton instance
let toolManager: ToolManager | null = null;

export function getToolManager(config?: Partial<ToolManagerConfig>): ToolManager {
  if (!toolManager) {
    toolManager = new ToolManager(config);
  }
  return toolManager;
}

export function resetToolManager(): void {
  toolManager = null;
  resetToolRegistry();
}
