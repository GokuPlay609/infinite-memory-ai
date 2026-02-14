import type { ToolCall, ToolCallResult, ToolContext } from './types';
import { ToolManager } from './manager';
import { logger } from '../utils/logger';
import { generateId } from '../utils/crypto';

export interface ToolEnabledOptions {
  temperature?: number;
  maxTokens?: number;
  enableTools?: boolean;
  toolChoice?: 'auto' | 'none' | 'required';
  maxToolRounds?: number;
}

export interface ToolExecutionResult {
  content: string;
  tokensUsed: number;
  toolCalls: ToolCallResult[];
  finishReason: string;
  model: string;
}

export class ToolEnabledLLM {
  private toolManager: ToolManager;
  private context: Partial<ToolContext>;
  private apiKey: string;
  private model: string;

  constructor(
    toolManager: ToolManager,
    context: Partial<ToolContext> = {}
  ) {
    this.toolManager = toolManager;
    this.context = context;
    this.apiKey = process.env.GROQ_API_KEY || '';
    this.model = 'moonshotai/kimi-k2-instruct-0905';
  }

  setContext(context: Partial<ToolContext>): void {
    this.context = { ...this.context, ...context };
  }

  async completeWithTools(
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
    options: ToolEnabledOptions = {}
  ): Promise<ToolExecutionResult> {
    const {
      enableTools = true,
      toolChoice = 'auto',
      maxToolRounds = 5,
      temperature = 0.7,
      maxTokens = 4096,
    } = options;

    if (!enableTools || !this.toolManager.hasTools()) {
      const result = await this.callGroq(messages, [], 'none', temperature, maxTokens);
      return {
        content: result.content,
        tokensUsed: result.tokensUsed,
        toolCalls: [],
        finishReason: result.finishReason,
        model: result.model,
      };
    }

    const toolDefinitions = this.toolManager.getToolDefinitions();
    const allToolCalls: ToolCallResult[] = [];
    let currentMessages = [...messages];
    let rounds = 0;
    let totalTokens = 0;

    while (rounds < maxToolRounds) {
      rounds++;
      
      const response = await this.callGroq(
        currentMessages, 
        toolDefinitions, 
        toolChoice, 
        temperature, 
        maxTokens
      );

      totalTokens += response.tokensUsed;

      const assistantMessage = response.message;
      
      if (!assistantMessage) {
        break;
      }

      currentMessages.push({
        role: 'assistant' as const,
        content: assistantMessage.content || '',
      });

      if (!assistantMessage.toolCalls || assistantMessage.toolCalls.length === 0) {
        return {
          content: assistantMessage.content || '',
          tokensUsed: totalTokens,
          toolCalls: allToolCalls,
          finishReason: response.finishReason,
          model: response.model,
        };
      }

      logger.debug(`Executing ${assistantMessage.toolCalls.length} tool calls (round ${rounds})`);

      for (const toolCall of assistantMessage.toolCalls) {
        try {
          const parsedCall: ToolCall = {
            id: toolCall.id || generateId(),
            name: toolCall.function.name,
            arguments: typeof toolCall.function.arguments === 'string' 
              ? JSON.parse(toolCall.function.arguments) 
              : toolCall.function.arguments,
          };

          const result = await this.toolManager.executeToolCall(parsedCall, this.context);
          allToolCalls.push(result);

          currentMessages.push({
            role: 'user' as const,
            content: `Tool result for ${toolCall.function.name}:\n${this.toolManager.formatResultForLLM(result)}`,
          });
        } catch (error) {
          logger.error(`Failed to execute tool ${toolCall.function.name}:`, error);
          currentMessages.push({
            role: 'user' as const,
            content: `Tool execution failed for ${toolCall.function.name}: ${error instanceof Error ? error.message : 'Unknown error'}. Please try again with correct parameters.`,
          });
        }
      }

      // After executing tools, get final response WITHOUT tools
      const finalResponse = await this.callGroq(currentMessages, [], 'none', temperature, maxTokens);
      totalTokens += finalResponse.tokensUsed;

      return {
        content: finalResponse.content,
        tokensUsed: totalTokens,
        toolCalls: allToolCalls,
        finishReason: finalResponse.finishReason,
        model: finalResponse.model,
      };
    }

    return {
      content: '',
      tokensUsed: totalTokens,
      toolCalls: allToolCalls,
      finishReason: 'tool_limit',
      model: this.model,
    };
  }

  private async callGroq(
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>,
    tools: Array<{
      type: 'function';
      function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
      };
    }>,
    toolChoice: 'auto' | 'none' | 'required',
    temperature: number,
    maxTokens: number
  ): Promise<{
    content: string;
    tokensUsed: number;
    finishReason: string;
    model: string;
    message: {
      content: string;
      toolCalls?: Array<{
        id: string;
        function: { name: string; arguments: string };
      }>;
    };
  }> {
    const Groq = (await import('groq-sdk')).default;
    const client = new Groq({ apiKey: this.apiKey });

    if (tools.length > 0) {
      try {
        const response = await client.chat.completions.create({
          model: this.model,
          messages: messages,
          temperature,
          max_tokens: maxTokens,
          tools,
          tool_choice: toolChoice,
        });

        const choice = response.choices[0];
        const message = choice?.message;

        const toolCalls = message?.tool_calls?.map(tc => ({
          id: tc.id || generateId(),
          function: {
            name: tc.function.name,
            arguments: tc.function.arguments,
          },
        }));

        return {
          content: message?.content || '',
          tokensUsed: response.usage?.total_tokens || 0,
          finishReason: choice?.finish_reason || 'stop',
          model: response.model,
          message: {
            content: message?.content || '',
            toolCalls,
          },
        };
      } catch (error: unknown) {
        const groqError = error as { status?: number; error?: { message?: string } };
        if (groqError.status === 400 && groqError.error?.message?.includes('tool_use_failed')) {
          logger.warn('Tool call validation failed, falling back to text response');
          return this.callGroq(messages, [], 'none', temperature, maxTokens);
        }
        throw error;
      }
    } else {
      const response = await client.chat.completions.create({
        model: this.model,
        messages: messages,
        temperature,
        max_tokens: maxTokens,
      });

      const choice = response.choices[0];
      const message = choice?.message;

      return {
        content: message?.content || '',
        tokensUsed: response.usage?.total_tokens || 0,
        finishReason: choice?.finish_reason || 'stop',
        model: response.model,
        message: {
          content: message?.content || '',
        },
      };
    }
  }
}
