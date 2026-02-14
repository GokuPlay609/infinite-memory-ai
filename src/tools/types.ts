import type { JSONSchema } from './json-schema';

export type ToolPermission = 
  | 'memory:read'
  | 'memory:write'
  | 'memory:delete'
  | 'file:read'
  | 'file:write'
  | 'file:delete'
  | 'file:execute'
  | 'web:fetch'
  | 'web:search'
  | 'system:execute'
  | 'system:clipboard'
  | 'api:external';

export type PermissionLevel = 'safe' | 'moderate' | 'dangerous';

export type PermissionMode = 'strict' | 'permissive' | 'full';

export interface PathPermission {
  path: string;
  permissions: ToolPermission[];
  recursive: boolean;
  mode: PermissionMode;
}

export interface PermissionGrant {
  id: string;
  permission: ToolPermission;
  resource?: string;
  grantedAt: Date;
  expiresAt?: Date;
  scope: 'once' | 'session' | 'permanent';
}

export interface PermissionRequest {
  tool: string;
  permissions: ToolPermission[];
  reason: string;
  context: string;
  resource?: string;
  level: PermissionLevel;
}

export interface PermissionResponse {
  granted: boolean;
  permissions: ToolPermission[];
  scope: 'once' | 'session' | 'permanent';
  rememberForSession?: boolean;
}

export interface ToolContext {
  conversationId: string;
  userId: string;
  workingDirectory: string;
  memoryManager: unknown;
  permissions: Set<ToolPermission>;
  requestId: string;
  timestamp: Date;
  permissionMode: PermissionMode;
  allowedPaths: PathPermission[];
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  metadata?: {
    duration: number;
    tokensUsed?: number;
    cached?: boolean;
    permissionGranted?: boolean;
  };
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JSONSchema;
  required?: string[];
  permissions?: ToolPermission[];
  permissionLevel?: PermissionLevel;
  timeout?: number;
  cacheable?: boolean;
  examples?: Array<{
    input: Record<string, unknown>;
    output: unknown;
    description: string;
  }>;
}

export interface Tool extends ToolDefinition {
  execute(params: Record<string, unknown>, context: ToolContext): Promise<ToolResult>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolCallResult {
  toolCallId: string;
  name: string;
  arguments: Record<string, unknown>;
  result: ToolResult;
  executedAt: Date;
  success: boolean;
}

export interface ToolProvider {
  name: string;
  description: string;
  getTools(): Tool[];
}

export interface ToolExecutionLog {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
  result: ToolResult;
  context: {
    conversationId: string;
    userId: string;
    requestId: string;
  };
  timestamp: Date;
  duration: number;
  permissionGranted: boolean;
}

export interface ToolCache {
  get(key: string): ToolResult | null;
  set(key: string, result: ToolResult, ttl?: number): void;
  has(key: string): boolean;
  clear(): void;
}
