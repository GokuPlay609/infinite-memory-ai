import type { 
  ToolPermission, 
  PermissionLevel, 
  PermissionMode,
  PermissionRequest, 
  PermissionResponse,
  PermissionGrant,
  PathPermission 
} from './types';
import { resolve, relative, isAbsolute } from 'path';
import { logger } from '../utils/logger';
import { generateId } from '../utils/crypto';

export type PermissionPromptCallback = (
  request: PermissionRequest
) => Promise<PermissionResponse>;

export interface PermissionManagerConfig {
  mode: PermissionMode;
  allowedPaths: PathPermission[];
  sessionGrants: Map<string, PermissionGrant>;
  autoApproveSafe: boolean;
  autoApproveRead: boolean;
}

const DEFAULT_CONFIG: PermissionManagerConfig = {
  mode: 'strict',
  allowedPaths: [],
  sessionGrants: new Map(),
  autoApproveSafe: true,
  autoApproveRead: false,
};

export class PermissionManager {
  private config: PermissionManagerConfig;
  private sessionGrants: Map<string, PermissionGrant> = new Map();
  private promptCallback?: PermissionPromptCallback;
  private deniedThisSession: Set<string> = new Set();

  constructor(config: Partial<PermissionManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.sessionGrants = this.config.sessionGrants;
  }

  setPromptCallback(callback: PermissionPromptCallback): void {
    this.promptCallback = callback;
  }

  setMode(mode: PermissionMode): void {
    this.config.mode = mode;
    logger.info(`Permission mode set to: ${mode}`);
  }

  getMode(): PermissionMode {
    return this.config.mode;
  }

  addAllowedPath(pathPermission: PathPermission): void {
    const resolved = resolve(pathPermission.path);
    this.config.allowedPaths.push({
      ...pathPermission,
      path: resolved,
    });
    logger.info(`Added allowed path: ${resolved} (${pathPermission.mode})`);
  }

  removeAllowedPath(path: string): void {
    const resolved = resolve(path);
    this.config.allowedPaths = this.config.allowedPaths.filter(
      p => p.path !== resolved
    );
  }

  clearSessionGrants(): void {
    this.sessionGrants.clear();
    this.deniedThisSession.clear();
    logger.info('Session grants cleared');
  }

  async checkPermission(
    toolName: string,
    permissions: ToolPermission[],
    level: PermissionLevel,
    resource?: string
  ): Promise<{ granted: boolean; reason?: string }> {
    if (this.config.mode === 'full') {
      return { granted: true, reason: 'Full permission mode enabled' };
    }

    const missingPermissions: ToolPermission[] = [];
    const grantedPermissions: ToolPermission[] = [];

    for (const permission of permissions) {
      const check = await this.checkSinglePermission(permission, resource);
      if (check.granted) {
        grantedPermissions.push(permission);
      } else {
        missingPermissions.push(permission);
      }
    }

    if (missingPermissions.length === 0) {
      return { granted: true, reason: 'All permissions already granted' };
    }

    if (this.config.mode === 'permissive') {
      if (this.config.autoApproveSafe && level === 'safe') {
        return { granted: true, reason: 'Auto-approved (safe operation)' };
      }
      if (this.config.autoApproveRead && this.isReadPermission(missingPermissions)) {
        return { granted: true, reason: 'Auto-approved (read operation)' };
      }
    }

    if (level === 'dangerous' && resource && !this.isPathAllowed(resource)) {
      return { 
        granted: false, 
        reason: `Path not in allowed list: ${resource}` 
      };
    }

    const requestKey = `${toolName}:${missingPermissions.join(',')}:${resource || '*'}`;
    if (this.deniedThisSession.has(requestKey)) {
      return { granted: false, reason: 'Already denied this session' };
    }

    if (!this.promptCallback) {
      return { granted: false, reason: 'No permission prompt callback set' };
    }

    const request: PermissionRequest = {
      tool: toolName,
      permissions: missingPermissions,
      reason: `Tool requires: ${missingPermissions.join(', ')}`,
      context: resource ? `Resource: ${resource}` : 'No specific resource',
      resource,
      level,
    };

    try {
      const response = await this.promptCallback(request);
      
      if (response.granted) {
        this.recordGrant(missingPermissions, resource, response.scope);
        return { granted: true, reason: 'User approved' };
      } else {
        this.deniedThisSession.add(requestKey);
        return { granted: false, reason: 'User denied' };
      }
    } catch (error) {
      return { granted: false, reason: 'Permission prompt failed' };
    }
  }

  private async checkSinglePermission(
    permission: ToolPermission,
    resource?: string
  ): Promise<{ granted: boolean }> {
    for (const [, grant] of this.sessionGrants) {
      if (grant.permission === permission) {
        if (grant.expiresAt && grant.expiresAt < new Date()) {
          continue;
        }
        if (grant.resource && resource) {
          if (!this.resourceMatches(resource, grant.resource)) {
            continue;
          }
        }
        return { granted: true };
      }
    }

    if (resource && this.isFilePermission(permission)) {
      const pathCheck = this.checkPathPermission(resource, permission);
      if (pathCheck.granted) {
        return { granted: true };
      }
    }

    return { granted: false };
  }

  private checkPathPermission(
    path: string,
    permission: ToolPermission
  ): { granted: boolean; reason?: string } {
    const resolved = isAbsolute(path) ? path : resolve(path);

    for (const allowed of this.config.allowedPaths) {
      if (allowed.recursive) {
        const rel = relative(allowed.path, resolved);
        if (rel.startsWith('..') || isAbsolute(rel)) {
          continue;
        }
      } else if (allowed.path !== resolved) {
        continue;
      }

      if (allowed.permissions.includes(permission)) {
        if (allowed.mode === 'full') {
          return { granted: true };
        }
        if (allowed.mode === 'permissive' && this.isReadPermission([permission])) {
          return { granted: true };
        }
      }
    }

    return { granted: false, reason: 'Path not in allowed list' };
  }

  isPathAllowed(path: string): boolean {
    const resolved = isAbsolute(path) ? path : resolve(path);

    for (const allowed of this.config.allowedPaths) {
      if (allowed.recursive) {
        const rel = relative(allowed.path, resolved);
        if (!rel.startsWith('..') && !isAbsolute(rel)) {
          return true;
        }
      } else if (allowed.path === resolved) {
        return true;
      }
    }

    return false;
  }

  private recordGrant(
    permissions: ToolPermission[],
    resource: string | undefined,
    scope: 'once' | 'session' | 'permanent'
  ): void {
    const now = new Date();
    
    for (const permission of permissions) {
      const grant: PermissionGrant = {
        id: generateId(),
        permission,
        resource,
        grantedAt: now,
        scope,
        expiresAt: scope === 'once' ? new Date(now.getTime() + 60000) : undefined,
      };
      
      this.sessionGrants.set(grant.id, grant);
    }
  }

  private isReadPermission(permissions: ToolPermission[]): boolean {
    return permissions.every(p => 
      p === 'file:read' || 
      p === 'memory:read' || 
      p === 'web:fetch' ||
      p === 'web:search'
    );
  }

  private isFilePermission(permission: ToolPermission): boolean {
    return permission.startsWith('file:');
  }

  private resourceMatches(resource: string, pattern: string): boolean {
    if (pattern === '*') return true;
    if (pattern === resource) return true;
    
    if (pattern.includes('*')) {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return regex.test(resource);
    }
    
    return false;
  }

  getStats(): {
    mode: PermissionMode;
    allowedPaths: number;
    sessionGrants: number;
    deniedThisSession: number;
  } {
    return {
      mode: this.config.mode,
      allowedPaths: this.config.allowedPaths.length,
      sessionGrants: this.sessionGrants.size,
      deniedThisSession: this.deniedThisSession.size,
    };
  }

  getAllowedPaths(): PathPermission[] {
    return [...this.config.allowedPaths];
  }

  getSessionGrants(): PermissionGrant[] {
    return Array.from(this.sessionGrants.values());
  }
}

export function formatPermissionRequest(request: PermissionRequest): string {
  const levelEmoji = {
    safe: '🟢',
    moderate: '🟡',
    dangerous: '🔴',
  };

  const lines = [
    `${levelEmoji[request.level]} Permission Request`,
    `Tool: ${request.tool}`,
    `Level: ${request.level}`,
    `Permissions: ${request.permissions.join(', ')}`,
  ];

  if (request.resource) {
    lines.push(`Resource: ${request.resource}`);
  }

  lines.push(`Reason: ${request.reason}`);

  return lines.join('\n');
}

export function parsePermissionMode(value: string): PermissionMode {
  const normalized = value.toLowerCase().trim();
  if (normalized === 'full' || normalized === 'unrestricted') {
    return 'full';
  }
  if (normalized === 'permissive' || normalized === 'relaxed') {
    return 'permissive';
  }
  return 'strict';
}
