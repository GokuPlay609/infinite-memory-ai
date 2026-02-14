# Tools System Architecture

## Overview

The tools system enables the AI to interact with external services, files, and perform actions beyond just generating text. It follows a plugin-like architecture for easy extensibility.

## Design Goals

1. **Modularity**: Tools are self-contained modules that can be added/removed easily
2. **Type Safety**: Full TypeScript types for all tool inputs/outputs
3. **Safety**: Permission system and validation before execution
4. **Discoverability**: AI can discover available tools and their capabilities
5. **Composability**: Tools can chain together for complex workflows

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Tool Registry                         │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐       │
│  │ Web     │ │ File    │ │ Memory  │ │ System  │       │
│  │ Tools   │ │ Tools   │ │ Tools   │ │ Tools   │       │
│  └─────────┘ └─────────┘ └─────────┘ └─────────┘       │
└─────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────┐
│                    Tool Executor                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │  Permission Check → Validation → Execution        │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
                           │
┌─────────────────────────────────────────────────────────┐
│                   Tool Definitions                       │
│  - JSON Schema for parameters                            │
│  - Description for AI understanding                      │
│  - Examples and usage patterns                           │
└─────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Tool Interface
```typescript
interface Tool {
  name: string;
  description: string;
  parameters: JSONSchema;  // For AI to understand parameters
  execute: (params: unknown, context: ToolContext) => Promise<ToolResult>;
  permissions?: string[];
  timeout?: number;
}
```

### 2. Tool Registry
- Registers and manages available tools
- Provides tool discovery for LLM
- Handles tool lifecycle

### 3. Tool Executor
- Validates parameters against schema
- Checks permissions
- Executes with timeout protection
- Formats results for LLM consumption

### 4. Permission System
- Fine-grained permissions per tool
- User consent for dangerous operations
- Audit logging

## Built-in Tools

### Memory Tools
- `memory_search` - Search through stored memories
- `memory_add` - Add important information to memory
- `memory_forget` - Remove specific memories
- `entity_create` - Create entities in knowledge graph
- `entity_link` - Link entities together

### File Tools
- `file_read` - Read file contents
- `file_write` - Write to files (with permission)
- `file_list` - List directory contents
- `file_delete` - Delete files (with permission)

### Web Tools
- `web_search` - Search the web
- `web_fetch` - Fetch webpage content
- `api_call` - Make HTTP requests

### System Tools
- `shell_execute` - Run shell commands (restricted)
- `clipboard_read` - Read from clipboard
- `clipboard_write` - Write to clipboard

### Conversation Tools
- `conversation_summarize` - Generate summary
- `conversation_export` - Export conversation
- `reminder_set` - Set time-based reminders

### Analysis Tools
- `code_analyze` - Analyze code snippets
- `text_analyze` - Sentiment, entities, topics
- `compare` - Compare multiple texts

## Tool Definition Format

```typescript
const toolDefinition = {
  name: 'memory_search',
  description: 'Search through stored memories for relevant information',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search query'
      },
      limit: {
        type: 'number',
        description: 'Maximum results to return',
        default: 10
      },
      time_range: {
        type: 'object',
        properties: {
          start: { type: 'string', format: 'date-time' },
          end: { type: 'string', format: 'date-time' }
        }
      }
    },
    required: ['query']
  },
  execute: async (params, context) => {
    // Implementation
  }
};
```

## LLM Integration

### Groq Function Calling
```typescript
const tools = registry.getToolDefinitions();
const response = await groq.chat.completions.create({
  model: 'llama-3.3-70b-versatile',
  messages,
  tools,
  tool_choice: 'auto'
});
```

### Tool Call Flow
1. LLM decides to use a tool based on user message
2. Tool call is parsed from LLM response
3. Tool executor validates and executes
4. Result is fed back to LLM
5. LLM generates final response

## Security Considerations

### Permission Levels
- **Safe**: No permission required (read-only, memory operations)
- **Moderate**: Single confirmation (file writes, API calls)
- **Dangerous**: Explicit consent each time (shell commands, deletes)

### Input Validation
- Schema validation on all inputs
- Path traversal prevention
- Command injection prevention
- Rate limiting per tool

### Audit Logging
- All tool executions logged
- Parameters and results recorded
- User consent tracked

## Extension Points

### Custom Tools
Developers can add custom tools:
```typescript
registry.register({
  name: 'custom_tool',
  description: 'My custom tool',
  parameters: { /* schema */ },
  execute: async (params, context) => { /* ... */ }
});
```

### Tool Providers
Group related tools into providers:
```typescript
class MyToolProvider implements ToolProvider {
  getTools(): Tool[] { /* ... */ }
}
registry.registerProvider(new MyToolProvider());
```

## Future Extensions

1. **MCP Support**: Model Context Protocol for Claude/other AIs
2. **Tool Chains**: Compose multiple tools into workflows
3. **Parallel Execution**: Run independent tools concurrently
4. **Tool Learning**: AI learns which tools to use when
5. **User-defined Tools**: Allow users to create tools via config
