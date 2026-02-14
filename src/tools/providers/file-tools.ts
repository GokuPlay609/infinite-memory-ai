import type { Tool, ToolProvider, ToolContext, ToolResult } from '../types';
import { createObjectSchema, createStringSchema, createBooleanSchema } from '../json-schema';
import { readFile, writeFile, access, readdir, stat, mkdir, unlink } from 'fs/promises';
import { join, resolve, dirname, basename, extname, relative, isAbsolute } from 'path';
import { constants } from 'fs';

export class FileToolsProvider implements ToolProvider {
  name = 'file';
  description = 'Tools for file system operations';

  getTools(): Tool[] {
    return [
      this.createReadTool(),
      this.createWriteTool(),
      this.createListTool(),
      this.createExistsTool(),
      this.createDeleteTool(),
      this.createMkdirTool(),
    ];
  }

  private isPathAllowed(path: string, context: ToolContext): boolean {
    if (context.permissionMode === 'full') {
      return true;
    }

    const resolved = isAbsolute(path) ? path : resolve(context.workingDirectory, path);

    for (const allowed of context.allowedPaths) {
      const allowedPath = allowed.path;
      
      if (allowed.recursive) {
        const rel = relative(allowedPath, resolved);
        if (!rel.startsWith('..') && !isAbsolute(rel)) {
          return true;
        }
      } else if (allowedPath === resolved) {
        return true;
      }
    }

    if (resolved.startsWith(context.workingDirectory)) {
      return true;
    }

    return false;
  }

  private createReadTool(): Tool {
    return {
      name: 'file_read',
      description: 'Read the contents of a file. Returns the file content as a string.',
      parameters: createObjectSchema(
        'Read parameters',
        {
          path: createStringSchema('The path to the file to read', { minLength: 1 }),
          encoding: createStringSchema('Character encoding', { enum: ['utf-8', 'ascii', 'base64', 'hex'] }),
        },
        ['path']
      ),
      required: ['path'],
      permissions: ['file:read'],
      permissionLevel: 'safe',
      execute: async (params, context) => {
        const { path, encoding = 'utf-8' } = params as { path: string; encoding?: BufferEncoding };
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          const content = await readFile(fullPath, encoding);
          
          return {
            success: true,
            data: {
              content: content.toString(),
              path: fullPath,
              size: content.length,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to read file',
          };
        }
      },
    };
  }

  private createWriteTool(): Tool {
    return {
      name: 'file_write',
      description: 'Write content to a file. Creates the file if it does not exist, overwrites if it does. Use this to create new files or modify existing ones.',
      parameters: createObjectSchema(
        'Write parameters',
        {
          path: createStringSchema('The path to the file to write', { minLength: 1 }),
          content: createStringSchema('The content to write to the file'),
          mode: createStringSchema('Write mode', { 
            enum: ['write', 'append'],
            defaultValue: 'write',
          }),
        },
        ['path', 'content']
      ),
      required: ['path', 'content'],
      permissions: ['file:write'],
      permissionLevel: 'moderate',
      execute: async (params, context) => {
        const { path, content, mode = 'write' } = params as {
          path: string;
          content: string;
          mode?: 'write' | 'append';
        };
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          await mkdir(dirname(fullPath), { recursive: true });
          await writeFile(fullPath, content, { 
            flag: mode === 'append' ? 'a' : 'w',
          });
          
          return {
            success: true,
            data: {
              path: fullPath,
              bytesWritten: content.length,
              mode,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to write file',
          };
        }
      },
    };
  }

  private createListTool(): Tool {
    return {
      name: 'file_list',
      description: 'List files and directories in a directory',
      parameters: createObjectSchema(
        'List parameters',
        {
          path: createStringSchema('The directory path to list', { minLength: 1 }),
          recursive: createBooleanSchema('Whether to list recursively'),
          pattern: createStringSchema('Glob pattern to filter files'),
        },
        ['path']
      ),
      required: ['path'],
      permissions: ['file:read'],
      permissionLevel: 'safe',
      execute: async (params, context) => {
        const { path, recursive = false } = params as { path: string; recursive?: boolean };
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          const entries = await readdir(fullPath, { withFileTypes: true });
          
          const items = await Promise.all(
            entries.map(async (entry) => {
              const itemPath = join(fullPath, entry.name);
              const stats = entry.isDirectory() ? null : await stat(itemPath);
              
              return {
                name: entry.name,
                path: itemPath,
                type: entry.isDirectory() ? 'directory' : 'file',
                size: stats?.size ?? 0,
                modified: stats?.mtime.toISOString() ?? null,
              };
            })
          );
          
          return {
            success: true,
            data: {
              path: fullPath,
              items,
              total: items.length,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to list directory',
          };
        }
      },
    };
  }

  private createExistsTool(): Tool {
    return {
      name: 'file_exists',
      description: 'Check if a file or directory exists',
      parameters: createObjectSchema(
        'Exists parameters',
        {
          path: createStringSchema('The path to check', { minLength: 1 }),
        },
        ['path']
      ),
      required: ['path'],
      permissions: ['file:read'],
      permissionLevel: 'safe',
      execute: async (params, context) => {
        const { path } = params as { path: string };
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          await access(fullPath, constants.F_OK);
          
          const stats = await stat(fullPath);
          
          return {
            success: true,
            data: {
              exists: true,
              type: stats.isDirectory() ? 'directory' : 'file',
              size: stats.size,
              modified: stats.mtime.toISOString(),
            },
          };
        } catch {
          return {
            success: true,
            data: { exists: false },
          };
        }
      },
    };
  }

  private createDeleteTool(): Tool {
    return {
      name: 'file_delete',
      description: 'Delete a file. DANGEROUS - requires explicit confirmation and permission.',
      parameters: createObjectSchema(
        'Delete parameters',
        {
          path: createStringSchema('The path to the file to delete', { minLength: 1 }),
          confirm: createStringSchema('Type "CONFIRM" to confirm deletion'),
        },
        ['path', 'confirm']
      ),
      required: ['path', 'confirm'],
      permissions: ['file:delete'],
      permissionLevel: 'dangerous',
      execute: async (params, context) => {
        const { path, confirm } = params as { path: string; confirm: string };
        
        if (confirm !== 'CONFIRM') {
          return {
            success: false,
            error: 'Deletion not confirmed. Type "CONFIRM" to proceed.',
          };
        }
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          const stats = await stat(fullPath);
          if (stats.isDirectory()) {
            return {
              success: false,
              error: 'Cannot delete directories. Use for files only.',
            };
          }
          
          await unlink(fullPath);
          
          return {
            success: true,
            data: { deleted: true, path: fullPath },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to delete file',
          };
        }
      },
    };
  }

  private createMkdirTool(): Tool {
    return {
      name: 'file_mkdir',
      description: 'Create a directory',
      parameters: createObjectSchema(
        'Mkdir parameters',
        {
          path: createStringSchema('The directory path to create', { minLength: 1 }),
          recursive: createBooleanSchema('Create parent directories if needed'),
        },
        ['path']
      ),
      required: ['path'],
      permissions: ['file:write'],
      permissionLevel: 'moderate',
      execute: async (params, context) => {
        const { path, recursive = true } = params as { path: string; recursive?: boolean };
        
        const fullPath = isAbsolute(path) ? path : resolve(context.workingDirectory, path);
        
        if (!this.isPathAllowed(fullPath, context)) {
          return { success: false, error: `Path not allowed: ${fullPath}` };
        }
        
        try {
          await mkdir(fullPath, { recursive });
          
          return {
            success: true,
            data: { created: true, path: fullPath },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to create directory',
          };
        }
      },
    };
  }
}
