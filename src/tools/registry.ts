import type { Tool, ToolProvider, ToolDefinition, ToolContext, ToolResult, ToolPermission } from './types';

export class ToolRegistry {
  private tools: Map<string, Tool> = new Map();
  private providers: Map<string, ToolProvider> = new Map();
  private aliases: Map<string, string> = new Map();

  register(tool: Tool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool already registered: ${tool.name}`);
    }
    
    this.tools.set(tool.name, tool);
    
    // Register common aliases
    const alias = tool.name.replace(/_/g, '-');
    if (alias !== tool.name) {
      this.aliases.set(alias, tool.name);
    }
  }

  registerProvider(provider: ToolProvider): void {
    if (this.providers.has(provider.name)) {
      throw new Error(`Provider already registered: ${provider.name}`);
    }
    
    this.providers.set(provider.name, provider);
    
    for (const tool of provider.getTools()) {
      this.register(tool);
    }
  }

  unregister(toolName: string): boolean {
    const tool = this.tools.get(toolName);
    if (!tool) return false;
    
    this.tools.delete(toolName);
    
    // Remove aliases
    for (const [alias, name] of this.aliases) {
      if (name === toolName) {
        this.aliases.delete(alias);
      }
    }
    
    return true;
  }

  get(toolName: string): Tool | undefined {
    // Check direct name
    let tool = this.tools.get(toolName);
    if (tool) return tool;
    
    // Check alias
    const aliasedName = this.aliases.get(toolName);
    if (aliasedName) {
      return this.tools.get(aliasedName);
    }
    
    // Try normalized name
    const normalized = toolName.replace(/-/g, '_');
    return this.tools.get(normalized);
  }

  has(toolName: string): boolean {
    return this.get(toolName) !== undefined;
  }

  getAll(): Tool[] {
    return Array.from(this.tools.values());
  }

  getDefinitions(): ToolDefinition[] {
    return this.getAll().map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      required: tool.required,
      permissions: tool.permissions,
      permissionLevel: tool.permissionLevel,
      timeout: tool.timeout,
    }));
  }

  getByName(pattern: string | RegExp): Tool[] {
    if (typeof pattern === 'string') {
      const tool = this.get(pattern);
      return tool ? [tool] : [];
    }
    
    return this.getAll().filter(tool => pattern.test(tool.name));
  }

  getByPermission(permission: ToolPermission): Tool[] {
    return this.getAll().filter(tool => 
      tool.permissions?.includes(permission)
    );
  }

  getByProvider(providerName: string): Tool[] {
    const provider = this.providers.get(providerName);
    return provider ? provider.getTools() : [];
  }

  getProviders(): ToolProvider[] {
    return Array.from(this.providers.values());
  }

  clear(): void {
    this.tools.clear();
    this.providers.clear();
    this.aliases.clear();
  }

  count(): number {
    return this.tools.size;
  }

  // Generate OpenAI/Groq compatible tool definitions
  toOpenAITools(): Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }> {
    return this.getAll().map(tool => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters as unknown as Record<string, unknown>,
      },
    }));
  }

  // Validate tool exists and has required permissions
  validate(toolName: string, context: ToolContext): { valid: boolean; error?: string } {
    const tool = this.get(toolName);
    if (!tool) {
      return { valid: false, error: `Tool not found: ${toolName}` };
    }
    
    if (tool.permissions) {
      const missing = tool.permissions.filter(p => !context.permissions.has(p));
      if (missing.length > 0) {
        return { 
          valid: false, 
          error: `Missing permissions: ${missing.join(', ')}` 
        };
      }
    }
    
    return { valid: true };
  }
}

// Global registry instance
let globalRegistry: ToolRegistry | null = null;

export function getToolRegistry(): ToolRegistry {
  if (!globalRegistry) {
    globalRegistry = new ToolRegistry();
  }
  return globalRegistry;
}

export function resetToolRegistry(): void {
  globalRegistry = null;
}
