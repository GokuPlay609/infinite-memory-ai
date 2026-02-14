import type { Tool, ToolProvider, ToolContext, ToolResult } from '../types';
import { createObjectSchema, createStringSchema, createNumberSchema, createIntegerSchema } from '../json-schema';
import type { MemoryManager } from '../../memory/memory-manager';
import { generateId } from '../../utils/crypto';

export class MemoryToolsProvider implements ToolProvider {
  name = 'memory';
  description = 'Tools for interacting with the memory system';

  constructor(private memoryManager: MemoryManager) {}

  getTools(): Tool[] {
    return [
      this.createSearchTool(),
      this.createAddTool(),
      this.createGetTool(),
      this.createForgetTool(),
      this.createRecallTool(),
      this.createStatsTool(),
    ];
  }

  private createSearchTool(): Tool {
    return {
      name: 'memory_search',
      description: 'Search through stored memories for relevant information. Use this when the user asks about past conversations, previous topics, or anything that might have been discussed before.',
      parameters: createObjectSchema(
        'Search parameters',
        {
          query: createStringSchema('The search query to find relevant memories', {
            minLength: 1,
            maxLength: 500,
          }),
          limit: createIntegerSchema('Maximum number of results to return', {
            minimum: 1,
            maximum: 50,
          }),
        },
        ['query']
      ),
      required: ['query'],
      permissions: ['memory:read'],
      permissionLevel: 'safe',
      cacheable: true,
      execute: async (params) => {
        const { query, limit = 10 } = params as { query: string; limit?: number };
        
        try {
          const results = await this.memoryManager.search(query, limit);
          
          return {
            success: true,
            data: {
              results: results.map(r => ({
                id: r.id,
                content: r.content,
                timestamp: r.timestamp.toISOString(),
                relevance: r.relevance_score,
              })),
              total: results.length,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Search failed',
          };
        }
      },
    };
  }

  private createAddTool(): Tool {
    return {
      name: 'memory_add',
      description: 'Add important information to long-term memory. Use this when the user explicitly wants to remember something or when important facts are mentioned that should be preserved.',
      parameters: createObjectSchema(
        'Memory entry parameters',
        {
          content: createStringSchema('The content to store in memory', {
            minLength: 1,
            maxLength: 10000,
          }),
          importance: createNumberSchema('Importance score from 0 to 1', {
            minimum: 0,
            maximum: 1,
          }),
          topics: {
            type: 'array',
            description: 'Topics associated with this memory',
            items: {
              type: 'string',
              description: 'A topic tag',
            },
          },
        },
        ['content']
      ),
      required: ['content'],
      permissions: ['memory:write'],
      permissionLevel: 'safe',
      execute: async (params, context) => {
        const { content, importance = 0.7, topics = [] } = params as {
          content: string;
          importance?: number;
          topics?: string[];
        };
        
        try {
          // Create a system message to store this memory
          const conv = this.memoryManager.createConversation({ title: 'Memory Storage' });
          const message = this.memoryManager.createMessage({
            conversation_id: conv.id,
            role: 'system',
            content: `[MEMORY] ${content}`,
            tokens: content.split(' ').length,
            importance_score: importance,
            topics,
          });
          
          await this.memoryManager.embedAndStore(message.id, content);
          
          return {
            success: true,
            data: {
              memoryId: message.id,
              conversationId: conv.id,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to add memory',
          };
        }
      },
    };
  }

  private createGetTool(): Tool {
    return {
      name: 'memory_get',
      description: 'Retrieve a specific memory by its ID',
      parameters: createObjectSchema(
        'Get parameters',
        {
          id: createStringSchema('The memory ID to retrieve'),
        },
        ['id']
      ),
      required: ['id'],
      permissions: ['memory:read'],
      permissionLevel: 'safe',
      execute: async (params) => {
        const { id } = params as { id: string };
        
        try {
          const message = this.memoryManager.getMessage(id);
          
          if (!message) {
            return {
              success: false,
              error: 'Memory not found',
            };
          }
          
          return {
            success: true,
            data: {
              id: message.id,
              content: message.content,
              timestamp: message.timestamp.toISOString(),
              importance: message.importance_score,
              topics: message.topics,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to get memory',
          };
        }
      },
    };
  }

  private createForgetTool(): Tool {
    return {
      name: 'memory_forget',
      description: 'Delete a specific memory. Use with caution and only when explicitly requested.',
      parameters: createObjectSchema(
        'Forget parameters',
        {
          id: createStringSchema('The memory ID to delete'),
          confirm: createStringSchema('Type "CONFIRM" to confirm deletion'),
        },
        ['id', 'confirm']
      ),
      required: ['id', 'confirm'],
      permissions: ['memory:delete'],
      permissionLevel: 'dangerous',
      execute: async (params) => {
        const { id, confirm } = params as { id: string; confirm: string };
        
        if (confirm !== 'CONFIRM') {
          return {
            success: false,
            error: 'Deletion not confirmed. Type "CONFIRM" to proceed.',
          };
        }
        
        try {
          const deleted = this.memoryManager.deleteMessage(id);
          
          return {
            success: deleted,
            data: { deleted },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to delete memory',
          };
        }
      },
    };
  }

  private createRecallTool(): Tool {
    return {
      name: 'memory_recall',
      description: 'Recall messages from a specific conversation',
      parameters: createObjectSchema(
        'Recall parameters',
        {
          conversation_id: createStringSchema('The conversation ID'),
          limit: createIntegerSchema('Maximum messages to recall', {
            minimum: 1,
            maximum: 100,
          }),
        },
        ['conversation_id']
      ),
      required: ['conversation_id'],
      permissions: ['memory:read'],
      permissionLevel: 'safe',
      execute: async (params) => {
        const { conversation_id, limit = 20 } = params as {
          conversation_id: string;
          limit?: number;
        };
        
        try {
          const messages = this.memoryManager.getConversationMessages(conversation_id, limit);
          
          return {
            success: true,
            data: {
              messages: messages.map(m => ({
                id: m.id,
                role: m.role,
                content: m.content,
                timestamp: m.timestamp.toISOString(),
              })),
              total: messages.length,
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to recall messages',
          };
        }
      },
    };
  }

  private createStatsTool(): Tool {
    return {
      name: 'memory_stats',
      description: 'Get statistics about the memory system',
      parameters: createObjectSchema('No parameters required', {}),
      permissions: ['memory:read'],
      permissionLevel: 'safe',
      execute: async () => {
        try {
          const stats = this.memoryManager.getStats();
          
          return {
            success: true,
            data: {
              totalMessages: stats.total_messages,
              totalConversations: stats.total_conversations,
              totalEntities: stats.total_entities,
              totalTokens: stats.total_tokens,
              vectorCount: stats.vector_count,
              oldestMessage: stats.oldest_message?.toISOString(),
              newestMessage: stats.newest_message?.toISOString(),
            },
          };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to get stats',
          };
        }
      },
    };
  }
}
