import type { Tool, ToolContext, ToolResult, ToolCall, ToolCallResult, ToolExecutionLog, PermissionRequest, PermissionResponse, PermissionLevel } from './types';
import { ToolRegistry, getToolRegistry } from './registry';
import { PermissionManager, formatPermissionRequest } from './permission-manager';
import { validateToolParams } from './validator';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export interface ExecutorConfig {
  defaultTimeout: number;
  maxConcurrent: number;
  enableCache: boolean;
  cacheTTL: number;
  requirePermissions: boolean;
  logExecutions: boolean;
}

const DEFAULT_CONFIG: ExecutorConfig = {
  defaultTimeout: 30000,
  maxConcurrent: 5,
  enableCache: true,
  cacheTTL: 300000,
  requirePermissions: true,
  logExecutions: true,
};

export type PermissionCallback = (request: PermissionRequest) => Promise<PermissionResponse>;

export class ToolExecutor {
  private registry: ToolRegistry;
  private config: ExecutorConfig;
  private permissionManager: PermissionManager;
  private permissionCallback?: PermissionCallback;
  private executionLogs: ToolExecutionLog[] = [];
  private cache: Map<string, { result: ToolResult; expires: number }> = new Map();
  private activeExecutions: number = 0;
  private pendingQueue: Array<() => void> = [];

  constructor(
    registry?: ToolRegistry, 
    config?: Partial<ExecutorConfig>,
    permissionManager?: PermissionManager
  ) {
    this.registry = registry || getToolRegistry();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.permissionManager = permissionManager || new PermissionManager();
  }

  setPermissionCallback(callback: PermissionCallback): void {
    this.permissionCallback = callback;
    this.permissionManager.setPromptCallback(callback);
  }

  getPermissionManager(): PermissionManager {
    return this.permissionManager;
  }

  async execute(
    toolCall: ToolCall,
    context: ToolContext
  ): Promise<ToolCallResult> {
    const startTime = Date.now();
    
    const tool = this.registry.get(toolCall.name);
    if (!tool) {
      return this.createErrorResult(
        toolCall,
        { success: false, error: `Tool not found: ${toolCall.name}` },
        startTime
      );
    }

    const validation = validateToolParams(tool, toolCall.arguments);
    if (!validation.valid) {
      return this.createErrorResult(
        toolCall,
        { success: false, error: validation.error || 'Invalid parameters' },
        startTime
      );
    }

    const resource = this.extractResource(toolCall.arguments);

    if (this.config.requirePermissions && tool.permissions?.length) {
      const level: PermissionLevel = tool.permissionLevel || 'moderate';
      const check = await this.permissionManager.checkPermission(
        tool.name,
        tool.permissions,
        level,
        resource
      );

      if (!check.granted) {
        logger.warn(`Permission denied for ${tool.name}: ${check.reason}`);
        return this.createErrorResult(
          toolCall,
          { success: false, error: `Permission denied: ${check.reason}` },
          startTime
        );
      }
    }

    if (this.config.enableCache && tool.cacheable) {
      const cacheKey = this.getCacheKey(tool.name, toolCall.arguments);
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expires > Date.now()) {
        logger.debug(`Tool cache hit: ${tool.name}`);
        return this.createResult(toolCall, cached.result, startTime, true);
      }
    }

    await this.waitForSlot();

    const timeout = tool.timeout || this.config.defaultTimeout;
    
    try {
      this.activeExecutions++;
      
      const result = await this.executeWithTimeout(
        tool,
        toolCall.arguments,
        context,
        timeout
      );

      if (this.config.enableCache && tool.cacheable && result.success) {
        const cacheKey = this.getCacheKey(tool.name, toolCall.arguments);
        this.cache.set(cacheKey, {
          result,
          expires: Date.now() + this.config.cacheTTL,
        });
      }

      if (this.config.logExecutions) {
        this.logExecution(tool, toolCall.arguments, result, context, Date.now() - startTime);
      }

      return this.createResult(toolCall, result, startTime);
    } finally {
      this.activeExecutions--;
      this.processQueue();
    }
  }

  async executeBatch(
    toolCalls: ToolCall[],
    context: ToolContext,
    parallel: boolean = false
  ): Promise<ToolCallResult[]> {
    if (parallel) {
      return Promise.all(toolCalls.map(call => this.execute(call, context)));
    }

    const results: ToolCallResult[] = [];
    for (const call of toolCalls) {
      results.push(await this.execute(call, context));
    }
    return results;
  }

  private extractResource(params: Record<string, unknown>): string | undefined {
    if (typeof params.path === 'string') return params.path;
    if (typeof params.file === 'string') return params.file;
    if (typeof params.directory === 'string') return params.directory;
    if (typeof params.url === 'string') return params.url;
    return undefined;
  }

  private async executeWithTimeout(
    tool: Tool,
    params: Record<string, unknown>,
    context: ToolContext,
    timeout: number
  ): Promise<ToolResult> {
    return new Promise<ToolResult>((resolve) => {
      const timeoutId = setTimeout(() => {
        resolve({
          success: false,
          error: `Tool execution timed out after ${timeout}ms`,
        });
      }, timeout);

      tool.execute(params, context)
        .then(result => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeoutId);
          resolve({
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        });
    });
  }

  private async waitForSlot(): Promise<void> {
    if (this.activeExecutions < this.config.maxConcurrent) {
      return;
    }

    return new Promise<void>(resolve => {
      this.pendingQueue.push(resolve);
    });
  }

  private processQueue(): void {
    if (this.pendingQueue.length > 0 && this.activeExecutions < this.config.maxConcurrent) {
      const next = this.pendingQueue.shift();
      if (next) next();
    }
  }

  private getCacheKey(toolName: string, params: Record<string, unknown>): string {
    return `${toolName}:${JSON.stringify(params)}`;
  }

  private createResult(
    toolCall: ToolCall,
    result: ToolResult,
    startTime: number,
    cached: boolean = false
  ): ToolCallResult {
    return {
      toolCallId: toolCall.id,
      name: toolCall.name,
      arguments: toolCall.arguments,
      result: {
        ...result,
        metadata: {
          ...result.metadata,
          duration: Date.now() - startTime,
          cached,
        },
      },
      executedAt: new Date(),
      success: result.success,
    };
  }

  private createErrorResult(
    toolCall: ToolCall,
    result: ToolResult,
    startTime: number
  ): ToolCallResult {
    return {
      toolCallId: toolCall.id,
      name: toolCall.name,
      arguments: toolCall.arguments,
      result: {
        ...result,
        metadata: {
          duration: Date.now() - startTime,
        },
      },
      executedAt: new Date(),
      success: false,
    };
  }

  private logExecution(
    tool: Tool,
    params: Record<string, unknown>,
    result: ToolResult,
    context: ToolContext,
    duration: number
  ): void {
    const log: ToolExecutionLog = {
      id: generateId(),
      toolName: tool.name,
      arguments: params,
      result,
      context: {
        conversationId: context.conversationId,
        userId: context.userId,
        requestId: context.requestId,
      },
      timestamp: new Date(),
      duration,
      permissionGranted: !tool.permissions?.length || result.success,
    };

    this.executionLogs.push(log);

    if (this.executionLogs.length > 1000) {
      this.executionLogs = this.executionLogs.slice(-1000);
    }

    logger.debug(`Tool executed: ${tool.name} (${duration}ms)`);
  }

  getLogs(limit?: number): ToolExecutionLog[] {
    const logs = this.executionLogs;
    return limit ? logs.slice(-limit) : logs;
  }

  clearLogs(): void {
    this.executionLogs = [];
  }

  clearCache(): void {
    this.cache.clear();
  }

  getStats(): {
    totalExecutions: number;
    successfulExecutions: number;
    failedExecutions: number;
    averageDuration: number;
    cacheHits: number;
    cacheSize: number;
  } {
    const logs = this.executionLogs;
    const successful = logs.filter(l => l.result.success).length;
    const durations = logs.map(l => l.duration);
    
    return {
      totalExecutions: logs.length,
      successfulExecutions: successful,
      failedExecutions: logs.length - successful,
      averageDuration: durations.length > 0 
        ? durations.reduce((a, b) => a + b, 0) / durations.length 
        : 0,
      cacheHits: logs.filter(l => l.result.metadata?.cached).length,
      cacheSize: this.cache.size,
    };
  }
}
