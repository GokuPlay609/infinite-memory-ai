import { ToolRegistry, getToolRegistry, resetToolRegistry } from './registry';
import { ToolExecutor } from './executor';
import { PermissionManager, PermissionPromptCallback } from './permission-manager';
import type { Tool, ToolProvider, ToolCall, ToolCallResult, ToolContext, ToolPermission, PermissionMode, PathPermission } from './types';
import { MemoryToolsProvider } from './providers/memory-tools';
import { FileToolsProvider } from './providers/file-tools';
import type { MemoryManager } from '../memory/memory-manager';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';
import { resolve } from 'path';

export interface ToolManagerConfig {
  enabled: boolean;
  permissionMode: PermissionMode;
  allowedPaths: PathPermission[];
  requirePermissions: boolean;
  logExecutions: boolean;
  defaultTimeout: number;
  autoApproveSafe: boolean;
  autoApproveRead: boolean;
}

const DEFAULT_CONFIG: ToolManagerConfig = {
  enabled: true,
  permissionMode: 'strict',
  allowedPaths: [],
  requirePermissions: true,
  logExecutions: true,
  defaultTimeout: 30000,
  autoApproveSafe: false,
  autoApproveRead: false,
};

export class ToolManager {
  private registry: ToolRegistry;
  private executor: ToolExecutor;
  private permissionManager: PermissionManager;
  private config: ToolManagerConfig;
  private memoryManager?: MemoryManager;

  constructor(config: Partial<ToolManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    resetToolRegistry();
    this.registry = getToolRegistry();
    this.permissionManager = new PermissionManager({
      mode: this.config.permissionMode,
      allowedPaths: this.config.allowedPaths,
      autoApproveSafe: this.config.autoApproveSafe,
      autoApproveRead: this.config.autoApproveRead,
    });
    
    this.executor = new ToolExecutor(
      this.registry, 
      {
        defaultTimeout: this.config.defaultTimeout,
        requirePermissions: this.config.requirePermissions,
        logExecutions: this.config.logExecutions,
      },
      this.permissionManager
    );
  }

  setMemoryManager(manager: MemoryManager): void {
    this.memoryManager = manager;
    this.registerProvider(new MemoryToolsProvider(manager));
  }

  setPermissionPrompt(callback: PermissionPromptCallback): void {
    this.permissionManager.setPromptCallback(callback);
  }

  setPermissionMode(mode: PermissionMode): void {
    this.permissionManager.setMode(mode);
    this.config.permissionMode = mode;
  }

  getPermissionMode(): PermissionMode {
    return this.permissionManager.getMode();
  }

  addAllowedPath(path: string, permissions: ToolPermission[] = ['file:read', 'file:write', 'file:delete'], mode: PermissionMode = 'strict', recursive: boolean = true): void {
    this.permissionManager.addAllowedPath({
      path: resolve(path),
      permissions,
      mode,
      recursive,
    });
  }

  grantFullAccess(path: string, recursive: boolean = true): void {
    this.permissionManager.addAllowedPath({
      path: resolve(path),
      permissions: ['file:read', 'file:write', 'file:delete', 'file:execute'],
      mode: 'full',
      recursive,
    });
    logger.info(`Granted full access to: ${path}`);
  }

  grantReadOnly(path: string, recursive: boolean = true): void {
    this.permissionManager.addAllowedPath({
      path: resolve(path),
      permissions: ['file:read'],
      mode: 'permissive',
      recursive,
    });
    logger.info(`Granted read-only access to: ${path}`);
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
      permissionMode: this.config.permissionMode,
      allowedPaths: this.config.allowedPaths,
    };

    return this.executor.execute(toolCall, fullContext);
  }

  async executeToolCalls(
    toolCalls: ToolCall[],
    context: Partial<ToolContext>,
    parallel: boolean = false
  ): Promise<ToolCallResult[]> {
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
      permissionMode: this.config.permissionMode,
      allowedPaths: this.config.allowedPaths,
    };

    return this.executor.executeBatch(toolCalls, fullContext, parallel);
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
    permissionStats: ReturnType<PermissionManager['getStats']>;
  } {
    const execStats = this.executor.getStats();
    return {
      ...execStats,
      registeredTools: this.registry.count(),
      permissionStats: this.permissionManager.getStats(),
    };
  }

  getPermissionManager(): PermissionManager {
    return this.permissionManager;
  }

  clearCache(): void {
    this.executor.clearCache();
  }

  clearLogs(): void {
    this.executor.clearLogs();
  }

  clearSessionGrants(): void {
    this.permissionManager.clearSessionGrants();
  }
}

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
